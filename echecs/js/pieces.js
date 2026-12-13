import { CBURNETT_LIGHT, CBURNETT_DARK } from "./pieces-cburnett.js";

export const ROLES = ["pawn", "knight", "bishop", "rook", "queen", "king"];
export const ROLE_OF = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };

/* Jeu « Minimal » : silhouettes plates dessinées pour l'application */
const S = 'fill="{F}" stroke="{L}" stroke-width="1.3" stroke-linejoin="round"';
const wrap = (b) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45" width="45" height="45"><g transform="translate(22.5 24) scale(1.12) translate(-22.5 -24)" ${S}>${b}</g></svg>`;
const MINIMAL = {
  pawn: wrap(`<path d="M17 33.5c0-6.5 2.4-10 5.5-10s5.5 3.5 5.5 10z"/><rect x="18" y="20.6" width="9" height="2.6" rx="1.3"/><circle cx="22.5" cy="15.2" r="5"/><rect x="13" y="33" width="19" height="4.6" rx="2.3"/>`),
  rook: wrap(`<path d="M13 9h4v3h3V9h5v3h3V9h4v8H13z"/><path d="M15.5 17h14l1 15h-16z"/><rect x="11" y="32" width="23" height="5.4" rx="2.4"/>`),
  bishop: wrap(`<circle cx="22.5" cy="7.2" r="2.3"/><path d="M22.5 9.4c5.4 4.4 7.3 9.2 6.4 13.7-.5 2.9-3 4.4-6.4 4.4s-5.9-1.5-6.4-4.4c-.9-4.5 1-9.3 6.4-13.7z"/><path d="M24.8 14.2l-4.4 5.4" fill="none" stroke-width="1.8" stroke-linecap="round"/><rect x="17" y="27.8" width="11" height="2.6" rx="1.3"/><path d="M19 30.4h7l2.2 3.2H16.8z"/><rect x="12" y="33.4" width="21" height="4.2" rx="2.1"/>`),
  knight: wrap(`<path d="M30 35.5H14.5c0-5.6 2.8-8.6 5.8-10.6-3.1-.1-5.9.9-8 2.1-1.6-1.5-2-4-.6-5.9l6.4-8c.5-2.1 1.6-3.6 3-4.2l1.1-2 2 2.6c5.1 1 8.1 5.6 8.1 12.4 0 5-1 9-2.3 13.6z"/><circle cx="20.6" cy="14.6" r="1.1" fill="{L}" stroke="none"/><rect x="12" y="34.4" width="21" height="4" rx="2"/>`),
  queen: wrap(`<path d="M12 15l3 10 2.25-14 2.75 13 2.5-14.5 2.5 14.5 2.75-13L30 25l3-10-2 16H14z"/><circle cx="12" cy="13.6" r="2"/><circle cx="17.25" cy="9.6" r="2"/><circle cx="22.5" cy="8" r="2"/><circle cx="27.75" cy="9.6" r="2"/><circle cx="33" cy="13.6" r="2"/><rect x="14" y="31" width="17" height="2.6" rx="1.3"/><rect x="11.5" y="33.6" width="22" height="4.2" rx="2.1"/>`),
  king: wrap(`<rect x="21.2" y="4.6" width="2.6" height="8.4" rx=".8"/><rect x="18.8" y="7.2" width="7.4" height="2.6" rx=".8"/><path d="M22.5 14c5.6 0 9.6 3.6 8.6 8.1L29 31H16l-2.1-8.9c-1-4.5 3-8.1 8.6-8.1z"/><rect x="15" y="31" width="15" height="2.6" rx="1.3"/><rect x="11.5" y="33.6" width="22" height="4.2" rx="2.1"/>`),
};

/* Jeu « Lettres » : notation française, pour un rendu très épuré */
const LETTER = { pawn: "P", knight: "C", bishop: "F", rook: "T", queen: "D", king: "R" };
const letters = (r) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45" width="45" height="45"><circle cx="22.5" cy="22.5" r="15.5" fill="{F}" stroke="{L}" stroke-width="1.6"/><text x="22.5" y="23" text-anchor="middle" dominant-baseline="central" font-family="Inter,Segoe UI,Roboto,Arial,sans-serif" font-weight="700" font-size="17" fill="{L}">${LETTER[r]}</text></svg>`;

/* Jeu « Pixel » : bitmaps 14×14, contour calculé automatiquement */
const PIX = {
  pawn: ["..............","..............","..............","......##......",".....####.....",".....####.....","......##......",".....####.....","......##......",".....####.....","....######....","...########...","...########...",".............."],
  rook: ["..............","...##.##.##...","...########...","....######....","....######....","....######....","....######....","....######....","....######....","...########...","...########...","..##########..","..##########..",".............."],
  knight: ["..............","......#.......",".....####.....","....######....","...###.####...","..#########...",".##########...",".###..#####...","......#####...",".....######...","....#######...","..##########..","..##########..",".............."],
  bishop: ["..............","......##......",".....####.....","....###.##....","....##.###....","....######....",".....####.....","......##......",".....####.....","......##......","....######....","..##########..","..##########..",".............."],
  queen: ["..............","..#...##...#..","..#..####..#..","..##.####.##..","..##########..","...########...","...########...","....######....",".....####.....","....######....","...########...","..##########..","..##########..",".............."],
  king: ["......##......",".....####.....","......##......","....######....","...########...","...########...","....######....",".....####.....",".....####.....","....######....","...########...","..##########..","..##########..",".............."],
};
function pixel(role) {
  const g = PIX[role].map((r) => "." + r + ".");
  g.unshift(".".repeat(16)); g.push(".".repeat(16));
  const on = (x, y) => y >= 0 && y < 16 && x >= 0 && x < 16 && g[y][x] === "#";
  let f = "", l = "";
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    if (on(x, y)) f += `M${x} ${y}h1v1h-1z`;
    else {
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) if (on(x + dx, y + dy)) { near = true; break; }
      if (near) l += `M${x} ${y}h1v1h-1z`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="45" height="45" shape-rendering="crispEdges"><path d="${l}" fill="{L}"/><path d="${f}" fill="{F}"/></svg>`;
}
const PIXEL = Object.fromEntries(Object.keys(PIX).map((r) => [r, pixel(r)]));

export const PIECE_SETS = {
  cburnett: "Classique",
  minimal: "Minimal",
  pixel: "Pixel",
  letters: "Lettres",
};

function lum(hex) {
  const n = parseInt(hex.replace("#", ""), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

export function pieceSvg(set, role, fill, line) {
  let t;
  if (set === "minimal") t = MINIMAL[role];
  else if (set === "pixel") t = PIXEL[role];
  else if (set === "letters") t = letters(role);
  else t = lum(fill) > 0.45 ? CBURNETT_LIGHT[role] : CBURNETT_DARK[role];
  return t.replaceAll("{F}", fill).replaceAll("{L}", line).replaceAll("{O}", line);
}

export const svgUrl = (svg) => `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;

/** CSS appliquant les pièces aux plateaux chessground et aux icônes .pc */
export function pieceCss(p) {
  let css = "";
  for (const color of ["white", "black"]) {
    const fill = color === "white" ? p.whiteFill : p.blackFill;
    const line = color === "white" ? p.whiteLine : p.blackLine;
    for (const role of ROLES) {
      css += `.cg-wrap piece.${role}.${color},.pc.${role}.${color}{background-image:${svgUrl(pieceSvg(p.pieceSet, role, fill, line))}}\n`;
    }
  }
  return css;
}
