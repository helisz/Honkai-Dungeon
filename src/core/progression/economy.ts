import { findLightCone } from '../config/loader';
import { GameConfig, RelicStatKey } from '../config/schema';
import { SeededRng } from '../rng';
import { devDropOverrides } from './gacha';
import { CharacterBuild, createPresetPartyBuilds, PresetTier, RelicBuildItem } from './stats';
import { SaveData } from '../../services/SaveService';

export function getCharLevelUpCost(cfg: GameConfig, currentLevel: number): number {
  return Math.round(cfg.progression.char_level_cost_mult * currentLevel);
}

export function getLightConeLevelUpCost(
  cfg: GameConfig,
  rarity: 3 | 4 | 5,
  currentLevel: number,
): number {
  const mult =
    rarity === 3
      ? cfg.progression.light_cone_cost_mult.rarity_3
      : rarity === 4
        ? cfg.progression.light_cone_cost_mult.rarity_4
        : cfg.progression.light_cone_cost_mult.rarity_5;
  return Math.round(mult * currentLevel);
}

export function getRelicLevelUpCost(
  cfg: GameConfig,
  rarity: 3 | 4 | 5,
  currentLevel: number,
): number {
  const mult =
    rarity === 3
      ? cfg.progression.relic_cost_mult.rarity_3
      : rarity === 4
        ? cfg.progression.relic_cost_mult.rarity_4
        : cfg.progression.relic_cost_mult.rarity_5;
  return Math.round(mult * currentLevel);
}

export function getSalvageCredits(cfg: GameConfig, rarity: 3 | 4 | 5): number {
  const s = cfg.currency_and_gacha.salvage_credits;
  return rarity === 3 ? s.rarity_3 : rarity === 4 ? s.rarity_4 : s.rarity_5;
}

export function upgradeCharacterLevel(
  cfg: GameConfig,
  save: SaveData,
  characterId: string,
): { ok: boolean; reason?: string; cost?: number } {
  const ch = save.characters[characterId];
  if (!ch) return { ok: false, reason: '角色不存在' };
  if (ch.level >= save.levelCap) {
    return { ok: false, reason: `已达当前等级上限 Lv.${save.levelCap}` };
  }
  const cost = getCharLevelUpCost(cfg, ch.level);
  if (save.credits < cost) {
    return { ok: false, reason: `信用点不足（需要 ${cost}）` };
  }
  save.credits -= cost;
  ch.level += 1;
  return { ok: true, cost };
}

export function upgradeLightCone(
  cfg: GameConfig,
  save: SaveData,
  uid: string,
): { ok: boolean; reason?: string; cost?: number } {
  const lc = save.lightCones.find((l) => l.uid === uid);
  if (!lc) return { ok: false, reason: '光锥不存在' };
  if (lc.level >= save.levelCap) {
    return { ok: false, reason: `已达当前上限 Lv.${save.levelCap}` };
  }
  const lcCfg = findLightCone(cfg, lc.configId);
  const cost = getLightConeLevelUpCost(cfg, lcCfg.rarity, lc.level);
  if (save.credits < cost) {
    return { ok: false, reason: `信用点不足（需要 ${cost}）` };
  }
  save.credits -= cost;
  lc.level += 1;
  return { ok: true, cost };
}

export function upgradeRelic(
  cfg: GameConfig,
  save: SaveData,
  uid: string,
): { ok: boolean; reason?: string; cost?: number } {
  const relic = save.relics.find((r) => r.uid === uid);
  if (!relic) return { ok: false, reason: '遗器不存在' };
  if (relic.level >= save.levelCap) {
    return { ok: false, reason: `已达当前上限 Lv.${save.levelCap}` };
  }
  const cost = getRelicLevelUpCost(cfg, relic.rarity, relic.level);
  if (save.credits < cost) {
    return { ok: false, reason: `信用点不足（需要 ${cost}）` };
  }
  save.credits -= cost;
  relic.level += 1;
  return { ok: true, cost };
}

export function isLightConeEquipped(save: SaveData, uid: string): boolean {
  return Object.values(save.characters).some((ch) => ch.lightConeUid === uid);
}

export function isRelicEquipped(save: SaveData, uid: string): boolean {
  return Object.values(save.characters).some((ch) =>
    Object.values(ch.relicUids).includes(uid),
  );
}

/** 一键分解所有未装备且品质 ≤ maxRarity 的冗余光锥与遗器 */
export function salvageUnequippedGear(
  cfg: GameConfig,
  save: SaveData,
  maxRarity: 3 | 4 | 5 = 5,
): { count: number; creditsGained: number } {
  let count = 0;
  let creditsGained = 0;

  const keptLcs: SaveData['lightCones'] = [];
  for (const lc of save.lightCones) {
    const rarity = findLightCone(cfg, lc.configId).rarity;
    if (!isLightConeEquipped(save, lc.uid) && rarity <= maxRarity) {
      count += 1;
      creditsGained += getSalvageCredits(cfg, rarity);
    } else {
      keptLcs.push(lc);
    }
  }
  save.lightCones = keptLcs;

  const keptRelics: SaveData['relics'] = [];
  for (const r of save.relics) {
    if (!isRelicEquipped(save, r.uid) && r.rarity <= maxRarity) {
      count += 1;
      creditsGained += getSalvageCredits(cfg, r.rarity);
    } else {
      keptRelics.push(r);
    }
  }
  save.relics = keptRelics;

  save.credits += creditsGained;
  return { count, creditsGained };
}

