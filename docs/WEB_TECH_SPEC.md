# 《星穹暗影：寒潮远征》Web / H5 技术规范 (Web Tech Spec)

> **适用范围**：本项目（Phaser 3 + Vite + TypeScript）**横屏（Landscape-only）** Web / H5 版本。
> **文档用途**：约定本项目在**全屏适配、横屏动态分辨率、高 DPR 渲染、安全区、方向拦截、PWA 与按需加载、移动端生命周期、工程架构、存档与美术资产管线**等方面的技术要求。玩法规则以 [GDD.md](./GDD.md) 为准；新增技术要求请追加到对应章节，并在文末「变更记录」中登记。
> **来源**：基于《Top-Gun 1918》已验证的移动端 Web 实践（原为竖屏通用模板），v2.0 起改写为本项目横屏专用版。

---

## 1. 视口与全屏锁定 (Viewport & Full-Bleed)

### 1.1 HTML Meta 要求
必须在 `index.html` 中配置以下 `<meta>`：
- `viewport`：`width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover`
  - 禁止双指缩放，启用 `viewport-fit=cover` 以铺满刘海屏 / 灵动岛区域（横屏时位于左右两侧）。
- `color-scheme`：`dark`
- `theme-color`：`#2B303A`（与 GDD 界面主底色、`--bg-chrome` 一致），使 iOS Safari / Android Chrome 状态栏与底栏边缘与页面底色无缝融合。
- WebApp 全屏标识：
  - `mobile-web-app-capable="yes"`
  - `apple-mobile-web-app-capable="yes"`
  - `apple-mobile-web-app-status-bar-style="black-translucent"`

### 1.2 CSS 视口高度与手势锁死
为解决移动端浏览器（Chrome / Safari）地址栏收起与展开导致的 `100vh` 跳动、露白边及误触滚动问题：
1. **三层渐进高度**：`html, body, #game-container` 依次声明：
   ```css
   height: 100vh;
   height: 100dvh;
   height: var(--vvh);
   ```
   其中 `--vvh` 由 JS 实时同步为 `Math.round(window.visualViewport?.height || window.innerHeight) + 'px'`。
2. **容器居中与溢出裁剪**：`#game-container` 使用 `position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; overflow: hidden; background: var(--bg-chrome);`。
3. **禁用浏览器默认手势**：
   - `overflow: hidden;`
   - `overscroll-behavior: none;`（禁止下拉刷新与橡皮筋回弹）
   - `touch-action: none;`（`html, body, canvas` 均需设置）
   - `user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent;`
   - 额外屏蔽 `contextmenu` 事件，防止触屏长按（技能详情浮窗）时弹出系统菜单。
4. **Canvas 对齐**：`canvas { display: block; margin: 0 !important; touch-action: none; }`，配合 Phaser `autoCenter: Phaser.Scale.NO_CENTER`，由 CSS Flexbox 统一居中，避免 Phaser 内联 margin 与全屏布局冲突。
5. **全局底色变量**：`:root { --bg-chrome: #2B303A; }`。

---

## 2. 分辨率与动态比例适配 (Resolution & Responsive Aspect)

### 2.1 逻辑坐标系与动态宽度策略
- **基准逻辑分辨率**：`BASE_GAME_WIDTH = 960`，`GAME_HEIGHT = 540`（16:9），**逻辑高度恒定为 540**。
- **动态宽度扩展 (`computeResponsiveWidth`)**，其中 `aspect = 视口宽 / 视口高`：
  - **超宽屏手机横屏**（19.5:9 / 20:9 / 21:9，即 `aspect > 960 / 540`）：逻辑宽度扩展至 `Math.min(1440, Math.max(960, Math.round(540 * aspect)))`，实现**左右零黑边全屏铺满**。
  - **标准 16:9、4:3 平板、折叠屏近方形内屏、方屏窗口**（`aspect <= 960 / 540`）：逻辑宽度锁定 `960`，画面垂直居中，上下以 `--bg-chrome` 底色留边。
- 业务层通过 `getGameWidth()` 读取当前逻辑宽度，**禁止**在场景中硬编码 `960`。

### 2.2 布局锚点规范
- **中央战斗舞台**：以 `getGameWidth() / 2` 为中心布局，我方 4 人与敌方 4 格的相对间距固定（按 960 宽设计），超宽屏多出的宽度只用于两侧留白与背景延展。
- **边缘 HUD**（顶部状态栏左右区、底部控制台左区/右区小地图）：分别锚定到 `safe.left` 与 `getGameWidth() - safe.right`。
- **底部技能栏中区**：水平居中锚定；按钮最小可点击区域为 **`64 × 64` 逻辑像素**（在约 390pt 高的横屏手机上约合 46pt，满足 ≥ 44pt 的触控要求）。
- 背景图按 `1440 × 540`（或更高倍率母版）制作，保证最宽情况下不露边。

