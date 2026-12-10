import {
  CharacterSkillConfig,
  ElementType,
  EnemySkillConfig,
  GameConfig,
  SkillEffect,
  StatusId,
} from '../config/schema';
import { findEnemy, findItem } from '../config/loader';
import { buildEnemyUnit } from '../progression/stats';
import { SeededRng } from '../rng';
import { decideEnemyAction } from './ai';
import {
  calculateBleedDamage,
  calculateDamage,
  calculateHeal,
  calculateShield,
  computeEffectChance,
  getEffectiveAtk,
  getEffectiveSpd,
  hasStatus,
} from './formulas';
import {
  canFreeMoveTo,
  compactSideAfterDeath,
  displaceUnit,
  executeAdjacentSwap,
  findFrontEmptyRank,
  getValidTargetUnits,
  isRankUsable,
  resolveSkillTargets,
} from './positioning';
import { BattleEvent, BattleState, BattleUnit } from './types';

const CLEANSABLE_DEBUFFS: ReadonlySet<StatusId> = new Set([
  'frozen',
  'bleed',
  'slow',
  'atk_down',
]);

const CONTROL_STATUSES: ReadonlySet<StatusId> = new Set(['stun', 'frozen']);

export class BattleEngine {
  readonly cfg: GameConfig;
  readonly rng: SeededRng;
  readonly state: BattleState;
  private events: BattleEvent[] = [];
  private cocoliaPhase2Round = 0;

  constructor(
    cfg: GameConfig,
    playerUnits: BattleUnit[],
    enemyUnits: BattleUnit[],
    options?: {
      seed?: number;
      carriedItems?: Record<string, number>;
    },
  ) {
    this.cfg = cfg;
    this.rng = new SeededRng(options?.seed ?? 1);
    this.state = {
      round: 0,
      sp: cfg.game_info.starting_sp,
      maxSp: cfg.game_info.max_sp,
      units: [...playerUnits, ...enemyUnits],
      turnQueue: [],
      activeUnitId: null,
      awaitingPlayerInput: false,
      ultQueue: [],
      carriedItems: { ...(options?.carriedItems ?? {}) },
      winner: null,
      retreated: false,
      nextSummonSeq: 1,
    };
  }

  /** 取出并清空自上次调用以来产生的有序事件 */
  drainEvents(): BattleEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  private emit(ev: BattleEvent): void {
    this.events.push(ev);
  }

  getUnit(id: string): BattleUnit | undefined {
    return this.state.units.find((u) => u.id === id);
  }

  getActiveUnit(): BattleUnit | undefined {
    return this.state.activeUnitId ? this.getUnit(this.state.activeUnitId) : undefined;
  }

  isEnded(): boolean {
    return this.state.winner !== null || this.state.retreated;
  }

  /** 开始战斗并推进到第一个需要玩家输入的回合（或战斗结束） */
  start(): BattleEvent[] {
    this.emit({
      type: 'BattleStarted',
      round: 1,
      sp: this.state.sp,
    });
    this.advanceUntilPlayerInputOrEnd();
    return this.drainEvents();
  }

  // =========================================================================
  // 玩家操作接口
  // =========================================================================

  canUsePlayerSkill(unitId: string, slot: number): boolean {
    if (this.isEnded()) return false;
    const unit = this.getUnit(unitId);
    if (!unit || !unit.alive || unit.side !== 'player') return false;
    const skill = unit.playerSkills?.find((s) => s.slot === slot);
    if (!skill) return false;
    if (!isRankUsable(unit, skill.usable_ranks)) return false;

    if (skill.type === 'ultimate') {
      if (unit.energy < skill.energy_cost) return false;
      if (hasStatus(unit, 'stun') || hasStatus(unit, 'frozen') || hasStatus(unit, 'sealed')) {
        return false;
      }
      if (this.state.ultQueue.some((q) => q.unitId === unit.id)) return false;
    } else {
      if (!this.state.awaitingPlayerInput || this.state.activeUnitId !== unit.id) return false;
      if (skill.sp_cost > 0 && this.state.sp < skill.sp_cost) return false;
    }

    const targets = getValidTargetUnits(
      this.state.units,
      unit,
      skill.target_type,
      skill.target_ranks,
    );
    return targets.length > 0;
  }

  /** 附加动作：与相邻队友换位（每人每轮限 1 次，不结束回合） */
  executeFreeMove(targetRank: number): BattleEvent[] {
    if (this.isEnded() || !this.state.awaitingPlayerInput) return [];
    const active = this.getActiveUnit();
    if (!active || active.side !== 'player' || active.usedFreeMoveThisRound) {
      throw new Error('Free move is not available for active unit');
    }
    if (!canFreeMoveTo(this.state.units, active, targetRank)) {
      throw new Error(`Cannot free move ${active.id} to rank ${targetRank}`);
    }
    const res = executeAdjacentSwap(this.state.units, active, targetRank)!;
    active.usedFreeMoveThisRound = true;
    this.emit({
      type: 'FreeMoveExecuted',
      unitId: active.id,
      fromRank: res.fromRank,
      toRank: res.toRank,
      swappedWithId: res.swappedWithId,
    });
    return this.drainEvents();
  }

