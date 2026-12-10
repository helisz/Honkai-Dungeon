import { describe, expect, it } from 'vitest';
import { getGameConfig } from '../src/core/config/loader';
import {
  applyPresetLoadoutToSave,
  salvageUnequippedGear,
  upgradeLightCone,
  upgradeRelic,
} from '../src/core/progression/economy';
import { devDropOverrides, pullLightConeGacha } from '../src/core/progression/gacha';
import { SeededRng } from '../src/core/rng';
import { createDefaultSave } from '../src/services/SaveService';

describe('Gacha 10/50 pity, gear upgrades, salvage & presets', () => {
  const cfg = getGameConfig();

  it('guarantees at least one 4★ within 10 pulls and one 5★ within 50 pulls', () => {
    devDropOverrides.rarityRateMult = 1;
    const save = createDefaultSave();
    save.stellarJade = 16000;
    const rng = new SeededRng(2026);

    const ten = pullLightConeGacha(cfg, save, 10, rng);
    expect(ten.ok).toBe(true);
    expect(ten.items).toHaveLength(10);
    expect(ten.items.some((i) => i.lightCone.rarity >= 4)).toBe(true);

    // Pull 4 more 10-pulls (total 50) -> must contain at least one 5★
    const all = [...ten.items];
    for (let i = 0; i < 4; i++) {
      const batch = pullLightConeGacha(cfg, save, 10, rng);
      expect(batch.ok).toBe(true);
      all.push(...batch.items);
    }
    expect(all.some((i) => i.lightCone.rarity === 5)).toBe(true);
  });

  it('upgrades equipped Light Cone and Relic respecting levelCap, and salvages only unequipped gear', () => {
    const save = createDefaultSave();
    save.credits = 10000;
    save.levelCap = 8;

    save.lightCones.push(
      { uid: 'lc_eq', configId: 'lc_arrows', level: 1 },
      { uid: 'lc_spare', configId: 'lc_only_silence', level: 1 },
    );
    save.characters.trailblazer.lightConeUid = 'lc_eq';

    save.relics.push(
      { uid: 'rel_eq', slot: 'head', rarity: 3, level: 1, mainStatKey: 'hp_flat' },
      { uid: 'rel_spare', slot: 'head', rarity: 5, level: 1, mainStatKey: 'hp_flat' },
    );
    save.characters.trailblazer.relicUids.head = 'rel_eq';

    expect(upgradeLightCone(cfg, save, 'lc_eq').ok).toBe(true);
    expect(save.lightCones[0].level).toBe(2);

    expect(upgradeRelic(cfg, save, 'rel_eq').ok).toBe(true);
    expect(save.relics[0].level).toBe(2);

    // Salvage unequipped -> 4★ LC (1500) + 5★ relic (5000) = 6500; equipped items preserved
    const creditsBefore = save.credits;
    const salvaged = salvageUnequippedGear(cfg, save, 5);
    expect(salvaged.count).toBe(2);
    expect(salvaged.creditsGained).toBe(6500);
    expect(save.credits).toBe(creditsBefore + 6500);
    expect(save.lightCones).toHaveLength(1);
    expect(save.relics).toHaveLength(1);
  });

  it('applies Gold Lv.20 preset loadout to all 4 characters', () => {
    const save = createDefaultSave();
    applyPresetLoadoutToSave(save, 'gold', 20);
    expect(save.levelCap).toBe(20);
    for (const id of save.partyOrder) {
      const ch = save.characters[id];
      expect(ch.level).toBe(20);
      expect(ch.lightConeUid).not.toBeNull();
      expect(Object.values(ch.relicUids).every(Boolean)).toBe(true);
    }
  });
});
