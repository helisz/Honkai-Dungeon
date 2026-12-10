/**
 * 确定性伪随机数生成器（Mulberry32）。
 * 战斗核心与模拟器所有随机均通过此类注入，确保相同种子+指令序列产生一致结果。
 */
export class SeededRng {
  private state: number;
  readonly initialSeed: number;

  constructor(seed: number = Date.now()) {
    this.initialSeed = seed >>> 0;
    this.state = this.initialSeed;
  }

  /** 返回 [0, 1) 的均匀分布浮点数 */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** 返回 [min, max] 闭区间整数 */
  int(min: number, max: number): number {
    if (max <= min) return min;
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** 返回 [min, max) 区间浮点数 */
  float(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** 以 probability (0~1) 概率返回 true */
  chance(probability: number): boolean {
    if (probability <= 0) return false;
    if (probability >= 1) return true;
    return this.next() < probability;
  }

  /** 从非空数组中随机选择一个元素 */
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new Error('SeededRng.pick called with empty array');
    }
    return items[this.int(0, items.length - 1)];
  }

  /** 按权重随机选择一个元素 */
  pickWeighted<T>(items: readonly T[], getWeight: (item: T) => number): T {
    if (items.length === 0) {
      throw new Error('SeededRng.pickWeighted called with empty array');
    }
    let total = 0;
    for (const item of items) {
      total += Math.max(0, getWeight(item));
    }
    if (total <= 0) {
      return items[0];
    }
    let roll = this.next() * total;
    for (const item of items) {
      const w = Math.max(0, getWeight(item));
      if (roll < w) return item;
      roll -= w;
    }
    return items[items.length - 1];
  }
}
