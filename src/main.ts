import './styles/main.css';
import Phaser from 'phaser';
import {
  computeResponsiveWidth,
  GAME_HEIGHT,
  getGameWidth,
  setGameWidth,
} from './config/layout';
import { computeRenderScale, getRenderDpr, setRenderScale } from './config/render';
import { BootScene } from './scenes/BootScene';
import { MenuScene } from './scenes/MenuScene';
import { StageSelectScene } from './scenes/StageSelectScene';
import { FormationScene } from './scenes/FormationScene';
import { CharacterDetailScene } from './scenes/CharacterDetailScene';
import { GachaScene } from './scenes/GachaScene';
import { BattleScene } from './scenes/BattleScene';
import { audioManager } from './services/AudioManager';
import { mountDevMenu } from './services/DevMenu';
import {
  enterFullscreen,
  isFullscreenActive,
  isFullscreenSupported,
  isStandalonePwa,
  toggleFullscreen,
} from './services/FullscreenManager';
import { SaveData, saveService } from './services/SaveService';

let pendingSwReload = false;
let swReloading = false;
let isInBattle = false;

export function setBattleActiveFlag(active: boolean): void {
  isInBattle = active;
  if (!active && pendingSwReload && !swReloading) {
    swReloading = true;
    window.location.reload();
  }
}

function syncVisualViewportHeight(): void {
  const vvh = Math.round(window.visualViewport?.height || window.innerHeight);
  document.documentElement.style.setProperty('--vvh', `${vvh}px`);
}

function syncDomLocale(): void {
  const titleEl = document.getElementById('portrait-blocker-title');
  if (!titleEl) return;
  const isZh = (navigator.language || 'zh').toLowerCase().startsWith('zh');
  titleEl.textContent = isZh
    ? '请将设备横置以继续游戏'
    : 'Please rotate your device to landscape';
}

function createGame(): Phaser.Game {
  syncVisualViewportHeight();
  syncDomLocale();

  const vw = window.visualViewport?.width || window.innerWidth;
  const vh = window.visualViewport?.height || window.innerHeight;
  const initialWidth = computeResponsiveWidth(vw, vh);
  setGameWidth(initialWidth);
  setRenderScale(computeRenderScale(initialWidth));

  const dpr = getRenderDpr();
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game-container',
    width: Math.round(initialWidth * dpr),
    height: Math.round(GAME_HEIGHT * dpr),
    backgroundColor: '#2B303A',
    pixelArt: false,
    antialias: true,
    roundPixels: true,
    render: {
      // 大尺寸贴图缩小显示时使用三线性 mipmap，减少锯齿与闪烁
      mipmapFilter: 'LINEAR_MIPMAP_LINEAR',
    },
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.NO_CENTER,
    },
    scene: [
      BootScene,
      MenuScene,
      StageSelectScene,
      FormationScene,
      CharacterDetailScene,
      GachaScene,
      BattleScene,
    ],
  });

  mountDevMenu(game);

  const handleViewportChange = () => {
    syncVisualViewportHeight();
    const curW = window.visualViewport?.width || window.innerWidth;
    const curH = window.visualViewport?.height || window.innerHeight;
    const nextW = computeResponsiveWidth(curW, curH);
    const prevW = getGameWidth();
    const prevScale = getRenderDpr();
    const nextScale = computeRenderScale(nextW);

    if (Math.abs(nextW - prevW) >= 2 || nextScale !== prevScale) {
      setGameWidth(nextW);
      setRenderScale(nextScale);
      game.scale.setGameSize(Math.round(nextW * nextScale), Math.round(GAME_HEIGHT * nextScale));
      game.events.emit('game:viewportResized', { width: nextW, height: GAME_HEIGHT });
    } else {
      game.scale.refresh();
    }
  };

  // 桌面拖拽窗口时会连续触发 resize，防抖后再重建画布与场景
  let resizeTimer: number | undefined;
  const debouncedViewportChange = () => {
    syncVisualViewportHeight();
    game.scale.refresh();
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(handleViewportChange, 160);
  };

  window.addEventListener('resize', debouncedViewportChange);
  window.addEventListener('orientationchange', debouncedViewportChange);
  window.visualViewport?.addEventListener('resize', debouncedViewportChange);
  setTimeout(handleViewportChange, 150);

  // 屏蔽长按系统菜单
  window.addEventListener('contextmenu', (ev) => ev.preventDefault());

  // 首次点击解锁 iOS Safari AudioContext，并在移动端浏览器自动尝试进入全屏
  const isTouchDevice = window.matchMedia('(pointer: coarse)').matches;
  const fsBtn = document.getElementById('fullscreen-btn') as HTMLButtonElement | null;
  const syncFullscreenBtn = () => {
    if (!fsBtn) return;
    const shouldShow =
      isFullscreenSupported() && !isStandalonePwa() && !isFullscreenActive();
    fsBtn.hidden = !shouldShow;
  };
  syncFullscreenBtn();

  fsBtn?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    void toggleFullscreen().then(() => {
      syncFullscreenBtn();
      setTimeout(handleViewportChange, 120);
    });
  });

  document.addEventListener('fullscreenchange', () => {
    syncFullscreenBtn();
    setTimeout(handleViewportChange, 120);
  });

  window.addEventListener(
    'pointerdown',
    () => {
      audioManager.unlock();
      if (isTouchDevice && isFullscreenSupported() && !isStandalonePwa() && !isFullscreenActive()) {
        void enterFullscreen().then(() => {
          syncFullscreenBtn();
          setTimeout(handleViewportChange, 120);
        });
      }
    },
    { once: true, passive: true },
  );

  // 手机竖屏拦截联动暂停
  const portraitMedia = window.matchMedia(
    '(pointer: coarse) and (max-aspect-ratio: 3/4) and (max-width: 540px)',
  );
  const onPortraitChange = () => {
    syncDomLocale();
    if (portraitMedia.matches) {
      game.events.emit('game:forcePause', 'portrait');
    }
  };
  portraitMedia.addEventListener('change', onPortraitChange);
  onPortraitChange();

  // 切后台自动暂停并补写存档
  const flushSave = () => {
    const save = game.registry.get('saveData') as SaveData | undefined;
    if (save) {
      void saveService.save(save);
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      game.events.emit('game:forcePause', 'hidden');
      flushSave();
    }
  });
  window.addEventListener('blur', () => {
    game.events.emit('game:forcePause', 'blur');
  });

  // WebGL 上下文丢失保护
  game.events.once(Phaser.Core.Events.READY, () => {
    game.canvas?.addEventListener('webglcontextlost', (ev) => {
      ev.preventDefault();
      game.events.emit('game:forcePause', 'webglcontextlost');
    });
  });

  // PWA Service Worker 无感更新（战斗中延后重载）
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (swReloading) return;
      if (isInBattle) {
        pendingSwReload = true;
        return;
      }
      swReloading = true;
      window.location.reload();
    });
  }

  return game;
}

createGame();
