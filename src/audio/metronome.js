// Sample-accurate Look-Ahead Metronome with Tap Tempo (Web Audio API)

export class PrecisionMetronome {
  constructor(engine) {
    this.engine = engine;
    this.enabled = true;
    this.isRunning = false;

    this.bpm = 120;
    this.beatsPerBar = 4;
    this.beatUnit = 4;
    this.subdivision = 1; // 1 = quarter, 2 = eighth, 3 = triplet, 4 = sixteenth
    this.soundType = "digital"; // 'digital' | 'woodblock' | 'stick' | 'soft'
    this.volume = 0.85;
    this.pan = 0;

    this.gainNode = null;
    this.panNode = null;

    // Look-ahead scheduler constants (Chris Wilson pattern)
    this.lookaheadMs = 25;
    this.scheduleAheadSec = 0.1;
    this.timerId = null;
    this.nextNoteTime = 0;
    this.currentSubStep = 0; // total subdivision steps since bar start

    // Tap tempo state
    this.tapTimes = [];
    this.onBeatCallback = null;
  }

  _ensureNodes() {
    const ctx = this.engine.ensureContext();
    if (!this.gainNode) {
      this.gainNode = ctx.createGain();
      this.panNode = ctx.createStereoPanner();
      this.gainNode.gain.value = this.enabled ? this.volume : 0;
      this.panNode.pan.value = this.pan;
      this.gainNode.connect(this.panNode);
      this.panNode.connect(this.engine.getMasterMixBus());
    }
    return ctx;
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (this.gainNode && this.engine.ctx) {
      const now = this.engine.ctx.currentTime;
      const g = this.gainNode.gain;
      const target = enabled ? this.volume : 0;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(target, now + 0.005);
      if (!enabled) {
        g.setValueAtTime(0, now + 0.006);
      }
    }
  }

  setBpm(bpm) {
    this.bpm = Math.max(40, Math.min(240, Math.round(bpm)));
  }

  setTimeSignature(tsString) {
    const [num, den] = tsString.split("/").map(Number);
    this.beatsPerBar = num || 4;
    this.beatUnit = den || 4;
  }

  setSubdivision(sub) {
    this.subdivision = Number(sub) || 1;
  }

  setSoundType(type) {
    this.soundType = type;
  }

  setVolume(vol) {
    this.volume = vol;
    if (this.gainNode && this.engine.ctx) {
      const now = this.engine.ctx.currentTime;
      const g = this.gainNode.gain;
      const target = this.enabled ? vol : 0;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(target, now + 0.01);
      if (!this.enabled) {
        g.setValueAtTime(0, now + 0.011);
      }
    }
  }

  setPan(pan) {
    this.pan = Math.max(-1, Math.min(1, pan));
    if (this.panNode && this.engine.ctx) {
      this.panNode.pan.setTargetAtTime(this.pan, this.engine.ctx.currentTime, 0.015);
    }
  }

  // Tap tempo: averages last 6 intervals, resets if pause > 2.2s
  registerTap() {
    const now = performance.now();
    if (this.tapTimes.length > 0 && now - this.tapTimes[this.tapTimes.length - 1] > 2200) {
      this.tapTimes = [];
    }
    this.tapTimes.push(now);
    if (this.tapTimes.length > 7) {
      this.tapTimes.shift();
    }
    if (this.tapTimes.length < 2) {
      return null;
    }

    let totalDiff = 0;
    for (let i = 1; i < this.tapTimes.length; i++) {
      totalDiff += this.tapTimes[i] - this.tapTimes[i - 1];
    }
    const avgMs = totalDiff / (this.tapTimes.length - 1);
    const detectedBpm = Math.round(60000 / avgMs);
    const clamped = Math.max(40, Math.min(240, detectedBpm));
    this.setBpm(clamped);
    return clamped;
  }

  // Start synced to a specific AudioContext time and song offset (seconds)
  start(startAt = null, offsetSeconds = 0) {
    const ctx = this._ensureNodes();
    this.stop();

    const stepDuration = this._getStepDuration();
    const totalStepsOffset = offsetSeconds / stepDuration;
    const nextStepIndex = Math.ceil(totalStepsOffset - 0.0001);
    const delayToNextStep = (nextStepIndex - totalStepsOffset) * stepDuration;

    const baseStart = startAt !== null ? startAt : ctx.currentTime + 0.04;
    this.nextNoteTime = baseStart + delayToNextStep;
    this.currentSubStep = nextStepIndex;
    this.isRunning = true;

    this.timerId = setInterval(() => this._scheduler(), this.lookaheadMs);
  }

  stop() {
    this.isRunning = false;
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  _getStepDuration() {
    // Adjust beat duration for compound/eighth signatures (e.g. 6/8 or 7/8)
    const beatSec = (60 / this.bpm) * (4 / this.beatUnit);
    return beatSec / this.subdivision;
  }

  _scheduler() {
    if (!this.isRunning || !this.engine.ctx) return;
    const ctx = this.engine.ctx;
    while (this.nextNoteTime < ctx.currentTime + this.scheduleAheadSec) {
      this._scheduleStep(this.currentSubStep, this.nextNoteTime);
      this.nextNoteTime += this._getStepDuration();
      this.currentSubStep++;
    }
  }

  _scheduleStep(stepIndex, time) {
    const stepsPerBar = this.beatsPerBar * this.subdivision;
    const stepInBar = ((stepIndex % stepsPerBar) + stepsPerBar) % stepsPerBar;
    const isMainBeat = stepInBar % this.subdivision === 0;
    const beatInBar = Math.floor(stepInBar / this.subdivision); // 0-indexed
    const isAccent = stepInBar === 0;

    if (this.enabled) {
      this._triggerSound(time, isAccent, isMainBeat);
    }

    if (isMainBeat && this.onBeatCallback) {
      const delayMs = Math.max(0, (time - this.engine.ctx.currentTime) * 1000);
      setTimeout(() => {
        if (this.isRunning) {
          this.onBeatCallback(beatInBar, isAccent);
        }
      }, delayMs);
    }
  }

  _triggerSound(time, isAccent, isMainBeat) {
    const ctx = this.engine.ctx;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();

    let freq = 900;
    let peak = isMainBeat ? 0.85 : 0.4;
    let decay = 0.035;

    if (this.soundType === "digital") {
      osc.type = "triangle";
      freq = isAccent ? 1680 : isMainBeat ? 1120 : 820;
      decay = isAccent ? 0.045 : 0.03;
    } else if (this.soundType === "woodblock") {
      osc.type = "sine";
      freq = isAccent ? 1280 : isMainBeat ? 880 : 660;
      decay = 0.05;
      osc.frequency.setValueAtTime(freq, time);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.72, time + decay);
    } else if (this.soundType === "stick") {
      osc.type = "square";
      freq = isAccent ? 2200 : isMainBeat ? 1650 : 1200;
      peak = isMainBeat ? 0.45 : 0.22;
      decay = 0.018;
    } else {
      // soft
      osc.type = "sine";
      freq = isAccent ? 980 : isMainBeat ? 660 : 520;
      peak = isMainBeat ? 0.7 : 0.35;
      decay = 0.06;
    }

    if (this.soundType !== "woodblock") {
      osc.frequency.setValueAtTime(freq, time);
    }

    env.gain.setValueAtTime(0.001, time);
    env.gain.linearRampToValueAtTime(peak, time + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0008, time + decay);

    osc.connect(env);
    env.connect(this.gainNode);

    osc.start(time);
    osc.stop(time + decay + 0.01);
  }
}
