# Phase 3 美术资产 · 可直接复制的生成提示词

每张图对应一个代码块。代码块里已经写好风格基准、构图/朝向、尺寸与交付格式，整段复制到生成器即可，不需要再回去看别的表格。块内英文是给模型看的，块外中文是给你看的。

## 交付方式（所有条目通用）

- **底图**：一律输出纯色 `#00FF00` 绿幕底。抠色时只需一个色键，边缘不会带毛边。已经带透明通道的模型可以直接去掉绿幕要求，其余描述不变。
- **格式**：立绘交 PNG（透明），背景/结局/光锥交 WebP 或 PNG，图标交 PNG（透明）。
- **落盘**：按每节标题的文件名放入对应目录，文件名不要改，游戏按 key 加载。
- **禁止项**：任何文字、水印、UI、地面投影、画框、多角色同框。这些在每个块的 `NEGATIVE` 里重复了一遍，漏写反而会破坏其它资产的一致性。
- **一致性**：同一批资产建议同一个模型、同一个 seed 策略连续生成。风格基准已写进每个块，换模型时只需要改 `STYLE` 那一行，其余照抄。

## 总览

| # | 文件 | 类型 | 目标尺寸 | 画布比例 |
| :-- | :-- | :-- | :-- | :-- |
| 1 | `enemy_silvermane_soldier.png` | 敌人立绘 | 高 340px | 2:3 |
| 2 | `enemy_silvermane_lieutenant.png` | 小 Boss 立绘 | 高 380px | 2:3 |
| 3 | `enemy_automaton_beetle.png` | 敌人立绘 | 高 280px | 1:1 |
| 4 | `enemy_automaton_grizzly.png` | 敌人立绘 | 高 400px | 2:3 |
| 5 | `enemy_svarog.png` | 关底 Boss（占 2 格） | 高 480px | 2:3 |
| 6 | `enemy_robot_arm.png` | 召唤物道具 | 高 240px | 1:1 |
| 7 | `enemy_ice_pillar.png` | 召唤物障碍 | 高 360px | 2:3 |
| 8 | `enemy_cocolia.png` | 最终 Boss（占 2 格） | 高 500px | 2:3 |
| 9 | `bg_silvermane_trench.webp` | 关卡背景 | 1280 × 720 | 16:9 |
| 10 | `ending_belobog_dawn.webp` | 结局插画 | 1280 × 720 | 16:9 |
| 11 | `lc_*.webp` ×4 | 光锥卡面（可选） | 240 × 320 | 3:4 |
| 12 | `skill_<char>_<n>.png` ×20 | 技能图标（可选，一张表出图） | 128 × 128 | 1:1 |

---

## 一、敌人与 Boss 立绘 → `public/assets/stages/`

### 1. `enemy_silvermane_soldier.png` — 银鬃近卫（与银鬃铁卫共用）

- 用途：1-2 关普通敌人，单格
- 面朝：**LEFT**，全身站立战斗姿态
- 画布：高约 340px（透明裁剪后），比例 2:3

```text
STYLE: 2D hand-drawn game enemy sprite; bold dark ink outline (thick black contour, consistent line weight); cel-shaded flat two-tone shading; gothic Darkest Dungeon mood fused with anime 3-head-tall chibi proportions; high contrast; silhouette readable at 100px.

SUBJECT: Belobog Silvermane Guard soldier — dark navy-blue and silver steel plate armor with gold trim, sealed helmet with a narrow visor slit, heavy silver kite shield on the near arm, long halberd spear held upright.

POSE: full body, planted standing battle stance, three-quarter turn, facing LEFT; shield forward, spear angled back; both feet visible on the same ground line.

FRAME: figure centered, occupies about 90% of canvas height with a small even margin; final trimmed height about 340 px; portrait canvas ratio 2:3.

OUTPUT: flat solid pure green #00FF00 background; no ground shadow, no cast shadow, no floor, no frame, no UI, no text, no watermark; crisp closed edges suitable for keying to transparency.

NEGATIVE: text, letters, logo, watermark, signature, blurry or broken linework, soft airbrush shading, 3D render, photorealistic, extra limbs, cropped feet, ground shadow, gradient background, multiple characters, facing right.
```

### 2. `enemy_silvermane_lieutenant.png` — 银鬃尉官

