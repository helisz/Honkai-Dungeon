import Phaser from 'phaser';

export interface AssetManifestEntry {
  key: string;
  type: 'image' | 'atlas' | 'spritesheet' | 'audio';
  url: string;
  atlasUrl?: string;
  frameWidth?: number;
  frameHeight?: number;
}

export interface AssetManifest {
  version: number;
  defaultFilter: 'LINEAR' | 'NEAREST';
  groups: Record<string, AssetManifestEntry[]>;
}

/**
 * 分关卡异步按需加载管理器（WEB_TECH_SPEC 6.2 & 6.3）：
 * - 仅拉取目标分组资源，避免首屏偷跑未游玩关卡流量
 * - 单个资源失败自动重试 1 次
 * - 离开关卡后可释放非复用纹理内存
 */
export class AssetLoader {
  private manifest: AssetManifest | null = null;
  private loadedGroups = new Set<string>();

  async loadManifest(url = './assets/manifest.json'): Promise<AssetManifest> {
    if (this.manifest) return this.manifest;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to fetch asset manifest (${res.status})`);
    }
    this.manifest = (await res.json()) as AssetManifest;
    return this.manifest;
  }

  isGroupLoaded(groupName: string): boolean {
    return this.loadedGroups.has(groupName);
  }

  async loadGroup(
    scene: Phaser.Scene,
    groupName: string,
    onProgress?: (progress: number) => void,
  ): Promise<void> {
    const manifest = await this.loadManifest();
    const entries = manifest.groups[groupName] ?? [];
    if (entries.length === 0 || this.loadedGroups.has(groupName)) {
      onProgress?.(1);
      this.loadedGroups.add(groupName);
      return;
    }

    const runBatch = (batch: AssetManifestEntry[]) =>
      new Promise<AssetManifestEntry[]>((resolve) => {
        const failed: AssetManifestEntry[] = [];
        const onProg = (p: number) => onProgress?.(p);
        const onErr = (file: Phaser.Loader.File) => {
          const entry = batch.find((e) => e.key === file.key);
          if (entry) failed.push(entry);
        };

        scene.load.on('progress', onProg);
        scene.load.on('loaderror', onErr);
        scene.load.once('complete', () => {
          scene.load.off('progress', onProg);
          scene.load.off('loaderror', onErr);
          resolve(failed);
        });

        for (const item of batch) {
          if (item.type === 'image') {
            if (!scene.textures.exists(item.key)) scene.load.image(item.key, item.url);
          } else if (item.type === 'spritesheet' && item.frameWidth && item.frameHeight) {
            if (!scene.textures.exists(item.key)) {
              scene.load.spritesheet(item.key, item.url, {
                frameWidth: item.frameWidth,
                frameHeight: item.frameHeight,
              });
            }
          } else if (item.type === 'atlas' && item.atlasUrl) {
            if (!scene.textures.exists(item.key)) scene.load.atlas(item.key, item.url, item.atlasUrl);
          } else if (item.type === 'audio') {
            if (!scene.cache.audio.exists(item.key)) scene.load.audio(item.key, item.url);
          }
        }
        scene.load.start();
      });

    let failed = await runBatch(entries);
    if (failed.length > 0) {
      // 单次重试
      failed = await runBatch(failed);
    }
    if (failed.length > 0) {
      throw new Error(`Failed to load assets in "${groupName}": ${failed.map((f) => f.key).join(', ')}`);
    }
    this.loadedGroups.add(groupName);
  }

  releaseGroup(scene: Phaser.Scene, groupName: string): void {
    if (!this.manifest || groupName === 'core') return;
    const entries = this.manifest.groups[groupName] ?? [];
    for (const item of entries) {
      if (
        (item.type === 'image' || item.type === 'atlas' || item.type === 'spritesheet') &&
        scene.textures.exists(item.key)
      ) {
        scene.textures.remove(item.key);
      }
    }
    this.loadedGroups.delete(groupName);
  }
}

export const assetLoader = new AssetLoader();
