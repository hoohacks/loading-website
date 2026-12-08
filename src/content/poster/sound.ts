/*
 * Paper sounds: short bursts of crackly noise through a band-pass filter.
 * Many in a row sound like paper ripping. The context starts on the first
 * grab, since browsers only allow audio after a gesture.
 */

type AudioCtor = typeof AudioContext;

export class PaperSound {
  muted = false;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;

  wake(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC: AudioCtor | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(ctx.destination);
    const noise = (this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate));
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++)
      d[i] = Math.random() < 0.12 ? Math.random() * 2 - 1 : (Math.random() * 2 - 1) * 0.18;
  }

  grain(freq: number, gain: number, dur: number, delay = 0): void {
    const { ctx, master, noise } = this;
    if (!ctx || !master || !noise || this.muted) return;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    s.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(master);
    s.start(t, Math.random() * 0.8, dur + 0.03);
  }

  close(): void {
    void this.ctx?.close();
    this.ctx = null;
  }
}
