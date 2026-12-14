import { applyPrefs } from "./prefs.js";
import { initSupabase, onAuth, session, configured } from "./supa.js";
import { avatar, esc, $ } from "./ui.js";
import { onPwa, canInstall, install, toggleFullscreen, fullscreenSupported, isFullscreen } from "./pwa.js";

applyPrefs();

const routes = [
  [/^\/?$/, () => import("./views/home.js"), "home"],
  [/^\/game\/([0-9a-f-]{36})$/, () => import("./views/game.js"), "home", (m) => ({ id: m[1] })],
  [/^\/join\/([A-Za-z0-9]{4,12})$/, () => import("./views/join.js"), "home", (m) => ({ code: m[1] })],
  [/^\/play\/(ai|local)$/, () => import("./views/local.js"), "home", (m) => ({ mode: m[1] })],
  [/^\/@\/([A-Za-z0-9_-]{3,20})$/, () => import("./views/profile.js"), "profil", (m) => ({ username: m[1] })],
  [/^\/classement$/, () => import("./views/leaderboard.js"), "classement"],
  [/^\/reglages$/, () => import("./views/settings.js"), "reglages"],
  [/^\/(connexion|inscription)$/, () => import("./views/auth.js"), "auth", (m) => ({ tab: m[1] })],
  [/^\/reset$/, () => import("./views/auth.js"), "auth", () => ({ tab: "reset" })],
];

let cleanup = null, navId = 0;

async function route() {
  const raw = location.hash.slice(1);
  // Jetons renvoyés par Supabase (confirmation e-mail, mot de passe oublié) : laissés à la bibliothèque
  if (raw.includes("access_token=") || raw.includes("error_description=")) return;
  const [path, qs] = raw.split("?");
  const query = Object.fromEntries(new URLSearchParams(qs || ""));
  const id = ++navId;
  let found = null;
  for (const [re, loader, nav, params] of routes) {
    const m = path.match(re);
    if (m) { found = { loader, nav, params: params ? params(m) : {} }; break; }
  }
  const root = $("#view");
  try { cleanup?.(); } catch {}
  cleanup = null;
  document.querySelectorAll(".topnav a").forEach((a) => a.classList.toggle("active", a.dataset.nav === found?.nav));
  if (!found) { root.innerHTML = `<div class="page narrow"><h1 class="display">404</h1><p>Cette page n'existe pas.</p><a class="btn" href="#/">Retour</a></div>`; return; }
  root.innerHTML = `<div class="page loading"><span class="spinner"></span></div>`;
  try {
    const mod = await found.loader();
    if (id !== navId) return;
    root.innerHTML = "";
    window.scrollTo(0, 0);
    cleanup = (await mod.render(root, { ...found.params, query })) || null;
    if (id !== navId) { try { cleanup?.(); } catch {} cleanup = null; }
  } catch (e) {
    console.error(e);
    if (id === navId) root.innerHTML = `<div class="page narrow"><h2 class="display sm">Erreur</h2><p class="muted">${esc(e.message)}</p><a class="btn" href="#/">Retour</a></div>`;
  }
}

function renderUser() {
  const slot = $("#userSlot");
  if (!configured) { slot.innerHTML = ""; return; }
  if (session.profile) {
    slot.innerHTML = `<a class="user-chip" href="#/@/${esc(session.profile.username)}">${avatar(session.profile, 28)}<span class="user-name">${esc(session.profile.username)}</span><span class="user-rating">${session.profile.rating}</span></a>`;
  } else if (session.user) {
    slot.innerHTML = `<span class="spinner sm"></span>`;
  } else {
    slot.innerHTML = `<a class="btn sm" href="#/connexion">Connexion</a>`;
  }
}

function renderPwa() {
  $("#installBtn").classList.toggle("hidden", !canInstall());
  const fs = $("#fsBtn");
  const appFs = matchMedia("(display-mode: fullscreen)").matches && !isFullscreen(); // déjà en plein écran (application installée)
  fs.classList.toggle("hidden", !fullscreenSupported() || appFs);
  fs.classList.toggle("is-fs", isFullscreen());
  fs.title = isFullscreen() ? "Quitter le plein écran" : "Plein écran";
}
$("#installBtn").onclick = install;
$("#fsBtn").onclick = toggleFullscreen;
onPwa(renderPwa);
renderPwa();

addEventListener("hashchange", route);
onAuth(renderUser);

(async () => {
  try { await initSupabase(); } catch (e) { console.error("Supabase :", e); }
  renderUser();
  route();
})();

