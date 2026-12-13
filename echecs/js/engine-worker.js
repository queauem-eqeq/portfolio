// Moteur d'échecs simple (negamax + alpha-bêta + recherche de calme), exécuté hors du fil principal.
const chessUrl = new URL(self.location.href).searchParams.get("chess");
let Chess;
const ready = import(chessUrl).then((m) => { Chess = m.Chess; });

const VAL = { p: 100, n: 320, b: 335, r: 500, q: 920, k: 0 };
// Tables de position (point de vue des Blancs, rangée 8 en premier)
const PST = {
  p: [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,22,22,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
  n: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
  b: [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
  r: [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
  q: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
  k: [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20],
  ke: [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30, -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50],
};

function evaluate(g) {
  const b = g.board();
  let s = 0, mat = 0;
  for (const row of b) for (const x of row) if (x && x.type !== "k" && x.type !== "p") mat += VAL[x.type];
  const endgame = mat <= 2600;
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const x = b[r][c]; if (!x) continue;
    const idx = x.color === "w" ? r * 8 + c : (7 - r) * 8 + c;
    const t = x.type === "k" && endgame ? "ke" : x.type;
    const v = VAL[x.type] + PST[t][idx];
    s += x.color === "w" ? v : -v;
  }
  return s;
}

const score = (m) => (m.captured ? 10 * VAL[m.captured] - VAL[m.piece] + 1000 : 0) + (m.promotion ? 900 : 0) + (m.san.includes("+") ? 50 : 0);
const order = (ms) => ms.sort((a, b) => score(b) - score(a));

const STOP = {};
let deadline = 0, nodes = 0;

function quiesce(g, alpha, beta, color, depth) {
  if ((++nodes & 255) === 0 && Date.now() > deadline) throw STOP;
  const stand = color * evaluate(g);
  if (stand >= beta) return beta;
  if (stand > alpha) alpha = stand;
  if (depth <= 0) return alpha;
  const caps = order(g.moves({ verbose: true }).filter((m) => m.captured || m.promotion));
  for (const m of caps) {
    g.move({ from: m.from, to: m.to, promotion: m.promotion });
    const sc = -quiesce(g, -beta, -alpha, -color, depth - 1);
    g.undo();
    if (sc >= beta) return beta;
    if (sc > alpha) alpha = sc;
  }
  return alpha;
}

function negamax(g, depth, alpha, beta, color, qdepth, ply) {
  if ((++nodes & 255) === 0 && Date.now() > deadline) throw STOP;
  if (ply > 0 && (g.isThreefoldRepetition() || g.isInsufficientMaterial())) return 0;
  const ms = g.moves({ verbose: true });
  if (!ms.length) return g.inCheck() ? -100000 + ply : 0;
  if (depth <= 0) return qdepth ? quiesce(g, alpha, beta, color, qdepth) : color * evaluate(g);
  let best = -Infinity;
  for (const m of order(ms)) {
    g.move({ from: m.from, to: m.to, promotion: m.promotion });
    const sc = -negamax(g, depth - 1, -beta, -alpha, -color, qdepth, ply + 1);
    g.undo();
    if (sc > best) best = sc;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

// Niveaux : profondeur max, temps max (ms), recherche de calme, bruit (erreurs volontaires)
const LEVELS = {
  1: { depth: 1, time: 300, q: 0, noise: 220 },
  2: { depth: 2, time: 700, q: 2, noise: 60 },
  3: { depth: 3, time: 1500, q: 4, noise: 15 },
  4: { depth: 5, time: 3000, q: 6, noise: 0 },
};

function think(fen, history, level) {
  const L = LEVELS[level] || LEVELS[2];
  const g = new Chess();
  for (const u of history) g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  if (g.fen() !== fen) g.load(fen);
  const color = g.turn() === "w" ? 1 : -1;
  let ms = order(g.moves({ verbose: true }));
  if (!ms.length) return null;
  deadline = Date.now() + L.time; nodes = 0;
  let best = ms[0];
  for (let d = 1; d <= L.depth; d++) {
    let dBest = null, dSc = -Infinity;
    const scored = [];
    try {
      for (const m of ms) {
        g.move({ from: m.from, to: m.to, promotion: m.promotion });
        const sc = -negamax(g, d - 1, -Infinity, Infinity, -color, L.q, 1) + (L.noise ? Math.random() * L.noise : 0);
        g.undo();
        scored.push([m, sc]);
        if (sc > dSc) { dSc = sc; dBest = m; }
      }
    } catch (e) {
      if (e !== STOP) throw e;
      // on garde le meilleur coup trouvé à cette profondeur s'il bat le précédent
      if (dBest && scored.length > ms.length / 2) best = dBest;
      break;
    }
    best = dBest;
    // meilleur coup en premier pour l'itération suivante
    ms = scored.sort((a, b) => b[1] - a[1]).map((x) => x[0]);
    if (Math.abs(dSc) > 90000) break; // mat trouvé
  }
  return best.from + best.to + (best.promotion || "");
}

self.onmessage = async (e) => {
  await ready; // les messages reçus pendant le chargement ne sont pas perdus
  const { id, fen, history, level } = e.data;
  const t0 = Date.now();
  const uci = think(fen, history || [], level);
  const min = 350; // petit délai pour un rythme naturel
  setTimeout(() => self.postMessage({ id, uci }), Math.max(0, min - (Date.now() - t0)));
};
