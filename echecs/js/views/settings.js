import { Chessground } from "chessground";
import { prefs, setPrefs, BOARDS, PIECE_COLORS, ACCENTS, DEFAULTS, boardSvg } from "../prefs.js";
import { PIECE_SETS, pieceSvg, svgUrl } from "../pieces.js";
import { configured, sb, session, loadMyProfile, uploadAvatar, signOut, updatePassword, onAuth, rpc } from "../supa.js";
import { avatar, esc, toast, go, confirmBox } from "../ui.js";
import { onPwa, canInstall, install, isStandalone, isIOS, toggleFullscreen, fullscreenSupported, isFullscreen } from "../pwa.js";

const SAMPLE = "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 3 5";

export async function render(root) {
  root.innerHTML = `<div class="page settings">
    <div class="page-head"><p class="label">Préférences</p><h1 class="display">Réglages</h1></div>
    <div class="settings-grid">
      <div class="preview-col">
        <div class="preview-board cg-wrap"></div>
        <p class="label dim center">Aperçu en direct · réglages enregistrés automatiquement</p>
      </div>
      <div class="settings-col">
        <section class="block">
          <h2 class="label">Style des pièces</h2>
          <div class="choice-grid sets" id="sets"></div>
        </section>
        <section class="block">
          <h2 class="label">Couleurs des pièces</h2>
          <div class="chips" id="pcolors"></div>
          <div class="color-pickers">
            <label><span class="label">Blancs · fond</span><input type="color" data-k="whiteFill"></label>
            <label><span class="label">Blancs · trait</span><input type="color" data-k="whiteLine"></label>
            <label><span class="label">Noirs · fond</span><input type="color" data-k="blackFill"></label>
            <label><span class="label">Noirs · trait</span><input type="color" data-k="blackLine"></label>
          </div>
        </section>
        <section class="block">
          <h2 class="label">Plateau</h2>
          <div class="choice-grid boards" id="boards"></div>
          <div class="color-pickers">
            <label><span class="label">Cases claires</span><input type="color" data-k="boardLight"></label>
            <label><span class="label">Cases foncées</span><input type="color" data-k="boardDark"></label>
            <label class="switch inline"><input type="checkbox" id="hatch"><span></span>Cases hachurées</label>
          </div>
        </section>
        <section class="block">
          <h2 class="label">Couleur d'accent</h2>
          <div class="chips" id="accents"></div>
        </section>
        <section class="block">
          <h2 class="label">Jeu</h2>
          <div class="toggles">
            ${[["coords", "Coordonnées sur le plateau"], ["showDests", "Afficher les coups possibles"], ["premoves", "Pré-coups (jouer pendant le tour adverse)"],
               ["autoQueen", "Promotion automatique en dame"], ["animation", "Animations"], ["sound", "Sons"]]
              .map(([k, l]) => `<label class="switch"><input type="checkbox" data-t="${k}"><span></span>${l}</label>`).join("")}
          </div>
          <button class="btn ghost sm" id="resetPrefs">Réinitialiser l'apparence</button>
        </section>
        <section class="block" id="app"></section>
        <section class="block" id="account"></section>
      </div>
    </div></div>`;

  const cg = Chessground(root.querySelector(".preview-board"), {
    fen: SAMPLE, viewOnly: true, coordinates: true, lastMove: ["g1", "f3"], drawable: { enabled: false },
  });
  const ro = new ResizeObserver(() => cg.redrawAll()); ro.observe(root.querySelector(".preview-board"));

  const $ = (s) => root.querySelector(s);

  function paint() {
    $("#sets").innerHTML = Object.entries(PIECE_SETS).map(([k, name]) => `
      <button class="choice ${prefs.pieceSet === k ? "on" : ""}" data-set="${k}">
        <span class="set-prev" style="background:${prefs.boardLight}">
          <i style='background-image:${svgUrl(pieceSvg(k, "knight", prefs.whiteFill, prefs.whiteLine))}'></i>
          <i style='background-image:${svgUrl(pieceSvg(k, "queen", prefs.blackFill, prefs.blackLine))}'></i>
        </span><span class="label">${name}</span></button>`).join("");
    $("#pcolors").innerHTML = Object.entries(PIECE_COLORS).map(([k, c]) => `
      <button class="chip ${prefs.pieceColors === k ? "on" : ""}" data-pc="${k}"><i style="background:${c.whiteFill};border-color:${c.whiteLine}"></i><i style="background:${c.blackFill};border-color:${c.blackLine}"></i>${c.name}</button>`).join("")
      + `<button class="chip ${prefs.pieceColors === "custom" ? "on" : ""}" disabled>Perso</button>`;
    $("#boards").innerHTML = Object.entries(BOARDS).map(([k, b]) => `
      <button class="choice ${prefs.board === k ? "on" : ""}" data-board="${k}">
        <span class="board-prev" style='background-image:${svgUrl(boardSvg(b.light, b.dark, b.pattern || ""))}'></span><span class="label">${b.name}</span></button>`).join("");
    $("#accents").innerHTML = ACCENTS.map((c) => `<button class="swatch ${prefs.accent === c ? "on" : ""}" data-accent="${c}" style="background:${c}" aria-label="${c}"></button>`).join("")
      + `<label class="swatch picker" title="Autre couleur"><input type="color" id="accentPick" value="${prefs.accent}"></label>`;
    root.querySelectorAll("input[type=color][data-k]").forEach((i) => (i.value = prefs[i.dataset.k]));
    root.querySelectorAll("[data-t]").forEach((i) => (i.checked = !!prefs[i.dataset.t]));
    $("#hatch").checked = prefs.boardPattern === "hatch";
    cg.set({ coordinates: prefs.coords });
  }
  paint();

  root.addEventListener("click", (e) => {
    const t = e.target.closest("[data-set],[data-pc],[data-board],[data-accent]");
    if (!t) return;
    if (t.dataset.set) setPrefs({ pieceSet: t.dataset.set });
    else if (t.dataset.pc) { const c = PIECE_COLORS[t.dataset.pc]; setPrefs({ pieceColors: t.dataset.pc, whiteFill: c.whiteFill, whiteLine: c.whiteLine, blackFill: c.blackFill, blackLine: c.blackLine }); }
    else if (t.dataset.board) { const b = BOARDS[t.dataset.board]; setPrefs({ board: t.dataset.board, boardLight: b.light, boardDark: b.dark, boardPattern: b.pattern || "" }); }
    else if (t.dataset.accent) setPrefs({ accent: t.dataset.accent });
    paint();
  });
  root.addEventListener("input", (e) => {
    const i = e.target;
    if (i.dataset.k) {
      const patch = { [i.dataset.k]: i.value };
      if (i.dataset.k.startsWith("board")) patch.board = "custom"; else patch.pieceColors = "custom";
      setPrefs(patch);
      clearTimeout(paint._t); paint._t = setTimeout(paint, 250);
    } else if (i.id === "accentPick") { setPrefs({ accent: i.value }); }
  });
  root.addEventListener("change", (e) => {
    const i = e.target;
    if (i.dataset.t) { setPrefs({ [i.dataset.t]: i.checked }); paint(); }
    else if (i.id === "hatch") { setPrefs({ boardPattern: i.checked ? "hatch" : "" }); paint(); }
    else if (i.id === "accentPick") paint();
  });
  $("#resetPrefs").onclick = () => { setPrefs({ ...DEFAULTS }); paint(); };

  /* ---------- Compte ---------- */
  function paintAccount() {
    const acc = $("#account");
    if (!configured) { acc.innerHTML = `<h2 class="label">Compte</h2><p class="muted small">Les comptes seront disponibles une fois le mode en ligne configuré. Vos réglages sont mémorisés sur cet appareil.</p>`; return; }
    const p = session.profile;
    if (!p) { acc.innerHTML = `<h2 class="label">Compte</h2><p class="muted small">Connectez-vous pour retrouver vos réglages sur tous vos appareils.</p><div class="row"><a class="btn primary" href="#/connexion">Connexion</a><a class="btn" href="#/inscription">Créer un compte</a></div>`; return; }
    acc.innerHTML = `<h2 class="label">Compte</h2>
      <div class="account-photo">${avatar(p, 88, "xl")}<div>
        <label class="btn sm">Changer la photo<input type="file" accept="image/*" id="photo" hidden></label>
        ${p.avatar_url ? `<button class="btn ghost sm" id="rmPhoto">Retirer</button>` : ""}
        <p class="muted small">JPG ou PNG, recadrée en carré.</p></div></div>
      <form class="form" id="profForm">
        <label class="field"><span class="label">Pseudo</span><input name="username" value="${esc(p.username)}" required pattern="[A-Za-z0-9_\\-]{3,20}" maxlength="20"></label>
        <label class="field"><span class="label">Bio</span><textarea name="bio" maxlength="300" rows="3" placeholder="Ouverture favorite, club, ville…">${esc(p.bio || "")}</textarea></label>
        <button class="btn primary">Enregistrer le profil</button>
      </form>
      <form class="form" id="pwForm">
        <label class="field"><span class="label">Nouveau mot de passe</span><input name="pw" type="password" minlength="6" autocomplete="new-password" required></label>
        <button class="btn">Changer le mot de passe</button>
      </form>
      <div class="row"><a class="btn ghost" href="#/@/${esc(p.username)}">Voir mon profil</a><button class="btn ghost" id="logout">Se déconnecter</button></div>`;
    $("#photo").onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { toast("Envoi de la photo…"); await uploadAvatar(f); toast("Photo mise à jour"); paintAccount(); }
      catch (err) { toast(err.message, "error"); }
    };
    $("#rmPhoto")?.addEventListener("click", async () => {
      await sb.from("profiles").update({ avatar_url: null }).eq("id", p.id); await loadMyProfile(); paintAccount();
    });
    $("#profForm").onsubmit = async (e) => {
      e.preventDefault();
      const username = e.target.username.value.trim(), bio = e.target.bio.value.trim();
      if (username.toLowerCase() !== p.username.toLowerCase() && !(await rpc("username_available", { p_username: username }))) { toast("Ce pseudo est déjà pris.", "error"); return; }
      const { error } = await sb.from("profiles").update({ username, bio }).eq("id", p.id);
      if (error) toast(error.message.includes("duplicate") ? "Ce pseudo est déjà pris." : error.message, "error");
      else { toast("Profil enregistré"); await loadMyProfile(); paintAccount(); }
    };
    $("#pwForm").onsubmit = async (e) => {
      e.preventDefault();
      try { await updatePassword(e.target.pw.value); toast("Mot de passe modifié"); e.target.reset(); } catch (err) { toast(err.message, "error"); }
    };
    $("#logout").onclick = async () => { if (await confirmBox("Déconnexion", "Se déconnecter de cet appareil ?", "Se déconnecter")) { await signOut(); go("#/"); } };
  }
  paintAccount();
  const off = onAuth(paintAccount);

  /* ---------- Application ---------- */
  function paintApp() {
    const box = $("#app");
    let h = `<h2 class="label">Application</h2><div class="app-box">`;
    if (isStandalone()) h += `<p class="muted small">L'application est installée sur cet appareil et s'ouvre en plein écran.</p>`;
    else if (canInstall()) h += `<p class="muted small">Installez Échiquier comme une application : icône sur l'écran d'accueil, lancement en plein écran, sans barre du navigateur.</p><div class="row"><button class="btn accent" id="doInstall">Installer l'application</button></div>`;
    else if (isIOS()) h += `<p class="muted small">Sur iPhone ou iPad, avec Safari :</p><ol><li>Touchez le bouton <b>Partager</b> (carré avec une flèche).</li><li>Choisissez <b>Sur l'écran d'accueil</b>, puis <b>Ajouter</b>.</li><li>Lancez Échiquier depuis son icône : il s'ouvre sans barre du navigateur.</li></ol>`;
    else h += `<p class="muted small">Pour installer l'application, ouvrez ce site dans Chrome ou Edge, puis menu ⋮ → <b>Installer l'application</b> (ou <b>Ajouter à l'écran d'accueil</b> sur Android).</p>`;
    if (fullscreenSupported() && !(matchMedia("(display-mode: fullscreen)").matches && !isFullscreen()))
      h += `<div class="row"><button class="btn" id="doFs">${isFullscreen() ? "Quitter le plein écran" : "Passer en plein écran"}</button></div>`;
    box.innerHTML = h + `</div>`;
    $("#doInstall")?.addEventListener("click", install);
    $("#doFs")?.addEventListener("click", toggleFullscreen);
  }
  paintApp();
  const offPwa = onPwa(paintApp);

  return () => { off(); offPwa(); ro.disconnect(); cg.destroy(); };
}