### 2.3 视口变化响应 (`resize` / `orientationchange` / `visualViewport.resize`)
1. 监听 `window.resize`、`window.orientationchange` 与 `window.visualViewport?.resize`，并在首屏挂载后延迟 `150ms` 补触发一次，确保移动端地址栏初始测量完成。
2. 当逻辑宽度变化量 `>= 2px` 时：
   - **必须**调用 `game.scale.setGameSize(nextW, GAME_HEIGHT)`（而非 `resize`），确保 `Phaser.Scale.FIT` 正确更新 `displaySize.aspectRatio`。
   - 广播内部事件 `game:viewportResized`，通知当前活跃场景（`BattleScene`、`HudScene`、`MenuScene` 等）重新执行 `setupLogicalCamera` 与边缘 UI 锚点重排。
3. 若宽度未变化，调用 `game.scale.refresh()` 刷新缩放。

---

## 3. 高 DPR 混合渲染与文字锐度 (Hybrid High-DPR & Crisp UI)

为兼顾**高分屏 UI 文字清晰度**、**手绘素材锐度**与**移动端 GPU 功耗控制**，采用以下分层倍率策略（见 `src/config/render.ts`）：

| 层级 | 倍率规则 | 目的 |
| :--- | :--- | :--- |
| **WebGL Canvas 物理缓冲** | `RENDER_DPR = Math.min(window.devicePixelRatio || 1, 2)` | 最高 2x（如 `1920×1080+`），保证 Retina 清晰度，同时避免 3x 机型 GPU 过热与填充率瓶颈。 |
| **UI 文字光栅化** | `UI_TEXT_RESOLUTION = Math.min(window.devicePixelRatio || 1, 3)` | 最高 3x，保证小字号 HUD、伤害飘字与中文字符在旗舰机上边缘锐利。 |
| **外部高清美术资源** | `2x` 高清母版 + `manifest.json` 配置 `LINEAR` 过滤 | 本项目为手绘 Q 版风格，统一使用 `LINEAR`；结合 `BootScene` 归一化加载。 |

### 3.1 相机与坐标规范
- **Phaser 全局配置**：`pixelArt: false`, `antialias: true`, `roundPixels: true`。
- **相机统一封装 (`setupLogicalCamera`)**：
  - `cam.setZoom(RENDER_DPR)`
  - `cam.centerOn(getGameWidth() / 2, GAME_HEIGHT / 2)`
  - `cam.roundPixels = true`
  - 业务层与场景层始终使用 `[0..getGameWidth()] × [0..540]` 逻辑坐标。
- **输入坐标转换 (`toLogicalPoint`)**：指针坐标统一除以 `RENDER_DPR` 映射回逻辑坐标系。
- **文字创建 (`createCrispText`)**：坐标 `Math.round()` 对齐整数像素，强制注入 `resolution: UI_TEXT_RESOLUTION`，并将纹理过滤设为 `FilterMode.LINEAR`。
- **Web 字体兜底 (`waitForFontsReady`)**：等待 `document.fonts.load(...)` 与 `document.fonts.ready`，但设置 `1800ms` 超时保护，确保弱网或离线环境不阻塞启动。中文字体需子集化（仅包含游戏内用字），控制体积。

---

## 4. 安全区适配 (Safe Area Insets)

1. **CSS 变量暴露**：在 `:root` 中定义：
   ```css
   --sat: env(safe-area-inset-top, 0px);
   --sab: env(safe-area-inset-bottom, 0px);
   --sal: env(safe-area-inset-left, 0px);
   --sar: env(safe-area-inset-right, 0px);
   ```
2. **逻辑像素换算 (`getSafeAreaInsets`)**：通过 `getComputedStyle(document.documentElement)` 读取 `--sat/--sab/--sal/--sar`，按 `canvas.clientWidth / getGameWidth()` 与 `canvas.clientHeight / GAME_HEIGHT` 换算为逻辑像素。
3. **横屏 UI 避让原则**：
   - 横屏下灵动岛 / 刘海位于**左右两侧**（`safe.left` / `safe.right`），Home 指示条位于**底部**（`safe.bottom`）。
   - 顶部状态栏左右元素、底部控制台左区（角色面板）与右区（小地图）必须基于 `safe.left` 与 `getGameWidth() - safe.right` 偏移。
   - 所有贴底交互控件（技能栏、辅助按钮）必须基于 `GAME_HEIGHT - safe.bottom` 偏移。