- 用途：1-2 关小 Boss，单格；与 1 号同族，甲片语言必须一致，只提升装饰等级
- 面朝：**LEFT**，全身站立战斗姿态
- 画布：高约 380px（透明裁剪后），比例 2:3

```text
STYLE: 2D hand-drawn game mini-boss sprite; bold dark ink outline (thick black contour, consistent line weight); cel-shaded flat two-tone shading; gothic Darkest Dungeon mood fused with anime 3-head-tall chibi proportions; high contrast; silhouette readable at 120px; slightly more ornate and heavier than the common Silvermane Guard.

SUBJECT: Silvermane Lieutenant commander — ornate silver heavy plate armor with crimson trim and gold filigree, crested helmet with plume, billowing dark blue cape, long gilded spear-halberd in the right hand, round buckler shield on the near arm.

POSE: full body, wide authoritative battle stance, three-quarter turn, facing LEFT; cape swept back by wind so its outline does not merge with the body; both feet visible on the same ground line.

FRAME: figure centered, occupies about 90% of canvas height with a small even margin; final trimmed height about 380 px; portrait canvas ratio 2:3.

OUTPUT: flat solid pure green #00FF00 background; no ground shadow, no cast shadow, no floor, no frame, no UI, no text, no watermark; crisp closed edges suitable for keying to transparency.

NEGATIVE: text, letters, logo, watermark, signature, blurry or broken linework, soft airbrush shading, 3D render, photorealistic, extra limbs, cropped feet, ground shadow, gradient background, multiple characters, facing right, identical copy of the common soldier.
```

### 3. `enemy_automaton_beetle.png` — 暴走工蜂

- 用途：1-3 关普通敌人，单格，悬浮型
- 面朝：镜头朝 **LEFT** 一侧；不落地，脚下留空
- 画布：高约 280px（透明裁剪后），比例 1:1

```text
STYLE: 2D hand-drawn game enemy sprite; bold dark ink outline (thick black contour, consistent line weight); cel-shaded flat two-tone shading; gothic Darkest Dungeon mood fused with anime plus industrial retro-tech; high contrast; silhouette readable at 90px.

SUBJECT: hovering mechanical automaton beetle drone — weathered dark brass and steel spherical chassis, riveted shell plates, single glowing red optical eye, articulated mechanical pincers, small thruster vents emitting short steam, thin metal legs tucked under.

POSE: hovering in mid-air, body tilted toward the LEFT and turned to face LEFT; pincers open; no legs touching ground.

FRAME: subject centered, occupies about 85% of canvas; final trimmed height about 280 px; square canvas ratio 1:1; empty space below the drone for the hover gap.

OUTPUT: flat solid pure green #00FF00 background; no ground shadow, no cast shadow, no floor, no smoke pool, no frame, no UI, no text, no watermark; crisp closed edges suitable for keying to transparency.

NEGATIVE: text, letters, logo, watermark, signature, blurry or broken linework, soft airbrush shading, 3D render, photorealistic, wheels, human pilot, ground shadow, gradient background, multiple characters, facing right.
```

### 4. `enemy_automaton_grizzly.png` — 自动机兵·灰熊

- 用途：1-3 关普通敌人，单格，重型
- 面朝：**LEFT**，全身站姿，体型比 3 号更宽更沉
- 画布：高约 400px（透明裁剪后），比例 2:3

```text
STYLE: 2D hand-drawn game enemy sprite; bold dark ink outline (thick black contour, consistent line weight); cel-shaded flat two-tone shading; gothic Darkest Dungeon mood fused with anime plus industrial mecha; high contrast; heavy blocky silhouette readable at 110px.

SUBJECT: bulky heavy industrial automaton — weathered gunmetal-gray steel armor, exposed hydraulic pistons, glowing red visor eye slit, massive power fists, ice-encrusted shoulder plates, steam vents on the back, thick armored legs.

POSE: full body, planted heavy stance, torso squared but head turned to face LEFT; one power fist lowered, the other slightly raised; both feet visible on the same ground line.

FRAME: subject centered, occupies about 92% of canvas height with a small even margin; final trimmed height about 400 px; portrait canvas ratio 2:3.

OUTPUT: flat solid pure green #00FF00 background; no ground shadow, no cast shadow, no floor, no frame, no UI, no text, no watermark; crisp closed edges suitable for keying to transparency.

NEGATIVE: text, letters, logo, watermark, signature, blurry or broken linework, soft airbrush shading, 3D render, photorealistic, human pilot visible, thin fragile limbs, cropped feet, ground shadow, gradient background, multiple characters, facing right.
```

