import { MultitrackEngine } from "./audio/audioEngine.js";
import { PrecisionMetronome } from "./audio/metronome.js";
import { VoiceCountIn } from "./audio/voiceCountIn.js";
import { detectBpmForTracks } from "./audio/bpmDetector.js";
import { drawWaveform } from "./ui/waveform.js";

const engine = new MultitrackEngine();
const metronome = new PrecisionMetronome(engine);
const voiceCountIn = new VoiceCountIn(engine, metronome);
voiceCountIn.setBars(1); // Default: 1 bar human voice count-in

// Application State
const state = {
  songs: [
    {
      id: "song_default",
      name: "Música 01",
      bpm: 120,
      key: "C",
      timeSignature: "4/4",
      markers: [],
      tracks: [],
    },
  ],
  currentSongId: "song_default",
  clickSoloRunning: false,
};

// DOM References
const els = {
  songTabsList: document.getElementById("song-tabs-list"),
  btnNewSong: document.getElementById("btn-new-song"),
  outputButtons: document.querySelectorAll("[data-output-mode]"),
  deviceWrap: document.getElementById("device-wrap"),
  outputDevice: document.getElementById("output-device"),

  songKeyBadge: document.getElementById("song-key-badge"),
  trackCountBadge: document.getElementById("track-count-badge"),
  routingStatusPill: document.getElementById("routing-status-pill"),

  btnLoop: document.getElementById("btn-loop"),

  timeDisplay: document.getElementById("time-display"),
  durationDisplay: document.getElementById("duration-display"),
  barBeatDisplay: document.getElementById("bar-beat-display"),
  masterVolume: document.getElementById("master-volume"),
  masterVolLabel: document.getElementById("master-vol-label"),
  masterVuL: document.getElementById("master-vu-l"),
  masterVuR: document.getElementById("master-vu-r"),
  markersRow: document.getElementById("markers-row"),

  btnClickToggle: document.getElementById("btn-click-toggle"),
  btnClickSoloRun: document.getElementById("btn-click-solo-run"),
  btnBpmDec: document.getElementById("btn-bpm-dec"),
  btnBpmInc: document.getElementById("btn-bpm-inc"),
  bpmInput: document.getElementById("bpm-input"),
  btnTapTempo: document.getElementById("btn-tap-tempo"),
  tapHint: document.getElementById("tap-hint"),
  beatLeds: document.getElementById("beat-leds"),
  timeSignature: document.getElementById("time-signature"),
  clickSubdivision: document.getElementById("click-subdivision"),
  clickSound: document.getElementById("click-sound"),
  clickPanButtons: document.querySelectorAll("[data-click-pan]"),
  clickVolume: document.getElementById("click-volume"),
  clickVolLabel: document.getElementById("click-vol-label"),
  countInBars: document.getElementById("countin-bars"),
  countInPhrase: document.getElementById("countin-phrase"),
  countInLang: document.getElementById("countin-lang"),
  countInBadge: document.getElementById("countin-badge"),

  btnTogglePads: document.getElementById("btn-toggle-pads"),
  livePadsGrid: document.getElementById("live-pads-grid"),
  padPlay: document.getElementById("pad-play"),
  padPlaySub: document.getElementById("pad-play-sub"),
  padStop: document.getElementById("pad-stop"),
  padTap: document.getElementById("pad-tap"),
  padTapSub: document.getElementById("pad-tap-sub"),
  padClickRun: document.getElementById("pad-click-run"),
  padClickRunSub: document.getElementById("pad-click-run-sub"),
  padClickMute: document.getElementById("pad-click-mute"),
  padClickMuteSub: document.getElementById("pad-click-mute-sub"),
  cuePhrasePads: document.querySelectorAll("[data-cue-phrase]"),

  fileInput: document.getElementById("file-input"),
  fileInputEmpty: document.getElementById("file-input-empty"),
  btnUnmuteAll: document.getElementById("btn-unmute-all"),
  btnClearTracks: document.getElementById("btn-clear-tracks"),
  tracksContainer: document.getElementById("tracks-container"),
  emptyState: document.getElementById("empty-state"),
  trackList: document.getElementById("track-list"),
  statusMessage: document.getElementById("status-message"),

  newSongDialog: document.getElementById("new-song-dialog"),
  newSongForm: document.getElementById("new-song-form"),
  newSongName: document.getElementById("new-song-name"),
  newSongBpm: document.getElementById("new-song-bpm"),
  newSongKey: document.getElementById("new-song-key"),
  newSongTs: document.getElementById("new-song-ts"),
  btnCancelSong: document.getElementById("btn-cancel-song"),
};

function setStatus(msg) {
  els.statusMessage.textContent = msg;
}

function getCurrentSong() {
  return state.songs.find((s) => s.id === state.currentSongId) || state.songs[0];
}

