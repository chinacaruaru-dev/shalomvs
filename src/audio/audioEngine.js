// Sample-accurate Web Audio API Multitrack Engine with Stereo / Mono / Split L-R routing

const INSTRUMENT_PROFILES = [
  { key: "click", match: /click|metronom|clk/i, color: "#06b6d4", isCue: true },
  { key: "guide", match: /guia|guide|cue|voz.*guia|count/i, color: "#f59e0b", isCue: true },
  { key: "drums", match: /drum|bateria|bat|perc|kick|snare|loop/i, color: "#ef4444", isCue: false },
  { key: "bass", match: /bass|baixo|sub|synth\s*bass/i, color: "#8b5cf6", isCue: false },
  { key: "keys", match: /key|teclad|piano|rhodes|organ|synth/i, color: "#3b82f6", isCue: false },
  { key: "guitar", match: /guit|violao|violão|gtr|eg|ag/i, color: "#ec4899", isCue: false },
  { key: "pad", match: /pad|string|cordas|atmos|ambien/i, color: "#14b8a6", isCue: false },
  { key: "vocals", match: /voc|voz|bgv|choir|coral|back/i, color: "#10b981", isCue: false },
];

export function classifyTrack(filename) {
  const cleanName = filename.replace(/\.[^/.]+$/, "");
  for (const profile of INSTRUMENT_PROFILES) {
    if (profile.match.test(cleanName)) {
      return { name: cleanName, category: profile.key, color: profile.color, isCue: profile.isCue };
    }
  }
  return { name: cleanName, category: "other", color: "#64748b", isCue: false };
}

