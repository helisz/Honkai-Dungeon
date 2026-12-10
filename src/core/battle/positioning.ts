import { TargetType } from '../config/schema';
import { hasStatus } from './formulas';
import { BattleUnit, Side } from './types';

export function isFixedInPlace(unit: BattleUnit): boolean {
  return unit.fixed || hasStatus(unit, 'sealed');
}

export function getUnitAtRank(units: BattleUnit[], side: Side, rank: number): BattleUnit | undefined {
  return units.find((u) => u.alive && u.side === side && u.ranks.includes(rank));
}

export function getPrimaryRank(unit: BattleUnit): number {
  return unit.ranks[0] ?? 0;
}

export function isRankUsable(unit: BattleUnit, usableRanks: number[]): boolean {
  return unit.ranks.some((r) => usableRanks.includes(r));
}

/**
 * 附加动作「移动」：与相邻站位交换（GDD 2.5.7）。
 */
export function canFreeMoveTo(
  units: BattleUnit[],
  unit: BattleUnit,
  targetRank: number,
): boolean {
  if (!unit.alive || unit.size !== 1 || isFixedInPlace(unit)) return false;
  if (targetRank < 1 || targetRank > 4) return false;
  const curRank = unit.ranks[0];
  if (Math.abs(targetRank - curRank) !== 1) return false;

  const occupant = getUnitAtRank(units, unit.side, targetRank);
  if (occupant && (occupant.size !== 1 || isFixedInPlace(occupant))) {
    return false;
  }
  return true;
}

export function executeAdjacentSwap(
  units: BattleUnit[],
  unit: BattleUnit,
  targetRank: number,
): { fromRank: number; toRank: number; swappedWithId?: string } | null {
  if (!canFreeMoveTo(units, unit, targetRank)) return null;
  const fromRank = unit.ranks[0];
  const occupant = getUnitAtRank(units, unit.side, targetRank);
  unit.ranks = [targetRank];
  if (occupant) {
    occupant.ranks = [fromRank];
  }
  return { fromRank, toRank: targetRank, swappedWithId: occupant?.id };
}

/**
 * 击退/拉扯位移（GDD 2.5.2）：
 * - delta > 0 向后排（4 号位）移动；delta < 0 向前排（1 号位）移动
 * - 固定/被封印单位不可移动，也不可被其他单位越过或交换
 * - 途经单位向原位方向依次平移 1 格
 */
export function displaceUnit(
  units: BattleUnit[],
  unit: BattleUnit,
  delta: number,
): Array<{ unitId: string; fromRanks: number[]; toRanks: number[] }> {
  if (!unit.alive || unit.size !== 1 || isFixedInPlace(unit) || delta === 0) {
    return [];
  }

  const step = delta > 0 ? 1 : -1;
  const steps = Math.abs(delta);
  const snapshots = new Map<string, number[]>();
  const recordOriginal = (u: BattleUnit) => {
    if (!snapshots.has(u.id)) snapshots.set(u.id, [...u.ranks]);
  };

  for (let i = 0; i < steps; i++) {
    const cur = unit.ranks[0];
    const next = cur + step;
    if (next < 1 || next > 4) break;
    const blocker = getUnitAtRank(units, unit.side, next);
    if (blocker && (blocker.size !== 1 || isFixedInPlace(blocker))) {
      break;
    }
    recordOriginal(unit);
    unit.ranks = [next];
    if (blocker) {
      recordOriginal(blocker);
      blocker.ranks = [cur];
    }
  }

  const changes: Array<{ unitId: string; fromRanks: number[]; toRanks: number[] }> = [];
  for (const [id, fromRanks] of snapshots.entries()) {
    const u = units.find((x) => x.id === id);
    if (u && (u.ranks[0] !== fromRanks[0] || u.ranks.length !== fromRanks.length)) {
      changes.push({ unitId: id, fromRanks, toRanks: [...u.ranks] });
    }
  }
  return changes;
}

/**
 * 阵亡补位（GDD 2.5.2）：
 * - 阵亡单位立即清出站位（无尸体）
 * - 占 2 格的 Boss 在前方完全清空时整体前移（如 3-4 -> 1-2）
 * - 非固定单位向前填补空位，固定单位保持不动
 */
