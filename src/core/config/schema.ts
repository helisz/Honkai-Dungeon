import { z } from 'zod';

export const RankSchema = z.number().int().min(1).max(4);
export const ElementSchema = z.enum(['physical', 'ice', 'wind']);
export const PathSchema = z.enum(['destruction', 'preservation', 'hunt', 'abundance']);
export const TargetTypeSchema = z.enum([
  'single',
  'blast',
  'aoe',
  'self',
  'ally_single',
  'ally_all',
]);
export const SkillTypeSchema = z.enum(['basic', 'skill', 'ultimate']);
export const StatusIdSchema = z.enum([
  'shield',
  'taunt',
  'slow',
  'atk_down',
  'bleed',
  'frozen',
  'stun',
  'resilience',
  'sealed',
  'counter',
  'dmg_reduction',
  'crit_dmg_up',
]);

export const SkillEffectSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('shield'),
    baseAmount: z.number().positive(),
    duration: z.number().int().positive().default(2),
    target: z.enum(['self', 'target']).default('target'),
  }),
  z.object({
    kind: z.literal('heal'),
    baseAmount: z.number().positive(),
    target: z.enum(['self', 'target']).default('target'),
  }),
  z.object({
    kind: z.literal('cleanse'),
    count: z.number().int().positive().default(1),
  }),
  z.object({
    kind: z.literal('apply_status'),
    status: StatusIdSchema,
    chance: z.number().min(0).max(1).default(1),
    value: z.number().default(0),
    duration: z.number().int().positive().default(1),
    target: z.enum(['self', 'target']).default('target'),
    onCritOnly: z.boolean().default(false),
  }),
  z.object({
    kind: z.literal('knockback'),
    distance: z.number().int().positive(),
    chance: z.number().min(0).max(1).default(1),
  }),
  z.object({
    kind: z.literal('kill_energy'),
    amount: z.number().positive(),
  }),
]);

export const CharacterSkillSchema = z.object({
  id: z.string(),
  slot: z.number().int().min(1).max(5),
  name: z.string(),
  type: SkillTypeSchema,
  element: ElementSchema.optional(),
  sp_cost: z.number().int().min(-1).max(1),
  energy_cost: z.number().int().min(0).max(100),
  usable_ranks: z.array(RankSchema).min(1),
  target_ranks: z.array(RankSchema).default([]),
  target_type: TargetTypeSchema,
  multiplier: z.number().min(0).default(0),
  blast_adjacent_multiplier: z.number().min(0).default(0),
  bonus_vs_status: z
    .object({
      status: StatusIdSchema,
      multiplier: z.number().positive(),
    })
    .optional(),
  bonus_crit_rate: z.number().min(0).max(1).default(0),
  ignore_def_pct: z.number().min(0).max(1).default(0),
  toughness_dmg: z.number().min(0).default(0),
  blast_adjacent_toughness_dmg: z.number().min(0).default(0),
  effects: z.array(SkillEffectSchema).default([]),
});

export const PartyCharacterSchema = z.object({
  id: z.string(),
  name: z.string(),
  path: PathSchema,
  element: ElementSchema,
  recommended_ranks: z.array(RankSchema).min(1),
  base_stats_lv20: z.object({
    hp: z.number().positive(),
    atk: z.number().positive(),
    def: z.number().positive(),
    spd: z.number().positive(),
    crit_rate: z.number().min(0).max(1),
    crit_dmg: z.number().min(0),
  }),
  skills: z.array(CharacterSkillSchema).length(5),
});

export const EnemySkillSchema = z.object({
  id: z.string(),
  name: z.string(),
  element: ElementSchema.default('physical'),
  usable_ranks: z.array(RankSchema).min(1),
  target_ranks: z.array(RankSchema).default([1, 2, 3, 4]),
  target_type: TargetTypeSchema,
  multiplier: z.number().min(0).default(0),
  weight: z.number().min(0).default(1),
  effects: z.array(SkillEffectSchema).default([]),
});

export const EnemySchema = z.object({
  id: z.string(),
  name: z.string(),
  level: z.number().int().min(1).max(30),
  size: z.union([z.literal(1), z.literal(2)]).default(1),
  fixed: z.boolean().default(false),
  is_boss: z.boolean().default(false),
  can_act: z.boolean().default(true),
  stats: z.object({
    hp: z.number().positive(),
    atk: z.number().min(0),
    def: z.number().min(0).optional(),
    spd: z.number().min(0),
  }),
  resists: z.object({
    control: z.number().min(0).max(1),
    debuff: z.number().min(0).max(1),
    displacement: z.number().min(0).max(1),
  }),
  skills: z.array(EnemySkillSchema).default([]),
  script: z.enum(['silvermane_lieutenant', 'svarog', 'cocolia', 'ice_pillar']).optional(),
});

export const EncounterSlotSchema = z.object({
  enemy_id: z.string(),
  rank: RankSchema,
  hp_mult: z.number().positive().default(1),
});

export const EncounterSchema = z.object({
  id: z.string(),
  name: z.string(),
  enemies: z.array(EncounterSlotSchema).min(1),
});

export const StageNodeSchema = z.object({
  type: z.enum(['battle', 'elite', 'chest', 'rest', 'boss']),
  encounter_id: z.string().optional(),
});

