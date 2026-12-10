import { findEncounter, findEnemy } from '../config/loader';
import { GameConfig } from '../config/schema';
import {
  buildEnemyUnit,
  buildPlayerUnit,
  CharacterBuild,
  createPresetPartyBuilds,
  PresetTier,
} from '../progression/stats';
import { BattleEngine } from './BattleEngine';
import { hasStatus } from './formulas';
import { canFreeMoveTo, getValidTargetUnits } from './positioning';
import { BattleUnit } from './types';

export interface SimulationRunResult {
  won: boolean;
  rounds: number;
  avgRemainingHpPct: number;
  deaths: number;
  totalPlayerDamage: number;
  totalEnemyDamage: number;
  chargesBroken: number;
  chargesReleased: number;
}

export interface SimulationSummary {
  encounterId: string;
  tier: PresetTier;
  level: number;
  runs: number;
  winRate: number;
  avgRounds: number;
  avgRemainingHpPct: number;
  avgDeaths: number;
  avgPlayerDamage: number;
  avgEnemyDamage: number;
  totalChargesBroken: number;
  totalChargesReleased: number;
}

function pickPriorityEnemyTarget(targets: BattleUnit[]): BattleUnit {
  // 优先级：1. 辅助机械臂 2. 蓄力中的 Boss 3. 冰柱 4. 血量最少的敌人
  const arm = targets.find((t) => t.configId === 'auxiliary_robot_arm');
  if (arm) return arm;
  const charging = targets.find((t) => Boolean(t.charge));
  if (charging) return charging;
  const pillar = targets.find((t) => t.scriptId === 'ice_pillar');
  if (pillar) return pillar;
  return [...targets].sort((a, b) => a.hp - b.hp)[0];
}

function tryCastReadyUltimates(engine: BattleEngine, out: ReturnType<BattleEngine['drainEvents']>): void {
  const players = engine.state.units.filter((u) => u.alive && u.side === 'player');
  for (const p of players) {
    if (!engine.canUsePlayerSkill(p.id, 5)) continue;
    const ult = p.playerSkills!.find((s) => s.slot === 5)!;
    if (ult.target_type === 'ally_all') {
      const avgHp =
        players.reduce((acc, u) => acc + u.hp / u.maxHp, 0) / Math.max(1, players.length);
      if (avgHp < 0.78) {
        out.push(...engine.queueUltimate(p.id));
      }
    } else if (ult.target_type === 'aoe') {
      out.push(...engine.queueUltimate(p.id));
    } else {
      const targets = getValidTargetUnits(
        engine.state.units,
        p,
        ult.target_type,
        ult.target_ranks,
      );
      if (targets.length > 0) {
        // 丹恒终结技优先打减速目标
        const slowed =
          p.configId === 'danheng' ? targets.find((t) => hasStatus(t, 'slow')) : undefined;
        const chosen = slowed ?? pickPriorityEnemyTarget(targets);
        out.push(...engine.queueUltimate(p.id, chosen.id));
      }
    }
    if (engine.isEnded()) return;
  }
}

