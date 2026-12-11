import Phaser from 'phaser';
import { GAME_HEIGHT, getGameWidth } from './layout';

const MAX_RENDER_SCALE = 3;
let currentRenderScale = 1;

/**
 * 根据「实际显示尺寸 × devicePixelRatio」计算渲染倍率：
 * - 手机：CSS 尺寸小但 DPR 高 → 约 2~3x
 * - 桌面浏览器：DPR=1 但窗口很大（如 1920 宽）→ 约 2x，避免 960×540 画布被 CSS 拉伸导致模糊
 * 以 0.25 为步长量化，避免窗口微调时频繁重建画布。
 */
export function computeRenderScale(gameWidth = getGameWidth()): number {
  if (typeof window === 'undefined') return 1;
  const dpr = window.devicePixelRatio || 1;
  const vw = window.visualViewport?.width || window.innerWidth;
  const vh = window.visualViewport?.height || window.innerHeight;
  // Phaser.Scale.FIT：按宽高比适配后的实际 CSS 显示尺寸
  const displayH = Math.min(vh, (vw * GAME_HEIGHT) / gameWidth);
  const raw = (displayH * dpr) / GAME_HEIGHT;
  const quantized = Math.ceil(raw * 4) / 4;
  return Math.max(1, Math.min(MAX_RENDER_SCALE, quantized));
}

export function setRenderScale(scale: number): void {
  currentRenderScale = scale;
}

export function getRenderDpr(): number {
  return currentRenderScale;
}

export function getUiTextResolution(): number {
  // 文字纹理分辨率需与相机缩放一致，才能 1:1 映射到屏幕物理像素
  return Math.min(MAX_RENDER_SCALE, Math.ceil(currentRenderScale));
}

export function setupLogicalCamera(cam: Phaser.Cameras.Scene2D.Camera): void {
  const dpr = getRenderDpr();
  cam.setZoom(dpr);
  cam.centerOn(getGameWidth() / 2, GAME_HEIGHT / 2);
  cam.roundPixels = true;
}

export function toLogicalPoint(x: number, y: number): { x: number; y: number } {
  const dpr = getRenderDpr();
  return { x: x / dpr, y: y / dpr };
}

export function createCrispText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string | string[],
  style: Phaser.Types.GameObjects.Text.TextStyle = {},
): Phaser.GameObjects.Text {
  const obj = scene.add.text(Math.round(x), Math.round(y), text, {
    ...style,
    resolution: getUiTextResolution(),
  });
  obj.texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
  return obj;
}

export async function waitForFontsReady(fontSpecs: string[] = [], timeoutMs = 1800): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) {
    return;
  }
  const loadPromises = fontSpecs.map((spec) => document.fonts.load(spec).catch(() => []));
  const allReady = Promise.all([...loadPromises, document.fonts.ready]).then(() => undefined);
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, timeoutMs));
  await Promise.race([allReady, timeout]);
}