function formatTime(sec) {
  const safe = Math.max(0, sec || 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
}

function formatBarBeat(sec) {
  const beatSec = (60 / metronome.bpm) * (4 / metronome.beatUnit);
  const totalBeats = Math.max(0, sec / beatSec);
  const bar = Math.floor(totalBeats / metronome.beatsPerBar) + 1;
  const beat = Math.floor(totalBeats % metronome.beatsPerBar) + 1;
  return `Compasso ${bar}.${beat}`;
}

// --- Beat LEDs ---
function renderBeatLeds() {
  els.beatLeds.innerHTML = "";
  for (let i = 0; i < metronome.beatsPerBar; i++) {
    const led = document.createElement("div");
    led.className = "beat-led" + (i === 0 ? " accent" : "");
    led.dataset.beat = String(i);
    els.beatLeds.appendChild(led);
  }
}

let ledResetTimeout = null;
metronome.onBeatCallback = (beatIndex) => {
  const leds = els.beatLeds.querySelectorAll(".beat-led");
  leds.forEach((led, idx) => {
    led.classList.toggle("active", idx === beatIndex);
  });
  clearTimeout(ledResetTimeout);
  ledResetTimeout = setTimeout(() => {
    leds.forEach((led) => led.classList.remove("active"));
  }, 140);
};

// --- Song & Setlist Tabs UI ---
function renderSongTabs() {
  els.songTabsList.innerHTML = "";

  state.songs.forEach((song, idx) => {
    const isActive = song.id === state.currentSongId;
    const tab = document.createElement("div");
    tab.className = "song-tab" + (isActive ? " active" : "");
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-selected", String(isActive));
    tab.title = `${song.name} — ${song.bpm} BPM • Tom ${song.key} • ${song.tracks.length} faixa(s)`;

    const num = document.createElement("span");
    num.className = "song-tab-index";
    num.textContent = String(idx + 1).padStart(2, "0");

    const title = document.createElement("span");
    title.className = "song-tab-title";
    title.textContent = song.name;

    const meta = document.createElement("span");
    meta.className = "song-tab-meta";
    meta.textContent = `${song.bpm} BPM • ${song.key} • ${song.tracks.length}f`;

    tab.append(num, title, meta);

    if (state.songs.length > 1) {
      const closeBtn = document.createElement("button");
      closeBtn.className = "song-tab-close";
      closeBtn.title = "Fechar aba da música";
      closeBtn.textContent = "×";
      closeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        closeSongTab(song.id);
      });
      tab.appendChild(closeBtn);
    }

    tab.addEventListener("click", () => {
      if (song.id !== state.currentSongId) {
        switchToSong(song.id);
      }
    });

    els.songTabsList.appendChild(tab);
  });

  const current = getCurrentSong();
  els.songKeyBadge.textContent = `Tom: ${current.key}`;
  renderMarkers(current.markers || []);
}

function switchToSong(songId) {
  const target = state.songs.find((s) => s.id === songId);
  if (!target) return;

  // Save current song's tracks reference before switching
  const prev = getCurrentSong();
  if (prev) {
    prev.tracks = engine.tracks;
  }

  stopPlayback();
  state.currentSongId = target.id;
  engine.setActiveTracks(target.tracks);
  applySongParams(target);
  renderTrackList();
  renderSongTabs();
  setStatus(`Aba ativa: "${target.name}" (${target.tracks.length} faixas)`);
}

function closeSongTab(songId) {
  if (state.songs.length <= 1) return;
  const idx = state.songs.findIndex((s) => s.id === songId);
  if (idx === -1) return;

  const song = state.songs[idx];
  const wasActive = song.id === state.currentSongId;
  if (wasActive) {
    stopPlayback();
  }
  engine.disposeTracks(song.tracks);
  state.songs.splice(idx, 1);

  if (wasActive) {
    const nextSong = state.songs[Math.max(0, idx - 1)];
    state.currentSongId = nextSong.id;
    engine.setActiveTracks(nextSong.tracks);
    applySongParams(nextSong);
    renderTrackList();
  }
  renderSongTabs();
  setStatus(`Aba "${song.name}" removida.`);
}

function renderMarkers(markers) {
  els.markersRow.innerHTML = "";
  for (const m of markers) {
    const chip = document.createElement("button");
    chip.className = "marker-chip";
    chip.textContent = m.label;
    chip.addEventListener("click", () => seekTo(m.time));
    els.markersRow.appendChild(chip);
  }
}

function applySongParams(song) {
  setBpm(song.bpm);
  metronome.setTimeSignature(song.timeSignature || "4/4");
  els.timeSignature.value = song.timeSignature || "4/4";
  renderBeatLeds();
  renderSongTabs();
}

function flashPad(el) {
  if (!el) return;
  el.classList.add("firing");
  setTimeout(() => el.classList.remove("firing"), 180);
}

