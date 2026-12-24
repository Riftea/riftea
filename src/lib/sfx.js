"use client";
// Sonidos de sobres, figuritas y raspaditas, generados en el momento (sin archivos de audio).
// Se pueden silenciar; la preferencia queda guardada en el navegador.
let ctx = null;
let noiseBuf = null;

export function sfxMuted() {
  try {
    return localStorage.getItem("rf_sfx") === "off";
  } catch {
    return false;
  }
}
export function setSfxMuted(m) {
  try {
    localStorage.setItem("rf_sfx", m ? "off" : "on");
  } catch {}
}

function ac() {
  if (sfxMuted() || typeof window === "undefined") return null;
  try {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    return ctx;
  } catch {
    return null;
  }
}

function noise(c, { t = 0, dur = 0.06, freq = 2500, q = 1, gain = 0.4, type = "bandpass" }) {
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  const at = c.currentTime + t;
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(gain, at + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(f).connect(g).connect(c.destination);
  src.start(at, Math.random() * 0.8, dur + 0.05);
}

function tone(c, { t = 0, freq = 440, dur = 0.2, type = "sine", gain = 0.2, to }) {
  const o = c.createOscillator();
  o.type = type;
  const g = c.createGain();
  const at = c.currentTime + t;
  o.frequency.setValueAtTime(freq, at);
  if (to) o.frequency.exponentialRampToValueAtTime(to, at + dur);
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(gain, at + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(c.destination);
  o.start(at);
  o.stop(at + dur + 0.05);
}

export const sfx = {
  // Un pedacito de papel metalizado que se rompe
  rip() {
    const c = ac();
    if (!c) return;
    for (let i = 0; i < 3; i++) noise(c, { t: i * 0.012, dur: 0.03 + Math.random() * 0.04, freq: 1800 + Math.random() * 3500, q: 0.8, gain: 0.35 });
  },
  // Se termina de abrir el sobre
  pop() {
    const c = ac();
    if (!c) return;
    noise(c, { dur: 0.25, freq: 900, q: 0.6, gain: 0.5, type: "lowpass" });
    tone(c, { freq: 180, to: 60, dur: 0.25, gain: 0.35 });
    tone(c, { t: 0.05, freq: 660, to: 1320, dur: 0.35, type: "triangle", gain: 0.12 });
  },
  // Las figuritas salen del sobre
  whoosh() {
    const c = ac();
    if (!c) return;
    noise(c, { dur: 0.45, freq: 700, q: 0.7, gain: 0.25 });
  },
  flip() {
    const c = ac();
    if (!c) return;
    noise(c, { dur: 0.08, freq: 3000, q: 1.2, gain: 0.25 });
    tone(c, { t: 0.04, freq: 520, to: 780, dur: 0.12, type: "triangle", gain: 0.1 });
  },
  rare() {
    const c = ac();
    if (!c) return;
    [660, 880, 1100].forEach((f, i) => tone(c, { t: i * 0.08, freq: f, dur: 0.35, type: "triangle", gain: 0.14 }));
  },
  legendary() {
    const c = ac();
    if (!c) return;
    [523, 659, 784, 1047, 1319].forEach((f, i) => tone(c, { t: i * 0.09, freq: f, dur: 0.6, type: "triangle", gain: 0.15 }));
    for (let i = 0; i < 10; i++) tone(c, { t: 0.4 + i * 0.05, freq: 2000 + Math.random() * 2500, dur: 0.15, gain: 0.04 });
  },
  // Pegar una figurita: "plaf" con palmada
  stick() {
    const c = ac();
    if (!c) return;
    tone(c, { freq: 220, to: 90, dur: 0.12, gain: 0.35 });
    noise(c, { dur: 0.07, freq: 1500, q: 0.7, gain: 0.3 });
  },
  // Raspado: llamar seguido mientras se raspa
  scratch(power = 1) {
    const c = ac();
    if (!c) return;
    noise(c, { dur: 0.05, freq: 3500 + Math.random() * 3000, q: 2, gain: 0.12 * power, type: "bandpass" });
    noise(c, { dur: 0.04, freq: 8000, q: 0.5, gain: 0.05 * power, type: "highpass" });
  },
  win() {
    const c = ac();
    if (!c) return;
    [392, 523, 659, 784, 1047].forEach((f, i) => tone(c, { t: i * 0.1, freq: f, dur: 0.5, type: "square", gain: 0.06 }));
    [1047, 1319, 1568].forEach((f, i) => tone(c, { t: 0.55 + i * 0.06, freq: f, dur: 0.7, type: "triangle", gain: 0.12 }));
  },
};
