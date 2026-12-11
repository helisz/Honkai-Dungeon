import Phaser from 'phaser';
import { GAME_HEIGHT } from '../config/layout';
import { createCrispText } from '../config/render';
import { ElementType } from '../core/config/schema';
import { audioManager } from '../services/AudioManager';

export const PALETTE = {
  bg: 0x11161f,
  bgMid: 0x19212e,
  panel: 0x141a24,
  panelDark: 0x0e131b,
  panelLight: 0x222c3c,
  panelElevated: 0x2a3648,
  jade: 0x25746e,
  jadeHover: 0x31948c,
  jadeDark: 0x184e4a,
  gold: 0xc9a66b,
  goldBright: 0xeed296,
  goldDark: 0x7c5f32,
  goldHex: '#E6C78A',
  goldBrightHex: '#FFF0C2',
  jadeHex: '#4CE0D2',
  frost: 0x6ed6ff,
  frostHex: '#7CE0FF',
  textHex: '#F3F5F8',
  mutedHex: '#9BA8BC',
  danger: 0xb84242,
  dangerHover: 0xd45252,
  dangerHex: '#FF7B7B',
  hpGreen: 0x3eb87f,
  hpRed: 0xd94e4e,
  shieldWhite: 0xeaf4ff,
  disabled: 0x353d4c,
  ironBorder: 0x435166,
};

export const ELEMENT_COLORS: Record<ElementType, number> = {
  physical: 0xd4cbb8,
  ice: 0x6ed6ff,
  wind: 0x4cd9a0,
};

export const ELEMENT_LABELS: Record<ElementType, string> = {
  physical: '物理',
  ice: '冰',
  wind: '风',
};

export const PATH_LABELS: Record<string, string> = {
  destruction: '毁灭',
  preservation: '存护',
  hunt: '巡猎',
  abundance: '丰饶',
};

export const STATUS_LABELS: Record<string, string> = {
  shield: '盾',
  taunt: '嘲',
  slow: '缓',
  atk_down: '弱',
  bleed: '血',
  frozen: '冻',
  stun: '晕',
  resilience: '韧',
  sealed: '封',
  counter: '反',
  dmg_reduction: '减',
  crit_dmg_up: '暴',
};

const SKILL_ICON_ROW: Record<string, number> = {
  trailblazer: 0,
  march7th: 1,
  danheng: 2,
  natasha: 3,
};

/** 对应 docs/ART_PROMPTS_READY.md 12.1 节 5×4 雪碧图帧号（0~19） */
export function getSkillIconFrame(charId: string, slot: number): number | null {
  const row = SKILL_ICON_ROW[charId];
  if (row === undefined || slot < 1 || slot > 5) return null;
  return row * 5 + (slot - 1);
}

/** 构造切角矩形顶点（雅利洛-VI 铁艺黄铜硬朗风格） */
function chamferPoints(x: number, y: number, w: number, h: number, cut: number): Phaser.Geom.Point[] {
  const c = Math.max(0, Math.min(cut, w / 3, h / 3));
  return [
    new Phaser.Geom.Point(x + c, y),
    new Phaser.Geom.Point(x + w - c, y),
    new Phaser.Geom.Point(x + w, y + c),
    new Phaser.Geom.Point(x + w, y + h - c),
    new Phaser.Geom.Point(x + w - c, y + h),
    new Phaser.Geom.Point(x + c, y + h),
    new Phaser.Geom.Point(x, y + h - c),
    new Phaser.Geom.Point(x, y + c),
  ];
}

