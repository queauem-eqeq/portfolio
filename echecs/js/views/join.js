import { configured, session, rpc } from "../supa.js";
import { esc, go } from "../ui.js";

export async function render(root, { code }) {
  if (!configured) {
    root.innerHTML = `<div class="page narrow"><h2 class="display sm">Mode en ligne</h2><p class="muted">Le mode en ligne n'est pas encore configuré.</p><a class="btn" href="#/">Retour</a></div>`;
    return;
  }
  if (!session.user) {
    sessionStorage.setItem("returnTo", location.hash);
    root.innerHTML = `<div class="page narrow center">
      <p class="label">Invitation</p><h1 class="display sm">On vous défie</h1>
      <p>Connectez-vous ou créez un compte gratuit pour rejoindre la partie <b class="mono">${esc(code.toUpperCase())}</b>.</p>
      <div class="row center"><a class="btn primary" href="#/connexion">Se connecter</a><a class="btn" href="#/inscription">Créer un compte</a></div></div>`;
    return;
  }
  root.innerHTML = `<div class="page loading"><span class="spinner"></span></div>`;
  try {
    const g = await rpc("join_game", { p_code: code });
    go(`#/game/${g.id}`);
  } catch (e) {
    root.innerHTML = `<div class="page narrow"><h2 class="display sm">Impossible de rejoindre</h2><p class="muted">${esc(e.message)}</p><a class="btn" href="#/">Retour</a></div>`;
  }
}
