import Phaser from 'phaser';
import { GAME_HEIGHT, getGameWidth, getSafeAreaInsets } from '../config/layout';
import { createCrispText, setupLogicalCamera } from '../config/render';
import { BattleEngine } from '../core/battle/BattleEngine';
import { canFreeMoveTo, getValidTargetUnits } from '../core/battle/positioning';
import { BattleEvent, BattleUnit } from '../core/battle/types';
import { CharacterSkillConfig, GameConfig } from '../core/config/schema';
import { StageRun, StageRunSettlement } from '../core/stage/StageRun';
import { setBattleActiveFlag } from '../main';
import { assetLoader } from '../services/AssetLoader';
import { audioManager } from '../services/AudioManager';
import { SaveData, saveService } from '../services/SaveService';
import {
  addBreathingTween,
  playAttackLunge,
  playHitShake,
  playUltimateBanner,
  playWeaponVfx,
} from '../view/battleEffects';
import {
  createButton,
  drawPanel,
  drawRankDots,
  ELEMENT_COLORS,
  ELEMENT_LABELS,
  getSkillIconFrame,
  PALETTE,
  PATH_LABELS,
  STATUS_LABELS,
} from '../view/uiHelpers';

interface BattleSceneInitData {
  stageId: string;
  carriedItems?: Record<string, number>;
}

type InputMode =
  | { kind: 'idle' }
  | { kind: 'skill'; slot: number; skill: CharacterSkillConfig; validTargetIds: Set<string> }
  | { kind: 'ultimate'; casterId: string; skill: CharacterSkillConfig; validTargetIds: Set<string> }
  | { kind: 'free_move'; validRanks: number[] }
  | { kind: 'item'; itemId: string; validTargetIds: Set<string> };

export class BattleScene extends Phaser.Scene {
  private stageId = '1-1';
  private initialCarriedItems: Record<string, number> = {};
  private stageRun!: StageRun;
  private engine: BattleEngine | null = null;
  private inputMode: InputMode = { kind: 'idle' };
  private statusBanner = '';
  private showItemPicker = false;
  private tooltipContainer?: Phaser.GameObjects.Container;
  private pauseOverlay?: Phaser.GameObjects.Container;
  private unitPositions = new Map<string, { x: number; y: number }>();
  private unitContainers = new Map<string, Phaser.GameObjects.Container>();

  constructor() {
    super({ key: 'BattleScene' });
  }

  init(data: BattleSceneInitData): void {
    this.stageId = data?.stageId ?? '1-1';
    this.initialCarriedItems = { ...(data?.carriedItems ?? {}) };
    this.engine = null;
    this.inputMode = { kind: 'idle' };
    this.statusBanner = '';
    this.showItemPicker = false;
    this.pauseOverlay = undefined;
  }

  create(): void {
    setupLogicalCamera(this.cameras.main);
    this.cameras.main.setBackgroundColor('#2B303A');
    setBattleActiveFlag(true);

    const cfg = this.registry.get('gameConfig') as GameConfig;
    const save = this.registry.get('saveData') as SaveData;
    this.stageRun = new StageRun(cfg, save, this.stageId, this.initialCarriedItems);

    this.game.events.on('game:viewportResized', this.handleResize, this);
    this.game.events.on('dev:refillBattle', this.handleDevRefill, this);
    this.game.events.on('game:forcePause', this.handleForcePause, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      setBattleActiveFlag(false);
      this.game.events.off('game:viewportResized', this.handleResize, this);
      this.game.events.off('dev:refillBattle', this.handleDevRefill, this);
      this.game.events.off('game:forcePause', this.handleForcePause, this);
    });

