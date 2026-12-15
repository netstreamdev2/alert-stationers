// Writes the picker's scan sounds (assets/sounds/*.wav). They are synthesised here from plain
// tones, so they are our own: nothing downloaded. Run: node scripts/make-sounds.mjs
import { Buffer } from "node:buffer";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RATE = 22050;
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "assets", "sounds");

/** A tone: frequency in Hz, length in ms, with odd harmonics for a harder edge. */
function tone(hz, ms, { volume = 0.5, harmonics = [], attack = 4, release = 20 } = {}) {
  const n = Math.round((RATE * ms) / 1000);
  const a = Math.round((RATE * attack) / 1000);
  const r = Math.round((RATE * release) / 1000);
  const samples = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    let v = Math.sin(2 * Math.PI * hz * t);
    for (const [k, gain] of harmonics) v += gain * Math.sin(2 * Math.PI * hz * k * t);
    const envelope = Math.min(1, i / Math.max(1, a), (n - i) / Math.max(1, r));
    samples[i] = v * envelope * volume;
  }
  return samples;
}

const silence = (ms) => new Float32Array(Math.round((RATE * ms) / 1000));

function join16(parts) {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const all = new Float32Array(total);
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.length;
  }
  // Keep the loudest point under full scale.
  const peak = all.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const scale = peak > 0.9 ? 0.9 / peak : 1;
  const data = Buffer.alloc(total * 2);
  all.forEach((v, i) => data.writeInt16LE(Math.round(v * scale * 32767), i * 2));
  return data;
}

function wav(data) {
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write("WAVE", 8);
  head.write("fmt ", 12);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20); // PCM
  head.writeUInt16LE(1, 22); // mono
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

const sounds = {
  // One unit counted: the short, bright beep of a till scanner.
  scan: [tone(2400, 95, { volume: 0.55, harmonics: [[3, 0.12]], release: 18 })],
  // A line finished: two rising notes.
  done: [
    tone(1568, 80, { volume: 0.45, harmonics: [[2, 0.1]], release: 15 }),
    tone(2093, 170, { volume: 0.45, harmonics: [[2, 0.1]], release: 120 }),
  ],
  // Refused (not in this order, one too many): a low double buzz.
  error: [
    tone(220, 120, {
      volume: 0.35,
      harmonics: [
        [3, 0.33],
        [5, 0.2],
        [7, 0.14],
      ],
      release: 15,
    }),
    silence(60),
    tone(220, 120, {
      volume: 0.35,
      harmonics: [
        [3, 0.33],
        [5, 0.2],
        [7, 0.14],
      ],
      release: 25,
    }),
  ],
};

mkdirSync(out, { recursive: true });
for (const [name, parts] of Object.entries(sounds)) {
  writeFileSync(join(out, `${name}.wav`), wav(join16(parts)));
  console.log(`assets/sounds/${name}.wav`);
}
