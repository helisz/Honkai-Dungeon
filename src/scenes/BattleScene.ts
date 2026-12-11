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
  playActionCameraFocus,
  playAttackLunge,
  playHitShake,
  playUltimateBanner,
  playWeaponVfx,
} from '../view/battleEffects';
import {
  createButton,
  drawPanel,
  drawRankDots,
  drawSceneBackdrop,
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
  private stageContainer?: Phaser.GameObjects.Container;
  private stageOrigin = { x: 0, y: 0 };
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
    this.stageContainer = undefined;
    this.unitPositions.clear();
    this.unitContainers.clear();

    const engine = this.engine;
    if (!engine) return;

    const w = getGameWidth();
    const safe = getSafeAreaInsets(this.game.canvas);
    const cfg = this.registry.get('gameConfig') as GameConfig;
    const save = this.registry.get('saveData') as SaveData;

    const consoleTop = 378;
    const stageOriginX = Math.round(w / 2);
    const stageOriginY = Math.round(consoleTop / 2);
    this.stageOrigin = { x: stageOriginX, y: stageOriginY };

    // 独立舞台容器（仅包含背景、站位底座与战斗单位；攻击聚焦仅缩放此容器，不影响顶部/底部 UI）
    const stageContainer = this.add.container(stageOriginX, stageOriginY).setDepth(5);
    this.stageContainer = stageContainer;

    // 舞台背景（预留四周余量，确保轻微放大与平移不露黑边）
    const stageBgKey =
      this.stageId === '1-2'
        ? 'bg_silvermane_trench'
        : this.stageId === '1-3'
          ? 'bg_great_mine'
          : this.stageId === '1-4'
            ? 'bg_everwinter_hill'
            : 'bg_snowfield';
    if (this.textures.exists(stageBgKey)) {
      const bgImg = this.add.image(0, 0, stageBgKey);
      const scale = Math.max((w + 96) / bgImg.width, (consoleTop + 48) / bgImg.height);
      bgImg.setScale(scale);
      const bgTint = this.add.rectangle(0, 0, w + 120, consoleTop + 60, 0x121720, 0.25);
      stageContainer.add([bgImg, bgTint]);
    } else {
      const bg = this.add.graphics();
      bg.fillGradientStyle(0x1f2531, 0x1f2531, 0x2b303a, 0x26353a, 1);
      bg.fillRect(-stageOriginX - 60, -stageOriginY - 30, w + 120, consoleTop + 60);
      stageContainer.add(bg);
    }

    // 1. 顶部状态栏（无背景框，仅顶部柔和渐变压暗确保亮雪背景清晰，固定在 depth 50）
    const topScrim = this.add.graphics().setDepth(46);
    topScrim.fillGradientStyle(0x070a10, 0x070a10, 0x070a10, 0x070a10, 0.56, 0.56, 0, 0);
    topScrim.fillRect(0, 0, w, 72);
    const topStroke = { stroke: '#0B0F17', strokeThickness: 4 };

    // 顶左：关卡与节点进度（避开左上角 DEV 按钮）
    createCrispText(
      this,
      safe.left + 66,
      14,
      `${this.stageRun.stage.name} · 节点 ${this.stageRun.nodeIndex + 1}/${this.stageRun.stage.nodes.length}`,
      { fontSize: '15px', fontStyle: 'bold', color: PALETTE.goldHex, ...topStroke },
    ).setDepth(50);
    createCrispText(this, safe.left + 66, 36, `第 ${engine.state.round} 轮  ${this.statusBanner}`, {
      fontSize: '13px',
      fontStyle: 'bold',
      color: PALETTE.jadeHex,
      ...topStroke,
    }).setDepth(50);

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
    createCrispText(this, centerX, 16, `行动序: ${queueNames}`, {
      fontSize: '14px',
      fontStyle: 'bold',
      color: '#FFFFFF',
      ...topStroke,
    })
      .setOrigin(0.5)
      .setDepth(50);

    // 5 颗菱形 SP 指示器（加大尺寸 + 描边）
    const spG = this.add.graphics().setDepth(50);
    const spStartX = centerX - 72;
    for (let i = 0; i < engine.state.maxSp; i++) {
      const dx = spStartX + i * 26;
      const dy = 42;
      const filled = i < engine.state.sp;
      spG.fillStyle(filled ? PALETTE.gold : 0x262c38, 0.95);
      spG.fillPoints(
        [
          new Phaser.Geom.Point(dx, dy - 9),
          new Phaser.Geom.Point(dx + 9, dy),
          new Phaser.Geom.Point(dx, dy + 9),
          new Phaser.Geom.Point(dx - 9, dy),
        ],
        true,
      );
      spG.lineStyle(2, PALETTE.gold, 1);
      spG.strokePoints(
        [
          new Phaser.Geom.Point(dx, dy - 9),
          new Phaser.Geom.Point(dx + 9, dy),
          new Phaser.Geom.Point(dx, dy + 9),
          new Phaser.Geom.Point(dx - 9, dy),
        ],
        true,
        true,
      );
    }
    createCrispText(this, spStartX + 138, 42, `SP ${engine.state.sp}/${engine.state.maxSp}`, {
      fontSize: '15px',
      color: PALETTE.goldHex,
      fontStyle: 'bold',
      ...topStroke,
    })
      .setOrigin(0, 0.5)
      .setDepth(50);

    // 顶右：货币（加粗放大）
    createCrispText(
      this,
      w - safe.right - 20,
      24,
      `信用点 ${save.credits}  |  星琼 ${save.stellarJade}`,
      { fontSize: '14px', fontStyle: 'bold', color: '#F5F7FA', ...topStroke },
    )
      .setOrigin(1, 0.5)
      .setDepth(50);

    // 2. 中央战斗舞台（放大 1.5x 角色/敌人，贴近顶部 HUD 与底部控制台）
    const groundY = 324;
    const slotW = 94;
    const slotGap = 10;
    const sideGap = 44;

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

    // 绘制 4v4 站位底座（放入 stageContainer，随舞台层一同缩放）
    const rankBaseY = groundY + 38;
    const localRankBaseY = rankBaseY - stageOriginY;
    for (let r = 1; r <= 4; r++) {
      const px = getPlayerRankX(r) - stageOriginX;
      const ex = getEnemyRankX(r) - stageOriginX;
      const isMoveTarget =
        this.inputMode.kind === 'free_move' && this.inputMode.validRanks.includes(r);

      const pBase = this.add.rectangle(
        px,
        localRankBaseY,
        slotW - 8,
        16,
        isMoveTarget ? PALETTE.jade : 0x1a202a,
        0.92,
      );
      pBase.setStrokeStyle(1.5, isMoveTarget ? PALETTE.gold : 0x454e5e);
      if (isMoveTarget) {
        pBase.setInteractive({ useHandCursor: true });
        pBase.on('pointerdown', () => this.performFreeMove(r));
      }
      const pTxt = createCrispText(this, px, localRankBaseY, `${r}`, {
        fontSize: '12px',
        fontStyle: 'bold',
        color: isMoveTarget ? '#FFFFFF' : PALETTE.mutedHex,
      }).setOrigin(0.5);

      const eBase = this.add.rectangle(ex, localRankBaseY, slotW - 8, 16, 0x1a202a, 0.92);
      eBase.setStrokeStyle(1.5, 0x454e5e);
      const eTxt = createCrispText(this, ex, localRankBaseY, `${r}`, {
        fontSize: '12px',
        fontStyle: 'bold',
        color: PALETTE.mutedHex,
      }).setOrigin(0.5);

      stageContainer.add([pBase, pTxt, eBase, eTxt]);
    }

    // 渲染所有存活单位（脚底统一对齐 groundY）
    for (const u of engine.state.units) {
      if (!u.alive) continue;
      let ux = centerX;
      let uy = groundY;
      let boxW = slotW - 8;

      if (u.attachedToUnitId) {
        const victim = engine.getUnit(u.attachedToUnitId);
        ux = victim ? getPlayerRankX(victim.ranks[0] ?? 1) : centerX;
        uy = groundY - 150;
        boxW = slotW - 14;
      } else if (u.side === 'player') {
        ux = getPlayerRankX(u.ranks[0]);
      } else if (u.size === 2 && u.ranks.length === 2) {
        ux = Math.round((getEnemyRankX(u.ranks[0]) + getEnemyRankX(u.ranks[1])) / 2);
        boxW = slotW * 2 + slotGap - 10;
      } else {
        ux = getEnemyRankX(u.ranks[0]);
      }

      this.unitPositions.set(u.id, { x: ux, y: uy - Math.round(this.getUnitTargetHeight(u) * 0.5) });
      this.drawBattleUnit(u, ux, uy, boxW);
    }

    // 3. 底部战术控制台（y: 378 ~ GAME_HEIGHT - safe.bottom - 6，固定在 depth 48~50，遮挡舞台下边界）
    const consoleBg = this.add.graphics().setDepth(48);
    consoleBg.fillStyle(PALETTE.panelDark, 1);
    consoleBg.fillRect(0, consoleTop - 2, w, GAME_HEIGHT - consoleTop + 2);
    consoleBg.lineStyle(2, PALETTE.gold, 0.85);
    consoleBg.lineBetween(0, consoleTop - 2, w, consoleTop - 2);
    consoleBg.lineStyle(1, PALETTE.frost, 0.22);
    consoleBg.lineBetween(0, consoleTop, w, consoleTop);

    const consoleH = GAME_HEIGHT - safe.bottom - consoleTop - 6;
    const totalW = w - safe.left - safe.right - 16;
    const leftW = Math.round(totalW * 0.25);
    const rightW = Math.round(totalW * 0.21);
    const midW = totalW - leftW - rightW - 16;

    const leftX = safe.left + 8;
    const midX = leftX + leftW + 8;
    const rightX = midX + midW + 8;

    // 左区：当前角色战术卡（黄铜肖像框 + HP 进度条 + 金色终结技能量环）
    drawPanel(this, leftX, consoleTop + 2, leftW, consoleH - 2, PALETTE.gold, PALETTE.panel, 0.96).setDepth(50);
    const active = engine.getActiveUnit();
    if (active && active.side === 'player') {
      const charCfg = cfg.party_characters.find((c) => c.id === active.configId);
      // 左侧黄铜小立绘肖像框
      const portSize = 54;
      const portX = leftX + 10;
      const portY = consoleTop + 14;
      drawPanel(this, portX, portY, portSize, portSize + 10, PALETTE.gold, PALETTE.panelDark, 0.96).setDepth(50);
      const portKey = `char_${active.configId}_battle`;
      if (this.textures.exists(portKey)) {
        const sp = this.add.image(portX + portSize / 2, portY + portSize + 6, portKey).setOrigin(0.5, 1).setDepth(50);
        sp.setScale(Math.min((portSize - 6) / sp.width, (portSize + 2) / sp.height));
      }

      const infoX = portX + portSize + 8;
      createCrispText(
        this,
        infoX,
        consoleTop + 14,
        `${active.name}`,
        { fontSize: '15px', fontStyle: 'bold', color: PALETTE.goldBrightHex },
      ).setDepth(50);
      createCrispText(
        this,
        infoX,
        consoleTop + 34,
        `${active.ranks[0]}号位 · ${charCfg ? PATH_LABELS[charCfg.path] : ''}/${ELEMENT_LABELS[active.element]}`,
        { fontSize: '11px', color: PALETTE.jadeHex },
      ).setDepth(50);

      // 清晰 HP 进度条
      const hpBarX = infoX;
      const hpBarY = consoleTop + 56;
      const hpBarW = Math.max(60, leftW - (infoX - leftX) - 56);
      const hpPct = Math.max(0, active.hp / active.maxHp);
      const hpG = this.add.graphics().setDepth(50);
      hpG.fillStyle(0x0b0f17, 0.95);
      hpG.fillRect(hpBarX, hpBarY, hpBarW, 10);
      hpG.fillStyle(PALETTE.hpGreen, 1);
      hpG.fillRect(hpBarX, hpBarY, Math.round(hpBarW * hpPct), 10);
      hpG.lineStyle(1, PALETTE.gold, 0.55);
      hpG.strokeRect(hpBarX, hpBarY, hpBarW, 10);

      createCrispText(
        this,
        hpBarX + hpBarW / 2,
        hpBarY + 5,
        `${active.hp}/${active.maxHp}`,
        { fontSize: '9px', fontStyle: 'bold', color: '#FFFFFF', stroke: '#090D14', strokeThickness: 2 },
      )
        .setOrigin(0.5)
        .setDepth(50);

      // 金色终结技能量圆环
      const ringX = leftX + leftW - 28;
      const ringY = consoleTop + 46;
      const ring = this.add.graphics().setDepth(50);
      ring.lineStyle(4, 0x2a3342, 1);
      ring.strokeCircle(ringX, ringY, 19);
      const pct = Math.min(1, active.energy / cfg.game_info.ultimate_energy_max);
      if (pct > 0) {
        ring.lineStyle(4, pct >= 1 ? PALETTE.goldBright : PALETTE.gold, 1);
        ring.beginPath();
        ring.arc(ringX, ringY, 19, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
        ring.strokePath();
      }
      createCrispText(this, ringX, ringY, `${active.energy}`, {
        fontSize: '11px',
        fontStyle: 'bold',
        color: pct >= 1 ? PALETTE.goldBrightHex : PALETTE.goldHex,
      })
        .setOrigin(0.5)
        .setDepth(50);

      const statusText =
        active.statuses.length > 0
          ? active.statuses.map((s) => `${STATUS_LABELS[s.id] ?? s.id}(${s.duration})`).join(' ')
          : '状态正常';
      createCrispText(this, leftX + 12, consoleTop + 92, statusText, {
        fontSize: '11px',
        color: active.statuses.length > 0 ? PALETTE.frostHex : PALETTE.mutedHex,
        wordWrap: { width: leftW - 24 },
      }).setDepth(50);
    }

    // 中区：4+1 技能栏 + 辅助按钮
    drawPanel(this, midX, consoleTop + 2, midW, consoleH - 2, PALETTE.jade, PALETTE.panel, 0.96).setDepth(50);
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

        drawRankDots(this, bx, skillY - 38, sk.usable_ranks, usable ? PALETTE.gold : 0x5d6575).setDepth(50);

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
        }).setDepth(50);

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
        }).setDepth(50);
      });

      if (this.showItemPicker) {
        this.drawItemPickerPopup(midX + midW / 2, consoleTop - 44);
      }
    }

    // 右区：探索进度小地图（带暗铁战术网格）
    drawPanel(this, rightX, consoleTop + 2, rightW, consoleH - 2, PALETTE.gold, PALETTE.panel, 0.96).setDepth(50);
    const gridG = this.add.graphics().setDepth(50);
    gridG.lineStyle(1, PALETTE.frost, 0.08);
    for (let gx = rightX + 16; gx < rightX + rightW - 8; gx += 20) {
      gridG.lineBetween(gx, consoleTop + 32, gx, consoleTop + consoleH - 10);
    }
    for (let gy = consoleTop + 36; gy < consoleTop + consoleH - 8; gy += 20) {
      gridG.lineBetween(rightX + 10, gy, rightX + rightW - 10, gy);
    }
    createCrispText(this, rightX + 12, consoleTop + 14, '探索进度', {
      fontSize: '13px',
      fontStyle: 'bold',
      color: PALETTE.goldHex,
    }).setDepth(50);

    const nodes = this.stageRun.stage.nodes;
    const stepX = (rightW - 36) / Math.max(1, nodes.length - 1);
    const mapY = consoleTop + Math.round(consoleH * 0.56);
    const lineG = this.add.graphics().setDepth(50);
    lineG.lineStyle(2, PALETTE.gold, 0.6);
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
      const dot = this.add
        .circle(
          nx,
          mapY,
          isHere ? 12 : 9,
          isHere ? PALETTE.gold : done ? PALETTE.jade : PALETTE.panelLight,
        )
        .setDepth(50);
      dot.setStrokeStyle(1.5, PALETTE.gold);
      createCrispText(this, nx, mapY, icon, {
        fontSize: isHere ? '12px' : '10px',
        color: isHere ? '#1E232C' : PALETTE.textHex,
      })
        .setOrigin(0.5)
        .setDepth(50);
      if (isHere) {
        createCrispText(this, nx, mapY + 22, 'HERE', {
          fontSize: '9px',
          fontStyle: 'bold',
          color: PALETTE.goldHex,
        })
          .setOrigin(0.5)
          .setDepth(50);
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
    if (u.side === 'player') return 172;
    switch (u.configId) {
      case 'cocolia':
        return 236;
      case 'svarog':
        return 228;
      case 'automaton_grizzly':
        return 196;
      case 'silvermane_lieutenant':
      case 'ice_out_of_space':
        return 186;
      case 'ice_pillar':
        return 172;
      case 'automaton_hound':
      case 'automaton_beetle':
        return 136;
      case 'auxiliary_robot_arm':
        return 92;
      default:
        return 166;
    }
  }

  private drawBattleUnit(u: BattleUnit, x: number, groundY: number, w: number): void {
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

    const stageContainer = this.stageContainer!;
    const localX = x - this.stageOrigin.x;
    const localGroundY = groundY - this.stageOrigin.y;
    const targetHeight = this.getUnitTargetHeight(u);
    const unitContainer = this.add.container(localX, localGroundY);
    stageContainer.add(unitContainer);
    const spriteKey = this.getUnitSpriteKey(u);

    const onSelect = () => {
      if (isFreeMoveSwapTarget) {
        this.performFreeMove(u.ranks[0]);
      } else {
        this.onTargetUnitClicked(u.id);
      }
    };

    if (spriteKey) {
      // 地面投影与当前回合/目标高亮圈（y = 0 为脚底）
      const shadow = this.add.ellipse(0, 0, w * 0.92, 18, 0x000000, 0.5);
      unitContainer.add(shadow);

      if (isActive || isValidTarget || isFreeMoveSwapTarget) {
        const ring = this.add.ellipse(0, 0, w * 1.04, 24, borderColor, 0.24);
        ring.setStrokeStyle(3, borderColor, 0.98);
        unitContainer.add(ring);
      }

      const sp = this.add.image(0, 2, spriteKey).setOrigin(0.5, 1);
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
      const cardH = Math.min(140, targetHeight);
      const card = this.add.rectangle(0, -cardH / 2, w, cardH, PALETTE.panel, 0.92);
      card.setStrokeStyle(isValidTarget || isActive || isFreeMoveSwapTarget ? 3 : 1.5, borderColor);
      if (isValidTarget || isFreeMoveSwapTarget) {
        card.setInteractive({ useHandCursor: true });
        card.on('pointerdown', onSelect);
      }
      const avatar = this.add.circle(0, -cardH * 0.62, 22, ELEMENT_COLORS[u.element], 0.88);
      const nameTxt = createCrispText(this, 0, -cardH * 0.3, u.name.slice(0, 6), {
        fontSize: '13px',
        fontStyle: 'bold',
        color: PALETTE.textHex,
      }).setOrigin(0.5);
      unitContainer.add([card, avatar, nameTxt]);
    }

    // HP 条 + 白色护盾条（紧贴脚底下方）
    const barW = w - 6;
    const barY = 7;
    const hpPct = Math.max(0, u.hp / u.maxHp);
    const shieldVal = u.statuses.find((s) => s.id === 'shield')?.value ?? 0;
    const shieldPct = Math.min(1, shieldVal / u.maxHp);

    const barG = this.add.graphics();
    barG.fillStyle(0x11151d, 0.95);
    barG.fillRect(-barW / 2, barY, barW, 9);
    barG.fillStyle(u.side === 'player' ? PALETTE.hpGreen : PALETTE.hpRed, 1);
    barG.fillRect(-barW / 2, barY, Math.round(barW * hpPct), 9);
    if (shieldPct > 0) {
      barG.fillStyle(PALETTE.shieldWhite, 0.95);
      barG.fillRect(-barW / 2, barY - 3, Math.round(barW * shieldPct), 3);
    }

    const hpTxt = createCrispText(this, 0, barY + 15, `${u.hp}/${u.maxHp}`, {
      fontSize: '11px',
      fontStyle: 'bold',
      color: '#FFFFFF',
      stroke: '#0B0F17',
      strokeThickness: 3,
    }).setOrigin(0.5);

    unitContainer.add([barG, hpTxt]);
    this.unitContainers.set(u.id, unitContainer);
    if (!u.fixed) {
      addBreathingTween(this, unitContainer, (u.ranks[0] ?? 1) + (u.side === 'enemy' ? 2 : 0));
    }

    const headY = Math.max(70, groundY - targetHeight - 8);
    const localHeadY = headY - this.stageOrigin.y;

    // 状态标签
    if (u.statuses.length > 0) {
      const tags = u.statuses
        .slice(0, 4)
        .map((s) => STATUS_LABELS[s.id] ?? s.id)
        .join(' ');
      const tagTxt = createCrispText(this, localX, localHeadY, tags, {
        fontSize: '11px',
        fontStyle: 'bold',
        color: PALETTE.goldHex,
        backgroundColor: '#161B24',
        padding: { x: 4, y: 2 },
      }).setOrigin(0.5);
      stageContainer.add(tagTxt);
    }

    // 蓄力 Boss 韧性条
    if (u.charge) {
      const tPct = u.charge.toughness / u.charge.maxToughness;
      const localTY = Math.max(66, headY - 14) - this.stageOrigin.y;
      const tG = this.add.graphics();
      tG.fillStyle(0x2a1c1c, 1);
      tG.fillRect(localX - barW / 2, localTY, barW, 9);
      tG.fillStyle(0xffaa33, 1);
      tG.fillRect(localX - barW / 2, localTY, Math.round(barW * tPct), 9);
      const tTxt = createCrispText(
        this,
        localX,
        localTY - 11,
        `蓄力「${u.charge.skillName}」 韧性 ${u.charge.toughness}`,
        {
          fontSize: '11px',
          fontStyle: 'bold',
          color: '#FFD166',
          stroke: '#0B0F17',
          strokeThickness: 3,
        },
      ).setOrigin(0.5);
      stageContainer.add([tG, tTxt]);
    }

    // 我方角色终结技常驻快捷插队按钮（能量满 100 高亮）
    if (u.side === 'player' && engine.canUsePlayerSkill(u.id, 5)) {
      const ultSkill = u.playerSkills!.find((s) => s.slot === 5)!;
      const ultBtn = createButton(this, {
        x: localX,
        y: Math.max(72, headY - 18) - this.stageOrigin.y,
        width: 74,
        height: 24,
        label: '★ 终结技',
        fontSize: '11px',
        fillColor: PALETTE.gold,
        textColor: '#1E232C',
        onClick: () => this.onUltimateShortcutClicked(u, ultSkill),
      });
      stageContainer.add(ultBtn);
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
    drawPanel(this, cx - popupW / 2, y - 24, popupW, 48, PALETTE.gold, PALETTE.panel, 0.98).setDepth(60);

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
      }).setDepth(60);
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
    const STATUS_FLOAT_TEXT: Record<string, { label: string; color: string }> = {
      slow: { label: 'SLOWED', color: '#7CC6FF' },
      frozen: { label: 'FROZEN!', color: '#7CE8FF' },
      stun: { label: 'STUNNED!', color: '#FFD166' },
      bleed: { label: 'BLEED', color: '#FF6B81' },
      taunt: { label: 'TAUNT', color: '#C9A66B' },
      sealed: { label: 'SEALED!', color: '#FF8A65' },
      atk_down: { label: 'ATK DOWN', color: '#B8B8FF' },
    };

    // 按每次行动（SkillUsed / DefendExecuted / CounterTriggered）分组，错峰 560ms 依次播放，
    // 让玩家清楚看到我方与敌方各自的进出冲刺、镜头聚焦与大号伤害数字。
    const groups: BattleEvent[][] = [];
    let cur: BattleEvent[] = [];
    for (const ev of events) {
      if (
        (ev.type === 'SkillUsed' || ev.type === 'DefendExecuted' || ev.type === 'CounterTriggered') &&
        cur.length > 0
      ) {
        groups.push(cur);
        cur = [];
      }
      cur.push(ev);
    }
    if (cur.length > 0) groups.push(cur);

    const playGroup = (group: BattleEvent[]) => {
      let offset = 0;
      let shook = false;

      for (const ev of group) {
        if (ev.type === 'SkillUsed') {
          const caster = engine?.getUnit(ev.unitId);
          const casterContainer = this.unitContainers.get(ev.unitId);
          const casterPos = this.unitPositions.get(ev.unitId);
          if (caster && casterContainer && casterContainer.active) {
            playAttackLunge(this, casterContainer, caster.side === 'player');
          }
          if (casterPos && this.stageContainer && this.stageContainer.active) {
            playActionCameraFocus(
              this,
              this.stageContainer,
              casterPos.x - this.stageOrigin.x,
              casterPos.y - this.stageOrigin.y,
              ev.isUltimate,
            );
          }
          if (ev.isUltimate && caster) {
            audioManager.play('ultimate');
            playUltimateBanner(this, caster.name, ev.skillName, caster.element);
            shook = true;
          }
        } else if (ev.type === 'DefendExecuted') {
          audioManager.play('shield');
          const pos = this.unitPositions.get(ev.unitId);
          if (pos) this.floatText(pos.x, pos.y - 30, 'DEFEND', '#DCEBFF', 22, 1550);
        } else if (ev.type === 'CounterTriggered') {
          const pos = this.unitPositions.get(ev.unitId);
          if (pos) this.floatText(pos.x, pos.y - 40, 'COUNTER!', '#FFD166', 24, 1600);
        } else if (ev.type === 'DamageDealt') {
          const pos = this.unitPositions.get(ev.targetId);
          const targetContainer = this.unitContainers.get(ev.targetId);
          const attacker = engine?.getUnit(ev.attackerId);
          // 命中特效与伤害数字稍滞后 130ms，刚好落在前冲顶点
          this.time.delayedCall(130, () => {
            if (!this.scene.isActive()) return;
            audioManager.play(ev.isCrit ? 'crit' : 'hit');
            if (targetContainer && targetContainer.active) {
              playHitShake(this, targetContainer, ev.isCrit);
            }
            if (pos) {
              if (ev.source === 'skill' || ev.source === 'counter') {
                playWeaponVfx(this, pos.x, pos.y, attacker?.element ?? 'physical', ev.isCrit);
              }
              if (ev.isCrit && !shook) {
                this.cameras.main.shake(170, 0.0045);
                shook = true;
              }
              const text = ev.isCrit ? `CRIT! -${ev.damage}` : `-${ev.damage}`;
              this.floatText(
                pos.x,
                pos.y - 24 - offset,
                text,
                ev.isCrit ? '#FFD166' : '#FF6B6B',
                ev.isCrit ? 30 : 24,
                ev.isCrit ? 1950 : 1650,
              );
              offset = (offset + 22) % 66;
            }
          });
        } else if (ev.type === 'HealApplied' && ev.amount > 0) {
          audioManager.play('heal');
          const pos = this.unitPositions.get(ev.targetId);
          if (pos) this.floatText(pos.x, pos.y - 28, `+${ev.amount}`, '#5CF29B', 24, 1650);
        } else if (ev.type === 'ShieldApplied') {
          audioManager.play('shield');
          const pos = this.unitPositions.get(ev.targetId);
          if (pos) this.floatText(pos.x, pos.y - 36, `护盾 +${ev.amount}`, '#DCEBFF', 20, 1550);
        } else if (ev.type === 'StatusApplied') {
          const info = STATUS_FLOAT_TEXT[ev.status];
          const pos = this.unitPositions.get(ev.targetId);
          if (info && pos) {
            this.floatText(pos.x, pos.y - 52, info.label, info.color, 20, 1600);
          }
        } else if (ev.type === 'ChargeBroken') {
          audioManager.play('break');
          this.cameras.main.shake(240, 0.0055);
          shook = true;
          const pos = this.unitPositions.get(ev.unitId);
          if (pos) this.floatText(pos.x, pos.y - 58, 'BREAK!', '#FFD166', 28, 1900);
        } else if (ev.type === 'BattleEnded') {
          if (ev.winner === 'player') audioManager.play('victory');
          else if (ev.winner === 'enemy') audioManager.play('defeat');
        }
      }
    };

    groups.forEach((g, idx) => {
      if (idx === 0) {
        playGroup(g);
      } else {
        this.time.delayedCall(idx * 560, () => {
          if (this.scene.isActive()) playGroup(g);
        });
      }
    });
  }

  private floatText(
    x: number,
    y: number,
    text: string,
    color: string,
    fontSize = 22,
    duration = 1650,
  ): void {
    const obj = createCrispText(this, x, y, text, {
      fontSize: `${fontSize}px`,
      fontStyle: 'bold',
      color,
      stroke: '#0B0F17',
      strokeThickness: fontSize >= 28 ? 6 : 5,
    })
      .setOrigin(0.5)
      .setDepth(92)
      .setScale(0.6);

    // 弹入放大 + 停顿清晰可读 + 缓慢上浮淡出
    this.tweens.add({
      targets: obj,
      scaleX: fontSize >= 28 ? 1.25 : 1.12,
      scaleY: fontSize >= 28 ? 1.25 : 1.12,
      duration: 140,
      ease: 'Back.easeOut',
      onComplete: () => {
        if (!obj.active) return;
        this.tweens.add({
          targets: obj,
          scaleX: 1,
          scaleY: 1,
          duration: 120,
        });
      },
    });

    this.tweens.add({
      targets: obj,
      y: y - 54,
      duration,
      ease: 'Cubic.easeOut',
    });

    this.tweens.add({
      targets: obj,
      alpha: 0,
      delay: Math.round(duration * 0.55),
      duration: Math.round(duration * 0.45),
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

    const stageBgKey =
      this.stageId === '1-2'
        ? 'bg_silvermane_trench'
        : this.stageId === '1-3'
          ? 'bg_great_mine'
          : this.stageId === '1-4'
            ? 'bg_everwinter_hill'
            : 'bg_snowfield';
    drawSceneBackdrop(this, w, this.textures.exists(stageBgKey) ? stageBgKey : 'bg_camp', 0.68);
    drawPanel(this, w / 2 - 270, GAME_HEIGHT / 2 - 125, 540, 250, PALETTE.gold, PALETTE.panelDark, 0.94);

    createCrispText(this, w / 2, GAME_HEIGHT / 2 - 84, title, {
      fontSize: '20px',
      fontStyle: 'bold',
      color: PALETTE.goldBrightHex,
      stroke: '#090D14',
      strokeThickness: 3,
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
    drawSceneBackdrop(this, w, 'bg_camp', 0.72);
    drawPanel(this, w / 2 - 280, GAME_HEIGHT / 2 - 155, 560, 310, PALETTE.gold, PALETTE.panelDark, 0.96);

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
