import { describe, expect, it } from 'vitest';
import { getGameConfig } from '../src/core/config/loader';
import {
  calculateBleedDamage,
  calculateDamage,
  calculateHeal,
  calculateShield,
  getDamageReductionMultiplier,
  getLevelScale,
} from '../src/core/battle/formulas';
import { buildEnemyUnit, buildPlayerUnit } from '../src/core/progression/stats';
import { findEnemy } from '../src/core/config/loader';
import { SeededRng } from '../src/core/rng';

describe('battle formulas', () => {
  const cfg = getGameConfig();

  it('scales level factor linearly from 0.45 (Lv.1) to 1.0 (Lv.20)', () => {
    expect(getLevelScale(1)).toBeCloseTo(0.45, 5);
    expect(getLevelScale(20)).toBeCloseTo(1.0, 5);
    expect(getLevelScale(10)).toBeGreaterThan(0.7);
  });

  it('calculates DEF mitigation and multiplicative DR including Cocolia ice pillars', () => {
    const cocolia = buildEnemyUnit(cfg, findEnemy(cfg, 'cocolia'), 'e_cocolia', 3);
    const p1 = buildEnemyUnit(cfg, findEnemy(cfg, 'ice_pillar'), 'e_p1', 1);
    const p2 = buildEnemyUnit(cfg, findEnemy(cfg, 'ice_pillar'), 'e_p2', 2);
    const dr2 = getDamageReductionMultiplier(cocolia, [cocolia, p1, p2], cfg);
    expect(dr2).toBeCloseTo(0.75 * 0.75, 5);

    p1.alive = false;
    const dr1 = getDamageReductionMultiplier(cocolia, [cocolia, p1, p2], cfg);
    expect(dr1).toBeCloseTo(0.75, 5);
  });

  it('applies In the Night SPD bonus (per 10 SPD over 100, capped at 4 stacks) on Basic/Skill only', () => {
    const danheng = buildPlayerUnit(cfg, {
      characterId: 'danheng',
      level: 20,
      rank: 3,
      lightCone: { configId: 'lc_in_the_night', level: 20 },
      relics: [{ slot: 'feet', rarity: 5, level: 20, mainStatKey: 'spd_flat' }], // 118+18=136 -> 3 stacks
    });
    const enemy = buildEnemyUnit(cfg, findEnemy(cfg, 'everwinter_shadewalker'), 'e1', 1);
    danheng.critRate = 0; // disable crit for deterministic check

    const rng1 = new SeededRng(42);
    const skillDmg = calculateDamage({
      attacker: danheng,
      target: enemy,
      allUnits: [danheng, enemy],
      cfg,
      rng: rng1,
      multiplier: 1.0,
      element: 'wind',
      skillType: 'skill',
      canCrit: false,
    });

    const rng2 = new SeededRng(42);
    const ultDmg = calculateDamage({
      attacker: danheng,
      target: enemy,
      allUnits: [danheng, enemy],
      cfg,
      rng: rng2,
      multiplier: 1.0,
      element: 'wind',
      skillType: 'ultimate',
      canCrit: false,
    });

    // 3 stacks * 6% = +18% on skill vs 0% on ult
    expect(skillDmg.damage / ultDmg.damage).toBeCloseTo(1.18, 1);
  });

  it('computes heal, shield, and bleed formulas properly', () => {
    const nat = buildPlayerUnit(cfg, {
      characterId: 'natasha',
      level: 20,
      rank: 4,
      relics: [{ slot: 'body', rarity: 5, level: 20, mainStatKey: 'heal_bonus' }],
    });
    expect(calculateHeal(nat, 850, cfg)).toBe(Math.round(850 * 1.24));
    expect(calculateShield(nat, 650, cfg)).toBe(650);
    expect(calculateBleedDamage(135, cfg)).toBe(Math.round(135 * 0.3));
  });
});