  /** 附加动作：使用携带道具（每回合限 1 次，不结束回合） */
  useItem(itemId: string, targetId: string): BattleEvent[] {
    if (this.isEnded() || !this.state.awaitingPlayerInput) return [];
    const active = this.getActiveUnit();
    if (!active || active.side !== 'player' || active.usedItemThisTurn) {
      throw new Error('Item usage is not available for active unit');
    }
    const count = this.state.carriedItems[itemId] ?? 0;
    if (count <= 0) {
      throw new Error(`No remaining item "${itemId}"`);
    }
    const target = this.getUnit(targetId);
    if (!target || !target.alive || target.side !== 'player') {
      throw new Error(`Invalid item target "${targetId}"`);
    }

    const itemCfg = findItem(this.cfg, itemId);
    this.state.carriedItems[itemId] = count - 1;
    active.usedItemThisTurn = true;
    this.emit({ type: 'ItemUsed', unitId: active.id, itemId, targetId: target.id });

    if (itemCfg.effect.kind === 'heal_pct') {
      const amount = Math.max(1, Math.round(target.maxHp * itemCfg.effect.pct));
      this.applyHeal(active.id, target, amount);
    } else if (itemCfg.effect.kind === 'cleanse_all') {
      this.cleanseUnit(target, 99);
    } else if (itemCfg.effect.kind === 'energy') {
      this.gainEnergy(target, itemCfg.effect.amount, false);
    }

    return this.drainEvents();
  }

  /** 终结技插队：任意时刻可排队，等待玩家输入时立即释放，否则当前动作结算后释放 */
  queueUltimate(unitId: string, targetId?: string): BattleEvent[] {
    if (!this.canUsePlayerSkill(unitId, 5)) {
      throw new Error(`Unit "${unitId}" cannot cast ultimate right now`);
    }
    this.state.ultQueue.push({ unitId, targetId });
    this.emit({ type: 'UltimateQueued', unitId });

    if (this.state.awaitingPlayerInput) {
      this.drainUltimateQueue();
      if (this.checkBattleEnd()) {
        return this.drainEvents();
      }
      // 若当前等待输入的活跃单位已因某些原因死亡或不可行动，继续推进
      const active = this.getActiveUnit();
      if (!active || !active.alive) {
        this.state.awaitingPlayerInput = false;
        this.advanceUntilPlayerInputOrEnd();
      }
    }
    return this.drainEvents();
  }

  /** 主动作：释放普攻（Slot 1）或战技（Slot 2~4） */
  executeSkill(slot: number, targetId?: string): BattleEvent[] {
    if (this.isEnded() || !this.state.awaitingPlayerInput) return [];
    const active = this.getActiveUnit();
    if (!active || active.side !== 'player') {
      throw new Error('No active player unit');
    }
    if (slot < 1 || slot > 4) {
      throw new Error('Use queueUltimate for slot 5');
    }
    if (!this.canUsePlayerSkill(active.id, slot)) {
      throw new Error(`Skill slot ${slot} is not usable for ${active.id}`);
    }

    const skill = active.playerSkills!.find((s) => s.slot === slot)!;
    this.state.awaitingPlayerInput = false;

    // 结算 SP 与基础充能
    this.state.sp = Math.max(0, Math.min(this.state.maxSp, this.state.sp - skill.sp_cost));
    const baseEnergy =
      skill.type === 'basic'
        ? this.cfg.game_info.energy_gain.basic
        : this.cfg.game_info.energy_gain.skill;
    this.gainEnergy(active, baseEnergy, true);

    this.resolvePlayerSkill(active, skill, targetId);
    active.turnsActed += 1;

    this.finishUnitTurn(active);
    this.advanceUntilPlayerInputOrEnd();
    return this.drainEvents();
  }

  /** 主动作：防御（+1 SP，+10 能量，直到下次自身回合开始前减伤 30%） */
  executeDefend(): BattleEvent[] {
    if (this.isEnded() || !this.state.awaitingPlayerInput) return [];
    const active = this.getActiveUnit();
    if (!active || active.side !== 'player') {
      throw new Error('No active player unit');
    }

    this.state.awaitingPlayerInput = false;
    this.state.sp = Math.min(this.state.maxSp, this.state.sp + 1);
    this.gainEnergy(active, this.cfg.game_info.energy_gain.defend, true);
    active.defending = true;
    active.turnsActed += 1;
    this.emit({ type: 'DefendExecuted', unitId: active.id });

    this.finishUnitTurn(active);
    this.advanceUntilPlayerInputOrEnd();
    return this.drainEvents();
  }