function runHeuristicPlayerTurn(engine: BattleEngine): ReturnType<BattleEngine['drainEvents']> {
  const out: ReturnType<BattleEngine['drainEvents']> = [];
  tryCastReadyUltimates(engine, out);
  if (engine.isEnded() || !engine.state.awaitingPlayerInput) return out;

  const active = engine.getActiveUnit();
  if (!active || active.side !== 'player') return out;

  // 若站位偏离推荐位，尝试用免费移动回到推荐站位
  const desiredRank =
    active.configId === 'trailblazer'
      ? 1
      : active.configId === 'march7th'
        ? 2
        : active.configId === 'danheng'
          ? 3
          : 4;
  if (!active.usedFreeMoveThisRound && active.ranks[0] !== desiredRank) {
    const step = desiredRank > active.ranks[0] ? 1 : -1;
    const nextRank = active.ranks[0] + step;
    if (canFreeMoveTo(engine.state.units, active, nextRank)) {
      out.push(...engine.executeFreeMove(nextRank));
    }
  }

  const aliveAllies = engine.state.units.filter((u) => u.alive && u.side === 'player');
  const lowestAlly = [...aliveAllies].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
  const chargingBoss = engine.state.units.find(
    (u) => u.alive && u.side === 'enemy' && Boolean(u.charge),
  );

  // 娜塔莎：优先解控/急救低血量，否则普攻回 SP
  if (active.configId === 'natasha') {
    const frozenAlly = aliveAllies.find((a) => hasStatus(a, 'frozen'));
    if (frozenAlly && engine.canUsePlayerSkill(active.id, 3)) {
      out.push(...engine.executeSkill(3, frozenAlly.id));
      return out;
    }
    if (lowestAlly && lowestAlly.hp / lowestAlly.maxHp < 0.6 && engine.canUsePlayerSkill(active.id, 2)) {
      out.push(...engine.executeSkill(2, lowestAlly.id));
      return out;
    }
  }

  // 三月七：前排无盾时套盾，或给敌人挂减速配合丹恒
  if (active.configId === 'march7th') {
    const tb = aliveAllies.find((a) => a.configId === 'trailblazer');
    if (tb && !hasStatus(tb, 'shield') && engine.state.sp >= 2 && engine.canUsePlayerSkill(active.id, 2)) {
      out.push(...engine.executeSkill(2, tb.id));
      return out;
    }
    if (engine.state.sp >= 3 && engine.canUsePlayerSkill(active.id, 4)) {
      const sk = active.playerSkills!.find((s) => s.slot === 4)!;
      const targets = getValidTargetUnits(engine.state.units, active, sk.target_type, sk.target_ranks);
      if (targets.length > 0) {
        out.push(...engine.executeSkill(4, pickPriorityEnemyTarget(targets).id));
        return out;
      }
    }
  }

  // 开拓者：Boss 蓄力优先重击挥棒（40 削韧），否则 SP 充足用安息全垒打
  if (active.configId === 'trailblazer') {
    if (chargingBoss && engine.canUsePlayerSkill(active.id, 4)) {
      const sk = active.playerSkills!.find((s) => s.slot === 4)!;
      const targets = getValidTargetUnits(engine.state.units, active, sk.target_type, sk.target_ranks);
      if (targets.some((t) => t.id === chargingBoss.id)) {
        out.push(...engine.executeSkill(4, chargingBoss.id));
        return out;
      }
    }
    if (engine.state.sp >= 2 && engine.canUsePlayerSkill(active.id, 2)) {
      const sk = active.playerSkills!.find((s) => s.slot === 2)!;
      const targets = getValidTargetUnits(engine.state.units, active, sk.target_type, sk.target_ranks);
      if (targets.length > 0) {
        out.push(...engine.executeSkill(2, pickPriorityEnemyTarget(targets).id));
        return out;
      }
    }
  }

  // 丹恒：SP 充足优先破敌锋芒或疾雨
  if (active.configId === 'danheng' && engine.state.sp >= 1) {
    for (const slot of [4, 2]) {
      if (engine.canUsePlayerSkill(active.id, slot)) {
        const sk = active.playerSkills!.find((s) => s.slot === slot)!;
        const targets = getValidTargetUnits(engine.state.units, active, sk.target_type, sk.target_ranks);
        if (targets.length > 0) {
          out.push(...engine.executeSkill(slot, pickPriorityEnemyTarget(targets).id));
          return out;
        }
      }
    }
  }

  // 普攻回 SP
  if (engine.canUsePlayerSkill(active.id, 1)) {
    const sk = active.playerSkills!.find((s) => s.slot === 1)!;
    const targets = getValidTargetUnits(engine.state.units, active, sk.target_type, sk.target_ranks);
    if (targets.length > 0) {
      out.push(...engine.executeSkill(1, pickPriorityEnemyTarget(targets).id));
      return out;
    }
  }

  // 兜底防御
  out.push(...engine.executeDefend());
  return out;
}

export function simulateEncounterOnce(
  cfg: GameConfig,
  encounterId: string,
  partyBuilds: CharacterBuild[],
  seed: number,
  maxRounds = 40,
): SimulationRunResult {
  const enc = findEncounter(cfg, encounterId);
  const players = partyBuilds.map((b) => buildPlayerUnit(cfg, b));
  const enemies = enc.enemies.map((slot, idx) =>
    buildEnemyUnit(cfg, findEnemy(cfg, slot.enemy_id), `enemy_${idx}_${slot.enemy_id}`, slot.rank, slot.hp_mult),
  );

  const engine = new BattleEngine(cfg, players, enemies, { seed });
  let totalPlayerDamage = 0;
  let totalEnemyDamage = 0;
  let chargesBroken = 0;
  let chargesReleased = 0;

  const tallyEvents = (events: ReturnType<BattleEngine['drainEvents']>) => {
    for (const ev of events) {
      if (ev.type === 'DamageDealt') {
        const atk = engine.getUnit(ev.attackerId);
        if (atk?.side === 'player') totalPlayerDamage += ev.damage;
        else totalEnemyDamage += ev.damage;
      } else if (ev.type === 'ChargeBroken') {
        chargesBroken += 1;
      } else if (ev.type === 'SkillUsed' && ev.skillId === 'cataclysm') {
        chargesReleased += 1;
      }
    }
  };

  tallyEvents(engine.start());

  let safetySteps = 0;
  while (!engine.isEnded() && engine.state.round <= maxRounds && safetySteps < 500) {
    safetySteps += 1;
    if (engine.state.awaitingPlayerInput) {
      tallyEvents(runHeuristicPlayerTurn(engine));
      tallyEvents(engine.drainEvents());
    } else {
      break;
    }
  }

  const playerUnits = engine.state.units.filter((u) => u.side === 'player');
  const deaths = playerUnits.filter((u) => !u.alive).length;
  const avgRemainingHpPct =
    playerUnits.reduce((sum, u) => sum + (u.alive ? u.hp / u.maxHp : 0), 0) / playerUnits.length;

  return {
    won: engine.state.winner === 'player',
    rounds: engine.state.round,
    avgRemainingHpPct,
    deaths,
    totalPlayerDamage,
    totalEnemyDamage,
    chargesBroken,
    chargesReleased,
  };
}

