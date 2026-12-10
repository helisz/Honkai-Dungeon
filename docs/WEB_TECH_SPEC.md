# Web / H5 移动端游戏技术规范 (Web Tech Spec)

> **适用范围**：基于 Phaser 3 + Vite + TypeScript 的竖屏（及可扩展）Web / H5 游戏项目。
> **文档用途**：沉淀本项目在**全屏适配、动态分辨率、高 DPR 渲染、安全区、横竖屏策略、PWA 离线化与移动端生命周期**等方面的标准技术要求，作为后续项目可直接复用的基线规范。后续有新需求时，直接在本规范对应章节或文末「扩展要求」中追加即可。

---

## 1. 视口与全屏锁定 (Viewport & Full-Bleed)

### 1.1 HTML Meta 要求
必须在 `index.html` 中配置以下 `<meta>`：
- `viewport`：`width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover`
  - 禁止双指缩放，启用 `viewport-fit=cover` 以铺满刘海屏 / 灵动岛区域。
- `color-scheme`：`dark`
- `theme-color`：同时提供深色/浅色/默认回退（例如 `#141210` / `#1d1915`），使 iOS Safari / Android Chrome 状态栏与底栏边缘与页面底色无缝融合。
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
2. **容器居中与溢出裁剪**：`#game-container` 使用 `position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; overflow: hidden;`。
3. **禁用浏览器默认手势**：
   - `overflow: hidden;`
   - `overscroll-behavior: none;`（禁止下拉刷新与橡皮筋回弹）
   - `touch-action: none;`（`html, body, canvas` 均需设置）
   - `user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent;`
4. **Canvas 对齐**：`canvas { display: block; margin: 0 !important; touch-action: none; }`，配合 Phaser `autoCenter: Phaser.Scale.NO_CENTER`，由 CSS Flexbox 统一居中，避免 Phaser 内联 margin 与全屏布局冲突。

---

## 2. 分辨率与动态比例适配 (Resolution & Responsive Aspect)

### 2.1 逻辑坐标系与动态高度策略
- **基准逻辑分辨率**：`GAME_WIDTH = 540`，`BASE_GAME_HEIGHT = 960`（9:16）。
- **动态高度扩展 (`computeResponsiveHeight`)**：
  - **全面屏竖屏手机**（如 19.5:9 / 20:9 / 21:9 / 22:9，即 `aspect < 540 / 960`）：保持逻辑宽度 `540` 不变，逻辑高度动态扩展至 `Math.min(1440, Math.max(960, Math.round(540 / aspect)))`，严格匹配 `visualViewport` 宽高比，实现**上下零黑边全屏铺满**。
  - **标准 9:16、折叠屏近方形内屏或 PC 宽屏**（`aspect >= 540 / 960`）：逻辑高度锁定为 `960`，画面水平居中，两侧以统一的 `--bg-chrome` 底色填充。

### 2.2 视口变化响应 (`resize` / `orientationchange` / `visualViewport.resize`)
1. 监听 `window.resize`、`window.orientationchange` 与 `window.visualViewport?.resize`，并在首屏挂载后延迟 `150ms` 补触发一次，确保移动端地址栏初始测量完成。
2. 当逻辑高度变化量 `>= 2px` 时：
   - **必须**调用 `game.scale.setGameSize(nextW, nextH)`（而非 `resize`），确保 `Phaser.Scale.FIT` 正确更新 `displaySize.aspectRatio`。
   - 广播内部事件 `game:viewportResized`，通知当前活跃场景（`GameScene`、`HudScene`、`MenuScene` 等）重新执行 `setupLogicalCamera` 与底部/边缘 UI 锚点重排。
3. 若高度未变化，调用 `game.scale.refresh()` 刷新缩放。

---

## 3. 高 DPR 混合渲染与文字锐度 (Hybrid High-DPR & Crisp UI)

为兼顾**高分屏 UI 文字清晰度**、**像素/手绘素材锐度**与**移动端 GPU 功耗控制**，采用以下分层倍率策略（见 `src/config/render.ts`）：

