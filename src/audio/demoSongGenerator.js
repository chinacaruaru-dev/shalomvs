// Generates a 5-stem worship/pop-rock Demo VS (120 BPM, 4/4, 16 bars = 32s)
// using OfflineAudioContext so users can immediately test Multitrack, Solo/Mute, Pan, and Stereo/Mono/Split L-R!

export async function generateDemoMultitrack(sampleRate = 44100) {
  const bpm = 120;
  const beatSec = 60 / bpm; // 0.5s
  const bars = 16;
  const duration = bars * 4 * beatSec; // 32s

  // Progression: C - G - Am - F (2 bars each, repeated twice)
  const chords = [
    { root: 130.81, notes: [261.63, 329.63, 392.0, 523.25] }, // C
    { root: 98.0, notes: [196.0, 246.94, 293.66, 392.0] },   // G
    { root: 110.0, notes: [220.0, 261.63, 329.63, 440.0] },  // Am
    { root: 87.31, notes: [174.61, 220.0, 261.63, 349.23] }, // F
  ];

  const [drums, bass, pad, guitar, guide] = await Promise.all([
    renderDrums(sampleRate, duration, beatSec, bars),
    renderBass(sampleRate, duration, beatSec, bars, chords),
    renderPad(sampleRate, duration, beatSec, bars, chords),
    renderGuitarArp(sampleRate, duration, beatSec, bars, chords),
    renderGuideCue(sampleRate, duration, beatSec, bars),
  ]);

  return {
    name: "Demo Worship VS (120 BPM)",
    bpm,
    key: "C",
    timeSignature: "4/4",
    markers: [
      { label: "Intro", time: 0 },
      { label: "Verso", time: 8 },
      { label: "Refrão", time: 16 },
      { label: "Final", time: 24 },
    ],
    tracks: [
      { buffer: drums, meta: { name: "Bateria (Drums)", category: "drums", color: "#ef4444", isCue: false, volume: 0.9 } },
      { buffer: bass, meta: { name: "Baixo (Bass)", category: "bass", color: "#8b5cf6", isCue: false, volume: 0.85 } },
      { buffer: pad, meta: { name: "Teclado Pad", category: "pad", color: "#14b8a6", isCue: false, volume: 0.72 } },
      { buffer: guitar, meta: { name: "Guitarra Arpejo", category: "guitar", color: "#ec4899", isCue: false, volume: 0.7 } },
      { buffer: guide, meta: { name: "Guia (Cue)", category: "guide", color: "#f59e0b", isCue: true, volume: 0.8 } },
    ],
  };
}

function createNoiseBuffer(ctx, durationSec) {
  const length = Math.floor(ctx.sampleRate * durationSec);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

async function renderDrums(sampleRate, duration, beatSec, bars) {
  const ctx = new OfflineAudioContext(2, Math.floor(sampleRate * duration), sampleRate);
  const noiseBuf = createNoiseBuffer(ctx, 0.25);

  for (let bar = 0; bar < bars; bar++) {
    const barStart = bar * 4 * beatSec;
    const isChorus = bar >= 8 && bar < 12;

    for (let step = 0; step < 8; step++) {
      const t = barStart + step * (beatSec / 2);

      // Hi-hat on eighth notes
      const hatSrc = ctx.createBufferSource();
      hatSrc.buffer = noiseBuf;
      const hatFilter = ctx.createBiquadFilter();
      hatFilter.type = "highpass";
      hatFilter.frequency.value = 7500;
      const hatGain = ctx.createGain();
      const hatAmp = step % 2 === 0 ? 0.14 : 0.08;
      hatGain.gain.setValueAtTime(hatAmp, t);
      hatGain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      hatSrc.connect(hatFilter);
      hatFilter.connect(hatGain);
      hatGain.connect(ctx.destination);
      hatSrc.start(t);
      hatSrc.stop(t + 0.06);

      // Kick on 1, 3 (and syncopated 'and' of 3 in chorus)
      if (step === 0 || step === 4 || (isChorus && step === 5)) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.setValueAtTime(140, t);
        osc.frequency.exponentialRampToValueAtTime(42, t + 0.14);
        gain.gain.setValueAtTime(0.65, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.22);
      }

      // Snare on beats 2 and 4
      if (step === 2 || step === 6) {
        const snSrc = ctx.createBufferSource();
        snSrc.buffer = noiseBuf;
        const snFilter = ctx.createBiquadFilter();
        snFilter.type = "bandpass";
        snFilter.frequency.value = 1800;
        const snGain = ctx.createGain();
        snGain.gain.setValueAtTime(0.32, t);
        snGain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
        snSrc.connect(snFilter);
        snFilter.connect(snGain);
        snGain.connect(ctx.destination);
        snSrc.start(t);
        snSrc.stop(t + 0.18);

        const body = ctx.createOscillator();
        const bodyGain = ctx.createGain();
        body.type = "triangle";
        body.frequency.setValueAtTime(210, t);
        body.frequency.exponentialRampToValueAtTime(115, t + 0.08);
        bodyGain.gain.setValueAtTime(0.28, t);
        bodyGain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
        body.connect(bodyGain);
        bodyGain.connect(ctx.destination);
        body.start(t);
        body.stop(t + 0.11);
      }
    }
  }
  return ctx.startRendering();
}