export class MultitrackEngine {
  constructor() {
    this.ctx = null;
    this.masterMixBus = null;
    this.outputModeNode = null;
    this.masterGain = null;
    this.limiter = null;
    this.splitter = null;
    this.analyserL = null;
    this.analyserR = null;

    this.tracks = [];
    this.outputMode = "stereo"; // 'stereo' | 'mono' | 'split'
    this.masterVolume = 1.0;

    this.isPlaying = false;
    this.loop = false;
    this.duration = 0;
    this.pauseOffset = 0;
    this.playbackStartTime = 0;

    this._onEndedCallbacks = [];
    this._endCheckTimer = null;
    this._vuDataL = new Uint8Array(64);
    this._vuDataR = new Uint8Array(64);
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: "interactive" });

      this.masterMixBus = this.ctx.createGain();
      this.outputModeNode = this.ctx.createGain();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.masterVolume;

      // Gentle safety limiter for live stage protection
      this.limiter = this.ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -1.5;
      this.limiter.knee.value = 6;
      this.limiter.ratio.value = 12;
      this.limiter.attack.value = 0.003;
      this.limiter.release.value = 0.1;

      this.splitter = this.ctx.createChannelSplitter(2);
      this.analyserL = this.ctx.createAnalyser();
      this.analyserR = this.ctx.createAnalyser();
      this.analyserL.fftSize = 128;
      this.analyserR.fftSize = 128;

      this.masterMixBus.connect(this.outputModeNode);
      this.outputModeNode.connect(this.masterGain);
      this.masterGain.connect(this.limiter);
      this.limiter.connect(this.ctx.destination);
      this.limiter.connect(this.splitter);
      this.splitter.connect(this.analyserL, 0);
      this.splitter.connect(this.analyserR, 1);

      this.applyOutputModeNode();
    }

    if (this.ctx.state === "suspended") {
      this.ctx.resume();
    }
    return this.ctx;
  }

  getMasterMixBus() {
    this.ensureContext();
    return this.masterMixBus;
  }

  async setSinkId(deviceId) {
    this.ensureContext();
    if (typeof this.ctx.setSinkId === "function") {
      await this.ctx.setSinkId(deviceId);
      return true;
    }
    return false;
  }

  setOutputMode(mode) {
    this.outputMode = mode;
    if (this.outputModeNode) {
      this.applyOutputModeNode();
    }

    if (mode === "split") {
      for (const track of this.tracks) {
        const targetPan = track.isCue ? -1 : 1;
        this.setTrackPan(track.id, targetPan);
      }
    } else if (mode === "stereo") {
      for (const track of this.tracks) {
        if (track.savedPan !== undefined) {
          this.setTrackPan(track.id, track.savedPan);
        } else {
          this.setTrackPan(track.id, 0);
        }
      }
    }
  }

  applyOutputModeNode() {
    if (!this.outputModeNode) return;
    if (this.outputMode === "mono") {
      this.outputModeNode.channelCount = 1;
      this.outputModeNode.channelCountMode = "explicit";
      this.outputModeNode.channelInterpretation = "speakers";
    } else {
      this.outputModeNode.channelCount = 2;
      this.outputModeNode.channelCountMode = "max";
      this.outputModeNode.channelInterpretation = "speakers";
    }
  }

  setMasterVolume(value) {
    this.masterVolume = value;
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      const g = this.masterGain.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(value, now + 0.01);
      if (value === 0) {
        g.setValueAtTime(0, now + 0.011);
      }
    }
  }

  async addTrackFromFile(file) {
    const ctx = this.ensureContext();
    const arrayBuffer = await file.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    const meta = classifyTrack(file.name);
    return this.addTrackFromBuffer(audioBuffer, meta);
  }

  addTrackFromBuffer(audioBuffer, meta = {}) {
    const ctx = this.ensureContext();
    const id = `trk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const gainNode = ctx.createGain();
    const panNode = ctx.createStereoPanner();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;

    const initialPan = this.outputMode === "split" ? (meta.isCue ? -1 : 1) : (meta.pan ?? 0);
    panNode.pan.value = initialPan;

    gainNode.connect(panNode);
    panNode.connect(analyser);
    analyser.connect(this.masterMixBus);

    const track = {
      id,
      name: meta.name || "Nova Faixa",
      category: meta.category || "other",
      color: meta.color || "#10b981",
      isCue: Boolean(meta.isCue),
      buffer: audioBuffer,
      volume: meta.volume ?? 0.9,
      pan: initialPan,
      savedPan: meta.pan ?? 0,
      muted: false,
      solo: false,
      gainNode,
      panNode,
      analyser,
      vuData: new Uint8Array(64),
      source: null,
    };

    this.tracks.push(track);
    this.recomputeDuration();
    this.updateTrackGains();

    // If already playing, start this newly added track in sync
    if (this.isPlaying) {
      const currentPos = this.getCurrentTime();
      if (currentPos < track.buffer.duration) {
        this._startSingleTrack(track, this.ctx.currentTime + 0.02, currentPos);
      }
    }

    return track;
  }

  removeTrack(trackId) {
    const idx = this.tracks.findIndex((t) => t.id === trackId);
    if (idx === -1) return;
    const track = this.tracks[idx];
    this._stopSingleTrack(track);
    track.gainNode.disconnect();
    track.panNode.disconnect();
    track.analyser.disconnect();
    this.tracks.splice(idx, 1);
    this.recomputeDuration();
    this.updateTrackGains();
    if (this.tracks.length === 0 && this.isPlaying) {
      this.stop();
    }
  }

  clearTracks() {
    this.stop();
    this.disposeTracks(this.tracks);
    this.tracks = [];
    this.duration = 0;
    this.pauseOffset = 0;
  }

  disposeTracks(tracksList) {
    if (!tracksList) return;
    for (const track of tracksList) {
      this._stopSingleTrack(track);
      try {
        track.gainNode.disconnect();
        track.panNode.disconnect();
        track.analyser.disconnect();
      } catch {
        // ignore already disconnected nodes
      }
    }
  }

  setActiveTracks(tracksList) {
    this.stop();
    this.tracks = tracksList || [];
    this.recomputeDuration();
    this.pauseOffset = 0;
    if (this.outputMode === "split") {
      for (const track of this.tracks) {
        this.setTrackPan(track.id, track.isCue ? -1 : 1);
      }
    }
    this.updateTrackGains();
  }

  recomputeDuration() {
    this.duration = this.tracks.reduce((max, t) => Math.max(max, t.buffer.duration), 0);
  }

  setTrackVolume(trackId, volume) {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return;
    track.volume = volume;
    this.updateTrackGains();
  }

  setTrackPan(trackId, pan) {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return;
    track.pan = Math.max(-1, Math.min(1, pan));
    if (this.outputMode !== "split") {
      track.savedPan = track.pan;
    }
    if (this.ctx) {
      track.panNode.pan.setTargetAtTime(track.pan, this.ctx.currentTime, 0.015);
    } else {
      track.panNode.pan.value = track.pan;
    }
  }

  toggleMute(trackId) {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return;
    track.muted = !track.muted;
    this.updateTrackGains();
  }

  toggleSolo(trackId) {
    const track = this.tracks.find((t) => t.id === trackId);
    if (!track) return;
    track.solo = !track.solo;
    this.updateTrackGains();
  }

  resetMuteSolo() {
    for (const track of this.tracks) {
      track.muted = false;
      track.solo = false;
    }
    this.updateTrackGains();
  }

  isTrackAudible(track) {
    const anySolo = this.tracks.some((t) => t.solo);
    if (anySolo) {
      return track.solo && !track.muted;
    }
    return !track.muted;
  }

  updateTrackGains() {
    const now = this.ctx ? this.ctx.currentTime : 0;
    for (const track of this.tracks) {
      const audible = this.isTrackAudible(track);
      const target = audible ? track.volume : 0;
      const g = track.gainNode.gain;
      if (this.ctx && this.ctx.state === "running") {
        g.cancelScheduledValues(now);
        g.setValueAtTime(g.value, now);
        g.linearRampToValueAtTime(target, now + 0.008);
        if (!audible) {
          // Guarantee exact hard zero silence with zero exponential tail
          g.setValueAtTime(0, now + 0.009);
        }
      } else {
        g.cancelScheduledValues(0);
        g.value = target;
      }
    }
  }

  play(fromOffset = null, scheduledStartAt = null) {
    if (this.tracks.length === 0) return null;
    const ctx = this.ensureContext();
    this._stopAllSources();

    const offset = fromOffset !== null ? Math.max(0, Math.min(fromOffset, this.duration)) : this.pauseOffset;
    const startAt = scheduledStartAt !== null ? scheduledStartAt : ctx.currentTime + 0.04;

    this.playbackStartTime = startAt - offset;
    this.pauseOffset = offset;
    this.isPlaying = true;
    this.updateTrackGains();

    for (const track of this.tracks) {
      if (offset < track.buffer.duration) {
        this._startSingleTrack(track, startAt, offset);
      }
    }

    this._scheduleEndWatch();
    return { startAt, offset };
  }

  pause() {
    if (!this.isPlaying) return;
    this.pauseOffset = this.getCurrentTime();
    this._stopAllSources();
    this.isPlaying = false;
    clearInterval(this._endCheckTimer);
  }

  stop() {
    this._stopAllSources();
    this.isPlaying = false;
    this.pauseOffset = 0;
    clearInterval(this._endCheckTimer);
  }

  seek(seconds) {
    const clamped = Math.max(0, Math.min(seconds, this.duration));
    this.pauseOffset = clamped;
    if (this.isPlaying) {
      return this.play(clamped);
    }
    return { startAt: null, offset: clamped };
  }

  getCurrentTime() {
    if (!this.isPlaying || !this.ctx) return this.pauseOffset;
    const elapsed = this.ctx.currentTime - this.playbackStartTime;
    if (this.duration > 0 && elapsed >= this.duration) {
      return this.loop ? elapsed % this.duration : this.duration;
    }
    return Math.max(0, elapsed);
  }

  onEnded(cb) {
    this._onEndedCallbacks.push(cb);
  }

  _startSingleTrack(track, when, offset) {
    const source = this.ctx.createBufferSource();
    source.buffer = track.buffer;
    source.connect(track.gainNode);
    source.start(when, offset);
    track.source = source;
  }

  _stopSingleTrack(track) {
    if (track.source) {
      try {
        track.source.stop();
        track.source.disconnect();
      } catch {
        // Ignore already stopped sources
      }
      track.source = null;
    }
  }

  _stopAllSources() {
    for (const track of this.tracks) {
      this._stopSingleTrack(track);
    }
  }

  _scheduleEndWatch() {
    clearInterval(this._endCheckTimer);
    this._endCheckTimer = setInterval(() => {
      if (!this.isPlaying || this.duration <= 0) return;
      const nowPos = this.ctx.currentTime - this.playbackStartTime;
      if (nowPos >= this.duration) {
        if (this.loop) {
          const info = this.play(0);
          for (const cb of this._onEndedCallbacks) cb({ looped: true, ...info });
        } else {
          this.stop();
          for (const cb of this._onEndedCallbacks) cb({ looped: false });
        }
      }
    }, 35);
  }

  getMasterLevels() {
    if (!this.analyserL || !this.analyserR) return { left: 0, right: 0 };
    return {
      left: this._computeRms(this.analyserL, this._vuDataL),
      right: this._computeRms(this.analyserR, this._vuDataR),
    };
  }

  getTrackLevel(track) {
    if (!track.analyser || !this.isPlaying) return 0;
    return this._computeRms(track.analyser, track.vuData);
  }

  _computeRms(analyser, dataArray) {
    analyser.getByteTimeDomainData(dataArray);
    let sum = 0;
    for (let i = 0; i < dataArray.length; i++) {
      const v = (dataArray[i] - 128) / 128;
      sum += v * v;
    }
    const rms = Math.sqrt(sum / dataArray.length);
    return Math.min(1, rms * 2.6);
  }
}