// --- BPM & Tap Tempo ---
function setBpm(bpm) {
  metronome.setBpm(bpm);
  els.bpmInput.value = String(metronome.bpm);
  if (els.padTapSub) {
    els.padTapSub.textContent = `${metronome.bpm} BPM`;
  }
  const song = getCurrentSong();
  if (song) {
    song.bpm = metronome.bpm;
    renderSongTabs();
  }
}

function handleTapTempo() {
  els.btnTapTempo.classList.add("tapped");
  setTimeout(() => els.btnTapTempo.classList.remove("tapped"), 110);
  flashPad(els.padTap);

  const detected = metronome.registerTap();
  if (detected !== null) {
    setBpm(detected);
    els.tapHint.textContent = `${detected} BPM`;
    setStatus(`Tap Tempo detectado: ${detected} BPM`);
  } else {
    els.tapHint.textContent = "Continue...";
  }
}

// --- Output Mode (Stereo / Mono / Split L-R) ---
function updateClickPanUI(panVal) {
  els.clickPanButtons.forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.clickPan) === panVal);
  });
}

function setOutputMode(mode) {
  engine.setOutputMode(mode);
  els.outputButtons.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.outputMode === mode);
  });

  if (mode === "split") {
    metronome.setPan(-1);
    updateClickPanUI(-1);
    els.routingStatusPill.textContent = "Saída: Split L/R (Click/Guia → L | VS → R)";
    setStatus("Modo Split L/R ativo: Click e Guia no canal Esquerdo (L), Instrumentos no Direito (R).");
  } else if (mode === "mono") {
    els.routingStatusPill.textContent = "Saída: Mono (L + R somados)";
    setStatus("Modo Mono ativo: todos os canais somados igualmente em L e R.");
  } else {
    metronome.setPan(0);
    updateClickPanUI(0);
    els.routingStatusPill.textContent = "Saída: Estéreo";
    setStatus("Modo Estéreo ativo: respeitando o panorama individual de cada faixa.");
  }

  renderTrackList();
}

// --- Transport Controls ---
function updateTransportUI() {
  const playing = engine.isPlaying || voiceCountIn.isCountingIn;
  els.countInBadge.hidden = !voiceCountIn.isCountingIn;

  const clickRunning = state.clickSoloRunning || metronome.isRunning;
  els.btnClickSoloRun.textContent = clickRunning ? "Parar Click" : "Tocar só Click";
  els.btnClickSoloRun.classList.toggle("btn-accent-subtle", clickRunning);

  // Sync Live Stage Pads state
  if (els.padPlay) {
    els.padPlay.classList.toggle("active", playing);
    els.padPlaySub.textContent = voiceCountIn.isCountingIn
      ? "Contagem..."
      : engine.isPlaying
      ? "Tocando VS"
      : engine.pauseOffset > 0
      ? "Pausado"
      : "Parado";
  }

  if (els.padClickRun) {
    els.padClickRun.classList.toggle("active", clickRunning);
    els.padClickRun.querySelector(".pad-title").textContent = clickRunning ? "PARAR CLICK" : "INICIAR CLICK";
    els.padClickRunSub.textContent = clickRunning ? `${metronome.bpm} BPM ativo` : "Parado";
  }

  if (els.padClickMute) {
    els.padClickMute.classList.toggle("active", metronome.enabled);
    els.padClickMute.querySelector(".pad-title").textContent = metronome.enabled ? "CLICK ATIVO" : "CLICK MUDO";
    els.padClickMuteSub.textContent = metronome.enabled ? "Som ligado" : "Silenciado";
  }
}

function flashCountInBeat({ beatInBar, spokenNumber }) {
  const leds = els.beatLeds.querySelectorAll(".beat-led");
  leds.forEach((led, idx) => {
    led.classList.add("countin");
    led.classList.toggle("active", idx === beatInBar);
  });
  if (spokenNumber !== null) {
    els.barBeatDisplay.textContent = `Contagem: ${spokenNumber}`;
    els.countInBadge.textContent = `CONTAGEM ${spokenNumber}`;
  }
  clearTimeout(ledResetTimeout);
  ledResetTimeout = setTimeout(() => {
    leds.forEach((led) => led.classList.remove("active"));
  }, 160);
}

function clearCountInVisuals() {
  els.beatLeds.querySelectorAll(".beat-led").forEach((led) => {
    led.classList.remove("countin", "active");
  });
  els.countInBadge.hidden = true;
  els.countInBadge.textContent = "CONTAGEM";
  els.barBeatDisplay.textContent = formatBarBeat(engine.getCurrentTime());
}

let isStartingPlayback = false;