| 层级 | 倍率规则 | 目的 |
| :--- | :--- | :--- |
| **WebGL Canvas 物理缓冲** | `RENDER_DPR = Math.min(window.devicePixelRatio || 1, 2)` | 最高 2x（如 `1080×1920+`），保证 Retina 清晰度，同时避免 3x 机型 GPU 过热与填充率瓶颈。 |
| **UI 文字光栅化** | `UI_TEXT_RESOLUTION = Math.min(window.devicePixelRatio || 1, 3)` | 最高 3x，保证小字号 HUD 与中文字符在旗舰机上边缘锐利。 |
| **外部高清美术资源** | 支持 `4x` 高清母版 + `manifest.json` 配置 `LINEAR` / `NEAREST` | 结合 `BootScene` 归一化加载，不改业务代码即可热切换像素风或手绘风过滤模式。 |

### 3.1 相机与坐标规范
- **Phaser 全局配置**：`pixelArt: false`, `antialias: true`, `roundPixels: true`（避免全局 `pixelArt: true` 误伤文字抗锯齿）。
- **相机统一封装 (`setupLogicalCamera`)**：
  - `cam.setZoom(RENDER_DPR)`
  - `cam.centerOn(GAME_WIDTH / 2, getGameHeight() / 2)`
  - `cam.roundPixels = true`
  - 业务层与场景层始终使用 `[0..540] × [0..getGameHeight()]` 逻辑坐标。
- **输入坐标转换 (`toLogicalPoint`)**：指针坐标统一除以 `RENDER_DPR` 映射回逻辑坐标系。
- **文字创建 (`createCrispText`)**：坐标 `Math.round()` 对齐整数像素，强制注入 `resolution: UI_TEXT_RESOLUTION`，并将纹理过滤设为 `FilterMode.LINEAR`。
- **Web 字体兜底 (`waitForFontsReady`)**：等待 `document.fonts.load(...)` 与 `document.fonts.ready`，但设置 `1800ms` 超时保护，确保弱网或离线环境不阻塞启动。

---

## 4. 安全区适配 (Safe Area Insets)

1. **CSS 变量暴露**：在 `:root` 中定义：
   ```css
   --sat: env(safe-area-inset-top, 0px);
   --sab: env(safe-area-inset-bottom, 0px);
   --sal: env(safe-area-inset-left, 0px);
   --sar: env(safe-area-inset-right, 0px);
   ```
2. **逻辑像素换算 (`getSafeAreaInsets`)**：通过 `getComputedStyle(document.documentElement)` 读取 `--sat/--sab/--sal/--sar`，按 `canvas.clientWidth / GAME_WIDTH` 与 `canvas.clientHeight / GAME_HEIGHT` 换算为逻辑像素。
3. **UI 避让原则**：所有贴顶 HUD（状态栏、分数、暂停键）必须基于 `safe.top` 偏移；所有贴底交互控件（技能钮、导航栏、版本信息）必须基于 `GAME_HEIGHT - safe.bottom` 偏移，避开灵动岛与底部 Home 指示条。

---

## 5. 横竖屏策略与折叠屏兼容 (Orientation & Foldable Policy)

项目立项时根据玩法选定**竖屏形态**或**横屏形态**，统一遵循“仅拦截错误握持方向，显式放行折叠屏近方形内屏与 PC 桌面端”的原则。

### 5.1 竖屏形态策略 (Portrait-first，本项目默认)
- **目标形态**：竖屏单手体验，`manifest.webmanifest` 配置 `"orientation": "portrait"`。
- **横屏拦截 (`#landscape-blocker`)**：
  - 仅针对**手机横屏**触发：
    ```css
    @media (pointer: coarse) and (min-aspect-ratio: 4/3) and (max-height: 540px)
    ```
  - **显式放行场景**：
    - 折叠屏展开后的近方形内屏（`height > 540px` 或 `aspect-ratio < 4/3`）-> 竖屏居中显示，两侧留边。
    - PC 桌面端（`pointer: fine`）-> 竖屏居中显示，两侧留边。
  - **状态联动**：当视口触发横屏拦截条件时，立即派发 `game:forcePause` 自动暂停游戏，防止后台空跑；提示文案随 `syncDomLocale()` 自动适配中英文。

