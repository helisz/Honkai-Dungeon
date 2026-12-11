import Phaser from 'phaser';
import { GAME_HEIGHT, getGameWidth, getSafeAreaInsets } from '../config/layout';
import { createCrispText, setupLogicalCamera } from '../config/render';
import { GameConfig } from '../core/config/schema';
import { audioManager } from '../services/AudioManager';
import { SaveData, saveService } from '../services/SaveService';
import {
  createButton,
  drawDivider,
  drawPanel,
  drawSceneBackdrop,
  PALETTE,
} from '../view/uiHelpers';

export class MenuScene extends Phaser.Scene {
  private modalContainer?: Phaser.GameObjects.Container;

  constructor() {
    super({ key: 'MenuScene' });
  }

  create(): void {
    setupLogicalCamera(this.cameras.main);
    this.cameras.main.setBackgroundColor('#11161F');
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

    // 1. 雅利洛-VI 雪原营地实景底图 + 暗角渐晕
    drawSceneBackdrop(this, w, 'bg_camp', 0.42);

    // 细黄铜内框饰边
    const frame = this.add.graphics();
    frame.lineStyle(1.5, PALETTE.gold, 0.35);
    frame.strokeRect(
      safe.left + 12,
      12,
      w - safe.left - safe.right - 24,
      GAME_HEIGHT - safe.bottom - 24,
    );

    // 2. 顶部右侧胶囊货币栏
    const badges = [
      { label: '信用点', value: `${save.credits}`, accent: PALETTE.gold, color: PALETTE.goldBrightHex },
      { label: '星琼', value: `${save.stellarJade}`, accent: PALETTE.frost, color: PALETTE.frostHex },
      { label: '等级上限', value: `Lv.${save.levelCap}`, accent: PALETTE.jade, color: PALETTE.jadeHex },
    ];
    let cursorX = w - safe.right - 22;
    for (let i = badges.length - 1; i >= 0; i--) {
      const b = badges[i];
      const pw = Math.max(106, (b.label.length + b.value.length) * 10 + 30);
      const px = cursorX - pw;
      drawPanel(this, px, 20, pw, 32, b.accent, PALETTE.panelDark, 0.9);
      createCrispText(this, px + 12, 36, b.label, {
        fontSize: '11px',
        color: PALETTE.mutedHex,
      }).setOrigin(0, 0.5);
      createCrispText(this, px + pw - 12, 36, b.value, {
        fontSize: '13px',
        fontStyle: 'bold',
        color: b.color,
      }).setOrigin(1, 0.5);
      cursorX = px - 8;
    }

    // 3. 左侧标题徽章与远征编队现况卡片
    const leftX = safe.left + Math.max(255, Math.round(w * 0.34));
    const cardW = Math.min(430, Math.round(w * 0.46));

    // 顶部星轨菱形徽饰
    const crest = this.add.graphics();
    crest.lineStyle(1.5, PALETTE.gold, 0.75);
    crest.lineBetween(leftX - 110, 82, leftX - 14, 82);
    crest.lineBetween(leftX + 14, 82, leftX + 110, 82);
    crest.fillStyle(PALETTE.goldBright, 0.95);
    crest.fillPoints(
      [
        new Phaser.Geom.Point(leftX, 74),
        new Phaser.Geom.Point(leftX + 8, 82),
        new Phaser.Geom.Point(leftX, 90),
        new Phaser.Geom.Point(leftX - 8, 82),
      ],
      true,
    );

    createCrispText(this, leftX, 122, cfg.game_info.title, {
      fontSize: '34px',
      fontStyle: 'bold',
      color: PALETTE.goldBrightHex,
      stroke: '#090D14',
      strokeThickness: 6,
    }).setOrigin(0.5);

    createCrispText(this, leftX, 158, cfg.game_info.subtitle, {
      fontSize: '13px',
      fontStyle: 'bold',
      color: PALETTE.frostHex,
      stroke: '#090D14',
      strokeThickness: 3,
    }).setOrigin(0.5);

    drawDivider(this, leftX - cardW * 0.4, 180, cardW * 0.8, PALETTE.gold, 0.65);

    // 远征章节 + 实时小队陈列卡
    const cardX = Math.round(leftX - cardW / 2);
    const cardY = 200;
    const cardH = 270;
    drawPanel(this, cardX, cardY, cardW, cardH, PALETTE.gold, PALETTE.panelDark, 0.88);

    createCrispText(this, leftX, cardY + 24, '第一章 · 雅利洛-VI「于枯索的冬夜里」', {
      fontSize: '15px',
      color: PALETTE.goldHex,
      fontStyle: 'bold',
    }).setOrigin(0.5);

    // 关卡推进进度条
    const cleared = save.clearedStages.length;
    const totalStages = cfg.stages.length;
    const progW = cardW - 60;
    const progX = leftX - progW / 2;
    const progY = cardY + 48;
    const progG = this.add.graphics();
    progG.fillStyle(0x0a0e16, 0.95);
    progG.fillRect(progX, progY, progW, 8);
    progG.fillStyle(PALETTE.jade, 1);
    progG.fillRect(progX, progY, Math.round((progW * cleared) / Math.max(1, totalStages)), 8);
    progG.lineStyle(1, PALETTE.gold, 0.6);
    progG.strokeRect(progX, progY, progW, 8);

    createCrispText(
      this,
      leftX,
      cardY + 70,
      `远征进度：已肃清 ${cleared} / ${totalStages} 关卡`,
      { fontSize: '12px', color: PALETTE.jadeHex, fontStyle: 'bold' },
    ).setOrigin(0.5);

    drawDivider(this, cardX + 24, cardY + 88, cardW - 48, PALETTE.ironBorder, 0.7);

    // 4 人远征小队立绘预览（4-3-2-1 阵型顺序）
    const displayOrder = [3, 2, 1, 0];
    const slotW = Math.floor((cardW - 36) / 4);
    const slotStartX = cardX + 18 + slotW / 2;
    displayOrder.forEach((partyIdx, visualIdx) => {
      const charId = save.partyOrder[partyIdx];
      const charCfg = cfg.party_characters.find((c) => c.id === charId);
      const lv = save.characters[charId]?.level ?? 1;
      const sx = slotStartX + visualIdx * slotW;
      const sy = cardY + 178;

      drawPanel(this, sx - slotW / 2 + 4, cardY + 102, slotW - 8, 150, PALETTE.ironBorder, PALETTE.panel, 0.85);
      createCrispText(this, sx, cardY + 114, `${partyIdx + 1}号位`, {
        fontSize: '10px',
        color: PALETTE.goldHex,
        fontStyle: 'bold',
      }).setOrigin(0.5);

      const spriteKey = `char_${charId}_battle`;
      if (this.textures.exists(spriteKey)) {
        const sp = this.add.image(sx, sy + 24, spriteKey).setOrigin(0.5, 1);
        sp.setScale(80 / sp.height);
      }

      createCrispText(this, sx, cardY + 216, charCfg?.name ?? charId, {
        fontSize: '12px',
        fontStyle: 'bold',
        color: PALETTE.textHex,
      }).setOrigin(0.5);
      createCrispText(this, sx, cardY + 234, `Lv.${lv}`, {
        fontSize: '11px',
        color: PALETTE.jadeHex,
        fontStyle: 'bold',
      }).setOrigin(0.5);
    });

    // 4. 右侧 5 项主菜单入口
    const menuX = w - safe.right - 175;
    const menuBtnW = 266;
    drawPanel(this, menuX - menuBtnW / 2 - 14, 86, menuBtnW + 28, 396, PALETTE.gold, PALETTE.panelDark, 0.78);

    const buttons: Array<{ label: string; primary?: boolean; gold?: boolean; onClick: () => void }> = [
      {
        label: '⚔  出征探索 · 雅利洛-VI',
        primary: true,
        onClick: () => this.scene.start('StageSelectScene'),
      },
      {
        label: '❖  编队站位 (4-3-2-1)',
        onClick: () => this.scene.start('FormationScene'),
      },
      {
        label: '✦  角色养成与装备',
        onClick: () => this.scene.start('CharacterDetailScene'),
      },
      {
        label: '★  光锥跃迁 (星琼抽卡)',
        gold: true,
        onClick: () => this.scene.start('GachaScene'),
      },
      {
        label: '⚙  系统设置 / 存档管理',
        onClick: () => this.showSettingsModal(save),
      },
    ];

    buttons.forEach((btn, idx) => {
      createButton(this, {
        x: menuX,
        y: 132 + idx * 74,
        width: menuBtnW,
        height: 56,
        label: btn.label,
        fontSize: btn.primary ? '16px' : '14px',
        fillColor: btn.primary ? PALETTE.jade : btn.gold ? 0x6e5324 : PALETTE.panelLight,
        strokeColor: btn.primary || btn.gold ? PALETTE.goldBright : PALETTE.ironBorder,
        onClick: btn.onClick,
      });
    });

    createCrispText(
      this,
      safe.left + 24,
      GAME_HEIGHT - safe.bottom - 22,
      `v${cfg.game_info.version} · 雅利洛-VI 寒潮远征`,
      { fontSize: '12px', color: PALETTE.mutedHex, stroke: '#090D14', strokeThickness: 2 },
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