async function startPlayback() {
  if (isStartingPlayback) return;
  if (engine.tracks.length === 0) {
    // If no VS tracks loaded, toggle standalone metronome
    toggleClickSolo();
    return;
  }

  isStartingPlayback = true;
  try {
    const clickWasAlreadyRunning = state.clickSoloRunning && metronome.isRunning;
    state.clickSoloRunning = false;
    voiceCountIn.cancel();

    // Count-in ONLY when starting from the very beginning of the song (00:00.0) and click wasn't already running
    const startingFromBeginning = engine.pauseOffset === 0;
    if (voiceCountIn.bars > 0 && startingFromBeginning && !clickWasAlreadyRunning) {
      setStatus(`Contagem de voz (${voiceCountIn.bars} compasso${voiceCountIn.bars > 1 ? "s" : ""})...`);
      const timing = await voiceCountIn.scheduleCountIn({
        onBeat: flashCountInBeat,
        onComplete: () => {
          clearCountInVisuals();
          setStatus(`Reproduzindo VS (${engine.tracks.length} faixas)`);
          updateTransportUI();
        },
      });
      // Guard in case user clicked Stop/Pause while voice WAVs were loading
      if (!voiceCountIn.isCountingIn) return;
      // Schedule VS and Metronome to kick in seamlessly right on beat 1 after count-in
      const info = engine.play(0, timing.targetStartAt);
      if (info) {
        metronome.start(info.startAt, info.offset);
      }
      updateTransportUI();
      return;
    }

    const info = engine.play();
    if (info) {
      metronome.start(info.startAt, info.offset);
      setStatus(`Reproduzindo VS (${engine.tracks.length} faixas)`);
    }
    updateTransportUI();
  } finally {
    isStartingPlayback = false;
  }
}

function pausePlayback() {
  voiceCountIn.cancel();
  clearCountInVisuals();
  engine.pause();
  metronome.stop();
  state.clickSoloRunning = false;
  setStatus("Pausado");
  updateTransportUI();
}

function stopPlayback() {
  voiceCountIn.cancel();
  clearCountInVisuals();
  engine.stop();
  metronome.stop();
  state.clickSoloRunning = false;
  updatePlayheadPositions(0);
  setStatus("Parado");
  updateTransportUI();
}

function togglePlayPause() {
  if (engine.isPlaying || voiceCountIn.isCountingIn) {
    pausePlayback();
  } else if (engine.tracks.length > 0) {
    // Always allow starting VS even if standalone click was running
    startPlayback();
  } else if (state.clickSoloRunning) {
    stopPlayback();
  } else {
    toggleClickSolo();
  }
}

async function toggleClickSolo() {
  if (engine.isPlaying) {
    // Allow stopping/starting click independently without stopping VS, or if user wants click-only:
    if (metronome.isRunning) {
      metronome.stop();
      state.clickSoloRunning = false;
      setStatus("Click parado (VS continua tocando)");
    } else {
      if (!metronome.enabled) {
        metronome.setEnabled(true);
        els.btnClickToggle.classList.add("active");
        els.btnClickToggle.textContent = "ATIVO";
      }
      metronome.start(null, engine.getCurrentTime());
      setStatus(`Click iniciado em ${metronome.bpm} BPM`);
    }
    updateTransportUI();
    return;
  }

  if (state.clickSoloRunning || voiceCountIn.isCountingIn) {
    voiceCountIn.cancel();
    clearCountInVisuals();
    metronome.stop();
    state.clickSoloRunning = false;
    setStatus("Metrônomo parado");
    updateTransportUI();
    return;
  }

  if (!metronome.enabled) {
    metronome.setEnabled(true);
    els.btnClickToggle.classList.add("active");
    els.btnClickToggle.textContent = "ATIVO";
  }

  state.clickSoloRunning = true;

  if (voiceCountIn.bars > 0) {
    setStatus(`Contagem de voz (${voiceCountIn.bars} compasso${voiceCountIn.bars > 1 ? "s" : ""})...`);
    const timing = await voiceCountIn.scheduleCountIn({
      onBeat: flashCountInBeat,
      onComplete: () => {
        clearCountInVisuals();
        if (state.clickSoloRunning) {
          setStatus(`Tocando só Click em ${metronome.bpm} BPM (${els.timeSignature.value})`);
        }
        updateTransportUI();
      },
    });
    metronome.start(timing.targetStartAt, 0);
  } else {
    metronome.start(null, 0);
    setStatus(`Tocando só Click em ${metronome.bpm} BPM (${els.timeSignature.value})`);
  }
  updateTransportUI();
}

function seekTo(seconds) {
  if (voiceCountIn.isCountingIn) {
    voiceCountIn.cancel();
    clearCountInVisuals();
  }
  const info = engine.seek(seconds);
  if (engine.isPlaying && info) {
    metronome.start(info.startAt, info.offset);
  }
  updatePlayheadPositions(info ? info.offset : seconds);
}

engine.onEnded(({ looped, startAt, offset }) => {
  if (looped) {
    metronome.start(startAt, offset);
  } else {
    // Keep the click running seamlessly after the VS ends until stopped manually!
    updatePlayheadPositions(0);
    if (metronome.isRunning) {
      state.clickSoloRunning = true;
      setStatus(`Fim do VS — Click continua em ${metronome.bpm} BPM (pressione K ou Stop para parar)`);
    } else {
      setStatus("Fim da música");
    }
    updateTransportUI();
  }
});

