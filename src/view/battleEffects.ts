import Phaser from 'phaser';
import { GAME_HEIGHT, getGameWidth } from '../config/layout';
import { createCrispText, getRenderDpr } from '../config/render';
import { ElementType } from '../core/config/schema';
import { ELEMENT_COLORS, PALETTE } from './uiHelpers';

/** 轻量化呼吸浮动动画（错峰相位） */
export function addBreathingTween(
  scene: Phaser.Scene,
  target: Phaser.GameObjects.GameObject & { y: number },
  phaseIndex: number,
): void {
  scene.tweens.add({
    targets: target,
    y: target.y - 3,
    duration: 1350 + (phaseIndex % 4) * 140,
    ease: 'Sine.easeInOut',
    yoyo: true,
    repeat: -1,
    delay: (phaseIndex % 4) * 180,
  });
}

/** 受击震动 + 闪光 */
export function playHitShake(
  scene: Phaser.Scene,
  target: Phaser.GameObjects.Container,
  isCrit: boolean,
): void {
  const origX = target.x;
  const amp = isCrit ? 9 : 5;
  scene.tweens.add({
    targets: target,
    x: origX + amp,
    duration: 42,
    yoyo: true,
    repeat: isCrit ? 3 : 2,
    onComplete: () => {
      target.x = origX;
    },
  });
}

/** 攻击者前冲演出 */
export function playAttackLunge(
  scene: Phaser.Scene,
  target: Phaser.GameObjects.Container,
  isPlayer: boolean,
): void {
  const origX = target.x;
  const dx = isPlayer ? 22 : -22;
  scene.tweens.add({
    targets: target,
    x: origX + dx,
    duration: 90,
    ease: 'Quad.easeOut',
    yoyo: true,
    onComplete: () => {
      target.x = origX;
    },
  });
}

/** 属性武器光效（物理斩击 / 冰晶爆发 / 风刃弧光） */
export function playWeaponVfx(
  scene: Phaser.Scene,
  x: number,
  y: number,
  element: ElementType,
  isCrit: boolean,
): void {
  const color = isCrit ? PALETTE.gold : ELEMENT_COLORS[element];
  const g = scene.add.graphics().setDepth(85);

  if (element === 'ice') {
    // 冰晶菱形放射
    g.lineStyle(isCrit ? 4 : 2.5, color, 0.95);
    const r = isCrit ? 34 : 24;
    g.strokePoints(
      [
        new Phaser.Geom.Point(x, y - r),
        new Phaser.Geom.Point(x + r * 0.7, y),
        new Phaser.Geom.Point(x, y + r),
        new Phaser.Geom.Point(x - r * 0.7, y),
      ],
      true,
      true,
    );
    g.lineBetween(x - r, y, x + r, y);
  } else if (element === 'wind') {
    // 风属性双弧斩击
    g.lineStyle(isCrit ? 4.5 : 3, color, 0.95);
    g.beginPath();
    g.arc(x, y, isCrit ? 34 : 24, -Math.PI * 0.75, Math.PI * 0.25);
    g.strokePath();
    g.beginPath();
    g.arc(x, y, isCrit ? 22 : 15, Math.PI * 0.25, Math.PI * 1.25);
    g.strokePath();
  } else {
    // 物理交叉斩击
    const r = isCrit ? 32 : 22;
    g.lineStyle(isCrit ? 4.5 : 3, color, 0.95);
    g.lineBetween(x - r, y - r, x + r, y + r);
    if (isCrit) {
      g.lineBetween(x + r, y - r, x - r, y + r);
    }
  }

  scene.tweens.add({
    targets: g,
    alpha: 0,
    scaleX: 1.25,
    scaleY: 1.25,
    duration: isCrit ? 340 : 240,
    ease: 'Cubic.easeOut',
    onComplete: () => g.destroy(),
  });
}

/** 终结技推近定格特写横幅 + 轻微镜头缩放与抖动 */
export function playUltimateBanner(
  scene: Phaser.Scene,
  casterName: string,
  skillName: string,
  element: ElementType,
): void {
  const w = getGameWidth();
  const cy = Math.round(GAME_HEIGHT * 0.42);
  const c = scene.add.container(0, 0).setDepth(95);

  const strip = scene.add.rectangle(w / 2, cy, w, 74, 0x0e1218, 0.88);
  const topLine = scene.add.rectangle(w / 2, cy - 37, w, 2.5, ELEMENT_COLORS[element], 0.95);
  const botLine = scene.add.rectangle(w / 2, cy + 37, w, 2.5, PALETTE.gold, 0.95);
  const title = createCrispText(scene, w / 2 - 40, cy, `★ ${casterName} · ${skillName} ★`, {
    fontSize: '24px',
    fontStyle: 'bold',
    color: PALETTE.goldHex,
    stroke: '#0D1016',
    strokeThickness: 4,
  }).setOrigin(0.5);

  c.add([strip, topLine, botLine, title]);

  // 镜头轻微推近定格 + 抖动
  const baseZoom = getRenderDpr();
  scene.cameras.main.shake(180, 0.004);
  scene.tweens.add({
    targets: scene.cameras.main,
    zoom: baseZoom * 1.045,
    duration: 140,
    yoyo: true,
    hold: 260,
    ease: 'Cubic.easeOut',
    onComplete: () => {
      scene.cameras.main.setZoom(baseZoom);
    },
  });

  scene.tweens.add({
    targets: title,
    x: w / 2,
    duration: 160,
    ease: 'Cubic.easeOut',
  });

  scene.tweens.add({
    targets: c,
    alpha: 0,
    delay: 520,
    duration: 240,
    onComplete: () => c.destroy(true),
  });
}
