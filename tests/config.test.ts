import { describe, expect, it } from 'vitest';
import { computeResponsiveWidth, BASE_GAME_WIDTH, MAX_GAME_WIDTH } from '../src/config/layout';
import { getGameConfig } from '../src/core/config/loader';
import { createDefaultSave, saveService } from '../src/services/SaveService';

describe('game_config & Phase 0 infrastructure', () => {
  it('validates game_config.json against zod schema and cross-references', () => {
    const cfg = getGameConfig();
    expect(cfg.party_characters).toHaveLength(4);
    expect(cfg.stages).toHaveLength(4);
    expect(cfg.equipment_database.light_cones).toHaveLength(4);
    expect(cfg.equipment_database.relic_slots).toHaveLength(6);
    for (const ch of cfg.party_characters) {
      expect(ch.skills).toHaveLength(5);
      expect(ch.skills.map((s) => s.slot)).toEqual([1, 2, 3, 4, 5]);
    }
  });

  it('computes landscape responsive width properly', () => {
    expect(computeResponsiveWidth(1920, 1080)).toBe(BASE_GAME_WIDTH);
    expect(computeResponsiveWidth(1024, 768)).toBe(BASE_GAME_WIDTH);
    // 20:9 ultrawide -> 540 * (20/9) = 1200
    expect(computeResponsiveWidth(2400, 1080)).toBe(1200);
    // Extreme ultrawide clamped at 1440
    expect(computeResponsiveWidth(4000, 1000)).toBe(MAX_GAME_WIDTH);
  });

  it('exports and imports save JSON cleanly', () => {
    const def = createDefaultSave();
    def.credits = 12345;
    def.stellarJade = 640;
    const json = saveService.exportToJson(def);
    const restored = saveService.importFromJson(json);
    expect(restored.credits).toBe(12345);
    expect(restored.stellarJade).toBe(640);
    expect(restored.partyOrder).toEqual(['trailblazer', 'march7th', 'danheng', 'natasha']);
  });
});