### 5.2 横屏形态策略 (Landscape-first，适用于横版动作 / 策略 / 竞速项目)
- **目标形态**：横屏双手体验，`manifest.webmanifest` 配置 `"orientation": "landscape"`。
- **基准与动态宽屏适配**：
  - 基准逻辑分辨率锁定 `BASE_GAME_WIDTH = 960` × `GAME_HEIGHT = 540`（16:9）。
  - **超宽屏手机**（19.5:9 / 20:9 / 21:9，即 `aspect > 960 / 540`）：锁定逻辑高度 `540` 不变，逻辑宽度动态扩展至 `Math.min(1440, Math.max(960, Math.round(540 * aspect)))`，实现**左右零黑边全屏铺满**。
  - **折叠屏近方形内屏、4:3 平板或方屏窗口**（`aspect <= 960 / 540`）：逻辑宽度锁定 `960`，画面垂直居中，上下以 `--bg-chrome` 底色留边。
- **竖屏拦截 (`#portrait-blocker`)**：
  - 仅针对**手机竖屏**触发：
    ```css
    @media (pointer: coarse) and (max-aspect-ratio: 3/4) and (max-width: 540px)
    ```
  - **显式放行场景**：
    - 折叠屏展开后的近方形内屏（`width > 540px` 或 `aspect-ratio > 3/4`）-> 横屏居中显示，上下留边。
    - PC 桌面端（`pointer: fine`）-> 横屏居中显示。
  - **状态联动**：当视口触发竖屏拦截条件时，同样立即派发 `game:forcePause` 自动暂停游戏，并由 `syncDomLocale()` 同步提示文案。
- **横屏安全区避让**：横屏下灵动岛 / 刘海位于左右两侧（`safe.left` / `safe.right`），Home 指示条位于底部（`safe.bottom`）；虚拟摇杆、技能按钮与边缘 HUD 须基于 `safe.left`、`GAME_WIDTH - safe.right` 与 `GAME_HEIGHT - safe.bottom` 偏移。

---

## 6. PWA、异步资源加载与流量优化 (PWA & Async Assets)

1. **Web App Manifest (`public/manifest.webmanifest`)**：
   - `display: "standalone"`、`orientation: "portrait"`（横屏项目设为 `"landscape"`）
   - `start_url: "./"`、`scope: "./"`（使用相对路径以兼容子目录部署）
   - `background_color` 与 `theme_color` 与 `--bg-chrome` 一致
   - 提供 `purpose: "any maskable"` 的矢量图标（`./icon.svg`）
2. **异步按需加载与移动端流量保护**：
   - **首包精简**：`BootScene` 仅预加载核心代码、字体、通用 UI 与基础角色资产；各关卡背景、Boss 立绘、结局插画、音频等重型资源通过 `manifest.json` 分组标记，仅在进入对应关卡/场景时异步拉取（附带加载进度条），避免首屏偷跑移动端流量。
   - **按需运行时缓存**：Vite PWA Workbox 仅预缓存核心外壳（`js, css, html, svg, webmanifest` 与轻量基础图集），重型关卡图片/音频采用 `CacheFirst` / `StaleWhileRevalidate` 运行时按需缓存并设置容量上限，不预下载未访问章节的资源。
3. **Vite PWA 插件 (`vite.config.ts`)**：
   - `base: './'`
   - `VitePWA({ registerType: 'autoUpdate', manifest: false, workbox: { ... } })`
   - Workbox 配置：`skipWaiting: true`、`clientsClaim: true`、`cleanupOutdatedCaches: true`、`maximumFileSizeToCacheInBytes: 3 * 1024 * 1024`。
4. **无感更新重载**：在 `src/main.ts` 监听 `navigator.serviceWorker` 的 `controllerchange` 事件（加 `swReloading` 防重入锁），新版本接管后自动 `window.location.reload()`。

---

