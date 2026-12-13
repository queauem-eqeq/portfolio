import { configured, sb, session, getProfiles } from "../supa.js";
import { avatar, aiAvatar, esc, tcLabel, speed, timeAgo, TERMINATIONS } from "../ui.js";

const PAGE = 20;

export async function render(root, { username }) {
  if (!configured) { root.innerHTML = `<div class="page narrow"><p class="muted">Les profils seront disponibles une fois le mode en ligne configuré.</p></div>`; return; }
  root.innerHTML = `<div class="page loading"><span class="spinner"></span></div>`;
  const { data: p } = await sb.from("profiles").select("*").ilike("username", username.replace(/[_%\\]/g, "\\$&")).maybeSingle();
  if (!p) { root.innerHTML = `<div class="page narrow"><h2 class="display sm">Joueur introuvable</h2><a class="btn" href="#/classement">Classement</a></div>`; return; }
  const me = session.user?.id === p.id;
  const pct = (n) => (p.games ? Math.round((100 * n) / p.games) : 0);

  root.innerHTML = `<div class="page profile">
    <section class="profile-head">
      <div class="profile-photo">${avatar(p, 128, "xl")}</div>
      <div class="profile-id">
        <p class="label">Joueur${me ? " · votre profil" : ""}</p>
        <h1 class="display">${esc(p.username)}</h1>
        ${p.bio ? `<p class="bio">${esc(p.bio)}</p>` : ""}
        <p class="label dim">Membre depuis ${new Date(p.created_at).toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}</p>
        ${me ? `<a class="btn sm" href="#/reglages">Modifier le profil</a>` : ""}
      </div>
      <div class="profile-rating"><span class="label">Elo</span><span class="rating-big">${p.rating}</span></div>
    </section>

    <section class="stats">
      <div class="stat"><span class="label">Parties classées</span><b>${p.games}</b></div>
      <div class="stat"><span class="label">Victoires</span><b>${p.wins}</b><i class="bar"><s style="width:${pct(p.wins)}%"></s></i></div>
      <div class="stat"><span class="label">Nulles</span><b>${p.draws}</b><i class="bar"><s style="width:${pct(p.draws)}%"></s></i></div>
      <div class="stat"><span class="label">Défaites</span><b>${p.losses}</b><i class="bar"><s style="width:${pct(p.losses)}%"></s></i></div>
    </section>

    <section class="block">
      <div class="block-head"><h2 class="label">Évolution du classement</h2></div>
      <div id="chart" class="chart"><div class="empty">—</div></div>
    </section>

    <section class="block">
      <div class="block-head"><h2 class="label">Historique des parties</h2><span class="label dim" id="count"></span></div>
      <div id="games" class="list games-list"></div>
      <button class="btn block hidden" id="more">Afficher plus</button>
    </section>
  </div>`;

  // Courbe Elo (parties classées terminées, des plus anciennes aux plus récentes)
  sb.from("games").select("white,black,white_rating,black_rating,white_diff,black_diff,ended_at")
    .eq("status", "finished").eq("mode", "online").eq("rated", true).or(`white.eq.${p.id},black.eq.${p.id}`)
    .order("ended_at", { ascending: false }).limit(100)
    .then(({ data }) => {
      const pts = (data || []).reverse().map((g) => (g.white === p.id ? g.white_rating + g.white_diff : g.black_rating + g.black_diff));
      if (pts.length) pts.unshift((data[0].white === p.id ? data[0].white_rating : data[0].black_rating));
      root.querySelector("#chart").innerHTML = pts.length >= 2 ? chart(pts) : `<div class="empty">La courbe apparaîtra après quelques parties classées.</div>`;
    });

  let offset = 0;
  const box = root.querySelector("#games"), more = root.querySelector("#more");
  async function loadGames() {
    more.disabled = true;
    const { data, count } = await sb.from("games").select("*", { count: "exact" })
      .eq("status", "finished").or(`white.eq.${p.id},black.eq.${p.id}`)
      .order("ended_at", { ascending: false }).range(offset, offset + PAGE - 1);
    const rows = data || [];
    root.querySelector("#count").textContent = count != null ? `${count} partie${count > 1 ? "s" : ""}` : "";
    const opps = await getProfiles(rows.map((g) => (g.white === p.id ? g.black : g.white)));
    box.insertAdjacentHTML("beforeend", rows.map((g, i) => gameRow(g, p.id, opps[i])).join(""));
    if (!offset && !rows.length) box.innerHTML = `<div class="empty">Aucune partie terminée.</div>`;
    offset += rows.length;
    more.classList.toggle("hidden", count == null || offset >= count);
    more.disabled = false;
  }
  more.onclick = loadGames;
  loadGames();
}

function gameRow(g, pid, opp) {
  const color = g.white === pid ? "white" : "black";
  const won = g.result === "1/2-1/2" ? 0 : (g.result === "1-0") === (color === "white") ? 1 : -1;
  const diff = g.mode === "online" && g.rated ? g[color + "_diff"] : null;
  const oppName = g.mode === "ai" ? `Ordinateur · niv. ${g.ai_level}` : opp ? esc(opp.username) : "Joueur supprimé";
  const oppRating = g.mode === "online" ? g[(color === "white" ? "black" : "white") + "_rating"] : null;
  return `<a class="row-item game-row" href="#/game/${g.id}">
    <span class="res ${won > 0 ? "win" : won < 0 ? "loss" : "draw"}">${won > 0 ? "V" : won < 0 ? "D" : "N"}</span>
    <i class="pc king ${color} sm" title="${color === "white" ? "Blancs" : "Noirs"}"></i>
    ${g.mode === "ai" ? aiAvatar(26) : avatar(opp, 26)}
    <span class="grow"><b>${oppName}</b>${oppRating ? ` <span class="dim mono">${oppRating}</span>` : ""}<br><span class="dim small">${esc(TERMINATIONS[g.termination] || "")} · ${Math.ceil(g.moves.length / 2)} coups · ${timeAgo(g.ended_at)}</span></span>
    <span class="mono hide-sm">${tcLabel(g.initial_ms, g.increment_ms)}</span>
    <span class="tag hide-sm">${g.mode === "ai" ? "IA" : speed(g.initial_ms, g.increment_ms)}</span>
    <span class="rdiff mono ${diff > 0 ? "up" : diff < 0 ? "down" : ""}">${diff == null ? "" : (diff > 0 ? "+" : "") + diff}</span>
  </a>`;
}

function chart(pts) {
  const W = 640, H = 160, P = 8;
  const min = Math.min(...pts) - 10, max = Math.max(...pts) + 10;
  const x = (i) => P + (i * (W - 2 * P)) / (pts.length - 1);
  const y = (v) => H - P - ((v - min) * (H - 2 * P)) / (max - min || 1);
  const d = pts.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="chart-svg">
    <path d="${d} L${x(pts.length - 1)} ${H} L${x(0)} ${H}Z" class="chart-area"/>
    <path d="${d}" class="chart-line" vector-effect="non-scaling-stroke"/></svg>
    <div class="chart-legend mono"><span>${Math.max(...pts)} max</span><span>${pts.at(-1)} actuel</span><span>${Math.min(...pts)} min</span></div>`;
}