// --- Track List Rendering ---
const trackDomMap = new Map();

function renderTrackList() {
  const tracks = engine.tracks;
  els.trackCountBadge.textContent = `${tracks.length} ${tracks.length === 1 ? "faixa" : "faixas"}`;
  els.durationDisplay.textContent = `/ ${formatTime(engine.duration)}`;

  const hasTracks = tracks.length > 0;
  els.emptyState.hidden = hasTracks;
  els.trackList.hidden = !hasTracks;

  els.trackList.innerHTML = "";
  trackDomMap.clear();

  for (const track of tracks) {
    const row = document.createElement("div");
    row.className = "track-row" + (!engine.isTrackAudible(track) ? " muted" : "");

    const controls = document.createElement("div");
    controls.className = "track-controls";

    // Header: color dot + name + remove
    const header = document.createElement("div");
    header.className = "track-header";

    const dot = document.createElement("span");
    dot.className = "track-color-dot";
    dot.style.background = track.color;

    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.className = "track-name-input";
    nameInput.value = track.name;
    nameInput.addEventListener("change", () => {
      track.name = nameInput.value.trim() || "Faixa";
    });

    const removeBtn = document.createElement("button");
    removeBtn.className = "track-remove-btn";
    removeBtn.title = "Remover faixa";
    removeBtn.textContent = "×";
    removeBtn.addEventListener("click", () => {
      engine.removeTrack(track.id);
      getCurrentSong().tracks = engine.tracks;
      renderTrackList();
      renderSongTabs();
      setStatus(`Faixa "${track.name}" removida`);
    });

    header.append(dot, nameInput, removeBtn);

    // M / S + Pan L/C/R
    const msPan = document.createElement("div");
    msPan.className = "track-ms-pan";

    const msGroup = document.createElement("div");
    msGroup.className = "ms-group";

    const muteBtn = document.createElement("button");
    muteBtn.className = "ms-btn" + (track.muted ? " mute-active" : "");
    muteBtn.textContent = "M";
    muteBtn.title = "Mute (Silenciar faixa)";
    muteBtn.addEventListener("click", () => {
      engine.toggleMute(track.id);
      refreshTrackStates();
    });

    const soloBtn = document.createElement("button");
    soloBtn.className = "ms-btn" + (track.solo ? " solo-active" : "");
    soloBtn.textContent = "S";
    soloBtn.title = "Solo (Ouvir apenas esta faixa)";
    soloBtn.addEventListener("click", () => {
      engine.toggleSolo(track.id);
      refreshTrackStates();
    });

    msGroup.append(muteBtn, soloBtn);

    const panWrap = document.createElement("div");
    panWrap.className = "track-pan-quick";
    [
      { label: "L", val: -1 },
      { label: "C", val: 0 },
      { label: "R", val: 1 },
    ].forEach(({ label, val }) => {
      const pBtn = document.createElement("button");
      pBtn.className = "pan-mini-btn" + (Math.round(track.pan) === val ? " active" : "");
      pBtn.textContent = label;
      pBtn.title = `Enviar faixa para ${label}`;
      pBtn.addEventListener("click", () => {
        engine.setTrackPan(track.id, val);
        panWrap.querySelectorAll(".pan-mini-btn").forEach((b) => b.classList.remove("active"));
        pBtn.classList.add("active");
      });
      panWrap.appendChild(pBtn);
    });

    msPan.append(msGroup, panWrap);

    // Volume slider + readout
    const volRow = document.createElement("div");
    volRow.className = "track-vol-row";

    const volSlider = document.createElement("input");
    volSlider.type = "range";
    volSlider.min = "0";
    volSlider.max = "1.25";
    volSlider.step = "0.01";
    volSlider.value = String(track.volume);
    volSlider.className = "slider";

    const volLabel = document.createElement("span");
    volLabel.className = "mono-xs";
    volLabel.textContent = `${Math.round(track.volume * 100)}%`;

    volSlider.addEventListener("input", () => {
      const v = Number(volSlider.value);
      engine.setTrackVolume(track.id, v);
      volLabel.textContent = `${Math.round(v * 100)}%`;
    });

    volRow.append(volSlider, volLabel);

    // VU meter
    const vu = document.createElement("div");
    vu.className = "track-vu";
    const vuFill = document.createElement("div");
    vuFill.className = "track-vu-fill";
    vuFill.style.background = track.color;
    vu.appendChild(vuFill);

    controls.append(header, msPan, volRow, vu);

    // Waveform area
    const waveWrap = document.createElement("div");
    waveWrap.className = "track-waveform-wrap";
    waveWrap.title = "Clique para saltar para este ponto da música";

    const canvas = document.createElement("canvas");
    canvas.className = "track-waveform-canvas";

    const playhead = document.createElement("div");
    playhead.className = "track-playhead";

    waveWrap.append(canvas, playhead);
    waveWrap.addEventListener("click", (e) => {
      if (engine.duration <= 0) return;
      const rect = waveWrap.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      seekTo(ratio * engine.duration);
    });

    row.append(controls, waveWrap);
    els.trackList.appendChild(row);

    trackDomMap.set(track.id, { row, muteBtn, soloBtn, vuFill, playhead, canvas });

    // Render waveform after layout
    requestAnimationFrame(() => {
      drawWaveform(canvas, track.buffer, track.color, engine.duration);
    });
  }

  updatePlayheadPositions(engine.getCurrentTime());
}

