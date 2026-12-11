import Phaser from 'phaser';
import { GAME_HEIGHT, getGameWidth, getSafeAreaInsets } from '../config/layout';
import { createCrispText, setupLogicalCamera } from '../config/render';
import { GameConfig } from '../core/config/schema';
import { audioManager } from '../services/AudioManager';
import { SaveData, saveService } from '../services/SaveService';
import { createButton, drawPanel, PALETTE } from '../view/uiHelpers';

export class MenuScene extends Phaser.Scene {
  private modalContainer?: Phaser.GameObjects.Container;

  constructor() {
    super({ key: 'MenuScene' });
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
    const w = getGameWidth();
    const safe = getSafeAreaInsets(this.game.canvas);
    const cfg = this.registry.get('gameConfig') as GameConfig;
    const save = this.registry.get('saveData') as SaveData;

    // 星穹列车雪原营地背景图
    if (this.textures.exists('bg_camp')) {
      const bgImg = this.add.image(w / 2, GAME_HEIGHT / 2, 'bg_camp');
      const scale = Math.max(w / bgImg.width, GAME_HEIGHT / bgImg.height);
      bgImg.setScale(scale);
      this.add.rectangle(w / 2, GAME_HEIGHT / 2, w, GAME_HEIGHT, 0x161b24, 0.42);
    } else {
      const bg = this.add.graphics();
      bg.fillGradientStyle(0x1f2633, 0x1f2633, 0x2b303a, 0x22383a, 1);
      bg.fillRect(0, 0, w, GAME_HEIGHT);
    }
    const frame = this.add.graphics();
    frame.lineStyle(2, PALETTE.gold, 0.35);
    frame.strokeRect(safe.left + 14, 14, w - safe.left - safe.right - 28, GAME_HEIGHT - safe.bottom - 28);

    // 顶栏货币与进度
    drawPanel(this, w - safe.right - 340, 22, 320, 42, PALETTE.gold, PALETTE.panel, 0.9);
    createCrispText(
      this,
      w - safe.right - 180,
      43,
      `信用点 ${save.credits}   |   星琼 ${save.stellarJade}   |   上限 Lv.${save.levelCap}`,
      { fontSize: '13px', color: PALETTE.goldHex, fontStyle: 'bold' },
    ).setOrigin(0.5);

    // 左侧标题徽章区
    const leftX = safe.left + Math.max(240, w * 0.34);
    createCrispText(this, leftX, 175, cfg.game_info.title, {
      fontSize: '36px',
      fontStyle: 'bold',
      color: PALETTE.goldHex,
    }).setOrigin(0.5);

    createCrispText(this, leftX, 220, cfg.game_info.subtitle, {
      fontSize: '14px',
      color: PALETTE.mutedHex,
    }).setOrigin(0.5);

    drawPanel(this, leftX - 185, 255, 370, 120, PALETTE.jade, PALETTE.panel, 0.85);
    createCrispText(
      this,
      leftX,
      282,
      '第一章 · 雅利洛-VI「于枯索的冬夜里」',
      { fontSize: '15px', color: PALETTE.jadeHex, fontStyle: 'bold' },
    ).setOrigin(0.5);
    createCrispText(
      this,
      leftX,
      328,
      `已通关关卡：${save.clearedStages.length} / ${cfg.stages.length}\n当前队伍：${save.partyOrder
        .map((id) => cfg.party_characters.find((c) => c.id === id)?.name ?? id)
        .join(' · ')}`,
      { fontSize: '13px', color: PALETTE.textHex, align: 'center', lineSpacing: 8 },
    ).setOrigin(0.5);

    // 右侧 5 项主菜单入口
    const menuX = w - safe.right - 185;
    const buttons: Array<{ label: string; primary?: boolean; onClick: () => void }> = [
      {
        label: '出征探索 (Stage Select)',
        primary: true,
        onClick: () => this.scene.start('StageSelectScene'),
      },
      {
        label: '编队站位 (Formation)',
        onClick: () => this.scene.start('FormationScene'),
      },
      {
        label: '角色养成 (Character)',
        onClick: () => this.scene.start('CharacterDetailScene'),
      },
      {
        label: '光锥跃迁 (Gacha)',
        onClick: () => this.scene.start('GachaScene'),
      },
      {
        label: '系统设置 / 存档导出',
        onClick: () => this.showSettingsModal(save),
      },
    ];

    buttons.forEach((btn, idx) => {
      createButton(this, {
        x: menuX,
        y: 120 + idx * 72,
        width: 260,
        height: 54,
        label: btn.label,
        fillColor: btn.primary ? PALETTE.jade : PALETTE.panelLight,
        strokeColor: btn.primary ? PALETTE.gold : PALETTE.jade,
        onClick: btn.onClick,
      });
    });

    createCrispText(
      this,
      safe.left + 26,
      GAME_HEIGHT - safe.bottom - 24,
      `v${cfg.game_info.version} · Phase 1b 占位可玩闭环`,
      { fontSize: '12px', color: PALETTE.mutedHex },
    ).setOrigin(0, 0.5);
  }

