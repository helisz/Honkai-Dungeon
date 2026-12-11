import Phaser from 'phaser';
import { GAME_HEIGHT, getGameWidth, getSafeAreaInsets } from '../config/layout';
import { createCrispText, setupLogicalCamera } from '../config/render';
import { findCharacter } from '../core/config/loader';
import { GameConfig } from '../core/config/schema';
import { SaveData, saveService } from '../services/SaveService';
import {
  createButton,
  drawPanel,
  drawRankDots,
  ELEMENT_COLORS,
  ELEMENT_LABELS,
  getSkillIconFrame,
  PALETTE,
  PATH_LABELS,
} from '../view/uiHelpers';

export class FormationScene extends Phaser.Scene {
  private selectedSlotIndex: number | null = 0;

  constructor() {
    super({ key: 'FormationScene' });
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
    createCrispText(this, safe.left + 140, 38, '队伍编辑与 4-3-2-1 站位（点击两名角色交换位置）', {
      fontSize: '16px',
      fontStyle: 'bold',
      color: PALETTE.goldHex,
    }).setOrigin(0, 0.5);

    // 4-3-2-1 站位卡片（从左到右为 4号位 -> 3 -> 2 -> 1号位，对应 partyOrder[3..0]）
    const displayOrder = [3, 2, 1, 0];
    const cardW = 190;
    const gap = 18;
    const totalW = cardW * 4 + gap * 3;
    const startX = Math.round((w - totalW) / 2);

    displayOrder.forEach((partyIdx, visualIdx) => {
      const rank = partyIdx + 1;
      const charId = save.partyOrder[partyIdx];
      const charCfg = findCharacter(cfg, charId);
      const charSave = save.characters[charId];
      const cx = startX + visualIdx * (cardW + gap) + cardW / 2;
      const cy = 170;
      const isSelected = this.selectedSlotIndex === partyIdx;

      drawPanel(
        this,
        cx - cardW / 2,
        cy - 84,
        cardW,
        168,
        isSelected ? PALETTE.gold : PALETTE.jade,
        isSelected ? 0x26353a : PALETTE.panel,
      );

      createCrispText(this, cx, cy - 64, `${rank} 号位${rank === 1 ? '（前排）' : rank === 4 ? '（后排）' : ''}`, {
        fontSize: '12px',
        color: PALETTE.goldHex,
      }).setOrigin(0.5);

      const spriteKey = `char_${charCfg.id}_battle`;
      if (this.textures.exists(spriteKey)) {
        const sp = this.add.image(cx, cy - 18, spriteKey);
        const scale = 82 / sp.height;
        sp.setScale(scale);
      } else {
        const avatar = this.add.circle(cx, cy - 22, 24, ELEMENT_COLORS[charCfg.element], 0.9);
        avatar.setStrokeStyle(2, PALETTE.gold);
      }

      createCrispText(this, cx, cy + 16, `${charCfg.name}  Lv.${charSave?.level ?? 1}`, {
        fontSize: '15px',
        fontStyle: 'bold',
        color: PALETTE.textHex,
      }).setOrigin(0.5);

      createCrispText(
        this,
        cx,
        cy + 38,
        `${PATH_LABELS[charCfg.path]} / ${ELEMENT_LABELS[charCfg.element]} · 推荐 ${charCfg.recommended_ranks.join('-')}`,
        { fontSize: '11px', color: PALETTE.mutedHex },
      ).setOrigin(0.5);

      createButton(this, {
        x: cx,
        y: cy + 64,
        width: 110,
        height: 28,
        label: isSelected ? '已选中' : '选中 / 换位',
        fontSize: '12px',
        fillColor: isSelected ? PALETTE.gold : PALETTE.panelLight,
        textColor: isSelected ? '#1E232C' : PALETTE.textHex,
        onClick: () => {
          if (this.selectedSlotIndex === null) {
            this.selectedSlotIndex = partyIdx;
          } else if (this.selectedSlotIndex === partyIdx) {
            this.selectedSlotIndex = null;
          } else {
            const tmp = save.partyOrder[this.selectedSlotIndex];
            save.partyOrder[this.selectedSlotIndex] = save.partyOrder[partyIdx];
            save.partyOrder[partyIdx] = tmp;
            this.selectedSlotIndex = partyIdx;
            void saveService.save(save);
          }
          this.renderUi();
        },
      });
    });

    // 下半区：当前选中角色 4+1 技能站位圆点预览 + 备战预留名册
    const bottomY = 274;
    const panelW = w - safe.left - safe.right - 32;
    drawPanel(this, safe.left + 16, bottomY, panelW, 146, PALETTE.gold, PALETTE.panel, 0.92);

    const previewIdx = this.selectedSlotIndex ?? 0;
    const previewChar = findCharacter(cfg, save.partyOrder[previewIdx]);
    const previewRank = previewIdx + 1;

    createCrispText(
      this,
      safe.left + 32,
      bottomY + 14,
      `${previewChar.name}（当前 ${previewRank} 号位）技能站位要求（圆点从左到右：4-3-2-1）：`,
      { fontSize: '13px', color: PALETTE.goldHex, fontStyle: 'bold' },
    );

    const skillColW = Math.floor((panelW - 40) / 5);
    previewChar.skills.forEach((sk, idx) => {
      const sx = safe.left + 32 + idx * skillColW + skillColW / 2;
      const usableHere = sk.usable_ranks.includes(previewRank);
      drawPanel(
        this,
        sx - skillColW / 2 + 4,
        bottomY + 42,
        skillColW - 8,
        88,
        usableHere ? PALETTE.jade : PALETTE.disabled,
        PALETTE.panelLight,
        0.85,
      );
      drawRankDots(this, sx, bottomY + 52, sk.usable_ranks, usableHere ? PALETTE.gold : 0x778090);
      const frameIdx = getSkillIconFrame(previewChar.id, sk.slot);
      if (frameIdx !== null && this.textures.exists('skill_icons')) {
        const ic = this.add.image(sx, bottomY + 80, 'skill_icons', frameIdx);
        ic.setDisplaySize(38, 38);
        if (!usableHere) ic.setAlpha(0.4);
      }
      createCrispText(this, sx, bottomY + 106, sk.name.includes('·') ? sk.name.split('·')[1] : sk.name.slice(0, 6), {
        fontSize: '11px',
        fontStyle: 'bold',
        color: usableHere ? PALETTE.textHex : PALETTE.mutedHex,
      }).setOrigin(0.5);
      createCrispText(
        this,
        sx,
        bottomY + 121,
        usableHere ? '当前可用' : '站位不符',
        { fontSize: '10px', color: usableHere ? PALETTE.jadeHex : PALETTE.dangerHex },
      ).setOrigin(0.5);
    });

    // 备战角色预留槽位（GDD 3.3 & 6.1）
    const reserveY = 434;
    drawPanel(this, safe.left + 16, reserveY, panelW, GAME_HEIGHT - safe.bottom - reserveY - 12, PALETTE.disabled, PALETTE.panel, 0.8);
    createCrispText(
      this,
      safe.left + 32,
      reserveY + 26,
      '后续扩展备战名册（Phase 4 开放）：杰帕德 · 布洛妮娅 · 希儿 · 希露瓦',
      { fontSize: '13px', color: PALETTE.mutedHex },
    ).setOrigin(0, 0.5);
  }
}