function refreshTrackStates() {
  for (const track of engine.tracks) {
    const dom = trackDomMap.get(track.id);
    if (!dom) continue;
    dom.muteBtn.classList.toggle("mute-active", track.muted);
    dom.soloBtn.classList.toggle("solo-active", track.solo);
    dom.row.classList.toggle("muted", !engine.isTrackAudible(track));
  }
}

// --- File Importing ---
async function handleFiles(fileList) {
  const files = Array.from(fileList).filter((f) => f.type.startsWith("audio/") || /\.(wav|mp3|ogg|flac|m4a|aac)$/i.test(f.name));
  if (files.length === 0) {
    setStatus("Nenhum arquivo de áudio válido selecionado.");
    return;
  }

  setStatus(`Decodificando ${files.length} faixa(s) e analisando BPM...`);
  let loaded = 0;
  const importedTracks = [];
  const filenames = [];
  for (const file of files) {
    try {
      const trk = await engine.addTrackFromFile(file);
      importedTracks.push(trk);
      filenames.push(file.name);
      loaded++;
    } catch (err) {
      console.error("Erro ao decodificar", file.name, err);
    }
  }
  getCurrentSong().tracks = engine.tracks;

  // Automatically detect BPM from the newly added audio files
  let bpmNote = "";
  const detection = detectBpmForTracks(importedTracks, filenames);
  if (detection && detection.bpm) {
    setBpm(detection.bpm);
    bpmNote = ` • BPM detectado automaticamente: ${detection.bpm} BPM`;
  }

  renderTrackList();
  renderSongTabs();
  setStatus(`${loaded} faixa(s) importada(s) em "${getCurrentSong().name}"${bpmNote}.`);
}

async function loadDemoVS() {
  setStatus("Gerando Demo VS com 5 faixas sincronizadas (120 BPM)...");
  stopPlayback();

  const ctx = engine.ensureContext();
  const demo = await generateDemoMultitrack(ctx.sampleRate);

  let song = getCurrentSong();
  // If current tab already has tracks, open Demo VS in a new tab so we don't overwrite the band's song!
  if (song.tracks.length > 0) {
    song = {
      id: `song_${Date.now()}`,
      name: demo.name,
      bpm: demo.bpm,
      key: demo.key,
      timeSignature: demo.timeSignature,
      markers: demo.markers,
      tracks: [],
    };
    state.songs.push(song);
    state.currentSongId = song.id;
    engine.setActiveTracks(song.tracks);
  } else {
    song.name = demo.name;
    song.bpm = demo.bpm;
    song.key = demo.key;
    song.timeSignature = demo.timeSignature;
    song.markers = demo.markers;
  }

  for (const item of demo.tracks) {
    engine.addTrackFromBuffer(item.buffer, item.meta);
  }
  song.tracks = engine.tracks;

  applySongParams(song);
  renderTrackList();
  renderSongTabs();
  setStatus("Demo VS carregado! Pressione Espaço ou clique em Play para ouvir.");
}

// --- Animation Loop (Playhead, Time, VU Meters) ---
function updatePlayheadPositions(currentTime) {
  const pct = engine.duration > 0 ? Math.min(100, (currentTime / engine.duration) * 100) : 0;
  els.timeDisplay.textContent = formatTime(currentTime);
  els.barBeatDisplay.textContent = formatBarBeat(currentTime);

  for (const dom of trackDomMap.values()) {
    dom.playhead.style.left = `${pct}%`;
  }
}

function animationLoop() {
  if (engine.isPlaying && !voiceCountIn.isCountingIn) {
    updatePlayheadPositions(engine.getCurrentTime());
  }

  // Master VU meters
  const masterLvl = engine.getMasterLevels();
  els.masterVuL.style.width = `${Math.round(masterLvl.left * 100)}%`;
  els.masterVuR.style.width = `${Math.round(masterLvl.right * 100)}%`;

  // Per-track VU meters
  for (const track of engine.tracks) {
    const dom = trackDomMap.get(track.id);
    if (!dom) continue;
    const lvl = engine.isTrackAudible(track) ? engine.getTrackLevel(track) : 0;
    dom.vuFill.style.width = `${Math.round(lvl * 100)}%`;
  }

  requestAnimationFrame(animationLoop);
}