---

## 5. 横屏方向策略与折叠屏兼容 (Landscape-only Orientation Policy)

统一遵循“仅拦截错误握持方向（手机竖屏），显式放行折叠屏近方形内屏、平板与 PC 桌面端”的原则。

- **Manifest**：`manifest.webmanifest` 配置 `"orientation": "landscape"`。
  - 注意：iOS Safari / 主屏 Web App **忽略** manifest 的 `orientation`；Android 仅在全屏/已安装模式下支持 `screen.orientation.lock('landscape')`。因此**竖屏拦截层是唯一可靠手段**，`orientation.lock` 仅作为 Android 上的可选增强（调用失败需静默忽略）。
- **竖屏拦截 (`#portrait-blocker`)**：
  - 仅针对**手机竖屏**触发：
    ```css
    @media (pointer: coarse) and (max-aspect-ratio: 3/4) and (max-width: 540px)
    ```
  - **显式放行场景**：
    - 折叠屏展开后的近方形内屏（`width > 540px` 或 `aspect-ratio > 3/4`）→ 横屏画面居中显示，上下留边。
    - 平板竖持（`width > 540px`）→ 横屏画面居中显示，上下留边。
    - PC 桌面端（`pointer: fine`）→ 横屏画面居中显示。
  - **状态联动**：当视口触发竖屏拦截条件时，立即派发 `game:forcePause` 自动暂停游戏；提示文案（“请将设备横置”）随 `syncDomLocale()` 自动适配中英文。

---

## 6. PWA、异步资源加载与流量优化 (PWA & Async Assets)

1. **Web App Manifest (`public/manifest.webmanifest`)**：
   - `display: "standalone"`、`orientation: "landscape"`
   - `start_url: "./"`、`scope: "./"`（使用相对路径以兼容子目录部署）
   - `background_color` 与 `theme_color` 均为 `#2B303A`（与 `--bg-chrome` 一致）
   - 提供 `purpose: "any maskable"` 的矢量图标（`./icon.svg`）
2. **异步按需加载与移动端流量保护**：
   - **首包精简**：`BootScene` 仅预加载核心代码、字体、通用 UI 图集与我方 4 人基础资产（清单见 GDD 6.2 B）。
   - **分关卡懒加载**：各关卡背景、敌人/Boss 立绘、结局插画、音频在 `manifest.json` 中按 `stage-1-1 … stage-1-4` 分组，进入关卡时由 `AssetLoader` 异步拉取（带进度条）；离开关卡后释放非复用纹理（`textures.remove`）。
   - **按需运行时缓存**：Vite PWA Workbox 仅预缓存核心外壳（`js, css, html, svg, webmanifest` 与轻量基础图集），关卡重型图片/音频采用 `CacheFirst` 运行时缓存并设置容量上限（如 `maxEntries: 60`、`maxAgeSeconds: 30 天`），不预下载未访问关卡的资源。
3. **离线策略**：
   - 已访问过的关卡资源离线可用；**未缓存的关卡在离线时**，选关界面显示“需联网下载”标记，点击后提示而非进入黑屏加载。
   - `AssetLoader` 对单个资源加载失败做 1 次重试，仍失败则返回选关界面并提示，不得卡死在加载页。
4. **Vite PWA 插件 (`vite.config.ts`)**：
   - `base: './'`
   - `VitePWA({ registerType: 'autoUpdate', manifest: false, workbox: { ... } })`
   - Workbox 配置：`skipWaiting: true`、`clientsClaim: true`、`cleanupOutdatedCaches: true`、`maximumFileSizeToCacheInBytes: 3 * 1024 * 1024`。
5. **无感更新重载**：在 `src/main.ts` 监听 `navigator.serviceWorker` 的 `controllerchange` 事件（加 `swReloading` 防重入锁）。**战斗进行中不立即重载**，而是标记待更新，在返回主界面/选关界面时再执行 `window.location.reload()`，避免打断战斗。

---

## 7. 移动端生命周期、WebGL 恢复与音频解锁

