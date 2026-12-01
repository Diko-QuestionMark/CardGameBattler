const MOOD_LABELS = ['Tenang', 'Taktis', 'Sengit', 'Kritis'];

const SFX_VOL_KEY = 'duel_pahlawan_sfx_vol';
const MUSIC_VOL_KEY = 'duel_pahlawan_music_vol';
const MUSIC_THEME_KEY = 'duel_pahlawan_music_theme';
const BASE_MUSIC_GAIN = 0.95;

function loadVolume(key, fallback = 1) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : fallback;
  } catch {
    return fallback;
  }
}

function saveVolume(key, val) {
  try { localStorage.setItem(key, String(val)); } catch {}
}

let audioCtx = null;
let sfxVolume = loadVolume(SFX_VOL_KEY, 1);
let musicVolume = loadVolume(MUSIC_VOL_KEY, 1);
let soundEnabled = sfxVolume > 0;
let musicEnabled = musicVolume > 0;
let deps = {
  getState: () => null,
  getMySideKey: () => 'player',
  el: {}
};

export function initAudio(config) {
  deps = { ...deps, ...config };
}

export function isSoundEnabled() { return soundEnabled; }
export function setSoundEnabled(flag) {
  soundEnabled = flag;
  if (flag && sfxVolume === 0) {
    sfxVolume = 0.7;
    saveVolume(SFX_VOL_KEY, sfxVolume);
  }
}
export function isMusicEnabled() { return musicEnabled; }
export function getSfxVolume() { return sfxVolume; }
export function setSfxVolume(val) {
  sfxVolume = Math.min(1, Math.max(0, Number(val) || 0));
  soundEnabled = sfxVolume > 0;
  saveVolume(SFX_VOL_KEY, sfxVolume);
  const el = deps.el || {};
  if (el.soundBtn) el.soundBtn.textContent = soundEnabled ? 'Suara: Nyala' : 'Suara: Bisu';
}
export function getMusicVolume() { return musicVolume; }
export function setMusicVolume(val) {
  MusicEngine.setVolume(val);
}
export function getMusicTheme() { return MusicEngine.getTheme(); }
export function setMusicTheme(id) { MusicEngine.setTheme(id); }

export function ensureAudio() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  if (musicEnabled) MusicEngine.start();
  if (!soundEnabled || sfxVolume <= 0) return null;
  return audioCtx;
}