  /** 主动作：撤退 */
  executeRetreat(): BattleEvent[] {
    if (this.isEnded()) return [];
    this.state.awaitingPlayerInput = false;
    this.state.retreated = true;
    this.emit({
      type: 'BattleEnded',
      winner: null,
      retreated: true,
      round: this.state.round,
    });
    return this.drainEvents();
  }

  // =========================================================================
  // 核心回合推进循环
  // =========================================================================

  private advanceUntilPlayerInputOrEnd(): void {
    while (!this.isEnded()) {
      this.drainUltimateQueue();
      if (this.checkBattleEnd()) return;

      if (this.state.turnQueue.length === 0) {
        this.startNewRound();
        if (this.checkBattleEnd()) return;
      }

      const nextId = this.state.turnQueue.shift()!;
      const unit = this.getUnit(nextId);
      if (!unit || !unit.alive || !unit.canAct) continue;

      this.state.activeUnitId = unit.id;
      this.emit({ type: 'TurnStarted', round: this.state.round, unitId: unit.id });

      // 回合开始：重置防御态、本回合道具标记
      unit.defending = false;
      unit.usedItemThisTurn = false;

      // 结算流血等持续伤害
      this.tickBleed(unit);
      if (!unit.alive) {
        if (this.checkBattleEnd()) return;
        continue;
      }

      // 眩晕 / 冻结 / 封印跳过本回合
      const skipReason = hasStatus(unit, 'sealed')
        ? 'sealed'
        : hasStatus(unit, 'stun')
          ? 'stun'
          : hasStatus(unit, 'frozen')
            ? 'frozen'
            : null;
      if (skipReason) {
        this.emit({ type: 'TurnSkipped', unitId: unit.id, reason: skipReason });
        this.finishUnitTurn(unit);
        continue;
      }

      if (unit.side === 'player') {
        this.state.awaitingPlayerInput = true;
        return;
      }

      // 敌方行动（先检查 Boss 脚本，再走常规 AI）
      const handledByScript = this.tryExecuteBossTurnScript(unit);
      if (!handledByScript) {
        this.executeEnemyAiTurn(unit);
      }
      unit.turnsActed += 1;
      this.finishUnitTurn(unit);
    }
  }

  private startNewRound(): void {
    this.state.round += 1;

    // 重置每轮限制 & 处理附着机械臂每轮扣血与引爆
    for (const u of this.state.units) {
      u.usedFreeMoveThisRound = false;
    }
    this.tickAttachedArms();
    if (this.checkBattleEnd()) return;

    // 计算先攻（GDD 2.3）：SPD + 随机 [0, 8]，同值我方优先，再按站位号从小到大
    const [rollMin, rollMax] = this.cfg.game_info.initiative_roll;
    const actors = this.state.units
      .filter((u) => u.alive && u.canAct)
      .map((u) => ({
        unit: u,
        initiative: Math.round(getEffectiveSpd(u)) + this.rng.int(rollMin, rollMax),
      }))
      .sort((a, b) => {
        if (b.initiative !== a.initiative) return b.initiative - a.initiative;
        if (a.unit.side !== b.unit.side) return a.unit.side === 'player' ? -1 : 1;
        return (a.unit.ranks[0] ?? 9) - (b.unit.ranks[0] ?? 9);
      });

    this.state.turnQueue = actors.map((a) => a.unit.id);
    this.emit({
      type: 'RoundStarted',
      round: this.state.round,
      turnQueue: [...this.state.turnQueue],
    });
  }

  private finishUnitTurn(unit: BattleUnit): void {
    if (unit.lcKillAtkBuffTurns > 0) {
      unit.lcKillAtkBuffTurns -= 1;
    }

    // 递减状态持续回合，记录是否有控制状态到期以赋予「坚韧」
    let controlExpired = false;
    const remaining = [];
    for (const s of unit.statuses) {
      if (s.id === 'sealed') {
        // 封印由机械臂存活状态控制，不按回合递减
        remaining.push(s);
        continue;
      }
      s.duration -= 1;
      if (s.duration > 0) {
        remaining.push(s);
      } else {
        this.emit({ type: 'StatusRemoved', targetId: unit.id, status: s.id });
        if (CONTROL_STATUSES.has(s.id)) {
          controlExpired = true;
        }
      }
    }
    unit.statuses = remaining;

    if (controlExpired && unit.alive) {
      this.addStatusRaw(unit.id, unit, 'resilience', 0, 1);
    }

    // 每个动作结算后立即检查插队终结技
    this.drainUltimateQueue();
    this.checkBattleEnd();
  }

