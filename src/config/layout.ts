export const BASE_GAME_WIDTH = 960;
export const GAME_HEIGHT = 540;
export const MAX_GAME_WIDTH = 1440;

let currentGameWidth = BASE_GAME_WIDTH;

export function getGameWidth(): number {
  return currentGameWidth;
}

export function setGameWidth(width: number): void {
  currentGameWidth = width;
}

/**
 * 横屏动态宽度策略（WEB_TECH_SPEC 2.1）：
 * - 超宽屏手机（aspect > 16/9）：锁定高度 540，宽度扩展至 [960, 1440]
 * - 16:9 / 4:3 / 折叠屏内屏 / 方屏（aspect <= 16/9）：宽度锁定 960
 */
export function computeResponsiveWidth(viewportWidth: number, viewportHeight: number): number {
  if (viewportWidth <= 0 || viewportHeight <= 0) {
    return BASE_GAME_WIDTH;
  }
  const aspect = viewportWidth / viewportHeight;
  if (aspect > BASE_GAME_WIDTH / GAME_HEIGHT) {
    return Math.min(MAX_GAME_WIDTH, Math.max(BASE_GAME_WIDTH, Math.round(GAME_HEIGHT * aspect)));
  }
  return BASE_GAME_WIDTH;
}

export interface SafeAreaInsets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

function parsePx(value: string): number {
  const n = Number.parseFloat(value);
  return Number.isFinite(n) ? n : 0;
}

/**
 * 读取 CSS 安全区变量并换算为逻辑像素（WEB_TECH_SPEC 4）。
 */
export function getSafeAreaInsets(canvas?: HTMLCanvasElement | null): SafeAreaInsets {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { top: 0, bottom: 0, left: 0, right: 0 };
  }
  const style = getComputedStyle(document.documentElement);
  const topPx = parsePx(style.getPropertyValue('--sat'));
  const bottomPx = parsePx(style.getPropertyValue('--sab'));
  const leftPx = parsePx(style.getPropertyValue('--sal'));
  const rightPx = parsePx(style.getPropertyValue('--sar'));

  const scaleX = canvas && canvas.clientWidth > 0 ? getGameWidth() / canvas.clientWidth : 1;
  const scaleY = canvas && canvas.clientHeight > 0 ? GAME_HEIGHT / canvas.clientHeight : 1;

  return {
    top: Math.round(topPx * scaleY),
    bottom: Math.round(bottomPx * scaleY),
    left: Math.round(leftPx * scaleX),
    right: Math.round(rightPx * scaleX),
  };
}