### 5. `enemy_svarog.png` — 史瓦罗（关底 Boss，占 2 格）

- 用途：1-3 关底 Boss，横向占 2 格，绘制时可画得比单格角色高、肩更宽
- 面朝：**LEFT**，全身，与角色群像同高时更显压迫
- 画布：高约 480px（透明裁剪后），比例 2:3，构图允许超出单格宽度

```text
STYLE: 2D hand-drawn game boss sprite; bold dark ink outline (thick black contour, consistent line weight); cel-shaded flat two-tone shading; gothic Darkest Dungeon mood fused with anime plus heavy industrial mecha; high contrast; towering oppressive silhouette readable at 140px.

SUBJECT: Svarog — tall mechanical humanoid boss, heavy dark steel robotic frame, tattered dark-gray fur-trimmed long coat over the frame, single glowing crimson optical eye on a flat dark visor head, menacing oversized armored gauntlets, exposed cables and pistons at the joints.

POSE: full body, standing with slight forward lean, facing LEFT; one armored gauntlet raised into a ready position, coat hem and cables trailing behind; both feet visible on the same ground line.

FRAME: figure centered, occupies about 92% of canvas height, wider shoulder span than a normal single-cell enemy, ground line inside the lower margin; final trimmed height about 480 px; portrait canvas ratio 2:3.

OUTPUT: flat solid pure green #00FF00 background; no ground shadow, no cast shadow, no floor, no frame, no UI, no text, no watermark; crisp closed edges suitable for keying to transparency.

NEGATIVE: text, letters, logo, watermark, signature, blurry or broken linework, soft airbrush shading, 3D render, photorealistic, human face, multiple heads, cropped feet, ground shadow, gradient background, multiple characters, facing right.
```

### 6. `enemy_robot_arm.png` — 辅助机械臂（史瓦罗召唤物）

- 用途：召唤物道具，单格，无直立朝向要求
- 朝向：爪尖朝下，整体轮廓左右基本对称
- 画布：高约 240px（透明裁剪后），比例 1:1

```text
STYLE: 2D hand-drawn game summon prop sprite; bold dark ink outline (thick black contour, consistent line weight); cel-shaded flat two-tone shading; gothic Darkest Dungeon mood fused with anime plus industrial mecha; high contrast; small silhouette readable at 70px.

SUBJECT: floating industrial mechanical claw arm — weathered dark steel segmented robotic arm, glowing red core at the elbow joint, three sharp metallic gripping claws pointing DOWN, exposed piston rods, faint red energy glow in the joints.

POSE: detached floating arm, vertical orientation, claws open and pointing downward; no shoulder, no body attached.

FRAME: subject centered, occupies about 85% of canvas; final trimmed height about 240 px; square canvas ratio 1:1; small even margin on all sides.

OUTPUT: flat solid pure green #00FF00 background; no ground shadow, no cast shadow, no floor, no beam or aura spilling outside the silhouette, no UI, no text, no watermark; crisp closed edges suitable for keying to transparency.

NEGATIVE: text, letters, logo, watermark, signature, blurry or broken linework, soft airbrush shading, 3D render, photorealistic, human hand, blood, cropped claws, ground shadow, gradient background, multiple arms.
```

### 7. `enemy_ice_pillar.png` — 无尽寒冬冰柱

- 用途：1-4 关召唤障碍，单格，竖长构图
- 朝向：无面向要求，切面朝向镜头一侧，便于看清晶体结构
- 画布：高约 360px（透明裁剪后），比例 2:3

