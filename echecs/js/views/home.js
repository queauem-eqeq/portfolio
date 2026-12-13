import { configured, session, sb, rpc, getProfiles, onAuth } from "../supa.js";
import { esc, avatar, tcLabel, speed, modal, toast, go, MINUTES, INCREMENTS, QUICK, $, timeAgo } from "../ui.js";

const LEVELS = { 1: "Débutant", 2: "Intermédiaire", 3: "Confirmé", 4: "Expert" };

export async function render(root) {
  root.innerHTML = `
  <div class="page home">
    <section class="hero">
      <div class="hero-text">
        <p class="label">64 cases · 32 pièces · 1 adversaire</p>
        <h1 class="display">Échecs<br>en ligne</h1>
        <p class="hero-lines mono">Réfléchir. Calculer. Jouer.<br>Partie rapide, défi entre amis ou contre l'ordinateur.</p>
      </div>
      <div class="hero-art" aria-hidden="true">
        <div class="art-a checker"></div><div class="art-b checker fine"></div>
        <div class="art-c"></div><div class="art-d checker"></div><div class="art-e stripes"></div>
      </div>
    </section>

    <div class="home-grid">
      <section class="block">
        <div class="block-head"><h2 class="label">Partie rapide</h2><span class="label dim">${configured ? "Classée · adversaire automatique" : "Mode en ligne à configurer"}</span></div>
        <div class="quick">
          ${QUICK.map(([m, i]) => `<button class="quick-tile" data-m="${m}" data-i="${i}"><span class="qt-tc">${m}+${i}</span><span class="qt-sp">${speed(m * 60000, i * 1000)}</span></button>`).join("")}
        </div>
      </section>

      <section class="block side-actions-home">
        <h2 class="label">Jouer</h2>
        <button class="big-btn" data-act="create"><span>Créer une partie</span><small>Cadence et couleur au choix</small></button>
        <button class="big-btn" data-act="friend"><span>Défier un ami</span><small>Lien d'invitation privé</small></button>
        <button class="big-btn accent" data-act="ai"><span>Contre l'ordinateur</span><small>4 niveaux · hors ligne</small></button>
        <button class="big-btn" data-act="local"><span>Sur le même écran</span><small>Deux joueurs, un appareil</small></button>
        <form class="join-code" autocomplete="off"><input name="code" placeholder="Code d'invitation" maxlength="8" aria-label="Code d'invitation"><button class="btn">Rejoindre</button></form>
      </section>
    </div>

    <div class="home-grid lower">
      <section class="block">
        <div class="block-head"><h2 class="label">Parties ouvertes</h2><span class="label dim live-dot">En direct</span></div>
        <div id="lobby" class="list"><div class="empty">—</div></div>
      </section>
      <section class="block">
        <div id="mine"></div>
        <div class="block-head"><h2 class="label">Meilleurs joueurs</h2><a class="label link" href="#/classement">Tout voir →</a></div>
        <div id="top" class="list"><div class="empty">—</div></div>
      </section>
    </div>
  </div>`;

  const needOnline = () => {
    if (!configured) {
      modal("Mode en ligne", `<p>Le jeu en ligne, les comptes et le classement nécessitent une base Supabase.</p><p class="muted">Suivez le guide du fichier <b>LISEZ-MOI.md</b> puis renseignez <code>js/config.js</code>. En attendant, vous pouvez jouer contre l'ordinateur ou sur le même écran.</p>`);
      return false;
    }
    if (!session.user) { sessionStorage.setItem("returnTo", location.hash || "#/"); go("#/connexion"); return false; }
    return true;
  };

  root.querySelectorAll(".quick-tile").forEach((b) => b.onclick = async () => {
    if (!needOnline()) return;
    b.classList.add("busy");
    try {
      const g = await rpc("quick_pair", { p_initial: Math.round(+b.dataset.m * 60000), p_increment: +b.dataset.i * 1000 });
      go(`#/game/${g.id}`);
    } catch (e) { toast(e.message, "error"); b.classList.remove("busy"); }
  });

  root.querySelector('[data-act="create"]').onclick = () => needOnline() && createDialog(false);
  root.querySelector('[data-act="friend"]').onclick = () => needOnline() && createDialog(true);
  root.querySelector('[data-act="ai"]').onclick = () => aiDialog();
  root.querySelector('[data-act="local"]').onclick = () => localDialog();
  root.querySelector(".join-code").onsubmit = (e) => {
    e.preventDefault();
    const c = e.target.code.value.trim().toUpperCase();
    if (c && needOnline()) go(`#/join/${c}`);
  };

  if (!configured) {
    const msg = `<div class="empty">Disponible après la configuration du mode en ligne (voir LISEZ-MOI).</div>`;
    $("#lobby").innerHTML = msg; $("#top").innerHTML = msg;
    return;
  }

  // Classement (top 5)
  sb.from("profiles").select("id,username,avatar_url,rating,games").gt("games", 0).order("rating", { ascending: false }).limit(5)
    .then(({ data }) => {
      $("#top").innerHTML = (data || []).length ? data.map((p, i) => `
        <a class="row-item" href="#/@/${esc(p.username)}"><span class="rank">${i + 1}</span>${avatar(p, 28)}<span class="grow">${esc(p.username)}</span><span class="mono">${p.rating}</span></a>`).join("")
        : `<div class="empty">Aucune partie classée pour l'instant.</div>`;
    });

  // Lobby en direct
  const loadLobby = async () => {
    const since = new Date(Date.now() - 15 * 60000).toISOString();
    const { data } = await sb.from("games").select("id,creator,initial_ms,increment_ms,rated,created_at,white,black")
      .eq("status", "waiting").eq("is_open", true).gt("created_at", since).order("created_at", { ascending: false }).limit(20);
    const rows = data || [];
    const profs = await getProfiles(rows.map((r) => r.creator));
    const el = $("#lobby"); if (!el) return;
    el.innerHTML = rows.length ? rows.map((g, i) => {
      const p = profs[i]; const mine = g.creator === session.user?.id;
      return `<button class="row-item lobby-item ${mine ? "mine" : ""}" data-id="${g.id}">
        ${avatar(p, 28)}<span class="grow">${esc(p?.username || "?")} <span class="dim mono">${p?.rating || ""}</span></span>
        <span class="mono">${tcLabel(g.initial_ms, g.increment_ms)}</span><span class="tag">${speed(g.initial_ms, g.increment_ms)}</span>
        <span class="tag">${mine ? "Votre offre" : g.rated ? "Classée" : "Amicale"}</span></button>`;
    }).join("") : `<div class="empty">Aucune partie en attente. Lancez une partie rapide : elle apparaîtra ici.</div>`;
    el.querySelectorAll(".lobby-item").forEach((b) => b.onclick = async () => {
      if (!needOnline()) return;
      const id = b.dataset.id;
      if (b.classList.contains("mine")) return go(`#/game/${id}`);
      try { const g = await rpc("join_game", { p_id: id }); go(`#/game/${g.id}`); }
      catch (e) { toast(e.message, "error"); loadLobby(); }
    });
  };
  loadLobby();
  const ch = sb.channel("lobby-" + Math.random().toString(36).slice(2))
    .on("postgres_changes", { event: "*", schema: "public", table: "games" }, () => { clearTimeout(ch._t); ch._t = setTimeout(loadLobby, 300); })
    .subscribe();
  const poll = setInterval(loadLobby, 20000);

  // Mes parties en cours
  const loadMine = async () => {
    const el = $("#mine"); if (!el || !session.user) { if (el) el.innerHTML = ""; return; }
    const uid = session.user.id;
    const { data } = await sb.from("games").select("id,white,black,initial_ms,increment_ms,status,is_open,created_at")
      .in("status", ["active", "waiting"]).or(`white.eq.${uid},black.eq.${uid}`).order("created_at", { ascending: false }).limit(5);
    const rows = (data || []).filter((g) => g.status === "active" || !g.is_open);
    if (!rows.length) { el.innerHTML = ""; return; }
    const opps = await getProfiles(rows.map((g) => (g.white === uid ? g.black : g.white)));
    el.innerHTML = `<div class="block-head"><h2 class="label">Vos parties en cours</h2></div><div class="list">` + rows.map((g, i) => `
      <a class="row-item" href="#/game/${g.id}">${avatar(opps[i], 28)}<span class="grow">${opps[i] ? esc(opps[i].username) : "En attente d'adversaire"}</span>
      <span class="mono">${tcLabel(g.initial_ms, g.increment_ms)}</span><span class="tag ${g.status === "active" ? "hot" : ""}">${g.status === "active" ? "En cours" : "Attente"}</span></a>`).join("") + `</div><div class="sp"></div>`;
  };
  loadMine();
  const offAuth = onAuth(() => { loadMine(); loadLobby(); });

  return () => { sb.removeChannel(ch); clearInterval(poll); offAuth(); };
}

