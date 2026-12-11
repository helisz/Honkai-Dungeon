import Phaser from 'phaser';
import { GAME_HEIGHT, getGameWidth, getSafeAreaInsets } from '../config/layout';
import { createCrispText, setupLogicalCamera } from '../config/render';
import { findCharacter, findLightCone } from '../core/config/loader';
import { GameConfig } from '../core/config/schema';
import {
  buildPartyFromSave,
  getCharLevelUpCost,
  getLightConeLevelUpCost,
  getRelicLevelUpCost,
  salvageUnequippedGear,
  upgradeCharacterLevel,
  upgradeLightCone,
  upgradeRelic,
} from '../core/progression/economy';
import { buildPlayerUnit } from '../core/progression/stats';
import { SaveData, saveService } from '../services/SaveService';
import {
  createButton,
  drawPanel,
  ELEMENT_LABELS,
  getSkillIconFrame,
  PALETTE,
  PATH_LABELS,
} from '../view/uiHelpers';

const RELIC_SLOT_NAMES: Record<string, string> = {
  head: '头部',
  hands: '手部',
  body: '躯干',
  feet: '脚部',
  sphere: '位面球',
  rope: '连结绳',
};

export class CharacterDetailScene extends Phaser.Scene {
  private selectedCharId = 'trailblazer';
  private feedbackMsg = '';

  constructor() {
    super({ key: 'CharacterDetailScene' });
  }