```text
STYLE: 2D hand-drawn game summon obstacle sprite; bold dark ink outline (thick black contour, consistent line weight); cel-shaded flat two-tone shading; gothic Darkest Dungeon mood fused with anime; high contrast; tall crystalline silhouette readable at 100px.

SUBJECT: jagged floating monolith of Everwinter ice — glowing cyan-blue translucent ice crystals, dark frozen stone base fused into the column, sharp angled facets, swirling frost aura hugging the surface, thin ice shards breaking free near the tip.

POSE: vertical floating pillar, slight tilt, no supporting ground; crystal facets facing the viewer; dramatic top-lit cel highlights.

FRAME: subject centered, occupies about 92% of canvas height; final trimmed height about 360 px; portrait canvas ratio 2:3.

OUTPUT: flat solid pure green #00FF00 background; no ground shadow, no cast shadow, no floor, no frame, no UI, no text, no watermark; frost and glow stay inside the silhouette so keying leaves no halo; crisp closed edges.

NEGATIVE: text, letters, logo, watermark, signature, blurry or broken linework, soft airbrush shading, 3D render, photorealistic, water puddle, ground shadow, rectangle frame, gradient background, multiple pillars, accidental green tint on the ice.
```

### 8. `enemy_cocolia.png` — 可可利亚「虚妄之母」（最终 Boss，占 2 格）

- 用途：1-4 关底 Boss，横向占 2 格，悬浮，脚不落地
- 面朝：**LEFT**
- 画布：高约 500px（透明裁剪后），比例 2:3

```text
STYLE: 2D hand-drawn game final boss sprite; bold dark ink outline (thick black contour, consistent line weight); cel-shaded flat two-tone shading; gothic Darkest Dungeon mood fused with anime 3-head-tall chibi-boss proportions; high contrast; regal oppressive silhouette readable at 150px.

SUBJECT: Cocolia, Mother of Deception — floating corrupted ice queen, long flowing silver-blonde hair, dark obsidian and gold regal armor dress with a long trailing skirt, floating crystalline ice halo above the head, jagged frost wings spread behind the back, glowing cyan eyes, ice spear-scepter held in the right hand.

POSE: hovering above the ground, body turned and facing LEFT; wings spread wide behind, skirt hem and hair drifting; one hand extended with the scepter; no feet touching the floor.

FRAME: figure centered, occupies about 94% of canvas height, wings allowed to extend past the single-cell width; final trimmed height about 500 px; portrait canvas ratio 2:3; empty space below the float gap.

OUTPUT: flat solid pure green #00FF00 background; no ground shadow, no cast shadow, no floor, no frame, no UI, no text, no watermark; frost and glow stay inside the silhouette so keying leaves no halo; crisp closed edges.

NEGATIVE: text, letters, logo, watermark, signature, blurry or broken linework, soft airbrush shading, 3D render, photorealistic, bare skin focus, exposed body, cropped wings, ground shadow, gradient background, multiple characters, facing right.
```

---

## 二、关卡背景与结局插画 → `public/assets/stages/`

背景与立绘的差别只有一条：画面下三分之一必须是平坦地面，敌人和角色站在上面才不悬空，所以不要在底部放遮挡物。

### 9. `bg_silvermane_trench.webp` — 银鬃封锁线

- 用途：1-2 关战斗背景
- 画布：1280 × 720（16:9），WebP
- 构图：下三分之一起伏不超过 8px 的平坦地面；中景留给敌人站位，不出现角色

```text
STYLE: 2D hand-drawn side-view battle arena background; bold dark ink linework on architecture and props; moody cel-shaded two-tone rendering; gothic Darkest Dungeon mood fused with anime Belobog architecture; cold blue-gray palette with warm amber light accents.

SCENE: Jarilo-VI Belobog frozen outer trench barricade at night — flat snowy cobblestone street running across the LOWER THIRD, sandbag stacks and iron barricades along the middle distance, one streetlamp with warm amber glow, snowy gothic Belobog buildings with arched windows receding into mist, searchlight beams crossing the dark slate sky, light falling snow.

COMPOSITION: strict side-view arena layout, horizontal 16:9; the lower third is flat walkable ground with nothing blocking it; enemy silhouette space kept clear in the middle and right; no foreground props covering the ground band; depth carried by atmospheric haze, not by ground slope.

OUTPUT: environment only — NO characters, NO monsters, NO UI, NO text, NO watermark, NO logo; 1280 x 720 px, 16:9; clean edges free of a drawn frame or vignette border.

NEGATIVE: text, letters, logo, watermark, signature, characters, creatures, human figures, UI elements, sloped or broken ground in the lower third, foreground objects blocking the ground, fisheye distortion, 3D render look, photorealistic photo, warm daylight, desert, green foliage.
```

