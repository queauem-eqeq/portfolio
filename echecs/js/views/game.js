import { GameUI } from "../game-ui.js";
import { configured, sb, session, rpc, getProfiles, profileCache, serverNow, syncTime, loadMyProfile, onAuth } from "../supa.js";
import { avatar, aiAvatar, esc, tcLabel, speed, resultText, toast, copyText, go, confirmBox } from "../ui.js";
import { play } from "../sound.js";

const LEVELS = { 1: "Débutant", 2: "Intermédiaire", 3: "Confirmé", 4: "Expert" };

export async function render(root, { id }) {
  if (!configured) {
    root.innerHTML = `<div class="page narrow"><h2 class="display sm">Mode en ligne</h2><p class="muted">Le mode en ligne n'est pas encore configuré (voir LISEZ-MOI.md).</p><a class="btn" href="#/">Retour</a></div>`;
    return;
  }
  root.innerHTML = `<div class="page game-page"></div>`;
  let g = null, myColor = null, destroyed = false, online = new Set(), rematch = null, firstApply = true;
  let pending = false;

  const ui = new GameUI(root.firstElementChild, {
    onMove: (uci) => sendMove(uci),
    onFlag: () => claim(),
  });

  const uid = () => session.user?.id || null;
  const offset = () => serverNow() - Date.now();

  async function load() {
    const { data, error } = await sb.from("games").select("*").eq("id", id).maybeSingle();
    if (destroyed) return;
    if (error || !data) {
      root.innerHTML = `<div class="page narrow"><h2 class="display sm">Partie introuvable</h2><a class="btn" href="#/">Retour</a></div>`;
      return;
    }
    await apply(data);
  }

  async function apply(row) {
    if (destroyed) return;
    if (g && row.moves.length < g.moves.length && row.status === g.status) return; // ancienne version
    const prevStatus = g?.status;
    const changedPlayers = !g || g.white !== row.white || g.black !== row.black || (prevStatus !== row.status && row.status === "finished");
    g = row;
    myColor = uid() && row.white === uid() ? "white" : uid() && row.black === uid() ? "black" : null;
    if (firstApply) { ui.setOrientation(myColor || "white"); firstApply = false; }

    if (changedPlayers) {
      if (row.status === "finished") { profileCache.delete(row.white); profileCache.delete(row.black); }
      await getProfiles([row.white, row.black]);
    }
    renderPlayers();
    ui.setMoves(row.moves);
    ui.setMovable(row.status === "active" && myColor ? myColor : null);

    if (row.initial_ms > 0) {
      const running = row.status === "active" && row.moves.length >= 2 ? (row.moves.length % 2 ? "black" : "white") : null;
      ui.setClock({ white: row.white_ms, black: row.black_ms, running, at: row.last_move_at ? Date.parse(row.last_move_at) - offset() : Date.now() });
    } else ui.setClock(null);

    if (row.status === "finished" || row.status === "aborted") ui.setResult(row.status === "aborted" ? "—" : row.result.replace("1/2-1/2", "½-½"));
    if (prevStatus === "waiting" && row.status === "active") { play("start"); if (document.hidden) document.title = "▶ Partie commencée — Échiquier"; }
    if (prevStatus === "active" && (row.status === "finished" || row.status === "aborted")) { play("end"); if (myColor) loadMyProfile(); }
    if (row.rematch_id && (!rematch || rematch.id !== row.rematch_id)) {
      const { data } = await sb.from("games").select("*").eq("id", row.rematch_id).maybeSingle();
      rematch = data;
      if (rematch?.reserved_for === uid()) play("notify");
    }
    renderPanel();
  }

  function playerInfo(color) {
    const pid = g[color];
    if (g.mode === "ai" && !pid) return { name: "Ordinateur", avatar: aiAvatar(34), sub: `Niveau ${g.ai_level} · ${LEVELS[g.ai_level] || ""}` };
    if (!pid) return { name: "En attente…", avatar: `<span class="avatar avatar-empty" style="width:34px;height:34px"></span>` };
    const p = profileCache.get(pid);
    const rating = g[color + "_rating"] || p?.rating;
    return {
      name: p?.username || "?", href: p ? `#/@/${encodeURIComponent(p.username)}` : null, avatar: avatar(p, 34),
      rating: g.mode === "online" ? rating : null, diff: g.status === "finished" && g.rated && g.mode === "online" ? g[color + "_diff"] : null,
      online: g.mode === "online" && g.status !== "finished" ? online.has(pid) : null,
    };
  }
  const renderPlayers = () => ui.setPlayers({ white: playerInfo("white"), black: playerInfo("black") });

  function renderPanel() {
    const tc = g.initial_ms ? `${tcLabel(g.initial_ms, g.increment_ms)} · ${speed(g.initial_ms, g.increment_ms)}` : "Sans pendule";
    ui.setHead(`<span class="label">${g.mode === "ai" ? "Contre l'ordinateur" : g.rated ? "Partie classée" : "Partie amicale"}</span><span class="label dim">${tc}</span>`);
    const st = g.status;
    let status = "", extra = "", actions = [];

    if (st === "waiting") {
      const link = `${location.origin}${location.pathname}#/join/${g.code}`;
      if (myColor) {
        status = g.is_open
          ? `<div class="status-line searching">Recherche d'un adversaire<span class="dots"></span></div><p class="muted small">Votre offre est visible dans « Parties ouvertes ». La partie démarre dès qu'un joueur l'accepte.</p>`
          : `<div class="status-line">En attente de votre adversaire</div>`;
        if (!g.is_open) {
          extra = `<div class="invite">
            <span class="label">Lien à envoyer</span>
            <div class="invite-link mono">${esc(link)}</div>
            <div class="invite-code"><span class="label">Code</span><b class="mono">${esc(g.code)}</b></div>
            <div class="row"><button class="btn primary" data-copy>Copier le lien</button>${navigator.share ? `<button class="btn" data-share>Partager</button>` : ""}</div>
          </div>`;
        }
        actions = [{ label: "Annuler", cls: "ghost", onClick: abort }];
      } else {
        status = `<div class="status-line">Partie en attente d'un adversaire</div>`;
        actions = uid() ? [{ label: "Rejoindre la partie", cls: "primary", onClick: join }] : [{ label: "Se connecter pour jouer", cls: "primary", onClick: () => { sessionStorage.setItem("returnTo", location.hash); go("#/connexion"); } }];
      }
    } else if (st === "active") {
      const turn = g.moves.length % 2 ? "black" : "white";
      const inCheck = ui.chess.inCheck();
      if (myColor) {
        status = `<div class="status-line ${turn === myColor ? "your-turn" : ""}">${turn === myColor ? "À vous de jouer" : "Au tour de l'adversaire"}${inCheck ? ` <b class="accent-text">Échec</b>` : ""}</div>`;
        if (g.moves.length < 2) status += `<p class="muted small" data-firstmove>${turn === myColor ? "Jouez votre premier coup" : "L'adversaire doit jouer son premier coup"} (<span data-countdown></span> s), sinon la partie est annulée.</p>`;
        const myLetter = myColor[0];
        if (g.draw_offer && g.draw_offer !== myLetter) {
          extra = `<div class="offer"><span>Votre adversaire propose la nulle.</span><div class="row"><button class="btn primary" data-draw-yes>Accepter</button><button class="btn ghost" data-draw-no>Refuser</button></div></div>`;
        } else if (g.draw_offer === myLetter) extra = `<div class="offer muted">Proposition de nulle envoyée.</div>`;
        actions = g.moves.length < 2
          ? [{ label: "Annuler la partie", cls: "ghost", onClick: abort }]
          : [{ label: "½ Nulle", title: "Proposer la nulle", cls: "ghost", disabled: g.draw_offer === myLetter, onClick: offerDraw },
             { label: "Abandonner", cls: "ghost", onClick: resign }];
      } else {
        status = `<div class="status-line">Trait aux ${turn === "white" ? "Blancs" : "Noirs"}${inCheck ? ` <b class="accent-text">Échec</b>` : ""}</div><p class="muted small">Vous regardez cette partie en spectateur.</p>`;
      }
    } else {
      const r = g.status === "aborted" ? "Partie annulée" : resultText(g.result, g.termination);
      let mine = "";
      if (myColor && g.status === "finished" && g.result !== "1/2-1/2") mine = (g.result === "1-0") === (myColor === "white") ? "Victoire !" : "Défaite";
      status = `<div class="result-box">${g.status === "finished" ? `<div class="result-score">${g.result.replace("1/2", "½").replace("1/2", "½")}</div>` : ""}<div>${esc(r)}</div>${mine ? `<div class="result-me">${mine}</div>` : ""}</div>`;
      if (myColor && g.mode === "online" && rematch) {
        if (rematch.reserved_for === uid() && rematch.status === "waiting") {
          extra = `<div class="offer"><span>Votre adversaire propose une revanche.</span><div class="row"><button class="btn primary" data-rematch-yes>Accepter</button></div></div>`;
        } else if (rematch.status !== "waiting") {
          extra = `<div class="offer"><a class="btn block" href="#/game/${rematch.id}">Voir la revanche →</a></div>`;
        }
      }
      if (myColor && g.mode === "online" && !rematch) actions.push({ label: "Revanche", cls: "primary", onClick: offerRematch });
      actions.push({ label: "Copier le PGN", cls: "ghost", onClick: copyPgn });
      actions.push({ label: "Nouvelle partie", cls: "ghost", onClick: () => go("#/") });
    }
    ui.setStatus(status);
    const ex = ui.setExtra(extra);
    ex.querySelector("[data-copy]")?.addEventListener("click", () => copyText(`${location.origin}${location.pathname}#/join/${g.code}`));
    ex.querySelector("[data-share]")?.addEventListener("click", () => navigator.share({ title: "Partie d'échecs", text: "Je vous défie aux échecs !", url: `${location.origin}${location.pathname}#/join/${g.code}` }).catch(() => {}));
    ex.querySelector("[data-draw-yes]")?.addEventListener("click", offerDraw);
    ex.querySelector("[data-draw-no]")?.addEventListener("click", () => act("decline_draw"));
    ex.querySelector("[data-rematch-yes]")?.addEventListener("click", async () => {
      try { const n = await rpc("join_game", { p_id: rematch.id }); go(`#/game/${n.id}`); } catch (e) { toast(e.message, "error"); }
    });
    ui.setActions(actions);
  }

  /* ---------- Actions ---------- */
  async function act(name, args = {}) {
    try { const row = await rpc(name, { p_id: id, ...args }); if (row) await apply(row); return row; }
    catch (e) { toast(e.message, "error"); load(); }
  }
  async function sendMove(uci) {
    const end = ui.endState();
    pending = true;
    try {
      const row = await rpc("play_move", {
        p_id: id, p_uci: uci, p_ply: ui.moves.length - 1, p_fen: ui.chess.fen(),
        p_end: end?.end ?? null, p_result: end?.result ?? null,
      });
      pending = false;
      await apply(row);
    } catch (e) { pending = false; toast(e.message, "error"); load(); }
  }
  let claimT = null;
  async function claim() {
    clearTimeout(claimT);
    const row = await act("claim_timeout");
    if (row && row.status === "active") claimT = setTimeout(claim, 1000); // décalage d'horloge : on réessaie
  }
  const abort = async () => { await act("abort_game"); if (g?.is_open && g.status === "aborted") go("#/"); };
  const join = async () => { try { const row = await rpc("join_game", { p_id: id }); await apply(row); } catch (e) { toast(e.message, "error"); } };
  const offerDraw = () => act("offer_draw");
  const resign = async () => { if (await confirmBox("Abandonner", "Voulez-vous vraiment abandonner ?", "Abandonner")) act("resign_game"); };
  async function offerRematch() {
    try {
      let n = await rpc("offer_rematch", { p_id: id });
      if (n.reserved_for === uid()) n = await rpc("join_game", { p_id: n.id }); // les deux ont cliqué en même temps
      go(`#/game/${n.id}`);
    } catch (e) { toast(e.message, "error"); }
  }
  function copyPgn() {
    const w = playerInfo("white"), b = playerInfo("black");
    copyText(ui.pgn({
      Event: g.mode === "ai" ? "Contre l'ordinateur" : g.rated ? "Partie classée" : "Partie amicale",
      Site: location.href, Date: (g.ended_at || g.created_at).slice(0, 10).replaceAll("-", "."),
      White: w.name, Black: b.name, Result: g.result || "*",
      TimeControl: g.initial_ms ? `${g.initial_ms / 1000}+${g.increment_ms / 1000}` : "-",
      ...(g.white_rating ? { WhiteElo: g.white_rating } : {}), ...(g.black_rating ? { BlackElo: g.black_rating } : {}),
    }));
  }

  /* ---------- Temps réel ---------- */
  await syncTime().catch(() => {});
  await load();
  if (destroyed || !g) return () => { destroyed = true; ui.destroy(); };

  const key = uid() || "spectateur-" + Math.random().toString(36).slice(2);
  const ch = sb.channel(`game-${id}`, { config: { presence: { key } } })
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "games", filter: `id=eq.${id}` }, (p) => { if (!pending) apply(p.new); })
    .on("presence", { event: "sync" }, () => { online = new Set(Object.keys(ch.presenceState())); if (g) renderPlayers(); })
    .subscribe(async (s) => { if (s === "SUBSCRIBED") { await ch.track({ at: Date.now() }); load(); } });

  // Filet de sécurité si le temps réel décroche + compte à rebours du premier coup
  const poll = setInterval(() => { if (!document.hidden && g && g.status !== "finished" && g.status !== "aborted") load(); }, 8000);
  const ticker = setInterval(() => {
    if (!g || g.status !== "active" || g.moves.length >= 2) return;
    const left = Math.ceil((30000 - (serverNow() - Date.parse(g.last_move_at))) / 1000);
    const el = root.querySelector("[data-countdown]");
    if (el) el.textContent = Math.max(0, left);
    if (left <= -1 && !claimT) claim();
  }, 500);
  const onVis = () => { if (!document.hidden) { document.title = "Échiquier — échecs en ligne"; load(); } };
  document.addEventListener("visibilitychange", onVis);
  const offAuth = onAuth(() => g && apply(g));

  return () => {
    destroyed = true;
    clearInterval(poll); clearInterval(ticker); clearTimeout(claimT);
    document.removeEventListener("visibilitychange", onVis);
    offAuth();
    sb.removeChannel(ch);
    // une recherche de partie rapide est annulée quand on quitte la page
    if (g && g.status === "waiting" && g.is_open && g.creator === uid()) rpc("abort_game", { p_id: id }).catch(() => {});
    ui.destroy();
  };
}
