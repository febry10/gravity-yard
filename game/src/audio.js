// audio.js — tiny synthesized sound effects (WebAudio, no audio files).
// Everything is generated, so the game ships zero audio assets.

let ctx = null;
let muted = false;

export function ensureAudio() {
  if (!ctx) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    } catch (e) { ctx = null; }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

export function setMuted(m) { muted = m; }

function tone(freq, dur, type, gain, slideTo) {
  if (muted) return;
  const ac = ensureAudio();
  if (!ac) return;
  const t0 = ac.currentTime;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type || 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  g.gain.setValueAtTime(gain || 0.12, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(g); g.connect(ac.destination);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}

function noiseBurst(dur, gain, lowpass) {
  if (muted) return;
  const ac = ensureAudio();
  if (!ac) return;
  const t0 = ac.currentTime;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buf;
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = lowpass || 800;
  const g = ac.createGain();
  g.gain.setValueAtTime(gain || 0.2, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  src.connect(filter); filter.connect(g); g.connect(ac.destination);
  src.start(t0);
}

export const sfx = {
  place() { tone(420, 0.07, 'triangle', 0.1, 300); },
  snap() { noiseBurst(0.12, 0.25, 2400); tone(180, 0.1, 'square', 0.06, 90); },
  thud(strength) { noiseBurst(0.09, Math.min(0.3, 0.08 + strength * 0.0004), 500); },
  boom() { noiseBurst(0.6, 0.5, 300); tone(70, 0.5, 'sine', 0.3, 30); },
  click() { tone(700, 0.04, 'square', 0.06); },
  win() {
    [523, 659, 784, 1047].forEach((f, i) => {
      setTimeout(() => tone(f, 0.22, 'triangle', 0.14), i * 110);
    });
  },
  quake() { noiseBurst(0.5, 0.3, 200); },
};