export const StageSchema = z.object({
  id: z.string(),
  name: z.string(),
  background: z.string(),
  unlock_level_cap: z.number().int().min(5).max(20),
  enemy_level: z.number().int().min(1).max(20),
  opening_narration: z.string(),
  boss_pre_line: z.string().optional(),
  boss_post_line: z.string().optional(),
  ending_image: z.string().optional(),
  ending_line: z.string().optional(),
  first_clear_rewards: z.object({
    stellar_jade: z.number().int().min(0),
    credits: z.number().int().min(0),
  }),
  repeat_rewards: z.object({
    stellar_jade: z.number().int().min(0),
    credits: z.number().int().min(0),
  }),
  drop_rarity_min: z.union([z.literal(3), z.literal(4), z.literal(5)]),
  drop_rarity_max: z.union([z.literal(3), z.literal(4), z.literal(5)]),
  drop_relic_slots: z.array(z.enum(['head', 'hands', 'body', 'feet', 'sphere', 'rope'])).min(1),
  nodes: z.array(StageNodeSchema).min(1),
});

export const LightConeSchema = z.object({
  id: z.string(),
  name: z.string(),
  rarity: z.union([z.literal(3), z.literal(4), z.literal(5)]),
  atk_lv20: z.number().positive(),
  hp_lv20: z.number().positive(),
  passive_id: z.enum(['arrows', 'only_silence_remains', 'cruising_in_the_stellar_sea', 'in_the_night']),
  passive_desc: z.string(),
});

export const RelicStatKeySchema = z.enum([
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
]);

export const RelicRangeSchema = z.object({
  lv1: z.number(),
  lv20: z.number(),
});

export const RelicSlotConfigSchema = z.object({
  slot: z.enum(['head', 'hands', 'body', 'feet', 'sphere', 'rope']),
  name: z.string(),
  main_stats: z.array(
    z.object({
      key: RelicStatKeySchema,
      rarity_3: RelicRangeSchema,
      rarity_4: RelicRangeSchema,
      rarity_5: RelicRangeSchema,
    }),
  ),
});

export const ItemConfigSchema = z.object({
  id: z.string(),
  name: z.string(),
  desc: z.string(),
  effect: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('heal_pct'), pct: z.number().positive() }),
    z.object({ kind: z.literal('cleanse_all') }),
    z.object({ kind: z.literal('energy'), amount: z.number().positive() }),
  ]),
});

export const GameConfigSchema = z.object({
  game_info: z.object({
    title: z.string(),
    subtitle: z.string(),
    version: z.string(),
    max_sp: z.number().int().positive(),
    starting_sp: z.number().int().min(0),
    ultimate_energy_max: z.number().int().positive(),
    energy_gain: z.object({
      basic: z.number().int(),
      skill: z.number().int(),
      defend: z.number().int(),
      hit: z.number().int(),
      kill: z.number().int(),
    }),
    initiative_roll: z.tuple([z.number().int(), z.number().int()]),
    def_formula_base: z.number().positive(),
    def_formula_per_level: z.number().positive(),
    damage_variance: z.tuple([z.number().positive(), z.number().positive()]),
    defend_dmg_reduction: z.number().min(0).max(1),
    counter_multiplier: z.number().positive(),
    bleed_atk_ratio: z.number().positive(),
    bleed_max_stacks: z.number().int().positive(),
    max_items_carried: z.number().int().positive(),
  }),
  currency_and_gacha: z.object({
    salvage_credits: z.object({
      rarity_3: z.number().int(),
      rarity_4: z.number().int(),
      rarity_5: z.number().int(),
    }),
    gacha: z.object({
      single_cost: z.number().int().positive(),
      ten_cost: z.number().int().positive(),
      rates: z.object({
        rarity_3: z.number(),
        rarity_4: z.number(),
        rarity_5: z.number(),
      }),
      pity_4: z.number().int().positive(),
      pity_5: z.number().int().positive(),
    }),
  }),
  progression: z.object({
    initial_level_cap: z.number().int().positive(),
    max_level: z.number().int().positive(),
    level_scale_min: z.number().positive(),
    char_level_cost_mult: z.number().positive(),
    light_cone_cost_mult: z.object({
      rarity_3: z.number().positive(),
      rarity_4: z.number().positive(),
      rarity_5: z.number().positive(),
    }),
    relic_cost_mult: z.object({
      rarity_3: z.number().positive(),
      rarity_4: z.number().positive(),
      rarity_5: z.number().positive(),
    }),
  }),
  party_characters: z.array(PartyCharacterSchema).min(4),
  enemies: z.array(EnemySchema).min(1),
  encounters: z.array(EncounterSchema).min(1),
  stages: z.array(StageSchema).min(1),
  items: z.array(ItemConfigSchema).min(1),
  equipment_database: z.object({
    light_cones: z.array(LightConeSchema).min(1),
    relic_slots: z.array(RelicSlotConfigSchema).length(6),
  }),
});

export type GameConfig = z.infer<typeof GameConfigSchema>;
export type PartyCharacterConfig = z.infer<typeof PartyCharacterSchema>;
export type CharacterSkillConfig = z.infer<typeof CharacterSkillSchema>;
export type EnemyConfig = z.infer<typeof EnemySchema>;
export type EnemySkillConfig = z.infer<typeof EnemySkillSchema>;
export type EncounterConfig = z.infer<typeof EncounterSchema>;
export type StageConfig = z.infer<typeof StageSchema>;
export type LightConeConfig = z.infer<typeof LightConeSchema>;
export type RelicSlotConfig = z.infer<typeof RelicSlotConfigSchema>;
export type RelicStatKey = z.infer<typeof RelicStatKeySchema>;
export type ItemConfig = z.infer<typeof ItemConfigSchema>;
export type StatusId = z.infer<typeof StatusIdSchema>;
export type SkillEffect = z.infer<typeof SkillEffectSchema>;
export type TargetType = z.infer<typeof TargetTypeSchema>;
export type ElementType = z.infer<typeof ElementSchema>;
