import { prefs } from "./prefs.js";

let ctx = null;
const ac = () => (ctx ||= new (window.AudioContext || window.webkitAudioContext)());

function blip({ freq = 400, dur = 0.06, type = "sine", vol = 0.25, noise = false, delay = 0 }) {
  const a = ac();
  const t = a.currentTime + delay;
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(a.destination);
  if (noise) {
    const buf = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = a.createBufferSource(); src.buffer = buf;
    const f = a.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = freq; f.Q.value = 1.2;
    src.connect(f); f.connect(g); src.start(t); src.stop(t + dur);
  } else {
    const o = a.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    o.connect(g); o.start(t); o.stop(t + dur);
  }
}

export function play(kind) {
  if (!prefs.sound) return;
  try {
    if (kind === "move") blip({ freq: 1800, dur: 0.07, noise: true, vol: 0.5 });
    else if (kind === "capture") { blip({ freq: 1100, dur: 0.1, noise: true, vol: 0.7 }); blip({ freq: 2400, dur: 0.05, noise: true, vol: 0.3, delay: 0.02 }); }
    else if (kind === "check") { blip({ freq: 1800, dur: 0.07, noise: true, vol: 0.5 }); blip({ freq: 880, dur: 0.12, type: "triangle", vol: 0.15, delay: 0.05 }); }
    else if (kind === "start") { blip({ freq: 523, dur: 0.12, type: "triangle", vol: 0.15 }); blip({ freq: 784, dur: 0.16, type: "triangle", vol: 0.15, delay: 0.1 }); }
    else if (kind === "end") { blip({ freq: 784, dur: 0.14, type: "triangle", vol: 0.15 }); blip({ freq: 523, dur: 0.22, type: "triangle", vol: 0.15, delay: 0.12 }); }
    else if (kind === "low") blip({ freq: 1320, dur: 0.05, type: "square", vol: 0.05 });
    else if (kind === "notify") blip({ freq: 990, dur: 0.1, type: "sine", vol: 0.15 });
  } catch {}
}

// Les navigateurs mobiles exigent un geste utilisateur pour activer le son
addEventListener("pointerdown", () => { try { ac().resume(); } catch {} }, { once: true });