function shiftColor(hex: number, factor: number): number {
  const r = Math.max(0, Math.min(255, Math.round(((hex >> 16) & 0xff) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(((hex >> 8) & 0xff) * factor)));
  const b = Math.max(0, Math.min(255, Math.round((hex & 0xff) * factor)));
  return (r << 16) | (g << 8) | b;
}

/**
 * 统一非战斗页面实景背景 + 寒潮暗角渐晕
 */
export function drawSceneBackdrop(
  scene: Phaser.Scene,
  width: number,
  bgKey = 'bg_camp',
  dimAlpha = 0.62,
): void {
  if (scene.textures.exists(bgKey)) {
    const bgImg = scene.add.image(width / 2, GAME_HEIGHT / 2, bgKey);
    const scale = Math.max(width / bgImg.width, GAME_HEIGHT / bgImg.height);
    bgImg.setScale(scale);
  } else {
    const bg = scene.add.graphics();
    bg.fillGradientStyle(0x161d29, 0x161d29, 0x0e131b, 0x16242b, 1);
    bg.fillRect(0, 0, width, GAME_HEIGHT);
  }

  // 主暗角层 + 顶部/底部渐变压暗，确保 UI 与背景自然融合且高可读
  const overlay = scene.add.graphics();
  overlay.fillStyle(0x0c111a, dimAlpha);
  overlay.fillRect(0, 0, width, GAME_HEIGHT);
  overlay.fillGradientStyle(0x070a10, 0x070a10, 0x070a10, 0x070a10, 0.55, 0.55, 0, 0);
  overlay.fillRect(0, 0, width, 96);
  overlay.fillGradientStyle(0x070a10, 0x070a10, 0x070a10, 0x070a10, 0, 0, 0.55, 0.55);
  overlay.fillRect(0, GAME_HEIGHT - 84, width, 84);
}

/**
 * 统一通栏顶部导航条（锻铁深底 + 黄铜底线 + 返回按钮 + 右侧胶囊资源）
 */
export function drawTopBar(
  scene: Phaser.Scene,
  opts: {
    width: number;
    safeLeft: number;
    safeRight: number;
    title: string;
    subtitle?: string;
    onBack?: () => void;
    badges?: Array<{ label: string; value: string; accent?: number; valueColor?: string }>;
  },
): void {
  const { width, safeLeft, safeRight, title, subtitle, onBack, badges } = opts;
  const barH = 54;

  const g = scene.add.graphics().setDepth(45);
  g.fillGradientStyle(0x0d121b, 0x0d121b, 0x161f2d, 0x161f2d, 0.96, 0.96, 0.92, 0.92);
  g.fillRect(0, 0, width, barH);
  // 底部黄铜主线 + 细微高光
  g.lineStyle(2, PALETTE.gold, 0.82);
  g.lineBetween(0, barH, width, barH);
  g.lineStyle(1, PALETTE.frost, 0.25);
  g.lineBetween(0, barH - 3, width, barH - 3);

  let titleX = safeLeft + 68;
  if (onBack) {
    createButton(scene, {
      x: safeLeft + 108,
      y: Math.round(barH / 2),
      width: 84,
      height: 32,
      label: '← 返回',
      fontSize: '12px',
      fillColor: PALETTE.panelLight,
      strokeColor: PALETTE.gold,
      onClick: onBack,
    }).setDepth(50);
    titleX = safeLeft + 162;
  }

  createCrispText(scene, titleX, subtitle ? 19 : Math.round(barH / 2), title, {
    fontSize: '18px',
    fontStyle: 'bold',
    color: PALETTE.goldHex,
    stroke: '#090D14',
    strokeThickness: 3,
  })
    .setOrigin(0, 0.5)
    .setDepth(50);

  if (subtitle) {
    createCrispText(scene, titleX, 39, subtitle, {
      fontSize: '11px',
      color: PALETTE.mutedHex,
    })
      .setOrigin(0, 0.5)
      .setDepth(50);
  }

  if (badges && badges.length > 0) {
    let rightCursor = width - safeRight - 14;
    for (let i = badges.length - 1; i >= 0; i--) {
      const b = badges[i];
      const text = `${b.label} ${b.value}`;
      const pillW = Math.max(88, text.length * 10 + 24);
      const pillX = rightCursor - pillW;
      const pillY = 12;
      const pillH = 30;
      const accent = b.accent ?? PALETTE.gold;

      const pg = scene.add.graphics().setDepth(48);
      const pts = chamferPoints(pillX, pillY, pillW, pillH, 5);
      pg.fillStyle(0x0c1119, 0.92);
      pg.fillPoints(pts, true);
      pg.lineStyle(1.5, accent, 0.8);
      pg.strokePoints(pts, true, true);
      // 左侧菱形小徽记
      pg.fillStyle(accent, 1);
      pg.fillPoints(
        [
          new Phaser.Geom.Point(pillX + 11, pillY + pillH / 2 - 4),
          new Phaser.Geom.Point(pillX + 15, pillY + pillH / 2),
          new Phaser.Geom.Point(pillX + 11, pillY + pillH / 2 + 4),
          new Phaser.Geom.Point(pillX + 7, pillY + pillH / 2),
        ],
        true,
      );

      createCrispText(scene, pillX + 21, pillY + pillH / 2, b.label, {
        fontSize: '11px',
        color: PALETTE.mutedHex,
      })
        .setOrigin(0, 0.5)
        .setDepth(50);

      createCrispText(scene, pillX + pillW - 10, pillY + pillH / 2, b.value, {
        fontSize: '13px',
        fontStyle: 'bold',
        color: b.valueColor ?? PALETTE.goldBrightHex,
      })
        .setOrigin(1, 0.5)
        .setDepth(50);

      rightCursor = pillX - 8;
    }
  }
}

/** 黄铜菱形分隔线 */
export function drawDivider(
  scene: Phaser.Scene,
  x: number,
  y: number,
  width: number,
  color = PALETTE.gold,
  alpha = 0.55,
): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  const midX = Math.round(x + width / 2);
  const ry = Math.round(y);
  g.lineStyle(1, color, alpha);
  g.lineBetween(Math.round(x), ry, midX - 8, ry);
  g.lineBetween(midX + 8, ry, Math.round(x + width), ry);
  g.fillStyle(color, Math.min(1, alpha + 0.25));
  g.fillPoints(
    [
      new Phaser.Geom.Point(midX, ry - 4),
      new Phaser.Geom.Point(midX + 5, ry),
      new Phaser.Geom.Point(midX, ry + 4),
      new Phaser.Geom.Point(midX - 5, ry),
    ],
    true,
  );
  return g;
}

