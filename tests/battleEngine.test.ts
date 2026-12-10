import { describe, expect, it } from 'vitest';
import { findEnemy, getGameConfig } from '../src/core/config/loader';
import { BattleEngine } from '../src/core/battle/BattleEngine';
import { hasStatus } from '../src/core/battle/formulas';
import { buildEnemyUnit, buildPlayerUnit, createPresetPartyBuilds } from '../src/core/progression/stats';

describe('BattleEngine core rules & Boss scripts', () => {
  const cfg = getGameConfig();

  function makeStandardParty(level = 20) {
    return createPresetPartyBuilds('gold', level).map((b) => buildPlayerUnit(cfg, b));
  }

  it('supports free-action Move once per round without ending turn or costing SP', () => {
    const party = makeStandardParty();
    const enemy = buildEnemyUnit(cfg, findEnemy(cfg, 'everwinter_shadewalker'), 'e1', 1);
    const engine = new BattleEngine(cfg, party, [enemy], { seed: 7 });
    engine.start();

    const active = engine.getActiveUnit()!;
    const spBefore = engine.state.sp;
    const origRank = active.ranks[0];
    const targetRank = origRank === 1 ? 2 : origRank - 1;

    engine.executeFreeMove(targetRank);
    expect(active.ranks[0]).toBe(targetRank);
    expect(engine.state.sp).toBe(spBefore);
    expect(engine.state.awaitingPlayerInput).toBe(true);
    expect(engine.getActiveUnit()?.id).toBe(active.id);

    // Second free move in same round must throw
    expect(() => engine.executeFreeMove(origRank)).toThrow();
  });

  it('Defend restores +1 SP, grants +10 energy, and ends turn', () => {
    const party = makeStandardParty();
    const enemy = buildEnemyUnit(cfg, findEnemy(cfg, 'everwinter_shadewalker'), 'e1', 1);
    const engine = new BattleEngine(cfg, party, [enemy], { seed: 11 });
    engine.start();

    const active = engine.getActiveUnit()!;
    engine.state.sp = 0;
    engine.executeDefend();
    expect(engine.state.sp).toBe(1);
    expect(active.defending).toBe(true);
    expect(active.energy).toBeGreaterThanOrEqual(10);
  });

  it('executes queued Ultimate immediately as an insertion without ending active turn', () => {
    const party = makeStandardParty();
    const enemy = buildEnemyUnit(cfg, findEnemy(cfg, 'automaton_grizzly'), 'e1', 1);
    enemy.maxHp = 20000;
    enemy.hp = 20000;
    const engine = new BattleEngine(cfg, party, [enemy], { seed: 15 });
    engine.start();

    const active = engine.getActiveUnit()!;
    const danheng = engine.getUnit('player_danheng')!;
    danheng.energy = 100;
    const hpBefore = enemy.hp;

    const events = engine.queueUltimate(danheng.id, enemy.id);
    expect(events.some((e) => e.type === 'SkillUsed' && e.isUltimate && e.unitId === danheng.id)).toBe(true);
    expect(danheng.energy).toBe(0);
    expect(enemy.hp).toBeLessThan(hpBefore);
    // Active player turn is NOT consumed
    expect(engine.state.awaitingPlayerInput).toBe(true);
    expect(engine.getActiveUnit()?.id).toBe(active.id);
  });

  it('grants Resilience after Stun/Freeze expires to prevent stunlock', () => {
    const party = makeStandardParty();
    const boss = buildEnemyUnit(cfg, findEnemy(cfg, 'svarog'), 'e_svarog', 3);
    boss.baseSpd = 200; // guarantee Svarog acts first
    boss.statuses.push({ id: 'frozen', value: 0, duration: 1 });

    const engine = new BattleEngine(cfg, party, [boss], { seed: 21 });
    const events = engine.start();
    expect(events.some((e) => e.type === 'TurnSkipped' && e.unitId === boss.id && e.reason === 'frozen')).toBe(true);
    expect(hasStatus(boss, 'frozen')).toBe(false);
    expect(hasStatus(boss, 'resilience')).toBe(true);
  });

  it('triggers Cocolia Phase 2 pillar respawn and Charge Toughness Break', () => {
    const party = makeStandardParty();
    const cocolia = buildEnemyUnit(cfg, findEnemy(cfg, 'cocolia'), 'e_cocolia', 3);
    // Place Cocolia just above 50% HP and at rank 1-2 for Trailblazer reach
    cocolia.ranks = [1, 2];
    cocolia.hp = Math.floor(cocolia.maxHp * 0.51);
    cocolia.baseSpd = 50;

    const engine = new BattleEngine(cfg, party, [cocolia], { seed: 33 });
    engine.start();

    // Hit Cocolia with Dan Heng ult to cross 50% threshold
    const dh = engine.getUnit('player_danheng')!;
    dh.energy = 100;
    const events = engine.queueUltimate(dh.id, cocolia.id);
    expect(cocolia.bossPhase).toBe(2);
    expect(events.some((e) => e.type === 'BossPhaseChanged' && e.phase === 2)).toBe(true);
    const pillars = engine.state.units.filter((u) => u.alive && u.configId === 'ice_pillar');
    expect(pillars.length).toBe(2);

    // Manually set Cocolia charging with 30 toughness and break with Trailblazer Ult (30 toughness)
    cocolia.charge = {
      skillId: 'cataclysm',
      skillName: '创世绝响',
      multiplier: 2.5,
      element: 'ice',
      toughness: 30,
      maxToughness: 100,
      turnsRemaining: 1,
    };
    // Give Cocolia Resilience to verify Break stun bypasses Boss control immunity
    cocolia.statuses.push({ id: 'resilience', value: 0, duration: 1 });
    const tb = engine.getUnit('player_trailblazer')!;
    tb.energy = 100;
    const breakEvents = engine.queueUltimate(tb.id, cocolia.id);
    expect(breakEvents.some((e) => e.type === 'ChargeBroken' && e.unitId === cocolia.id)).toBe(true);
    expect(cocolia.charge).toBeUndefined();
    expect(hasStatus(cocolia, 'stun')).toBe(true);
  });

  it('unseals player immediately when Svarog auxiliary robot arm is destroyed', () => {
    const party = makeStandardParty();
    const svarog = buildEnemyUnit(cfg, findEnemy(cfg, 'svarog'), 'e_svarog', 3);
    svarog.baseSpd = 200;
    const engine = new BattleEngine(cfg, party, [svarog], { seed: 44 });
    // Force round to 1 so next round is 2 (Svarog grabs on round 2)
    engine.state.round = 1;
    engine.start();

    const arm = engine.state.units.find((u) => u.alive && u.configId === 'auxiliary_robot_arm');
    expect(arm).toBeDefined();
    const sealedPlayer = engine.getUnit(arm!.attachedToUnitId!)!;
    expect(hasStatus(sealedPlayer, 'sealed')).toBe(true);

    // Kill arm with Dan Heng ult
    const dh = engine.getUnit('player_danheng')!;
    if (!hasStatus(dh, 'sealed')) {
      dh.energy = 100;
      arm!.hp = 10;
      engine.queueUltimate(dh.id, arm!.id);
      expect(arm!.alive).toBe(false);
      expect(hasStatus(sealedPlayer, 'sealed')).toBe(false);
    }
  });

  it('produces identical battle results given the same seed and action sequence', () => {
    const runWithSeed = (seed: number) => {
      const party = makeStandardParty();
      const enemy = buildEnemyUnit(cfg, findEnemy(cfg, 'silvermane_soldier'), 'e1', 1);
      const engine = new BattleEngine(cfg, party, [enemy], { seed });
      engine.start();
      for (let i = 0; i < 4 && !engine.isEnded(); i++) {
        const active = engine.getActiveUnit()!;
        if (engine.canUsePlayerSkill(active.id, 1)) {
          engine.executeSkill(1, enemy.id);
        } else {
          engine.executeDefend();
        }
      }
      return {
        enemyHp: enemy.hp,
        sp: engine.state.sp,
        partyHps: party.map((p) => p.hp),
      };
    };

    expect(runWithSeed(999)).toEqual(runWithSeed(999));
  });
});
