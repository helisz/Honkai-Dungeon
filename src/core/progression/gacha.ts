import { GameConfig, LightConeConfig } from '../config/schema';
import { SeededRng } from '../rng';
import { SaveData } from '../../services/SaveService';

export interface GachaPullItem {
  uid: string;
  lightCone: LightConeConfig;
  isPity4: boolean;
  isPity5: boolean;
}

export interface GachaPullResult {
  ok: boolean;
  reason?: string;
  cost: number;
  items: GachaPullItem[];
}

export interface DevDropOverrides {
  rarityRateMult: number; // 1 | 5 | 10 | 999 (100% 5-star)
  ignoreStageCap: boolean;
}

export const devDropOverrides: DevDropOverrides = {
  rarityRateMult: 1,
  ignoreStageCap: false,
};

let gachaSeq = 1;
function nextLcUid(): string {
  return `lc_gacha_${Date.now().toString(36)}_${gachaSeq++}`;
}

/**
 * 光锥跃迁抽卡逻辑（GDD 4.3）：
 * - 单抽 160 星琼 / 十连 1,600 星琼
 * - 基础概率：3★ 85% / 4★ 13% / 5★ 2%
 * - 保底：10 抽必出 4★，50 抽必出 5★；计数持久化在 SaveData 中
 */
export function pullLightConeGacha(
  cfg: GameConfig,
  save: SaveData,
  count: 1 | 10,
  rng: SeededRng = new SeededRng(),
): GachaPullResult {
  const gachaCfg = cfg.currency_and_gacha.gacha;
  const cost = count === 10 ? gachaCfg.ten_cost : gachaCfg.single_cost;
  if (save.stellarJade < cost) {
    return { ok: false, reason: `星琼不足（需要 ${cost}）`, cost, items: [] };
  }

  save.stellarJade -= cost;
  const items: GachaPullItem[] = [];
  const pool3 = cfg.equipment_database.light_cones.filter((l) => l.rarity === 3);
  const pool4 = cfg.equipment_database.light_cones.filter((l) => l.rarity === 4);
  const pool5 = cfg.equipment_database.light_cones.filter((l) => l.rarity === 5);

  for (let i = 0; i < count; i++) {
    save.gachaPity4 += 1;
    save.gachaPity5 += 1;

    let rarity: 3 | 4 | 5 = 3;
    let isPity4 = false;
    let isPity5 = false;

    if (devDropOverrides.rarityRateMult >= 999) {
      rarity = 5;
    } else if (save.gachaPity5 >= gachaCfg.pity_5) {
      rarity = 5;
      isPity5 = true;
    } else if (save.gachaPity4 >= gachaCfg.pity_4) {
      // 10 抽保底时仍允许同时触发 5★
      const r5 = Math.min(1, gachaCfg.rates.rarity_5 * devDropOverrides.rarityRateMult);
      if (rng.chance(r5)) {
        rarity = 5;
      } else {
        rarity = 4;
        isPity4 = true;
      }
    } else {
      const r5 = Math.min(1, gachaCfg.rates.rarity_5 * devDropOverrides.rarityRateMult);
      const r4 = Math.min(1 - r5, gachaCfg.rates.rarity_4 * devDropOverrides.rarityRateMult);
      const roll = rng.next();
      if (roll < r5) {
        rarity = 5;
      } else if (roll < r5 + r4) {
        rarity = 4;
      } else {
        rarity = 3;
      }
    }

    if (rarity === 5) {
      save.gachaPity5 = 0;
      save.gachaPity4 = 0;
    } else if (rarity === 4) {
      save.gachaPity4 = 0;
    }

    const pool = rarity === 5 ? pool5 : rarity === 4 ? pool4 : pool3;
    const picked = rng.pick(pool.length > 0 ? pool : cfg.equipment_database.light_cones);
    const uid = nextLcUid();
    save.lightCones.push({ uid, configId: picked.id, level: 1 });
    items.push({ uid, lightCone: picked, isPity4, isPity5 });
  }

  return { ok: true, cost, items };
}
