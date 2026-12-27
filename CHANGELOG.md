# Changelog

## 0.1.10-preview.19（2026-12-27，本地预览，未发布）

- **兼容 DSH 0.4.0-rc.1**：`engines.dsh` 由 `^0.3.0-rc.2` 放宽为 `^0.3.0-rc.2 || ^0.4.0-rc.1`，`dsh.compatibility.dshReleases` 标注 `0.4.0-rc.1: compatible`。旧范围不包含 0.4.0，插件页因此提示「此插件与当前 DSH 版本不兼容」并拒绝加载。
- 已对照 0.4.0-rc.1 升级指南确认插件用到的接口没有破坏性变化：Host 侧 `webServer.register(kind: exact)`、`tapIndex`、`webserver/index-inject` 事件、`session/event` 与 `session/disposed` 监听；Client 侧 `window.__ModuleLoader__.load`、`settings.section` 槽位注册、`ctx.get('uiWorkspace').openSession`。0.4.0 新增的 `std:timer`、事件选项对象、工作区环境等变更均未触及本插件（MoonPet 的计时使用自有 `setInterval`/`setTimeout`）。
- 验证：129 项单元测试通过；在 DSH 0.4.0-rc.1 桌面版重载 bundle 后，`include:dsh-moonpet` 为 `active`，客户端 `settings.section` 出现 `moonpet` 项，Host 路由正常注册。

## 0.1.10-preview.18（2026-12-19，本地预览，未发布）

**P0 优化（不发版）**

- **Codex 宠物包接入**：
  - `packs.js` 识别 Codex pet（`pet.json` 含 `spritesheetPath`/`spriteVersionNumber`、无 `sprites` 映射）：8 列图集，`height/cell = rows` 为 9（v1）或 11（v2）时记为 `pack.codex`（列数、行数、单格尺寸、图集尺寸）。
  - 运行时直接以「图集 + 单格裁剪」渲染：`petSnapshot().artFor(status)` 对 Codex 包产出 `crop = 单格在图集中的归一化矩形`、`size = 图集尺寸`，并在 URL 上带 `cell=<state>` 区分状态；行映射 idle→0、thinking→8(review)、working→7(running)、waiting→6、done→4(jumping)、error→5(failed)、stopped/offline→0。`/api/next` 对 Codex 包不再发随机立绘（仅台词/语音）。
  - 自动只读发现 `$CODEX_HOME/pets`（默认 `~/.codex/pets`）里已安装的 Codex 宠物，与导入的包一起出现在角色下拉中。
  - `importPackZip` / `registerPackRepo` 同样支持 Codex 包：保留其 `pet.json` 原样，生成含 `codexPet: true`、显示名/描述取自 Codex 清单的 `pack.json`。
- **市场元数据**：新增 `locale/en.json`、`locale/zh.json`（`meta.title/description/detail`）、`docs/DETAIL.md` + `docs/preview.svg`（640×300 无文字预览图，内嵌鲸蓝 idle.webp）；`package.json` 增加 `exports["./locale/*.json"]`、`files` 加入 `locale/*.json` 与 `docs/*.svg`，`engines.dsh: "^0.3.0-rc.2"`，`dsh.compatibility.dshReleases` 标注 0.3.0-rc.2 / rc.4 compatible（当前运行 0.3.0-rc.4）。
- **语音包瘦身**：`moonpet-maple`、`moonpet-serena` 的 50 个鼓励语音 WAV（24 kHz 单声道 16-bit，9.4 MB）转码为 Ogg Opus 32 kbps（0.7 MB），文件保留同名 `.ogg`，清单按 stem 配对不受影响；WAV 原稿备份在 `work/optimization-20261219/voices-wav/`。动作语音、提醒音仍为 WAV（动作语音有哈希断言）。
- 新增 `tests/codex-pack.test.mjs`（v2 8×11、v1 8×9 识别，zip 导入保留 pet.json）与 `tests/codex-state.test.mjs`（状态单格裁剪、URL cell 参数、/api/next 无随机立绘）。

## 0.1.10-preview.17（2026-12-19，本地预览）

