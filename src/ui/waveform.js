// High-DPI Canvas Waveform Renderer for Multitrack Lanes

export function drawWaveform(canvas, audioBuffer, color, totalDuration) {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(100, Math.floor(rect.width));
  const height = Math.max(60, Math.floor(rect.height));

  canvas.width = width * dpr;
  canvas.height = height * dpr;

  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);

  ctx.clearRect(0, 0, width, height);

  // Subtle center line
  const midY = height / 2;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.06)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, midY);
  ctx.lineTo(width, midY);
  ctx.stroke();

  if (!audioBuffer) return;

  const channelData = audioBuffer.getChannelData(0);
  const effectiveDur = Math.max(totalDuration || audioBuffer.duration, audioBuffer.duration, 0.001);
  const trackRatio = Math.min(1, audioBuffer.duration / effectiveDur);
  const drawWidth = Math.max(1, Math.floor(width * trackRatio));

  const samplesPerPixel = Math.max(1, Math.floor(channelData.length / drawWidth));
  const maxBarHalfHeight = (height * 0.44);

  ctx.fillStyle = color;
  ctx.globalAlpha = 0.85;

  for (let x = 0; x < drawWidth; x += 2) {
    const start = x * samplesPerPixel;
    const end = Math.min(channelData.length, start + samplesPerPixel * 2);
    let min = 1.0;
    let max = -1.0;

    for (let i = start; i < end; i++) {
      const v = channelData[i];
      if (v < min) min = v;
      if (v > max) max = v;
    }

    const peak = Math.max(Math.abs(min), Math.abs(max));
    const barH = Math.max(2, peak * maxBarHalfHeight * 2);
    ctx.fillRect(x, midY - barH / 2, 1.5, barH);
  }

  ctx.globalAlpha = 1;
}