  private drainUltimateQueue(): void {
    while (this.state.ultQueue.length > 0 && !this.isEnded()) {
      const queued = this.state.ultQueue.shift()!;
      const caster = this.getUnit(queued.unitId);
      if (!caster || !caster.alive) continue;
      if (hasStatus(caster, 'stun') || hasStatus(caster, 'frozen') || hasStatus(caster, 'sealed')) {
        continue;
      }
      const ult = caster.playerSkills?.find((s) => s.slot === 5);
      if (!ult || caster.energy < ult.energy_cost || !isRankUsable(caster, ult.usable_ranks)) {
        continue;
      }
      caster.energy = Math.max(0, caster.energy - ult.energy_cost);
      this.resolvePlayerSkill(caster, ult, queued.targetId);
      if (this.checkBattleEnd()) return;
    }
  }

  // =========================================================================
  // 技能结算（我方 & 敌方）
  // =========================================================================

  private resolvePlayerSkill(
    caster: BattleUnit,
    skill: CharacterSkillConfig,
    targetId?: string,
  ): void {
    this.emit({
      type: 'SkillUsed',
      unitId: caster.id,
      skillId: skill.id,
      skillName: skill.name,
      isUltimate: skill.type === 'ultimate',
    });

    const { primary, adjacent } = resolveSkillTargets(
      this.state.units,
      caster,
      skill.target_type,
      skill.target_ranks,
      targetId,
    );

    const killEnergyEffect = skill.effects.find((e) => e.kind === 'kill_energy');
    const skillElement: ElementType = skill.element ?? caster.element;

    // 1. 伤害结算
    if (skill.multiplier > 0) {
      for (const target of primary) {
        if (!target.alive) continue;
        let mult = skill.multiplier;
        if (skill.bonus_vs_status && hasStatus(target, skill.bonus_vs_status.status)) {
          mult = skill.bonus_vs_status.multiplier;
        }
        const { isCrit, killed } = this.applyAttackHit({
          attacker: caster,
          target,
          multiplier: mult,
          element: skillElement,
          skillType: skill.type,
          bonusCritRate: skill.bonus_crit_rate,
          ignoreDefPct: skill.ignore_def_pct,
          toughnessDmg: skill.toughness_dmg,
          allowCounter: true,
        });
        if (killed && killEnergyEffect && killEnergyEffect.kind === 'kill_energy') {
          this.gainEnergy(caster, killEnergyEffect.amount, true);
        }
        if (target.alive) {
          this.applySkillEffects(caster, target, skill.effects, isCrit);
        }
      }

      // 扩散相邻目标
      for (const adj of adjacent) {
        if (!adj.alive) continue;
        const { killed } = this.applyAttackHit({
          attacker: caster,
          target: adj,
          multiplier: skill.blast_adjacent_multiplier || skill.multiplier * 0.5,
          element: skillElement,
          skillType: skill.type,
          bonusCritRate: skill.bonus_crit_rate,
          ignoreDefPct: skill.ignore_def_pct,
          toughnessDmg: skill.blast_adjacent_toughness_dmg || skill.toughness_dmg * 0.5,
          allowCounter: true,
        });
        if (killed && killEnergyEffect && killEnergyEffect.kind === 'kill_energy') {
          this.gainEnergy(caster, killEnergyEffect.amount, true);
        }
      }

      // 自身附加效果（如开拓者前锋冲撞给自己加护盾）
      const selfEffects = skill.effects.filter(
        (e) => (e.kind === 'shield' || e.kind === 'heal' || e.kind === 'apply_status') && e.target === 'self',
      );
      if (selfEffects.length > 0 && caster.alive) {
        this.applySkillEffects(caster, caster, selfEffects, false);
      }
    } else {
      // 纯辅助/治疗/护盾技能
      for (const target of primary) {
        if (!target.alive) continue;
        this.applySkillEffects(caster, target, skill.effects, false);
      }
    }
  }

  private executeEnemyAiTurn(enemy: BattleUnit): void {
    const decision = decideEnemyAction(enemy, this.state.units, this.rng);
    if (decision.kind === 'pass') return;

    if (decision.kind === 'move_forward') {
      const changes = displaceUnit(this.state.units, enemy, -1);
      for (const c of changes) {
        this.emit({ type: 'UnitDisplaced', ...c });
      }
      return;
    }

    if (decision.skill) {
      this.resolveEnemySkill(enemy, decision.skill, decision.targetId);
    }
  }

