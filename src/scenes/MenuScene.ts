import Phaser from 'phaser';
import { GAME_HEIGHT, getGameWidth, getSafeAreaInsets } from '../config/layout';
import { createCrispText, setupLogicalCamera } from '../config/render';
import { GameConfig } from '../core/config/schema';

export class MenuScene extends Phaser.Scene {
  private titleText?: Phaser.GameObjects.Text;
  private subtitleText?: Phaser.GameObjects.Text;
  private statusText?: Phaser.GameObjects.Text;

  constructor() {
    super({ key: 'MenuScene' });
  }

  create(): void {
    setupLogicalCamera(this.cameras.main);
    this.cameras.main.setBackgroundColor('#2B303A');

    const cfg = this.registry.get('gameConfig') as GameConfig | undefined;
    const title = cfg?.game_info.title ?? '星穹暗影：寒潮远征';
    const subtitle = cfg?.game_info.subtitle ?? 'Shadows of the Star Rail: Winter Expedition';

    this.titleText = createCrispText(this, 0, 0, title, {
      fontSize: '36px',
      fontStyle: 'bold',
      color: '#C9A66B',
    }).setOrigin(0.5);

    this.subtitleText = createCrispText(this, 0, 0, subtitle, {
      fontSize: '16px',
      color: '#9FB3C8',
    }).setOrigin(0.5);

    this.statusText = createCrispText(
      this,
      0,
      0,
      'Phase 0 工程基线 & Phase 1a 战斗核心已就绪 · Phase 1b 场景接入待开发',
      {
        fontSize: '14px',
        color: '#2A7B76',
        backgroundColor: '#1E222A',
        padding: { x: 14, y: 8 },
      },
    ).setOrigin(0.5);

    this.layout();
    this.game.events.on('game:viewportResized', this.handleResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off('game:viewportResized', this.handleResize, this);
    });
  }

  private handleResize(): void {
    setupLogicalCamera(this.cameras.main);
    this.layout();
  }

  private layout(): void {
    const w = getGameWidth();
    const safe = getSafeAreaInsets(this.game.canvas);
    this.titleText?.setPosition(Math.round(w / 2), Math.round(GAME_HEIGHT * 0.36));
    this.subtitleText?.setPosition(Math.round(w / 2), Math.round(GAME_HEIGHT * 0.48));
    this.statusText?.setPosition(
      Math.round(w / 2),
      Math.round(GAME_HEIGHT - safe.bottom - 64),
    );
  }
}