### 10. `ending_belobog_dawn.webp` — 通关结局插画

- 用途：1-4 通关结局画面
- 画布：1280 × 720（16:9），WebP
- 构图：地平线略低于画面中线，光从左上方向右下方铺开

```text
STYLE: 2D anime cel-shaded game ending illustration; bold ink linework on architecture; two-tone cel shading with a single warm light direction; painterly atmospheric haze; hopeful, calm mood; palette shift from cold blue shadow to warm gold light.

SCENE: dawn over Jarilo-VI Belobog — warm golden sunrise breaking through parting storm clouds from the upper left, sunlight cutting across the grand gothic steel city of Belobog, snow melting on rooftops and streets, long soft shadows raking to the lower right, steam rising from vents, a few birds crossing the light.

COMPOSITION: cinematic wide shot, 16:9; horizon slightly below the vertical center; light travels from upper left to lower right; city mass on the left and center, open sky on the upper right; foreground rooftops frame the bottom edge without blocking the horizon.

OUTPUT: illustration only — NO UI, NO text, NO watermark, NO logo, NO captions; 1280 x 720 px, 16:9; no border, no frame, no vignette edge.

NEGATIVE: text, letters, logo, watermark, signature, UI, HUD, caption box, characters in foreground, photorealistic photo, night scene, horror mood, heavy snowstorm, border frame, extreme lens flare washing out the city.
```

---

## 三、可选精修：光锥卡面与技能图标

战斗界面目前用色块和文字占位。补上这两类资产可以再提升一档完成度，优先级低于前两张背景。

### 11. 光锥卡面 → `public/assets/core/lc/`

- 画布：240 × 320（3:4），WebP 或 PNG
- 共性：竖构图特写，无文字、无卡框、无星级标记，画面顶端留出安全区给游戏内叠字

#### `lc_arrows.webp` — 锋镝（金色箭矢与弓弦特写）

```text
STYLE: 2D cel-shaded light-cone card illustration; bold ink outline; two-tone cel shading; gothic anime mood; high contrast against a dark slate ground (#1E232C range).
SUBJECT: close-up of a golden arrow nocked on a taut bowstring, feathered fletching and polished bronze arrowhead catching a rim light, the string vibrating with a faint golden energy trail, a few loose arrows crossing behind in shallow depth.
COMPOSITION: vertical 3:4 card; arrow runs on a diagonal from lower left to upper right; subject fills the frame, edges may bleed off canvas; top 15% kept free of critical detail for overlaid UI text.
OUTPUT: 240 x 320 px, 3:4; NO text, NO numbers, NO card border, NO star icons, NO watermark, NO logo, NO frame.
NEGATIVE: text, letters, numbers, logo, watermark, signature, card border, star rating, UI overlay, photorealistic photo, 3D render, soft airbrush haze, cluttered composition, human faces.
```

#### `lc_only_silence.webp` — 唯有沉默（长枪与雪夜剪影）

```text
STYLE: 2D cel-shaded light-cone card illustration; bold ink outline; two-tone cel shading; gothic anime mood; cold monochrome palette with one warm accent.
SUBJECT: a long spear driven upright into snow at night, snowflakes clinging to the shaft and the spearhead, a lone hooded silhouette standing far behind in the blizzard, moonlight rimming the blade, drifting snow cutting across the frame.
COMPOSITION: vertical 3:4 card; spear slightly off-center on the right; figure small and distant on the left; deep negative space in the upper third; top 15% kept free of critical detail for overlaid UI text.
OUTPUT: 240 x 320 px, 3:4; NO text, NO numbers, NO card border, NO star icons, NO watermark, NO logo, NO frame.
NEGATIVE: text, letters, numbers, logo, watermark, signature, card border, star rating, UI overlay, photorealistic photo, 3D render, gore, blood, bright daylight, cluttered composition.
```

#### `lc_cruising.webp` — 星海巡航（星际轨道与金色光束）