- **英文界面补齐数据名称**：宠物面板里残留的中文来自角色包名与动作名（数据，不是界面标签）。内置 7 个角色/语音包的 `pack.json` 增加 `displayNameEn`（如 `Maple · English motion & encouragement`、`Whale · Blue Ocean`），四个角色 24 组动作的 `motions.json` 增加 `nameEn`（Hug the whale / Look around / Happy wave / Stretch / Yawn / Little hop / Fix the bow / Hand on heart / Adjust the cat hat）。
- `packs.js` 扫描与 `packSummary` 输出 `nameEn`；`motions.js` 输出 `nameEn`；`client.js` 的角色/语音包下拉与动作下拉在英文界面使用 `nameEn`（括号样式同步为 `(25)`），动作预览按钮标题也切换为英文（Preview new wave / Preview Happy wave / Preview motion）；动作下拉缓存签名纳入语言，切换界面语言即时重建。DSH 设置页角色下拉同步使用英文名。
- 素材/清单原文件备份在 `work/optimization-20261219/motions-before-nameEn/`。

## 0.1.10-preview.16（2026-12-19，本地预览）

- 修复宠物面板窄宽度下「GitHub 角色包」一行溢出：原先标签、输入框、登记按钮挤在同一个 flex 行（英文标签更长），`登记` 按钮被挤出面板。改为标签独占一行，下面是 `.dmp-pack-row`（`input` 弹性收缩 `min-width:0` + 按钮不收缩）；`.dmp-row-top` 允许换行，避免长英文标签与控件在窄面板里互相挤占。
- 「导入角色包（zip）」等行在窄宽度下也会自动换行不再截断。

## 0.1.10-preview.15（2026-12-19，本地预览）

- **修复中英混杂**：专注计时区的动态文字（状态「工作完成，该休息一下了」、按钮「开始工作」等）由 focus-client 每秒重写，之前只在挂载时翻译。现在 `client.js` 的 `pollTurn`（每秒）在英文界面下对设置面板与提醒弹窗做一次 `localizeDom` 扫描，任何被重写成中文的界面文字 1 秒内自动翻成英文；`localizeDom` 对每个节点记录已应用译文（`__dshApplied`），文本被改写时重新翻译、未被改写时幂等跳过。
- **独立的界面语言设置**：新增配置 `uiLang: 'zh' | 'en'`（与「字幕语言」台词语言独立）。宠物面板「常用」最上方新增「界面语言」下拉（中文 / English），DSH 设置 → MoonPet 页也新增「界面语言」；切换即时生效，无需刷新：`localizeDom` 保存每个节点的中文原文（`__dshZh`），切回中文时原样恢复。
- `uiLang()` 改为读取 `cfg().uiLang`；`ui.lang`（字幕语言）按钮不再影响界面语言。Host `DEFAULT_CONFIG` 与 `coerceConfig` 增加 `uiLang`。
- 测试与打包检查沿用；版本号 0.1.10-preview.15。

## 0.1.10-preview.14（2026-12-16，本地预览）

- **移除桌面窗口的全部配置与代码**：删除 `lib/desktop-window.js`、`runtime/desktop-helper/*`、`docs/desktop-window.md`；Host 去掉 `createDesktopWindow`、`/api/window`、`/dsh-moonpet/window`、匿名 `/dsh-moonpet-desktop/<secret>/…` 前缀路由、`desktopWindow` 配置项与 `desktopRunning` 状态字段、审批时的 `elevate/activate-main`；客户端去掉 `DESKTOP`/`moonpetDesktop`/`viaRoute`/点击穿透/原生拖拽分支与窗口内锚点，`ROUTE` 回到固定的 `/dsh-moonpet`；`package.json` 的 `files` 去掉 `runtime`。只保留 DSH 页面内的立绘。
- **P2-g UI i18n（zh/en）**：`client.js` 增加英文 UI 字典与 `t()/localizeDom()`；语言设置为英文（现有「字幕语言」= 英文）时，宠物设置面板（常用/动作与声音/专注/字幕）、专注计时区、状态名牌（Idle/Thinking/Running a tool/Waiting for you…）、等待审批提示、提示消息等都显示英文；`focus-client.js` 与 DSH 设置页的 MoonPet 页同样按语言切换。未收录的动态中文句子原样保留。
- **P2-h 帧时统一到 ~24 fps**：`scripts/retime-motions-24fps.mjs` 把四角色 24 组动作的 `timings` 从 75–120 ms/帧（8–13 fps）统一为 42 ms/帧（24 帧 = 1008 ms ≈ 23.8 fps），素材与动作语音不变；原清单备份在 `work/optimization-20261216/motions-before-24fps/`，`--check` 可校验。
- 新增 `scripts/benchmark-motion-cpu.cjs`（Electron 隐藏窗口，canvas 逐帧 drawImage 3 张图集页，对比 75 ms 与 42 ms 帧钟的渲染进程 CPU）。本机两轮：有效帧率 13.5 → 24.0 fps；OS 计数器 CPU 0.4%–4.3%（旧）vs 0.7%–0.9%（新）单核百分比，均处于个位数波动范围，未观察到帧率翻倍带来的 CPU 上升（解码与绘制很轻，差异主要是噪声）；详见 `work/benchmark-20261216/motion-cpu-result.json`。
- 测试 123 项：新增帧时（24×42 ms）与英文 UI 字典断言。

