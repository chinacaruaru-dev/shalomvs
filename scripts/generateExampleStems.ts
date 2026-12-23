// Generates a 6-track separated WAV multitrack example pack (120 BPM, 4/4, C Major, 16 bars = 32s)
// Output: exemplos/Exemplo_Worship_120BPM/*.wav

import { mkdirSync } from "fs";
import { join } from "path";

const SAMPLE_RATE = 44100;
const BPM = 120;
const BEAT_SEC = 60 / BPM; // 0.5s
const BARS = 16;
const DURATION = BARS * 4 * BEAT_SEC; // 32s
const TOTAL_SAMPLES = Math.floor(SAMPLE_RATE * DURATION);

const OUT_DIR = join(import.meta.dir, "..", "exemplos", "Exemplo_Worship_120BPM");
mkdirSync(OUT_DIR, { recursive: true });

// Chord progression: C - G - Am - F (2 bars each, repeated twice)
const CHORDS = [
  { root: 65.41, piano: [261.63, 329.63, 392.0, 493.88], pad: [130.81, 261.63, 329.63, 392.0], arp: [523.25, 659.25, 783.99, 1046.5] }, // Cmaj7
  { root: 49.0,  piano: [196.0, 246.94, 293.66, 392.0],  pad: [98.0, 196.0, 246.94, 293.66],  arp: [392.0, 493.88, 587.33, 783.99] },  // G
  { root: 55.0,  piano: [220.0, 261.63, 329.63, 392.0],  pad: [110.0, 220.0, 261.63, 329.63], arp: [440.0, 523.25, 659.25, 880.0] },   // Am7
  { root: 43.65, piano: [174.61, 220.0, 261.63, 329.63], pad: [87.31, 174.61, 220.0, 261.63], arp: [349.23, 440.0, 523.25, 698.46] },  // Fmaj7
];

function createStereoBuffer(): [Float32Array, Float32Array] {
  return [new Float32Array(TOTAL_SAMPLES), new Float32Array(TOTAL_SAMPLES)];
}

function mixSample(L: Float32Array, R: Float32Array, idx: number, valL: number, valR = valL) {
  if (idx >= 0 && idx < TOTAL_SAMPLES) {
    L[idx] += valL;
    R[idx] += valR;
  }
}

function softClip(x: number): number {
  return Math.tanh(x);
}

