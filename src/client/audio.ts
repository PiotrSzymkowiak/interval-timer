interface ToneOptions {
  frequency: number;
  peakGain: number;
  duration: number;
  startOffset?: number;
}

export class SoundPlayer {
  private audioContext: AudioContext | null = null;
  private isEnabled: () => boolean;

  constructor(isEnabled: () => boolean) {
    this.isEnabled = isEnabled;
  }

  unlock(): void {
    if (!this.audioContext) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.audioContext = new AudioCtx();
      }
    }
    if (this.audioContext && this.audioContext.state === 'suspended') {
      this.audioContext.resume().catch(() => {});
    }
  }

  private scheduleTone({ frequency, peakGain, duration, startOffset = 0 }: ToneOptions): void {
    if (!this.isEnabled()) return;
    this.unlock();
    if (!this.audioContext) return;

    const now = this.audioContext.currentTime + startOffset;
    const safeGain = Math.min(1.0, Math.max(0.01, peakGain));
    const oscillator = this.audioContext.createOscillator();
    const gainNode = this.audioContext.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(this.audioContext.destination);

    oscillator.frequency.setValueAtTime(frequency, now);
    gainNode.gain.setValueAtTime(0.0001, now);
    gainNode.gain.linearRampToValueAtTime(safeGain, now + 0.015);
    gainNode.gain.exponentialRampToValueAtTime(0.001, now + duration);

    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
  }

  playBeep(): void {
    this.scheduleTone({ frequency: 1000, peakGain: 0.85, duration: 0.25 });
  }

  playGong(): void {
    this.scheduleTone({ frequency: 250, peakGain: 0.85, duration: 2.5 });
  }

  playCompletionDoubleBeep(): void {
    this.scheduleTone({ frequency: 1000, peakGain: 0.85, duration: 0.22, startOffset: 0 });
    this.scheduleTone({ frequency: 1200, peakGain: 0.85, duration: 0.35, startOffset: 0.32 });
  }
}