```text
STYLE: 2D cel-shaded light-cone card illustration; bold ink outline on the foreground structure; two-tone cel shading; sci-fi anime mood; deep space blue with golden light accents.
SUBJECT: a space station orbit ring arcing through the frame, a single golden beam of light running along the track and flaring at the vanishing point, distant stars and a planet limb below, thin orbiting debris silhouettes in the near foreground.
COMPOSITION: vertical 3:4 card; the ring arc sweeps from lower left toward the upper right; golden beam is the brightest element; top 15% kept free of critical detail for overlaid UI text.
OUTPUT: 240 x 320 px, 3:4; NO text, NO numbers, NO card border, NO star icons, NO watermark, NO logo, NO frame.
NEGATIVE: text, letters, numbers, logo, watermark, signature, card border, star rating, UI overlay, photorealistic photo, lens-flare wash, spaceship cockpit view, cluttered composition.
```

#### `lc_in_the_night.webp` — 于夜色中（深蓝夜色与蝴蝶/镰刃光影）

```text
STYLE: 2D cel-shaded light-cone card illustration; bold ink outline; two-tone cel shading; gothic anime mood; deep indigo night palette with pale silver highlights.
SUBJECT: a curved scythe blade sweeping across deep blue night, a few pale butterflies catching the moonlight in the blade's trail, thin blade-light arcs reflecting off a wet stone surface, dark sky behind.
COMPOSITION: vertical 3:4 card; blade arc enters from the upper right and exits lower left; butterflies scattered as accents, not a swarm; top 15% kept free of critical detail for overlaid UI text.
OUTPUT: 240 x 320 px, 3:4; NO text, NO numbers, NO card border, NO star icons, NO watermark, NO logo, NO frame.
NEGATIVE: text, letters, numbers, logo, watermark, signature, card border, star rating, UI overlay, photorealistic photo, 3D render, gore, blood, bright daylight, cluttered composition.
```

### 12. 技能图标 → `public/assets/core/icons/`

- 共 20 张：4 角色 × 5 槽位，一张 5 × 4 表出图，我切成 128 × 128
- 技能名取自 `src/data/game_config.json` 的 `party_characters[].skills`，已按下表排好
- 表布局固定为**行 = 角色、列 = 槽位 1–5**，行序 开拓者 / 三月七 / 丹恒 / 娜塔莎

#### 12.1 主方案：一张图 20 格

```text
STYLE: 2D game skill icon set on one sheet; bold dark ink outline with uniform 4 px contour on every icon; cel-shaded two-tone rendering; one dominant light source from the upper left on every icon; crisp readable silhouettes at 48 px.

LAYOUT: one flat sheet, 5 columns by 4 rows, twenty equal square cells, uniform gutter of about 8 percent of one cell between cells, no divider lines, no grid lines, no frames, no labels anywhere on the sheet. The entire sheet background is flat dark slate #1E232C, identical in every cell.

ELEMENT PALETTE: row 1 warm amber-gray (physical); row 2 cyan-white (ice); row 3 jade teal (wind); row 4 soft healer green (physical support). Keep each row's hue consistent, do not mix rows.

MOTIFS, reading order left to right, top to bottom:
Row 1, physical, star-iron bat:
  cell 1: a star-iron baseball bat mid-swing, crescent impact arc with a few gold sparks
  cell 2: the bat slamming a cracked ground plate, a fan of blast shockwave rings
  cell 3: a shoulder-first charge into combat, a hexagonal shield rune flaring behind the shoulder plate
  cell 4: a heavy overhead bat strike, three dizzy stars popping above the impact, cracked plate beneath
  cell 5: a constellation collapsing into the bat head, gold starburst core with orbiting star dust
Row 2, ice, bow:
  cell 1: a single ice arrowhead with frost crystals forming at the tip, cold vapor curling off
  cell 2: a heart-shaped ice crystal inside a round snowflake shield, taunt ripple rings behind it
  cell 3: a hexagonal ice crystal barrier enclosing a stylized bow outline, frost sheen on the facets
  cell 4: a circular frost rune cracking open, jagged ice spikes bursting upward
  cell 5: a diagonal rain of ice arrows, frozen cracks and drifting snow in the air
Row 3, wind, spear:
  cell 1: a single spear thrust with wind-cut streaks trailing along the shaft
  cell 2: three rapid spear thrusts layered as afterimages, wind arcs falling like rain
  cell 3: the spear held vertical, wind spiraling upward around the shaft, focus rings tightening inward
  cell 4: a spearhead piercing an armor plate, cracks flashing outward from the point
  cell 5: a spear pillar rising through cloud wisps, a slender jade wind dragon coiling around it
Row 4, healer green, staff:
  cell 1: a crescent of pale green light sweeping from a staff head with a small cross emblem
  cell 2: a glowing green medical cross radiating soft healing light
  cell 3: a rolled field bandage unspooling, green light scattering dark wisps away
  cell 4: a small smoke canister bursting open, pale mist and downward pressure arrows
  cell 5: a rising column of green light with petals blooming around a cross

CELL COMPOSITION: exactly one emblem per cell, centered, occupying about 78 percent of the cell, symmetric visual weight, nothing touching or crossing the cell edges, no emblem bleeding into a neighbouring cell.

OUTPUT: 2560 x 2048 px, 5:4 landscape sheet, cells 512 x 512 px each; flat #1E232C background; NO text, NO letters, NO numbers, NO watermark, NO logo, NO borders, NO grid lines, NO 3D bevel, NO drop shadow spilling outside an emblem.

NEGATIVE: text, letters, numbers, labels, logo, watermark, signature, grid lines, divider lines, cell borders, inconsistent icon size, mixed art styles across cells, photorealistic photo, 3D render, character portraits, white background, gradient background, more or fewer than twenty icons, icons straddling cell edges.
```