export function compactSideAfterDeath(
  units: BattleUnit[],
  side: Side,
): Array<{ unitId: string; fromRanks: number[]; toRanks: number[] }> {
  const changes: Array<{ unitId: string; fromRanks: number[]; toRanks: number[] }> = [];
  const aliveOnSide = units.filter((u) => u.alive && u.side === side && u.ranks.length > 0);
  const originals = new Map<string, number[]>();
  for (const u of aliveOnSide) {
    originals.set(u.id, [...u.ranks]);
  }

  // 1. 若有 2 格 Boss 且其前方全部为空，整体前移到最前连续两格
  const twoSlotBoss = aliveOnSide.find((u) => u.size === 2);
  if (twoSlotBoss) {
    const frontRank = twoSlotBoss.ranks[0];
    const hasUnitInFront = aliveOnSide.some(
      (u) => u.id !== twoSlotBoss.id && u.ranks.some((r) => r < frontRank),
    );
    if (!hasUnitInFront && frontRank > 1) {
      twoSlotBoss.ranks = [1, 2];
    }
  }

  // 2. 其余非固定单格单位按原站位升序依次向前填补空位（跳过被固定/2格单位占用的格）
  const fixedOccupied = new Set<number>();
  for (const u of aliveOnSide) {
    if (u.size === 2 || isFixedInPlace(u)) {
      for (const r of u.ranks) fixedOccupied.add(r);
    }
  }

  const movable = aliveOnSide
    .filter((u) => u.size === 1 && !isFixedInPlace(u))
    .sort((a, b) => a.ranks[0] - b.ranks[0]);

  const taken = new Set<number>(fixedOccupied);
  for (const u of movable) {
    // 若在某固定单位之后，不越过固定单位到它前面；允许填补当前位置之前、固定单位之后的空格
    const curRank = u.ranks[0];
    let minAllowed = 1;
    for (const fixedRank of fixedOccupied) {
      if (fixedRank < curRank) {
        minAllowed = Math.max(minAllowed, fixedRank + 1);
      }
    }
    let chosen = curRank;
    for (let r = minAllowed; r <= 4; r++) {
      if (!taken.has(r)) {
        chosen = r;
        break;
      }
    }
    u.ranks = [chosen];
    taken.add(chosen);
  }

  for (const u of aliveOnSide) {
    const orig = originals.get(u.id)!;
    if (orig.length !== u.ranks.length || orig.some((r, idx) => r !== u.ranks[idx])) {
      changes.push({ unitId: u.id, fromRanks: orig, toRanks: [...u.ranks] });
    }
  }
  return changes;
}

/**
 * 查找最靠前的空闲站位（1~4），满格返回 null。
 */
export function findFrontEmptyRank(units: BattleUnit[], side: Side): number | null {
  const occupied = new Set<number>();
  for (const u of units) {
    if (u.alive && u.side === side) {
      for (const r of u.ranks) occupied.add(r);
    }
  }
  for (let r = 1; r <= 4; r++) {
    if (!occupied.has(r)) return r;
  }
  return null;
}

/**
 * 获取技能可合法选中的目标列表（含附着型机械臂，对任意攻击技能均可选中）。
 */
export function getValidTargetUnits(
  units: BattleUnit[],
  attacker: BattleUnit,
  targetType: TargetType,
  targetRanks: number[],
): BattleUnit[] {
  if (targetType === 'self') {
    return [attacker];
  }
  if (targetType === 'ally_single' || targetType === 'ally_all') {
    return units.filter(
      (u) =>
        u.alive &&
        u.side === attacker.side &&
        (targetRanks.length === 0 || u.ranks.some((r) => targetRanks.includes(r))),
    );
  }

  const enemySide: Side = attacker.side === 'player' ? 'enemy' : 'player';
  const result: BattleUnit[] = [];
  for (const u of units) {
    if (!u.alive || u.side !== enemySide) continue;
    // 被封印的玩家单位不受其他敌方伤害（GDD 2.5.6）
    if (attacker.side === 'enemy' && hasStatus(u, 'sealed')) continue;
    // 附着型机械臂可被我方任意攻击技能选中（GDD 5.2）
    if (attacker.side === 'player' && u.attachedToUnitId) {
      result.push(u);
      continue;
    }
    if (u.ranks.some((r) => targetRanks.includes(r))) {
      result.push(u);
    }
  }
  return result;
}

/**
 * 解析技能实际命中的目标（主目标 + 扩散相邻目标，2 格 Boss 仅结算 1 次）。
 */
export function resolveSkillTargets(
  units: BattleUnit[],
  attacker: BattleUnit,
  targetType: TargetType,
  targetRanks: number[],
  primaryTargetId?: string,
): { primary: BattleUnit[]; adjacent: BattleUnit[] } {
  const valid = getValidTargetUnits(units, attacker, targetType, targetRanks);
  if (valid.length === 0) {
    return { primary: [], adjacent: [] };
  }

  if (targetType === 'self') {
    return { primary: [attacker], adjacent: [] };
  }
  if (targetType === 'aoe' || targetType === 'ally_all') {
    // 2 格单位在 units 中只有一个实例，天然去重只结算 1 次
    return { primary: valid, adjacent: [] };
  }

  const primary =
    valid.find((u) => u.id === primaryTargetId) ?? valid[0];

  if (targetType === 'single' || targetType === 'ally_single') {
    return { primary: [primary], adjacent: [] };
  }

  // blast: 主目标 + 与其紧邻站位的同阵营存活单位（2 格单位取其两格之外紧邻）
  const adjacent: BattleUnit[] = [];
  if (primary.ranks.length > 0) {
    const minR = Math.min(...primary.ranks);
    const maxR = Math.max(...primary.ranks);
    const adjRanks = [minR - 1, maxR + 1].filter((r) => r >= 1 && r <= 4);
    const seen = new Set<string>([primary.id]);
    for (const r of adjRanks) {
      const neighbor = getUnitAtRank(units, primary.side, r);
      if (neighbor && !seen.has(neighbor.id)) {
        seen.add(neighbor.id);
        adjacent.push(neighbor);
      }
    }
  }

  return { primary: [primary], adjacent };
}
