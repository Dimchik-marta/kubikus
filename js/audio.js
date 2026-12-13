// Звуковые эффекты на WebAudio — без внешних файлов.
class SoundEngine {
  constructor() {
    this.enabled = true;
    this.ctx = null;
    this.master = null;
  }

  ensure() {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.22;
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp);
      comp.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  setEnabled(v) {
    this.enabled = v;
  }

  _tone({ freq = 440, to = null, dur = 0.12, type = 'sine', gain = 0.5, delay = 0 }) {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  _noise({ dur = 0.06, gain = 0.25, freq = 1800, delay = 0 }) {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t0);
  }

  place() {
    this._noise({ dur: 0.045, gain: 0.2, freq: 2600 });
    this._tone({ freq: 190, to: 120, dur: 0.11, type: 'sine', gain: 0.35 });
  }

  remove() {
    this._noise({ dur: 0.05, gain: 0.16, freq: 1200 });
    this._tone({ freq: 150, to: 90, dur: 0.09, type: 'triangle', gain: 0.22 });
  }

  error() {
    this._tone({ freq: 120, to: 90, dur: 0.16, type: 'sawtooth', gain: 0.14 });
  }

  click() {
    this._noise({ dur: 0.025, gain: 0.12, freq: 3000 });
  }

  coin() {
    this._tone({ freq: 880, dur: 0.09, type: 'sine', gain: 0.3 });
    this._tone({ freq: 1320, dur: 0.12, type: 'sine', gain: 0.22, delay: 0.07 });
  }

  success() {
    [523, 659, 784, 1046].forEach((f, i) => this._tone({ freq: f, dur: 0.22, type: 'sine', gain: 0.28, delay: i * 0.075 }));
  }

  unlock() {
    this._tone({ freq: 330, to: 990, dur: 0.35, type: 'sine', gain: 0.22 });
    this._tone({ freq: 495, to: 1480, dur: 0.4, type: 'triangle', gain: 0.1, delay: 0.05 });
  }
}

export const sound = new SoundEngine();
