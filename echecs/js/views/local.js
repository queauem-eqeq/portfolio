import { GameUI } from "../game-ui.js";
import { session, rpc, configured } from "../supa.js";
import { avatar, aiAvatar, esc, tcLabel, speed, resultText, toast, copyText, go, confirmBox } from "../ui.js";
import { play } from "../sound.js";

const LEVELS = { 1: "Débutant", 2: "Intermédiaire", 3: "Confirmé", 4: "Expert" };

export async function render(root, { mode, query }) {
  const ai = mode === "ai";
  const level = Math.min(4, Math.max(1, +query.level || 2));
  let myColor = query.color === "w" ? "white" : query.color === "b" ? "black" : Math.random() < 0.5 ? "white" : "black";
  const initial = Math.round((+query.min || 0) * 60000);
  const inc = (+query.inc || 0) * 1000;
  const autoFlip = !ai && query.flip === "1";

  root.innerHTML = `<div class="page game-page"></div>`;
  let over = false, reqId = 0, saved = false;
  let clock = initial ? { white: initial, black: initial, running: null, at: Date.now() } : null;

  const ui = new GameUI(root.firstElementChild, {
    orientation: ai ? myColor : "white",
    onMove: () => { afterMove(); if (ai) aiTurn(); },
    onFlag: (color) => {
      const winnerCanMate = hasMatingMaterial(color === "white" ? "b" : "w");
      finish(winnerCanMate ? (color === "white" ? "0-1" : "1-0") : "1/2-1/2", "timeout");
    },
  });

  function hasMatingMaterial(side) {
    const board = ui.chess.fen().split(" ")[0];
    const p = board.replace(side === "w" ? /[^PNBRQ]/g : /[^pnbrq]/g, "");
    return !(p === "" || /^[NBnb]$/.test(p));
  }

  // Moteur dans un « worker » pour ne pas bloquer l'interface ni les pendules
  let worker = null;
  if (ai) {
    const chessUrl = import.meta.resolve("chess.js");
    worker = new Worker(new URL("../engine-worker.js", import.meta.url).href + "?chess=" + encodeURIComponent(chessUrl), { type: "module" });
    worker.onmessage = (e) => {
      const { id, uci } = e.data;
      if (id !== reqId || over || !uci) return;
      ui.setMoves([...ui.moves, uci]);
      afterMove();
    };
    worker.onerror = (e) => { console.error(e); toast("Le moteur n'a pas pu démarrer.", "error"); };
  }

  const me = session.profile;
  const meP = { name: me?.username || "Vous", avatar: avatar(me || { username: "Vous" }, 34), rating: me?.rating };
  const aiP = { name: "Ordinateur", avatar: aiAvatar(34), sub: `Niveau ${level} · ${LEVELS[level]}` };
  if (ai) ui.setPlayers(myColor === "white" ? { white: meP, black: aiP } : { white: aiP, black: meP });
  else ui.setPlayers({ white: { name: "Blancs", avatar: `<i class="pc king white avatar-piece"></i>` }, black: { name: "Noirs", avatar: `<i class="pc king black avatar-piece"></i>` } });

  ui.setHead(`<span class="label">${ai ? "Contre l'ordinateur" : "Même écran"}</span><span class="label dim">${initial ? `${tcLabel(initial, inc)} · ${speed(initial, inc)}` : "Sans pendule"}</span>`);
  ui.setMovable(ai ? myColor : "both");
  ui.setClock(clock);

  function updateClock() {
    if (!clock) return;
    const n = ui.moves.length;
    const mover = n % 2 === 1 ? "white" : "black";
    if (n >= 3) { // les pendules tournent à partir du 2e coup de chaque camp
      clock[mover] = Math.max(0, clock[mover] - (Date.now() - clock.at)) + inc;
    }
    clock.at = Date.now();
    clock.running = n >= 2 ? ui.turn : null;
    ui.setClock({ ...clock });
  }

  function afterMove() {
    updateClock();
    if (autoFlip) ui.setOrientation(ui.turn);
    const end = ui.endState();
    if (end) return finish(end.result, end.end);
    status();
  }

  function aiTurn() {
    if (!ai || over || ui.turn === myColor) return;
    status();
    worker.postMessage({ id: ++reqId, fen: ui.chess.fen(), history: ui.moves, level });
  }

  function status() {
    if (over) return;
    const t = ui.turn === "white" ? "Blancs" : "Noirs";
    const txt = ai ? (ui.turn === myColor ? "À vous de jouer" : "L'ordinateur réfléchit…") : `Trait aux ${t}`;
    ui.setStatus(`<div class="status-line ${ai && ui.turn !== myColor ? "thinking" : ""}">${txt}${ui.chess.inCheck() ? ` <b class="accent-text">Échec</b>` : ""}</div>`);
    const acts = [];
    if (ai) acts.push({ label: "Reprendre", title: "Annuler votre dernier coup", cls: "ghost", disabled: ui.moves.length < 1, onClick: takeback });
    acts.push({ label: "Abandonner", cls: "ghost", disabled: ui.moves.length < 1, onClick: resign });
    ui.setActions(acts);
  }

  function takeback() {
    if (over) return;
    reqId++; // annule une réflexion en cours
    let n = ui.moves.length;
    n -= ui.turn === myColor ? 2 : 1;
    ui.setMoves(ui.moves.slice(0, Math.max(0, n)));
    if (clock) { clock.at = Date.now(); clock.running = ui.moves.length >= 2 ? ui.turn : null; ui.setClock({ ...clock }); }
    ui.setMovable(myColor);
    status(); aiTurn();
  }

  async function resign() {
    if (!(await confirmBox("Abandonner", "Voulez-vous vraiment abandonner la partie ?", "Abandonner"))) return;
    const loser = ai ? myColor : ui.turn;
    finish(loser === "white" ? "0-1" : "1-0", "resign");
  }

  async function finish(result, term) {
    if (over) return;
    over = true; reqId++;
    if (clock) { clock.running = null; ui.setClock({ ...clock }); }
    ui.setResult(result);
    play("end");
    let msg = resultText(result, term);
    if (ai) {
      const mine = myColor === "white" ? "1-0" : "0-1";
      msg += result === "1/2-1/2" ? "" : result === mine ? " — Bravo !" : "";
    }
    ui.setStatus(`<div class="result-box"><div class="result-score">${result.replace("1/2", "½")}</div><div>${esc(msg)}</div><div id="saveInfo" class="muted small"></div></div>`);
    ui.setActions([
      { label: "Rejouer", cls: "primary", onClick: () => go(`#/play/${mode}?level=${level}&color=${ai ? (myColor === "white" ? "b" : "w") : ""}&min=${query.min || 0}&inc=${query.inc || 0}&flip=${query.flip || 0}&t=${Date.now()}`) },
      { label: "Copier le PGN", cls: "ghost", onClick: () => copyText(ui.pgn({ Event: ai ? `Contre l'ordinateur (niveau ${level})` : "Partie locale", Date: new Date().toISOString().slice(0, 10).replaceAll("-", "."), White: ai && myColor !== "white" ? "Ordinateur" : meP.name, Black: ai && myColor !== "black" ? "Ordinateur" : ai ? meP.name : "Noirs", Result: result })) },
      { label: "Menu", cls: "ghost", onClick: () => go("#/") },
    ]);
    if (ai && configured && session.user && ui.moves.length >= 2 && !saved) {
      saved = true;
      try {
        const id = await rpc("save_ai_game", {
          p_moves: ui.moves, p_fen: ui.chess.fen(), p_result: result, p_term: term,
          p_level: level, p_color: myColor[0], p_initial: initial, p_increment: inc,
        });
        const el = root.querySelector("#saveInfo");
        if (el) el.innerHTML = `Partie enregistrée dans <a href="#/game/${id}">votre historique</a>.`;
      } catch (e) { console.warn(e); }
    }
  }

  play("start");
  status();
  aiTurn();

  return () => { reqId++; worker?.terminate(); ui.destroy(); };
}