  create(): void {
    setupLogicalCamera(this.cameras.main);
    this.cameras.main.setBackgroundColor('#2B303A');
    this.renderUi();

    this.game.events.on('game:viewportResized', this.handleResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off('game:viewportResized', this.handleResize, this);
    });
  }

  private handleResize(): void {
    this.scene.restart();
  }

  private renderUi(): void {
    this.children.removeAll(true);
    const w = getGameWidth();
    const safe = getSafeAreaInsets(this.game.canvas);
    const cfg = this.registry.get('gameConfig') as GameConfig;
    const save = this.registry.get('saveData') as SaveData;

    // 顶栏
    drawPanel(this, safe.left + 12, 12, w - safe.left - safe.right - 24, 52, PALETTE.gold, PALETTE.panel);
    createButton(this, {
      x: safe.left + 72,
      y: 38,
      width: 96,
      height: 36,
      label: '← 返回',
      fillColor: PALETTE.panelLight,
      onClick: () => this.scene.start('MenuScene'),
    });
    createCrispText(this, safe.left + 140, 38, '角色养成与装备详情', {
      fontSize: '18px',
      fontStyle: 'bold',
      color: PALETTE.goldHex,
    }).setOrigin(0, 0.5);
    createCrispText(
      this,
      w - safe.right - 28,
      38,
      `信用点 ${save.credits}   |   等级上限 Lv.${save.levelCap}`,
      { fontSize: '13px', color: PALETTE.textHex },
    ).setOrigin(1, 0.5);

    // 左侧角色切换栏
    const leftX = safe.left + 16;
    cfg.party_characters.forEach((ch, idx) => {
      const selected = ch.id === this.selectedCharId;
      const lv = save.characters[ch.id]?.level ?? 1;
      createButton(this, {
        x: leftX + 76,
        y: 108 + idx * 66,
        width: 148,
        height: 52,
        label: `${ch.name}\nLv.${lv} · ${PATH_LABELS[ch.path]}`,
        fontSize: '13px',
        fillColor: selected ? PALETTE.jade : PALETTE.panelLight,
        strokeColor: selected ? PALETTE.gold : PALETTE.jade,
        onClick: () => {
          this.selectedCharId = ch.id;
          this.feedbackMsg = '';
          this.renderUi();
        },
      });
    });

    // 中区属性面板 + 升级 + 装备槽
    const midX = leftX + 164;
    const midW = 330;
    const charCfg = findCharacter(cfg, this.selectedCharId);
    const charSave = save.characters[this.selectedCharId];
    const builds = buildPartyFromSave(save);
    const myBuild = builds.find((b) => b.characterId === this.selectedCharId) ?? {
      characterId: this.selectedCharId,
      level: charSave.level,
      rank: 1,
    };
    const unit = buildPlayerUnit(cfg, myBuild);

    drawPanel(this, midX, 76, midW, GAME_HEIGHT - safe.bottom - 90, PALETTE.gold, PALETTE.panel, 0.94);
    createCrispText(
      this,
      midX + 16,
      92,
      `${charCfg.name}  Lv.${charSave.level}/${save.levelCap}  (${PATH_LABELS[charCfg.path]}/${ELEMENT_LABELS[charCfg.element]})`,
      { fontSize: '16px', fontStyle: 'bold', color: PALETTE.goldHex },
    );

    const charSpriteKey = `char_${charCfg.id}_battle`;
    if (this.textures.exists(charSpriteKey)) {
      const sp = this.add.image(midX + midW - 56, 164, charSpriteKey);
      sp.setScale(94 / sp.height);
    }

    createCrispText(
      this,
      midX + 16,
      124,
      `HP: ${unit.maxHp}   ATK: ${unit.baseAtk}\n` +
        `DEF: ${unit.baseDef}   SPD: ${unit.baseSpd}\n` +
        `暴击: ${(unit.critRate * 100).toFixed(0)}% / ${(unit.critDmg * 100).toFixed(0)}%\n` +
        `治疗: ${(unit.healBonus * 100).toFixed(0)}%  充能: ${(unit.energyRegenPct * 100).toFixed(0)}%`,
      { fontSize: '12px', color: PALETTE.textHex, lineSpacing: 7 },
    );

    const upCost = getCharLevelUpCost(cfg, charSave.level);
    const canUp = charSave.level < save.levelCap && save.credits >= upCost;
    createButton(this, {
      x: midX + midW / 2,
      y: 238,
      width: midW - 36,
      height: 40,
      label:
        charSave.level >= save.levelCap
          ? `已达当前上限 Lv.${save.levelCap}`
          : `升级至 Lv.${charSave.level + 1}（消耗 ${upCost} 信用点）`,
      fontSize: '13px',
      disabled: !canUp,
      onClick: () => {
        const res = upgradeCharacterLevel(cfg, save, this.selectedCharId);
        this.feedbackMsg = res.ok ? `升级成功！当前 Lv.${charSave.level}` : (res.reason ?? '');
        if (res.ok) void saveService.save(save);
        this.renderUi();
      },
    });

    // 光锥槽 + 强化按钮
    const equippedLc = charSave.lightConeUid
      ? save.lightCones.find((l) => l.uid === charSave.lightConeUid)
      : undefined;
    const lcCfg = equippedLc ? findLightCone(cfg, equippedLc.configId) : undefined;
    const lcName =
      equippedLc && lcCfg ? `${lcCfg.name} Lv.${equippedLc.level}` : '未装备（点击装配）';

    createButton(this, {
      x: midX + (equippedLc ? 116 : midW / 2),
      y: 288,
      width: equippedLc ? 204 : midW - 36,
      height: 34,
      label: `光锥：${lcName}`,
      fontSize: '12px',
      fillColor: PALETTE.panelLight,
      onClick: () => {
        if (save.lightCones.length === 0) {
          this.feedbackMsg = '背包暂无光锥，通关或跃迁获取';
        } else {
          const curIdx = save.lightCones.findIndex((l) => l.uid === charSave.lightConeUid);
          const next = save.lightCones[(curIdx + 1) % save.lightCones.length];
          charSave.lightConeUid = next.uid;
          this.feedbackMsg = `已装备光锥：${findLightCone(cfg, next.configId).name}`;
          void saveService.save(save);
        }
        this.renderUi();
      },
    });

    if (equippedLc && lcCfg) {
      const lcCost = getLightConeLevelUpCost(cfg, lcCfg.rarity, equippedLc.level);
      createButton(this, {
        x: midX + midW - 56,
        y: 288,
        width: 84,
        height: 34,
        label: equippedLc.level >= save.levelCap ? '满级' : `+1 (${lcCost})`,
        fontSize: '11px',
        disabled: equippedLc.level >= save.levelCap || save.credits < lcCost,
        onClick: () => {
          const res = upgradeLightCone(cfg, save, equippedLc.uid);
          this.feedbackMsg = res.ok ? `光锥强化至 Lv.${equippedLc.level}` : (res.reason ?? '');
          if (res.ok) void saveService.save(save);
          this.renderUi();
        },
      });
    }

    // 6 散件遗器槽（点击切装，右侧 +1 强化）
    const slots: Array<'head' | 'hands' | 'body' | 'feet' | 'sphere' | 'rope'> = [
      'head',
      'hands',
      'body',
      'feet',
      'sphere',
      'rope',
    ];
    slots.forEach((slot, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const uid = charSave.relicUids[slot];
      const eq = uid ? save.relics.find((r) => r.uid === uid) : undefined;
      const label = eq
        ? `${RELIC_SLOT_NAMES[slot]} ${eq.rarity}★ Lv.${eq.level}`
        : `${RELIC_SLOT_NAMES[slot]}: 空`;

      const bx = midX + 66 + col * 158;
      const by = 334 + row * 40;
      createButton(this, {
        x: bx,
        y: by,
        width: eq ? 108 : 148,
        height: 32,
        label,
        fontSize: '10px',
        fillColor: PALETTE.panelLight,
        strokeColor: eq ? PALETTE.gold : PALETTE.disabled,
        onClick: () => {
          const pool = save.relics.filter((r) => r.slot === slot);
          if (pool.length === 0) {
            this.feedbackMsg = `背包暂无${RELIC_SLOT_NAMES[slot]}遗器`;
          } else {
            const curIdx = pool.findIndex((r) => r.uid === uid);
            const next = pool[(curIdx + 1) % pool.length];
            charSave.relicUids[slot] = next.uid;
            this.feedbackMsg = `已装备 ${next.rarity}★ ${RELIC_SLOT_NAMES[slot]} (${next.mainStatKey})`;
            void saveService.save(save);
          }
          this.renderUi();
        },
      });

      if (eq) {
        const rCost = getRelicLevelUpCost(cfg, eq.rarity, eq.level);
        createButton(this, {
          x: bx + 78,
          y: by,
          width: 42,
          height: 32,
          label: eq.level >= save.levelCap ? '满' : `+1`,
          fontSize: '10px',
          disabled: eq.level >= save.levelCap || save.credits < rCost,
          onClick: () => {
            const res = upgradeRelic(cfg, save, eq.uid);
            this.feedbackMsg = res.ok
              ? `${RELIC_SLOT_NAMES[slot]}强化至 Lv.${eq.level} (-${rCost})`
              : (res.reason ?? '');
            if (res.ok) void saveService.save(save);
            this.renderUi();
          },
        });
      }
    });

    // 一键分解未装备冗余装备按钮
    createButton(this, {
      x: midX + midW / 2,
      y: 462,
      width: midW - 36,
      height: 32,
      label: '一键分解全部未装备冗余装备（返还信用点）',
      fontSize: '11px',
      fillColor: PALETTE.panelLight,
      onClick: () => {
        const res = salvageUnequippedGear(cfg, save, 5);
        this.feedbackMsg =
          res.count > 0
            ? `已分解 ${res.count} 件冗余装备，返还 +${res.creditsGained} 信用点`
            : '暂无可分解的未装备冗余装备';
        if (res.count > 0) void saveService.save(save);
        this.renderUi();
      },
    });

    if (this.feedbackMsg) {
      createCrispText(this, midX + midW / 2, GAME_HEIGHT - safe.bottom - 28, this.feedbackMsg, {
        fontSize: '12px',
        color: PALETTE.jadeHex,
      }).setOrigin(0.5);
    }

    // 右区 4+1 技能详情
    const rightX = midX + midW + 14;
    const rightW = w - safe.right - rightX - 14;
    drawPanel(this, rightX, 76, rightW, GAME_HEIGHT - safe.bottom - 90, PALETTE.jade, PALETTE.panel, 0.94);
    createCrispText(this, rightX + 16, 92, '4+1 技能配置', {
      fontSize: '16px',
      fontStyle: 'bold',
      color: PALETTE.jadeHex,
    });

    charCfg.skills.forEach((sk, idx) => {
      const sy = 126 + idx * 74;
      drawPanel(this, rightX + 12, sy, rightW - 24, 66, PALETTE.panelLight, PALETTE.panelLight, 0.7);
      const frameIdx = getSkillIconFrame(charCfg.id, sk.slot);
      const hasIcon = frameIdx !== null && this.textures.exists('skill_icons');
      if (hasIcon && frameIdx !== null) {
        const ic = this.add.image(rightX + 44, sy + 33, 'skill_icons', frameIdx);
        ic.setDisplaySize(50, 50);
      }
      const textX = hasIcon ? rightX + 78 : rightX + 22;
      const costText =
        sk.type === 'ultimate'
          ? '100 能量（插队）'
          : sk.sp_cost < 0
            ? '+1 SP'
            : '-1 SP';
      createCrispText(
        this,
        textX,
        sy + 10,
        `[${sk.slot}] ${sk.name}  ${costText}`,
        { fontSize: '12px', fontStyle: 'bold', color: PALETTE.goldHex },
      );
      createCrispText(
        this,
        textX,
        sy + 34,
        `站位:${sk.usable_ranks.join(',')} → ${sk.target_type}(${sk.target_ranks.join(',') || '自身'}) | 倍率:${(sk.multiplier * 100).toFixed(0)}% | 削韧:${sk.toughness_dmg}`,
        { fontSize: '11px', color: PALETTE.textHex },
      );
    });
  }
}