async function renderBass(sampleRate, duration, beatSec, bars, chords) {
  const ctx = new OfflineAudioContext(2, Math.floor(sampleRate * duration), sampleRate);
  for (let bar = 0; bar < bars; bar++) {
    const chord = chords[Math.floor(bar / 2) % chords.length];
    const barStart = bar * 4 * beatSec;

    for (let beat = 0; beat < 8; beat++) {
      const t = barStart + beat * (beatSec / 2);
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(chord.root / 2, t);
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(420, t);
      filter.frequency.exponentialRampToValueAtTime(180, t + 0.22);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.34, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + beatSec * 0.48);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + beatSec * 0.5);
    }
  }
  return ctx.startRendering();
}

async function renderPad(sampleRate, duration, beatSec, bars, chords) {
  const ctx = new OfflineAudioContext(2, Math.floor(sampleRate * duration), sampleRate);
  const chordDur = 2 * 4 * beatSec; // 2 bars per chord

  for (let c = 0; c < bars / 2; c++) {
    const chord = chords[c % chords.length];
    const start = c * chordDur;

    chord.notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const pan = ctx.createStereoPanner();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, start);
      osc.detune.setValueAtTime((idx - 1.5) * 6, start);

      pan.pan.value = (idx % 2 === 0 ? -0.35 : 0.35);
      filter.type = "lowpass";
      filter.frequency.value = 1100;

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.085, start + 0.6);
      gain.gain.setValueAtTime(0.085, start + chordDur - 0.5);
      gain.gain.linearRampToValueAtTime(0.001, start + chordDur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(pan);
      pan.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + chordDur + 0.05);
    });
  }
  return ctx.startRendering();
}

async function renderGuitarArp(sampleRate, duration, beatSec, bars, chords) {
  const ctx = new OfflineAudioContext(2, Math.floor(sampleRate * duration), sampleRate);
  const pattern = [0, 1, 2, 3, 2, 1, 2, 3];

  for (let bar = 0; bar < bars; bar++) {
    const chord = chords[Math.floor(bar / 2) % chords.length];
    const barStart = bar * 4 * beatSec;

    for (let step = 0; step < 8; step++) {
      const t = barStart + step * (beatSec / 2);
      const freq = chord.notes[pattern[step]];

      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      const pan = ctx.createStereoPanner();

      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq * 2, t);
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(2800, t);
      filter.frequency.exponentialRampToValueAtTime(900, t + 0.3);

      pan.pan.value = step % 2 === 0 ? -0.25 : 0.25;

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(pan);
      pan.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    }
  }
  return ctx.startRendering();
}

async function renderGuideCue(sampleRate, duration, beatSec, bars) {
  const ctx = new OfflineAudioContext(2, Math.floor(sampleRate * duration), sampleRate);
  // Subtle cue tone signal at section transitions (bar 4, 8, 12 — bar 0 is handled by the app's voice count-in)
  const cueBars = [4, 8, 12];
  for (const bar of cueBars) {
    const barStart = bar * 4 * beatSec;
    for (let b = 0; b < 4; b++) {
      const t = barStart + b * beatSec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(b === 0 ? 1046.5 : 783.99, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.28, t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.1);
    }
  }
  return ctx.startRendering();
}