切图时按 512 × 512 逐格裁，缩到 128 × 128，金边由程序统一加——所以上面要的是"无边框、无分隔线"，边框由代码补，20 张才不会粗细不一。

#### 单元格对照表

| 行 | 列 | 文件名 | 技能 | 类型 / 效果 | 母题 |
| :-- | :-- | :-- | :-- | :-- | :-- |
| 1 | 1 | `skill_trailblazer_1.png` | 全胜再见 | 普攻 / 物理单体 | 球棒横扫月牙冲击 |
| 1 | 2 | `skill_trailblazer_2.png` | 安息全垒打 | 战技 / 物理扩散 | 砸裂地板的扇形冲击 |
| 1 | 3 | `skill_trailblazer_3.png` | 前锋冲撞 | 战技 / 单体 + 自身护盾 | 肩甲突进 + 护盾符文 |
| 1 | 4 | `skill_trailblazer_4.png` | 重击挥棒 | 战技 / 单体 + 35% 眩晕 | 抡棒重击 + 眩晕星 |
| 1 | 5 | `skill_trailblazer_5.png` | 星尘王牌 | 终结技 / 物理单体 | 星群坍缩成爆星 |
| 2 | 1 | `skill_march7th_1.png` | 极寒的弓矢 | 普攻 / 冰单体 | 冰箭凝霜 |
| 2 | 2 | `skill_march7th_2.png` | 可爱即是正义 | 战技 / 护盾 + 嘲讽 | 心形冰晶护盾 |
| 2 | 3 | `skill_march7th_3.png` | 冰晶护体 | 战技 / 护盾 + 减伤 | 六角冰罩 |
| 2 | 4 | `skill_march7th_4.png` | 冰霜陷阱 | 战技 / 冰 + 减速 | 符文爆冰刺 |
| 2 | 5 | `skill_march7th_5.png` | 冰刻箭雨之时 | 终结技 / 冰 + 冻结 | 冰箭雨 |
| 3 | 1 | `skill_danheng_1.png` | 云骑枪术·朔风 | 普攻 / 风单体 | 单枪突刺带风切 |
| 3 | 2 | `skill_danheng_2.png` | 云骑枪术·疾雨 | 战技 / 风 + 减速 | 枪影如雨 |
| 3 | 3 | `skill_danheng_3.png` | 云骑枪术·蓄势 | 战技 / 暴伤提升 | 竖枪聚风 |
| 3 | 4 | `skill_danheng_4.png` | 破敌锋芒 | 战技 / 风单体 | 枪尖破甲裂光 |
| 3 | 5 | `skill_danheng_5.png` | 洞天幻化，长梦一觉 | 终结技 / 风单体 | 枪柱 + 风龙 |
| 4 | 1 | `skill_natasha_1.png` | 仁慈的背面 | 普攻 / 物理单体 | 杖头新月绿光 |
| 4 | 2 | `skill_natasha_2.png` | 爱，救护与抉择 | 战技 / 治疗 | 治疗十字光束 |
| 4 | 3 | `skill_natasha_3.png` | 战地急救 | 战技 / 净化 + 治疗 | 绷带驱散暗雾 |
| 4 | 4 | `skill_natasha_4.png` | 镇静榴弹 | 战技 / 物理 + 降攻 | 烟雾罐 + 下压箭头 |
| 4 | 5 | `skill_natasha_5.png` | 新生之礼 | 终结技 / 治疗 | 绿色光柱绽放 |