  private resolveEnemySkill(
    enemy: BattleUnit,
    skill: EnemySkillConfig,
    targetId?: string,
  ): void {
    this.emit({
      type: 'SkillUsed',
      unitId: enemy.id,
      skillId: skill.id,
      skillName: skill.name,
      isUltimate: false,
    });

    const { primary } = resolveSkillTargets(
      this.state.units,
      enemy,
      skill.target_type,
      skill.target_ranks,
      targetId,
    );

    for (const target of primary) {
      if (!target.alive) continue;
      if (skill.multiplier > 0) {
        this.applyAttackHit({
          attacker: enemy,
          target,
          multiplier: skill.multiplier,
          element: skill.element,
          skillType: 'enemy',
          toughnessDmg: 0,
          allowCounter: true,
        });
      }
      if (target.alive) {
        this.applySkillEffects(enemy, target, skill.effects, false);
      }
    }
  }

  // =========================================================================
  // Boss 脚本机制（GDD 5.4）
  // =========================================================================

  private tryExecuteBossTurnScript(unit: BattleUnit): boolean {
    if (unit.scriptId === 'silvermane_lieutenant') {
      if (this.state.round % 3 === 0) {
        const emptyRank = findFrontEmptyRank(this.state.units, 'enemy');
        if (emptyRank !== null) {
          const summonCfg = findEnemy(this.cfg, 'silvermane_guard_summon');
          const summonId = `summon_${summonCfg.id}_${this.state.nextSummonSeq++}`;
          const summon = buildEnemyUnit(this.cfg, summonCfg, summonId, emptyRank, 1);
          summon.summonedRound = this.state.round;
          this.state.units.push(summon);
          this.emit({
            type: 'SummonSpawned',
            summonerId: unit.id,
            unitId: summon.id,
            configId: summon.configId,
            ranks: [...summon.ranks],
          });
        } else {
          // 满格替代效果：敌方全体 300 护盾
          for (const ally of this.state.units) {
            if (ally.alive && ally.side === 'enemy') {
              this.applyShieldRaw(unit.id, ally, 300, 2);
            }
          }
          this.emit({
            type: 'SummonFallback',
            summonerId: unit.id,
            description: '站位已满，改为敌方全体 300 护盾',
          });
        }
        return true;
      }
      return false;
    }

    if (unit.scriptId === 'svarog') {
      const hasAliveArm = this.state.units.some(
        (u) => u.alive && u.configId === 'auxiliary_robot_arm',
      );
      if (!hasAliveArm && this.state.round >= 2 && (this.state.round - 2) % 3 === 0) {
        const candidates = this.state.units.filter(
          (u) => u.alive && u.side === 'player' && !hasStatus(u, 'sealed'),
        );
        if (candidates.length > 0) {
          const victim = this.rng.pick(candidates);
          this.addStatusRaw(unit.id, victim, 'sealed', 0, 99);
          const armCfg = findEnemy(this.cfg, 'auxiliary_robot_arm');
          const armId = `summon_${armCfg.id}_${this.state.nextSummonSeq++}`;
          const arm = buildEnemyUnit(this.cfg, armCfg, armId, 1, 1);
          arm.ranks = [];
          arm.attachedToUnitId = victim.id;
          arm.attachRoundsRemaining = 2;
          this.state.units.push(arm);
          this.emit({
            type: 'SummonSpawned',
            summonerId: unit.id,
            unitId: arm.id,
            configId: arm.configId,
            ranks: [],
            attachedTo: victim.id,
          });
          return true;
        }
      }
      return false;
    }

    if (unit.scriptId === 'cocolia') {
      // 若正在蓄力，则本回合释放「创世绝响」
      if (unit.charge) {
        unit.charge.turnsRemaining -= 1;
        if (unit.charge.turnsRemaining <= 0) {
          const charge = unit.charge;
          unit.charge = undefined;
          const cataclysm: EnemySkillConfig = {
            id: charge.skillId,
            name: charge.skillName,
            element: charge.element,
            usable_ranks: [1, 2, 3, 4],
            target_ranks: [1, 2, 3, 4],
            target_type: 'aoe',
            multiplier: charge.multiplier,
            weight: 1,
            effects: [],
          };
          this.resolveEnemySkill(unit, cataclysm);
          return true;
        }
        return true;
      }

      // 二阶段每 3 轮进入蓄力 1 回合
      if (
        unit.bossPhase === 2 &&
        (this.state.round - this.cocoliaPhase2Round) % 3 === 0
      ) {
        unit.charge = {
          skillId: 'cataclysm',
          skillName: '创世绝响',
          multiplier: 2.5,
          element: 'ice',
          toughness: 100,
          maxToughness: 100,
          turnsRemaining: 1,
        };
        this.emit({
          type: 'ChargeStarted',
          unitId: unit.id,
          skillName: '创世绝响',
          toughness: 100,
        });
        return true;
      }
      return false;
    }

    return false;
  }