    // 分关卡异步懒加载背景与敌人贴图，完成后显示开场旁白
    void this.loadStageAssetsAndBegin();
  }

  private async loadStageAssetsAndBegin(): Promise<void> {
    const w = getGameWidth();
    const loadingTxt = createCrispText(
      this,
      w / 2,
      GAME_HEIGHT / 2,
      `正在加载 ${this.stageRun.stage.name} 场景资源...`,
      { fontSize: '18px', color: PALETTE.goldHex },
    ).setOrigin(0.5);

    try {
      await assetLoader.loadGroup(this, `stage-${this.stageId}`, (p) => {
        if (loadingTxt.active) {
          loadingTxt.setText(`正在加载 ${this.stageRun.stage.name} 场景资源... ${Math.round(p * 100)}%`);
        }
      });
    } catch {
      // 离线或弱网时仍允许以占位图继续游玩
    }

    if (!this.scene.isActive()) return;
    this.showNarrativeOverlay(
      this.stageRun.stage.name,
      this.stageRun.stage.opening_narration,
      '开始探索',
      () => this.enterCurrentNode(),
    );
  }

  private handleResize(): void {
    setupLogicalCamera(this.cameras.main);
    if (this.engine) {
      this.renderBattle();
    }
  }

  private handleDevRefill(): void {
    if (!this.engine || this.engine.isEnded()) return;
    this.engine.state.sp = this.engine.state.maxSp;
    for (const u of this.engine.state.units) {
      if (u.alive && u.side === 'player') {
        u.energy = this.engine.cfg.game_info.ultimate_energy_max;
      }
    }
    this.statusBanner = '[DEV] SP 与全员终结技能量已回满';
    this.renderBattle();
  }

  private handleForcePause(reason?: string): void {
    if (!this.engine || this.engine.isEnded() || this.pauseOverlay) return;
    const w = getGameWidth();
    const c = this.add.container(0, 0).setDepth(200);
    const dim = this.add.rectangle(w / 2, GAME_HEIGHT / 2, w, GAME_HEIGHT, 0x000000, 0.72).setInteractive();
    const panel = drawPanel(this, w / 2 - 190, GAME_HEIGHT / 2 - 80, 380, 160, PALETTE.gold, PALETTE.panel, 0.96);
    const title = createCrispText(this, w / 2, GAME_HEIGHT / 2 - 42, '战斗已暂停', {
      fontSize: '20px',
      fontStyle: 'bold',
      color: PALETTE.goldHex,
    }).setOrigin(0.5);
    const sub = createCrispText(
      this,
      w / 2,
      GAME_HEIGHT / 2 - 10,
      reason === 'webglcontextlost' ? '图形上下文已恢复，点击继续战斗' : '已保护当前回合状态，防止误触',
      { fontSize: '12px', color: PALETTE.mutedHex },
    ).setOrigin(0.5);
    const resumeBtn = createButton(this, {
      x: w / 2,
      y: GAME_HEIGHT / 2 + 40,
      width: 160,
      height: 44,
      label: '继续战斗',
      onClick: () => {
        this.pauseOverlay?.destroy(true);
        this.pauseOverlay = undefined;
      },
    });
    c.add([dim, panel, title, sub, resumeBtn]);
    this.pauseOverlay = c;
  }

  // =========================================================================
  // 节点推进流程
  // =========================================================================

  private enterCurrentNode(): void {
    const node = this.stageRun.getCurrentNode();
    if (!node) return;

    if (node.type === 'chest') {
      const reward = this.stageRun.resolveChestNode();
      this.showNarrativeOverlay(
        `✦ 物资宝箱（节点 ${this.stageRun.nodeIndex}/${this.stageRun.stage.nodes.length}）`,
        `发现补给箱！\n获得：信用点 +${reward.credits}，道具「${reward.itemName}」×1`,
        '继续前进',
        () => this.enterCurrentNode(),
      );
      return;
    }

    if (node.type === 'rest') {
      this.stageRun.resolveRestNode();
      this.showNarrativeOverlay(
        `⛺ 休整营地（节点 ${this.stageRun.nodeIndex}/${this.stageRun.stage.nodes.length}）`,
        '小队在避风处短暂休整，全队恢复 30% 最大生命值（阵亡队友以 30% 生命值复苏）。',
        '继续前进',
        () => this.enterCurrentNode(),
      );
      return;
    }

    const startNodeBattle = () => {
      this.engine = this.stageRun.createBattleForCurrentNode();
      this.inputMode = { kind: 'idle' };
      this.showItemPicker = false;
      const events = this.engine.start();
      this.renderBattle();
      this.spawnEventPopups(events);
      this.checkIfBattleFinished();
    };

    if (node.type === 'boss' && this.stageRun.stage.boss_pre_line) {
      this.showNarrativeOverlay(
        `♛ 关底强敌 · ${this.stageRun.stage.name}`,
        this.stageRun.stage.boss_pre_line,
        '迎战！',
        startNodeBattle,
      );
    } else {
      startNodeBattle();
    }
  }

  private checkIfBattleFinished(): void {
    if (!this.engine || !this.engine.isEnded()) return;
    const finishedEngine = this.engine;
    const wasBoss = this.stageRun.getCurrentNode()?.type === 'boss';
    const settlement = this.stageRun.completeBattleNode(finishedEngine);
    this.engine = null;

    if (!settlement) {
      this.showNarrativeOverlay(
        '战斗胜利！',
        `节点 ${this.stageRun.nodeIndex}/${this.stageRun.stage.nodes.length} 已肃清。\nSP 与能量将在下场战斗重置，HP 继承至下一节点。`,
        '进入下一节点',
        () => this.enterCurrentNode(),
      );
      return;
    }

    const save = this.registry.get('saveData') as SaveData;
    this.stageRun.applySettlementToSave(save, settlement);
    void saveService.save(save);

    const showFinal = () => this.showSettlementOverlay(settlement);

    if (settlement.outcome === 'victory' && wasBoss) {
      if (this.stageRun.stage.boss_post_line) {
        this.showNarrativeOverlay('战后对话', this.stageRun.stage.boss_post_line, '继续', showFinal);
        return;
      }
      if (this.stageRun.stage.ending_line) {
        this.showNarrativeOverlay(
          '第一章结局 · 雅利洛-VI 拂晓',
          this.stageRun.stage.ending_line,
          '查看结算',
          showFinal,
          'ending_belobog_dawn',
        );
        return;
      }
    }
    showFinal();
  }

  // =========================================================================
  // 战斗画面渲染（GDD 2.4 三段式横屏 HUD）
  // =========================================================================

  private renderBattle(): void {
    this.children.removeAll(true);
    this.tooltipContainer = undefined;
    this.pauseOverlay = undefined;
    this.unitPositions.clear();
    this.unitContainers.clear();

    const engine = this.engine;
    if (!engine) return;

    const w = getGameWidth();
    const safe = getSafeAreaInsets(this.game.canvas);
    const cfg = this.registry.get('gameConfig') as GameConfig;
    const save = this.registry.get('saveData') as SaveData;

    // 舞台背景（分关卡懒加载实景图）
    const stageBgKey =
      this.stageId === '1-2'
        ? 'bg_silvermane_trench'
        : this.stageId === '1-3'
          ? 'bg_great_mine'
          : this.stageId === '1-4'
            ? 'bg_everwinter_hill'
            : 'bg_snowfield';
    if (this.textures.exists(stageBgKey)) {
      const bgImg = this.add.image(w / 2, GAME_HEIGHT * 0.44, stageBgKey);
      const scale = Math.max(w / bgImg.width, (GAME_HEIGHT * 0.88) / bgImg.height);
      bgImg.setScale(scale);
      this.add.rectangle(w / 2, GAME_HEIGHT / 2, w, GAME_HEIGHT, 0x121720, 0.25);
    } else {
      const bg = this.add.graphics();
      bg.fillGradientStyle(0x1f2531, 0x1f2531, 0x2b303a, 0x26353a, 1);
      bg.fillRect(0, 0, w, GAME_HEIGHT);
    }

    // 1. 顶部状态栏（高度 64）
    drawPanel(this, safe.left + 8, 6, w - safe.left - safe.right - 16, 56, PALETTE.gold, PALETTE.panel, 0.94);

    // 顶左：关卡与节点进度（避开左上角 DEV 按钮）
    createCrispText(
      this,
      safe.left + 66,
      20,
      `${this.stageRun.stage.name} · 节点 ${this.stageRun.nodeIndex + 1}/${this.stageRun.stage.nodes.length}`,
      { fontSize: '13px', fontStyle: 'bold', color: PALETTE.goldHex },
    );
    createCrispText(this, safe.left + 66, 40, `第 ${engine.state.round} 轮  ${this.statusBanner}`, {
      fontSize: '12px',
      color: PALETTE.jadeHex,
    });

    // 顶中：行动队列 + 5 颗菱形 SP
    const centerX = Math.round(w / 2);
    const queueNames = [
      engine.state.activeUnitId,
      ...engine.state.turnQueue.slice(0, 5),
    ]
      .filter((id): id is string => Boolean(id))
      .map((id) => {
        const u = engine.getUnit(id);
        return u ? `${u.side === 'player' ? '★' : '◆'}${u.name.slice(0, 3)}` : '';
      })
      .join(' → ');
    createCrispText(this, centerX, 20, `行动序: ${queueNames}`, {
      fontSize: '12px',
      color: PALETTE.textHex,
    }).setOrigin(0.5);

    // 5 颗菱形 SP 指示器
    const spG = this.add.graphics();
    const spStartX = centerX - 60;
    for (let i = 0; i < engine.state.maxSp; i++) {
      const dx = spStartX + i * 24;
      const dy = 44;
      const filled = i < engine.state.sp;
      spG.fillStyle(filled ? PALETTE.gold : 0x3b4252, 1);
      spG.fillPoints(
        [
          new Phaser.Geom.Point(dx, dy - 7),
          new Phaser.Geom.Point(dx + 7, dy),
          new Phaser.Geom.Point(dx, dy + 7),
          new Phaser.Geom.Point(dx - 7, dy),
        ],
        true,
      );
      spG.lineStyle(1.5, PALETTE.gold, 0.9);
      spG.strokePoints(
        [
          new Phaser.Geom.Point(dx, dy - 7),
          new Phaser.Geom.Point(dx + 7, dy),
          new Phaser.Geom.Point(dx, dy + 7),
          new Phaser.Geom.Point(dx - 7, dy),
        ],
        true,
        true,
      );
    }
    createCrispText(this, spStartX + 128, 44, `SP ${engine.state.sp}/${engine.state.maxSp}`, {
      fontSize: '12px',
      color: PALETTE.goldHex,
      fontStyle: 'bold',
    }).setOrigin(0, 0.5);

    // 顶右：货币
    createCrispText(
      this,
      w - safe.right - 20,
      34,
      `信用点 ${save.credits}  |  星琼 ${save.stellarJade}`,
      { fontSize: '12px', color: PALETTE.mutedHex },
    ).setOrigin(1, 0.5);

    // 2. 中央战斗舞台（y: 74 ~ 356，围绕 w/2 居中）
    const stageCenterY = 228;
    const slotW = 88;
    const slotGap = 12;
    const sideGap = 54;

    const getPlayerRankX = (rank: number) => {
      // 从左到右：4, 3, 2, 1 号位
      const offsetFromCenter = sideGap / 2 + (rank - 0.5) * slotW + (rank - 1) * slotGap;
      return Math.round(centerX - offsetFromCenter);
    };

    const getEnemyRankX = (rank: number) => {
      // 从左到右：1, 2, 3, 4 号位
      const offsetFromCenter = sideGap / 2 + (rank - 0.5) * slotW + (rank - 1) * slotGap;
      return Math.round(centerX + offsetFromCenter);
    };

    // 绘制 4v4 站位底座
    for (let r = 1; r <= 4; r++) {
      const px = getPlayerRankX(r);
      const ex = getEnemyRankX(r);
      const isMoveTarget =
        this.inputMode.kind === 'free_move' && this.inputMode.validRanks.includes(r);

      const pBase = this.add.rectangle(
        px,
        stageCenterY + 72,
        slotW - 6,
        16,
        isMoveTarget ? PALETTE.jade : 0x202630,
        0.95,
      );
      pBase.setStrokeStyle(1.5, isMoveTarget ? PALETTE.gold : 0x454e5e);
      if (isMoveTarget) {
        pBase.setInteractive({ useHandCursor: true });
        pBase.on('pointerdown', () => this.performFreeMove(r));
      }
      createCrispText(this, px, stageCenterY + 72, `${r}`, {
        fontSize: '11px',
        color: isMoveTarget ? '#FFFFFF' : PALETTE.mutedHex,
      }).setOrigin(0.5);

      const eBase = this.add.rectangle(ex, stageCenterY + 72, slotW - 6, 16, 0x202630, 0.95);
      eBase.setStrokeStyle(1.5, 0x454e5e);
      createCrispText(this, ex, stageCenterY + 72, `${r}`, {
        fontSize: '11px',
        color: PALETTE.mutedHex,
      }).setOrigin(0.5);
    }

    // 渲染所有存活单位
    for (const u of engine.state.units) {
      if (!u.alive) continue;
      let ux = centerX;
      let uy = stageCenterY;
      let boxW = slotW - 10;

      if (u.attachedToUnitId) {
        const victim = engine.getUnit(u.attachedToUnitId);
        ux = victim ? getPlayerRankX(victim.ranks[0] ?? 1) : centerX;
        uy = stageCenterY - 96;
        boxW = slotW - 14;
      } else if (u.side === 'player') {
        ux = getPlayerRankX(u.ranks[0]);
      } else if (u.size === 2 && u.ranks.length === 2) {
        ux = Math.round((getEnemyRankX(u.ranks[0]) + getEnemyRankX(u.ranks[1])) / 2);
        boxW = slotW * 2 + slotGap - 10;
      } else {
        ux = getEnemyRankX(u.ranks[0]);
      }

      this.unitPositions.set(u.id, { x: ux, y: uy });
      this.drawBattleUnit(u, ux, uy, boxW, u.attachedToUnitId ? 54 : 96);
    }

    // 3. 底部战术控制台（y: 368 ~ GAME_HEIGHT - safe.bottom - 6）
    const consoleTop = 368;
    const consoleH = GAME_HEIGHT - safe.bottom - consoleTop - 6;
    const totalW = w - safe.left - safe.right - 16;
    const leftW = Math.round(totalW * 0.23);
    const rightW = Math.round(totalW * 0.22);
    const midW = totalW - leftW - rightW - 16;

    const leftX = safe.left + 8;
    const midX = leftX + leftW + 8;
    const rightX = midX + midW + 8;

    // 左区：当前角色面板
    drawPanel(this, leftX, consoleTop, leftW, consoleH, PALETTE.gold, PALETTE.panel, 0.95);
    const active = engine.getActiveUnit();
    if (active && active.side === 'player') {
      const charCfg = cfg.party_characters.find((c) => c.id === active.configId);
      createCrispText(
        this,
        leftX + 12,
        consoleTop + 12,
        `${active.name} (${active.ranks[0]}号位)`,
        { fontSize: '15px', fontStyle: 'bold', color: PALETTE.goldHex },
      );
      createCrispText(
        this,
        leftX + 12,
        consoleTop + 34,
        `${charCfg ? PATH_LABELS[charCfg.path] : ''} / ${ELEMENT_LABELS[active.element]}`,
        { fontSize: '12px', color: PALETTE.jadeHex },
      );
      createCrispText(
        this,
        leftX + 12,
        consoleTop + 56,
        `HP ${active.hp}/${active.maxHp}`,
        { fontSize: '13px', color: PALETTE.textHex },
      );

      // 金色终结技能量圆环
      const ringX = leftX + leftW - 38;
      const ringY = consoleTop + 44;
      const ring = this.add.graphics();
      ring.lineStyle(5, 0x3b4252, 1);
      ring.strokeCircle(ringX, ringY, 22);
      const pct = Math.min(1, active.energy / cfg.game_info.ultimate_energy_max);
      if (pct > 0) {
        ring.lineStyle(5, PALETTE.gold, 1);
        ring.beginPath();
        ring.arc(ringX, ringY, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
        ring.strokePath();
      }
      createCrispText(this, ringX, ringY, `${active.energy}`, {
        fontSize: '12px',
        fontStyle: 'bold',
        color: PALETTE.goldHex,
      }).setOrigin(0.5);

      const statusText =
        active.statuses.length > 0
          ? active.statuses.map((s) => `${STATUS_LABELS[s.id] ?? s.id}(${s.duration})`).join(' ')
          : '无异常状态';
      createCrispText(this, leftX + 12, consoleTop + 88, statusText, {
        fontSize: '11px',
        color: PALETTE.mutedHex,
        wordWrap: { width: leftW - 24 },
      });
    }

    // 中区：4+1 技能栏 + 辅助按钮
    drawPanel(this, midX, consoleTop, midW, consoleH, PALETTE.jade, PALETTE.panel, 0.95);
    if (active && active.side === 'player' && engine.state.awaitingPlayerInput && active.playerSkills) {
      const btnW = Math.min(82, Math.floor((midW - 44) / 5));
      const gap = 6;
      const rowStartX = midX + Math.round((midW - (btnW * 5 + gap * 4)) / 2) + btnW / 2;
      const skillY = consoleTop + 56;

      active.playerSkills.forEach((sk, idx) => {
        const bx = rowStartX + idx * (btnW + gap);
        const usable = engine.canUsePlayerSkill(active.id, sk.slot);
        const isSelected =
          (this.inputMode.kind === 'skill' && this.inputMode.slot === sk.slot) ||
          (this.inputMode.kind === 'ultimate' &&
            this.inputMode.casterId === active.id &&
            sk.slot === 5);

        drawRankDots(this, bx, skillY - 38, sk.usable_ranks, usable ? PALETTE.gold : 0x5d6575);

        const costLabel =
          sk.type === 'ultimate'
            ? '大招'
            : sk.sp_cost < 0
              ? '+1SP'
              : '-1SP';
        const shortName = sk.name.includes('·')
          ? sk.name.split('·')[1]
          : sk.name.split('，')[0].slice(0, 6);
        const frameIdx = getSkillIconFrame(active.configId, sk.slot);
        const hasIcon = frameIdx !== null && this.textures.exists('skill_icons');
        const btn = createButton(this, {
          x: bx,
          y: skillY,
          width: btnW,
          height: 62,
          label: hasIcon ? '' : `${shortName}\n${costLabel}`,
          fontSize: '11px',
          fillColor: isSelected
            ? PALETTE.gold
            : sk.type === 'ultimate'
              ? 0x7c5c26
              : PALETTE.panelLight,
          strokeColor: usable ? PALETTE.gold : PALETTE.disabled,
          textColor: isSelected ? '#1E232C' : PALETTE.textHex,
          disabled: !usable,
          onClick: () => this.onSkillButtonClicked(active, sk),
          onLongPress: () => this.showSkillTooltip(sk, bx, consoleTop - 8),
          onLongPressEnd: () => this.hideSkillTooltip(),
        });

        if (hasIcon && frameIdx !== null) {
          const icon = this.add.image(0, -6, 'skill_icons', frameIdx);
          icon.setDisplaySize(44, 44);
          if (!usable) {
            icon.setAlpha(0.38);
            icon.setTint(0x7c8696);
          }
          const caption = createCrispText(this, 0, 21, `${shortName.slice(0, 4)} ${costLabel}`, {
            fontSize: '9px',
            fontStyle: 'bold',
            color: usable ? (isSelected ? '#1E232C' : PALETTE.textHex) : '#8892A0',
          }).setOrigin(0.5);
          btn.add([icon, caption]);
        }

        // PC 端鼠标悬停详情浮窗
        btn.on('pointerover', (ptr: Phaser.Input.Pointer) => {
          if (!ptr.wasTouch) this.showSkillTooltip(sk, bx, consoleTop - 8);
        });
        btn.on('pointerout', () => this.hideSkillTooltip());
      });

      // 底部辅助按钮：移动 / 防御 / 道具 / 撤退
      const auxY = consoleTop + consoleH - 26;
      const auxW = Math.floor((midW - 36) / 4);
      const canMove =
        !active.usedFreeMoveThisRound &&
        [active.ranks[0] - 1, active.ranks[0] + 1].some((r) =>
          canFreeMoveTo(engine.state.units, active, r),
        );
      const totalItems = Object.values(engine.state.carriedItems).reduce((a, b) => a + b, 0);

      const auxButtons = [
        {
          label: `移动(${active.usedFreeMoveThisRound ? 0 : 1})`,
          disabled: !canMove,
          active: this.inputMode.kind === 'free_move',
          onClick: () => {
            if (this.inputMode.kind === 'free_move') {
              this.inputMode = { kind: 'idle' };
            } else {
              const validRanks = [active.ranks[0] - 1, active.ranks[0] + 1].filter((r) =>
                canFreeMoveTo(engine.state.units, active, r),
              );
              this.inputMode = { kind: 'free_move', validRanks };
              this.statusBanner = '请选择高亮相邻站位进行换位（附加动作）';
            }
            this.renderBattle();
          },
        },
        {
          label: '防御(+1SP)',
          disabled: false,
          active: false,
          onClick: () => {
            this.inputMode = { kind: 'idle' };
            const evs = engine.executeDefend();
            this.renderBattle();
            this.spawnEventPopups(evs);
            this.checkIfBattleFinished();
          },
        },
        {
          label: `道具(${totalItems})`,
          disabled: active.usedItemThisTurn || totalItems <= 0,
          active: this.showItemPicker || this.inputMode.kind === 'item',
          onClick: () => {
            this.showItemPicker = !this.showItemPicker;
            this.renderBattle();
          },
        },
        {
          label: '撤退',
          disabled: false,
          active: false,
          onClick: () => {
            engine.executeRetreat();
            this.checkIfBattleFinished();
          },
        },
      ];

      auxButtons.forEach((b, idx) => {
        const ax = midX + 12 + idx * (auxW + 4) + auxW / 2;
        createButton(this, {
          x: ax,
          y: auxY,
          width: auxW,
          height: 36,
          label: b.label,
          fontSize: '12px',
          fillColor: b.active ? PALETTE.jade : PALETTE.panelLight,
          disabled: b.disabled,
          onClick: b.onClick,
        });
      });

      if (this.showItemPicker) {
        this.drawItemPickerPopup(midX + midW / 2, consoleTop - 44);
      }
    }

    // 右区：探索进度小地图
    drawPanel(this, rightX, consoleTop, rightW, consoleH, PALETTE.gold, PALETTE.panel, 0.95);
    createCrispText(this, rightX + 12, consoleTop + 12, '探索进度', {
      fontSize: '13px',
      fontStyle: 'bold',
      color: PALETTE.goldHex,
    });

    const nodes = this.stageRun.stage.nodes;
    const stepX = (rightW - 36) / Math.max(1, nodes.length - 1);
    const mapY = consoleTop + Math.round(consoleH * 0.56);
    const lineG = this.add.graphics();
    lineG.lineStyle(2, PALETTE.gold, 0.5);
    lineG.lineBetween(rightX + 18, mapY, rightX + rightW - 18, mapY);

    nodes.forEach((n, idx) => {
      const nx = Math.round(rightX + 18 + idx * stepX);
      const isHere = idx === this.stageRun.nodeIndex;
      const done = idx < this.stageRun.nodeIndex;
      const icon =
        n.type === 'battle'
          ? '⚔'
          : n.type === 'elite'
            ? '☠'
            : n.type === 'chest'
              ? '✦'
              : n.type === 'rest'
                ? '⛺'
                : '♛';
      const dot = this.add.circle(
        nx,
        mapY,
        isHere ? 12 : 9,
        isHere ? PALETTE.gold : done ? PALETTE.jade : PALETTE.panelLight,
      );
      dot.setStrokeStyle(1.5, PALETTE.gold);
      createCrispText(this, nx, mapY, icon, {
        fontSize: isHere ? '12px' : '10px',
        color: isHere ? '#1E232C' : PALETTE.textHex,
      }).setOrigin(0.5);
      if (isHere) {
        createCrispText(this, nx, mapY + 22, 'HERE', {
          fontSize: '9px',
          fontStyle: 'bold',
          color: PALETTE.goldHex,
        }).setOrigin(0.5);
      }
    });
  }

  private getUnitSpriteKey(u: BattleUnit): string | null {
    if (u.side === 'player') {
      const key = `char_${u.configId}_battle`;
      return this.textures.exists(key) ? key : null;
    }
    const enemyMap: Record<string, string> = {
      everwinter_shadewalker: 'enemy_shadewalker',
      frostspawn: 'enemy_frostspawn',
      ice_out_of_space: 'enemy_frostspawn',
      automaton_hound: 'enemy_hound',
      silvermane_soldier: 'enemy_silvermane_soldier',
      silvermane_guard_summon: 'enemy_silvermane_soldier',
      silvermane_lieutenant: 'enemy_silvermane_lieutenant',
      automaton_beetle: 'enemy_automaton_beetle',
      automaton_grizzly: 'enemy_automaton_grizzly',
      svarog: 'enemy_svarog',
      auxiliary_robot_arm: 'enemy_robot_arm',
      ice_pillar: 'enemy_ice_pillar',
      cocolia: 'enemy_cocolia',
    };
    const key = enemyMap[u.configId];
    return key && this.textures.exists(key) ? key : null;
  }

  private getUnitTargetHeight(u: BattleUnit): number {
    if (u.side === 'player') return 114;
    switch (u.configId) {
      case 'cocolia':
        return 162;
      case 'svarog':
        return 154;
      case 'automaton_grizzly':
        return 134;
      case 'silvermane_lieutenant':
      case 'ice_out_of_space':
        return 126;
      case 'ice_pillar':
        return 118;
      case 'automaton_hound':
      case 'automaton_beetle':
        return 92;
      case 'auxiliary_robot_arm':
        return 64;
      default:
        return 112;
    }
  }

  private drawBattleUnit(u: BattleUnit, x: number, y: number, w: number, h: number): void {
    const engine = this.engine!;
    const isActive = engine.state.activeUnitId === u.id;
    const isValidTarget =
      (this.inputMode.kind === 'skill' && this.inputMode.validTargetIds.has(u.id)) ||
      (this.inputMode.kind === 'ultimate' && this.inputMode.validTargetIds.has(u.id)) ||
      (this.inputMode.kind === 'item' && this.inputMode.validTargetIds.has(u.id));

    const isFreeMoveSwapTarget =
      this.inputMode.kind === 'free_move' &&
      u.side === 'player' &&
      u.ranks.length > 0 &&
      this.inputMode.validRanks.includes(u.ranks[0]);

    const borderColor = isValidTarget || isFreeMoveSwapTarget
      ? 0x52f2c8
      : isActive
        ? PALETTE.gold
        : u.side === 'player'
          ? PALETTE.jade
          : 0x7a4242;

    const unitContainer = this.add.container(x, y);
    const spriteKey = this.getUnitSpriteKey(u);

    const onSelect = () => {
      if (isFreeMoveSwapTarget) {
        this.performFreeMove(u.ranks[0]);
      } else {
        this.onTargetUnitClicked(u.id);
      }
    };

    if (spriteKey) {
      // 地面投影与当前回合/目标高亮圈
      const shadow = this.add.ellipse(0, h * 0.42, w * 0.85, 16, 0x000000, 0.48);
      unitContainer.add(shadow);

      if (isActive || isValidTarget || isFreeMoveSwapTarget) {
        const ring = this.add.ellipse(
          0,
          h * 0.42,
          w * 0.96,
          20,
          borderColor,
          0.22,
        );
        ring.setStrokeStyle(2.5, borderColor, 0.95);
        unitContainer.add(ring);
      }

      const sp = this.add.image(0, h * 0.4, spriteKey).setOrigin(0.5, 1);
      const targetHeight = this.getUnitTargetHeight(u);
      sp.setScale(targetHeight / sp.height);
      if (u.configId === 'ice_out_of_space') {
        sp.setTint(0xb8e6ff);
      }

      if (isValidTarget || isFreeMoveSwapTarget) {
        sp.setInteractive({ useHandCursor: true });
        sp.on('pointerdown', onSelect);
      }
      unitContainer.add(sp);
    } else {
      // 尚未生成立绘的 Wave 2 敌人保留风格化卡片占位
      const card = this.add.rectangle(0, 0, w, h, PALETTE.panel, 0.92);
      card.setStrokeStyle(isValidTarget || isActive || isFreeMoveSwapTarget ? 3 : 1.5, borderColor);
      if (isValidTarget || isFreeMoveSwapTarget) {
        card.setInteractive({ useHandCursor: true });
        card.on('pointerdown', onSelect);
      }
      const avatar = this.add.circle(0, -h * 0.15, Math.min(20, h * 0.22), ELEMENT_COLORS[u.element], 0.88);
      const nameTxt = createCrispText(this, 0, h * 0.14, u.name.slice(0, 6), {
        fontSize: '12px',
        fontStyle: 'bold',
        color: PALETTE.textHex,
      }).setOrigin(0.5);
      unitContainer.add([card, avatar, nameTxt]);
    }

    // HP 条 + 白色护盾条
    const barW = w - 10;
    const barY = h * 0.46;
    const hpPct = Math.max(0, u.hp / u.maxHp);
    const shieldVal = u.statuses.find((s) => s.id === 'shield')?.value ?? 0;
    const shieldPct = Math.min(1, shieldVal / u.maxHp);

    const barG = this.add.graphics();
    barG.fillStyle(0x141820, 0.95);
    barG.fillRect(-barW / 2, barY, barW, 8);
    barG.fillStyle(u.side === 'player' ? PALETTE.hpGreen : PALETTE.hpRed, 1);
    barG.fillRect(-barW / 2, barY, Math.round(barW * hpPct), 8);
    if (shieldPct > 0) {
      barG.fillStyle(PALETTE.shieldWhite, 0.95);
      barG.fillRect(-barW / 2, barY - 3, Math.round(barW * shieldPct), 3);
    }

    const hpTxt = createCrispText(this, 0, barY + 14, `${u.hp}/${u.maxHp}`, {
      fontSize: '10px',
      color: '#E6EDF3',
      stroke: '#0D1016',
      strokeThickness: 2,
    }).setOrigin(0.5);

    unitContainer.add([barG, hpTxt]);
    this.unitContainers.set(u.id, unitContainer);
    if (!u.fixed) {
      addBreathingTween(this, unitContainer, (u.ranks[0] ?? 1) + (u.side === 'enemy' ? 2 : 0));
    }

    // 状态标签
    if (u.statuses.length > 0) {
      const tags = u.statuses
        .slice(0, 4)
        .map((s) => STATUS_LABELS[s.id] ?? s.id)
        .join(' ');
      createCrispText(this, x, y - h / 2 - 10, tags, {
        fontSize: '10px',
        color: PALETTE.goldHex,
        backgroundColor: '#1E232C',
        padding: { x: 3, y: 1 },
      }).setOrigin(0.5);
    }

    // 蓄力 Boss 韧性条
    if (u.charge) {
      const tPct = u.charge.toughness / u.charge.maxToughness;
      const tG = this.add.graphics();
      tG.fillStyle(0x2a1c1c, 1);
      tG.fillRect(x - barW / 2, y - h / 2 - 26, barW, 8);
      tG.fillStyle(0xffaa33, 1);
      tG.fillRect(x - barW / 2, y - h / 2 - 26, Math.round(barW * tPct), 8);
      createCrispText(
        this,
        x,
        y - h / 2 - 36,
        `蓄力「${u.charge.skillName}」 韧性 ${u.charge.toughness}`,
        { fontSize: '10px', fontStyle: 'bold', color: '#FFCC66' },
      ).setOrigin(0.5);
    }

    // 我方角色终结技常驻快捷插队按钮（能量满 100 高亮）
    if (u.side === 'player' && engine.canUsePlayerSkill(u.id, 5)) {
      const ultSkill = u.playerSkills!.find((s) => s.slot === 5)!;
      createButton(this, {
        x,
        y: y - h / 2 - 28,
        width: 68,
        height: 22,
        label: '★ 终结技',
        fontSize: '10px',
        fillColor: PALETTE.gold,
        textColor: '#1E232C',
        onClick: () => this.onUltimateShortcutClicked(u, ultSkill),
      });
    }
  }

  // =========================================================================
  // 交互处理
  // =========================================================================

  private performFreeMove(targetRank: number): void {
    if (!this.engine) return;
    const evs = this.engine.executeFreeMove(targetRank);
    this.inputMode = { kind: 'idle' };
    this.statusBanner = '';
    this.renderBattle();
    this.spawnEventPopups(evs);
  }

  private onSkillButtonClicked(caster: BattleUnit, sk: CharacterSkillConfig): void {
    const engine = this.engine!;
    if (sk.type === 'ultimate') {
      this.onUltimateShortcutClicked(caster, sk);
      return;
    }

    if (sk.target_type === 'self' || sk.target_type === 'aoe' || sk.target_type === 'ally_all') {
      this.inputMode = { kind: 'idle' };
      const evs = engine.executeSkill(sk.slot);
      this.renderBattle();
      this.spawnEventPopups(evs);
      this.checkIfBattleFinished();
      return;
    }

    const valid = getValidTargetUnits(engine.state.units, caster, sk.target_type, sk.target_ranks);
    if (valid.length === 1) {
      this.inputMode = { kind: 'idle' };
      const evs = engine.executeSkill(sk.slot, valid[0].id);
      this.renderBattle();
      this.spawnEventPopups(evs);
      this.checkIfBattleFinished();
      return;
    }

    this.inputMode = {
      kind: 'skill',
      slot: sk.slot,
      skill: sk,
      validTargetIds: new Set(valid.map((v) => v.id)),
    };
    this.statusBanner = `请选择「${sk.name}」目标`;
    this.renderBattle();
  }

  private onUltimateShortcutClicked(caster: BattleUnit, ult: CharacterSkillConfig): void {
    const engine = this.engine!;
    if (ult.target_type === 'self' || ult.target_type === 'aoe' || ult.target_type === 'ally_all') {
      this.inputMode = { kind: 'idle' };
      const evs = engine.queueUltimate(caster.id);
      this.renderBattle();
      this.spawnEventPopups(evs);
      this.checkIfBattleFinished();
      return;
    }

    const valid = getValidTargetUnits(engine.state.units, caster, ult.target_type, ult.target_ranks);
    if (valid.length === 1) {
      this.inputMode = { kind: 'idle' };
      const evs = engine.queueUltimate(caster.id, valid[0].id);
      this.renderBattle();
      this.spawnEventPopups(evs);
      this.checkIfBattleFinished();
      return;
    }

    this.inputMode = {
      kind: 'ultimate',
      casterId: caster.id,
      skill: ult,
      validTargetIds: new Set(valid.map((v) => v.id)),
    };
    this.statusBanner = `请选择「${ult.name}」插队目标`;
    this.renderBattle();
  }

  private onTargetUnitClicked(targetId: string): void {
    const engine = this.engine;
    if (!engine) return;
    let evs: BattleEvent[] = [];

    if (this.inputMode.kind === 'skill') {
      evs = engine.executeSkill(this.inputMode.slot, targetId);
    } else if (this.inputMode.kind === 'ultimate') {
      evs = engine.queueUltimate(this.inputMode.casterId, targetId);
    } else if (this.inputMode.kind === 'item') {
      evs = engine.useItem(this.inputMode.itemId, targetId);
    }

    this.inputMode = { kind: 'idle' };
    this.statusBanner = '';
    this.renderBattle();
    this.spawnEventPopups(evs);
    this.checkIfBattleFinished();
  }

  private drawItemPickerPopup(cx: number, y: number): void {
    const engine = this.engine!;
    const cfg = this.registry.get('gameConfig') as GameConfig;
    const available = cfg.items.filter((it) => (engine.state.carriedItems[it.id] ?? 0) > 0);
    const popupW = Math.max(220, available.length * 116 + 16);
    drawPanel(this, cx - popupW / 2, y - 24, popupW, 48, PALETTE.gold, PALETTE.panel, 0.98);

    available.forEach((it, idx) => {
      const bx = cx - popupW / 2 + 64 + idx * 114;
      const cnt = engine.state.carriedItems[it.id] ?? 0;
      createButton(this, {
        x: bx,
        y,
        width: 106,
        height: 34,
        label: `${it.name} ×${cnt}`,
        fontSize: '11px',
        fillColor: PALETTE.jade,
        onClick: () => {
          this.showItemPicker = false;
          const players = engine.state.units.filter((u) => u.alive && u.side === 'player');
          this.inputMode = {
            kind: 'item',
            itemId: it.id,
            validTargetIds: new Set(players.map((p) => p.id)),
          };
          this.statusBanner = `请选择使用「${it.name}」的队友`;
          this.renderBattle();
        },
      });
    });
  }

  private showSkillTooltip(sk: CharacterSkillConfig, x: number, bottomY: number): void {
    this.hideSkillTooltip();
    const w = getGameWidth();
    const boxW = 240;
    const boxH = 74;
    const clampedX = Math.max(boxW / 2 + 12, Math.min(w - boxW / 2 - 12, x));

    const c = this.add.container(0, 0).setDepth(80);
    const panel = drawPanel(this, clampedX - boxW / 2, bottomY - boxH, boxW, boxH, PALETTE.gold, PALETTE.panel, 0.96);
    const title = createCrispText(this, clampedX - boxW / 2 + 10, bottomY - boxH + 8, sk.name, {
      fontSize: '13px',
      fontStyle: 'bold',
      color: PALETTE.goldHex,
    });
    const detail = createCrispText(
      this,
      clampedX - boxW / 2 + 10,
      bottomY - boxH + 28,
      `倍率 ${(sk.multiplier * 100).toFixed(0)}% | 削韧 ${sk.toughness_dmg}\n站位 [${sk.usable_ranks.join(',')}] → 目标 [${sk.target_ranks.join(',') || '自身'}] (${sk.target_type})`,
      { fontSize: '11px', color: PALETTE.textHex, lineSpacing: 4 },
    );
    c.add([panel, title, detail]);
    this.tooltipContainer = c;
  }

  private hideSkillTooltip(): void {
    this.tooltipContainer?.destroy(true);
    this.tooltipContainer = undefined;
  }

  private spawnEventPopups(events: BattleEvent[]): void {
    const engine = this.engine;
    let offset = 0;
    let shook = false;

    const STATUS_FLOAT_TEXT: Record<string, { label: string; color: string }> = {
      slow: { label: 'SLOWED', color: '#7CC6FF' },
      frozen: { label: 'FROZEN!', color: '#7CE8FF' },
      stun: { label: 'STUNNED!', color: '#FFD166' },
      bleed: { label: 'BLEED', color: '#FF6B81' },
      taunt: { label: 'TAUNT', color: '#C9A66B' },
      sealed: { label: 'SEALED!', color: '#FF8A65' },
      atk_down: { label: 'ATK DOWN', color: '#B8B8FF' },
    };

    for (const ev of events) {
      if (ev.type === 'SkillUsed') {
        const caster = engine?.getUnit(ev.unitId);
        const casterContainer = this.unitContainers.get(ev.unitId);
        if (caster && casterContainer) {
          playAttackLunge(this, casterContainer, caster.side === 'player');
        }
        if (ev.isUltimate && caster) {
          audioManager.play('ultimate');
          playUltimateBanner(this, caster.name, ev.skillName, caster.element);
          shook = true;
        }
      } else if (ev.type === 'DefendExecuted') {
        audioManager.play('shield');
        const pos = this.unitPositions.get(ev.unitId);
        if (pos) this.floatText(pos.x, pos.y - 38, 'DEFEND', '#DCEBFF');
      } else if (ev.type === 'CounterTriggered') {
        const pos = this.unitPositions.get(ev.unitId);
        if (pos) this.floatText(pos.x, pos.y - 44, 'COUNTER!', '#FFD166');
      } else if (ev.type === 'DamageDealt') {
        const pos = this.unitPositions.get(ev.targetId);
        const targetContainer = this.unitContainers.get(ev.targetId);
        const attacker = engine?.getUnit(ev.attackerId);
        audioManager.play(ev.isCrit ? 'crit' : 'hit');
        if (targetContainer) {
          playHitShake(this, targetContainer, ev.isCrit);
        }
        if (pos) {
          if (ev.source === 'skill' || ev.source === 'counter') {
            playWeaponVfx(this, pos.x, pos.y, attacker?.element ?? 'physical', ev.isCrit);
          }
          if (ev.isCrit && !shook) {
            this.cameras.main.shake(120, 0.0035);
            shook = true;
          }
          const text = ev.isCrit ? `CRIT! -${ev.damage}` : `-${ev.damage}`;
          this.floatText(pos.x, pos.y - 30 - offset, text, ev.isCrit ? '#FFD166' : '#FF7B7B');
          offset = (offset + 14) % 42;
        }
      } else if (ev.type === 'HealApplied' && ev.amount > 0) {
        audioManager.play('heal');
        const pos = this.unitPositions.get(ev.targetId);
        if (pos) this.floatText(pos.x, pos.y - 36, `+${ev.amount}`, '#5CF29B');
      } else if (ev.type === 'ShieldApplied') {
        audioManager.play('shield');
        const pos = this.unitPositions.get(ev.targetId);
        if (pos) this.floatText(pos.x, pos.y - 42, `护盾 +${ev.amount}`, '#DCEBFF');
      } else if (ev.type === 'StatusApplied') {
        const info = STATUS_FLOAT_TEXT[ev.status];
        const pos = this.unitPositions.get(ev.targetId);
        if (info && pos) {
          this.floatText(pos.x, pos.y - 48, info.label, info.color);
        }
      } else if (ev.type === 'ChargeBroken') {
        audioManager.play('break');
        this.cameras.main.shake(200, 0.005);
        shook = true;
        const pos = this.unitPositions.get(ev.unitId);
        if (pos) this.floatText(pos.x, pos.y - 54, 'BREAK!', '#FFD166');
      } else if (ev.type === 'BattleEnded') {
        if (ev.winner === 'player') audioManager.play('victory');
        else if (ev.winner === 'enemy') audioManager.play('defeat');
      }
    }
  }

  private floatText(x: number, y: number, text: string, color: string): void {
    const obj = createCrispText(this, x, y, text, {
      fontSize: '14px',
      fontStyle: 'bold',
      color,
      stroke: '#11151C',
      strokeThickness: 3,
    })
      .setOrigin(0.5)
      .setDepth(90);

    this.tweens.add({
      targets: obj,
      y: y - 34,
      alpha: 0,
      duration: 950,
      ease: 'Cubic.easeOut',
      onComplete: () => obj.destroy(),
    });
  }

  // =========================================================================
  // 旁白 / 节点事件 / 结算弹窗
  // =========================================================================

  private showNarrativeOverlay(
    title: string,
    body: string,
    btnLabel: string,
    onContinue: () => void,
    bgKey?: string,
  ): void {
    this.children.removeAll(true);
    const w = getGameWidth();
    if (bgKey && this.textures.exists(bgKey)) {
      const img = this.add.image(w / 2, GAME_HEIGHT / 2, bgKey);
      img.setScale(Math.max(w / img.width, GAME_HEIGHT / img.height));
      this.add.rectangle(w / 2, GAME_HEIGHT / 2, w, GAME_HEIGHT, 0x0e1218, 0.35);
      // 结局插画模式：下方半透明叙事条，保留上方完整画幅
      drawPanel(this, w / 2 - 320, GAME_HEIGHT - 165, 640, 145, PALETTE.gold, PALETTE.panel, 0.88);
      createCrispText(this, w / 2, GAME_HEIGHT - 140, title, {
        fontSize: '18px',
        fontStyle: 'bold',
        color: PALETTE.goldHex,
      }).setOrigin(0.5);
      createCrispText(this, w / 2, GAME_HEIGHT - 102, body, {
        fontSize: '14px',
        color: PALETTE.textHex,
        align: 'center',
        wordWrap: { width: 580 },
      }).setOrigin(0.5);
      createButton(this, {
        x: w / 2,
        y: GAME_HEIGHT - 46,
        width: 180,
        height: 40,
        label: btnLabel,
        onClick: onContinue,
      });
      return;
    }

    this.add.rectangle(w / 2, GAME_HEIGHT / 2, w, GAME_HEIGHT, PALETTE.bg, 1);
    drawPanel(this, w / 2 - 270, GAME_HEIGHT / 2 - 125, 540, 250, PALETTE.gold, PALETTE.panel, 0.96);

    createCrispText(this, w / 2, GAME_HEIGHT / 2 - 84, title, {
      fontSize: '20px',
      fontStyle: 'bold',
      color: PALETTE.goldHex,
    }).setOrigin(0.5);

    createCrispText(this, w / 2, GAME_HEIGHT / 2 - 10, body, {
      fontSize: '14px',
      color: PALETTE.textHex,
      align: 'center',
      wordWrap: { width: 470 },
      lineSpacing: 8,
    }).setOrigin(0.5);

    createButton(this, {
      x: w / 2,
      y: GAME_HEIGHT / 2 + 80,
      width: 180,
      height: 46,
      label: btnLabel,
      onClick: onContinue,
    });
  }

  private showSettlementOverlay(s: StageRunSettlement): void {
    this.children.removeAll(true);
    const w = getGameWidth();
    this.add.rectangle(w / 2, GAME_HEIGHT / 2, w, GAME_HEIGHT, PALETTE.bg, 1);
    drawPanel(this, w / 2 - 280, GAME_HEIGHT / 2 - 155, 560, 310, PALETTE.gold, PALETTE.panel, 0.98);

    const header =
      s.outcome === 'victory'
        ? `通关成功 · ${s.stageName}`
        : s.outcome === 'retreat'
          ? `已撤退 · ${s.stageName}`
          : `全灭撤离 · ${s.stageName}`;

    createCrispText(this, w / 2, GAME_HEIGHT / 2 - 118, header, {
      fontSize: '22px',
      fontStyle: 'bold',
      color: s.outcome === 'victory' ? PALETTE.goldHex : PALETTE.dangerHex,
    }).setOrigin(0.5);

    const r = s.rewards;
    const lines = [
      `推进节点：${s.nodesCleared} / ${s.totalNodes}${r.isFirstClear ? '  （首次通关！）' : ''}`,
      `获得信用点：+${r.credits}    |    获得星琼：+${r.stellarJade}`,
      `掉落遗器：${r.relics.length} 件    |    掉落光锥：${r.lightCones.length} 把`,
    ];
    if (r.unlockedLevelCap) {
      lines.push(`★ 解锁队伍与装备等级上限：Lv.${r.unlockedLevelCap}`);
    }

    createCrispText(this, w / 2, GAME_HEIGHT / 2 - 22, lines.join('\n'), {
      fontSize: '14px',
      color: PALETTE.textHex,
      align: 'center',
      lineSpacing: 10,
    }).setOrigin(0.5);

    createButton(this, {
      x: w / 2 - 105,
      y: GAME_HEIGHT / 2 + 100,
      width: 180,
      height: 46,
      label: '再次挑战 (Replay)',
      fillColor: PALETTE.jade,
      onClick: () =>
        this.scene.restart({ stageId: this.stageId, carriedItems: {} }),
    });

    createButton(this, {
      x: w / 2 + 105,
      y: GAME_HEIGHT / 2 + 100,
      width: 180,
      height: 46,
      label: '返回选关地图',
      fillColor: PALETTE.panelLight,
      onClick: () => this.scene.start('StageSelectScene', { stageId: this.stageId }),
    });
  }
}
