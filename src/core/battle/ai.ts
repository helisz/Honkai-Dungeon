import { EnemySkillConfig } from '../config/schema';
import { SeededRng } from '../rng';
import { hasStatus } from './formulas';
import { getValidTargetUnits, isRankUsable } from './positioning';
import { BattleUnit } from './types';

export interface EnemyDecision {
  kind: 'skill' | 'move_forward' | 'pass';
  skill?: EnemySkillConfig;
  targetId?: string;
}

/**
 * 敌人 AI 决策（GDD 2.5.8）：
 * 1. 从满足站位且存在合法目标的技能中按权重随机选择
 * 2. 单体目标：射程内有嘲讽单位则必选；否则按权重随机，HP% 最低的目标权重 ×1.5
 * 3. 若所有技能均不可用，执行前移 1 格
 */
export function decideEnemyAction(
  enemy: BattleUnit,
  allUnits: BattleUnit[],
  rng: SeededRng,
): EnemyDecision {
  const skills = enemy.enemySkills ?? [];
  const usable = skills.filter((sk) => {
    if (!isRankUsable(enemy, sk.usable_ranks)) return false;
    const targets = getValidTargetUnits(allUnits, enemy, sk.target_type, sk.target_ranks);
    return targets.length > 0;
  });

  if (usable.length === 0) {
    if (!enemy.fixed && enemy.size === 1 && enemy.ranks[0] > 1) {
      return { kind: 'move_forward' };
    }
    return { kind: 'pass' };
  }

  const chosenSkill = rng.pickWeighted(usable, (sk) => sk.weight);
  if (chosenSkill.target_type === 'self' || chosenSkill.target_type === 'aoe') {
    return { kind: 'skill', skill: chosenSkill };
  }

  const validTargets = getValidTargetUnits(
    allUnits,
    enemy,
    chosenSkill.target_type,
    chosenSkill.target_ranks,
  );
  if (validTargets.length === 0) {
    return { kind: 'pass' };
  }

  // 嘲讽强制锁定
  const taunters = validTargets.filter((t) => hasStatus(t, 'taunt'));
  if (taunters.length > 0) {
    const picked = taunters.length === 1 ? taunters[0] : rng.pick(taunters);
    return { kind: 'skill', skill: chosenSkill, targetId: picked.id };
  }

  // HP% 最低的目标权重 ×1.5
  let minHpPct = Infinity;
  for (const t of validTargets) {
    const pct = t.hp / t.maxHp;
    if (pct < minHpPct) minHpPct = pct;
  }
  const picked = rng.pickWeighted(validTargets, (t) =>
    t.hp / t.maxHp <= minHpPct + 1e-6 ? 1.5 : 1.0,
  );

  return { kind: 'skill', skill: chosenSkill, targetId: picked.id };
}
