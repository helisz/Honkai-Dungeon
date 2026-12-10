import {
  ElementType,
  EnemyConfig,
  GameConfig,
  LightConeConfig,
  PartyCharacterConfig,
  RelicStatKey,
} from '../config/schema';
import { findCharacter, findLightCone } from '../config/loader';
import { getEnemyDef, getLevelScale } from '../battle/formulas';
import { BattleUnit } from '../battle/types';

export interface RelicBuildItem {
  slot: 'head' | 'hands' | 'body' | 'feet' | 'sphere' | 'rope';
  rarity: 3 | 4 | 5;
  level: number;
  mainStatKey: RelicStatKey;
  element?: ElementType;
}

export interface CharacterBuild {
  characterId: string;
  level: number;
  rank: number;
  currentHp?: number;
  lightCone?: { configId: string; level: number };
  relics?: RelicBuildItem[];
}

export function getRelicMainStatValue(
  cfg: GameConfig,
  relic: RelicBuildItem,
): number {
  const slotCfg = cfg.equipment_database.relic_slots.find((s) => s.slot === relic.slot);
  if (!slotCfg) return 0;
  const statCfg = slotCfg.main_stats.find((m) => m.key === relic.mainStatKey);
  if (!statCfg) return 0;
  const range =
    relic.rarity === 3
      ? statCfg.rarity_3
      : relic.rarity === 4
        ? statCfg.rarity_4
        : statCfg.rarity_5;
  const lv = Math.max(1, Math.min(20, relic.level));
  return range.lv1 + ((range.lv20 - range.lv1) * (lv - 1)) / 19;
}

export function buildPlayerUnit(
  cfg: GameConfig,
  build: CharacterBuild,
): BattleUnit {
  const charCfg: PartyCharacterConfig = findCharacter(cfg, build.characterId);
  const scale = getLevelScale(
    build.level,
    cfg.progression.level_scale_min,
    cfg.progression.max_level,
  );

  let baseHp = charCfg.base_stats_lv20.hp * scale;
  let baseAtk = charCfg.base_stats_lv20.atk * scale;
  const baseDef = charCfg.base_stats_lv20.def * scale;

  let lightCone: LightConeConfig | undefined;
  if (build.lightCone) {
    lightCone = findLightCone(cfg, build.lightCone.configId);
    const lcScale = getLevelScale(
      build.lightCone.level,
      cfg.progression.level_scale_min,
      cfg.progression.max_level,
    );
    baseHp += lightCone.hp_lv20 * lcScale;
    baseAtk += lightCone.atk_lv20 * lcScale;
  }

  let hpFlat = 0;
  let atkFlat = 0;
  let hpPct = 0;
  let atkPct = 0;
  let defPct = 0;
  let critRate = charCfg.base_stats_lv20.crit_rate;
  let healBonus = 0;
  let spdFlat = 0;
  let energyRegenPct = 0;
  const elemDmgPct: Record<ElementType, number> = {
    physical: 0,
    ice: 0,
    wind: 0,
  };

  for (const relic of build.relics ?? []) {
    const val = getRelicMainStatValue(cfg, relic);
    switch (relic.mainStatKey) {
      case 'hp_flat':
        hpFlat += val;
        break;
      case 'atk_flat':
        atkFlat += val;
        break;
      case 'hp_pct':
        hpPct += val;
        break;
      case 'atk_pct':
        atkPct += val;
        break;
      case 'def_pct':
        defPct += val;
        break;
      case 'crit_rate':
        critRate += val;
        break;
      case 'heal_bonus':
        healBonus += val;
        break;
      case 'spd_flat':
        spdFlat += val;
        break;
      case 'elem_dmg_pct':
        elemDmgPct[relic.element ?? charCfg.element] += val;
        break;
      case 'energy_regen_pct':
        energyRegenPct += val;
        break;
    }
  }

  const maxHp = Math.round(baseHp * (1 + hpPct) + hpFlat);
  const finalAtk = Math.round(baseAtk * (1 + atkPct) + atkFlat);
  const finalDef = Math.round(baseDef * (1 + defPct));
  const finalSpd = Math.round(charCfg.base_stats_lv20.spd + spdFlat);

  const hp =
    build.currentHp !== undefined
      ? Math.max(1, Math.min(maxHp, Math.round(build.currentHp)))
      : maxHp;

  return {
    id: `player_${charCfg.id}`,
    configId: charCfg.id,
    name: charCfg.name,
    side: 'player',
    level: build.level,
    element: charCfg.element,
    size: 1,
    fixed: false,
    isBoss: false,
    canAct: true,
    ranks: [build.rank],
    maxHp,
    hp,
    baseAtk: finalAtk,
    baseDef: finalDef,
    baseSpd: finalSpd,
    critRate,
    critDmg: charCfg.base_stats_lv20.crit_dmg,
    healBonus,
    elemDmgPct,
    energyRegenPct,
    resists: { control: 0, debuff: 0, displacement: 0 },
    energy: 0,
    alive: true,
    playerSkills: charCfg.skills,
    lightCone,
    statuses: [],
    defending: false,
    usedFreeMoveThisRound: false,
    usedItemThisTurn: false,
    turnsActed: 0,
    lcKillAtkBuffTurns: 0,
    bossPhase: 1,
  };
}

