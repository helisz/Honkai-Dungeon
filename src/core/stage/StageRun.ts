import { findEncounter, findEnemy, findStage } from '../config/loader';
import { GameConfig, StageConfig, StageNodeSchema } from '../config/schema';
import { BattleEngine } from '../battle/BattleEngine';
import { BattleUnit } from '../battle/types';
import { buildEnemyUnit, buildPlayerUnit } from '../progression/stats';
import {
  buildPartyFromSave,
  rollStageLightConeDrop,
  rollStageRelicDrop,
} from '../progression/economy';
import { SeededRng } from '../rng';
import { SaveData } from '../../services/SaveService';
import { z } from 'zod';

export type StageNode = z.infer<typeof StageNodeSchema>;

export interface StageRunLoot {
  credits: number;
  stellarJade: number;
  items: Record<string, number>;
  relics: SaveData['relics'];
  lightCones: SaveData['lightCones'];
  isFirstClear: boolean;
  unlockedLevelCap?: number;
}

export interface StageRunSettlement {
  outcome: 'victory' | 'retreat' | 'defeat';
  stageId: string;
  stageName: string;
  nodesCleared: number;
  totalNodes: number;
  rewards: StageRunLoot;
}

/**
 * 单次关卡探索（1-1 ~ 1-4 线性节点推进）状态机（纯 TS，可单元测试）。
 * 规则遵循 GDD 5.3：
 * - 节点间 HP 继承；SP 重置 3、能量重置 0；状态清除
 * - 战斗胜利后阵亡角色以 10% HP 复苏
 * - 休息节点全队恢复 30% 最大 HP（阵亡以 30% 复活）
 * - 撤退保留已获节点奖励；全灭保留 50% 信用点与全部装备
 */
export class StageRun {
  readonly cfg: GameConfig;
  readonly stage: StageConfig;
  readonly rng: SeededRng;

  nodeIndex = 0;
  readonly maxHps: Record<string, number> = {};
  readonly currentHps: Record<string, number> = {};
  readonly carriedItems: Record<string, number>;
  readonly earnedLoot: StageRunLoot = {
    credits: 0,
    stellarJade: 0,
    items: {},
    relics: [],
    lightCones: [],
    isFirstClear: false,
  };

  private saveSnapshot: SaveData;
  private finished = false;

  constructor(
    cfg: GameConfig,
    save: SaveData,
    stageId: string,
    carriedItems: Record<string, number>,
    seed = Date.now(),
  ) {
    this.cfg = cfg;
    this.stage = findStage(cfg, stageId);
    this.saveSnapshot = save;
    this.rng = new SeededRng(seed);
    this.carriedItems = { ...carriedItems };

    const builds = buildPartyFromSave(save);
    for (const b of builds) {
      const u = buildPlayerUnit(cfg, b);
      this.maxHps[b.characterId] = u.maxHp;
      this.currentHps[b.characterId] = u.maxHp;
    }
  }

  getCurrentNode(): StageNode | null {
    return this.stage.nodes[this.nodeIndex] ?? null;
  }

  isFinished(): boolean {
    return this.finished;
  }

  /** 为当前战斗/精英/关底节点创建 BattleEngine */
  createBattleForCurrentNode(): BattleEngine {
    const node = this.getCurrentNode();
    if (!node || !node.encounter_id) {
      throw new Error(`Node ${this.nodeIndex} is not a battle node`);
    }
    const enc = findEncounter(this.cfg, node.encounter_id);
    const builds = buildPartyFromSave(this.saveSnapshot, this.currentHps);
    const players = builds.map((b) => buildPlayerUnit(this.cfg, b));
    const enemies = enc.enemies.map((slot, idx) =>
      buildEnemyUnit(
        this.cfg,
        findEnemy(this.cfg, slot.enemy_id),
        `enemy_${idx}_${slot.enemy_id}`,
        slot.rank,
        slot.hp_mult,
      ),
    );
    return new BattleEngine(this.cfg, players, enemies, {
      seed: this.rng.int(1, 1_000_000),
      carriedItems: this.carriedItems,
    });
  }

  /** 解析宝箱节点 */
  resolveChestNode(): { credits: number; itemId: string; itemName: string } {
    const node = this.getCurrentNode();
    if (!node || node.type !== 'chest') {
      throw new Error('Current node is not a chest');
    }
    const credits = Math.round(this.stage.repeat_rewards.credits * 0.35);
    const item = this.rng.pick(this.cfg.items);
    this.earnedLoot.credits += credits;
    this.earnedLoot.items[item.id] = (this.earnedLoot.items[item.id] ?? 0) + 1;
    this.nodeIndex += 1;
    return { credits, itemId: item.id, itemName: item.name };
  }

  /** 解析休息节点（恢复 30% 最大 HP） */
  resolveRestNode(): Record<string, number> {
    const node = this.getCurrentNode();
    if (!node || node.type !== 'rest') {
      throw new Error('Current node is not a rest node');
    }
    const healed: Record<string, number> = {};
    for (const charId of Object.keys(this.maxHps)) {
      const maxHp = this.maxHps[charId];
      const cur = this.currentHps[charId];
      const next = cur <= 0 ? Math.round(maxHp * 0.3) : Math.min(maxHp, cur + Math.round(maxHp * 0.3));
      healed[charId] = next - cur;
      this.currentHps[charId] = next;
    }
    this.nodeIndex += 1;
    return healed;
  }