  private closeModal(): void {
    this.modalContainer?.destroy(true);
    this.modalContainer = undefined;
  }

  private showSettingsModal(save: SaveData): void {
    this.closeModal();
    const w = getGameWidth();
    const c = this.add.container(0, 0).setDepth(100);
    const dim = this.add.rectangle(w / 2, GAME_HEIGHT / 2, w, GAME_HEIGHT, 0x000000, 0.65).setInteractive();
    const panel = drawPanel(this, w / 2 - 240, GAME_HEIGHT / 2 - 125, 480, 250, PALETTE.gold, PALETTE.panel, 0.98);
    const titleTxt = createCrispText(this, w / 2, GAME_HEIGHT / 2 - 90, '系统设置与存档管理 (IndexedDB)', {
      fontSize: '18px',
      fontStyle: 'bold',
      color: PALETTE.goldHex,
    }).setOrigin(0.5);
    const volPct = Math.round(save.settings.sfxVolume * 100);
    const statusTxt = createCrispText(
      this,
      w / 2,
      GAME_HEIGHT / 2 - 46,
      `当前战斗音效音量：${volPct}% · 导出可复制 JSON 存档到剪贴板`,
      { fontSize: '13px', color: PALETTE.mutedHex },
    ).setOrigin(0.5);

    const sfxBtn = createButton(this, {
      x: w / 2 - 145,
      y: GAME_HEIGHT / 2 + 18,
      width: 130,
      height: 44,
      label: `音效: ${volPct}%`,
      fillColor: PALETTE.panelLight,
      onClick: () => {
        const next = save.settings.sfxVolume <= 0.05 ? 0.5 : save.settings.sfxVolume < 0.9 ? 1 : 0;
        save.settings.sfxVolume = next;
        audioManager.setSfxVolume(next);
        void saveService.save(save);
        this.showSettingsModal(save);
      },
    });

    const exportBtn = createButton(this, {
      x: w / 2,
      y: GAME_HEIGHT / 2 + 18,
      width: 145,
      height: 44,
      label: '复制存档 JSON',
      onClick: () => {
        const json = saveService.exportToJson(save);
        if (navigator.clipboard?.writeText) {
          void navigator.clipboard.writeText(json).then(
            () => statusTxt.setText('已复制存档 JSON 到剪贴板'),
            () => statusTxt.setText('剪贴板写入失败，请查看控制台输出'),
          );
        } else {
          console.log(json);
          statusTxt.setText('已输出存档 JSON 到浏览器控制台');
        }
      },
    });

    const closeBtn = createButton(this, {
      x: w / 2 + 145,
      y: GAME_HEIGHT / 2 + 18,
      width: 110,
      height: 44,
      label: '关闭',
      fillColor: PALETTE.panelLight,
      onClick: () => this.closeModal(),
    });

    c.add([dim, panel, titleTxt, statusTxt, sfxBtn, exportBtn, closeBtn]);
    this.modalContainer = c;
  }
}
