import Phaser from 'phaser';
import { createCrispText } from '../config/render';
import { ElementType } from '../core/config/schema';
import { audioManager } from '../services/AudioManager';

export const PALETTE = {
  bg: 0x2b303a,
  panel: 0x1e232c,
  panelLight: 0x353c4a,
  jade: 0x2a7b76,
  jadeHover: 0x369791,
  gold: 0xc9a66b,
  goldHex: '#C9A66B',
  jadeHex: '#3AC2B8',
  textHex: '#F0F2F5',
  mutedHex: '#9BA6B8',
  danger: 0xc94a4a,
  dangerHex: '#F06A6A',
  hpGreen: 0x43b581,
  hpRed: 0xd9534f,
  shieldWhite: 0xeaf2ff,
  disabled: 0x454c59,
};

export const ELEMENT_COLORS: Record<ElementType, number> = {
  physical: 0xc9c2b2,
  ice: 0x5cc4f0,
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
  const fill = opts.disabled ? PALETTE.disabled : (opts.fillColor ?? PALETTE.jade);
  const stroke = opts.disabled ? 0x5d6575 : (opts.strokeColor ?? PALETTE.gold);

  const bg = scene.add.graphics();
  const drawBg = (color: number) => {
    bg.clear();
    bg.fillStyle(color, 0.96);
    bg.fillRoundedRect(-opts.width / 2, -opts.height / 2, opts.width, opts.height, 8);
    bg.lineStyle(2, stroke, 1);
    bg.strokeRoundedRect(-opts.width / 2, -opts.height / 2, opts.width, opts.height, 8);
  };
  drawBg(fill);

  const txt = createCrispText(scene, 0, 0, opts.label, {
    fontSize: opts.fontSize ?? '15px',
    fontStyle: 'bold',
    color: opts.disabled ? '#8892A0' : (opts.textColor ?? PALETTE.textHex),
    align: 'center',
  }).setOrigin(0.5);

  container.add([bg, txt]);
  container.setSize(opts.width, opts.height);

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
      container.on('pointerover', () => drawBg(PALETTE.jadeHover));
      container.on('pointerout', () => {
        drawBg(fill);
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
      if (opts.onLongPress) {
        pressTimer = scene.time.delayedCall(350, () => {
          longPressTriggered = true;
          opts.onLongPress?.();
        });
      } else if (!opts.disabled && opts.onClick) {
        audioManager.play('click');
        opts.onClick();
      }
    });

    container.on('pointerup', () => {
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

export function drawPanel(
  scene: Phaser.Scene,
  x: number,
  y: number,
  width: number,
  height: number,
  strokeColor = PALETTE.gold,
  fillColor = PALETTE.panel,
  alpha = 0.92,
): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  g.fillStyle(fillColor, alpha);
  g.fillRoundedRect(Math.round(x), Math.round(y), Math.round(width), Math.round(height), 10);
  g.lineStyle(2, strokeColor, 0.85);
  g.strokeRoundedRect(Math.round(x), Math.round(y), Math.round(width), Math.round(height), 10);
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
  activeColor = PALETTE.gold,
): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  const order = [4, 3, 2, 1];
  const spacing = 12;
  const startX = centerX - ((order.length - 1) * spacing) / 2;
  order.forEach((rank, idx) => {
    const cx = Math.round(startX + idx * spacing);
    const active = activeRanks.includes(rank);
    g.fillStyle(active ? activeColor : 0x454c59, 1);
    g.fillCircle(cx, Math.round(y), active ? 4 : 3);
  });
  return g;
}
