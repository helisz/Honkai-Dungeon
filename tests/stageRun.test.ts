import { describe, expect, it } from 'vitest';
import { getGameConfig } from '../src/core/config/loader';
import { upgradeCharacterLevel } from '../src/core/progression/economy';
import { StageRun } from '../src/core/stage/StageRun';
import { createDefaultSave } from '../src/services/SaveService';

describe('StageRun & progression economy', () => {
  const cfg = getGameConfig();

  it('enforces level cap and credit cost when upgrading characters', () => {
    const save = createDefaultSave();
    save.credits = 5000;
    save.levelCap = 5;

    for (let i = 0; i < 4; i++) {
      const res = upgradeCharacterLevel(cfg, save, 'trailblazer');
      expect(res.ok).toBe(true);
    }
    expect(save.characters.trailblazer.level).toBe(5);
    const capped = upgradeCharacterLevel(cfg, save, 'trailblazer');
    expect(capped.ok).toBe(false);
  });

  it('resolves chest, rest, retreat settlement, and unused item return', () => {
    const save = createDefaultSave();
    save.clearedStages = ['1-1'];
    const run = new StageRun(cfg, save, '1-2', { first_aid_spray: 2 }, 777);

    // Jump to chest node (index 2 in 1-2)
    run.nodeIndex = 2;
    const chest = run.resolveChestNode();
    expect(chest.credits).toBeGreaterThan(0);
    expect(run.nodeIndex).toBe(3);

    // Jump to rest node (index 4 in 1-2) and damage a hero first
    run.nodeIndex = 4;
    run.currentHps.trailblazer = 100;
    const healed = run.resolveRestNode();
    expect(healed.trailblazer).toBeGreaterThan(0);
    expect(run.currentHps.trailblazer).toBeGreaterThan(100);

    // Start battle and retreat
    const engine = run.createBattleForCurrentNode();
    engine.start();
    engine.executeRetreat();
    const settlement = run.completeBattleNode(engine);
    expect(settlement).not.toBeNull();
    expect(settlement!.outcome).toBe('retreat');
    expect(settlement!.rewards.credits).toBe(chest.credits);

    const beforeSpray = save.items.first_aid_spray ?? 0;
    run.applySettlementToSave(save, settlement!);
    // Unused 2 sprays returned to save
    expect(save.items.first_aid_spray).toBe(beforeSpray + 2);
  });
});
