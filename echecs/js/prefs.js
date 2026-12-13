import { pieceCss } from "./pieces.js";

/* Plateaux : couleur claire, couleur foncée, motif éventuel des cases foncées */
export const BOARDS = {
  pierre:    { name: "Pierre",        light: "#e9e2d8", dark: "#9d9284" },
  affiche:   { name: "Affiche",       light: "#e9e2d8", dark: "#1b1a18" },
  hachure:   { name: "Hachuré",       light: "#ece8e1", dark: "#2a2826", pattern: "hatch" },
  rouge:     { name: "Rouge",         light: "#f6eedc", dark: "#d4432f" },
  sable:     { name: "Sable",         light: "#e1d4c4", dark: "#2f2d2b" },
  pixel:     { name: "Pixel",         light: "#a3a2a6", dark: "#626166" },
  olive:     { name: "Olive",         light: "#f1ece0", dark: "#7c8a6c" },
  turquoise: { name: "Turquoise",     light: "#ffffff", dark: "#1fc8b4" },
  ardoise:   { name: "Ardoise",       light: "#e4e9f2", dark: "#8296c6" },
  bois:      { name: "Bois",          light: "#f0d9b5", dark: "#b58863" },
  contraste: { name: "Noir & blanc",  light: "#ffffff", dark: "#000000" },
};

/* Couleurs de pièces : remplissage / trait pour chaque camp */
export const PIECE_COLORS = {
  classique: { name: "Classique",      whiteFill: "#ffffff", whiteLine: "#111111", blackFill: "#141414", blackLine: "#ececec" },
  creme:     { name: "Crème & encre",  whiteFill: "#f4ecdc", whiteLine: "#1b1a18", blackFill: "#1b1a18", blackLine: "#f4ecdc" },
  pixel:     { name: "Pixel",          whiteFill: "#ffffff", whiteLine: "#9b9aa0", blackFill: "#15172b", blackLine: "#9b9aa0" },
  rouge:     { name: "Rouge & noir",   whiteFill: "#f6eedc", whiteLine: "#d4432f", blackFill: "#111111", blackLine: "#f6eedc" },
  or:        { name: "Or & argent",    whiteFill: "#e8c872", whiteLine: "#3a2c12", blackFill: "#a7adb7", blackLine: "#1d2126" },
};

export const ACCENTS = ["#d94a33", "#e9e2d8", "#e8b23a", "#1fc8b4", "#7c8a6c", "#8296c6", "#b06ad9"];

export const DEFAULTS = {
  pieceSet: "cburnett",
  board: "pierre", boardLight: "#e9e2d8", boardDark: "#9d9284", boardPattern: "",
  pieceColors: "classique",
  whiteFill: "#ffffff", whiteLine: "#111111", blackFill: "#141414", blackLine: "#ececec",
  accent: "#d94a33",
  coords: true, showDests: true, animation: true, sound: true, autoQueen: false, premoves: true,
};

const KEY = "echiquier-prefs-v2";
export let prefs = { ...DEFAULTS };
try { Object.assign(prefs, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch {}

const listeners = new Set();
export const onPrefs = (fn) => (listeners.add(fn), () => listeners.delete(fn));

export function setPrefs(patch, { save = true, sync = true } = {}) {
  Object.assign(prefs, patch);
  if (save) { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch {} }
  applyPrefs();
  listeners.forEach((fn) => fn(prefs, sync));
}

export function boardSvg(light, dark, pattern) {
  let defs = "", fill = dark;
  if (pattern === "hatch") {
    defs = `<defs><pattern id="h" width=".16" height=".16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width=".16" height=".16" fill="${light}"/><rect width=".07" height=".16" fill="${dark}"/></pattern></defs>`;
    fill = "url(#h)";
  }
  let sq = "";
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if ((x + y) % 2) sq += `<rect x="${x}" y="${y}" width="1" height="1" fill="${fill}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" shape-rendering="crispEdges">${defs}<rect width="8" height="8" fill="${light}"/>${sq}</svg>`;
}

function lum(hex) {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

let styleEl;
export function applyPrefs() {
  if (!styleEl) { styleEl = document.createElement("style"); styleEl.id = "prefs-style"; document.head.appendChild(styleEl); }
  const p = prefs;
  const board = `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(boardSvg(p.boardLight, p.boardDark, p.boardPattern))}")`;
  const accentInk = lum(p.accent) > 0.6 ? "#111" : "#fff";
  styleEl.textContent = `
:root{--accent:${p.accent};--accent-ink:${accentInk};--sq-light:${p.boardLight};--sq-dark:${p.boardDark};}
cg-board{background-image:${board};background-size:100% 100%;}
.board-swatch-current{background-image:${board};}
${pieceCss(p)}`;
  document.documentElement.classList.toggle("no-coords", !p.coords);
}

/** Préférences propres à l'appareil + synchronisées au profil */
export function prefsForProfile() {
  const { pieceSet, board, boardLight, boardDark, boardPattern, pieceColors, whiteFill, whiteLine, blackFill, blackLine,
    accent, coords, showDests, animation, sound, autoQueen, premoves } = prefs;
  return { pieceSet, board, boardLight, boardDark, boardPattern, pieceColors, whiteFill, whiteLine, blackFill, blackLine,
    accent, coords, showDests, animation, sound, autoQueen, premoves };
}
