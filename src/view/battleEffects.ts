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
    y: target.y - 4,
    duration: 1400 + (phaseIndex % 4) * 140,
    ease: 'Sine.easeInOut',
    yoyo: true,
    repeat: -1,
    delay: (phaseIndex % 4) * 180,
  });
}

/** 受击震动（更明显，持续约 280ms） */
export function playHitShake(
  scene: Phaser.Scene,
  target: Phaser.GameObjects.Container,
  isCrit: boolean,
): void {
  const origX = target.x;
  const amp = isCrit ? 12 : 8;
  scene.tweens.add({
    targets: target,
    x: origX + amp,
    duration: 55,
    yoyo: true,
    repeat: isCrit ? 4 : 3,
    onComplete: () => {
      if (target.active) target.x = origX;
    },
  });
}

/** 攻击者进出冲刺演出（前冲 200ms -> 定格 180ms -> 回位 240ms，清晰可见） */
export function playAttackLunge(
  scene: Phaser.Scene,
  target: Phaser.GameObjects.Container,
  isPlayer: boolean,
): void {
  const origX = target.x;
  const dx = isPlayer ? 68 : -68;
  target.setDepth(40);
  scene.tweens.add({
    targets: target,
    x: origX + dx,
    duration: 200,
    ease: 'Cubic.easeOut',
    hold: 180,
    yoyo: true,
    completeDelay: 0,
    onComplete: () => {
      if (target.active) {
        target.x = origX;
        target.setDepth(10);
      }
    },
  });
}

/** 攻击时镜头略微放大并向执行角色轻微推进，随后平滑回正 */
export function playActionCameraFocus(
  scene: Phaser.Scene,
  focusX: number,
  focusY: number,
  isUltimate = false,
): void {
  const cam = scene.cameras.main;
  const baseZoom = getRenderDpr();
  const centerX = getGameWidth() / 2;
  const centerY = GAME_HEIGHT / 2;

  const targetZoom = baseZoom * (isUltimate ? 1.11 : 1.07);
  // 轻微向行动角色靠近 28%，避免裁掉对方目标
  const panX = centerX + (focusX - centerX) * 0.28;
  const panY = centerY + (focusY - centerY) * 0.2;

  scene.tweens.killTweensOf(cam);
  const proxy = { t: 0 };
  scene.tweens.add({
    targets: proxy,
    t: 1,
    duration: 210,
    ease: 'Cubic.easeOut',
    hold: isUltimate ? 340 : 230,
    yoyo: true,
    onUpdate: () => {
      const k = proxy.t;
      cam.setZoom(baseZoom + (targetZoom - baseZoom) * k);
      cam.centerOn(centerX + (panX - centerX) * k, centerY + (panY - centerY) * k);
    },
    onComplete: () => {
      cam.setZoom(baseZoom);
      cam.centerOn(centerX, centerY);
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
    g.lineStyle(isCrit ? 5 : 3.5, color, 0.95);
    const r = isCrit ? 48 : 34;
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
    g.lineStyle(isCrit ? 5.5 : 4, color, 0.95);
    g.beginPath();
    g.arc(x, y, isCrit ? 48 : 34, -Math.PI * 0.75, Math.PI * 0.25);
    g.strokePath();
    g.beginPath();
    g.arc(x, y, isCrit ? 32 : 22, Math.PI * 0.25, Math.PI * 1.25);
    g.strokePath();
  } else {
    const r = isCrit ? 46 : 32;
    g.lineStyle(isCrit ? 5.5 : 4, color, 0.95);
    g.lineBetween(x - r, y - r, x + r, y + r);
    if (isCrit) {
      g.lineBetween(x + r, y - r, x - r, y + r);
    }
  }

  scene.tweens.add({
    targets: g,
    alpha: 0,
    scaleX: 1.3,
    scaleY: 1.3,
    duration: isCrit ? 460 : 360,
    ease: 'Cubic.easeOut',
    onComplete: () => g.destroy(),
  });
}

/** 终结技推近定格特写横幅 + 镜头放大与抖动 */
export function playUltimateBanner(
  scene: Phaser.Scene,
  casterName: string,
  skillName: string,
  element: ElementType,
): void {
  const w = getGameWidth();
  const cy = Math.round(GAME_HEIGHT * 0.4);
  const c = scene.add.container(0, 0).setDepth(95);

  const strip = scene.add.rectangle(w / 2, cy, w, 82, 0x0e1218, 0.88);
  const topLine = scene.add.rectangle(w / 2, cy - 41, w, 3, ELEMENT_COLORS[element], 0.95);
  const botLine = scene.add.rectangle(w / 2, cy + 41, w, 3, PALETTE.gold, 0.95);
  const title = createCrispText(scene, w / 2 - 50, cy, `★ ${casterName} · ${skillName} ★`, {
    fontSize: '28px',
    fontStyle: 'bold',
    color: PALETTE.goldHex,
    stroke: '#0D1016',
    strokeThickness: 5,
  }).setOrigin(0.5);

  c.add([strip, topLine, botLine, title]);
  scene.cameras.main.shake(220, 0.0045);

  scene.tweens.add({
    targets: title,
    x: w / 2,
    duration: 200,
    ease: 'Cubic.easeOut',
  });

  scene.tweens.add({
    targets: c,
    alpha: 0,
    delay: 680,
    duration: 280,
    onComplete: () => c.destroy(true),
  });
}
