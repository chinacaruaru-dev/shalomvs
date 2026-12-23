// Automatic BPM Detector for imported multitrack stems & full songs
// 1. Checks filename for explicit BPM metadata (e.g. "120bpm", "BPM_74")
// 2. Runs fast onset-flux autocorrelation directly on the AudioBuffer (60-180 BPM)

const CATEGORY_PRIORITY = {
  drums: 5,
  click: 4,
  bass: 3,
  other: 2,
  guitar: 2,
  keys: 1,
  pad: 0,
  guide: 0,
  vocals: 0,
};

export function extractBpmFromFilename(filename) {
  if (!filename) return null;
  const match =
    filename.match(/(?:^|[\s_\-.(])(\d{2,3})\s*bpm(?:$|[\s_\-.)])/i) ||
    filename.match(/bpm[\s_\-]*(\d{2,3})(?:$|[\s_\-.)])/i);
  if (match) {
    const val = Number(match[1]);
    if (val >= 50 && val <= 210) return val;
  }
  return null;
}

export function detectBpmFromAudioBuffer(audioBuffer) {
  if (!audioBuffer || audioBuffer.duration < 2) return null;

  const sampleRate = audioBuffer.sampleRate;
  const ch0 = audioBuffer.getChannelData(0);
  const ch1 = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : null;

  // Analyze up to 32 seconds from the first audible transient
  const maxSamples = Math.min(ch0.length, Math.floor(sampleRate * 32));
  const hopSize = Math.floor(sampleRate * 0.01); // 10ms frames -> 100 Hz envelope
  const envRate = sampleRate / hopSize;
  const frameCount = Math.floor(maxSamples / hopSize);
  if (frameCount < 200) return null;

  // Compute RMS energy envelope balancing full-band transients (snare/hats) and low-end (kick/bass)
  const energy = new Float32Array(frameCount);
  let lp = 0;
  const alpha = 0.22;

  for (let f = 0; f < frameCount; f++) {
    const start = f * hopSize;
    let sumSq = 0;
    for (let i = 0; i < hopSize; i++) {
      const s = ch1 ? 0.5 * (ch0[start + i] + ch1[start + i]) : ch0[start + i];
      lp += alpha * (s - lp);
      const v = s * 0.85 + lp * 0.45;
      sumSq += v * v;
    }
    energy[f] = Math.sqrt(sumSq / hopSize);
  }

  // Onset strength (positive energy flux)
  const onset = new Float32Array(frameCount);
  let meanOnset = 0;
  for (let i = 1; i < frameCount; i++) {
    const diff = energy[i] - energy[i - 1];
    onset[i] = diff > 0 ? diff : 0;
    meanOnset += onset[i];
  }
  meanOnset /= frameCount;
  if (meanOnset < 1e-5) return null;

  // Normalize onset envelope
  for (let i = 0; i < frameCount; i++) {
    onset[i] = Math.max(0, onset[i] - meanOnset * 0.5);
  }

  // Autocorrelation across BPM range [60, 180]
  const minBpm = 60;
  const maxBpm = 180;
  const minLag = Math.floor((envRate * 60) / maxBpm);
  const maxLag = Math.min(Math.floor(frameCount / 2), Math.ceil((envRate * 60) / minBpm));

  let bestLag = -1;
  let bestScore = -1;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    const limit = frameCount - lag;
    for (let i = 0; i < limit; i++) {
      corr += onset[i] * onset[i + lag];
    }
    corr /= limit;

    // Harmonic reinforcement: include 2x lag (half-tempo / bar confirmation)
    if (lag * 2 < frameCount) {
      let corr2 = 0;
      const limit2 = frameCount - lag * 2;
      for (let i = 0; i < limit2; i++) {
        corr2 += onset[i] * onset[i + lag * 2];
      }
      corr += 0.35 * (corr2 / limit2);
    }

    // Perceptual prior centered around 116 BPM to avoid half-time (60) / double-time (240) errors
    const candidateBpm = (envRate * 60) / lag;
    const logDist = Math.log2(candidateBpm / 116);
    const prior = Math.exp(-0.5 * (logDist / 0.45) ** 2);
    const score = corr * (0.45 + 0.55 * prior);

    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }

  if (bestLag <= 0 || bestScore <= 0) return null;

  // Parabolic interpolation around bestLag for sub-frame BPM precision
  let refinedLag = bestLag;
  if (bestLag > minLag && bestLag < maxLag) {
    const scoreAt = (l) => {
      let c = 0;
      const lim = frameCount - l;
      for (let i = 0; i < lim; i++) c += onset[i] * onset[i + l];
      return c / lim;
    };
    const y0 = scoreAt(bestLag - 1);
    const y1 = scoreAt(bestLag);
    const y2 = scoreAt(bestLag + 1);
    const denom = 2 * (y0 - 2 * y1 + y2);
    if (Math.abs(denom) > 1e-9) {
      refinedLag = bestLag + Math.max(-0.5, Math.min(0.5, (y0 - y2) / denom));
    }
  }

  const bpm = Math.round((envRate * 60) / refinedLag);
  return Math.max(50, Math.min(200, bpm));
}

export function detectBpmForTracks(tracks, filenames = []) {
  // 1. Check filenames first for explicit BPM tags
  for (const name of filenames) {
    const fromName = extractBpmFromFilename(name);
    if (fromName) return { bpm: fromName, source: "filename" };
  }

  if (!tracks || tracks.length === 0) return null;

  // 2. Sort tracks by rhythmic priority (drums > click > bass > guitar/other > keys)
  const sorted = [...tracks].sort(
    (a, b) => (CATEGORY_PRIORITY[b.category] ?? 1) - (CATEGORY_PRIORITY[a.category] ?? 1)
  );

  for (const track of sorted) {
    const detected = detectBpmFromAudioBuffer(track.buffer);
    if (detected) {
      return { bpm: detected, source: "audio", trackName: track.name };
    }
  }

  return null;
}
