// Procedural Web Audio API synthesizer for LUMINA — zero external audio dependencies

class LuminaSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private ambientInterval: number | null = null;
  private enabled = false;
  private chordIndex = 0;

  private initContext(): boolean {
    if (typeof window === 'undefined') return false;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return false;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.55;
      this.masterGain.connect(this.ctx.destination);

      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.value = 0.16;
      this.ambientGain.connect(this.masterGain);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return true;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled) {
      if (!this.initContext()) return;
      this.startAmbientLoop();
    } else {
      this.stopAmbientLoop();
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  private startAmbientLoop(): void {
    if (this.ambientInterval !== null) return;
    // Warm luxury festive chords (Cmaj9 -> Am9 -> Fmaj9 -> G6)
    const chords = [
      [261.63, 329.63, 392.0, 493.88, 587.33],
      [220.0, 261.63, 329.63, 392.0, 493.88],
      [174.61, 261.63, 329.63, 392.0, 440.0],
      [196.0, 293.66, 329.63, 392.0, 493.88],
    ];

    const playPad = () => {
      if (!this.enabled || !this.ctx || !this.ambientGain) return;
      const now = this.ctx.currentTime;
      const chord = chords[this.chordIndex % chords.length];
      this.chordIndex++;

      chord.forEach((freq, idx) => {
        if (!this.ctx || !this.ambientGain) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, now);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.055 / chord.length, now + 1.8);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 5.6);

        osc.connect(gain);
        gain.connect(this.ambientGain);
        osc.start(now);
        osc.stop(now + 5.8);
      });
    };

    playPad();
    this.ambientInterval = window.setInterval(playPad, 4800);
  }

  private stopAmbientLoop(): void {
    if (this.ambientInterval !== null) {
      window.clearInterval(this.ambientInterval);
      this.ambientInterval = null;
    }
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.12,
    delay = 0,
    freqEnd?: number
  ): void {
    if (!this.enabled || !this.initContext() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  public playTreeGrowthChimes(): void {
    const notes = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51, 1567.98];
    notes.forEach((n, i) => {
      this.playTone(n, 1.4, 'sine', 0.09, i * 0.16);
      this.playTone(n * 2, 0.9, 'triangle', 0.03, i * 0.16 + 0.03);
    });
  }

  public playSnowmanAppear(): void {
    const notes = [587.33, 739.99, 880.0, 1174.66];
    notes.forEach((n, i) => this.playTone(n, 0.7, 'sine', 0.08, i * 0.09));
  }

  public playSnowfallSparkle(): void {
    const notes = [1318.5, 1567.98, 1760.0, 2093.0, 1975.53];
    notes.forEach((n, i) => this.playTone(n, 0.85, 'sine', 0.045, i * 0.07));
  }

  public playChaosDisperse(): void {
    const notes = [880, 659.25, 523.25, 392.0];
    notes.forEach((n, i) => this.playTone(n, 0.9, 'triangle', 0.07, i * 0.06, n * 0.65));
  }

  public playFormedReconstruct(): void {
    const notes = [392.0, 523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => this.playTone(n, 1.0, 'sine', 0.08, i * 0.07));
  }

  public playFireworkBurst(): void {
    if (!this.enabled || !this.initContext() || !this.ctx || !this.masterGain) return;
    // Soft launch whistle + warm low pop + high sparkles
    this.playTone(340, 0.38, 'sine', 0.04, 0, 960);
    this.playTone(95, 0.45, 'triangle', 0.14, 0.36, 38);
    const sparkles = [1480, 1760, 2093, 2349, 2637];
    sparkles.forEach((f, i) => this.playTone(f, 0.55, 'sine', 0.04, 0.4 + i * 0.045));
  }

  public playRibbonGlow(): void {
    const notes = [440, 554.37, 659.25, 880, 1108.73];
    notes.forEach((n, i) => this.playTone(n, 1.4, 'sine', 0.07, i * 0.11));
  }

  public playGiftsAppear(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((n, i) => this.playTone(n, 0.9, 'triangle', 0.075, i * 0.08));
  }

  public playPhotoSummon(): void {
    if (!this.enabled || !this.initContext() || !this.ctx || !this.masterGain) return;
    // Delicate Polaroid shutter click + warm crystalline chime
    const now = this.ctx.currentTime;
    const bufferSize = this.ctx.sampleRate * 0.035;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.25));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2600;
    const clickGain = this.ctx.createGain();
    clickGain.gain.value = 0.18;
    noise.connect(filter);
    filter.connect(clickGain);
    clickGain.connect(this.masterGain);
    noise.start(now);

    this.playTone(783.99, 0.9, 'sine', 0.07, 0.06);
    this.playTone(1174.66, 1.1, 'sine', 0.06, 0.14);
  }

  public dispose(): void {
    this.stopAmbientLoop();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

export const soundEngine = new LuminaSoundEngine();