function encodeWavStereo(L: Float32Array, R: Float32Array, sampleRate: number): Uint8Array {
  const numChannels = 2;
  const bitsPerSample = 16;
  const bytesPerSample = bitsPerSample / 8;
  const dataSize = L.length * numChannels * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < L.length; i++) {
    const sL = Math.max(-1, Math.min(1, softClip(L[i])));
    const sR = Math.max(-1, Math.min(1, softClip(R[i])));
    view.setInt16(offset, Math.round(sL * 32767), true);
    offset += 2;
    view.setInt16(offset, Math.round(sR * 32767), true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

// 1. BATERIA (Drums)
function renderDrums(): [Float32Array, Float32Array] {
  const [L, R] = createStereoBuffer();
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647) * 2 - 1;
  };

  const addKick = (startSec: number, gain = 0.85) => {
    const start = Math.floor(startSec * SAMPLE_RATE);
    const len = Math.floor(0.24 * SAMPLE_RATE);
    let phase = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SAMPLE_RATE;
      const freq = 44 + 115 * Math.exp(-t * 28);
      phase += (2 * Math.PI * freq) / SAMPLE_RATE;
      const env = Math.exp(-t * 14);
      const v = Math.sin(phase) * env * gain;
      mixSample(L, R, start + i, v, v);
    }
  };

  const addSnare = (startSec: number, gain = 0.55) => {
    const start = Math.floor(startSec * SAMPLE_RATE);
    const len = Math.floor(0.2 * SAMPLE_RATE);
    let prev = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SAMPLE_RATE;
      const tone = Math.sin(2 * Math.PI * (185 - 50 * t) * t) * Math.exp(-t * 24) * 0.45;
      const rawNoise = rand();
      const hp = rawNoise - prev * 0.7;
      prev = rawNoise;
      const noise = hp * Math.exp(-t * 18) * 0.65;
      const v = (tone + noise) * gain;
      mixSample(L, R, start + i, v * 0.96, v * 1.04);
    }
  };

  const addHat = (startSec: number, gain = 0.16, open = false) => {
    const start = Math.floor(startSec * SAMPLE_RATE);
    const dur = open ? 0.28 : 0.065;
    const len = Math.floor(dur * SAMPLE_RATE);
    let prev = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SAMPLE_RATE;
      const n = rand();
      const hp = n - prev * 0.92;
      prev = n;
      const env = Math.exp(-t * (open ? 12 : 52));
      const v = hp * env * gain;
      mixSample(L, R, start + i, v * 0.75, v * 1.25);
    }
  };

  const addCrash = (startSec: number, gain = 0.25) => {
    const start = Math.floor(startSec * SAMPLE_RATE);
    const len = Math.floor(1.4 * SAMPLE_RATE);
    let prev = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SAMPLE_RATE;
      const n = rand();
      const hp = n - prev * 0.88;
      prev = n;
      const env = Math.exp(-t * 2.6);
      const v = hp * env * gain;
      mixSample(L, R, start + i, v * 1.15, v * 0.85);
    }
  };

  for (let bar = 0; bar < BARS; bar++) {
    const barStart = bar * 4 * BEAT_SEC;
    const isIntro = bar < 4;
    const isChorus = bar >= 8 && bar < 12;

    if (bar === 4 || bar === 8 || bar === 12) {
      addCrash(barStart, 0.26);
    }

    for (let step = 0; step < 8; step++) {
      const t = barStart + step * (BEAT_SEC / 2);
      // Hi-hat on 8ths (softer in intro)
      addHat(t, isIntro ? 0.08 : (step % 2 === 0 ? 0.17 : 0.1), isChorus && step === 7);

      if (!isIntro) {
        if (step === 0 || step === 4 || (isChorus && step === 5)) {
          addKick(t, isChorus ? 0.9 : 0.78);
        }
        if (step === 2 || step === 6) {
          addSnare(t, isChorus ? 0.62 : 0.5);
        }
      } else if (step === 0) {
        // Gentle four-on-the-floor pulse on beat 1 during intro
        addKick(t, 0.52);
      }
    }
  }
  return [L, R];
}

// 2. BAIXO (Bass)
function renderBass(): [Float32Array, Float32Array] {
  const [L, R] = createStereoBuffer();
  for (let bar = 0; bar < BARS; bar++) {
    const chord = CHORDS[Math.floor(bar / 2) % CHORDS.length];
    const barStart = bar * 4 * BEAT_SEC;
    const isChorus = bar >= 8 && bar < 12;
    const steps = isChorus ? 8 : 4;
    const stepDur = (4 * BEAT_SEC) / steps;

    for (let s = 0; s < steps; s++) {
      const start = Math.floor((barStart + s * stepDur) * SAMPLE_RATE);
      const len = Math.floor(stepDur * 0.94 * SAMPLE_RATE);
      for (let i = 0; i < len; i++) {
        const t = i / SAMPLE_RATE;
        const env = Math.min(1, t / 0.012) * Math.exp(-t * 2.8);
        const f = chord.root;
        const v = (Math.sin(2 * Math.PI * f * t) * 0.72 + Math.sin(2 * Math.PI * f * 2 * t) * 0.25 + Math.sin(2 * Math.PI * f * 3 * t) * 0.08) * env * 0.58;
        mixSample(L, R, start + i, v, v);
      }
    }
  }
  return [L, R];
}