// --- Audio Output Device Selection (if supported by browser) ---
async function initOutputDevices() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
  if (typeof AudioContext.prototype.setSinkId !== "function") return;

  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const outputs = devices.filter((d) => d.kind === "audiooutput");
    if (outputs.length > 0) {
      els.deviceWrap.hidden = false;
      els.outputDevice.innerHTML = "";
      outputs.forEach((dev, i) => {
        const opt = document.createElement("option");
        opt.value = dev.deviceId;
        opt.textContent = dev.label || `Saída de Áudio ${i + 1}`;
        els.outputDevice.appendChild(opt);
      });
    }
  } catch {
    // Ignore permission errors
  }
}

// --- Event Listeners ---
els.btnLoop.addEventListener("click", () => {
  engine.loop = !engine.loop;
  els.btnLoop.classList.toggle("active", engine.loop);
  setStatus(engine.loop ? "Loop ativado" : "Loop desativado");
});

els.masterVolume.addEventListener("input", () => {
  const v = Number(els.masterVolume.value);
  engine.setMasterVolume(v);
  els.masterVolLabel.textContent = `${Math.round(v * 100)}%`;
});

els.outputButtons.forEach((btn) => {
  btn.addEventListener("click", () => setOutputMode(btn.dataset.outputMode));
});

els.outputDevice.addEventListener("change", async () => {
  try {
    await engine.setSinkId(els.outputDevice.value);
    setStatus("Dispositivo de saída alterado.");
  } catch {
    setStatus("Não foi possível alterar o dispositivo de saída.");
  }
});

// Metronome events
els.btnClickToggle.addEventListener("click", () => {
  const next = !metronome.enabled;
  metronome.setEnabled(next);
  els.btnClickToggle.classList.toggle("active", next);
  els.btnClickToggle.textContent = next ? "ATIVO" : "MUDO";
  updateTransportUI();
});

els.btnClickSoloRun.addEventListener("click", toggleClickSolo);
els.btnBpmDec.addEventListener("click", () => setBpm(metronome.bpm - 1));
els.btnBpmInc.addEventListener("click", () => setBpm(metronome.bpm + 1));
els.bpmInput.addEventListener("change", () => setBpm(Number(els.bpmInput.value) || 120));
els.btnTapTempo.addEventListener("click", handleTapTempo);

els.timeSignature.addEventListener("change", () => {
  metronome.setTimeSignature(els.timeSignature.value);
  getCurrentSong().timeSignature = els.timeSignature.value;
  renderBeatLeds();
});

els.clickSubdivision.addEventListener("change", () => {
  metronome.setSubdivision(els.clickSubdivision.value);
});

els.clickSound.addEventListener("change", () => {
  metronome.setSoundType(els.clickSound.value);
});

els.clickPanButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    const val = Number(btn.dataset.clickPan);
    metronome.setPan(val);
    updateClickPanUI(val);
  });
});

els.clickVolume.addEventListener("input", () => {
  const v = Number(els.clickVolume.value);
  metronome.setVolume(v);
  els.clickVolLabel.textContent = `${Math.round(v * 100)}%`;
});

els.countInBars.addEventListener("change", () => {
  voiceCountIn.setBars(els.countInBars.value);
  const b = voiceCountIn.bars;
  setStatus(b === 0 ? "Contagem inicial desativada" : `Contagem inicial definida para ${b} compasso${b > 1 ? "s" : ""}`);
});

els.countInPhrase.addEventListener("change", () => {
  voiceCountIn.setStartPhrase(els.countInPhrase.value);
  const p = els.countInPhrase.value;
  setStatus(p === "none" ? "Frase inicial desativada" : `Frase inicial antes da contagem: ${p.toUpperCase()}`);
});

els.countInLang.addEventListener("change", () => {
  voiceCountIn.setLanguage(els.countInLang.value);
  setStatus(`Idioma da voz guia: ${els.countInLang.value === "pt" ? "Português (BR)" : "English (US)"}`);
});

els.cuePhrasePads.forEach((pad) => {
  pad.addEventListener("click", async () => {
    const phrase = pad.dataset.cuePhrase;
    pad.classList.add("firing");
    setTimeout(() => pad.classList.remove("firing"), 220);
    const ok = await voiceCountIn.playPhraseNow(phrase);
    if (ok) {
      setStatus(`Voz Guia disparada: ${pad.textContent}`);
    }
  });
});

// File upload & drag/drop
els.fileInput.addEventListener("change", (e) => {
  handleFiles(e.target.files);
  e.target.value = "";
});
els.fileInputEmpty.addEventListener("change", (e) => {
  handleFiles(e.target.files);
  e.target.value = "";
});

["dragenter", "dragover"].forEach((ev) => {
  els.tracksContainer.addEventListener(ev, (e) => {
    e.preventDefault();
    els.tracksContainer.classList.add("drag-over");
  });
});
["dragleave", "drop"].forEach((ev) => {
  els.tracksContainer.addEventListener(ev, (e) => {
    e.preventDefault();
    els.tracksContainer.classList.remove("drag-over");
  });
});
els.tracksContainer.addEventListener("drop", (e) => {
  handleFiles(e.dataTransfer.files);
});

