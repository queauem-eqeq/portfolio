import { Chessground } from "chessground";
import { Chess } from "chess.js";
import { prefs, onPrefs } from "./prefs.js";
import { play } from "./sound.js";
import { esc, fmtClock, $ } from "./ui.js";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const ROLE = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const ICON = { first: "⏮", prev: "◀", next: "▶", last: "⏭", flip: "⇅" };

/**
 * Plateau + barres joueurs + pendules + matériel + liste des coups + navigation.
 * Le contrôleur (partie en ligne / ordinateur) fournit :
 *   onMove(uci, ui)   coup joué par l'utilisateur (déjà appliqué localement)
 *   onFlag(color)     une pendule arrive à zéro
 */
export class GameUI {
  constructor(root, { orientation = "white", onMove, onFlag } = {}) {
    this.onMove = onMove; this.onFlag = onFlag;
    this.orientation = orientation;
    this.movable = null;
    this.players = { white: {}, black: {} };
    this.result = null;
    this.clock = null; this.flagged = {};
    this.reset();

    root.innerHTML = `
    <div class="game-layout">
      <section class="board-col">
        <div class="pbar" data-pos="top"><div class="pinfo"></div><div class="pmat"></div><div class="clock"></div></div>
        <div class="board-box">
          <div class="cg-wrap board"></div>
          <div class="promo hidden"></div>
        </div>
        <div class="pbar" data-pos="bottom"><div class="pinfo"></div><div class="pmat"></div><div class="clock"></div></div>
      </section>
      <aside class="side-col">
        <div class="side-head"></div>
        <div class="moves" tabindex="0"></div>
        <div class="nav">
          ${["first", "prev", "next", "last", "flip"].map((k) => `<button class="nav-btn" data-nav="${k}" aria-label="${k}">${ICON[k]}</button>`).join("")}
        </div>
        <div class="side-status"></div>
        <div class="side-extra"></div>
        <div class="side-actions"></div>
      </aside>
    </div>`;
    this.root = root;
    this.el = {
      board: $(".board", root), promo: $(".promo", root),
      top: $('[data-pos="top"]', root), bottom: $('[data-pos="bottom"]', root),
      head: $(".side-head", root), moves: $(".moves", root), status: $(".side-status", root),
      extra: $(".side-extra", root), actions: $(".side-actions", root),
    };

    this.cg = Chessground(this.el.board, {
      fen: START, orientation: this.orientation, coordinates: true,
      animation: { enabled: prefs.animation, duration: 180 },
      highlight: { lastMove: true, check: true },
      movable: { free: false, color: undefined, showDests: prefs.showDests, events: { after: (o, d) => this.userMove(o, d) } },
      premovable: { enabled: prefs.premoves },
      draggable: { showGhost: true },
      drawable: { enabled: true },
    });

    root.querySelector(".nav").addEventListener("click", (e) => {
      const b = e.target.closest("[data-nav]"); if (!b) return;
      this.nav(b.dataset.nav);
    });
    this.el.moves.addEventListener("click", (e) => {
      const b = e.target.closest("[data-ply]"); if (b) this.goTo(+b.dataset.ply);
    });
    this.onKey = (e) => {
      if (e.target.closest("input,textarea,select")) return;
      const k = { ArrowLeft: "prev", ArrowRight: "next", ArrowUp: "first", ArrowDown: "last", Home: "first", End: "last", f: "flip" }[e.key];
      if (k) { e.preventDefault(); this.nav(k); }
    };
    addEventListener("keydown", this.onKey);
    this.offPrefs = onPrefs(() => {
      this.cg.set({ animation: { enabled: prefs.animation }, movable: { showDests: prefs.showDests }, premovable: { enabled: prefs.premoves } });
    });
    this.tick = setInterval(() => this.renderClocks(), 100);
    this.ro = new ResizeObserver(() => this.cg.redrawAll());
    this.ro.observe(this.el.board);
    this.renderAll();
  }

  destroy() {
    clearInterval(this.tick);
    this.ro.disconnect();
    removeEventListener("keydown", this.onKey);
    this.offPrefs?.();
    this.cg.destroy();
  }