// 3. TECLADO PIANO (Keys)
function renderPiano(): [Float32Array, Float32Array] {
  const [L, R] = createStereoBuffer();
  for (let bar = 0; bar < BARS; bar++) {
    const chord = CHORDS[Math.floor(bar / 2) % CHORDS.length];
    const barStart = bar * 4 * BEAT_SEC;
    const hits = [0, 1.5, 2.5]; // syncopated worship piano rhythm in beats

    for (const beatOffset of hits) {
      const start = Math.floor((barStart + beatOffset * BEAT_SEC) * SAMPLE_RATE);
      const len = Math.floor(1.1 * SAMPLE_RATE);
      for (let i = 0; i < len; i++) {
        const t = i / SAMPLE_RATE;
        const env = Math.min(1, t / 0.008) * Math.exp(-t * 3.2);
        let sumL = 0;
        let sumR = 0;
        chord.piano.forEach((f, idx) => {
          const wave = Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(2 * Math.PI * f * 2 * t) * Math.exp(-t * 5);
          const pan = -0.35 + (idx / 3) * 0.7;
          sumL += wave * (1 - pan) * 0.5;
          sumR += wave * (1 + pan) * 0.5;
        });
        mixSample(L, R, start + i, sumL * env * 0.18, sumR * env * 0.18);
      }
    }
  }
  return [L, R];
}

// 4. PAD ATMOSFERA (Warm Stereo Pad)
function renderPad(): [Float32Array, Float32Array] {
  const [L, R] = createStereoBuffer();
  const chordDur = 2 * 4 * BEAT_SEC; // 4s per chord

  for (let c = 0; c < BARS / 2; c++) {
    const chord = CHORDS[c % CHORDS.length];
    const start = Math.floor(c * chordDur * SAMPLE_RATE);
    const len = Math.floor(chordDur * SAMPLE_RATE);

    for (let i = 0; i < len; i++) {
      const t = i / SAMPLE_RATE;
      const fadeIn = Math.min(1, t / 0.65);
      const fadeOut = Math.min(1, (chordDur - t) / 0.55);
      const env = fadeIn * fadeOut;

      let vL = 0;
      let vR = 0;
      chord.pad.forEach((f, idx) => {
        const detune = 1 + (idx - 1.5) * 0.0025;
        const s1 = Math.sin(2 * Math.PI * f * detune * t);
        const s2 = Math.sin(2 * Math.PI * f * (2 - detune) * t) * 0.5;
        const lfo = 0.85 + 0.15 * Math.sin(2 * Math.PI * 0.35 * t + idx);
        if (idx % 2 === 0) {
          vL += (s1 + s2) * lfo;
          vR += (s1 * 0.55 + s2) * lfo;
        } else {
          vL += (s1 * 0.55 + s2) * lfo;
          vR += (s1 + s2) * lfo;
        }
      });
      mixSample(L, R, start + i, vL * env * 0.095, vR * env * 0.095);
    }
  }
  return [L, R];
}

// 5. GUITARRA ARPEJO (Delayed Stereo Guitar)
function renderGuitar(): [Float32Array, Float32Array] {
  const [L, R] = createStereoBuffer();
  const pattern = [0, 1, 2, 3, 2, 1, 2, 3];
  const delaySamples = Math.floor(0.375 * SAMPLE_RATE); // dotted eighth delay!

  for (let bar = 0; bar < BARS; bar++) {
    if (bar < 2) continue; // guitar enters on bar 3
    const chord = CHORDS[Math.floor(bar / 2) % CHORDS.length];
    const barStart = bar * 4 * BEAT_SEC;

    for (let step = 0; step < 8; step++) {
      const start = Math.floor((barStart + step * (BEAT_SEC / 2)) * SAMPLE_RATE);
      const freq = chord.arp[pattern[step]];
      const len = Math.floor(0.42 * SAMPLE_RATE);
      const panL = step % 2 === 0 ? 0.85 : 0.45;
      const panR = step % 2 === 0 ? 0.45 : 0.85;

      for (let i = 0; i < len; i++) {
        const t = i / SAMPLE_RATE;
        const env = Math.min(1, t / 0.006) * Math.exp(-t * 7.5);
        const v = (Math.sin(2 * Math.PI * freq * t) * 0.7 + Math.sin(2 * Math.PI * freq * 2 * t) * 0.25) * env * 0.24;
        mixSample(L, R, start + i, v * panL, v * panR);
        // Dotted-eighth stereo ping-pong delay repeat
        mixSample(L, R, start + i + delaySamples, v * panR * 0.42, v * panL * 0.42);
      }
    }
  }
  return [L, R];
}