## 0.1.10-preview.13（2026-12-16，本地预览）

- 再次停用并下架「在 DSH 外显示（桌面窗口）」：真机上仍出现两个立绘（页面内旧脚本不会随插件重载更新，需刷新整个 DSH 页面才生效）、内外尺寸不一致、外窗文字不居中且拖拽不可靠。为彻底回到稳定状态：配置 `desktopWindow` 强制 false、不再自动开窗、`POST /api/window {action:"open"}` 返回 410、宠物面板与 DSH 设置页移除该开关。只保留 DSH 页面内的立绘（可按住拖到任意位置并记住）。
- preview.12 里按 dsh-pet 改造的 helper 代码保留在 `runtime/desktop-helper/` 但已不可达。P1-d（zip 导入 / GitHub 登记）与 P1-f（DSH 设置页 MoonPet）保持不变。

## 0.1.10-preview.12（2026-12-16，本地预览）

- 参考 `dsh-pet` 的 `runtime/electron-helper` 重做 DSH 外桌面窗口，重新提供「在 DSH 外显示（桌面窗口）」开关（宠物面板「常用」与 DSH 设置页 MoonPet 页都有）；开启即只显示外面那个（`desktopRunning` 让页面内挂件隐藏），关闭即回到页面内。
- Helper 关键改造（对照 dsh-pet）：Windows 下 `app.disableHardwareAcceleration()` + `--disable-gpu-sandbox`（透明分层窗在 DWM 硬件合成下的黑边/内容丢失、虚拟显示器 GPU 进程崩溃）；`paintWhenInitiallyHidden:false` 且 `ready-to-show` 之外再加 400ms 兜底 `showInactive`；`useContentSize`/`enableLargerThanScreen`/`focusable:true`；`app.setName` + 独立 userData。
- 拖拽可靠性：新增「输入忙碌」标记（对应 dsh-pet 的 `input-busy`）——指针按下到松手期间渲染端上报 `moonpet:busy`，主进程强制 `setIgnoreMouseEvents(false)` 并忽略穿透切换，30 秒兜底复位；`drag-end` 返回 `moved` 区分点击/拖动；window 级 `pointerup/pointercancel/blur` 兜底结束拖拽；拖动夹在工作区内、松手落盘位置。

## 0.1.10-preview.11（2026-12-16，本地预览）

- 停用 DSH 外桌面窗口：移除宠物面板与 DSH 设置页里的「在 DSH 外显示（桌面窗口）」开关，配置里的 `desktopWindow` 一律按 false 读取，不再自动拉起桌面助手；`POST /api/window {action:"open"}` 返回 410。只保留 DSH 页面内那个立绘——可直接按住拖到任意位置并记住，彻底杜绝两个立绘与外部窗口的错位/拖拽问题。
- 保留 P1-d（zip 导入 / GitHub owner/repo 登记）与 P1-f（DSH 设置页 MoonPet 页：状态联动、大小、音量、角色、角色包管理）。

## 0.1.10-preview.10（2026-12-16，本地预览）

- 设置面板与 DSH 设置页都把开关写清楚为「在 DSH 外显示（桌面窗口）」：开启后只在独立透明置顶窗显示宠物，页面内立绘自动隐藏（`desktopRunning`），关闭后回到页面内，任何时候最多一个立绘。
- P1-d 角色包管理：`POST /dsh-moonpet/api/packs/import?name=…` 直接上传 .zip（纯 Node zip 解析，只接受图片/音频/文本，禁止路径穿越与可执行文件，单个 ≤16 MB、总量 ≤160 MB）；缺 `pet.json` 时按 `idle/thinking/…` 文件名自动生成。`POST /dsh-moonpet/api/packs/register {repo:"owner/repo"}` 用 GitHub tree API 找 `pack.json/pet.json/sprites`，从 raw.githubusercontent.com 下载并安装为 `gh-owner-repo` 角色包，登记记录存 `~/.dsh/dsh-moonpet/pack-registry.json`。`GET /api/packs/registered` 查看。
- 宠物面板「常用」与 DSH 设置页的 MoonPet 页都可导入 zip / 登记仓库。
- P1-f 设置并入 DSH 设置页：`lib/client-module.js` 通过 `slots.inject('settings.section')` 注册「MoonPet」设置页（状态联动、在 DSH 外显示、大小、音量、角色、角色包导入/登记），与宠物面板读写同一份配置。
- 测试新增 zip 往返/穿越防护/仓库登记，合计 122 项。