1. **WebGL 上下文丢失保护**：监听 `canvas` 的 `webglcontextlost` 事件，调用 `ev.preventDefault()` 并派发 `game:forcePause`；`webglcontextrestored` 后重新加载当前场景纹理。
2. **切后台自动暂停**：监听 `document` 的 `visibilitychange`（`document.hidden`）与 `window.blur`，切后台或来电时进入暂停态，并触发一次存档写入（见第 10 节）。
3. **暂停语义**：战斗逻辑为纯回合制、无实时计时器，暂停只需冻结表现层（tween、动画、音频）与输入；恢复后从当前回合状态继续。
4. **iOS Safari 音频解锁与节流**：
   - 在首次 `pointerdown` 时调用 `audioManager.unlock()` 创建或 `resume()` `AudioContext`。
   - 高频音效（如群体伤害多段命中、连续飘字）必须做冷却节流（`40ms~60ms`），防止移动浏览器 WebAudio 破音或卡顿。

---

## 8. 工程构建与调试规范 (Build & Debug)

- **构建目标**：`build.target: 'es2020'`，核心引擎独立分包（`manualChunks: { phaser: ['phaser'] }`）。
- **局域网真机调试**：`server.host: true`（`vite --host`），方便手机与开发机同局域网直连测试触控与全屏表现。
- **测试**：使用 Vitest 运行战斗核心与养成/经济逻辑的单元测试；CI 中执行 `tsc --noEmit` + `vitest run`。
- **调试遥测与业务测试 (`DevMenu`)**：支持通过 URL 参数（`?dev=1`）或隐藏手势唤出，除实时展示 `FPS`、`Frame Time (ms)`、`DPR`、`RENDER_DPR`、`UI_TEXT_RESOLUTION`、逻辑/物理画布尺寸、安全区数值与 `visualViewport` 尺寸外，挂载 GDD 第七章定义的业务调试模块（掉率调节、预设装备、关卡解锁与节点跳转、固定随机种子、战斗模拟器）。

---

## 9. 工程架构：战斗逻辑与表现分离

### 9.1 目录建议
```text
src/
  core/            # 纯 TypeScript，禁止 import phaser
    battle/        # 回合/先攻、站位与位移、技能结算、状态、AI、Boss 脚本
    progression/   # 等级、装备、升级消耗、抽卡、掉落
    rng.ts         # 可设定种子的随机数（如 mulberry32）
    config/        # game_config.json 的类型定义与 zod Schema
  scenes/          # Phaser 场景：Boot / Menu / StageSelect / Formation / CharacterDetail / Battle / Hud
  view/            # 战斗表现：单位精灵、飘字、镜头特写、HUD 组件
  services/        # AssetLoader、SaveService、AudioManager、DevMenu
  config/          # render.ts、layout.ts（逻辑分辨率、安全区）
```

### 9.2 约定
- **单向数据流**：`BattleScene` 只向战斗核心发送玩家指令（`useSkill` / `useFreeAction` / `queueUltimate` / `move` / `defend` / `retreat`），战斗核心返回**有序事件列表**（如 `TurnStarted`、`DamageDealt`、`UnitMoved`、`StatusApplied`、`ChargeBroken`、`UnitDied`），表现层按顺序播放动画。
- **终结技插队**：由战斗核心维护插队队列，在每个动作结算完成后检查并执行；表现层不得自行插入逻辑。
- **确定性**：所有随机（先攻骰、暴击、效果概率、伤害浮动、AI 选择、掉落）均通过注入的 `rng` 产生；相同种子与指令序列必须得到相同结果，便于复现 Bug 与运行模拟器。
- **Boss 机制**：以脚本钩子实现（`onBattleStart` / `onRoundStart` / `onTurnStart` / `onHpThreshold` / `onUnitDied`），在 `enemies[].script` 中按 ID 引用。
- **战斗模拟器**：复用 `core/battle`，以无界面方式批量对战，可在 Node（Vitest 或脚本）与 DevMenu 中运行。

---

## 10. 存档 (Save System)

- **存储介质**：使用 **IndexedDB**（可借助 `idb-keyval` 等轻量封装），不使用 `localStorage` 作为主存档。
  - 原因：iOS Safari 对未添加到主屏幕的网站，可能在 7 天无访问后清除脚本可写存储；IndexedDB 配合持久化申请更可靠，且容量更大。
- **持久化申请**：首次存档时调用 `navigator.storage.persist()`（失败可忽略）。
- **存档内容**：版本号、角色等级、背包（光锥/遗器/道具）、货币、抽卡保底计数、关卡进度与首通标记、设置项。**战斗中途不存档**（关卡内进度仅保存“当前关卡与节点 + HP”，中途退出视为撤退）。
- **写入时机**：结算、养成操作、抽卡后立即写入；切后台时补写一次。
- **版本迁移**：存档带 `schemaVersion`，加载时按版本顺序执行迁移函数。
- **导出 / 导入**：设置界面提供存档导出（JSON 文件下载 / 复制 Base64 文本）与导入，导入前做 Schema 校验。

