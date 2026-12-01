// Tiny synthesized sound kit + speech-synth announcer. No audio files needed.
const SFX = {
  ctx: null, master: null, noiseBuf: null, muted: false,

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.45;
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  },

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.45;
    if (this.muted && window.speechSynthesis) speechSynthesis.cancel();
    return this.muted;
  },

  tone(freq, dur, type = 'square', gain = 0.2, slideTo = null, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  },

  noise(dur, freq, gain = 0.3, type = 'bandpass', sweepTo = null, q = 1, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
  },

  play(name) {
    if (!this.ctx || this.muted) return;
    switch (name) {
      case 'whoosh': this.noise(0.12, 500, 0.12, 'bandpass', 1800, 1.5); break;
      case 'light':
        this.noise(0.09, 1400, 0.5, 'bandpass', 500, 1);
        this.tone(160, 0.09, 'square', 0.18, 60); break;
      case 'heavy':
        this.noise(0.16, 900, 0.6, 'bandpass', 250, 1);
        this.tone(110, 0.16, 'square', 0.25, 40); break;
      case 'block':
        this.tone(1100, 0.06, 'triangle', 0.2, 700);
        this.noise(0.05, 3500, 0.25, 'highpass'); break;
      case 'jump': this.tone(220, 0.1, 'triangle', 0.08, 420); break;
      case 'land': this.noise(0.06, 300, 0.12, 'lowpass'); break;
      case 'hatThrow':
        this.noise(0.35, 600, 0.18, 'bandpass', 2400, 2);
        this.tone(1400, 0.35, 'triangle', 0.06, 900); break;
      case 'torpedo':
        this.tone(140, 0.45, 'sawtooth', 0.12, 700);
        this.noise(0.45, 400, 0.2, 'bandpass', 3000, 1.2); break;
      case 'squawk':
        this.tone(900, 0.08, 'sawtooth', 0.12, 1400);
        this.tone(1300, 0.18, 'sawtooth', 0.1, 700, 0.08); break;
      case 'slide':
        this.noise(0.5, 2500, 0.18, 'highpass', 6000, 0.7);
        this.tone(320, 0.45, 'triangle', 0.08, 180); break;
      case 'special':
        this.noise(0.3, 1200, 0.7, 'bandpass', 200, 0.8);
        this.tone(90, 0.3, 'sawtooth', 0.3, 35); break;
      case 'kaching':
        this.noise(0.05, 4000, 0.3, 'highpass');
        this.tone(1318, 0.35, 'square', 0.08, null, 0.03);
        this.tone(1760, 0.5, 'square', 0.08, null, 0.11); break;
      case 'coin': this.tone(1568, 0.08, 'square', 0.05); this.tone(2093, 0.18, 'square', 0.05, null, 0.06); break;
      case 'ko':
        this.tone(260, 1.0, 'sawtooth', 0.25, 40);
        this.noise(0.8, 600, 0.5, 'lowpass', 80); break;
      case 'select': this.tone(660, 0.05, 'square', 0.1); break;
      case 'confirm': this.tone(880, 0.08, 'square', 0.12); this.tone(1320, 0.15, 'square', 0.12, null, 0.08); break;
      case 'bell': this.tone(880, 0.8, 'sine', 0.2); this.tone(1760, 0.6, 'sine', 0.08); break;
    }
  },

  say(text, pitch = 0.6, rate = 0.95) {
    if (this.muted || !window.speechSynthesis) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.pitch = pitch; u.rate = rate; u.volume = 1;
      speechSynthesis.speak(u);
    } catch (e) { /* speech is optional */ }
  },
};
