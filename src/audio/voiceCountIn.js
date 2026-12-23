// Sample-accurate Human Voice Count-In Engine (Web Audio API)
// Uses pre-rendered PT-BR and EN-US human voice WAVs routed directly through the Metronome bus
// so it respects Click Volume, Click Pan, Stereo, Mono, and Split L/R routing with zero drift.

export class VoiceCountIn {
  constructor(engine, metronome) {
    this.engine = engine;
    this.metronome = metronome;

    this.bars = 0; // 0 = off, 1 = 1 bar, 2 = 2 bars
    this.language = "pt"; // 'pt' | 'en'
    this.startPhrase = "none"; // 'none' | 'intro' | 'verso' | 'ponte' | 'solo' | 'final'
    this.cache = { pt: new Map(), en: new Map() };
    this.phraseCache = { pt: new Map(), en: new Map() };
    this.activeSources = [];
    this.activeTimers = [];
    this.isCountingIn = false;
  }

  setBars(bars) {
    this.bars = Number(bars) || 0;
  }

  setLanguage(lang) {
    this.language = lang === "en" ? "en" : "pt";
  }

  setStartPhrase(phrase) {
    this.startPhrase = phrase || "none";
  }

  async loadPhrase(phraseKey, lang = this.language) {
    if (!phraseKey || phraseKey === "none") return null;
    const ctx = this.engine.ensureContext();
    const cache = this.phraseCache[lang];
    if (cache.has(phraseKey)) return cache.get(phraseKey);

    try {
      const res = await fetch(`assets/voice/${lang}/${phraseKey}.wav`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = await res.arrayBuffer();
      const decoded = await ctx.decodeAudioData(buf);
      const trimmed = this._trimLeadingSilence(ctx, decoded);
      cache.set(phraseKey, trimmed);
      return trimmed;
    } catch (err) {
      console.warn(`Falha ao carregar frase ${lang}/${phraseKey}.wav`, err);
      return null;
    }
  }

  async playPhraseNow(phraseKey) {
    const ctx = this.metronome._ensureNodes();
    const buffer = await this.loadPhrase(phraseKey, this.language);
    if (!buffer) return false;

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const gain = ctx.createGain();
    gain.gain.value = Math.max(0.25, this.metronome.volume * 1.35);
    src.connect(gain);
    gain.connect(this.metronome.panNode);

    src.start(ctx.currentTime + 0.01);
    return true;
  }

  async preload(lang = this.language, maxBeat = 8) {
    const ctx = this.engine.ensureContext();
    const langCache = this.cache[lang];
    const tasks = [];

    for (let n = 1; n <= maxBeat; n++) {
      if (langCache.has(n)) continue;
      tasks.push(
        fetch(`assets/voice/${lang}/${n}.wav`)
          .then((res) => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.arrayBuffer();
          })
          .then((buf) => ctx.decodeAudioData(buf))
          .then((decoded) => {
            const trimmed = this._trimLeadingSilence(ctx, decoded);
            langCache.set(n, trimmed);
          })
          .catch((err) => {
            console.warn(`Falha ao carregar voz ${lang}/${n}.wav`, err);
          })
      );
    }

    await Promise.all(tasks);
  }