## 7. 移动端生命周期、WebGL 恢复与音频解锁

1. **WebGL 上下文丢失保护**：监听 `canvas` 的 `webglcontextlost` 事件，调用 `ev.preventDefault()` 并派发 `game:forcePause`。
2. **切后台自动暂停**：游戏主场景监听 `document` 的 `visibilitychange`（`document.hidden`）与 `window.blur`，切后台或来电时自动进入暂停态。
3. **iOS Safari 音频解锁与节流**：
   - 在首次 `pointerdown` 时调用 `audioManager.unlock()` 创建或 `resume()` `AudioContext`。
   - 高频音效（如连射、密集爆炸）必须做冷却节流（`40ms~60ms`），防止移动浏览器 WebAudio 破音或卡顿。

---

## 8. 工程构建与调试规范 (Build & Debug)

- **构建目标**：`build.target: 'es2020'`，核心引擎独立分包（`manualChunks: { phaser: ['phaser'] }`）。
- **局域网真机调试**：`server.host: true`（`vite --host`），方便手机与开发机同局域网直连测试触控与全屏表现。
- **调试遥测与业务测试 (`DevMenu`)**：支持通过 URL 参数（`?dev=1`）或隐藏手势唤出，除实时展示 `FPS`、`Frame Time (ms)`、`DPR`、`RENDER_DPR`、`UI_TEXT_RESOLUTION`、物理画布尺寸与 `visualViewport` 尺寸外，支持挂载业务调试模块（如掉率调节、预设装备一键装配、关卡解锁与战斗数值测试）。

---

## 9. 验收检查清单 (Checklist)

新项目接入或发版前需逐项确认：
- [ ] iOS Safari / Android Chrome 地址栏展开与收起时，画布无白边、无裁剪、底部按钮不遮挡。
- [ ] 全面屏（20:9 / 21:9）无黑边（竖屏上下无黑边 / 横屏左右无黑边）；折叠屏展开内屏与 PC 端等宽/等高留边居中。
- [ ] 刘海屏 / 灵动岛与底部 Home 条不遮挡任何 HUD 或可点击按钮（横屏重点验证左右 `safe.left` / `safe.right`）。
- [ ] 错误握持方向（竖屏项目横拿 / 横屏项目竖拿）弹出旋转提示并自动暂停；PC 与折叠屏内屏不被误拦截。
- [ ] 1x / 2x / 3x 设备下文字边缘锐利，像素/手绘素材无糊边。
- [ ] 首次点击正常解锁声音；切后台、锁屏、WebGL 上下文丢失均能自动暂停。
- [ ] PWA 可“添加到主屏幕”以独立全屏模式启动，离线可打开，版本更新可自动刷新；重型关卡资源按需异步加载，首屏不预下载未游玩章节。

---

## 10. 扩展要求与变更记录 (Changelog)

> 后续新增的 Web 技术要求（如：手柄/Gamepad 适配、高刷屏 120Hz 帧率锁定策略、弱网资源分包加载、深色/浅色主题动态切换等）请直接按条目追加在此处，并同步更新上方对应章节。

- **v1.2 (2026-12-10)**：在「6. PWA、异步资源加载与流量优化」中明确首包精简与分关卡异步懒加载（Workbox 仅预缓存核心外壳，重型资源按需缓存），并在「8. 工程构建与调试规范」中扩展 `DevMenu` 对游戏业务调试（掉率/预设装备）的支持。
- **v1.1 (2026-12-10)**：在「5. 横竖屏策略与折叠屏兼容」中补充「5.2 横屏形态策略 (Landscape-first)」，明确横屏基准分辨率（960×540）与超宽屏动态扩展、手机竖屏拦截条件（`#portrait-blocker`）、折叠屏/PC 放行及左右侧安全区避让规范。
- **v1.0 (2026-12-10)**：基于《Top-Gun 1918》已验证的移动端 Web 实践整理成基线规范，涵盖全屏视口、动态分辨率（540×960~1440）、高 DPR 混合渲染、安全区、横竖屏与折叠屏策略、PWA 自动更新及移动端生命周期。