## 0.1.10-preview.9（2026-12-16，本地预览）

- 修复同时出现两个立绘：`petSnapshot()` 增加 `desktopRunning`，页面内挂件在桌面窗口运行时自动隐藏，窗口关闭即恢复；桌面窗口开关默认关闭，只保留页面内立绘时不会再弹外窗。
- 修复桌面窗口拖拽与点击混淆：由主进程按真实光标位移判定是拖动还是点击（`moonpet:drag-end` 返回 `moved`），窗口拖动全程夹在工作区内；启动只恢复位置、尺寸固定 560×640，旧窗口位置文件会重置。
- 桌面窗口的立绘改为在窗内右下角锚定（不再沿用大视口的页内锚点），空白处点击穿透由 `elementFromPoint` 判定。

## 0.1.10-preview.8（2026-12-16，本地预览）

- **桌面窗口**：设置 → 常用新增「桌面窗口（置顶）」。开启后 Host 启动 `runtime/desktop-helper`（独立 Electron 进程，透明、无边框、置顶、不入任务栏、所有工作区可见）加载 `/dsh-moonpet/window`；拖动立绘移动整个窗口，透明区域点击穿透，位置存 `~/.dsh/moonpet-window/window.json`，每 3 秒重设置置顶。
- 运行时解析：`DSH_MOONPET_ELECTRON` → `~/.dsh/electron-moonpet/electron.exe` → 本机 Electron 缓存 zip 自动解压 → npmmirror / GitHub 下载（43.3.0）。Host 通过回环控制端口发送 `elevate` / `activate-main` / `close`；进程退出或控制连接断开时窗口自动关闭。
- 桌面窗口通过一次性的不可猜前缀 `/dsh-moonpet-desktop/<随机>/…` 匿名访问**同一批**路由处理器；普通 `/dsh-moonpet/…` 路由保持 required 鉴权。窗口页与 `client.js` 用 `__DSH_MOONPET_ROUTE__` 把 Host 生成的标准 URL 映射到前缀。
- **审批提醒**：`pet-state.snapshot()` 新增 `waiting: [{sessionId, approvals}]`。有待确认时宠物切换琥珀色呼吸高亮、名牌显示「待你确认 N 项 · 点击前往」，对话气泡改为提示并保持不自动隐藏；桌面窗口在进入等待时自动 `elevate` 置顶。
- **点击跳转**：等待状态点击对话框（或立绘）→ `POST /dsh-moonpet/api/jump {sessionId}` → Host 经 SSE 广播 `event: jump` → 新增的客户端模块 `lib/client-module.js`（`dsh.client` 声明，`exports["./client"]`）调用 `uiWorkspace.openSession(sessionId)` 切到对应会话、滚动到审批卡片并聚焦窗口；桌面窗口同时请求 `activate-main` 拉起 DSH 主窗口。
- 修复 `readBody` 返回字符串导致的 `sessionId/action` 解析问题；发布清单加入 `runtime/`；测试 118 项。

## 0.1.10-preview.7（2026-12-13，本地预览）

- 安装包从 144.4 MB 降到 **40.2 MB**（287 文件）：静态立绘改由 WebP 承载（20.2 MB → 2.6 MB），动作图集切换到 q92 有损页（108.1 MB → 25.3 MB，76 页逐页 Alpha 逐字节一致）。
- `pet.json` / `pack.json` 指向 WebP，原先从 PNG 探测的裁剪冻结进 `pack.json`；PNG 原稿只留工作区，由 `sprites/.npmignore`、`motions/.npmignore` 挡在发布包外。`lib/packs.js` 的 `preferWebp()` 让同一 stem 只列一次。
- 新增 `scripts/optimize-sprite-webp.py`、`scripts/promote-sprite-webp.mjs`、`scripts/optimize-motion-atlases-lossy.py`（默认只写 `work/`，`--install` 才切换并备份清单）。
- 新增对外状态接口：`ctx.moonpet`（`version` / `getState` / `subscribe`）与 `GET /dsh-moonpet/api/events`（SSE），文档见 [状态接口](docs/api.md)。
- 描述与 keywords 补齐桌宠、番茄钟、专注计时等搜索词；新增 [竞品与市场分析](docs/competitive-analysis-2026-12-13.md) 与 [本轮优化记录](docs/optimization-2026-12-13.md)。测试 115 项。

