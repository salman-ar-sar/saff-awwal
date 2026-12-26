// Makes assets/sounds/beep.wav, a soft bell, from nothing but arithmetic, so no one else holds rights to it.
// Run: node scripts/build-sounds.mjs
import { Buffer } from 'node:buffer';
import { writeFileSync } from 'node:fs';

const RATE = 44100;
const SECONDS = 1.8;
const PEAK = 0.5;
// Two gentle strikes, a fourth apart. Partials: [multiple of the note, loudness, seconds to fade to 1/e].
const STRIKES = [{ at: 0, note: 523.25 }, { at: 0.28, note: 698.46 }];
const PARTIALS = [[1, 1, 0.42], [2, 0.35, 0.26], [3.01, 0.12, 0.14], [4.2, 0.05, 0.08]];

const count = Math.round(RATE * SECONDS);
const wave = Float64Array.from({ length: count }, (_, i) => {
  const t = i / RATE;
  let v = 0;
  for (const { at, note } of STRIKES) {
    const s = t - at;
    if (s < 0) continue;
    const attack = Math.min(1, s / 0.008); // no click at the start
    for (const [multiple, loud, fade] of PARTIALS) v += attack * loud * Math.exp(-s / fade) * Math.sin(2 * Math.PI * note * multiple * s);
  }
  return v * Math.min(1, (SECONDS - t) / 0.15); // nor at the end
});
const loudest = wave.reduce((most, v) => Math.max(most, Math.abs(v)), 0);

const data = Buffer.alloc(count * 2);
wave.forEach((v, i) => data.writeInt16LE(Math.round((v / loudest) * PEAK * 32767), i * 2));
const header = Buffer.alloc(44);
header.write('RIFF', 0); header.writeUInt32LE(36 + data.length, 4); header.write('WAVEfmt ', 8);
header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
header.writeUInt32LE(RATE, 24); header.writeUInt32LE(RATE * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
header.write('data', 36); header.writeUInt32LE(data.length, 40);
writeFileSync(new URL('../assets/sounds/beep.wav', import.meta.url), Buffer.concat([header, data]));
