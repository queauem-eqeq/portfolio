/* Application installable + plein écran */
let installEvent = null;
const listeners = new Set();
export const onPwa = (fn) => (listeners.add(fn), () => listeners.delete(fn));
const emit = () => listeners.forEach((fn) => fn());

export const isStandalone = () =>
  navigator.standalone === true || matchMedia("(display-mode: standalone)").matches ||
  (matchMedia("(display-mode: fullscreen)").matches && !(document.fullscreenElement || document.webkitFullscreenElement));
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const canInstall = () => !!installEvent;
export const fullscreenSupported = () => !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
export const isFullscreen = () => !!(document.fullscreenElement || document.webkitFullscreenElement);

export async function install() {
  if (!installEvent) return false;
  installEvent.prompt();
  const { outcome } = await installEvent.userChoice;
  installEvent = null; emit();
  return outcome === "accepted";
}

export async function toggleFullscreen() {
  try {
    if (isFullscreen()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else {
      const el = document.documentElement;
      await (el.requestFullscreen || el.webkitRequestFullscreen).call(el, { navigationUI: "hide" });
      // Sur téléphone, garder l'orientation actuelle pendant la partie si possible
      try { await screen.orientation?.lock?.(screen.orientation.type); } catch {}
    }
  } catch (e) { console.warn("Plein écran indisponible", e); }
}

addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvent = e; emit(); });
addEventListener("appinstalled", () => { installEvent = null; emit(); });
document.addEventListener("fullscreenchange", emit);
document.addEventListener("webkitfullscreenchange", emit);

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch((e) => console.warn("SW", e)));
}
document.documentElement.classList.toggle("standalone", isStandalone());