/* ---------- Fenêtres de création ---------- */
const optMin = (sel) => MINUTES.map((m) => `<option value="${m}" ${m === sel ? "selected" : ""}>${m < 1 ? { 0.25: "¼", 0.5: "½" }[m] : m} min</option>`).join("");
const optInc = (sel) => INCREMENTS.map((i) => `<option value="${i}" ${i === sel ? "selected" : ""}>+${i} s</option>`).join("");
const colorPick = `
  <div class="seg" role="radiogroup">
    <label><input type="radio" name="color" value="w"><span><i class="pc king white"></i>Blancs</span></label>
    <label><input type="radio" name="color" value="random" checked><span><i class="pc king white half"></i>Hasard</span></label>
    <label><input type="radio" name="color" value="b"><span><i class="pc king black"></i>Noirs</span></label>
  </div>`;

function createDialog(friend) {
  const m = modal(friend ? "Défier un ami" : "Créer une partie", `
    <form class="form">
      <div class="field-row">
        <label class="field"><span class="label">Temps</span><select name="min">${optMin(5)}</select></label>
        <label class="field"><span class="label">Incrément</span><select name="inc">${optInc(3)}</select></label>
      </div>
      <div class="field"><span class="label">Couleur</span>${colorPick}</div>
      <label class="switch"><input type="checkbox" name="rated" ${friend ? "" : "checked"}><span></span>Partie classée (Elo)</label>
      ${friend ? "" : `<label class="switch"><input type="checkbox" name="open" checked><span></span>Visible dans les parties ouvertes</label>`}
      <button class="btn primary block">${friend ? "Créer le lien d'invitation" : "Créer la partie"}</button>
    </form>`);
  m.el.querySelector("form").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target; const btn = f.querySelector("button.primary"); btn.disabled = true;
    try {
      const g = await rpc("create_game", {
        p_initial: Math.round(+f.min.value * 60000), p_increment: +f.inc.value * 1000,
        p_color: f.color.value, p_open: friend ? false : f.open.checked, p_rated: f.rated.checked,
      });
      m.close(); go(`#/game/${g.id}`);
    } catch (err) { toast(err.message, "error"); btn.disabled = false; }
  };
}