  private tickAttachedArms(): void {
    const arms = this.state.units.filter(
      (u) => u.alive && u.configId === 'auxiliary_robot_arm' && u.attachedToUnitId,
    );
    for (const arm of arms) {
      const victim = this.getUnit(arm.attachedToUnitId!);
      if (!victim || !victim.alive) {
        arm.alive = false;
        continue;
      }
      const tickDmg = Math.max(1, Math.round(victim.maxHp * 0.05));
      this.applyRawDamage(arm, victim, tickDmg, false, 'arm_tick');
      if (!victim.alive) {
        arm.alive = false;
        continue;
      }
      arm.attachRoundsRemaining = (arm.attachRoundsRemaining ?? 1) - 1;
      if (arm.attachRoundsRemaining <= 0) {
        const explodeDmg = Math.max(1, Math.round(victim.maxHp * 0.4));
        this.applyRawDamage(arm, victim, explodeDmg, false, 'arm_explode');
        this.removeStatus(victim, 'sealed');
        arm.alive = false;
        this.emit({ type: 'UnitDied', unitId: arm.id });
      }
    }
  }

  private checkBossPhaseTransitions(target: BattleUnit): void {
    if (
      target.alive &&
      target.scriptId === 'cocolia' &&
      target.bossPhase === 1 &&
      target.hp <= target.maxHp * 0.5
    ) {
      target.bossPhase = 2;
      this.cocoliaPhase2Round = this.state.round;
      this.emit({ type: 'BossPhaseChanged', unitId: target.id, phase: 2 });

      // 重新召唤最多 2 根冰柱到空位
      const pillarCfg = findEnemy(this.cfg, 'ice_pillar');
      for (let i = 0; i < 2; i++) {
        const emptyRank = findFrontEmptyRank(this.state.units, 'enemy');
        if (emptyRank === null) break;
        const pillarId = `summon_ice_pillar_${this.state.nextSummonSeq++}`;
        const pillar = buildEnemyUnit(this.cfg, pillarCfg, pillarId, emptyRank, 1);
        this.state.units.push(pillar);
        this.emit({
          type: 'SummonSpawned',
          summonerId: target.id,
          unitId: pillar.id,
          configId: pillar.configId,
          ranks: [...pillar.ranks],
        });
      }
    }
  }

  // =========================================================================
  // 伤害 / 治疗 / 护盾 / 状态 / 削韧 / 死亡工具
  // =========================================================================

  private applyAttackHit(params: {
    attacker: BattleUnit;
    target: BattleUnit;
    multiplier: number;
    element: ElementType;
    skillType: 'basic' | 'skill' | 'ultimate' | 'enemy';
    bonusCritRate?: number;
    ignoreDefPct?: number;
    toughnessDmg: number;
    allowCounter: boolean;
  }): { isCrit: boolean; killed: boolean } {
    const { attacker, target } = params;
    const { damage, isCrit } = calculateDamage({
      attacker,
      target,
      allUnits: this.state.units,
      cfg: this.cfg,
      rng: this.rng,
      multiplier: params.multiplier,
      element: params.element,
      skillType: params.skillType,
      bonusCritRate: params.bonusCritRate,
      ignoreDefPct: params.ignoreDefPct,
    });

    const killed = this.applyRawDamage(attacker, target, damage, isCrit, 'skill');

    // 受击充能（我方受击 +10）
    if (target.alive && target.side === 'player') {
      this.gainEnergy(target, this.cfg.game_info.energy_gain.hit, true);
    }

    // 击杀充能 & 星海巡航被动
    if (killed && attacker.side === 'player') {
      this.gainEnergy(attacker, this.cfg.game_info.energy_gain.kill, true);
      if (attacker.lightCone?.passive_id === 'cruising_in_the_stellar_sea') {
        attacker.lcKillAtkBuffTurns = 2;
      }
    }

    // 蓄力削韧打断
    if (target.alive && target.charge && params.toughnessDmg > 0) {
      target.charge.toughness = Math.max(0, target.charge.toughness - params.toughnessDmg);
      this.emit({
        type: 'ToughnessReduced',
        unitId: target.id,
        amount: params.toughnessDmg,
        remaining: target.charge.toughness,
      });
      if (target.charge.toughness <= 0) {
        target.charge = undefined;
        this.emit({ type: 'ChargeBroken', unitId: target.id });
        // 打断眩晕无视控制抵抗与控制免疫（GDD 2.5.5）
        this.addStatusRaw(attacker.id, target, 'stun', 0, 1);
      }
    }

    // Boss 阶段转换检查
    if (target.alive) {
      this.checkBossPhaseTransitions(target);
    }

    // 反击姿态
    if (params.allowCounter && target.alive && attacker.alive && hasStatus(target, 'counter')) {
      this.emit({ type: 'CounterTriggered', unitId: target.id, targetId: attacker.id });
      const counterRes = calculateDamage({
        attacker: target,
        target: attacker,
        allUnits: this.state.units,
        cfg: this.cfg,
        rng: this.rng,
        multiplier: this.cfg.game_info.counter_multiplier,
        element: target.element,
        skillType: target.side === 'player' ? 'basic' : 'enemy',
      });
      this.applyRawDamage(target, attacker, counterRes.damage, counterRes.isCrit, 'counter');
      if (attacker.alive && attacker.side === 'player') {
        this.gainEnergy(attacker, this.cfg.game_info.energy_gain.hit, true);
      }
    }

    return { isCrit, killed };
  }