  /* ---------- Coups ---------- */
  reset() {
    this.chess = new Chess();
    this.moves = [];
    this.positions = [{ fen: START, turn: "white", check: false }];
    this.ply = 0;
  }

  get live() { return this.ply === this.moves.length; }
  get turn() { return this.chess.turn() === "w" ? "white" : "black"; }

  /** Applique un coup UCI à la position courante ; renvoie l'objet coup de chess.js ou null */
  apply(uci) {
    try {
      const m = this.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      this.moves.push(uci);
      this.positions.push({
        fen: this.chess.fen(), san: m.san, uci, lastMove: [m.from, m.to],
        check: this.chess.inCheck(), turn: this.turn, captured: !!m.captured,
      });
      return m;
    } catch { return null; }
  }

  /** Synchronise avec la liste complète de coups (venant du serveur ou du moteur) */
  setMoves(ucis) {
    const wasLive = this.live;
    let i = 0;
    while (i < this.moves.length && i < ucis.length && this.moves[i] === ucis[i]) i++;
    let rebuilt = false;
    if (i < this.moves.length) { this.reset(); i = 0; rebuilt = true; }
    const added = ucis.length - i;
    for (let k = i; k < ucis.length; k++) if (!this.apply(ucis[k])) break;
    if (wasLive || rebuilt) {
      this.goTo(this.moves.length);
      if (added > 0 && !rebuilt) this.soundFor(this.positions.at(-1));
      if (added > 0 && this.movable && this.turn === this.movable) setTimeout(() => this.cg.playPremove(), 30);
    } else this.renderMoves();
    return added;
  }

  soundFor(pos) {
    if (!pos) return;
    play(pos.check ? "check" : pos.captured ? "capture" : "move");
  }

  /** Coup de l'utilisateur sur le plateau */
  userMove(orig, dest) {
    const piece = this.chess.get(orig);
    if (!this.live || !piece) return this.goTo(this.ply);
    const promo = piece.type === "p" && (dest[1] === "8" || dest[1] === "1");
    const finish = (role) => {
      const uci = orig + dest + (role || "");
      const m = this.apply(uci);
      if (!m) return this.goTo(this.ply);
      this.goTo(this.moves.length, false);
      this.soundFor(this.positions.at(-1));
      this.onMove?.(uci, this);
    };
    if (!promo) return finish();
    if (prefs.autoQueen) return finish("q");
    this.askPromotion(dest, piece.color === "w" ? "white" : "black").then((r) => (r ? finish(r) : this.goTo(this.ply)));
  }

  askPromotion(dest, color) {
    return new Promise((resolve) => {
      const file = dest.charCodeAt(0) - 97;
      const col = this.orientation === "white" ? file : 7 - file;
      const top = (color === this.orientation);
      const p = this.el.promo;
      p.innerHTML = ["q", "n", "r", "b"].map((r, i) =>
        `<button class="promo-sq" style="left:${col * 12.5}%;${top ? "top" : "bottom"}:${i * 12.5}%" data-r="${r}"><i class="pc ${ROLE[r]} ${color}"></i></button>`).join("");
      p.classList.remove("hidden");
      const done = (r) => { p.classList.add("hidden"); p.innerHTML = ""; p.onclick = null; resolve(r); };
      p.onclick = (e) => { const b = e.target.closest("[data-r]"); done(b ? b.dataset.r : null); };
    });
  }

