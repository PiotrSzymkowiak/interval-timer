export class WakeLockController {
  private sentinel: WakeLockSentinel | null = null;

  async request(): Promise<void> {
    if (!('wakeLock' in navigator) || this.sentinel) return;
    try {
      this.sentinel = await navigator.wakeLock.request('screen');
      this.sentinel.addEventListener('release', () => {
        this.sentinel = null;
      });
    } catch {
      // Ignore wake lock rejection (e.g. low battery or unsupported policy)
    }
  }

  async release(): Promise<void> {
    if (!this.sentinel) return;
    try {
      await this.sentinel.release();
    } catch {
      // Ignore release errors
    } finally {
      this.sentinel = null;
    }
  }
}
