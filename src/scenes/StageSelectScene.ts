import Phaser from 'phaser';
import { GAME_HEIGHT, getGameWidth, getSafeAreaInsets } from '../config/layout';
import { createCrispText, setupLogicalCamera } from '../config/render';
import { GameConfig, StageConfig } from '../core/config/schema';
import { SaveData, saveService } from '../services/SaveService';
import { createButton, drawPanel, PALETTE } from '../view/uiHelpers';

export class StageSelectScene extends Phaser.Scene {
  private selectedStageId = '1-1';
  private carriedItems: Record<string, number> = {};

  constructor() {
    super({ key: 'StageSelectScene' });
  }

  init(data?: { stageId?: string }): void {
    if (data?.stageId) {
      this.selectedStageId = data.stageId;
    }
    this.carriedItems = {};
  }

  create(): void {
    setupLogicalCamera(this.cameras.main);
    this.cameras.main.setBackgroundColor('#2B303A');
    this.renderUi();

    this.game.events.on('game:viewportResized', this.handleResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off('game:viewportResized', this.handleResize, this);
    });
  }

  private handleResize(): void {
    this.scene.restart({ stageId: this.selectedStageId });
  }

  private isStageUnlocked(stageIdx: number, cfg: GameConfig, save: SaveData): boolean {
    if (stageIdx === 0) return true;
    const prevStage = cfg.stages[stageIdx - 1];
    return save.clearedStages.includes(prevStage.id);
  }

  private getTotalCarried(): number {
    return Object.values(this.carriedItems).reduce((a, b) => a + b, 0);
  }

  private renderUi(): void {
    this.children.removeAll(true);
    const w = getGameWidth();
    const safe = getSafeAreaInsets(this.game.canvas);
    const cfg = this.registry.get('gameConfig') as GameConfig;
    const save = this.registry.get('saveData') as SaveData;

    // 顶栏
    drawPanel(this, safe.left + 12, 12, w - safe.left - safe.right - 24, 52, PALETTE.gold, PALETTE.panel);
    createButton(this, {
      x: safe.left + 72,
      y: 38,
      width: 96,
      height: 36,
      label: '← 返回',
      fillColor: PALETTE.panelLight,
      onClick: () => this.scene.start('MenuScene'),
    });
    createCrispText(this, safe.left + 140, 38, '贝洛伯格探索路线图（第一章）', {
      fontSize: '18px',
      fontStyle: 'bold',
      color: PALETTE.goldHex,
    }).setOrigin(0, 0.5);
    createCrispText(
      this,
      w - safe.right - 28,
      38,
      `信用点 ${save.credits}   |   星琼 ${save.stellarJade}   |   上限 Lv.${save.levelCap}`,
      { fontSize: '13px', color: PALETTE.textHex },
    ).setOrigin(1, 0.5);

    // 左侧 4 节点路线图
    const mapX = safe.left + 16;
    const mapW = Math.round((w - safe.left - safe.right) * 0.52);
    drawPanel(this, mapX, 76, mapW, GAME_HEIGHT - safe.bottom - 92, PALETTE.jade, PALETTE.panel, 0.9);

    const nodePositions = [
      { x: mapX + mapW * 0.22, y: 390 },
      { x: mapX + mapW * 0.42, y: 295 },
      { x: mapX + mapW * 0.62, y: 205 },
      { x: mapX + mapW * 0.80, y: 130 },
    ];

    // 路线连线
    const line = this.add.graphics();
    line.lineStyle(4, PALETTE.gold, 0.55);
    for (let i = 0; i < nodePositions.length - 1; i++) {
      line.lineBetween(
        nodePositions[i].x,
        nodePositions[i].y,
        nodePositions[i + 1].x,
        nodePositions[i + 1].y,
      );
    }

    cfg.stages.forEach((st, idx) => {
      const pos = nodePositions[idx];
      const unlocked = this.isStageUnlocked(idx, cfg, save);
      const cleared = save.clearedStages.includes(st.id);
      const selected = st.id === this.selectedStageId;

      createButton(this, {
        x: pos.x,
        y: pos.y,
        width: 146,
        height: 54,
        label: `${st.id}${cleared ? ' ✓' : ''}\n${st.name.replace(`${st.id} `, '')}`,
        fontSize: '13px',
        fillColor: selected ? PALETTE.jade : PALETTE.panelLight,
        strokeColor: selected ? PALETTE.gold : unlocked ? PALETTE.jade : 0x555e6d,
        disabled: !unlocked,
        onClick: () => {
          this.selectedStageId = st.id;
          this.renderUi();
        },
      });
    });

    // 右侧任务简报与道具携带
    const rightX = mapX + mapW + 14;
    const rightW = w - safe.right - rightX - 14;
    const stage: StageConfig =
      cfg.stages.find((s) => s.id === this.selectedStageId) ?? cfg.stages[0];
    const isCleared = save.clearedStages.includes(stage.id);

    drawPanel(this, rightX, 76, rightW, GAME_HEIGHT - safe.bottom - 92, PALETTE.gold, PALETTE.panel, 0.94);

    createCrispText(this, rightX + 18, 94, stage.name, {
      fontSize: '20px',
      fontStyle: 'bold',
      color: PALETTE.goldHex,
    });

    createCrispText(this, rightX + 18, 124, stage.opening_narration, {
      fontSize: '13px',
      color: PALETTE.textHex,
      wordWrap: { width: rightW - 36 },
      lineSpacing: 5,
    });

    const nodeSummary = stage.nodes
      .map((n) =>
        n.type === 'battle'
          ? '⚔'
          : n.type === 'elite'
            ? '☠'
            : n.type === 'chest'
              ? '✦'
              : n.type === 'rest'
                ? '⛺'
                : '♛',
      )
      .join(' → ');

    createCrispText(
      this,
      rightX + 18,
      196,
      `节点序列（${stage.nodes.length} 格）：${nodeSummary}\n` +
        `敌人参考等级：Lv.${stage.enemy_level}   |   首通解锁上限：Lv.${stage.unlock_level_cap}\n` +
        `${isCleared ? '重复通关奖励' : '首通奖励'}：${
          isCleared ? stage.repeat_rewards.stellar_jade : stage.first_clear_rewards.stellar_jade
        } 星琼 + ${
          isCleared ? stage.repeat_rewards.credits : stage.first_clear_rewards.credits
        } 信用点\n` +
        `装备掉落：${stage.drop_rarity_min}★~${stage.drop_rarity_max}★ 光锥 / ${stage.drop_relic_slots.join(', ')}`,
      {
        fontSize: '12px',
        color: PALETTE.mutedHex,
        lineSpacing: 6,
      },
    );

    // 携带道具区（最多 4 个）
    const totalCarried = this.getTotalCarried();
    createCrispText(
      this,
      rightX + 18,
      292,
      `出征携带道具（${totalCarried} / ${cfg.game_info.max_items_carried}）：`,
      { fontSize: '13px', color: PALETTE.jadeHex, fontStyle: 'bold' },
    );

    cfg.items.forEach((item, idx) => {
      const owned = save.items[item.id] ?? 0;
      const picked = this.carriedItems[item.id] ?? 0;
      const rowY = 326 + idx * 34;
      createCrispText(
        this,
        rightX + 18,
        rowY,
        `${item.name}（背包 ${owned}）`,
        { fontSize: '13px', color: PALETTE.textHex },
      ).setOrigin(0, 0.5);

      createButton(this, {
        x: rightX + rightW - 98,
        y: rowY,
        width: 30,
        height: 26,
        label: '-',
        fontSize: '14px',
        fillColor: PALETTE.panelLight,
        disabled: picked <= 0,
        onClick: () => {
          this.carriedItems[item.id] = Math.max(0, picked - 1);
          this.renderUi();
        },
      });

      createCrispText(this, rightX + rightW - 64, rowY, `${picked}`, {
        fontSize: '14px',
        color: PALETTE.goldHex,
        fontStyle: 'bold',
      }).setOrigin(0.5);

      createButton(this, {
        x: rightX + rightW - 30,
        y: rowY,
        width: 30,
        height: 26,
        label: '+',
        fontSize: '14px',
        fillColor: PALETTE.panelLight,
        disabled: picked >= owned || totalCarried >= cfg.game_info.max_items_carried,
        onClick: () => {
          this.carriedItems[item.id] = picked + 1;
          this.renderUi();
        },
      });
    });

    // 出征按钮
    createButton(this, {
      x: rightX + rightW / 2,
      y: GAME_HEIGHT - safe.bottom - 52,
      width: Math.min(260, rightW - 40),
      height: 50,
      label: `开始出征 · ${stage.id}`,
      fontSize: '16px',
      fillColor: PALETTE.jade,
      strokeColor: PALETTE.gold,
      onClick: () => {
        // 从背包扣除携带道具（未使用部分结算返还）
        const carried: Record<string, number> = {};
        for (const [id, count] of Object.entries(this.carriedItems)) {
          if (count > 0) {
            save.items[id] = Math.max(0, (save.items[id] ?? 0) - count);
            carried[id] = count;
          }
        }
        void saveService.save(save);
        this.scene.start('BattleScene', { stageId: stage.id, carriedItems: carried });
      },
    });
  }
}