els.btnUnmuteAll.addEventListener("click", () => {
  engine.resetMuteSolo();
  refreshTrackStates();
  setStatus("Mutes e Solos resetados.");
});

els.btnClearTracks.addEventListener("click", () => {
  stopPlayback();
  engine.clearTracks();
  getCurrentSong().tracks = engine.tracks;
  renderTrackList();
  renderSongTabs();
  setStatus("Todas as faixas desta aba foram removidas.");
});

// Setlist Tabs & Modal
els.btnNewSong.addEventListener("click", () => {
  els.newSongName.value = "";
  els.newSongBpm.value = String(metronome.bpm);
  els.newSongKey.value = "C";
  els.newSongDialog.showModal();
});

els.btnCancelSong.addEventListener("click", () => els.newSongDialog.close());

els.newSongForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const prev = getCurrentSong();
  if (prev) prev.tracks = engine.tracks;

  const song = {
    id: `song_${Date.now()}`,
    name: els.newSongName.value.trim() || `Música ${String(state.songs.length + 1).padStart(2, "0")}`,
    bpm: Math.max(40, Math.min(240, Number(els.newSongBpm.value) || 120)),
    key: els.newSongKey.value.trim() || "C",
    timeSignature: els.newSongTs.value || "4/4",
    markers: [],
    tracks: [],
  };
  state.songs.push(song);
  state.currentSongId = song.id;
  stopPlayback();
  engine.setActiveTracks(song.tracks);
  applySongParams(song);
  renderTrackList();
  renderSongTabs();
  els.newSongDialog.close();
  setStatus(`Nova aba criada: "${song.name}".`);
});

// Live Stage Pads events
els.btnTogglePads.addEventListener("click", () => {
  const collapsed = !els.livePadsGrid.hidden;
  els.livePadsGrid.hidden = collapsed;
  els.btnTogglePads.textContent = collapsed ? "Mostrar Pads" : "Recolher";
});

els.padPlay.addEventListener("click", () => {
  flashPad(els.padPlay);
  togglePlayPause();
});

els.padStop.addEventListener("click", () => {
  flashPad(els.padStop);
  stopPlayback();
});

els.padTap.addEventListener("click", handleTapTempo);

els.padClickRun.addEventListener("click", () => {
  flashPad(els.padClickRun);
  toggleClickSolo();
});

els.padClickMute.addEventListener("click", () => {
  flashPad(els.padClickMute);
  els.btnClickToggle.click();
});

const VOICE_KEY_MAP = {
  "1": "intro",
  "2": "verso",
  "3": "ponte",
  "4": "solo",
  "5": "final",
};

async function triggerVoiceCueByKey(phraseKey) {
  const pad = document.querySelector(`[data-cue-phrase="${phraseKey}"]`);
  flashPad(pad);
  const ok = await voiceCountIn.playPhraseNow(phraseKey);
  if (ok) {
    const label = pad?.querySelector(".pad-title")?.textContent || phraseKey.toUpperCase();
    setStatus(`Voz Guia disparada: ${label}`);
  }
}

// Keyboard Shortcuts
window.addEventListener("keydown", (e) => {
  const tag = document.activeElement?.tagName;
  if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;

  if (e.code === "Space") {
    e.preventDefault();
    flashPad(els.padPlay);
    togglePlayPause();
  } else if (e.code === "Escape") {
    e.preventDefault();
    flashPad(els.padStop);
    stopPlayback();
  } else if (e.key === "t" || e.key === "T") {
    e.preventDefault();
    handleTapTempo();
  } else if (e.key === "k" || e.key === "K") {
    e.preventDefault();
    flashPad(els.padClickRun);
    toggleClickSolo();
  } else if (e.key === "c" || e.key === "C") {
    e.preventDefault();
    flashPad(els.padClickMute);
    els.btnClickToggle.click();
  } else if (VOICE_KEY_MAP[e.key]) {
    e.preventDefault();
    triggerVoiceCueByKey(VOICE_KEY_MAP[e.key]);
  } else if (e.key === "l" || e.key === "L") {
    e.preventDefault();
    els.btnLoop.click();
  } else if (e.code === "Home") {
    e.preventDefault();
    seekTo(0);
  }
});

// Resize waveforms on window resize
window.addEventListener("resize", () => {
  for (const track of engine.tracks) {
    const dom = trackDomMap.get(track.id);
    if (dom) {
      drawWaveform(dom.canvas, track.buffer, track.color, engine.duration);
    }
  }
});

// Init
engine.setActiveTracks(state.songs[0].tracks);
renderBeatLeds();
renderSongTabs();
initOutputDevices();
requestAnimationFrame(animationLoop);

// Register Offline PWA Service Worker
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.warn("Service Worker não registrado:", err);
    });
  });
}
