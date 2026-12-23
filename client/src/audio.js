// Procedural Web Audio API sound effects for KaosPoly
// Zero external audio files — crisp synthesized tabletop & chaos SFX

export class SoundFX {
  constructor() {
    this._ctx = null;
    this._master = null;
    this._noiseBuffer = null;
    this._muted = false;
    this._unlocked = false;

    this._onGesture = () => {
      this._ensureContext();
      if (this._ctx && this._ctx.state === 'suspended') {
        this._ctx.resume().catch(() => {});
      }
      this._unlocked = true;
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('pointerdown', this._onGesture, { passive: true });
      window.addEventListener('keydown', this._onGesture, { passive: true });
    }
  }

  setMuted(muted) {
    this._muted = Boolean(muted);
    if (this._master && this._ctx) {
      this._master.gain.setTargetAtTime(this._muted ? 0 : 0.72, this._ctx.currentTime, 0.02);
    }
  }

  isMuted() {
    return this._muted;
  }

  _ensureContext() {
    if (typeof window === 'undefined') return null;
    if (!this._ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this._ctx = new AudioCtx();
        const comp = this._ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 18;
        comp.ratio.value = 6;
        comp.attack.value = 0.005;
        comp.release.value = 0.14;

        this._master = this._ctx.createGain();
        this._master.gain.value = this._muted ? 0 : 0.72;

        this._master.connect(comp);
        comp.connect(this._ctx.destination);
      } catch {
        return null;
      }
    }
    if (this._ctx.state === 'suspended') {
      this._ctx.resume().catch(() => {});
    }
    return this._ctx;
  }

  _getNoiseBuffer(ctx) {
    if (this._noiseBuffer && this._noiseBuffer.sampleRate === ctx.sampleRate) {
      return this._noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 1.2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this._noiseBuffer = buf;
    return buf;
  }

  _canPlay() {
    if (this._muted) return null;
    return this._ensureContext();
  }

  _tone(ctx, {
    type = 'sine',
    freq = 440,
    freqEnd = null,
    start = 0,
    duration = 0.14,
    gain = 0.2,
    attack = 0.006,
    detune = 0,
    filterFreq = null,
  }) {
    const t0 = ctx.currentTime + start;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (freqEnd !== null && freqEnd > 0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + duration);
    }
    if (detune) osc.detune.setValueAtTime(detune, t0);

    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + Math.min(attack, duration * 0.4));
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    let dest = this._master;
    if (filterFreq) {
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(filterFreq, t0);
      env.connect(filt);
      filt.connect(dest);
    } else {
      env.connect(dest);
    }

    osc.connect(env);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  _noise(ctx, {
    start = 0,
    duration = 0.08,
    gain = 0.16,
    filterType = 'bandpass',
    freq = 1200,
    freqEnd = null,
    q = 2.5,
  }) {
    const t0 = ctx.currentTime + start;
    const src = ctx.createBufferSource();
    src.buffer = this._getNoiseBuffer(ctx);

    const filt = ctx.createBiquadFilter();
    filt.type = filterType;
    filt.frequency.setValueAtTime(freq, t0);
    if (freqEnd !== null) {
      filt.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + duration);
    }
    filt.Q.value = q;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    src.connect(filt);
    filt.connect(env);
    env.connect(this._master);

    src.start(t0, Math.random() * 0.35, duration + 0.02);
  }

  playClick() {
    const ctx = this._canPlay();
    if (!ctx) return;
    this._tone(ctx, { type: 'triangle', freq: 920, freqEnd: 420, duration: 0.032, gain: 0.14, attack: 0.002 });
  }

  playDice() {
    const ctx = this._canPlay();
    if (!ctx) return;
    // Wooden tabletop rattle: staggered knocks and settles
    const hits = [
      { t: 0.00, f: 520, g: 0.18 },
      { t: 0.06, f: 680, g: 0.15 },
      { t: 0.13, f: 460, g: 0.22 },
      { t: 0.21, f: 740, g: 0.16 },
      { t: 0.31, f: 590, g: 0.20 },
      { t: 0.43, f: 650, g: 0.15 },
      { t: 0.56, f: 520, g: 0.11 },
      { t: 0.69, f: 610, g: 0.08 },
    ];
    for (const h of hits) {
      const jitter = (Math.random() - 0.5) * 0.015;
      const start = Math.max(0, h.t + jitter);
      this._noise(ctx, { start, duration: 0.035, gain: h.g * 0.85, filterType: 'bandpass', freq: h.f * 2.2, q: 3.5 });
      this._tone(ctx, { type: 'triangle', start, freq: h.f, freqEnd: h.f * 0.55, duration: 0.042, gain: h.g, attack: 0.002 });
    }
  }

  playHop() {
    const ctx = this._canPlay();
    if (!ctx) return;
    const base = 310 + Math.random() * 55;
    this._tone(ctx, { type: 'sine', freq: base, freqEnd: base * 1.55, duration: 0.075, gain: 0.17, attack: 0.003 });
    this._tone(ctx, { type: 'triangle', freq: base * 2, freqEnd: base * 1.4, duration: 0.045, gain: 0.08, attack: 0.002 });
  }

  playCash() {
    const ctx = this._canPlay();
    if (!ctx) return;
    // Bright metallic coin clink + register shimmer
    this._tone(ctx, { type: 'sine', start: 0.0, freq: 1318.5, duration: 0.18, gain: 0.18, attack: 0.003 });
    this._tone(ctx, { type: 'triangle', start: 0.055, freq: 1760, duration: 0.24, gain: 0.20, attack: 0.003 });
    this._tone(ctx, { type: 'sine', start: 0.10, freq: 2637, duration: 0.28, gain: 0.12, attack: 0.003 });
  }

  playBuy() {
    const ctx = this._canPlay();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this._tone(ctx, {
        type: 'triangle',
        start: idx * 0.065,
        freq: f,
        duration: 0.26,
        gain: 0.17,
        attack: 0.005,
      });
    });
  }

  playBuild() {
    const ctx = this._canPlay();
    if (!ctx) return;
    // Solid foundation thump + metallic hammer + celebratory pop
    this._tone(ctx, { type: 'sine', start: 0.0, freq: 150, freqEnd: 52, duration: 0.16, gain: 0.30, attack: 0.003 });
    this._noise(ctx, { start: 0.02, duration: 0.06, gain: 0.18, filterType: 'bandpass', freq: 1800, q: 2 });
    this._tone(ctx, { type: 'triangle', start: 0.09, freq: 587.33, duration: 0.18, gain: 0.16, attack: 0.004 });
    this._tone(ctx, { type: 'triangle', start: 0.16, freq: 880, duration: 0.24, gain: 0.18, attack: 0.004 });
  }

  playPerk() {
    const ctx = this._canPlay();
    if (!ctx) return;
    const notes = [587.33, 739.99, 880, 1174.66, 1479.98];
    notes.forEach((f, i) => {
      this._tone(ctx, {
        type: 'sine',
        start: i * 0.05,
        freq: f,
        duration: 0.28,
        gain: 0.15,
        attack: 0.004,
      });
      this._tone(ctx, {
        type: 'triangle',
        start: i * 0.05 + 0.015,
        freq: f * 2,
        duration: 0.16,
        gain: 0.05,
        attack: 0.003,
      });
    });
  }

  playPenalty() {
    const ctx = this._canPlay();
    if (!ctx) return;
    // Comedic descending "wah-wah-waaah" brass slide
    this._tone(ctx, { type: 'sawtooth', start: 0.0, freq: 311.13, freqEnd: 293.66, duration: 0.18, gain: 0.15, filterFreq: 950 });
    this._tone(ctx, { type: 'sawtooth', start: 0.19, freq: 277.18, freqEnd: 261.63, duration: 0.18, gain: 0.15, filterFreq: 850 });
    this._tone(ctx, { type: 'sawtooth', start: 0.38, freq: 246.94, freqEnd: 174.61, duration: 0.42, gain: 0.17, filterFreq: 720 });
    this._tone(ctx, { type: 'sine', start: 0.38, freq: 120, freqEnd: 65, duration: 0.35, gain: 0.16 });
  }

  playChaos() {
    const ctx = this._canPlay();
    if (!ctx) return;
    // Dramatic rumble + swirling alarm + resonant impact
    this._noise(ctx, { start: 0.0, duration: 0.65, gain: 0.25, filterType: 'lowpass', freq: 520, freqEnd: 110, q: 1.5 });
    this._tone(ctx, { type: 'sawtooth', start: 0.0, freq: 180, freqEnd: 620, duration: 0.32, gain: 0.14, filterFreq: 1400 });
    this._tone(ctx, { type: 'sawtooth', start: 0.26, freq: 620, freqEnd: 220, duration: 0.42, gain: 0.14, filterFreq: 1100 });
    this._tone(ctx, { type: 'sine', start: 0.24, freq: 110, freqEnd: 42, duration: 0.48, gain: 0.30 });
  }

  playUfo() {
    const ctx = this._canPlay();
    if (!ctx) return;
    // Sci-fi theremin wobble sweep
    const t0 = ctx.currentTime;
    const dur = 0.72;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const env = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, t0);
    osc.frequency.exponentialRampToValueAtTime(980, t0 + 0.36);
    osc.frequency.exponentialRampToValueAtTime(420, t0 + dur);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(11, t0);
    lfoGain.gain.setValueAtTime(45, t0);

    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(0.20, t0 + 0.06);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(env);
    env.connect(this._master);

    osc.start(t0);
    lfo.start(t0);
    osc.stop(t0 + dur + 0.02);
    lfo.stop(t0 + dur + 0.02);
  }

  playDemolish() {
    const ctx = this._canPlay();
    if (!ctx) return;
    // Deep demolition blast + crumbling concrete cracks
    this._tone(ctx, { type: 'sine', start: 0.0, freq: 135, freqEnd: 34, duration: 0.44, gain: 0.34, attack: 0.004 });
    this._noise(ctx, { start: 0.0, duration: 0.55, gain: 0.32, filterType: 'lowpass', freq: 1400, freqEnd: 160, q: 1.2 });
    const cracks = [0.08, 0.17, 0.26, 0.36];
    for (const c of cracks) {
      this._noise(ctx, { start: c, duration: 0.055, gain: 0.16, filterType: 'bandpass', freq: 900 + Math.random() * 900, q: 2.5 });
    }
  }

  playAuctionBid() {
    const ctx = this._canPlay();
    if (!ctx) return;
    // Crisp wooden gavel knock + bright auction ding
    this._tone(ctx, { type: 'triangle', start: 0.0, freq: 260, freqEnd: 110, duration: 0.065, gain: 0.25, attack: 0.002 });
    this._noise(ctx, { start: 0.0, duration: 0.03, gain: 0.16, filterType: 'bandpass', freq: 1400, q: 3 });
    this._tone(ctx, { type: 'sine', start: 0.04, freq: 1174.66, duration: 0.22, gain: 0.15, attack: 0.003 });
  }

  playWin() {
    const ctx = this._canPlay();
    if (!ctx) return;
    // Triumphant brassy fanfare
    const melody = [
      { t: 0.00, f: 523.25, d: 0.16 },
      { t: 0.14, f: 659.25, d: 0.16 },
      { t: 0.28, f: 783.99, d: 0.16 },
      { t: 0.42, f: 1046.5, d: 0.28 },
      { t: 0.66, f: 783.99, d: 0.16 },
      { t: 0.80, f: 1046.5, d: 0.58 },
    ];
    for (const n of melody) {
      this._tone(ctx, { type: 'triangle', start: n.t, freq: n.f, duration: n.d, gain: 0.20, attack: 0.008 });
      this._tone(ctx, { type: 'sawtooth', start: n.t, freq: n.f * 0.5, duration: n.d, gain: 0.08, attack: 0.01, filterFreq: 1600 });
    }
  }

  playCashCount() {
    const ctx = this._canPlay();
    if (!ctx) return;
    // Crisp banknote/coin counting flutter (6 rapid ticks + sparkling chime)
    for (let i = 0; i < 6; i++) {
      const t = i * 0.048;
      this._noise(ctx, { start: t, duration: 0.024, gain: 0.14, filterType: 'bandpass', freq: 2400 + i * 240, q: 3.5 });
      this._tone(ctx, { type: 'triangle', start: t, freq: 880 + i * 110, duration: 0.045, gain: 0.11, attack: 0.002 });
    }
    this._tone(ctx, { type: 'sine', start: 0.30, freq: 1567.98, duration: 0.24, gain: 0.15, attack: 0.003 });
  }

  playRentPay() {
    const ctx = this._canPlay();
    if (!ctx) return;
    // Heavy register clack + descending cash-out groan
    this._noise(ctx, { start: 0.0, duration: 0.035, gain: 0.18, filterType: 'bandpass', freq: 1200, q: 2 });
    this._tone(ctx, { type: 'triangle', start: 0.02, freq: 440, freqEnd: 293.66, duration: 0.16, gain: 0.16 });
    this._tone(ctx, { type: 'sawtooth', start: 0.16, freq: 293.66, freqEnd: 185, duration: 0.26, gain: 0.12, filterFreq: 800 });
  }

  playBuildHammer() {
    const ctx = this._canPlay();
    if (!ctx) return;
    // 3 distinct construction hammer strikes + uplifting completion chord
    [0.0, 0.12, 0.24].forEach((t, i) => {
      this._noise(ctx, { start: t, duration: 0.032, gain: 0.24, filterType: 'bandpass', freq: 1100 + i * 180, q: 2.2 });
      this._tone(ctx, { type: 'triangle', start: t, freq: 210 + i * 45, freqEnd: 95, duration: 0.065, gain: 0.22, attack: 0.002 });
    });
    this._tone(ctx, { type: 'triangle', start: 0.36, freq: 523.25, duration: 0.20, gain: 0.14 });
    this._tone(ctx, { type: 'triangle', start: 0.42, freq: 659.25, duration: 0.22, gain: 0.14 });
    this._tone(ctx, { type: 'sine', start: 0.48, freq: 783.99, duration: 0.28, gain: 0.16 });
  }

  playYourTurn() {
    const ctx = this._canPlay();
    if (!ctx) return;
    // Crisp celebratory 3-note attention chime
    const notes = [659.25, 880, 1318.51];
    notes.forEach((f, i) => {
      this._tone(ctx, { type: 'sine', start: i * 0.075, freq: f, duration: 0.26, gain: 0.16, attack: 0.004 });
      this._tone(ctx, { type: 'triangle', start: i * 0.075, freq: f * 0.5, duration: 0.22, gain: 0.07, attack: 0.004 });
    });
  }

  playEmote() {
    const ctx = this._canPlay();
    if (!ctx) return;
    // Cheeky pop + punchy mini-horn
    this._tone(ctx, { type: 'sine', start: 0.0, freq: 280, freqEnd: 740, duration: 0.09, gain: 0.20, attack: 0.002 });
    this._tone(ctx, { type: 'sawtooth', start: 0.08, freq: 523.25, duration: 0.14, gain: 0.11, filterFreq: 1600 });
    this._tone(ctx, { type: 'sawtooth', start: 0.08, freq: 659.25, duration: 0.14, gain: 0.09, filterFreq: 1600 });
  }

  playPenaltyByVfx(vfx = '') {
    const ctx = this._canPlay();
    if (!ctx) return;
    const key = String(vfx || '').toLowerCase();
    if (key === 'demolition' || key === 'earthquake') {
      this.playDemolish();
      return;
    }
    if (key === 'jail' || key === 'taxman') {
      // Two-tone siren
      [0.0, 0.24].forEach((t) => {
        this._tone(ctx, { type: 'sawtooth', start: t, freq: 660, duration: 0.12, gain: 0.12, filterFreq: 1500 });
        this._tone(ctx, { type: 'sawtooth', start: t + 0.12, freq: 495, duration: 0.12, gain: 0.12, filterFreq: 1300 });
      });
      return;
    }
    if (key === 'anvil') {
      // Heavy metallic anvil clang
      this._tone(ctx, { type: 'square', start: 0.0, freq: 720, freqEnd: 540, duration: 0.34, gain: 0.16, filterFreq: 2200 });
      this._tone(ctx, { type: 'sine', start: 0.0, freq: 140, freqEnd: 45, duration: 0.28, gain: 0.28 });
      return;
    }
    if (key === 'seal') {
      // Heavy rubber stamp slam
      this._tone(ctx, { type: 'sine', start: 0.0, freq: 160, freqEnd: 48, duration: 0.16, gain: 0.32, attack: 0.002 });
      this._noise(ctx, { start: 0.0, duration: 0.08, gain: 0.24, filterType: 'lowpass', freq: 700 });
      return;
    }
    if (key === 'reverse') {
      // Rewind whoosh
      this._tone(ctx, { type: 'triangle', start: 0.0, freq: 760, freqEnd: 220, duration: 0.28, gain: 0.16 });
      this._tone(ctx, { type: 'triangle', start: 0.24, freq: 220, freqEnd: 620, duration: 0.18, gain: 0.12 });
      return;
    }
    this.playPenalty();
  }

  playCrisisHorn() {
    const ctx = this._canPlay();
    if (!ctx) return;
    this._tone(ctx, { type: 'sawtooth', start: 0.0, freq: 146.83, freqEnd: 138.59, duration: 0.55, gain: 0.18, filterFreq: 700 });
    this._tone(ctx, { type: 'sawtooth', start: 0.05, freq: 220, freqEnd: 207.65, duration: 0.5, gain: 0.12, filterFreq: 900 });
    this._noise(ctx, { start: 0.0, duration: 0.45, gain: 0.14, filterType: 'lowpass', freq: 360 });
  }

  playBluffTension() {
    const ctx = this._canPlay();
    if (!ctx) return;
    [0.0, 0.22, 0.44].forEach((t) => {
      this._tone(ctx, { type: 'sine', start: t, freq: 92, freqEnd: 56, duration: 0.12, gain: 0.24, attack: 0.005 });
    });
    this._tone(ctx, { type: 'triangle', start: 0.0, freq: 311.13, freqEnd: 329.63, duration: 0.6, gain: 0.09 });
  }

  playCardFlip() {
    const ctx = this._canPlay();
    if (!ctx) return;
    this._noise(ctx, { start: 0.0, duration: 0.05, gain: 0.18, filterType: 'bandpass', freq: 2600, q: 2.2 });
    this._tone(ctx, { type: 'sine', start: 0.04, freq: 880, freqEnd: 1320, duration: 0.16, gain: 0.14 });
  }

  playBetrayal() {
    const ctx = this._canPlay();
    if (!ctx) return;
    // Dramatic betrayal sting + snake hiss
    this._tone(ctx, { type: 'sawtooth', start: 0.0, freq: 466.16, duration: 0.18, gain: 0.18, filterFreq: 1800 });
    this._tone(ctx, { type: 'sawtooth', start: 0.14, freq: 329.63, freqEnd: 233.08, duration: 0.45, gain: 0.20, filterFreq: 1100 });
    this._noise(ctx, { start: 0.06, duration: 0.32, gain: 0.16, filterType: 'highpass', freq: 3200 });
  }

  playTakeover() {
    const ctx = this._canPlay();
    if (!ctx) return;
    this._tone(ctx, { type: 'sine', start: 0.0, freq: 180, freqEnd: 65, duration: 0.18, gain: 0.28, attack: 0.003 });
    [392, 493.88, 587.33, 783.99].forEach((f, i) => {
      this._tone(ctx, { type: 'triangle', start: 0.08 + i * 0.06, freq: f, duration: 0.24, gain: 0.16 });
    });
  }

  dispose() {
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this._onGesture);
      window.removeEventListener('keydown', this._onGesture);
    }
    if (this._ctx) {
      this._ctx.close().catch(() => {});
      this._ctx = null;
    }
  }
}

export const soundFX = new SoundFX();
