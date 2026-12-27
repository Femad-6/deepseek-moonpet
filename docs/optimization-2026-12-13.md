# MoonPet 本轮优化记录（2026-12-13）

承接 [竞品与市场分析](competitive-analysis-2026-12-13.md)。分两步：先做可验证的素材与打包改动，再补上对外状态接口。每一步都保留原稿与回滚路径。

## 0. 结果一览

| 指标 | 优化前 | 优化后 |
|---|---:|---:|
| `npm pack` 安装包 | 144.4 MB / 322 文件 | **40.2 MB / 287 文件**（-72%） |
| 静态立绘（首载） | 20.2 MB PNG | 2.6 MB WebP（-87%） |
| 动作图集（安装包内） | 108.1 MB 无损 WebP | 25.3 MB q92（-77%） |
| 单动作首播流量 | ~1.5 MB/页 | ~0.30 MB/页 |
| Node 测试 | 87 项 | **115 项** |

## 1. 静态立绘改由 WebP 承载

做法（分两步，都可单独回滚）：

1. `scripts/optimize-sprite-webp.py` 以 PNG 为真源导出 `sprites/opt/<name>.webp`（q88、`alpha_quality=100`、幂等、`--check` 可校验）；`lib/sprite-variant.js` + `/asset/sprite?fmt=webp` 让能解码的客户端按需取派生，PNG 仍可回退。
2. `scripts/promote-sprite-webp.mjs` 把派生提升为主文件：`pet.json` / `pack.json` 的 `defaultSprite` 指向 `.webp`，把原先"从 PNG 探测"的裁剪写进 `pack.json`（仅对从未声明 `crop` 的 `moon` 需要，其余四角色本来就声明了满幅），写入 `sprites/.npmignore`（`*.png`）让 PNG 只留在工作区。

配套改动：

- `lib/packs.js` 新增 `preferWebp()`：同一 stem 同时存在 PNG 与 WebP 时只列 WebP。否则开发工作区里每个状态会算两次，随机选图还可能挑到大的那个。
- `lib/motions.js` 放宽页面路径校验，允许一层 `opt/` 前缀（下一节用得上）。
- `pngSizeOfFile` 本来就支持 WebP 头，所以尺寸/宽高比不用再依赖 PNG。

质量校验：Alpha 通道逐字节比较最大差 **0**，可见 Alpha 边界一致；`sakura/idle` 431 KB → 56 KB，`moon/idle` 1,946 KB → 294 KB。对比图 `work/sprite-webp-compare.png`。

## 2. 动作图集切换到 q92 有损页

原图集是**无损** WebP（`exact=True`，为的是 RGBA 完全一致），一页 4×2 格 × 384×512 约 1.5 MB。`scripts/optimize-motion-atlases-lossy.py --install` 做三件事：

- 把 q92 页写到 `motions/opt/`，并逐页校验：尺寸一致、**Alpha 最大差 0**、可见 Alpha 边界不变，任一不满足直接失败退出；
- 把各 `motions.json` 的 `alternates` 指向 `opt/<name>.webp`（PNG 原稿与旧的无损页都不动）；
- `motions/.npmignore` 用 `/*.png` + `/*.webp` 把原稿挡在安装包外（`/` 锚定在本目录，不会误伤 `opt/`），安装前把清单备份到 `work/optimization-20261213/`。

实测（四角色 76 页）：PNG 原稿 153.2 MB → 候选 **25.3 MB**，逐页 Alpha 差 0。鲸蓝单页 `wave-v3-alpha-1` 1,793 KB → 464 KB，2 倍放大对比见 `work/motion-lossy-compare.png`（头发渐变有极轻微柔化，轮廓与 Alpha 无差异）。

## 3. 对外状态接口

新增 `lib/state-bus.js`、`ctx.moonpet` 服务、`GET /dsh-moonpet/api/events`（SSE），文档见 [状态接口](api.md)。

- 发布按内容去重、按 120 ms 合并：一个回合的连串事件只唤醒一次订阅者；订阅者抛错被隔离。
- 服务形如 `{ version: 1, getState(), subscribe(), lastState, seq }`，同级插件在 `inject` 里声明 `moonpet` 即可消费。
- SSE 建立时先推当前状态，之后每次变化推 `event: state`，25 秒一行 `: keep-alive`，`close` 时退订。

## 4. 打包闸门与元数据

- `scripts/check-package.mjs`：要求每个状态都有 `.webp`、断言发布包内不再出现 `sprites/*.png` 与 `motions/*.(png|webp)` 原稿、`motions/opt/*` 只收清单真正播放的页、发布 WebP 必须小于本地 PNG。
- `package.json`：描述含「桌宠 / 番茄钟 / 专注计时 / 用量账本」；keywords 从 7 个补到 18 个（`pet`、`pomodoro`、`focus`、`floating-widget`、`cordis`、`deepseek-harness`、`桌宠`、`番茄钟` 等）；版本 `0.1.10-preview.7`。

## 5. 验证

- `node --test`：**115 项通过**。新增覆盖：派生选择的三条前置条件、不可读派生、真实素材包结构（WebP 为主、无 `opt/` 残留、`crop` 必填）、状态总线去重/异常隔离/退订、SSE 首帧与变更帧、关闭后退订，以及客户端在支持/不支持/解码抛错下的 URL 行为。
- `npm run check`：通过，`npm pack --dry-run` 实测 **40,240,337 字节 / 287 文件**。
- 素材：静态立绘与 76 页图集的 Alpha 均逐字节一致；两份视觉对比图见上。

## 6. 下一步（按竞品分析的优先级）

1. **桌面窗口**（P0-b）：复用宿主 Electron 建透明置顶窗，做指针命中穿透、拖拽/抛射、托盘与自启。方案、IPC 契约与 M1–M4 分期见 [桌面窗口方案](desktop-window.md)；需要实机 Electron 验证，本轮只做素材与接口地基。
2. **资源包导入**（P1-d）：`zip` 导入 + `owner/repo` 登记，把自定义门槛降到一次点击。
3. **设置并入 DSH 设置页**（P1-f）：现在仍是自带浮层。
4. **UI i18n**（P2-g）：状态标签等文案目前硬编码中文。
5. **帧率**（P2-h）：图集帧时 75–120 ms（约 8–13 fps），若要追平 24 fps 需要重新评估解码开销。