---

## 11. 美术资产管线 (Art Pipeline)

- **交付格式**：透明背景 PNG（RGBA），按 2x 母版交付（例如战斗立绘逻辑高度约 160px → 交付 320px 高）。
- **打包**：使用 TexturePacker / free-tex-packer 打包为 Phaser 支持的 JSON Hash 图集；单张图集不超过 `2048 × 2048`，按“首包通用 / 我方角色 / 各关卡敌人”分组，与第 6 节的加载分组一致。
- **背景图**：单独加载，不进图集；使用 WebP（提供 PNG 回退）压缩，宽度覆盖 `1440` 逻辑像素的 2x。
- **命名规范**：`char_<id>_battle`、`char_<id>_closeup`、`char_<id>_portrait`、`skill_<char>_<slot>`、`enemy_<id>`、`icon_status_<id>`、`bg_<stage>`，与 `game_config.json` 中的 ID 保持一致。
- 历史白底资产需重新导出为透明 PNG 后再接入。

---

## 12. 验收检查清单 (Checklist)

新版本接入或发版前需逐项确认：
- [ ] iOS Safari / Android Chrome 横屏下地址栏展开与收起时，画布无白边、无裁剪、底部技能栏不遮挡。
- [ ] 全面屏横屏（20:9 / 21:9）左右无黑边；16:9 / 4:3 / 折叠屏内屏 / PC 端上下等距留边居中，HUD 锚点正确。
- [ ] 刘海屏 / 灵动岛（左右 `safe.left` / `safe.right`）与底部 Home 条不遮挡任何 HUD 或可点击按钮。
- [ ] 手机竖持弹出旋转提示并自动暂停；平板、PC 与折叠屏内屏不被误拦截。
- [ ] 1x / 2x / 3x 设备下文字边缘锐利，手绘素材无糊边、无白边。
- [ ] 横屏手机上底部按钮触控区 ≥ 44pt，长按详情浮窗与短按选择互不误触，长按不弹系统菜单。
- [ ] 首次点击正常解锁声音；切后台、锁屏、WebGL 上下文丢失均能自动暂停并可恢复。
- [ ] PWA 可“添加到主屏幕”以独立全屏模式启动，离线可打开主界面与已缓存关卡；未缓存关卡离线时给出提示；版本更新不打断战斗。
- [ ] 重型关卡资源按需异步加载，首屏不预下载未游玩关卡；加载失败可回退到选关界面。
- [ ] 存档写入 IndexedDB，导出/导入可用，清除站点数据前可通过导出备份。
- [ ] 战斗核心单元测试全部通过；相同种子与指令序列结果一致。

---

## 13. 扩展要求与变更记录 (Changelog)

> 后续新增的 Web 技术要求（如：手柄/Gamepad 适配、高刷屏 120Hz 帧率锁定策略、弱网资源分包加载等）请直接按条目追加在此处，并同步更新上方对应章节。

- **v2.0 (2026-12-10)**：改写为本项目横屏专用版：删除竖屏模板内容（540×960 动态高度、横屏拦截、portrait manifest），逻辑坐标统一为 `[0..getGameWidth()] × [0..540]`；`theme-color` / `--bg-chrome` 改为 `#2B303A`；新增横屏 HUD 锚点与触控尺寸规范、iOS/Android 方向锁定限制说明、离线策略、战斗中延迟 SW 重载、暂停语义；新增第 9 节工程架构（战斗逻辑与表现分离、确定性随机）、第 10 节 IndexedDB 存档、第 11 节透明 PNG 美术资产管线，并扩充验收清单。
- **v1.2 (2026-12-10)**：在「6. PWA、异步资源加载与流量优化」中明确首包精简与分关卡异步懒加载（Workbox 仅预缓存核心外壳，重型资源按需缓存），并在「8. 工程构建与调试规范」中扩展 `DevMenu` 对游戏业务调试（掉率/预设装备）的支持。
- **v1.1 (2026-12-10)**：在「5. 横竖屏策略与折叠屏兼容」中补充「5.2 横屏形态策略 (Landscape-first)」，明确横屏基准分辨率（960×540）与超宽屏动态扩展、手机竖屏拦截条件（`#portrait-blocker`）、折叠屏/PC 放行及左右侧安全区避让规范。
- **v1.0 (2026-12-10)**：基于《Top-Gun 1918》已验证的移动端 Web 实践整理成基线规范，涵盖全屏视口、动态分辨率（540×960~1440）、高 DPR 混合渲染、安全区、横竖屏与折叠屏策略、PWA 自动更新及移动端生命周期。
