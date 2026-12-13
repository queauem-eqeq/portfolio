/* Petits utilitaires d'interface */
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

const AV_COLORS = ["#d94a33", "#e8b23a", "#1fc8b4", "#7c8a6c", "#8296c6", "#b06ad9", "#e9e2d8"];
export function avatar(p, size = 36, extra = "") {
  const name = p?.username || "?";
  if (p?.avatar_url) return `<img class="avatar ${extra}" src="${esc(p.avatar_url)}" alt="" width="${size}" height="${size}" style="width:${size}px;height:${size}px" loading="lazy">`;
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const bg = AV_COLORS[h % AV_COLORS.length];
  const ink = ["#e9e2d8", "#e8b23a", "#1fc8b4"].includes(bg) ? "#111" : "#fff";
  return `<span class="avatar avatar-letter ${extra}" style="width:${size}px;height:${size}px;background:${bg};color:${ink};font-size:${Math.round(size * 0.46)}px">${esc(name[0].toUpperCase())}</span>`;
}
export function aiAvatar(size = 36) {
  return `<span class="avatar avatar-ai" style="width:${size}px;height:${size}px"></span>`;
}

export function fmtClock(ms) {
  ms = Math.max(0, ms);
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (h) return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  if (ms < 10000) return `${m}:${String(sec).padStart(2, "0")}.${Math.floor((ms % 1000) / 100)}`;
  return `${m}:${String(sec).padStart(2, "0")}`;
}

export function tcLabel(initialMs, incMs) {
  if (!initialMs) return "∞";
  const m = initialMs / 60000;
  const mm = m < 1 ? { 0.25: "¼", 0.5: "½", 0.75: "¾" }[m] || m.toFixed(2) : String(m);
  return `${mm}+${Math.round(incMs / 1000)}`;
}
export function speed(initialMs, incMs) {
  if (!initialMs) return "Illimitée";
  const est = initialMs / 1000 + 40 * (incMs / 1000);
  if (est < 179) return "Bullet";
  if (est < 479) return "Blitz";
  if (est < 1499) return "Rapide";
  return "Classique";
}

export function timeAgo(iso) {
  const d = (Date.now() - new Date(iso).getTime()) / 1000;
  if (d < 60) return "à l'instant";
  if (d < 3600) return `il y a ${Math.floor(d / 60)} min`;
  if (d < 86400) return `il y a ${Math.floor(d / 3600)} h`;
  if (d < 86400 * 30) return `il y a ${Math.floor(d / 86400)} j`;
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

export function toast(msg, kind = "") {
  let box = $("#toasts");
  if (!box) { box = document.createElement("div"); box.id = "toasts"; document.body.appendChild(box); }
  const t = document.createElement("div");
  t.className = "toast " + kind; t.textContent = msg;
  box.appendChild(t);
  setTimeout(() => t.classList.add("out"), 3200);
  setTimeout(() => t.remove(), 3700);
}

export function modal(title, bodyHtml, { wide = false } = {}) {
  const wrap = document.createElement("div");
  wrap.className = "modal-back";
  wrap.innerHTML = `<div class="modal ${wide ? "wide" : ""}" role="dialog" aria-modal="true">
    <div class="modal-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Fermer">✕</button></div>
    <div class="modal-body">${bodyHtml}</div></div>`;
  document.body.appendChild(wrap);
  const close = () => { wrap.remove(); removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  addEventListener("keydown", onKey);
  wrap.addEventListener("click", (e) => { if (e.target === wrap || e.target.closest("[data-close]")) close(); });
  return { el: wrap, close };
}

export function confirmBox(title, text, okLabel = "Confirmer") {
  return new Promise((resolve) => {
    const m = modal(title, `<p>${esc(text)}</p><div class="row end"><button class="btn ghost" data-no>Annuler</button><button class="btn primary" data-yes>${esc(okLabel)}</button></div>`);
    m.el.querySelector("[data-yes]").onclick = () => { m.close(); resolve(true); };
    m.el.querySelector("[data-no]").onclick = () => { m.close(); resolve(false); };
    m.el.addEventListener("click", (e) => { if (e.target.closest("[data-close]") || e.target === m.el) resolve(false); });
  });
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast("Copié dans le presse-papiers"); }
  catch { prompt("Copiez :", text); }
}

export const TERMINATIONS = {
  checkmate: "Échec et mat",
  resign: "Abandon",
  timeout: "Temps écoulé",
  stalemate: "Pat",
  repetition: "Triple répétition",
  insufficient: "Matériel insuffisant",
  fifty: "Règle des 50 coups",
  agreement: "Nulle par accord",
  aborted: "Partie annulée",
};
export function resultText(result, termination) {
  const t = TERMINATIONS[termination] || "";
  if (termination === "aborted") return t;
  const r = result === "1-0" ? "Victoire des Blancs" : result === "0-1" ? "Victoire des Noirs" : "Partie nulle";
  return t ? `${t} · ${r}` : r;
}

/** Navigation (recharge la vue même si l'adresse est identique) */
export function go(h) {
  if (location.hash === h) dispatchEvent(new HashChangeEvent("hashchange"));
  else location.hash = h;
}

/** Choix de cadence réutilisés dans les fenêtres */
export const MINUTES = [0.25, 0.5, 1, 2, 3, 5, 10, 15, 20, 30, 45, 60, 90];
export const INCREMENTS = [0, 1, 2, 3, 5, 10, 15, 20, 30];
export const QUICK = [[1, 0], [2, 1], [3, 0], [3, 2], [5, 0], [5, 3], [10, 0], [10, 5], [15, 10]];