  /** Affiche la position n° ply (0 = départ) */
  goTo(ply, animate = true) {
    this.ply = Math.max(0, Math.min(ply, this.moves.length));
    const pos = this.positions[this.ply];
    const live = this.live;
    const canMove = live && this.movable && !this.result;
    let dests = new Map();
    if (canMove && (this.movable === "both" || this.turn === this.movable)) {
      for (const m of this.chess.moves({ verbose: true })) {
        if (!dests.has(m.from)) dests.set(m.from, []);
        dests.get(m.from).push(m.to);
      }
    }
    if (!animate) this.cg.set({ animation: { enabled: false } });
    this.cg.set({
      fen: pos.fen, turnColor: pos.turn, lastMove: pos.lastMove, check: pos.check ? pos.turn : false,
      movable: { color: canMove ? (this.movable === "both" ? this.turn : this.movable) : undefined, dests },
      premovable: { enabled: prefs.premoves && this.movable !== "both" },
    });
    if (!animate) this.cg.set({ animation: { enabled: prefs.animation } });
    if (!live) this.cg.cancelPremove();
    this.root.classList.toggle("viewing-past", !live);
    this.renderMoves(); this.renderMaterial();
  }

  nav(k) {
    if (k === "first") this.goTo(0);
    else if (k === "prev") this.goTo(this.ply - 1);
    else if (k === "next") { const n = this.ply + 1; this.goTo(n); if (n <= this.moves.length) this.soundFor(this.positions[n]); }
    else if (k === "last") this.goTo(this.moves.length);
    else if (k === "flip") this.setOrientation(this.orientation === "white" ? "black" : "white");
  }

  setMovable(color) { this.movable = color; this.goTo(this.ply, false); }
  setResult(r) { this.result = r; this.cg.cancelPremove(); this.goTo(this.ply, false); }
  setOrientation(o) { this.orientation = o; this.cg.set({ orientation: o }); this.renderAll(); }

  /* ---------- Joueurs, matériel, pendules ---------- */
  setPlayers(p) { this.players = p; this.renderPlayers(); }

  /** clock = { white, black, running: 'white'|'black'|null, at: Date.now() du relevé } ou null */
  setClock(c) { this.clock = c; if (c) this.flagged = {}; this.renderClocks(); }

  remaining(color) {
    const c = this.clock; if (!c) return null;
    let v = c[color];
    if (c.running === color) v -= Date.now() - c.at;
    return Math.max(0, v);
  }

  renderAll() { this.renderPlayers(); this.renderMaterial(); this.renderClocks(); this.renderMoves(); }

  sideEl(color) { return color === this.orientation ? this.el.bottom : this.el.top; }

  renderPlayers() {
    for (const color of ["white", "black"]) {
      const p = this.players[color] || {};
      const bar = this.sideEl(color);
      bar.dataset.color = color;
      const diff = p.diff == null ? "" : `<span class="rdiff ${p.diff > 0 ? "up" : p.diff < 0 ? "down" : ""}">${p.diff > 0 ? "+" : ""}${p.diff}</span>`;
      const name = p.href ? `<a href="${p.href}" class="pname">${esc(p.name || "?")}</a>` : `<span class="pname">${esc(p.name || "?")}</span>`;
      bar.querySelector(".pinfo").innerHTML =
        `${p.avatar || ""}<div class="pmeta"><div class="prow">${p.online != null ? `<i class="dot ${p.online ? "on" : ""}" title="${p.online ? "En ligne" : "Hors ligne"}"></i>` : ""}${name}${p.rating ? `<span class="prating">${p.rating}</span>` : ""}${diff}</div>${p.sub ? `<div class="psub">${esc(p.sub)}</div>` : ""}</div>`;
    }
    this.renderMaterial(); this.renderClocks();
  }

  renderMaterial() {
    const fen = this.positions[this.ply].fen.split(" ")[0];
    const cnt = { w: {}, b: {} };
    for (const ch of fen) if (/[a-z]/i.test(ch)) {
      const side = ch === ch.toUpperCase() ? "w" : "b"; const r = ch.toLowerCase();
      cnt[side][r] = (cnt[side][r] || 0) + 1;
    }
    let score = 0; const adv = { white: [], black: [] };
    for (const r of ["q", "r", "b", "n", "p"]) {
      const d = (cnt.w[r] || 0) - (cnt.b[r] || 0);
      score += d * VAL[r];
      if (d > 0) for (let i = 0; i < d; i++) adv.white.push(r);
      if (d < 0) for (let i = 0; i < -d; i++) adv.black.push(r);
    }
    for (const color of ["white", "black"]) {
      const opp = color === "white" ? "black" : "white";
      const s = color === "white" ? score : -score;
      this.sideEl(color).querySelector(".pmat").innerHTML =
        adv[color].map((r) => `<i class="pc ${ROLE[r]} ${opp}"></i>`).join("") + (s > 0 ? `<span class="mscore">+${s}</span>` : "");
    }
  }

