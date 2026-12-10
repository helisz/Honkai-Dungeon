import { describe, expect, it } from 'vitest';
import { getGameConfig } from '../src/core/config/loader';
import { simulateEncounterBatch } from '../src/core/battle/simulator';

describe('headless battle simulator', () => {
  const cfg = getGameConfig();

  it('completes 1-1 through 1-4 boss simulations cleanly without crashes or infinite loops', () => {
    const r1 = simulateEncounterBatch(cfg, 'enc_1_1_boss', 'blue', 5, 5, 100);
    const r2 = simulateEncounterBatch(cfg, 'enc_1_2_boss', 'blue', 8, 5, 200);
    const r3 = simulateEncounterBatch(cfg, 'enc_1_3_boss', 'purple', 12, 5, 300);
    const r4 = simulateEncounterBatch(cfg, 'enc_1_4_boss', 'gold', 20, 5, 400);

    for (const r of [r1, r2, r3, r4]) {
      expect(r.runs).toBe(5);
      expect(r.avgRounds).toBeGreaterThan(0);
      expect(r.avgRounds).toBeLessThan(40);
      expect(r.avgPlayerDamage).toBeGreaterThan(0);
    }
  });
});
