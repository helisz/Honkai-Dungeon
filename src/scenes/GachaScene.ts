import Phaser from 'phaser';
import { GAME_HEIGHT, getGameWidth, getSafeAreaInsets } from '../config/layout';
import { createCrispText, setupLogicalCamera } from '../config/render';
import { GameConfig } from '../core/config/schema';
import { GachaPullItem, pullLightConeGacha } from '../core/progression/gacha';
import { salvageUnequippedGear } from '../core/progression/economy';
import { SaveData, saveService } from '../services/SaveService';
import { createButton, drawPanel, PALETTE } from '../view/uiHelpers';

const RARITY_COLOR: Record<3 | 4 | 5, number> = {
  3: 0x4d88d6,
  4: 0x9b66d9,
  5: 0xd9a84e,
};

const RARITY_HEX: Record<3 | 4 | 5, string> = {
  3: '#6EB5FF',
  4: '#C792EA',
  5: '#FFD166',
};

export class GachaScene extends Phaser.Scene {
  private lastResults: GachaPullItem[] = [];
  private feedbackMsg = '';

  constructor() {
    super({ key: 'GachaScene' });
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
    this.scene.restart();
  }

  private renderUi(): void {
    this.children.removeAll(true);
    const w = getGameWidth();
    const safe = getSafeAreaInsets(this.game.canvas);
    const cfg = this.registry.get('gameConfig') as GameConfig;
    const save = this.registry.get('saveData') as SaveData;
    const gachaCfg = cfg.currency_and_gacha.gacha;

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
    createCrispText(this, safe.left + 140, 38, '光锥跃迁（星琼抽卡）', {
      fontSize: '18px',
      fontStyle: 'bold',
      color: PALETTE.goldHex,
    }).setOrigin(0, 0.5);
    createCrispText(
      this,
      w - safe.right - 28,
      38,
      `星琼 ${save.stellarJade}   |   信用点 ${save.credits}   |   背包光锥 ${save.lightCones.length}`,
      { fontSize: '13px', color: PALETTE.goldHex },
    ).setOrigin(1, 0.5);

    // 卡池展示区（4 把光锥）
    const panelX = safe.left + 16;
    const panelW = w - safe.left - safe.right - 32;
    drawPanel(this, panelX, 76, panelW, 182, PALETTE.jade, PALETTE.panel, 0.92);

    const pity4Rem = Math.max(1, gachaCfg.pity_4 - save.gachaPity4);
    const pity5Rem = Math.max(1, gachaCfg.pity_5 - save.gachaPity5);
    createCrispText(
      this,
      panelX + 16,
      90,
      `基础概率：3★ 85% / 4★ 13% / 5★ 2%    |    距 4★ 保底：${pity4Rem} 抽    |    距 5★ 保底：${pity5Rem} 抽`,
      { fontSize: '12px', color: PALETTE.jadeHex, fontStyle: 'bold' },
    );

    const cardW = Math.floor((panelW - 44) / 4);
    cfg.equipment_database.light_cones.forEach((lc, idx) => {
      const cx = panelX + 16 + idx * (cardW + 4) + cardW / 2;
      drawPanel(
        this,
        cx - cardW / 2,
        116,
        cardW,
        128,
        RARITY_COLOR[lc.rarity],
        PALETTE.panelLight,
        0.88,
      );
      const hasArt = this.textures.exists(lc.id);
      if (hasArt) {
        const art = this.add.image(cx - cardW / 2 + 44, 180, lc.id);
        art.setDisplaySize(72, 96);
      }
      const textX = hasArt ? cx - cardW / 2 + 88 : cx;
      const originX = hasArt ? 0 : 0.5;
      const wrapW = hasArt ? cardW - 96 : cardW - 18;
      createCrispText(this, textX, 128, `${'★'.repeat(lc.rarity)} ${lc.name}`, {
        fontSize: '13px',
        fontStyle: 'bold',
        color: RARITY_HEX[lc.rarity],
      }).setOrigin(originX, 0.5);
      createCrispText(this, textX, 148, `ATK+${lc.atk_lv20} HP+${lc.hp_lv20}`, {
        fontSize: '10px',
        color: PALETTE.goldHex,
      }).setOrigin(originX, 0.5);
      createCrispText(this, textX, 162, lc.passive_desc, {
        fontSize: '10px',
        color: PALETTE.textHex,
        align: hasArt ? 'left' : 'center',
        wordWrap: { width: wrapW },
        lineSpacing: 3,
      }).setOrigin(originX, 0);
    });

    // 中下区：最近跃迁结果
    const resY = 270;
    const resH = 166;
    drawPanel(this, panelX, resY, panelW, resH, PALETTE.gold, PALETTE.panel, 0.92);
    createCrispText(
      this,
      panelX + 16,
      resY + 12,
      this.lastResults.length > 0 ? '本次跃迁结果：' : '点击下方按钮开始光锥跃迁（重复光锥可一键分解返还信用点）',
      { fontSize: '13px', color: PALETTE.goldHex, fontStyle: 'bold' },
    );

    if (this.lastResults.length > 0) {
      const cols = Math.min(5, this.lastResults.length);
      const cellW = Math.min(165, Math.floor((panelW - 36) / cols));
      const startX = panelX + Math.round((panelW - cols * cellW) / 2) + cellW / 2;
      this.lastResults.forEach((item, idx) => {
        const col = idx % 5;
        const row = Math.floor(idx / 5);
        const ix = startX + col * cellW;
        const iy = resY + 62 + row * 56;
        drawPanel(
          this,
          ix - cellW / 2 + 4,
          iy - 22,
          cellW - 8,
          46,
          RARITY_COLOR[item.lightCone.rarity],
          PALETTE.panelLight,
          0.92,
        );
        const pityTag = item.isPity5 ? ' [5★保底]' : item.isPity4 ? ' [4★保底]' : '';
        createCrispText(
          this,
          ix,
          iy - 5,
          `${'★'.repeat(item.lightCone.rarity)} ${item.lightCone.name}`,
          { fontSize: '12px', fontStyle: 'bold', color: RARITY_HEX[item.lightCone.rarity] },
        ).setOrigin(0.5);
        if (pityTag) {
          createCrispText(this, ix, iy + 12, pityTag, {
            fontSize: '10px',
            color: PALETTE.goldHex,
          }).setOrigin(0.5);
        }
      });
    }

    if (this.feedbackMsg) {
      createCrispText(this, w / 2, resY + resH - 16, this.feedbackMsg, {
        fontSize: '12px',
        color: PALETTE.jadeHex,
      }).setOrigin(0.5);
    }

    // 底部操作按钮
    const btnY = GAME_HEIGHT - safe.bottom - 44;
    const centerX = Math.round(w / 2);

    createButton(this, {
      x: centerX - 210,
      y: btnY,
      width: 190,
      height: 50,
      label: `跃迁 1 次\n(${gachaCfg.single_cost} 星琼)`,
      fontSize: '13px',
      fillColor: PALETTE.panelLight,
      disabled: save.stellarJade < gachaCfg.single_cost,
      onClick: () => this.doPull(1),
    });

    createButton(this, {
      x: centerX,
      y: btnY,
      width: 190,
      height: 50,
      label: `跃迁 10 次\n(${gachaCfg.ten_cost} 星琼)`,
      fontSize: '13px',
      fillColor: PALETTE.jade,
      strokeColor: PALETTE.gold,
      disabled: save.stellarJade < gachaCfg.ten_cost,
      onClick: () => this.doPull(10),
    });

    createButton(this, {
      x: centerX + 210,
      y: btnY,
      width: 190,
      height: 50,
      label: '一键分解冗余 3★\n(返还 500 信用点/件)',
      fontSize: '12px',
      fillColor: PALETTE.panelLight,
      onClick: () => {
        const res = salvageUnequippedGear(cfg, save, 3);
        this.feedbackMsg =
          res.count > 0
            ? `已分解 ${res.count} 件未装备 3★ 装备，获得 +${res.creditsGained} 信用点`
            : '暂无未装备的 3★ 冗余装备';
        if (res.count > 0) void saveService.save(save);
        this.renderUi();
      },
    });
  }

  private doPull(count: 1 | 10): void {
    const cfg = this.registry.get('gameConfig') as GameConfig;
    const save = this.registry.get('saveData') as SaveData;
    const res = pullLightConeGacha(cfg, save, count);
    if (!res.ok) {
      this.feedbackMsg = res.reason ?? '跃迁失败';
    } else {
      this.lastResults = res.items;
      const best = Math.max(...res.items.map((i) => i.lightCone.rarity));
      this.feedbackMsg = `跃迁成功！最高获得 ${best}★ 光锥（消耗 ${res.cost} 星琼）`;
      void saveService.save(save);
    }
    this.renderUi();
  }
}
