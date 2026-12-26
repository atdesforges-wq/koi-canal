// Writes the plucked notes in assets/sounds: the same ones the web game makes live
// (apps/web/lib/sound.ts). Run it with: node scripts/make-sounds.mjs
import { mkdirSync, writeFileSync } from "node:fs";

const RATE = 44100;
const out = new URL("../assets/sounds/", import.meta.url);
const run = (notes, gap, volume) => notes.map((f, i) => [f, i * gap, 0.35, volume]);

const SOUNDS = {
  grain0: [[392, 0, 0.07, 0.05]],
  grain1: [[440, 0, 0.07, 0.05]],
  grain2: [[523, 0, 0.07, 0.05]],
  grain3: [[587, 0, 0.07, 0.05]],
  lotus: run([294, 392, 440, 587, 784], 0.06, 0.12),
  bump: [[130, 0, 0.18, 0.2], ...run([587, 784, 1175], 0.05, 0.1)],
  treat: run([784, 880, 1175], 0.07, 0.12),
  extraLife: run([523, 587, 784, 1047], 0.1, 0.14),
  caught: run([440, 392, 330, 294, 220], 0.12, 0.14),
  cleared: run([392, 440, 523, 587, 784, 1047], 0.11, 0.14),
  start: run([294, 440, 587], 0.08, 0.12),
  over: run([294, 220, 147], 0.22, 0.14),
};
// The web game's levels are quiet for a phone speaker.
const LOUDER = 2;

mkdirSync(out, { recursive: true });
for (const [name, notes] of Object.entries(SOUNDS)) {
  const seconds = Math.max(...notes.map(([, at, length]) => at + length)) + 0.02;
  const mix = new Float64Array(Math.ceil(seconds * RATE));
  for (const [frequency, at, length, volume] of notes) {
    let phase = 0;
    for (let i = 0; i < length * RATE; i++) {
      const t = i / RATE;
      phase += (frequency * 1.02 ** Math.max(0, 1 - t / 0.03)) / RATE;
      const triangle = 1 - 4 * Math.abs(((phase + 0.25) % 1) - 0.5);
      const attack = 0.005;
      const level = t < attack ? (volume * t) / attack : volume * (0.0005 / volume) ** ((t - attack) / (length - attack));
      mix[Math.floor(at * RATE) + i] += triangle * level * LOUDER;
    }
  }
  const wav = Buffer.alloc(44 + mix.length * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + mix.length * 2, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(RATE, 24);
  wav.writeUInt32LE(RATE * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(mix.length * 2, 40);
  mix.forEach((v, i) => wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  writeFileSync(new URL(`${name}.wav`, out), wav);
}
