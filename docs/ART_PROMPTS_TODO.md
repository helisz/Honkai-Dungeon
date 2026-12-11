# Phase 3 剩余美术资产清单与生成提示词

> **风格基准**：粗黑墨线描边 + 赛璐璐明暗 + 3 头身 Q 版比例（与 `public/assets/core/char_*_battle.png` 及参考图一致）。  
> **交付方式**：生成后发给我或直接放入对应路径；若带绿幕（`#00FF00`）底色，我可以一键帮你抠成透明 PNG 并更新 `manifest.json`。

---

## 通用技术规格

| 类别 | 存放路径 | 格式 | 建议尺寸 (2x) | 朝向 / 背景要求 |
| :--- | :--- | :--- | :--- | :--- |
| **敌人 / Boss 立绘** | `public/assets/stages/` | 透明 PNG（或 `#00FF00` 绿幕） | 单格高 `340~380px`<br>2 格 Boss 高 `460~520px` | **面朝左侧（LEFT）**，全身无地面阴影、无文字/UI |
| **关卡背景** | `public/assets/stages/` | WebP（或 JPG/PNG） | `1280 × 720`（16:9） | 下三分之一为平坦地面供站位，无角色/UI |
| **结局插画** | `public/assets/stages/` | WebP（或 PNG） | `1280 × 720`（16:9） | 无文字/UI |
| **技能图标（可选）** | `public/assets/core/icons/` | 透明 PNG | `128 × 128`（1:1） | 居中图标，无文字 |
| **光锥卡面（可选）** | `public/assets/core/lc/` | WebP / PNG | `240 × 320`（3:4） | 无文字/框 |

---

## 一、 敌人与 Boss 立绘（`public/assets/stages/`）