  private applyRawDamage(
    attacker: BattleUnit,
    target: BattleUnit,
    amount: number,
    isCrit: boolean,
    source: 'skill' | 'counter' | 'bleed' | 'arm_tick' | 'arm_explode',
  ): boolean {
    let remaining = amount;
    let shieldAbsorbed = 0;

    // 护盾优先抵扣
    const shieldStatus = target.statuses.find((s) => s.id === 'shield' && s.value > 0);
    if (shieldStatus && source !== 'bleed') {
      shieldAbsorbed = Math.min(shieldStatus.value, remaining);
      shieldStatus.value -= shieldAbsorbed;
      remaining -= shieldAbsorbed;
      if (shieldStatus.value <= 0) {
        this.removeStatus(target, 'shield');
      }
    }

    const hpDamage = Math.min(target.hp, remaining);
    target.hp = Math.max(0, target.hp - hpDamage);

    this.emit({
      type: 'DamageDealt',
      attackerId: attacker.id,
      targetId: target.id,
      damage: amount,
      shieldAbsorbed,
      hpDamage,
      isCrit,
      source,
    });

    if (target.hp <= 0 && target.alive) {
      this.handleUnitDeath(target);
      return true;
    }
    return false;
  }

  private handleUnitDeath(unit: BattleUnit): void {
    unit.alive = false;
    unit.charge = undefined;
    unit.statuses = [];
    const oldSide = unit.side;
    unit.ranks = [];
    this.emit({ type: 'UnitDied', unitId: unit.id });

    // 若是辅助机械臂被摧毁，立即解除被封印角色的封印
    if (unit.attachedToUnitId) {
      const victim = this.getUnit(unit.attachedToUnitId);
      if (victim && victim.alive) {
        this.removeStatus(victim, 'sealed');
      }
      return;
    }

    // 阵亡补位
    const changes = compactSideAfterDeath(this.state.units, oldSide);
    for (const c of changes) {
      this.emit({ type: 'UnitDisplaced', ...c });
    }
  }

  private applySkillEffects(
    caster: BattleUnit,
    target: BattleUnit,
    effects: SkillEffect[],
    isCrit: boolean,
  ): void {
    for (const ef of effects) {
      if (ef.kind === 'kill_energy') continue;

      if (ef.kind === 'shield') {
        const dst = ef.target === 'self' ? caster : target;
        if (!dst.alive) continue;
        const amt = calculateShield(caster, ef.baseAmount, this.cfg);
        this.applyShieldRaw(caster.id, dst, amt, ef.duration);
      } else if (ef.kind === 'heal') {
        const dst = ef.target === 'self' ? caster : target;
        if (!dst.alive) continue;
        const amt = calculateHeal(caster, ef.baseAmount, this.cfg);
        this.applyHeal(caster.id, dst, amt);
      } else if (ef.kind === 'cleanse') {
        this.cleanseUnit(target, ef.count);
      } else if (ef.kind === 'knockback') {
        const chance = computeEffectChance(ef.chance, target, 'displacement');
        if (this.rng.chance(chance)) {
          const changes = displaceUnit(this.state.units, target, ef.distance);
          for (const c of changes) {
            this.emit({ type: 'UnitDisplaced', ...c });
          }
        }
      } else if (ef.kind === 'apply_status') {
        if (ef.onCritOnly && !isCrit) continue;
        const dst = ef.target === 'self' ? caster : target;
        if (!dst.alive) continue;

        const isFriendly = dst.side === caster.side;
        if (!isFriendly) {
          const cat = CONTROL_STATUSES.has(ef.status) ? 'control' : 'debuff';
          const chance = computeEffectChance(ef.chance, dst, cat);
          if (!this.rng.chance(chance)) {
            this.emit({
              type: 'StatusResisted',
              sourceId: caster.id,
              targetId: dst.id,
              status: ef.status,
            });
            continue;
          }
        }
        this.addStatusRaw(
          caster.id,
          dst,
          ef.status,
          ef.value,
          ef.duration,
          ef.status === 'bleed' ? getEffectiveAtk(caster) : undefined,
        );
      }
    }
  }

