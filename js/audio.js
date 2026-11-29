const MOOD_LABELS = ['Tenang', 'Taktis', 'Sengit', 'Kritis'];

let audioCtx = null;
let soundEnabled = true;
let musicEnabled = true;
let deps = {
  getState: () => null,
  getMySideKey: () => 'player',
  el: {}
};

export function initAudio(config) {
  deps = { ...deps, ...config };
}

export function isSoundEnabled() { return soundEnabled; }
export function setSoundEnabled(flag) { soundEnabled = flag; }
export function isMusicEnabled() { return musicEnabled; }

export function ensureAudio() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  if (musicEnabled) MusicEngine.start();
  if (!soundEnabled) return null;
  return audioCtx;
}

function tone(freq, dur, type = 'triangle', vol = 0.09, delay = 0) {
  const ctx = ensureAudio();
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  gain.gain.setValueAtTime(0.001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export const SFX = {
  summon() { tone(330, 0.09, 'triangle', 0.09); tone(494, 0.12, 'triangle', 0.09, 0.05); },
  hit() { tone(150, 0.12, 'sawtooth', 0.1); tone(95, 0.14, 'square', 0.08, 0.04); },
  spell() { tone(523, 0.1, 'sine', 0.09); tone(784, 0.16, 'triangle', 0.09, 0.06); },
  heal() { tone(440, 0.12, 'sine', 0.08); tone(659, 0.16, 'sine', 0.08, 0.08); },
  freeze() { tone(880, 0.12, 'sine', 0.07); tone(1174, 0.15, 'sine', 0.06, 0.05); },
  turn() { tone(392, 0.08, 'sine', 0.06); },
  win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.1, i * 0.1)); },
  lose() { [330, 294, 247, 196].forEach((f, i) => tone(f, 0.22, 'sawtooth', 0.07, i * 0.11)); }
};