function aiDialog() {
  const m = modal("Contre l'ordinateur", `
    <form class="form">
      <div class="field"><span class="label">Niveau</span>
        <div class="seg levels">${Object.entries(LEVELS).map(([k, v]) => `<label><input type="radio" name="level" value="${k}" ${k === "2" ? "checked" : ""}><span><b>${k}</b>${v}</span></label>`).join("")}</div>
      </div>
      <div class="field"><span class="label">Couleur</span>${colorPick}</div>
      <div class="field-row">
        <label class="field"><span class="label">Temps</span><select name="min"><option value="0" selected>Sans pendule</option>${optMin(-1)}</select></label>
        <label class="field"><span class="label">Incrément</span><select name="inc">${optInc(0)}</select></label>
      </div>
      <button class="btn accent block">Commencer</button>
    </form>`);
  m.el.querySelector("form").onsubmit = (e) => {
    e.preventDefault(); const f = e.target; m.close();
    go(`#/play/ai?level=${f.level.value}&color=${f.color.value}&min=${f.min.value}&inc=${f.inc.value}&t=${Date.now()}`);
  };
}

function localDialog() {
  const m = modal("Sur le même écran", `
    <form class="form">
      <div class="field-row">
        <label class="field"><span class="label">Temps</span><select name="min"><option value="0">Sans pendule</option>${optMin(10)}</select></label>
        <label class="field"><span class="label">Incrément</span><select name="inc">${optInc(0)}</select></label>
      </div>
      <label class="switch"><input type="checkbox" name="flip"><span></span>Retourner le plateau à chaque coup</label>
      <button class="btn primary block">Commencer</button>
    </form>`);
  m.el.querySelector("form").onsubmit = (e) => {
    e.preventDefault(); const f = e.target; m.close();
    go(`#/play/local?min=${f.min.value}&inc=${f.inc.value}&flip=${f.flip.checked ? 1 : 0}&t=${Date.now()}`);
  };
}