### 1. `enemy_silvermane_soldier.png`（银鬃近卫 / 银鬃铁卫共用）
* **规格**：1:1，高约 `340px`，面朝左侧，透明 PNG（或 `#00FF00` 纯绿底）
* **Prompt**：
  > 2D game enemy battle sprite matching bold dark ink outline, cel-shaded Darkest Dungeon + anime 3-head chibi art style. Full body standing battle pose facing LEFT: Belobog Silvermane Guard armored soldier in dark navy-blue and silver steel armor with gold trim, helmet visor, holding a heavy silver kite shield and halberd spear. Isolated completely on a flat solid pure bright green (#00FF00) background with NO ground shadow, NO UI, NO text.

### 2. `enemy_silvermane_lieutenant.png`（1-2 小 Boss · 银鬃尉官）
* **规格**：1:1，高约 `380px`，面朝左侧，透明 PNG（或 `#00FF00` 纯绿底）
* **Prompt**：
  > 2D game mini-boss battle sprite matching bold dark ink outline, cel-shaded Darkest Dungeon + anime 3-head chibi art style. Full body standing pose facing LEFT: elite Silvermane Lieutenant commander wearing ornate silver-and-crimson-trimmed heavy plate armor, billowing dark blue cape, crested helmet, wielding a long gilded spear-halberd and round buckler shield. Isolated completely on a flat solid pure bright green (#00FF00) background with NO ground shadow, NO UI, NO text.

### 3. `enemy_automaton_beetle.png`（1-3 暴走工蜂）
* **规格**：1:1，高约 `280px`，面朝左侧，透明 PNG（或 `#00FF00` 纯绿底）
* **Prompt**：
  > 2D game enemy battle sprite matching bold dark ink outline, cel-shaded Darkest Dungeon + anime art style. Hovering mechanical automaton beetle drone facing LEFT, weathered dark brass and steel spherical chassis, glowing red optical eye, articulated mechanical pincers and small thruster vents. Isolated completely on a flat solid pure bright green (#00FF00) background with NO ground shadow, NO UI, NO text.

### 4. `enemy_automaton_grizzly.png`（1-3 自动机兵·灰熊）
* **规格**：1:1，高约 `400px`，面朝左侧，透明 PNG（或 `#00FF00` 纯绿底）
* **Prompt**：
  > 2D game enemy battle sprite matching bold dark ink outline, cel-shaded Darkest Dungeon + anime art style. Bulky heavy industrial mecha automaton facing LEFT: weathered gunmetal-gray steel armor, glowing red visor eye, massive hydraulic power fists, ice-encrusted shoulder plates with steam vents. Isolated completely on a flat solid pure bright green (#00FF00) background with NO ground shadow, NO UI, NO text.

### 5. `enemy_svarog.png`（1-3 关底 Boss · 史瓦罗，占 2 格）
* **规格**：1:1，高约 `480px`，面朝左侧，透明 PNG（或 `#00FF00` 纯绿底）
* **Prompt**：
  > 2D game boss battle sprite matching bold dark ink outline, cel-shaded Darkest Dungeon + anime art style. Imposing tall mechanical humanoid boss Svarog facing LEFT: wearing a tattered dark-gray fur-trimmed long coat over heavy dark steel robotic frame, single glowing crimson optical eye on dark visor head, menacing armored gauntlets. Isolated completely on a flat solid pure bright green (#00FF00) background with NO ground shadow, NO UI, NO text.

### 6. `enemy_robot_arm.png`（史瓦罗召唤 · 辅助机械臂）
* **规格**：1:1，高约 `240px`，透明 PNG（或 `#00FF00` 纯绿底）
* **Prompt**：
  > 2D game prop/summon sprite matching bold dark ink outline, cel-shaded Darkest Dungeon + anime art style. Floating industrial mechanical claw arm: weathered dark steel segmented robotic arm with glowing red core and 3 sharp metallic gripping claws pointing downward. Isolated completely on a flat solid pure bright green (#00FF00) background with NO ground shadow, NO UI, NO text.

### 7. `enemy_ice_pillar.png`（1-4 无尽寒冬冰柱）
* **规格**：1:1，高约 `360px`，透明 PNG（或 `#00FF00` 纯绿底）
* **Prompt**：
  > 2D game summon obstacle sprite matching bold dark ink outline, cel-shaded Darkest Dungeon + anime art style. Jagged floating monolith pillar of glowing cyan-blue Everwinter ice crystals with dark frozen stone base and swirling frost aura. Isolated completely on a flat solid pure bright green (#00FF00) background with NO ground shadow, NO UI, NO text.

### 8. `enemy_cocolia.png`（1-4 最终 Boss · 「虚妄之母」可可利亚，占 2 格）
* **规格**：1:1，高约 `500px`，面朝左侧，透明 PNG（或 `#00FF00` 纯绿底）
* **Prompt**：
  > 2D game final boss battle sprite matching bold dark ink outline, cel-shaded Darkest Dungeon + anime 3-head chibi-boss art style. Floating corrupted ice queen Cocolia facing LEFT: long flowing silver-blonde hair, dark obsidian-and-gold regal armor dress, floating crystalline ice halo and jagged frost wings behind her back, glowing cyan eyes, wielding an ice spear/scepter. Isolated completely on a flat solid pure bright green (#00FF00) background with NO ground shadow, NO UI, NO text.

---

## 二、 关卡背景与结局插画（`public/assets/stages/`）

### 9. `bg_silvermane_trench.webp`（1-2 银鬃封锁线背景）
* **规格**：16:9，`1280 × 720`，WebP
* **Prompt**：
  > 2D side-view battle arena background matching bold dark ink linework and moody cel-shaded style. Jarilo-VI Belobog frozen outer trench barricade: flat snowy cobblestone street across the lower third, sandbags, iron barricades, streetlamp with warm amber glow, snowy gothic Belobog buildings and searchlights in the misty dark slate sky. Pure environment background ONLY, NO characters, NO monsters, NO UI, NO text.

### 10. `ending_belobog_dawn.webp`（1-4 通关结局插画）
* **规格**：16:9，`1280 × 720`，WebP
* **Prompt**：
  > 2D anime cel-shaded game ending illustration with bold ink linework. Dawn over Jarilo-VI Belobog: warm golden sunrise breaking through parting storm clouds, sunlight illuminating the grand gothic steel city of Belobog and melting snow, peaceful hopeful atmosphere. NO UI, NO text.

---

## 三、 后续可选精修资产（技能图标 & 光锥卡面）

> 目前战斗界面技能按钮使用文字，光锥使用色块卡片；如需进一步精修，可补充以下图标，全部放入 `public/assets/core/` 对应子目录：

* **技能图标**（`public/assets/core/icons/skill_<char>_<1~5>.png`，`128 × 128` 透明 PNG）：
  * 风格统一提示词模板：`2D square game skill icon with bold dark ink outline and cel-shaded style, <技能主题描述>, dark slate background (#1E232C) with subtle gold border, NO text.`
* **光锥卡面**（`public/assets/core/lc/lc_<id>.webp`，`240 × 320` 3:4）：
  * `lc_arrows.webp`（锋镝：金色箭矢与弓弦特写）
  * `lc_only_silence.webp`（唯有沉默：长枪与雪夜剪影）
  * `lc_cruising.webp`（星海巡航：星际轨道与金色光束）
  * `lc_in_the_night.webp`（于夜色中：深蓝夜色与蝴蝶/镰刃光影）
