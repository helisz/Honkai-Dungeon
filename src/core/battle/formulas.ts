import { ElementType, GameConfig, StatusId } from '../config/schema';
import { SeededRng } from '../rng';
import { BattleUnit } from './types';

/**
 * 等级成长系数（GDD 4.1）：
 * g(Lv) = 0.45 + 0.55 * (Lv - 1) / 19
 */
export function getLevelScale(level: number, minScale = 0.45, maxLevel = 20): number {
  const clamped = Math.max(1, Math.min(maxLevel, level));
  return minScale + (1 - minScale) * ((clamped - 1) / (maxLevel - 1));
}

export function getEnemyDef(level: number, cfg: GameConfig): number {
  return cfg.game_info.def_formula_base + cfg.game_info.def_formula_per_level * level;
}

export function hasStatus(unit: BattleUnit, status: StatusId): boolean {
  return unit.statuses.some((s) => s.id === status && s.duration > 0);
}

export function getStatusValue(unit: BattleUnit, status: StatusId): number {
  let maxVal = 0;
  for (const s of unit.statuses) {
    if (s.id === status && s.duration > 0 && s.value > maxVal) {
      maxVal = s.value;
    }
  }
  return maxVal;
}

export function getEffectiveSpd(unit: BattleUnit): number {
  const slowPct = getStatusValue(unit, 'slow');
  return Math.max(1, unit.baseSpd * (1 - slowPct));
}

export function getEffectiveAtk(unit: BattleUnit): number {
  let atkPctBonus = 0;
  if (unit.lightCone?.passive_id === 'only_silence_remains') {
    atkPctBonus += 0.16;
  }
  if (unit.lcKillAtkBuffTurns > 0) {
    atkPctBonus += 0.3;
  }
  const atkDownPct = getStatusValue(unit, 'atk_down');
  return Math.max(1, unit.baseAtk * (1 + atkPctBonus) * (1 - atkDownPct));
}

export function getEffectiveCritRate(
  unit: BattleUnit,
  bonusCritRate: number,
  aliveEnemyCount: number,
): number {
  let cr = unit.critRate + bonusCritRate;
  const lc = unit.lightCone?.passive_id;
  if (lc === 'arrows' && unit.turnsActed < 3) {
    cr += 0.12;
  } else if (lc === 'only_silence_remains' && aliveEnemyCount <= 2) {
    cr += 0.12;
  } else if (lc === 'cruising_in_the_stellar_sea') {
    cr += 0.16;
  } else if (lc === 'in_the_night') {
    cr += 0.18;
  }
  return Math.max(0, Math.min(1, cr));
}

export function getEffectiveCritDmg(unit: BattleUnit): number {
  const buff = getStatusValue(unit, 'crit_dmg_up');
  return unit.critDmg + buff;
}

export function getDmgBonusMultiplier(
  attacker: BattleUnit,
  element: ElementType,
  skillType: 'basic' | 'skill' | 'ultimate' | 'enemy',
): number {
  let bonus = attacker.elemDmgPct[element] ?? 0;
  if (
    attacker.lightCone?.passive_id === 'in_the_night' &&
    (skillType === 'basic' || skillType === 'skill')
  ) {
    const spd = getEffectiveSpd(attacker);
    if (spd > 100) {
      const stacks = Math.min(4, Math.floor((spd - 100) / 10));
      bonus += stacks * 0.06;
    }
  }
  return 1 + bonus;
}

export function getDamageReductionMultiplier(
  target: BattleUnit,
  allUnits: BattleUnit[],
  cfg: GameConfig,
): number {
  let mult = 1;
  if (target.defending) {
    mult *= 1 - cfg.game_info.defend_dmg_reduction;
  }
  for (const s of target.statuses) {
    if (s.id === 'dmg_reduction' && s.duration > 0) {
      mult *= 1 - s.value;
    }
  }
  // 可可利亚：每根存活的无尽寒冬冰柱提供 25% 减伤（连乘）
  if (target.scriptId === 'cocolia') {
    const alivePillars = allUnits.filter(
      (u) => u.alive && u.side === target.side && u.scriptId === 'ice_pillar',
    ).length;
    for (let i = 0; i < alivePillars; i++) {
      mult *= 0.75;
    }
  }
  return mult;
}

export interface DamageCalcInput {
  attacker: BattleUnit;
  target: BattleUnit;
  allUnits: BattleUnit[];
  cfg: GameConfig;
  rng: SeededRng;
  multiplier: number;
  element: ElementType;
  skillType: 'basic' | 'skill' | 'ultimate' | 'enemy';
  bonusCritRate?: number;
  ignoreDefPct?: number;
  canCrit?: boolean;
}

export interface DamageCalcResult {
  damage: number;
  isCrit: boolean;
}

export function calculateDamage(input: DamageCalcInput): DamageCalcResult {
  const {
    attacker,
    target,
    allUnits,
    cfg,
    rng,
    multiplier,
    element,
    skillType,
    bonusCritRate = 0,
    ignoreDefPct = 0,
    canCrit = attacker.side === 'player',
  } = input;

  const atk = getEffectiveAtk(attacker);
  const aliveEnemies = allUnits.filter((u) => u.alive && u.side !== attacker.side).length;

  let isCrit = false;
  let critMult = 1;
  if (canCrit) {
    const cr = getEffectiveCritRate(attacker, bonusCritRate, aliveEnemies);
    isCrit = rng.chance(cr);
    if (isCrit) {
      critMult = 1 + getEffectiveCritDmg(attacker);
    }
  }

  const dmgBonus = getDmgBonusMultiplier(attacker, element, skillType);
  const effectiveDef = Math.max(0, target.baseDef * (1 - ignoreDefPct));
  const defDenom =
    effectiveDef +
    cfg.game_info.def_formula_base +
    cfg.game_info.def_formula_per_level * attacker.level;
  const defMult = 1 - effectiveDef / defDenom;

  const drMult = getDamageReductionMultiplier(target, allUnits, cfg);
  const [vMin, vMax] = cfg.game_info.damage_variance;
  const variance = rng.float(vMin, vMax);

  const raw = atk * multiplier * critMult * dmgBonus * defMult * drMult * variance;
  return {
    damage: Math.max(1, Math.round(raw)),
    isCrit,
  };
}

export function calculateHeal(caster: BattleUnit, baseAmount: number, cfg: GameConfig): number {
  const scale = getLevelScale(caster.level, cfg.progression.level_scale_min, cfg.progression.max_level);
  return Math.max(1, Math.round(baseAmount * scale * (1 + caster.healBonus)));
}

export function calculateShield(caster: BattleUnit, baseAmount: number, cfg: GameConfig): number {
  const scale = getLevelScale(caster.level, cfg.progression.level_scale_min, cfg.progression.max_level);
  return Math.max(1, Math.round(baseAmount * scale));
}

export function calculateBleedDamage(sourceAtk: number, cfg: GameConfig): number {
  return Math.max(1, Math.round(sourceAtk * cfg.game_info.bleed_atk_ratio));
}

export function getControlResist(target: BattleUnit): number {
  if (hasStatus(target, 'resilience')) {
    return target.isBoss ? 1 : Math.min(1, target.resists.control + 0.5);
  }
  return target.resists.control;
}

export function computeEffectChance(
  baseChance: number,
  target: BattleUnit,
  category: 'control' | 'debuff' | 'displacement',
): number {
  const resist =
    category === 'control'
      ? getControlResist(target)
      : category === 'debuff'
        ? target.resists.debuff
        : target.resists.displacement;
  return Math.max(0, Math.min(1, baseChance * (1 - resist)));
}