  /** 同步战斗结束后的 HP、道具与节点掉落；若结束则产出结算结果 */
  completeBattleNode(engine: BattleEngine): StageRunSettlement | null {
    // 同步剩余道具
    for (const [k, v] of Object.entries(engine.state.carriedItems)) {
      this.carriedItems[k] = v;
    }

    if (engine.state.retreated) {
      return this.finalize('retreat');
    }
    if (engine.state.winner !== 'player') {
      return this.finalize('defeat');
    }

    // 胜利：同步 HP（阵亡角色战后以 10% 最大 HP 复苏）
    const pUnits: BattleUnit[] = engine.state.units.filter((u) => u.side === 'player');
    for (const u of pUnits) {
      const maxHp = this.maxHps[u.configId] ?? u.maxHp;
      this.currentHps[u.configId] = u.alive ? u.hp : Math.max(1, Math.round(maxHp * 0.1));
    }

    const node = this.getCurrentNode()!;
    if (node.type === 'battle') {
      this.earnedLoot.credits += Math.round(this.stage.repeat_rewards.credits * 0.25);
    } else if (node.type === 'elite') {
      this.earnedLoot.credits += Math.round(this.stage.repeat_rewards.credits * 0.45);
      this.earnedLoot.relics.push(rollStageRelicDrop(this.cfg, this.stage.id, this.rng));
    } else if (node.type === 'boss') {
      // 关底奖励在 victory finalize 中统一发放
      this.earnedLoot.relics.push(rollStageRelicDrop(this.cfg, this.stage.id, this.rng));
      if (this.rng.chance(0.5)) {
        this.earnedLoot.lightCones.push(rollStageLightConeDrop(this.cfg, this.stage.id, this.rng));
      } else {
        this.earnedLoot.relics.push(rollStageRelicDrop(this.cfg, this.stage.id, this.rng));
      }
      const bonusItem = this.rng.pick(this.cfg.items);
      this.earnedLoot.items[bonusItem.id] = (this.earnedLoot.items[bonusItem.id] ?? 0) + 1;
    }

    this.nodeIndex += 1;
    if (this.nodeIndex >= this.stage.nodes.length) {
      return this.finalize('victory');
    }
    return null;
  }

  /** 将结算结果写入 SaveData（并返还未使用道具） */
  applySettlementToSave(save: SaveData, settlement: StageRunSettlement): void {
    // 返还未使用的携带道具
    for (const [itemId, count] of Object.entries(this.carriedItems)) {
      if (count > 0) {
        save.items[itemId] = (save.items[itemId] ?? 0) + count;
      }
    }

    const r = settlement.rewards;
    save.credits += r.credits;
    save.stellarJade += r.stellarJade;
    for (const [itemId, count] of Object.entries(r.items)) {
      save.items[itemId] = (save.items[itemId] ?? 0) + count;
    }
    save.relics.push(...r.relics);
    save.lightCones.push(...r.lightCones);

    if (settlement.outcome === 'victory') {
      if (!save.clearedStages.includes(this.stage.id)) {
        save.clearedStages.push(this.stage.id);
      }
      if (this.stage.unlock_level_cap > save.levelCap) {
        save.levelCap = this.stage.unlock_level_cap;
      }
    }
  }

  private finalize(outcome: 'victory' | 'retreat' | 'defeat'): StageRunSettlement {
    this.finished = true;
    const rewards: StageRunLoot = {
      credits: this.earnedLoot.credits,
      stellarJade: this.earnedLoot.stellarJade,
      items: { ...this.earnedLoot.items },
      relics: [...this.earnedLoot.relics],
      lightCones: [...this.earnedLoot.lightCones],
      isFirstClear: false,
    };

    if (outcome === 'victory') {
      const isFirst = !this.saveSnapshot.clearedStages.includes(this.stage.id);
      rewards.isFirstClear = isFirst;
      if (isFirst) {
        rewards.credits += this.stage.first_clear_rewards.credits;
        rewards.stellarJade += this.stage.first_clear_rewards.stellar_jade;
        if (this.stage.unlock_level_cap > this.saveSnapshot.levelCap) {
          rewards.unlockedLevelCap = this.stage.unlock_level_cap;
        }
      } else {
        rewards.credits += this.stage.repeat_rewards.credits;
        rewards.stellarJade += this.stage.repeat_rewards.stellar_jade;
      }
    } else if (outcome === 'defeat') {
      // 全灭保留 50% 信用点与全部装备（GDD 5.3）
      rewards.credits = Math.floor(rewards.credits * 0.5);
    }

    return {
      outcome,
      stageId: this.stage.id,
      stageName: this.stage.name,
      nodesCleared: this.nodeIndex,
      totalNodes: this.stage.nodes.length,
      rewards,
    };
  }
}