/** DevMode：一键注入并装配预设配装（蓝/紫/5★毕业），同步提升等级与上限 */
export function applyPresetLoadoutToSave(
  save: SaveData,
  tier: PresetTier,
  levelOverride?: number,
): void {
  const level = levelOverride ?? (tier === 'blue' ? 8 : tier === 'purple' ? 16 : 20);
  if (level > save.levelCap) save.levelCap = level;

  const builds = createPresetPartyBuilds(tier, level);
  for (const b of builds) {
    const ch = save.characters[b.characterId];
    if (!ch) continue;
    ch.level = level;

    if (b.lightCone) {
      const lcUid = makeUid(`preset_lc_${b.characterId}`);
      save.lightCones.push({
        uid: lcUid,
        configId: b.lightCone.configId,
        level: b.lightCone.level,
      });
      ch.lightConeUid = lcUid;
    }

    for (const r of b.relics ?? []) {
      const rUid = makeUid(`preset_rel_${b.characterId}_${r.slot}`);
      save.relics.push({
        uid: rUid,
        slot: r.slot,
        rarity: r.rarity,
        level: r.level,
        mainStatKey: r.mainStatKey,
        element: r.element,
      });
      ch.relicUids[r.slot] = rUid;
    }
  }
}

/**
 * 将存档中的 4 人编队（含等级、光锥、遗器）转为战斗核心所需的 CharacterBuild[]。
 */
export function buildPartyFromSave(
  save: SaveData,
  currentHps?: Record<string, number>,
): CharacterBuild[] {
  return save.partyOrder.map((charId, idx) => {
    const ch = save.characters[charId];
    const lc = ch?.lightConeUid
      ? save.lightCones.find((l) => l.uid === ch.lightConeUid)
      : undefined;

    const relics: RelicBuildItem[] = [];
    if (ch) {
      for (const uid of Object.values(ch.relicUids)) {
        if (!uid) continue;
        const r = save.relics.find((item) => item.uid === uid);
        if (r) {
          relics.push({
            slot: r.slot,
            rarity: r.rarity,
            level: r.level,
            mainStatKey: r.mainStatKey,
            element: r.element,
          });
        }
      }
    }

    return {
      characterId: charId,
      level: ch?.level ?? 1,
      rank: idx + 1,
      currentHp: currentHps?.[charId],
      lightCone: lc ? { configId: lc.configId, level: lc.level } : undefined,
      relics,
    };
  });
}

let dropSeq = 1;
function makeUid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${dropSeq++}`;
}

function rollDropRarity(minR: 3 | 4 | 5, maxR: 3 | 4 | 5, rng: SeededRng): 3 | 4 | 5 {
  const effMax = devDropOverrides.ignoreStageCap ? 5 : maxR;
  if (devDropOverrides.rarityRateMult >= 999) {
    return effMax;
  }
  if (effMax === minR) return minR;
  // 按倍率提升高星权重
  const highWeight = Math.min(1, 0.25 * devDropOverrides.rarityRateMult);
  if (effMax === 5 && rng.chance(highWeight * 0.5)) return 5;
  if (effMax >= 4 && minR <= 3 && rng.chance(highWeight)) return 4;
  return rng.int(minR, effMax) as 3 | 4 | 5;
}

export function rollStageRelicDrop(
  cfg: GameConfig,
  stageId: string,
  rng: SeededRng,
): SaveData['relics'][number] {
  const stage = cfg.stages.find((s) => s.id === stageId);
  if (!stage) throw new Error(`Unknown stage: ${stageId}`);

  const allSlots = ['head', 'hands', 'body', 'feet', 'sphere', 'rope'] as const;
  const slot = devDropOverrides.ignoreStageCap
    ? rng.pick(allSlots)
    : rng.pick(stage.drop_relic_slots);
  const rarity = rollDropRarity(stage.drop_rarity_min, stage.drop_rarity_max, rng);
  const slotCfg = cfg.equipment_database.relic_slots.find((s) => s.slot === slot)!;
  const statCfg = rng.pick(slotCfg.main_stats);
  const element =
    statCfg.key === 'elem_dmg_pct'
      ? rng.pick(['physical', 'ice', 'wind'] as const)
      : undefined;

  return {
    uid: makeUid('relic'),
    slot,
    rarity,
    level: 1,
    mainStatKey: statCfg.key as RelicStatKey,
    element,
  };
}

export function rollStageLightConeDrop(
  cfg: GameConfig,
  stageId: string,
  rng: SeededRng,
): SaveData['lightCones'][number] {
  const stage = cfg.stages.find((s) => s.id === stageId);
  if (!stage) throw new Error(`Unknown stage: ${stageId}`);

  const targetRarity = rollDropRarity(stage.drop_rarity_min, stage.drop_rarity_max, rng);
  const pool = cfg.equipment_database.light_cones.filter((lc) => lc.rarity === targetRarity);
  const chosen = rng.pick(pool.length > 0 ? pool : cfg.equipment_database.light_cones);
  return {
    uid: makeUid('lc'),
    configId: chosen.id,
    level: 1,
  };
}