## 0.1.10-preview.6（2026-11-28，本地预览）

- 设置分为常用、动作与声音、专注、字幕四栏。冷却和定时播放位于折叠的播放规则内。
- 内置 Serena 中文和 Maple 英文语音包，每套包含 25 句点击鼓励和 9 句动作台词。同来源的旧版 Serena、Maple 鼓励包自动匹配动作语音。

## 0.1.10-preview.5（2026-11-18，本地预览）

- 四个专属动作各补入 8 帧收手和表情恢复姿态，末帧回到原立牌。
- 动作图集优先使用无损 WebP。工作区保留旧宿主可读取的 PNG 原图，安装包只收录播放所需图页。
- 开启随机动作的角色在两次动作之间静止等待，减少持续合成开销。

## 0.1.10-preview.4（2026-11-17，本地预览）

- 樱铃、星璃、森柚各补入 8 个轻跳落地姿态，统一脚底与页面尺度，保留原图和旧清单。
- 按已确认的范围仅清理人物外 Alpha 1–3/255 噪点，RGB 和人物边缘不动，逐单元格整条边界透明度检查。
- 修复临时图集加载失败后无法恢复：10 秒加载截止、5 秒失败重试间隔，忽略过期请求和被淘汰缓存的回调。
- 多页素材全部就绪后才从首帧启动，冻结/恢复事件停止过期动作。
- 不再预加载或打包森柚轻跳已不用的旧页；本地文件保留。

## 0.1.10-preview.3（2026-11-17，本地预览）

- 动作语音增加独立冷却（默认 120 秒）与专注工作期间自动静音开关。
- 空闲动作改用等待定时器，播放按帧截止时间绘制；图集就绪后重新对齐首帧。
- 缓存动作清单，清单编辑立即刷新，图集/语音依赖最多 2 秒刷新。
- 鲸蓝轻跳补入 8 个落地中间姿态，保留原稿及旧清单；其他动作未整体重画。
- 完成单组无损压缩试验，暂不切换所有图集格式。测量与回归边界见 `docs/optimization-2026-11-17.md`。

## 0.1.10-preview.2（2026-11-10，本地预览）

- 补齐四角色其余20组动作，每组24帧播放序列；沿用A版语音，招手不变。
- 用原立牌起止帧、相对页尺度、脚底定位及连续轻跳轨迹消除页界体型/位置漂移；剔除部分模糊、重影或回摆源帧。
- 支持显式帧映射、异尺寸原立牌页和画布扩边，新增选择动作直接预览；修复无帧映射时不同页网格可能越界的问题。
- 完全重启Harness后生效，未发布npm。

## 0.1.10-preview.1（2026-11-10，本地预览）

- 四位角色的招手均采用三页24帧图集、原立绘尺度和脚底定位；本轮新增樱铃、星璃、森柚三位招手，共72帧，其他动作保留。
- 保持A版动作语音，已重制招手的角色提供直接预览入口；原图和旧清单保留用于回退。
- 派生素材清理低Alpha背景，打包排除未使用的旧图以避免重复；未发布npm。

## 0.1.9（2026-11-08，本地开发版）

- 将用户选定的 A 版甜软 Serena 音色配置给四位角色的24组动作，复用三段已确认录音并补齐六条台词。
- 新增独立动作语音开关，跟随音量；支持媒体就绪、单次播放、尾帧停留、加载超时和优先级取消，不排队补播。
- 内置24份动作音频映射与来源信息，缺失或非法语音退回静音动作；未发布 npm。

## 0.1.8（2026-11-08，本地开发版）

- 接入四位角色各六组透明多帧空闲动作，新增默认开启的随机动作开关和立即预览按钮。
- 空闲20–45秒后随机选择且避免连续重复，任务、互动、对话、设置、窗口隐藏和减少动态效果优先；动作不改写立绘选择。
- 动作图集独立于普通立绘池，验证清单与素材路径，保留星璃哈欠的非均匀行取帧；发布包排除制作预览以避免重复打包。
- 尚未发布至 npm。

