/**
 * 移动端 WebAudio 管理器（WEB_TECH_SPEC 7.4）：
 * - 首次 pointerdown 时解锁 AudioContext
 * - 高频音效 40~60ms 冷却节流，避免 iOS Safari 破音与卡顿
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private lastPlayedAt = new Map<string, number>();
  private readonly throttleMs = 50;

  unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
  }

  canPlaySfx(key: string): boolean {
    const now = performance.now();
    const prev = this.lastPlayedAt.get(key) ?? 0;
    if (now - prev < this.throttleMs) {
      return false;
    }
    this.lastPlayedAt.set(key, now);
    return true;
  }
}

export const audioManager = new AudioManager();