// 6. GUIA DE VOZ (Cue track using our real PT-BR voice 1..4 WAVs at section starts!)
async function renderGuide(): Promise<[Float32Array, Float32Array]> {
  const [L, R] = createStereoBuffer();

  // Load 1.wav..4.wav from assets/voice/pt
  const voiceSamples: Float32Array[] = [];
  for (let n = 1; n <= 4; n++) {
    const filePath = join(import.meta.dir, "..", "assets", "voice", "pt", `${n}.wav`);
    const bytes = new Uint8Array(await Bun.file(filePath).arrayBuffer());
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const srcRate = dv.getUint32(24, true);
    const channels = dv.getUint16(22, true);
    // Find 'data' chunk
    let offset = 12;
    while (offset < bytes.length - 8) {
      const id = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
      const size = dv.getUint32(offset + 4, true);
      if (id === "data") {
        offset += 8;
        const frameCount = Math.floor(size / (2 * channels));
        const mono = new Float32Array(frameCount);
        for (let f = 0; f < frameCount; f++) {
          mono[f] = dv.getInt16(offset + f * 2 * channels, true) / 32768;
        }
        // Trim leading silence
        let start = 0;
        for (let i = 0; i < mono.length; i++) {
          if (Math.abs(mono[i]) > 0.018) {
            start = Math.max(0, i - Math.floor(srcRate * 0.004));
            break;
          }
        }
        const trimmed = mono.subarray(start);
        // Resample to 44100 Hz (linear interpolation)
        const ratio = srcRate / SAMPLE_RATE;
        const outLen = Math.floor(trimmed.length / ratio);
        const resampled = new Float32Array(outLen);
        for (let i = 0; i < outLen; i++) {
          const pos = i * ratio;
          const idx = Math.floor(pos);
          const frac = pos - idx;
          const s0 = trimmed[idx] || 0;
          const s1 = trimmed[Math.min(trimmed.length - 1, idx + 1)] || 0;
          resampled[i] = s0 + (s1 - s0) * frac;
        }
        voiceSamples.push(resampled);
        break;
      }
      offset += 8 + size;
    }
  }

  // Place spoken "1, 2, 3, 4" section cues on bars 3 (before Verso), 7 (before Refrão), 11 (before Final)
  // (Bar 0 is handled by the app's Count-In so it never double-counts at the start!)
  const cueBars = [3, 7, 11];
  for (const bar of cueBars) {
    const barStart = bar * 4 * BEAT_SEC;
    for (let b = 0; b < 4; b++) {
      const start = Math.floor((barStart + b * BEAT_SEC) * SAMPLE_RATE);
      const clip = voiceSamples[b];
      if (!clip) continue;
      for (let i = 0; i < clip.length; i++) {
        const v = clip[i] * 0.9;
        mixSample(L, R, start + i, v, v);
      }
    }
  }

  return [L, R];
}

async function main() {
  const tracks: Array<{ filename: string; data: [Float32Array, Float32Array] }> = [
    { filename: "01_Bateria.wav", data: renderDrums() },
    { filename: "02_Baixo.wav", data: renderBass() },
    { filename: "03_Teclado_Piano.wav", data: renderPiano() },
    { filename: "04_Pad_Atmosfera.wav", data: renderPad() },
    { filename: "05_Guitarra_Arpejo.wav", data: renderGuitar() },
    { filename: "06_Guia_Voz.wav", data: await renderGuide() },
  ];

  for (const trk of tracks) {
    const wavBytes = encodeWavStereo(trk.data[0], trk.data[1], SAMPLE_RATE);
    const outPath = join(OUT_DIR, trk.filename);
    await Bun.write(outPath, wavBytes);
    console.log(`Gerado: ${trk.filename} (${(wavBytes.length / 1024 / 1024).toFixed(2)} MB)`);
  }
}

main();