  renderClocks() {
    for (const color of ["white", "black"]) {
      const el = this.sideEl(color).querySelector(".clock");
      if (!this.clock) { el.classList.add("hidden"); continue; }
      const ms = this.remaining(color);
      el.classList.remove("hidden");
      el.textContent = fmtClock(ms);
      const running = this.clock.running === color;
      el.classList.toggle("running", running);
      el.classList.toggle("low", ms < 20000 && running);
      el.classList.toggle("out", ms <= 0);
      if (running && ms <= 0 && !this.flagged[color]) { this.flagged[color] = true; this.onFlag?.(color); }
      if (running && ms < 10000 && ms > 0) {
        const sec = Math.ceil(ms / 1000);
        if (this.lastBeep !== sec) { this.lastBeep = sec; if (sec <= 5) play("low"); }
      }
    }
  }

  renderMoves() {
    let h = "";
    for (let i = 0; i < this.moves.length; i += 2) {
      const a = this.positions[i + 1], b = this.positions[i + 2];
      h += `<div class="mv-row"><span class="mv-n">${i / 2 + 1}</span>` +
        `<button class="mv ${this.ply === i + 1 ? "active" : ""}" data-ply="${i + 1}">${esc(a.san)}</button>` +
        (b ? `<button class="mv ${this.ply === i + 2 ? "active" : ""}" data-ply="${i + 2}">${esc(b.san)}</button>` : `<span class="mv empty"></span>`) +
        `</div>`;
    }
    if (this.result) h += `<div class="mv-result">${esc(this.result)}</div>`;
    if (!this.moves.length && !this.result) h = `<div class="mv-empty">Aucun coup joué</div>`;
    this.el.moves.innerHTML = h;
    const act = this.el.moves.querySelector(".mv.active");
    if (act) act.scrollIntoView({ block: "nearest", inline: "nearest" });
    else if (this.live) this.el.moves.scrollTop = this.el.moves.scrollHeight;
    this.root.querySelectorAll(".nav-btn").forEach((b) => {
      const k = b.dataset.nav;
      b.disabled = (k === "first" || k === "prev") ? this.ply === 0 : (k === "next" || k === "last") ? this.live : false;
    });
  }

  /* ---------- Zones du panneau ---------- */
  setHead(html) { this.el.head.innerHTML = html; }
  setStatus(html) { this.el.status.innerHTML = html; }
  setExtra(html) { this.el.extra.innerHTML = html; return this.el.extra; }
  setActions(list) {
    this.el.actions.innerHTML = "";
    for (const a of list) {
      const b = document.createElement("button");
      b.className = "btn " + (a.cls || "");
      b.textContent = a.label; b.title = a.title || a.label;
      b.disabled = !!a.disabled;
      b.onclick = a.onClick;
      this.el.actions.appendChild(b);
    }
  }

  pgn(headers = {}) {
    const c = new Chess();
    for (const [k, v] of Object.entries(headers)) c.setHeader(k, String(v));
    for (const u of this.moves) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    return c.pgn();
  }

  /** Fin de partie détectée sur l'échiquier (mat, pat, répétition…) */
  endState() {
    const c = this.chess;
    if (c.isCheckmate()) return { end: "checkmate", result: c.turn() === "w" ? "0-1" : "1-0" };
    if (c.isStalemate()) return { end: "stalemate", result: "1/2-1/2" };
    if (c.isInsufficientMaterial()) return { end: "insufficient", result: "1/2-1/2" };
    if (c.isThreefoldRepetition()) return { end: "repetition", result: "1/2-1/2" };
    if (c.isDraw()) return { end: "fifty", result: "1/2-1/2" };
    return null;
  }
}
