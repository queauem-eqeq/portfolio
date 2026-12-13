import { configured, session, signIn, signUp, resetPassword, updatePassword } from "../supa.js";
import { esc, toast, go } from "../ui.js";

export async function render(root, { tab }) {
  if (!configured) {
    root.innerHTML = `<div class="page narrow"><h2 class="display sm">Comptes joueurs</h2><p class="muted">Les comptes nécessitent la configuration Supabase (voir LISEZ-MOI.md).</p><a class="btn" href="#/">Retour</a></div>`;
    return;
  }
  const back = () => { const r = sessionStorage.getItem("returnTo"); sessionStorage.removeItem("returnTo"); go(r && !r.includes("connexion") && !r.includes("inscription") ? r : "#/"); };

  if (tab === "reset") {
    root.innerHTML = `<div class="page auth"><div class="auth-card">
      <p class="label">Mot de passe</p><h1 class="display sm">Nouveau mot de passe</h1>
      <form class="form"><label class="field"><span class="label">Nouveau mot de passe</span><input name="pw" type="password" minlength="6" required autocomplete="new-password"></label>
      <button class="btn primary block">Enregistrer</button><p class="err"></p></form></div></div>`;
    root.querySelector("form").onsubmit = async (e) => {
      e.preventDefault();
      try { await updatePassword(e.target.pw.value); toast("Mot de passe modifié"); go("#/"); }
      catch (err) { root.querySelector(".err").textContent = err.message; }
    };
    return;
  }
  if (session.user) { back(); return; }

  const login = tab === "connexion";
  root.innerHTML = `<div class="page auth">
    <div class="auth-art checker" aria-hidden="true"></div>
    <div class="auth-card">
      <div class="tabs"><a href="#/connexion" class="${login ? "active" : ""}">Connexion</a><a href="#/inscription" class="${login ? "" : "active"}">Créer un compte</a></div>
      <h1 class="display sm">${login ? "Bon retour" : "Rejoindre"}</h1>
      <form class="form" autocomplete="on">
        ${login ? "" : `<label class="field"><span class="label">Pseudo</span><input name="username" required pattern="[A-Za-z0-9_\\-]{3,20}" maxlength="20" autocomplete="username" placeholder="3 à 20 caractères"><small class="muted">Lettres, chiffres, tiret et tiret bas. Visible par les autres joueurs.</small></label>`}
        <label class="field"><span class="label">E-mail</span><input name="email" type="email" required autocomplete="email"></label>
        <label class="field"><span class="label">Mot de passe</span><input name="pw" type="password" required minlength="6" autocomplete="${login ? "current-password" : "new-password"}"></label>
        <button class="btn primary block">${login ? "Se connecter" : "Créer mon compte"}</button>
        <p class="err"></p>
        ${login ? `<button type="button" class="link small" data-forgot>Mot de passe oublié ?</button>` : `<p class="muted small">Votre e-mail sert uniquement à la connexion et à la récupération du mot de passe.</p>`}
      </form>
    </div></div>`;

  const f = root.querySelector("form"), err = root.querySelector(".err");
  f.onsubmit = async (e) => {
    e.preventDefault(); err.textContent = "";
    const btn = f.querySelector(".btn.primary"); btn.disabled = true;
    try {
      if (login) { await signIn(f.email.value.trim(), f.pw.value); toast("Connecté"); back(); }
      else {
        const res = await signUp(f.username.value.trim(), f.email.value.trim(), f.pw.value);
        if (res.session) { toast("Compte créé, bienvenue !"); back(); }
        else root.querySelector(".auth-card").innerHTML = `<p class="label">Presque fini</p><h1 class="display sm">Vérifiez vos e-mails</h1><p>Un lien de confirmation a été envoyé à <b>${esc(f.email.value)}</b>. Cliquez dessus puis revenez vous connecter.</p><a class="btn" href="#/connexion">Connexion</a>`;
      }
    } catch (ex) { err.textContent = ex.message; btn.disabled = false; }
  };
  root.querySelector("[data-forgot]")?.addEventListener("click", async () => {
    const email = f.email.value.trim();
    if (!email) { err.textContent = "Saisissez d'abord votre e-mail ci-dessus."; return; }
    try { await resetPassword(email); toast("E-mail de réinitialisation envoyé"); } catch (ex) { err.textContent = ex.message; }
  });
}
