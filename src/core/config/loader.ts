import rawConfig from '../../data/game_config.json';
import {
  EncounterConfig,
  EnemyConfig,
  GameConfig,
  GameConfigSchema,
  ItemConfig,
  LightConeConfig,
  PartyCharacterConfig,
  StageConfig,
} from './schema';

let cachedConfig: GameConfig | null = null;

export function parseGameConfig(data: unknown): GameConfig {
  const parsed = GameConfigSchema.parse(data);
  validateCrossReferences(parsed);
  return parsed;
}

export function getGameConfig(): GameConfig {
  if (!cachedConfig) {
    cachedConfig = parseGameConfig(rawConfig);
  }
  return cachedConfig;
}

function validateCrossReferences(cfg: GameConfig): void {
  const enemyIds = new Set(cfg.enemies.map((e) => e.id));
  const encounterIds = new Set(cfg.encounters.map((e) => e.id));

  for (const enc of cfg.encounters) {
    for (const slot of enc.enemies) {
      if (!enemyIds.has(slot.enemy_id)) {
        throw new Error(`Encounter "${enc.id}" references unknown enemy "${slot.enemy_id}"`);
      }
    }
  }

  for (const stage of cfg.stages) {
    for (const node of stage.nodes) {
      if (node.type === 'battle' || node.type === 'elite' || node.type === 'boss') {
        if (!node.encounter_id || !encounterIds.has(node.encounter_id)) {
          throw new Error(
            `Stage "${stage.id}" node "${node.type}" references unknown encounter "${node.encounter_id}"`,
          );
        }
      }
    }
  }
}

export function findCharacter(cfg: GameConfig, id: string): PartyCharacterConfig {
  const found = cfg.party_characters.find((c) => c.id === id);
  if (!found) throw new Error(`Unknown character: ${id}`);
  return found;
}

export function findEnemy(cfg: GameConfig, id: string): EnemyConfig {
  const found = cfg.enemies.find((e) => e.id === id);
  if (!found) throw new Error(`Unknown enemy: ${id}`);
  return found;
}

export function findEncounter(cfg: GameConfig, id: string): EncounterConfig {
  const found = cfg.encounters.find((e) => e.id === id);
  if (!found) throw new Error(`Unknown encounter: ${id}`);
  return found;
}

export function findStage(cfg: GameConfig, id: string): StageConfig {
  const found = cfg.stages.find((s) => s.id === id);
  if (!found) throw new Error(`Unknown stage: ${id}`);
  return found;
}

export function findLightCone(cfg: GameConfig, id: string): LightConeConfig {
  const found = cfg.equipment_database.light_cones.find((lc) => lc.id === id);
  if (!found) throw new Error(`Unknown light cone: ${id}`);
  return found;
}

export function findItem(cfg: GameConfig, id: string): ItemConfig {
  const found = cfg.items.find((i) => i.id === id);
  if (!found) throw new Error(`Unknown item: ${id}`);
  return found;
}