function tone(freq, dur, type = 'triangle', vol = 0.09, delay = 0) {
  const ctx = ensureAudio();
  if (!ctx) return;
  const scaledVol = Math.min(0.45, Math.max(0.0005, vol * 2.1 * sfxVolume));
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  gain.gain.setValueAtTime(0.001, t);
  gain.gain.exponentialRampToValueAtTime(scaledVol, t + 0.015);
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
  const THEMES = {
    tavern: {
      label: '☕ Santai',
      leadWave: 'sine',
      bpmByLevel: [76, 82, 88, 96],
      sections: [
        // Bagian 1: Cmaj7 -> Am9 -> Fmaj7 -> G6 (Hangat & Cozy)
        {
          progression: [
            { root: 130.81, bass: 65.41, chord: [261.63, 329.63, 392.00, 493.88, 587.33], scale: [523.25, 587.33, 659.25, 783.99, 987.77] },
            { root: 220.00, bass: 55.00, chord: [261.63, 329.63, 392.00, 493.88, 587.33], scale: [523.25, 587.33, 659.25, 783.99, 880.00] },
            { root: 174.61, bass: 87.31, chord: [261.63, 329.63, 349.23, 440.00, 523.25], scale: [523.25, 659.25, 698.46, 880.00, 1046.50] },
            { root: 196.00, bass: 98.00, chord: [246.94, 293.66, 329.63, 392.00, 493.88], scale: [587.33, 659.25, 783.99, 880.00, 987.77] }
          ],
          motifs: [0, 2, 3, 5],
          harpSteps: [0, 6, 12]
        },
        // Bagian 2: Em7 -> Am9 -> Dm9 -> G13 (Halus & Mengalir)
        {
          progression: [
            { root: 164.81, bass: 82.41, chord: [246.94, 293.66, 329.63, 392.00, 493.88], scale: [587.33, 659.25, 783.99, 880.00, 987.77] },
            { root: 220.00, bass: 55.00, chord: [261.63, 329.63, 392.00, 493.88, 587.33], scale: [523.25, 659.25, 783.99, 880.00, 1046.50] },
            { root: 146.83, bass: 73.42, chord: [261.63, 293.66, 349.23, 440.00, 523.25], scale: [587.33, 659.25, 698.46, 880.00, 1046.50] },
            { root: 196.00, bass: 98.00, chord: [246.94, 293.66, 329.63, 440.00, 493.88], scale: [587.33, 659.25, 783.99, 880.00, 987.77] }
          ],
          motifs: [1, 3, 4, 5],
          harpSteps: [0, 4, 10, 14]
        }
      ]
    },
    epic: {
      label: '⚔️ Epik',
      leadWave: 'triangle',
      bpmByLevel: [84, 92, 102, 112],
      sections: [
        // Bagian 1: Em -> C -> G -> D (Heroik)
        {
          progression: [
            { root: 164.81, bass: 82.41, chord: [246.94, 329.63, 392.00, 493.88, 587.33], scale: [659.25, 739.99, 783.99, 987.77, 1174.66] },
            { root: 130.81, bass: 65.41, chord: [261.63, 329.63, 392.00, 493.88, 587.33], scale: [659.25, 783.99, 880.00, 987.77, 1174.66] },
            { root: 196.00, bass: 98.00, chord: [246.94, 293.66, 392.00, 493.88, 587.33], scale: [587.33, 659.25, 783.99, 987.77, 1174.66] },
            { root: 146.83, bass: 73.42, chord: [220.00, 293.66, 369.99, 440.00, 587.33], scale: [587.33, 739.99, 880.00, 987.77, 1174.66] }
          ],
          motifs: [7, 4, 7, 2],
          harpSteps: [0, 4, 8, 12]
        },
        // Bagian 2: Am -> Em -> C -> B7 (Klimaks)
        {
          progression: [
            { root: 220.00, bass: 110.00, chord: [261.63, 329.63, 392.00, 440.00, 523.25], scale: [659.25, 783.99, 880.00, 987.77, 1318.51] },
            { root: 164.81, bass: 82.41, chord: [246.94, 329.63, 392.00, 493.88, 659.25], scale: [659.25, 739.99, 783.99, 987.77, 1174.66] },
            { root: 130.81, bass: 65.41, chord: [261.63, 329.63, 392.00, 523.25, 659.25], scale: [659.25, 783.99, 987.77, 1046.50, 1318.51] },
            { root: 123.47, bass: 61.74, chord: [246.94, 311.13, 369.99, 440.00, 493.88], scale: [622.25, 739.99, 880.00, 987.77, 1174.66] }
          ],
          motifs: [4, 7, 6, 5],
          harpSteps: [0, 3, 6, 10, 14]
        }
      ]
    },
    mystic: {
      label: '🌙 Mistis',
      leadWave: 'sine',
      bpmByLevel: [78, 84, 92, 102],
      sections: [
        // Bagian 1: Dm9 -> Bbmaj7 -> Gm7 -> A7sus4
        {
          progression: [
            { root: 146.83, bass: 73.42, chord: [293.66, 349.23, 440.00, 523.25, 659.25], scale: [587.33, 659.25, 698.46, 880.00, 1046.50] },
            { root: 116.54, bass: 58.27, chord: [233.08, 293.66, 349.23, 440.00, 523.25], scale: [587.33, 698.46, 783.99, 880.00, 1046.50] },
            { root: 196.00, bass: 98.00, chord: [293.66, 349.23, 392.00, 466.16, 587.33], scale: [587.33, 698.46, 783.99, 880.00, 1174.66] },
            { root: 220.00, bass: 110.00, chord: [261.63, 329.63, 392.00, 493.88, 587.33], scale: [523.25, 659.25, 783.99, 880.00, 987.77] }
          ],
          motifs: [0, 1, 6, 2],
          harpSteps: [0, 6, 12]
        },
        // Bagian 2: Fmaj7 -> C/E -> Dm7 -> Bbmaj7
        {
          progression: [
            { root: 174.61, bass: 87.31, chord: [261.63, 329.63, 349.23, 440.00, 523.25], scale: [523.25, 659.25, 698.46, 880.00, 1046.50] },
            { root: 164.81, bass: 82.41, chord: [261.63, 329.63, 392.00, 493.88, 587.33], scale: [523.25, 659.25, 783.99, 987.77, 1174.66] },
            { root: 146.83, bass: 73.42, chord: [261.63, 293.66, 349.23, 440.00, 523.25], scale: [587.33, 659.25, 698.46, 880.00, 1046.50] },
            { root: 116.54, bass: 58.27, chord: [233.08, 293.66, 349.23, 440.00, 587.33], scale: [587.33, 698.46, 783.99, 880.00, 1174.66] }
          ],
          motifs: [3, 4, 3, 5],
          harpSteps: [0, 4, 10, 14]
        }
      ]
    }
  };

  let currentTheme = (() => {
    try {
      const saved = localStorage.getItem(MUSIC_THEME_KEY);
      return saved && THEMES[saved] ? saved : 'tavern';
    } catch {
      return 'tavern';
    }
  })();

  // 8 motif melodi dengan ritme sinkopasi & jeda yang bervariasi
  const MELODY_MOTIFS = [
    [0, -1, 2, -1, 3, -1, 4, -1, 3, -1, 2, -1, 1, -1, 2, -1],   // 0: Tema naik-turun klasik
    [4, -1, 3, -1, 2, -1, 3, -1, 1, -1, 0, -1, 2, -1, 3, -1],   // 1: Jawaban turun lembut
    [0, -1, -1, 2, -1, 4, -1, 3, -1, -1, 2, -1, 1, -1, 0, -1],  // 2: Sinkopasi Lo-Fi
    [2, -1, 3, 4, -1, -1, 3, -1, 2, -1, 1, -1, 2, -1, -1, -1],  // 3: Frasa melangkah cerah
    [4, -1, 4, -1, 3, -1, 2, -1, -1, 3, 4, -1, 2, -1, 1, -1],   // 4: Puncak ekspresif
    [3, -1, 2, -1, 1, -1, -1, 2, 0, -1, -1, -1, 1, -1, 2, -1],  // 5: Penutup tenang (resolusi)
    [0, -1, 1, -1, 2, -1, -1, 4, 3, -1, 2, -1, 3, -1, -1, -1],  // 6: Motif taktis misterius
    [1, -1, 3, -1, 4, -1, 2, -1, 3, -1, 4, -1, 2, -1, 0, -1]    // 7: Klimaks arpeggio
  ];

  let initialized = false;
  let running = false;
  let schedulerId = null;
  let nextNoteTime = 0;
  let step = 0;
  let currentIntensity = 0;
  let prevIntensity = -1;
  let currentBpm = 80;
  let noiseBuf = null;
  let outcomeUntil = 0;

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
    masterGain.gain.value = musicEnabled ? BASE_MUSIC_GAIN * musicVolume : 0.0001;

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

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 12;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.15;

    masterGain.connect(compressor);
    compressor.connect(ctx.destination);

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

  function playPadChord(ctx, chord, time, dur) {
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
    const theme = THEMES[currentTheme] || THEMES.tavern;
    osc.type = theme.leadWave || 'sine';
    osc.frequency.setValueAtTime(freq, time);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.095, time + 0.025);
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
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(1400, time);
    filt.frequency.exponentialRampToValueAtTime(500, time + dur);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.065, time + 0.015);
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

    const theme = THEMES[currentTheme] || THEMES.tavern;
    const sections = theme.sections;
    const totalSteps = sections.length * 64;
    const wrapped = stepIdx % totalSteps;
    const sectionIdx = Math.floor(wrapped / 64);
    const section = sections[sectionIdx];
    const barIdx = Math.floor((wrapped % 64) / 16);
    const sub = wrapped % 16;
    const prog = section.progression[barIdx];
    const secPer16th = (60 / currentBpm) / 4;
    const swingTime = sub % 2 === 1 ? time + secPer16th * 0.12 : time;

    if (sub === 0) playPadChord(ctx, prog.chord, time, secPer16th * 16.4);
    if (section.harpSteps.includes(sub)) {
      playHarpPluck(ctx, prog.chord[(sub + sectionIdx) % prog.chord.length], swingTime, 0.05);
    }

    if (sub === 0 || sub === 10) {
      playBassNote(ctx, prog.bass, swingTime, secPer16th * 4.2, currentIntensity >= 2);
    } else if (sub === 6 || (currentIntensity >= 2 && (sub === 8 || sub === 14))) {
      const bassMult = (sectionIdx % 2 === 1 && sub === 14) ? 2.0 : 1.5;
      playBassNote(ctx, prog.bass * bassMult, swingTime, secPer16th * 2.2, currentIntensity >= 2);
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

    const motifIdx = section.motifs[barIdx];
    const pat = MELODY_MOTIFS[motifIdx];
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
      step = (step + 1) % 256;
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

  function applyMasterGain(rampSec = 0.25) {
    if (initialized && audioCtx && masterGain) {
      const now = audioCtx.currentTime;
      const target = musicEnabled ? Math.max(0.0001, BASE_MUSIC_GAIN * musicVolume) : 0.0001;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), now);
      masterGain.gain.linearRampToValueAtTime(target, now + rampSec);
    }
  }

  function setEnabled(flag) {
    musicEnabled = flag;
    if (flag && musicVolume === 0) {
      musicVolume = 0.7;
      saveVolume(MUSIC_VOL_KEY, musicVolume);
    }
    applyMasterGain(0.25);
    if (musicEnabled && !running) start();
    updateButtonLabel();
  }

  function setVolume(val) {
    musicVolume = Math.min(1, Math.max(0, Number(val) || 0));
    musicEnabled = musicVolume > 0;
    saveVolume(MUSIC_VOL_KEY, musicVolume);
    applyMasterGain(0.08);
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

    const theme = THEMES[currentTheme] || THEMES.tavern;
    const bpmByLevel = theme.bpmByLevel || [80, 86, 94, 106];
    currentBpm = bpmByLevel[targetIntensity];
    updateButtonLabel();

    if (!initialized || !audioCtx) return;
    const now = audioCtx.currentTime;
    const inOutcome = now < outcomeUntil;
    const ramp = 0.65;

    const targets = {
      pad: state.gameOver ? 0.72 : 0.92,
      bass: targetIntensity >= 1 ? (targetIntensity >= 3 ? 1.0 : 0.88) : 0.0001,
      drums: targetIntensity >= 1 ? (targetIntensity >= 3 ? 1.05 : (targetIntensity === 2 ? 0.9 : 0.72)) : 0.0001,
      lead: targetIntensity >= 2 ? (targetIntensity >= 3 ? 1.05 : 0.88) : 0.0001,
      clutch: targetIntensity >= 3 ? 0.95 : 0.0001
    };

    Object.keys(targets).forEach((name) => {
      if (inOutcome && name === 'pad') return;
      const g = stems[name].gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(Math.max(0.0001, g.value), now);
      g.linearRampToValueAtTime(targets[name], now + ramp);
    });

    if (inOutcome) return;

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
    const now = audioCtx.currentTime + 0.04;
    outcomeUntil = now + 4.2;

    // Buka filter sejenak & redupkan pad latar agar fanfare kemenangan/kekalahan terdengar jelas
    if (masterFilter) {
      masterFilter.frequency.cancelScheduledValues(now);
      masterFilter.frequency.setValueAtTime(Math.max(200, masterFilter.frequency.value), now);
      masterFilter.frequency.linearRampToValueAtTime(isWin ? 3200 : 1400, now + 0.12);
    }
    if (stems.pad) {
      const pg = stems.pad.gain;
      pg.cancelScheduledValues(now);
      pg.setValueAtTime(Math.max(0.0001, pg.value), now);
      pg.linearRampToValueAtTime(0.18, now + 0.15);
    }

    const playVoice = (freq, start, dur, type = 'triangle', peak = 0.09) => {
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(peak, start + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(g);
      g.connect(masterFilter);
      osc.start(start);
      osc.stop(start + dur + 0.04);
    };

    if (isWin) {
      // Fanfare Kemenangan (D Mayor: megah & heroik)
      const chords = [
        { t: 0.00, dur: 0.90, notes: [293.66, 369.99, 440.00], bass: 146.83 }, // D
        { t: 0.85, dur: 0.90, notes: [392.00, 493.88, 587.33], bass: 196.00 }, // G
        { t: 1.70, dur: 0.85, notes: [329.63, 440.00, 554.37], bass: 110.00 }, // A
        { t: 2.50, dur: 1.80, notes: [293.66, 369.99, 440.00, 587.33], bass: 146.83 } // Dmaj
      ];
      chords.forEach((c) => {
        playVoice(c.bass, now + c.t, c.dur, 'sine', 0.15);
        c.notes.forEach((f) => playVoice(f, now + c.t, c.dur, 'triangle', 0.045));
      });

      const melody = [
        { f: 587.33, t: 0.00, d: 0.24 }, // D5
        { f: 739.99, t: 0.22, d: 0.24 }, // F#5
        { f: 880.00, t: 0.44, d: 0.40 }, // A5
        { f: 987.77, t: 0.85, d: 0.35 }, // B5
        { f: 880.00, t: 1.22, d: 0.42 }, // A5
        { f: 1108.73, t: 1.70, d: 0.38 }, // C#6
        { f: 987.77, t: 2.10, d: 0.36 }, // B5
        { f: 1174.66, t: 2.50, d: 1.65 }  // D6 (klimaks panjang)
      ];
      melody.forEach((m) => playVoice(m.f, now + m.t, m.d, 'triangle', 0.11));

      [587.33, 739.99, 880.00, 1174.66, 1479.98].forEach((f, i) => {
        playHarpPluck(audioCtx, f, now + 2.52 + i * 0.075, 0.075, masterFilter);
      });
    } else {
      // Musik Kekalahan (D Minor: melankolis & dramatis)
      const chords = [
        { t: 0.00, dur: 1.00, notes: [293.66, 349.23, 440.00], bass: 146.83 }, // Dm
        { t: 0.95, dur: 1.00, notes: [233.08, 293.66, 349.23], bass: 116.54 }, // Bb
        { t: 1.90, dur: 1.00, notes: [196.00, 293.66, 349.23], bass: 98.00 },  // Gm7
        { t: 2.85, dur: 1.80, notes: [220.00, 293.66, 349.23], bass: 73.42 }   // Dm low
      ];
      chords.forEach((c) => {
        playVoice(c.bass, now + c.t, c.dur, 'sine', 0.14);
        c.notes.forEach((f) => playVoice(f, now + c.t, c.dur, 'sine', 0.042));
      });

      const melody = [
        { f: 659.25, t: 0.05, d: 0.42 }, // E5
        { f: 587.33, t: 0.48, d: 0.45 }, // D5
        { f: 523.25, t: 0.95, d: 0.45 }, // C5
        { f: 466.16, t: 1.42, d: 0.45 }, // Bb4
        { f: 440.00, t: 1.90, d: 0.48 }, // A4
        { f: 392.00, t: 2.38, d: 0.45 }, // G4
        { f: 349.23, t: 2.85, d: 0.55 }, // F4
        { f: 293.66, t: 3.35, d: 1.25 }  // D4 (turun tenang)
      ];
      melody.forEach((m) => playVoice(m.f, now + m.t, m.d, 'sine', 0.10));

      [440.00, 349.23, 293.66].forEach((f, i) => {
        playHarpPluck(audioCtx, f, now + 2.90 + i * 0.14, 0.06, masterFilter);
      });
    }
  }

  function getTheme() {
    return currentTheme;
  }

  function setTheme(id) {
    if (!THEMES[id]) return;
    currentTheme = id;
    try { localStorage.setItem(MUSIC_THEME_KEY, id); } catch {}
    step = 0;
    syncToGameState();
  }

  return { start, setEnabled, setVolume, getTheme, setTheme, syncToGameState, playOutcomeCadence, updateButtonLabel };
})();
