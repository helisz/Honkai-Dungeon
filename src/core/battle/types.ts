import {
  CharacterSkillConfig,
  ElementType,
  EnemySkillConfig,
  LightConeConfig,
  StatusId,
} from '../config/schema';

export type Side = 'player' | 'enemy';

export interface ActiveStatus {
  id: StatusId;
  value: number;
  duration: number;
  sourceId?: string;
  sourceAtk?: number;
}

export interface ChargeState {
  skillId: string;
  skillName: string;
  multiplier: number;
  element: ElementType;
  toughness: number;
  maxToughness: number;
  turnsRemaining: number;
}

export interface BattleUnit {
  id: string;
  configId: string;
  name: string;
  side: Side;
  level: number;
  element: ElementType;
  size: 1 | 2;
  fixed: boolean;
  isBoss: boolean;
  canAct: boolean;
  /** 所占站位（1~4，升序；附着型机械臂为空数组） */
  ranks: number[];
  /** 若为附着型召唤物（辅助机械臂），指向被封印的我方单位 ID */
  attachedToUnitId?: string;
  /** 附着型召唤物剩余存活轮数（2 轮后引爆） */
  attachRoundsRemaining?: number;

  maxHp: number;
  hp: number;
  baseAtk: number;
  baseDef: number;
  baseSpd: number;
  critRate: number;
  critDmg: number;
  healBonus: number;
  elemDmgPct: Record<ElementType, number>;
  energyRegenPct: number;

  resists: {
    control: number;
    debuff: number;
    displacement: number;
  };

  energy: number;
  alive: boolean;

  playerSkills?: CharacterSkillConfig[];
  enemySkills?: EnemySkillConfig[];
  lightCone?: LightConeConfig;
  scriptId?: 'silvermane_lieutenant' | 'svarog' | 'cocolia' | 'ice_pillar';

  statuses: ActiveStatus[];
  defending: boolean;
  usedFreeMoveThisRound: boolean;
  usedItemThisTurn: boolean;
  turnsActed: number;
  /** 星海巡航击杀增攻剩余回合 */
  lcKillAtkBuffTurns: number;

  charge?: ChargeState;
  bossPhase: 1 | 2;
  summonedRound?: number;
}

export interface QueuedUltimate {
  unitId: string;
  targetId?: string;
}

export interface BattleState {
  round: number;
  sp: number;
  maxSp: number;
  units: BattleUnit[];
  turnQueue: string[];
  activeUnitId: string | null;
  awaitingPlayerInput: boolean;
  ultQueue: QueuedUltimate[];
  carriedItems: Record<string, number>;
  winner: Side | null;
  retreated: boolean;
  nextSummonSeq: number;
}

export type BattleEvent =
  | { type: 'BattleStarted'; round: number; sp: number }
  | { type: 'RoundStarted'; round: number; turnQueue: string[] }
  | { type: 'TurnStarted'; round: number; unitId: string }
  | { type: 'TurnSkipped'; unitId: string; reason: 'stun' | 'frozen' | 'sealed' }
  | { type: 'FreeMoveExecuted'; unitId: string; fromRank: number; toRank: number; swappedWithId?: string }
  | { type: 'ItemUsed'; unitId: string; itemId: string; targetId: string }
  | { type: 'SkillUsed'; unitId: string; skillId: string; skillName: string; isUltimate: boolean }
  | { type: 'DefendExecuted'; unitId: string }
  | { type: 'UltimateQueued'; unitId: string }
  | {
      type: 'DamageDealt';
      attackerId: string;
      targetId: string;
      damage: number;
      shieldAbsorbed: number;
      hpDamage: number;
      isCrit: boolean;
      source: 'skill' | 'counter' | 'bleed' | 'arm_tick' | 'arm_explode';
    }
  | { type: 'HealApplied'; sourceId: string; targetId: string; amount: number }
  | { type: 'ShieldApplied'; sourceId: string; targetId: string; amount: number }
  | { type: 'StatusApplied'; sourceId: string; targetId: string; status: StatusId; duration: number; value: number }
  | { type: 'StatusResisted'; sourceId: string; targetId: string; status: StatusId }
  | { type: 'StatusRemoved'; targetId: string; status: StatusId }
  | { type: 'UnitDisplaced'; unitId: string; fromRanks: number[]; toRanks: number[] }
  | { type: 'SummonSpawned'; summonerId: string; unitId: string; configId: string; ranks: number[]; attachedTo?: string }
  | { type: 'SummonFallback'; summonerId: string; description: string }
  | { type: 'ChargeStarted'; unitId: string; skillName: string; toughness: number }
  | { type: 'ToughnessReduced'; unitId: string; amount: number; remaining: number }
  | { type: 'ChargeBroken'; unitId: string }
  | { type: 'CounterTriggered'; unitId: string; targetId: string }
  | { type: 'BossPhaseChanged'; unitId: string; phase: 2 }
  | { type: 'UnitDied'; unitId: string }
  | { type: 'BattleEnded'; winner: Side | null; retreated: boolean; round: number };
