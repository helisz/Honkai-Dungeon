export type SfxKind =
  | 'click'
  | 'hit'
  | 'crit'
  | 'heal'
  | 'shield'
  | 'break'
  | 'ultimate'
  | 'victory'
  | 'defeat';

/**
 * 移动端 WebAudio 合成音效管理器（WEB_TECH_SPEC 7.4）：
 * - 首次 pointerdown 时解锁 AudioContext
 * - 纯程序化合成轻量战斗音效（零流量消耗、离线可用）
 * - 高频音效 50ms 冷却节流，防止 iOS Safari 破音或卡顿
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private lastPlayedAt = new Map<string, number>();
  private readonly throttleMs = 50;
  private sfxVolume = 0.7;

  setSfxVolume(vol: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, vol));
  }

  getSfxVolume(): number {
    return this.sfxVolume;
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
  }

  canPlaySfx(key: string): boolean {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const prev = this.lastPlayedAt.get(key) ?? 0;
    if (now - prev < this.throttleMs) {
      return false;
    }
    this.lastPlayedAt.set(key, now);
    return true;
  }

  play(kind: SfxKind): void {
    if (this.sfxVolume <= 0.01) return;
    if (!this.canPlaySfx(kind)) return;
    if (!this.ctx) {
      this.unlock();
    }
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const gainScale = this.sfxVolume * 0.22;

    switch (kind) {
      case 'click':
        this.tone(ctx, 'triangle', 520, 680, now, 0.055, gainScale * 0.6);
        break;
      case 'hit':
        this.tone(ctx, 'sawtooth', 190, 75, now, 0.09, gainScale);
        break;
      case 'crit':
        this.tone(ctx, 'sawtooth', 320, 90, now, 0.14, gainScale * 1.25);
        this.tone(ctx, 'square', 640, 220, now + 0.02, 0.11, gainScale * 0.7);
        break;
      case 'heal':
        this.tone(ctx, 'sine', 440, 660, now, 0.14, gainScale * 0.8);
        this.tone(ctx, 'sine', 660, 880, now + 0.08, 0.16, gainScale * 0.7);
        break;
      case 'shield':
        this.tone(ctx, 'triangle', 740, 980, now, 0.12, gainScale * 0.8);
        break;
      case 'break':
        this.tone(ctx, 'sawtooth', 140, 48, now, 0.24, gainScale * 1.35);
        this.tone(ctx, 'triangle', 880, 440, now + 0.04, 0.22, gainScale * 0.9);
        break;
      case 'ultimate':
        this.tone(ctx, 'sine', 260, 780, now, 0.22, gainScale);
        this.tone(ctx, 'triangle', 520, 1040, now + 0.1, 0.24, gainScale * 0.9);
        break;
      case 'victory':
        this.tone(ctx, 'triangle', 523, 523, now, 0.12, gainScale);
        this.tone(ctx, 'triangle', 659, 659, now + 0.12, 0.12, gainScale);
        this.tone(ctx, 'triangle', 784, 784, now + 0.24, 0.24, gainScale);
        break;
      case 'defeat':
        this.tone(ctx, 'sawtooth', 260, 190, now, 0.18, gainScale * 0.8);
        this.tone(ctx, 'sawtooth', 180, 110, now + 0.18, 0.28, gainScale * 0.8);
        break;
    }
  }

  private tone(
    ctx: AudioContext,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    startTime: number,
    duration: number,
    peakGain: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
    }
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }
}

export const audioManager = new AudioManager();