  private applyHeal(sourceId: string, target: BattleUnit, amount: number): void {
    const before = target.hp;
    target.hp = Math.min(target.maxHp, target.hp + amount);
    const actual = target.hp - before;
    this.emit({ type: 'HealApplied', sourceId, targetId: target.id, amount: actual });
  }

  private applyShieldRaw(
    sourceId: string,
    target: BattleUnit,
    amount: number,
    duration: number,
  ): void {
    const existing = target.statuses.find((s) => s.id === 'shield');
    if (existing) {
      existing.value = Math.max(existing.value, amount);
      existing.duration = Math.max(existing.duration, duration);
    } else {
      target.statuses.push({ id: 'shield', value: amount, duration, sourceId });
    }
    this.emit({ type: 'ShieldApplied', sourceId, targetId: target.id, amount });
  }

  private addStatusRaw(
    sourceId: string,
    target: BattleUnit,
    status: StatusId,
    value: number,
    duration: number,
    sourceAtk?: number,
  ): void {
    if (status === 'bleed') {
      // 流血最多 3 层，各层独立计时
      const stacks = target.statuses.filter((s) => s.id === 'bleed');
      if (stacks.length >= this.cfg.game_info.bleed_max_stacks) {
        // 刷新最短剩余时间的一层
        stacks.sort((a, b) => a.duration - b.duration);
        stacks[0].duration = duration;
        stacks[0].sourceAtk = sourceAtk;
      } else {
        target.statuses.push({ id: 'bleed', value, duration, sourceId, sourceAtk });
      }
    } else if (status === 'dmg_reduction') {
      // 不同来源的减伤连乘，允许共存
      target.statuses.push({ id: status, value, duration, sourceId });
    } else {
      const existing = target.statuses.find((s) => s.id === status);
      if (existing) {
        existing.value = Math.max(existing.value, value);
        existing.duration = Math.max(existing.duration, duration);
      } else {
        target.statuses.push({ id: status, value, duration, sourceId });
      }
    }
    this.emit({ type: 'StatusApplied', sourceId, targetId: target.id, status, duration, value });
  }

  private removeStatus(target: BattleUnit, status: StatusId): void {
    const before = target.statuses.length;
    target.statuses = target.statuses.filter((s) => s.id !== status);
    if (target.statuses.length < before) {
      this.emit({ type: 'StatusRemoved', targetId: target.id, status });
    }
  }

  private cleanseUnit(target: BattleUnit, count: number): void {
    let removed = 0;
    const kept = [];
    for (const s of target.statuses) {
      if (removed < count && CLEANSABLE_DEBUFFS.has(s.id)) {
        removed += 1;
        this.emit({ type: 'StatusRemoved', targetId: target.id, status: s.id });
      } else {
        kept.push(s);
      }
    }
    target.statuses = kept;
  }

  private tickBleed(unit: BattleUnit): void {
    const bleeds = unit.statuses.filter((s) => s.id === 'bleed');
    for (const b of bleeds) {
      if (!unit.alive) break;
      const dmg = calculateBleedDamage(b.sourceAtk ?? 100, this.cfg);
      this.applyRawDamage(unit, unit, dmg, false, 'bleed');
    }
  }

  private gainEnergy(unit: BattleUnit, baseAmount: number, applyRegen: boolean): void {
    if (unit.side !== 'player' || !unit.alive) return;
    const scaled = applyRegen ? baseAmount * (1 + unit.energyRegenPct) : baseAmount;
    unit.energy = Math.min(
      this.cfg.game_info.ultimate_energy_max,
      unit.energy + Math.round(scaled),
    );
  }

  private checkBattleEnd(): boolean {
    if (this.isEnded()) return true;

    const aliveEnemies = this.state.units.filter((u) => u.alive && u.side === 'enemy');
    if (aliveEnemies.length === 0) {
      this.state.winner = 'player';
      this.state.awaitingPlayerInput = false;
      this.emit({
        type: 'BattleEnded',
        winner: 'player',
        retreated: false,
        round: this.state.round,
      });
      return true;
    }

    // 被封印的角色不计为存活（GDD 2.5.9）
    const activePlayers = this.state.units.filter(
      (u) => u.alive && u.side === 'player' && !hasStatus(u, 'sealed'),
    );
    if (activePlayers.length === 0) {
      this.state.winner = 'enemy';
      this.state.awaitingPlayerInput = false;
      this.emit({
        type: 'BattleEnded',
        winner: 'enemy',
        retreated: false,
        round: this.state.round,
      });
      return true;
    }
    return false;
  }
}