export interface ButtonOptions {
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  fontSize?: string;
  fillColor?: number;
  strokeColor?: number;
  textColor?: string;
  disabled?: boolean;
  onClick?: () => void;
  /** 触屏长按（≥ 350ms）回调：触发后松手不再触发 onClick */
  onLongPress?: () => void;
  onLongPressEnd?: () => void;
}

export function createButton(scene: Phaser.Scene, opts: ButtonOptions): Phaser.GameObjects.Container {
  const container = scene.add.container(Math.round(opts.x), Math.round(opts.y));
  const w = Math.round(opts.width);
  const h = Math.round(opts.height);
  const cut = Math.min(7, Math.max(4, Math.floor(h * 0.16)));

  const baseFill = opts.disabled ? PALETTE.disabled : (opts.fillColor ?? PALETTE.jade);
  const hoverFill = opts.disabled
    ? PALETTE.disabled
    : baseFill === PALETTE.jade
      ? PALETTE.jadeHover
      : shiftColor(baseFill, 1.2);
  const stroke = opts.disabled ? 0x4b5566 : (opts.strokeColor ?? PALETTE.gold);

  const bg = scene.add.graphics();
  const drawBg = (color: number, isHover = false) => {
    bg.clear();
    const lx = -w / 2;
    const ty = -h / 2;

    // 外阴影
    if (!opts.disabled) {
      bg.fillStyle(0x05080e, 0.52);
      bg.fillPoints(chamferPoints(lx + 1, ty + 3, w, h, cut), true);
    }

    // 主体切角填充 + 下半部金属深色斜切质感
    const topColor = shiftColor(color, 1.12);
    const botColor = shiftColor(color, 0.78);
    bg.fillStyle(topColor, 0.98);
    bg.fillPoints(chamferPoints(lx, ty, w, h, cut), true);

    bg.fillStyle(botColor, 0.62);
    bg.fillPoints(
      [
        new Phaser.Geom.Point(lx + 1, 0),
        new Phaser.Geom.Point(lx + w - 1, 0),
        new Phaser.Geom.Point(lx + w - 1, ty + h - cut),
        new Phaser.Geom.Point(lx + w - cut, ty + h - 1),
        new Phaser.Geom.Point(lx + cut, ty + h - 1),
        new Phaser.Geom.Point(lx + 1, ty + h - cut),
      ],
      true,
    );

    // 顶部细高光边
    if (!opts.disabled) {
      bg.lineStyle(1, 0xffffff, isHover ? 0.36 : 0.2);
      bg.lineBetween(lx + cut + 1, ty + 2, lx + w - cut - 1, ty + 2);
    }

    // 主外框
    bg.lineStyle(isHover ? 2.2 : 1.8, isHover ? PALETTE.goldBright : stroke, opts.disabled ? 0.65 : 0.96);
    bg.strokePoints(chamferPoints(lx, ty, w, h, cut), true, true);

    // 按钮内侧微妙角标点缀（宽度足够时）
    if (!opts.disabled && w >= 90 && h >= 32) {
      const tick = 5;
      bg.lineStyle(1.2, isHover ? PALETTE.goldBright : stroke, 0.65);
      bg.lineBetween(lx + 5, ty + h / 2 - tick, lx + 5, ty + h / 2 + tick);
      bg.lineBetween(lx + w - 5, ty + h / 2 - tick, lx + w - 5, ty + h / 2 + tick);
    }
  };
  drawBg(baseFill, false);

  const txt = createCrispText(scene, 0, 0, opts.label, {
    fontSize: opts.fontSize ?? '14px',
    fontStyle: 'bold',
    color: opts.disabled ? '#7F8A9C' : (opts.textColor ?? PALETTE.textHex),
    stroke: opts.disabled ? undefined : '#0A0E16',
    strokeThickness: opts.disabled ? 0 : 2,
    align: 'center',
  }).setOrigin(0.5);

  container.add([bg, txt]);
  container.setSize(w, h);

  if (opts.onLongPress || (!opts.disabled && opts.onClick)) {
    container.setInteractive({ useHandCursor: !opts.disabled });
    let pressTimer: Phaser.Time.TimerEvent | undefined;
    let longPressTriggered = false;

    const clearTimer = () => {
      if (pressTimer) {
        pressTimer.remove(false);
        pressTimer = undefined;
      }
    };

    if (!opts.disabled) {
      container.on('pointerover', () => {
        drawBg(hoverFill, true);
      });
      container.on('pointerout', () => {
        container.setScale(1);
        drawBg(baseFill, false);
        clearTimer();
        if (longPressTriggered) {
          longPressTriggered = false;
          opts.onLongPressEnd?.();
        }
      });
    } else {
      container.on('pointerout', () => {
        clearTimer();
        if (longPressTriggered) {
          longPressTriggered = false;
          opts.onLongPressEnd?.();
        }
      });
    }

    container.on('pointerdown', () => {
      longPressTriggered = false;
      if (!opts.disabled) {
        container.setScale(0.97);
      }
      if (opts.onLongPress) {
        pressTimer = scene.time.delayedCall(350, () => {
          longPressTriggered = true;
          container.setScale(1);
          opts.onLongPress?.();
        });
      } else if (!opts.disabled && opts.onClick) {
        audioManager.play('click');
        opts.onClick();
      }
    });

    container.on('pointerup', () => {
      container.setScale(1);
      clearTimer();
      if (longPressTriggered) {
        longPressTriggered = false;
        opts.onLongPressEnd?.();
        return;
      }
      if (opts.onLongPress && !opts.disabled && opts.onClick) {
        audioManager.play('click');
        opts.onClick();
      }
    });
  }

  return container;
}