export const MusicEngine = (() => {
  const PROGRESSION = [
    { root: 146.83, bass: 73.42, chord: [293.66, 349.23, 440.00, 523.25, 659.25], scale: [587.33, 659.25, 698.46, 880.00, 1046.50] },
    { root: 116.54, bass: 58.27, chord: [233.08, 293.66, 349.23, 440.00, 523.25], scale: [587.33, 698.46, 783.99, 880.00, 1046.50] },
    { root: 196.00, bass: 98.00, chord: [293.66, 349.23, 392.00, 466.16, 587.33], scale: [587.33, 698.46, 783.99, 880.00, 1174.66] },
    { root: 220.00, bass: 110.00, chord: [261.63, 329.63, 392.00, 493.88, 587.33], scale: [523.25, 659.25, 783.99, 880.00, 987.77] }
  ];

  const MELODY_A = [0, -1, 2, -1, 3, -1, 4, -1, 3, -1, 2, -1, 1, -1, 2, -1];
  const MELODY_B = [4, -1, 3, -1, 2, -1, 3, -1, 1, -1, 0, -1, 2, -1, 3, -1];

  let initialized = false;
  let running = false;
  let schedulerId = null;
  let nextNoteTime = 0;
  let step = 0;
  let currentIntensity = 0;
  let prevIntensity = -1;
  let currentBpm = 80;
  let noiseBuf = null;

  let masterGain = null;
  let masterFilter = null;
  let delayNode = null;
  let delayFeedback = null;
  let delayWet = null;
  let stems = {};

  function getCtx() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function initGraph() {
    const ctx = getCtx();
    if (!ctx || initialized) return ctx;

    masterGain = ctx.createGain();
    masterGain.gain.value = musicEnabled ? 0.65 : 0.0001;

    masterFilter = ctx.createBiquadFilter();
    masterFilter.type = 'lowpass';
    masterFilter.frequency.value = 1350;
    masterFilter.Q.value = 1.1;

    delayNode = ctx.createDelay(1.0);
    delayNode.delayTime.value = 0.44;
    delayFeedback = ctx.createGain();
    delayFeedback.gain.value = 0.32;
    delayWet = ctx.createGain();
    delayWet.gain.value = 0.24;

    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 1600;

    masterFilter.connect(masterGain);
    masterFilter.connect(delayNode);
    delayNode.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delayNode);
    delayFilter.connect(delayWet);
    delayWet.connect(masterGain);

    masterGain.connect(ctx.destination);

    ['pad', 'bass', 'drums', 'lead', 'clutch'].forEach((name) => {
      const g = ctx.createGain();
      g.gain.value = name === 'pad' ? 0.92 : 0.0001;
      g.connect(masterFilter);
      stems[name] = g;
    });

    const len = Math.floor(ctx.sampleRate * 0.25);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.32));
    }

    initialized = true;
    return ctx;
  }

  function playPadChord(ctx, barIdx, time, dur) {
    const chord = PROGRESSION[barIdx].chord;
    chord.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, time);
      osc.detune.setValueAtTime((idx - 2) * 4.5, time);
      const peak = 0.048;
      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(peak, time + 0.12);
      g.gain.exponentialRampToValueAtTime(peak * 0.6, time + dur * 0.72);
      g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      osc.connect(g);
      g.connect(stems.pad);
      osc.start(time);
      osc.stop(time + dur + 0.05);
    });
  }

  function playHarpPluck(ctx, freq, time, vol = 0.055, dest = null) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(vol, time + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.52);
    osc.connect(g);
    g.connect(dest || stems.pad);
    osc.start(time);
    osc.stop(time + 0.55);
  }

  function playBassNote(ctx, freq, time, dur, punch = false) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = punch ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, time);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(punch ? 0.22 : 0.19, time + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    osc.connect(g);
    g.connect(stems.bass);
    osc.start(time);
    osc.stop(time + dur + 0.04);
  }

  function playKick(ctx, time, accent = 1) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, time);
    osc.frequency.exponentialRampToValueAtTime(40, time + 0.12);
    g.gain.setValueAtTime(0.28 * accent, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.2);
    osc.connect(g);
    g.connect(stems.drums);
    osc.start(time);
    osc.stop(time + 0.22);
  }

  function playSnare(ctx, time, accent = 1) {
    if (!noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 1650;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.13 * accent, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);
    src.connect(filt);
    filt.connect(g);
    g.connect(stems.drums);
    src.start(time);
    src.stop(time + 0.16);
  }

  function playHat(ctx, time, accent = 1) {
    if (!noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const filt = ctx.createBiquadFilter();
    filt.type = 'highpass';
    filt.frequency.value = 5400;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.052 * accent, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
    src.connect(filt);
    filt.connect(g);
    g.connect(stems.drums);
    src.start(time);
    src.stop(time + 0.065);
  }

  function playLeadNote(ctx, freq, time, dur) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.linearRampToValueAtTime(freq * 1.004, time + dur * 0.5);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.11, time + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    osc.connect(g);
    g.connect(stems.lead);
    osc.start(time);
    osc.stop(time + dur + 0.04);
  }

  function playClutchPulse(ctx, freq, time, dur) {
    const osc = ctx.createOscillator();
    const filt = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(1600, time);
    filt.frequency.exponentialRampToValueAtTime(520, time + dur);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.075, time + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    osc.connect(filt);
    filt.connect(g);
    g.connect(stems.clutch);
    osc.start(time);
    osc.stop(time + dur + 0.03);
  }

  function playTransitionChime(level) {
    if (!initialized || !audioCtx || !musicEnabled) return;
    const now = audioCtx.currentTime + 0.02;
    const arp = level >= 3
      ? [293.66, 440.00, 587.33, 880.00]
      : (level === 2 ? [293.66, 349.23, 523.25] : [293.66, 440.00]);
    arp.forEach((f, idx) => {
      playHarpPluck(audioCtx, f, now + idx * 0.055, 0.07, masterFilter);
    });
  }

  function scheduleStep(stepIdx, time) {
    const ctx = audioCtx;
    if (!ctx || !initialized) return;

    const barIdx = Math.floor((stepIdx % 64) / 16);
    const sub = stepIdx % 16;
    const prog = PROGRESSION[barIdx];
    const secPer16th = (60 / currentBpm) / 4;
    const swingTime = sub % 2 === 1 ? time + secPer16th * 0.12 : time;

    if (sub === 0) playPadChord(ctx, barIdx, time, secPer16th * 16.4);
    if (sub === 0 || sub === 6 || sub === 12) {
      playHarpPluck(ctx, prog.chord[sub % prog.chord.length], swingTime, 0.05);
    }

    if (sub === 0 || sub === 10) {
      playBassNote(ctx, prog.bass, swingTime, secPer16th * 4.2, currentIntensity >= 2);
    } else if (sub === 6 || (currentIntensity >= 2 && (sub === 8 || sub === 14))) {
      playBassNote(ctx, prog.bass * 1.5, swingTime, secPer16th * 2.2, currentIntensity >= 2);
    }

    if (sub === 0 || sub === 10 || (currentIntensity >= 2 && sub === 8) || (currentIntensity >= 3 && (sub === 4 || sub === 14))) {
      playKick(ctx, swingTime, sub === 0 ? 1.05 : 0.85);
    }
    if (sub === 4 || sub === 12) {
      playSnare(ctx, swingTime, currentIntensity >= 3 ? 1.15 : 0.95);
    } else if (currentIntensity >= 2 && (sub === 7 || sub === 15)) {
      playSnare(ctx, swingTime, 0.5);
    }
    if (sub % 2 === 0) {
      playHat(ctx, swingTime, sub % 4 === 0 ? 1.0 : 0.65);
    } else if (currentIntensity >= 2) {
      playHat(ctx, swingTime, currentIntensity >= 3 ? 0.65 : 0.45);
    }

    const pat = barIdx % 2 === 0 ? MELODY_A : MELODY_B;
    const mNote = pat[sub];
    if (mNote !== -1) {
      playLeadNote(ctx, prog.scale[mNote], swingTime, secPer16th * 2.8);
    }

    if (sub % 2 === 0) {
      const ostNote = sub % 4 === 0 ? prog.root : prog.root * 1.5;
      playClutchPulse(ctx, ostNote, time, secPer16th * 1.7);
    }
    if (sub % 2 === 1) {
      playHarpPluck(ctx, prog.scale[sub % prog.scale.length], time, 0.06, stems.clutch);
    }
  }

  function scheduler() {
    if (!running || !audioCtx) return;
    const lookahead = 0.14;
    while (nextNoteTime < audioCtx.currentTime + lookahead) {
      scheduleStep(step, nextNoteTime);
      const secPer16th = (60 / currentBpm) / 4;
      nextNoteTime += secPer16th;
      step = (step + 1) % 64;
    }
  }

  function start() {
    const ctx = initGraph();
    if (!ctx) return;
    if (!running) {
      running = true;
      nextNoteTime = ctx.currentTime + 0.05;
      schedulerId = setInterval(scheduler, 25);
    }
    syncToGameState();
  }

  function setEnabled(flag) {
    musicEnabled = flag;
    if (initialized && audioCtx && masterGain) {
      const now = audioCtx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), now);
      masterGain.gain.linearRampToValueAtTime(musicEnabled ? 0.65 : 0.0001, now + 0.25);
    }
    if (musicEnabled && !running) start();
    updateButtonLabel();
  }

  function updateButtonLabel() {
    const el = deps.el || {};
    if (el.musicBtn) {
      el.musicBtn.textContent = musicEnabled
        ? '🎵 Lo-Fi: ' + MOOD_LABELS[currentIntensity]
        : '🔇 Lo-Fi: Bisu';
      el.musicBtn.classList.remove('btn-mood-0', 'btn-mood-1', 'btn-mood-2', 'btn-mood-3');
      if (musicEnabled) el.musicBtn.classList.add('btn-mood-' + currentIntensity);
    }
    if (el.homeMusicBtn) {
      el.homeMusicBtn.textContent = musicEnabled ? '🎵 Musik: Nyala' : '🔇 Musik: Bisu';
    }
  }

  function syncToGameState() {
    const state = deps.getState();
    if (!state) return;
    const totalUnits = state.player.board.length + state.enemy.board.length;
    const minHp = Math.min(state.player.hp, state.enemy.hp);

    let targetIntensity = 0;
    if (state.gameOver) targetIntensity = 0;
    else if (minHp <= 12) targetIntensity = 3;
    else if (totalUnits >= 3 || state.turnNumber >= 4) targetIntensity = 2;
    else if (totalUnits >= 1 || state.turnNumber >= 2) targetIntensity = 1;

    if (prevIntensity !== -1 && targetIntensity > prevIntensity && running) {
      playTransitionChime(targetIntensity);
    }
    prevIntensity = targetIntensity;
    currentIntensity = targetIntensity;

    const bpmByLevel = [80, 86, 94, 106];
    currentBpm = bpmByLevel[targetIntensity];
    updateButtonLabel();

    if (!initialized || !audioCtx) return;
    const now = audioCtx.currentTime;
    const ramp = 0.65;

    const targets = {
      pad: state.gameOver ? 0.72 : 0.92,
      bass: targetIntensity >= 1 ? (targetIntensity >= 3 ? 1.0 : 0.88) : 0.0001,
      drums: targetIntensity >= 1 ? (targetIntensity >= 3 ? 1.05 : (targetIntensity === 2 ? 0.9 : 0.72)) : 0.0001,
      lead: targetIntensity >= 2 ? (targetIntensity >= 3 ? 1.05 : 0.88) : 0.0001,
      clutch: targetIntensity >= 3 ? 0.95 : 0.0001
    };

    Object.keys(targets).forEach((name) => {
      const g = stems[name].gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(Math.max(0.0001, g.value), now);
      g.linearRampToValueAtTime(targets[name], now + ramp);
    });

    const el = deps.el || {};
    const rulesOpen = el.rulesModal && el.rulesModal.classList.contains('open');
    const onlineOpen = el.onlineModal && el.onlineModal.classList.contains('open');
    const isOppTurn = state.activeSide !== deps.getMySideKey();
    let cutoff = [1350, 2200, 3400, 5600][targetIntensity];
    if (state.gameOver) cutoff = 1100;
    else if (rulesOpen || onlineOpen || isOppTurn) cutoff = 520;

    masterFilter.frequency.cancelScheduledValues(now);
    masterFilter.frequency.setValueAtTime(Math.max(200, masterFilter.frequency.value), now);
    masterFilter.frequency.exponentialRampToValueAtTime(cutoff, now + 0.5);
  }

  function playOutcomeCadence(isWin) {
    if (!initialized || !audioCtx || !musicEnabled) return;
    const now = audioCtx.currentTime + 0.06;
    const notes = isWin
      ? [293.66, 369.99, 440.00, 554.37, 659.25, 880.00]
      : [293.66, 349.23, 440.00, 523.25];
    notes.forEach((f, i) => {
      playHarpPluck(audioCtx, f, now + i * 0.085, 0.09, masterFilter);
    });
  }

  return { start, setEnabled, syncToGameState, playOutcomeCadence, updateButtonLabel };
})();