export function simulateEncounterBatch(
  cfg: GameConfig,
  encounterId: string,
  tier: PresetTier,
  level: number,
  runs = 30,
  baseSeed = 1000,
): SimulationSummary {
  const builds = createPresetPartyBuilds(tier, level);
  let wins = 0;
  let rounds = 0;
  let hpPct = 0;
  let deaths = 0;
  let pDmg = 0;
  let eDmg = 0;
  let broken = 0;
  let released = 0;

  for (let i = 0; i < runs; i++) {
    const r = simulateEncounterOnce(cfg, encounterId, builds, baseSeed + i);
    if (r.won) wins += 1;
    rounds += r.rounds;
    hpPct += r.avgRemainingHpPct;
    deaths += r.deaths;
    pDmg += r.totalPlayerDamage;
    eDmg += r.totalEnemyDamage;
    broken += r.chargesBroken;
    released += r.chargesReleased;
  }

  return {
    encounterId,
    tier,
    level,
    runs,
    winRate: wins / runs,
    avgRounds: rounds / runs,
    avgRemainingHpPct: hpPct / runs,
    avgDeaths: deaths / runs,
    avgPlayerDamage: Math.round(pDmg / runs),
    avgEnemyDamage: Math.round(eDmg / runs),
    totalChargesBroken: broken,
    totalChargesReleased: released,
  };
}

export interface StageSimulationSummary {
  stageId: string;
  tier: PresetTier;
  level: number;
  runs: number;
  clearRate: number;
  avgRemainingHpPct: number;
}

/**
 * 模拟整关节点推进（含节点间 HP 继承、战后 10% 复苏、休息节点 30% 恢复）。
 */
export function simulateStageBatch(
  cfg: GameConfig,
  stageId: string,
  tier: PresetTier,
  level: number,
  runs = 20,
  baseSeed = 3000,
): StageSimulationSummary {
  const stage = cfg.stages.find((s) => s.id === stageId);
  if (!stage) throw new Error(`Unknown stage: ${stageId}`);

  let clears = 0;
  let hpPctSum = 0;

  for (let i = 0; i < runs; i++) {
    const baseBuilds = createPresetPartyBuilds(tier, level);
    const maxHps = baseBuilds.map((b) => buildPlayerUnit(cfg, b).maxHp);
    let currentHps = [...maxHps];
    let cleared = true;

    for (let nIdx = 0; nIdx < stage.nodes.length; nIdx++) {
      const node = stage.nodes[nIdx];
      if (node.type === 'chest') continue;
      if (node.type === 'rest') {
        currentHps = currentHps.map((hp, idx) =>
          hp <= 0
            ? Math.round(maxHps[idx] * 0.3)
            : Math.min(maxHps[idx], hp + Math.round(maxHps[idx] * 0.3)),
        );
        continue;
      }
      if (!node.encounter_id) continue;

      const buildsWithHp = baseBuilds.map((b, idx) => ({
        ...b,
        currentHp: Math.max(1, currentHps[idx]),
      }));
      const enc = findEncounter(cfg, node.encounter_id);
      const players = buildsWithHp.map((b) => buildPlayerUnit(cfg, b));
      const enemies = enc.enemies.map((slot, idx) =>
        buildEnemyUnit(cfg, findEnemy(cfg, slot.enemy_id), `enemy_${idx}_${slot.enemy_id}`, slot.rank, slot.hp_mult),
      );
      const engine = new BattleEngine(cfg, players, enemies, { seed: baseSeed + i * 31 + nIdx });
      engine.start();
      let safety = 0;
      while (!engine.isEnded() && engine.state.round <= 40 && safety < 500) {
        safety += 1;
        if (engine.state.awaitingPlayerInput) {
          runHeuristicPlayerTurn(engine);
        } else {
          break;
        }
      }
      if (engine.state.winner !== 'player') {
        cleared = false;
        currentHps = maxHps.map(() => 0);
        break;
      }
      const pUnits = engine.state.units.filter((u) => u.side === 'player');
      currentHps = pUnits.map((u, idx) =>
        u.alive ? u.hp : Math.max(1, Math.round(maxHps[idx] * 0.1)),
      );
    }

    if (cleared) clears += 1;
    hpPctSum +=
      currentHps.reduce((sum, hp, idx) => sum + hp / maxHps[idx], 0) / maxHps.length;
  }

  return {
    stageId,
    tier,
    level,
    runs,
    clearRate: clears / runs,
    avgRemainingHpPct: hpPctSum / runs,
  };
}

