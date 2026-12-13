import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";
import { setPrefs, prefsForProfile, onPrefs } from "./prefs.js";

export const configured = !!(SUPABASE_URL && SUPABASE_ANON_KEY && !SUPABASE_URL.includes("VOTRE"));
export let sb = null;

export const session = { user: null, profile: null };
const listeners = new Set();
export const onAuth = (fn) => (listeners.add(fn), () => listeners.delete(fn));
const emit = () => listeners.forEach((fn) => fn(session));

export async function initSupabase() {
  if (!configured) return;
  const { createClient } = await import("@supabase/supabase-js");
  sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
  const { data } = await sb.auth.getSession();
  session.user = data.session?.user || null;
  if (session.user) await loadMyProfile(true);
  sb.auth.onAuthStateChange(async (event, s) => {
    const prev = session.user?.id;
    session.user = s?.user || null;
    if (event === "PASSWORD_RECOVERY") { location.hash = "#/reset"; }
    if (session.user && session.user.id !== prev) await loadMyProfile(true);
    if (!session.user) session.profile = null;
    emit();
  });
  syncTime().catch(() => {});
  // Sauvegarde des préférences sur le profil (avec un petit délai)
  let t;
  onPrefs((_, sync) => {
    if (!sync || !session.profile) return;
    clearTimeout(t);
    t = setTimeout(() => sb.from("profiles").update({ prefs: prefsForProfile() }).eq("id", session.user.id), 800);
  });
}

export async function loadMyProfile(applyRemotePrefs = false) {
  if (!sb || !session.user) return null;
  const { data } = await sb.from("profiles").select("*").eq("id", session.user.id).maybeSingle();
  session.profile = data;
  if (data) profileCache.set(data.id, data);
  if (applyRemotePrefs && data?.prefs && Object.keys(data.prefs).length) setPrefs(data.prefs, { sync: false });
  emit();
  return data;
}

export async function rpc(name, args = {}) {
  if (!sb) throw new Error("Le mode en ligne n'est pas configuré.");
  const { data, error } = await sb.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
}

/* Horloge serveur (pour des pendules justes chez les deux joueurs) */
let offset = 0;
export async function syncTime() {
  const t0 = Date.now();
  const s = await rpc("server_now");
  const t1 = Date.now();
  offset = Number(s) - (t0 + t1) / 2;
}
export const serverNow = () => Date.now() + offset;

/* Cache des profils */
export const profileCache = new Map();
export async function getProfiles(ids) {
  const need = [...new Set(ids.filter((id) => id && !profileCache.has(id)))];
  if (need.length && sb) {
    const { data } = await sb.from("profiles").select("id,username,avatar_url,rating,games").in("id", need);
    (data || []).forEach((p) => profileCache.set(p.id, p));
  }
  return ids.map((id) => (id ? profileCache.get(id) || null : null));
}

export async function signUp(username, email, password) {
  const ok = await rpc("username_available", { p_username: username });
  if (!ok) throw new Error("Ce pseudo est déjà pris.");
  const { data, error } = await sb.auth.signUp({
    email, password,
    options: { data: { username }, emailRedirectTo: location.origin + location.pathname },
  });
  if (error) throw new Error(trAuth(error.message));
  return data;
}
export async function signIn(email, password) {
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw new Error(trAuth(error.message));
}
export async function signOut() { await sb.auth.signOut(); }
export async function resetPassword(email) {
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  if (error) throw new Error(trAuth(error.message));
}
export async function updatePassword(password) {
  const { error } = await sb.auth.updateUser({ password });
  if (error) throw new Error(trAuth(error.message));
}

export async function uploadAvatar(file) {
  const blob = await resizeImage(file, 320);
  const path = `${session.user.id}/avatar-${Date.now()}.jpg`;
  const { error } = await sb.storage.from("avatars").upload(path, blob, { contentType: "image/jpeg", upsert: true });
  if (error) throw new Error(error.message);
  const { data } = sb.storage.from("avatars").getPublicUrl(path);
  const { error: e2 } = await sb.from("profiles").update({ avatar_url: data.publicUrl }).eq("id", session.user.id);
  if (e2) throw new Error(e2.message);
  await loadMyProfile();
  return data.publicUrl;
}

function resizeImage(file, size) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = c.height = size;
      const s = Math.min(img.width, img.height);
      c.getContext("2d").drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error("Image illisible"))), "image/jpeg", 0.88);
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => reject(new Error("Image illisible"));
    img.src = URL.createObjectURL(file);
  });
}

function trAuth(m) {
  const map = {
    "Invalid login credentials": "E-mail ou mot de passe incorrect.",
    "Email not confirmed": "Confirmez d'abord votre adresse e-mail (lien reçu par e-mail).",
    "User already registered": "Un compte existe déjà avec cet e-mail.",
    "Password should be at least 6 characters.": "Le mot de passe doit contenir au moins 6 caractères.",
  };
  for (const k in map) if (m.includes(k)) return map[k];
  if (/rate limit/i.test(m)) return "Trop de tentatives, réessayez dans quelques minutes.";
  if (/Database error saving new user/i.test(m)) return "Pseudo invalide ou déjà pris (3 à 20 caractères : lettres, chiffres, - et _).";
  return m;
}
