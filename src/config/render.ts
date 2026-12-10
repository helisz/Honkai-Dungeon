import Phaser from 'phaser';
import { GAME_HEIGHT, getGameWidth } from './layout';

export function getRenderDpr(): number {
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  return Math.min(dpr, 2);
}

export function getUiTextResolution(): number {
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  return Math.min(dpr, 3);
}

export const RENDER_DPR = getRenderDpr();
export const UI_TEXT_RESOLUTION = getUiTextResolution();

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