## 0.1.7 (2026-10-29)

- Included reminder-volume synchronisation (including mute and live changes) and an actionable next-focus-round dialogue after a break.

- Restyled the built-in dialogue plate as an original hand-drawn manga balloon inspired by fukidesign.com/e1846/, with an irregular oval, warm paper fill, blue-grey ink outline and integrated directional tail. User-supplied and blank plates keep their original appearance.

- Serialized settings saves and kept newer local edits when older responses arrive. Failed saves retain pending edits and offer a retry button in settings.
- Added request deadlines to widget reads, settings saves and focus operations, allowing polling and controls to recover after a timeout.
- Replaced direct config and usage-ledger writes with temporary-file replacement. Config write failures now return an error without applying unsaved settings.

## 0.1.6 (2026-10-28)

- Added gentle click feedback, contextual companion lines without a voice pack, and silent focus encouragement with configurable 1–60 minute intervals, progress milestones, or an off switch. Preferences save immediately without resetting the timer; responses vary with progress and task status.
- Compressed the plugin portrait's embedded bitmap to fix DSH's `icon exceeds 256 KiB` metadata error without changing the SVG layout or original character sprite.
- Added icon-size checks to the release tests and package validation to prevent oversized icons from shipping again.

## 0.1.5 (2026-10-24, GitHub release)

- Added Sakura, Stella and Yuzu character packs, each with eight distinct transparent state sprites.
- Expanded the motivational catalogue from 12 to 25 lines with complete Chinese, English and Japanese subtitles.
- Added six optional 25-line voice packs; regenerated the four Chinese voices with Qwen3-TTS 1.7B and softer conversational instructions, while preserving the two Kokoro English voices.
- Included reproducible generation scripts, model revisions, per-clip provenance and checksums. Audio is distributed separately as a Release attachment; models and authoring environments are not included.
- Verified 43 offline tests, package contents and browser voice selection/playback.

## 0.1.4 (2026-10-24)

- Replaced the plugin emblem with the bundled Whale portrait and redesigned settings in graphite and ice blue.
- Unified close, expand, settings and stepper controls with SVG icons; improved narrow viewport layout and panel stacking.
- Included eleven reminder sounds with previews and recorded provenance.
- Fixed sound selection during running and paused focus timers without resetting remaining time or recorded work.
- Verified all reminder files are included in the npm package.

## 0.1.2 (2026-10-07, npm release)

- Added the built-in 鲸蓝 · Whale character with eight independent transparent full-body sprites: idle, thinking, working, waiting, done, error, stopped and offline.
- Kept the original Moon character and default selection; choose Whale in 字幕与资源 → 立绘包.
- Added pack discovery, state asset, transparency and consistent canvas validation.
- Published `dsh-moonpet@0.1.2` to npm; updated README with market, package-name and tarball installation instructions.

## 0.1.1 (2026-10-07, local build)

- Fixed WAV tail padding to update the data chunk and RIFF lengths, so players actually play the added silence.
- Added `scripts/make-voice-pack.py`: regenerate the Chinese / English voice packs with open-source neural speech engines (CosyVoice 2, GPT-SoVITS) and clone a character voice from a short reference clip. Standard library only, so the plugin keeps zero runtime dependencies.
- Documented engine choices, licensing caveats and cloning workflow in [docs/voices.md](docs/voices.md); added a `--selftest` mode for the audio path plus a CI step that runs it.

## 0.1.0

- Initial MoonPet（月伴）release, derived from MIT-licensed dsh-gal code.
- Independent package, bundle, HTTP routes, CSS, browser singleton and user storage.
- Event-driven idle / thinking / working / waiting / done / error / stopped states.
- Three AI-assisted character poses and newly generated UI assets; no upstream game voices or demo artwork.
- Quiet CSS motion, reduced-motion support and optional local usage display.
- Offline Node tests, packaging checks and CI configuration.
- English transcript parsing and Chinese / English / Japanese subtitle selection.
- Compact graphite settings panel with sage accents, switches and folded subtitle/resources controls. Removed redundant customization controls and implementation details from the menu.
- Persistent manual 25/5 focus timer, daily and lifetime work duration, selectable CC0 reminder sounds and Windows background audio playback with preview/dismiss controls.