export function buildEnemyUnit(
  cfg: GameConfig,
  enemyCfg: EnemyConfig,
  instanceId: string,
  rank: number,
  hpMult = 1,
): BattleUnit {
  const maxHp = Math.max(1, Math.round(enemyCfg.stats.hp * hpMult));
  const ranks = enemyCfg.size === 2 ? [rank, rank + 1] : [rank];
  const def = enemyCfg.stats.def ?? getEnemyDef(enemyCfg.level, cfg);

  return {
    id: instanceId,
    configId: enemyCfg.id,
    name: enemyCfg.name,
    side: 'enemy',
    level: enemyCfg.level,
    element: enemyCfg.skills[0]?.element ?? 'physical',
    size: enemyCfg.size,
    fixed: enemyCfg.fixed,
    isBoss: enemyCfg.is_boss,
    canAct: enemyCfg.can_act,
    ranks,
    maxHp,
    hp: maxHp,
    baseAtk: enemyCfg.stats.atk,
    baseDef: def,
    baseSpd: enemyCfg.stats.spd,
    critRate: 0,
    critDmg: 0,
    healBonus: 0,
    elemDmgPct: { physical: 0, ice: 0, wind: 0 },
    energyRegenPct: 0,
    resists: { ...enemyCfg.resists },
    energy: 0,
    alive: true,
    enemySkills: enemyCfg.skills,
    scriptId: enemyCfg.script,
    statuses: [],
    defending: false,
    usedFreeMoveThisRound: false,
    usedItemThisTurn: false,
    turnsActed: 0,
    lcKillAtkBuffTurns: 0,
    bossPhase: 1,
  };
}

export type PresetTier = 'blue' | 'purple' | 'gold';

/**
 * 构建 GDD 7.2 预设配装小队（用于战斗模拟器与 DevMode）。
 */
export function createPresetPartyBuilds(
  tier: PresetTier,
  levelOverride?: number,
): CharacterBuild[] {
  const level =
    levelOverride ?? (tier === 'blue' ? 5 : tier === 'purple' ? 12 : 20);
  const rarity: 3 | 4 | 5 = tier === 'blue' ? 3 : tier === 'purple' ? 4 : 5;
  const defaultLc =
    tier === 'blue'
      ? 'lc_arrows'
      : tier === 'purple'
        ? 'lc_only_silence'
        : 'lc_cruising';

  const makeRelics = (
    bodyKey: RelicStatKey,
    feetKey: RelicStatKey,
    sphereKey: RelicStatKey,
    ropeKey: RelicStatKey,
    element: ElementType,
  ): RelicBuildItem[] => [
    { slot: 'head', rarity, level, mainStatKey: 'hp_flat' },
    { slot: 'hands', rarity, level, mainStatKey: 'atk_flat' },
    { slot: 'body', rarity, level, mainStatKey: bodyKey },
    { slot: 'feet', rarity, level, mainStatKey: feetKey },
    { slot: 'sphere', rarity, level, mainStatKey: sphereKey, element },
    { slot: 'rope', rarity, level, mainStatKey: ropeKey },
  ];

  return [
    {
      characterId: 'trailblazer',
      level,
      rank: 1,
      lightCone: { configId: defaultLc, level },
      relics: makeRelics('atk_pct', 'spd_flat', 'elem_dmg_pct', 'energy_regen_pct', 'physical'),
    },
    {
      characterId: 'march7th',
      level,
      rank: 2,
      lightCone: { configId: defaultLc, level },
      relics: makeRelics('def_pct', 'spd_flat', 'hp_pct', 'energy_regen_pct', 'ice'),
    },
    {
      characterId: 'danheng',
      level,
      rank: 3,
      lightCone: {
        configId: tier === 'gold' ? 'lc_in_the_night' : defaultLc,
        level,
      },
      relics: makeRelics('crit_rate', 'spd_flat', 'elem_dmg_pct', 'atk_pct', 'wind'),
    },
    {
      characterId: 'natasha',
      level,
      rank: 4,
      lightCone: { configId: defaultLc, level },
      relics: makeRelics('heal_bonus', 'spd_flat', 'hp_pct', 'energy_regen_pct', 'physical'),
    },
  ];
}
