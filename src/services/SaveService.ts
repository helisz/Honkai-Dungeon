import { get as idbGet, set as idbSet } from 'idb-keyval';
import { z } from 'zod';

export const SAVE_SCHEMA_VERSION = 1;
const SAVE_KEY = 'honkai_dungeon_save_v1';

export const EquippedRelicSchema = z.object({
  uid: z.string(),
  slot: z.enum(['head', 'hands', 'body', 'feet', 'sphere', 'rope']),
  rarity: z.union([z.literal(3), z.literal(4), z.literal(5)]),
  level: z.number().int().min(1).max(20),
  mainStatKey: z.enum([
    'hp_flat',
    'atk_flat',
    'hp_pct',
    'atk_pct',
    'def_pct',
    'crit_rate',
    'heal_bonus',
    'spd_flat',
    'elem_dmg_pct',
    'energy_regen_pct',
  ]),
  element: z.enum(['physical', 'ice', 'wind']).optional(),
});

export const OwnedLightConeSchema = z.object({
  uid: z.string(),
  configId: z.string(),
  level: z.number().int().min(1).max(20),
});

export const CharacterSaveSchema = z.object({
  id: z.string(),
  level: z.number().int().min(1).max(20),
  lightConeUid: z.string().nullable(),
  relicUids: z.record(z.string(), z.string().nullable()),
});

export const SaveDataSchema = z.object({
  schemaVersion: z.number().int().min(1),
  updatedAt: z.number(),
  credits: z.number().int().min(0),
  stellarJade: z.number().int().min(0),
  levelCap: z.number().int().min(5).max(20),
  clearedStages: z.array(z.string()),
  gachaPity4: z.number().int().min(0),
  gachaPity5: z.number().int().min(0),
  partyOrder: z.array(z.string()).length(4),
  characters: z.record(z.string(), CharacterSaveSchema),
  lightCones: z.array(OwnedLightConeSchema),
  relics: z.array(EquippedRelicSchema),
  items: z.record(z.string(), z.number().int().min(0)),
  settings: z.object({
    bgmVolume: z.number().min(0).max(1),
    sfxVolume: z.number().min(0).max(1),
    locale: z.enum(['zh', 'en']),
  }),
});

export type SaveData = z.infer<typeof SaveDataSchema>;

export function createDefaultSave(): SaveData {
  const emptyRelics = {
    head: null,
    hands: null,
    body: null,
    feet: null,
    sphere: null,
    rope: null,
  };
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    updatedAt: Date.now(),
    credits: 1000,
    stellarJade: 0,
    levelCap: 5,
    clearedStages: [],
    gachaPity4: 0,
    gachaPity5: 0,
    partyOrder: ['trailblazer', 'march7th', 'danheng', 'natasha'],
    characters: {
      trailblazer: { id: 'trailblazer', level: 1, lightConeUid: null, relicUids: { ...emptyRelics } },
      march7th: { id: 'march7th', level: 1, lightConeUid: null, relicUids: { ...emptyRelics } },
      danheng: { id: 'danheng', level: 1, lightConeUid: null, relicUids: { ...emptyRelics } },
      natasha: { id: 'natasha', level: 1, lightConeUid: null, relicUids: { ...emptyRelics } },
    },
    lightCones: [],
    relics: [],
    items: {
      first_aid_spray: 2,
      defrost_agent: 1,
      energy_drink: 1,
    },
    settings: {
      bgmVolume: 0.7,
      sfxVolume: 0.8,
      locale: 'zh',
    },
  };
}

function migrateSave(raw: unknown): SaveData {
  // 未来版本升级时在此按 schemaVersion 顺序迁移
  return SaveDataSchema.parse(raw);
}

export class SaveService {
  private memoryFallback: SaveData | null = null;
  private persistRequested = false;

  private hasIndexedDb(): boolean {
    return typeof indexedDB !== 'undefined';
  }

  private async requestPersistenceOnce(): Promise<void> {
    if (this.persistRequested) return;
    this.persistRequested = true;
    try {
      if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
        await navigator.storage.persist();
      }
    } catch {
      // 持久化申请失败可忽略
    }
  }

  async load(): Promise<SaveData> {
    try {
      if (this.hasIndexedDb()) {
        const stored = await idbGet<unknown>(SAVE_KEY);
        if (stored) {
          const migrated = migrateSave(stored);
          this.memoryFallback = migrated;
          return migrated;
        }
      } else if (this.memoryFallback) {
        return this.memoryFallback;
      }
    } catch {
      // 存档损坏时回退默认存档
    }
    const fresh = createDefaultSave();
    this.memoryFallback = fresh;
    return fresh;
  }

  async save(data: SaveData): Promise<void> {
    const validated = SaveDataSchema.parse({
      ...data,
      schemaVersion: SAVE_SCHEMA_VERSION,
      updatedAt: Date.now(),
    });
    this.memoryFallback = validated;
    if (this.hasIndexedDb()) {
      await this.requestPersistenceOnce();
      await idbSet(SAVE_KEY, validated);
    }
  }

  exportToJson(data: SaveData): string {
    return JSON.stringify(SaveDataSchema.parse(data), null, 2);
  }

  importFromJson(jsonText: string): SaveData {
    const parsed: unknown = JSON.parse(jsonText);
    return migrateSave(parsed);
  }
}

export const saveService = new SaveService();
