import Phaser from 'phaser';
import { GAME_HEIGHT, getGameWidth } from '../config/layout';
import { createCrispText, setupLogicalCamera, waitForFontsReady } from '../config/render';
import { getGameConfig } from '../core/config/loader';
import { assetLoader } from '../services/AssetLoader';
import { audioManager } from '../services/AudioManager';
import { saveService } from '../services/SaveService';

export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'BootScene' });
  }

  create(): void {
    setupLogicalCamera(this.cameras.main);
    this.cameras.main.setBackgroundColor('#2B303A');

    const loadingText = createCrispText(
      this,
      getGameWidth() / 2,
      GAME_HEIGHT / 2,
      '正在加载核心配置与资源...',
      { fontSize: '20px', color: '#C9A66B' },
    ).setOrigin(0.5);

    this.game.events.on('game:viewportResized', this.handleResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off('game:viewportResized', this.handleResize, this);
    });

    void this.bootstrap(loadingText);
  }

  private handleResize(): void {
    setupLogicalCamera(this.cameras.main);
  }

  private async bootstrap(loadingText: Phaser.GameObjects.Text): Promise<void> {
    try {
      await waitForFontsReady([], 1800);
      const config = getGameConfig();
      const save = await saveService.load();
      audioManager.setSfxVolume(save.settings.sfxVolume);
      await assetLoader.loadGroup(this, 'core', (p) => {
        loadingText.setText(`正在加载核心资源... ${Math.round(p * 100)}%`);
      });
      this.registry.set('gameConfig', config);
      this.registry.set('saveData', save);
      this.scene.start('MenuScene');
    } catch (err) {
      loadingText.setText(`启动失败: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
