import { GameConfig, RelicStatKey } from '../config/schema';
import { SeededRng } from '../rng';
import { CharacterBuild, RelicBuildItem } from './stats';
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

export function rollStageRelicDrop(
  cfg: GameConfig,
  stageId: string,
  rng: SeededRng,
): SaveData['relics'][number] {
  const stage = cfg.stages.find((s) => s.id === stageId);
  if (!stage) throw new Error(`Unknown stage: ${stageId}`);

  const slot = rng.pick(stage.drop_relic_slots);
  const rarity = rng.int(stage.drop_rarity_min, stage.drop_rarity_max) as 3 | 4 | 5;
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

  const pool = cfg.equipment_database.light_cones.filter(
    (lc) => lc.rarity >= stage.drop_rarity_min && lc.rarity <= stage.drop_rarity_max,
  );
  const chosen = rng.pick(pool.length > 0 ? pool : cfg.equipment_database.light_cones);
  return {
    uid: makeUid('lc'),
    configId: chosen.id,
    level: 1,
  };
}
