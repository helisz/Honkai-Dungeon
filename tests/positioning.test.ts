import { describe, expect, it } from 'vitest';
import { findEnemy, getGameConfig } from '../src/core/config/loader';
import {
  compactSideAfterDeath,
  displaceUnit,
  executeAdjacentSwap,
  findFrontEmptyRank,
  resolveSkillTargets,
} from '../src/core/battle/positioning';
import { buildEnemyUnit, buildPlayerUnit } from '../src/core/progression/stats';

describe('positioning & 2-slot boss rules', () => {
  const cfg = getGameConfig();

  function makeParty() {
    return [
      buildPlayerUnit(cfg, { characterId: 'trailblazer', level: 20, rank: 1 }),
      buildPlayerUnit(cfg, { characterId: 'march7th', level: 20, rank: 2 }),
      buildPlayerUnit(cfg, { characterId: 'danheng', level: 20, rank: 3 }),
      buildPlayerUnit(cfg, { characterId: 'natasha', level: 20, rank: 4 }),
    ];
  }

  it('swaps adjacent allies cleanly and blocks sealed units', () => {
    const party = makeParty();
    const res = executeAdjacentSwap(party, party[0], 2);
    expect(res).toEqual({ fromRank: 1, toRank: 2, swappedWithId: party[1].id });
    expect(party[0].ranks).toEqual([2]);
    expect(party[1].ranks).toEqual([1]);

    // Sealed unit cannot swap or be swapped with
    party[1].statuses.push({ id: 'sealed', value: 0, duration: 99 });
    expect(executeAdjacentSwap(party, party[0], 1)).toBeNull();
  });

  it('knocks back unit and shifts intervening allies forward, stopping at boundary or fixed unit', () => {
    const party = makeParty();
    displaceUnit(party, party[0], 2); // TB 1 -> 3; M7 2->1, DH 3->2
    expect(party[0].ranks).toEqual([3]);
    expect(party[1].ranks).toEqual([1]);
    expect(party[2].ranks).toEqual([2]);
    expect(party[3].ranks).toEqual([4]);
  });

  it('shifts 2-slot boss forward to 1-2 when all front enemies die', () => {
    const p1 = buildEnemyUnit(cfg, findEnemy(cfg, 'ice_pillar'), 'p1', 1);
    const p2 = buildEnemyUnit(cfg, findEnemy(cfg, 'ice_pillar'), 'p2', 2);
    const cocolia = buildEnemyUnit(cfg, findEnemy(cfg, 'cocolia'), 'boss', 3);
    const units = [p1, p2, cocolia];

    p1.alive = false;
    p1.ranks = [];
    compactSideAfterDeath(units, 'enemy');
    // p2 is still in front -> boss stays at 3-4
    expect(cocolia.ranks).toEqual([3, 4]);
    expect(findFrontEmptyRank(units, 'enemy')).toBe(1);

    p2.alive = false;
    p2.ranks = [];
    compactSideAfterDeath(units, 'enemy');
    // front is completely empty -> boss shifts to 1-2
    expect(cocolia.ranks).toEqual([1, 2]);
    expect(findFrontEmptyRank(units, 'enemy')).toBe(3);
  });

  it('deduplicates 2-slot boss on AoE and resolves blast adjacent outside its 2 slots', () => {
    const tb = buildPlayerUnit(cfg, { characterId: 'trailblazer', level: 20, rank: 1 });
    const grizzly = buildEnemyUnit(cfg, findEnemy(cfg, 'automaton_grizzly'), 'e_griz', 2);
    const svarog = buildEnemyUnit(cfg, findEnemy(cfg, 'svarog'), 'e_svarog', 3);
    const units = [tb, grizzly, svarog];

    const aoe = resolveSkillTargets(units, tb, 'aoe', [1, 2, 3, 4]);
    expect(aoe.primary.map((u) => u.id)).toEqual(['e_griz', 'e_svarog']);

    const blast = resolveSkillTargets(units, tb, 'blast', [1, 2, 3, 4], 'e_svarog');
    expect(blast.primary.map((u) => u.id)).toEqual(['e_svarog']);
    expect(blast.adjacent.map((u) => u.id)).toEqual(['e_griz']);
  });
});
