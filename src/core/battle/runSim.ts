import { getGameConfig } from '../config/loader';
import { PresetTier } from '../progression/stats';
import { simulateEncounterBatch } from './simulator';

const cfg = getGameConfig();
const scenarios: Array<{ encounterId: string; tier: PresetTier; level: number }> = [
  { encounterId: 'enc_1_1_boss', tier: 'blue', level: 5 },
  { encounterId: 'enc_1_2_boss', tier: 'blue', level: 8 },
  { encounterId: 'enc_1_3_boss', tier: 'purple', level: 12 },
  { encounterId: 'enc_1_4_boss', tier: 'purple', level: 16 },
  { encounterId: 'enc_1_4_boss', tier: 'gold', level: 20 },
];

console.log('=== 无界面战斗模拟器批量跑局（每场景 30 局） ===');
for (const s of scenarios) {
  const res = simulateEncounterBatch(cfg, s.encounterId, s.tier, s.level, 30, 2026);
  console.log(
    `${res.encounterId.padEnd(14)} | ${res.tier.padEnd(6)} Lv.${String(res.level).padStart(2)} | ` +
      `胜率 ${(res.winRate * 100).toFixed(0).padStart(3)}% | ` +
      `均轮 ${res.avgRounds.toFixed(1).padStart(4)} | ` +
      `剩余HP ${(res.avgRemainingHpPct * 100).toFixed(0).padStart(3)}% | ` +
      `均阵亡 ${res.avgDeaths.toFixed(2)} | ` +
      `我方输出 ${String(res.avgPlayerDamage).padStart(6)} | ` +
      `敌方输出 ${String(res.avgEnemyDamage).padStart(5)} | ` +
      `打断/放出 ${res.totalChargesBroken}/${res.totalChargesReleased}`,
  );
}