  // Trims leading silence so the spoken transient hits dead-on the beat
  _trimLeadingSilence(ctx, buffer, threshold = 0.018) {
    const data = buffer.getChannelData(0);
    let startSample = 0;
    for (let i = 0; i < data.length; i++) {
      if (Math.abs(data[i]) >= threshold) {
        // Keep ~4ms pre-roll for natural attack
        startSample = Math.max(0, i - Math.floor(buffer.sampleRate * 0.004));
        break;
      }
    }

    const newLength = Math.max(1, buffer.length - startSample);
    const trimmed = ctx.createBuffer(buffer.numberOfChannels, newLength, buffer.sampleRate);
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
      const src = buffer.getChannelData(ch);
      const dst = trimmed.getChannelData(ch);
      dst.set(src.subarray(startSample));
    }
    return trimmed;
  }

  cancel() {
    this.isCountingIn = false;
    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeSources = [];
    for (const id of this.activeTimers) {
      clearTimeout(id);
    }
    this.activeTimers = [];
  }

  // Schedules the count-in and returns { startAt, countInDuration, targetStartAt }
  async scheduleCountIn({ onBeat, onComplete }) {
    this.cancel();
    const ctx = this.metronome._ensureNodes();
    const beatsPerBar = this.metronome.beatsPerBar;
    const beatUnit = this.metronome.beatUnit;
    const beatSec = (60 / this.metronome.bpm) * (4 / beatUnit);

    await this.preload(this.language, Math.max(beatsPerBar, 4));
    const phraseBuf = this.startPhrase !== "none" ? await this.loadPhrase(this.startPhrase, this.language) : null;

    const nowBase = ctx.currentTime + 0.06;
    const phraseLeadSec = phraseBuf ? Math.max(beatSec, Math.ceil(phraseBuf.duration / beatSec) * beatSec) : 0;
    const startAt = nowBase + phraseLeadSec;
    const totalBeats = this.bars * beatsPerBar;
    const countInDuration = totalBeats * beatSec;
    const targetStartAt = startAt + countInDuration;
    this.isCountingIn = true;

    if (phraseBuf) {
      const pSrc = ctx.createBufferSource();
      pSrc.buffer = phraseBuf;
      const pGain = ctx.createGain();
      pGain.gain.value = Math.max(0.25, this.metronome.volume * 1.35);
      pSrc.connect(pGain);
      pGain.connect(this.metronome.panNode);
      pSrc.start(nowBase);
      this.activeSources.push(pSrc);

      if (onBeat) {
        onBeat({
          beatInBar: -1,
          spokenNumber: this.startPhrase.toUpperCase(),
          barNumber: 0,
          totalBars: this.bars,
        });
      }
    }

    const langCache = this.cache[this.language];

    // Build beat sequence:
    // 1 bar in 4/4 => [1, 2, 3, 4]
    // 2 bars in 4/4 => Bar 1: [1, _, 2, _] (classic band half-time intro), Bar 2: [1, 2, 3, 4]
    // Other signatures in 2 bars => [1..N, 1..N]
    for (let i = 0; i < totalBeats; i++) {
      const barIndex = Math.floor(i / beatsPerBar);
      const beatInBar = i % beatsPerBar; // 0-indexed
      const when = startAt + i * beatSec;

      let spokenNumber = beatInBar + 1;
      let shouldSpeak = true;

      if (this.bars === 2 && beatsPerBar === 4 && barIndex === 0) {
        if (beatInBar === 0) spokenNumber = 1;
        else if (beatInBar === 2) spokenNumber = 2;
        else shouldSpeak = false;
      }

      // Schedule click pip underneath the voice if click is enabled
      if (this.metronome.enabled) {
        this.metronome._triggerSound(when, beatInBar === 0, true);
      }

      // Schedule human voice buffer routed through metronome pan/gain
      if (shouldSpeak) {
        const voiceBuf = langCache.get(spokenNumber);
        if (voiceBuf) {
          const src = ctx.createBufferSource();
          src.buffer = voiceBuf;
          // Speed up slightly at high BPMs (>145) so words never overlap
          if (this.metronome.bpm > 145) {
            src.playbackRate.value = Math.min(1.45, this.metronome.bpm / 140);
          }

          const voiceBoost = ctx.createGain();
          voiceBoost.gain.value = Math.max(0.2, this.metronome.volume * 1.3);
          src.connect(voiceBoost);
          voiceBoost.connect(this.metronome.panNode);

          src.start(when);
          this.activeSources.push(src);
        }
      }

      // Visual LED & label callback
      const delayMs = Math.max(0, (when - ctx.currentTime) * 1000);
      const timerId = setTimeout(() => {
        if (!this.isCountingIn) return;
        if (onBeat) {
          onBeat({
            beatInBar,
            spokenNumber: shouldSpeak ? spokenNumber : null,
            barNumber: barIndex + 1,
            totalBars: this.bars,
          });
        }
      }, delayMs);
      this.activeTimers.push(timerId);
    }

    const doneDelayMs = Math.max(0, (targetStartAt - ctx.currentTime) * 1000);
    const doneTimer = setTimeout(() => {
      this.isCountingIn = false;
      if (onComplete) onComplete();
    }, doneDelayMs);
    this.activeTimers.push(doneTimer);

    return { startAt, countInDuration, targetStartAt };
  }
}