#### 12.2 备选：一行五格出四张

整表最大的风险是母题串位（第 3–5 格跑到隔壁技能上），模型hold不住 20 格时改用行条：4 张 5:1 长图，每张只放一个角色的 5 个技能，切图同样按格裁。下面这条是开拓者那行，另外三行把 `Row 1` 的五句换成对照表中对应角色的母题。

```text
STYLE: 2D game skill icon set on one horizontal strip; bold dark ink outline with uniform 4 px contour on every icon; cel-shaded two-tone rendering; one dominant light source from the upper left on every icon; crisp readable silhouettes at 48 px.

LAYOUT: one flat strip, 5 equal square cells in a single row, uniform gutter of about 8 percent of one cell, no divider lines, no cell borders, no labels. Background flat dark slate #1E232C across the whole strip.

ELEMENT PALETTE: warm amber-gray (physical).

MOTIFS, left to right:
  cell 1: a star-iron baseball bat mid-swing, crescent impact arc with a few gold sparks
  cell 2: the bat slamming a cracked ground plate, a fan of blast shockwave rings
  cell 3: a shoulder-first charge into combat, a hexagonal shield rune flaring behind the shoulder plate
  cell 4: a heavy overhead bat strike, three dizzy stars popping above the impact, cracked plate beneath
  cell 5: a constellation collapsing into the bat head, gold starburst core with orbiting star dust

CELL COMPOSITION: exactly one emblem per cell, centered, occupying about 78 percent of the cell, nothing touching or crossing the cell edges.

OUTPUT: 2560 x 512 px, 5:1 strip, cells 512 x 512 px; flat #1E232C background; NO text, NO letters, NO numbers, NO watermark, NO borders, NO grid lines, NO 3D bevel.

NEGATIVE: text, letters, numbers, labels, logo, watermark, signature, grid lines, divider lines, cell borders, inconsistent icon size, photorealistic photo, 3D render, character portraits, white background, more or fewer than five icons, icons straddling cell edges.
```

#### 12.3 最后备选：单张出图

一行都串位时退回单张。下面的 `SUBJECT` 已填好三月七终结技作示例，其余 19 张照对照表的母题替换这一句即可。

```text
STYLE: 2D square game skill icon; bold dark ink outline with uniform 4 px contour; cel-shaded two-tone rendering; one dominant light source from upper left; flat dark slate background #1E232C; silhouette crisp and readable at 48 px.

SUBJECT: a diagonal rain of ice arrows, frozen cracks and drifting snow in the air, cyan-white palette.

FRAME: single centered emblem, occupies about 78 percent of the square canvas, symmetric visual weight, nothing touching the outer edge.

OUTPUT: 512 x 512 px, 1:1; flat #1E232C background; NO text, NO letters, NO numbers, NO watermark, NO logo, NO border, NO drop shadow outside the emblem.

NEGATIVE: text, letters, numbers, logo, watermark, signature, photorealistic photo, 3D render, multiple icons, character portrait, white background, gradient background, border or frame inside the canvas edge.
```

---

## 附：生成后落盘

| 资产 | 目录 | 需要加进 `manifest.json` 的 key |
| :-- | :-- | :-- |
| 1–8 敌人 / Boss | `public/assets/stages/` | 按所属关卡组新增，如 `enemy_silvermane_soldier` |
| 9 背景 | `public/assets/stages/` | 替换或新增所属组的 `bg_*` 条目 |
| 10 结局 | `public/assets/stages/` | `ending_belobog_dawn` |
| 11 光锥 | `public/assets/core/lc/` | 视光锥数据表是否按 id 拼路径决定，若拼则无需登记 |
| 12 图标 | `public/assets/core/icons/` | 同上，按 `skill_<char>_<n>` 拼路径 |

绿幕底图放进目录后告诉我：立绘和图标我批量抠成透明 PNG 并裁到目标高度，技能图标按格切 20 张、统一加金边，再把 key 同步进 `manifest.json`。