/**
 * 雅利洛-VI 锻铁切角战术面板（带外阴影、深铁渐变、内高光细框与四角黄铜角饰）
 */
export function drawPanel(
  scene: Phaser.Scene,
  x: number,
  y: number,
  width: number,
  height: number,
  strokeColor = PALETTE.gold,
  fillColor = PALETTE.panel,
  alpha = 0.94,
): Phaser.GameObjects.Graphics {
  const rx = Math.round(x);
  const ry = Math.round(y);
  const rw = Math.round(width);
  const rh = Math.round(height);
  const cut = Math.min(9, Math.max(4, Math.floor(Math.min(rw, rh) * 0.1)));

  const g = scene.add.graphics();

  // 外投影
  g.fillStyle(0x04070d, 0.55);
  g.fillPoints(chamferPoints(rx + 2, ry + 4, rw, rh, cut), true);

  // 主体深铁底色
  g.fillStyle(fillColor, alpha);
  g.fillPoints(chamferPoints(rx, ry, rw, rh, cut), true);

  // 上缘微亮斜光（模拟左上冷光源）
  g.fillStyle(0xffffff, 0.04);
  g.fillPoints(
    [
      new Phaser.Geom.Point(rx + cut, ry + 1),
      new Phaser.Geom.Point(rx + rw - cut, ry + 1),
      new Phaser.Geom.Point(rx + rw - 1, ry + cut),
      new Phaser.Geom.Point(rx + rw - 1, ry + Math.min(28, rh * 0.35)),
      new Phaser.Geom.Point(rx + 1, ry + Math.min(28, rh * 0.35)),
      new Phaser.Geom.Point(rx + 1, ry + cut),
    ],
    true,
  );

  // 外框线
  g.lineStyle(1.8, strokeColor, 0.88);
  g.strokePoints(chamferPoints(rx, ry, rw, rh, cut), true, true);

  // 内细线（双线铁艺精致感）
  if (rw >= 60 && rh >= 40) {
    g.lineStyle(1, strokeColor, 0.22);
    g.strokePoints(chamferPoints(rx + 3, ry + 3, rw - 6, rh - 6, Math.max(2, cut - 2)), true, true);
  }

  // 四角黄铜 L 型加固角饰（足够尺寸的面板显示）
  if (rw >= 110 && rh >= 56) {
    const bLen = Math.min(14, Math.floor(Math.min(rw, rh) * 0.16));
    g.lineStyle(2.4, strokeColor, 1);
    // 左上
    g.lineBetween(rx + cut, ry, rx + cut + bLen, ry);
    g.lineBetween(rx, ry + cut, rx, ry + cut + bLen);
    // 右上
    g.lineBetween(rx + rw - cut, ry, rx + rw - cut - bLen, ry);
    g.lineBetween(rx + rw, ry + cut, rx + rw, ry + cut + bLen);
    // 左下
    g.lineBetween(rx + cut, ry + rh, rx + cut + bLen, ry + rh);
    g.lineBetween(rx, ry + rh - cut, rx, ry + rh - cut - bLen);
    // 右下
    g.lineBetween(rx + rw - cut, ry + rh, rx + rw - cut - bLen, ry + rh);
    g.lineBetween(rx + rw, ry + rh - cut, rx + rw, ry + rh - cut - bLen);
  }

  return g;
}

/**
 * 绘制 4-3-2-1 站位圆点提示（从左到右对应 4, 3, 2, 1 号位）。
 */
export function drawRankDots(
  scene: Phaser.Scene,
  centerX: number,
  y: number,
  activeRanks: number[],
  activeColor = PALETTE.goldBright,
): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  const order = [4, 3, 2, 1];
  const spacing = 12;
  const startX = centerX - ((order.length - 1) * spacing) / 2;
  order.forEach((rank, idx) => {
    const cx = Math.round(startX + idx * spacing);
    const cy = Math.round(y);
    const active = activeRanks.includes(rank);
    if (active) {
      g.fillStyle(activeColor, 0.25);
      g.fillCircle(cx, cy, 5.5);
      g.fillStyle(activeColor, 1);
      g.fillCircle(cx, cy, 3.6);
    } else {
      g.fillStyle(0x2d3544, 1);
      g.fillCircle(cx, cy, 3);
      g.lineStyle(1, 0x556075, 0.7);
      g.strokeCircle(cx, cy, 3);
    }
  });
  return g;
}
