import Phaser from 'phaser';
import { GAME_HEIGHT, getGameWidth, getSafeAreaInsets } from '../config/layout';
import { getRenderDpr, getUiTextResolution } from '../config/render';
import { simulateEncounterBatch } from '../core/battle/simulator';
import { GameConfig } from '../core/config/schema';
import { applyPresetLoadoutToSave } from '../core/progression/economy';
import { devDropOverrides } from '../core/progression/gacha';
import { createDefaultSave, SaveData, saveService } from './SaveService';

/**
 * DEV 测试与调优面板（GDD 第七章 & WEB_TECH_SPEC 8）：
 * - 左上角轻量化 `DEV` 按钮一键展开/收起（也支持 URL `?dev=1` 默认展开）
 * - 支持分别加信用点/星琼、一键重置存档、预设配装、掉率调节、战斗回满 SP/能量与遥测
 */
export function mountDevMenu(game: Phaser.Game): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  const params = new URLSearchParams(window.location.search);
  let visible = params.get('dev') === '1';

  // 左上角常驻轻量 DEV 切换按钮（方便手机直接点开）
  const toggleBtn = document.createElement('button');
  toggleBtn.id = 'dev-toggle-btn';
  toggleBtn.type = 'button';
  toggleBtn.textContent = 'DEV';
  toggleBtn.style.cssText = [
    'position:fixed',
    'top:calc(var(--sat) + 8px)',
    'left:calc(var(--sal) + 12px)',
    'z-index:8999',
    'padding:4px 10px',
    'border-radius:999px',
    'border:1px solid rgba(201,166,107,0.7)',
    'background:rgba(20,24,32,0.72)',
    'color:#C9A66B',
    'font-family:monospace',
    'font-size:11px',
    'font-weight:700',
    'cursor:pointer',
    'touch-action:manipulation',
  ].join(';');
  document.body.appendChild(toggleBtn);

  const panel = document.createElement('div');
  panel.id = 'dev-menu';
  panel.style.cssText = [
    'position:fixed',
    'top:calc(var(--sat) + 8px)',
    'left:calc(var(--sal) + 12px)',
    'z-index:9000',
    'width:300px',
    'max-height:90vh',
    'overflow-y:auto',
    'background:rgba(20,24,32,0.95)',
    'color:#e6edf3',
    'border:1.5px solid #C9A66B',
    'border-radius:10px',
    'padding:10px',
    'font-family:monospace',
    'font-size:11px',
    'line-height:1.45',
    'display:none',
    'touch-action:pan-y',
  ].join(';');

  panel.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
      <strong style="color:#C9A66B;font-size:12px;">DEV 调试面板</strong>
      <button id="dev-close" style="background:#353c4a;color:#fff;border:none;border-radius:4px;padding:2px 8px;cursor:pointer;">收起</button>
    </div>
    <div style="margin-bottom:6px;color:#C9A66B;font-weight:bold;">货币与存档</div>
    <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:8px;">
      <button id="dev-add-credits" class="dev-btn">+10,000 信用点</button>
      <button id="dev-add-jade" class="dev-btn">+1,600 星琼</button>
      <button id="dev-reset-save" class="dev-btn" style="background:#6b2626;border-color:#c94a4a;">重置存档 (Reset)</button>
    </div>
    <div style="margin-bottom:6px;color:#C9A66B;font-weight:bold;">通关与战斗辅助</div>
    <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:8px;">
      <button id="dev-unlock-all" class="dev-btn">解锁全关+Lv.20</button>
      <button id="dev-refill-battle" class="dev-btn">回满SP与能量</button>
      <button id="dev-run-sim" class="dev-btn">跑1-4模拟器(10局)</button>
    </div>
    <div style="margin-bottom:6px;color:#C9A66B;font-weight:bold;">一键预设装备</div>
    <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:8px;">
      <button data-preset="blue" class="dev-btn">开荒蓝装 Lv.8</button>
      <button data-preset="purple" class="dev-btn">中坚紫装 Lv.16</button>
      <button data-preset="gold" class="dev-btn">毕业金装 Lv.20</button>
    </div>
    <div style="margin-bottom:6px;color:#C9A66B;font-weight:bold;">掉率调节</div>
    <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:8px;">
      <button data-rate="1" class="dev-btn">1x</button>
      <button data-rate="5" class="dev-btn">5x</button>
      <button data-rate="10" class="dev-btn">10x</button>
      <button data-rate="999" class="dev-btn">100% 5★</button>
      <button id="dev-ignore-cap" class="dev-btn">忽略品质锁: 关</button>
    </div>
    <div id="dev-telemetry" style="background:#151922;padding:6px;border-radius:6px;margin-bottom:6px;color:#9fb3c8;"></div>
    <div id="dev-log" style="color:#3AC2B8;min-height:18px;"></div>
  `;

  panel.querySelectorAll<HTMLButtonElement>('.dev-btn').forEach((btn) => {
    if (!btn.style.background) {
      btn.style.cssText =
        'background:#2a3240;color:#f0f2f5;border:1px solid #485468;border-radius:4px;padding:4px 7px;font-size:11px;cursor:pointer;';
    } else {
      btn.style.color = '#f0f2f5';
      btn.style.borderRadius = '4px';
      btn.style.padding = '4px 7px';
      btn.style.fontSize = '11px';
      btn.style.cursor = 'pointer';
    }
  });

  document.body.appendChild(panel);

  const logEl = panel.querySelector('#dev-log') as HTMLDivElement;
  const telemetryEl = panel.querySelector('#dev-telemetry') as HTMLDivElement;
  const setLog = (msg: string) => {
    logEl.textContent = msg;
  };

  const setVisible = (next: boolean) => {
    visible = next;
    panel.style.display = visible ? 'block' : 'none';
    toggleBtn.style.display = visible ? 'none' : 'block';
  };
  setVisible(visible);

  toggleBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    setVisible(true);
  });
  panel.querySelector('#dev-close')?.addEventListener('click', () => setVisible(false));

  const getSaveAndCfg = () => ({
    cfg: game.registry.get('gameConfig') as GameConfig | undefined,
    save: game.registry.get('saveData') as SaveData | undefined,
  });

  const refreshActiveScene = () => {
    const active = game.scene.getScenes(true)[0];
    if (active && active.scene.key !== 'BattleScene' && active.scene.key !== 'BootScene') {
      active.scene.restart();
    }
  };

  panel.querySelector('#dev-add-credits')?.addEventListener('click', () => {
    const { save } = getSaveAndCfg();
    if (!save) return;
    save.credits += 10000;
    void saveService.save(save);
    refreshActiveScene();
    setLog(`信用点 +10,000（当前 ${save.credits}）`);
  });

  panel.querySelector('#dev-add-jade')?.addEventListener('click', () => {
    const { save } = getSaveAndCfg();
    if (!save) return;
    save.stellarJade += 1600;
    void saveService.save(save);
    refreshActiveScene();
    setLog(`星琼 +1,600（当前 ${save.stellarJade}）`);
  });

  panel.querySelector('#dev-reset-save')?.addEventListener('click', () => {
    const fresh = createDefaultSave();
    game.registry.set('saveData', fresh);
    void saveService.save(fresh);
    const active = game.scene.getScenes(true)[0];
    if (active) {
      active.scene.start('MenuScene');
    }
    setLog('存档已重置为初始状态');
  });

  panel.querySelectorAll<HTMLButtonElement>('[data-rate]').forEach((btn) => {
    btn.addEventListener('click', () => {
      devDropOverrides.rarityRateMult = Number(btn.dataset.rate ?? '1');
      setLog(
        `掉率倍率已设为 ${devDropOverrides.rarityRateMult >= 999 ? '100% 必掉5★' : `${devDropOverrides.rarityRateMult}x`}`,
      );
    });
  });

  const ignoreCapBtn = panel.querySelector('#dev-ignore-cap') as HTMLButtonElement;
  ignoreCapBtn?.addEventListener('click', () => {
    devDropOverrides.ignoreStageCap = !devDropOverrides.ignoreStageCap;
    ignoreCapBtn.textContent = `忽略品质锁: ${devDropOverrides.ignoreStageCap ? '开' : '关'}`;
    setLog(`忽略关卡品质上限：${devDropOverrides.ignoreStageCap ? '开启' : '关闭'}`);
  });

  panel.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const { save } = getSaveAndCfg();
      if (!save) return;
      const tier = btn.dataset.preset as 'blue' | 'purple' | 'gold';
      applyPresetLoadoutToSave(save, tier);
      void saveService.save(save);
      refreshActiveScene();
      setLog(`已一键装配 ${tier.toUpperCase()} 预设套`);
    });
  });

  panel.querySelector('#dev-unlock-all')?.addEventListener('click', () => {
    const { cfg, save } = getSaveAndCfg();
    if (!cfg || !save) return;
    save.clearedStages = cfg.stages.map((s) => s.id);
    save.levelCap = 20;
    void saveService.save(save);
    refreshActiveScene();
    setLog('已解锁 1-1 ~ 1-4 及 Lv.20 上限');
  });

  panel.querySelector('#dev-refill-battle')?.addEventListener('click', () => {
    game.events.emit('dev:refillBattle');
    setLog('已触发战斗内 SP=5 & 全员 100 能量');
  });

  panel.querySelector('#dev-run-sim')?.addEventListener('click', () => {
    const { cfg } = getSaveAndCfg();
    if (!cfg) return;
    const res = simulateEncounterBatch(cfg, 'enc_1_4_boss', 'gold', 20, 10, Date.now() % 10000);
    setLog(
      `1-4 金装Lv20 10局：胜率 ${(res.winRate * 100).toFixed(0)}%，均轮 ${res.avgRounds.toFixed(1)}，剩HP ${(res.avgRemainingHpPct * 100).toFixed(0)}%`,
    );
  });

  // 性能遥测定时刷新（500ms）
  setInterval(() => {
    if (!visible) return;
    const fps = game.loop?.actualFps ?? 0;
    const frameMs = fps > 0 ? 1000 / fps : 0;
    const dpr = window.devicePixelRatio || 1;
    const safe = getSafeAreaInsets(game.canvas);
    const vw = Math.round(window.visualViewport?.width || window.innerWidth);
    const vh = Math.round(window.visualViewport?.height || window.innerHeight);
    telemetryEl.innerHTML =
      `FPS: ${fps.toFixed(1)} (${frameMs.toFixed(1)} ms)<br/>` +
      `DPR: ${dpr.toFixed(2)} | RENDER: ${getRenderDpr()} | TEXT: ${getUiTextResolution()}<br/>` +
      `Logical: ${getGameWidth()}×${GAME_HEIGHT} | Physical: ${game.canvas?.width ?? 0}×${game.canvas?.height ?? 0}<br/>` +
      `Viewport: ${vw}×${vh} | Safe L/R/B: ${safe.left}/${safe.right}/${safe.bottom}`;
  }, 500);
}
