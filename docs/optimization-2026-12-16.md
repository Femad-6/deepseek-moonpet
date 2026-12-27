# MoonPet 后续优化：桌面窗口 + 审批提醒与点击跳转（2026-12-16）

承接 [桌面窗口方案](desktop-window.md)，本轮把它落成代码，并加上「待审批时提升宠物、点击对话跳到审批位置」。

## 1. 桌面窗口（0.1.10-preview.8）

### 组成

| 文件 | 作用 |
|---|---|
| `lib/desktop-window.js` | Host 侧控制器：解析 Electron、解压/下载运行时、spawn 助手、回环控制通道、状态与清理 |
| `runtime/desktop-helper/main.cjs` | Electron 主进程：透明无边框置顶窗（不入任务栏、所有工作区可见）、点击穿透、原生拖动、置顶看门狗、窗口位置持久化、`activate-main` 拉起 DSH 主窗口 |
| `runtime/desktop-helper/preload.cjs` | 只暴露 `interactive / dragStart / dragEnd / elevate / close` 五个窗口手势 |
| Host `/dsh-moonpet/window` | 独立透明页面：设 `__DSH_MOONPET_DESKTOP__`、`__DSH_MOONPET_ROUTE__`，加载同一个 `client.js` |
| `client.js` | `DESKTOP` 模式：根节点挂 `dmp-desktop-window`、按窗口尺寸锚定、拖动改由主进程移动窗口、`elementFromPoint` 命中测试切换鼠标穿透、透明窗口内隐藏 DSH 页中的重复挂件 |

### 关键实现点

- **运行时**：`DSH_MOONPET_ELECTRON` → `~/.dsh/electron-moonpet/electron.exe` → 本机 Electron 缓存 zip 自动解压 → npmmirror / GitHub 下载 `43.3.0`。本机用缓存 `electron-v43.3.0-win32-x64.zip`（137.7 MB）解压到 `~/.dsh/electron-moonpet`（约 347 MB）。
- **子进程环境**：Host 以 `ELECTRON_RUN_AS_NODE=1` 运行于 DSH 宿主二进制内；spawn 助手前删除该变量，助手才以真正的 Electron 应用启动。
- **控制通道**：Windows 的 GUI Electron 进程没有可用的 stdin（readline 立即 EOF，窗口还没加载就退出）；改为助手监听回环随机端口，经 stdout 报端口，Host 连接后按行发送 `elevate / activate-main / close / ping`；控制连接断开即退，杜绝孤儿窗口。
- **鉴权**：桌面窗口没有 DSH 私有凭据。Host 为它注册一次性的匿名前缀 `/dsh-moonpet-desktop/<48位hex>/…`，命中后重写到**同一批**路由处理器；普通 `/dsh-moonpet/…` 路由保持 required 鉴权。`client.js` 把 Host 生成的规范 URL（`/dsh-moonpet/asset/...`）经 `viaRoute()` 映射到前缀。
- **窗口隔离**：助手把 Chromium profile 放在 `~/.dsh/moonpet-window/electron`，避免与其它 Electron 应用抢默认 userData 缓存锁。
- **位置**：只恢复 x/y（夹到显示器工作区），尺寸始终由 Host 给（560×640），避免旧 DPI 尺寸把立绘推到屏外。拖动中 16 ms 跟随光标，松手落盘 `~/.dsh/moonpet-window/window.json`。置顶每 2.5 s 重设。
- **设置**：MoonPet 面板「常用」新增「桌面窗口（置顶）」开关；保存 `desktopWindow: true` 后 Host 在插件加载时自动开窗（读取 `ctx.webServer.port/host/protocol` 构造自身地址）。

### 实测（本机 DSH 0.3.0-rc.2 桌面版）

- `desktop.log`：`opening desktop window …` → `control port 62757` → `helper ready` → `helper loaded`；`electron.exe` 助手进程存活，窗口 `MoonPet` visible=true、topmost=true、rect 在工作区内。
- 用相同 preload 与透明窗口加载真实窗口 URL 后 `capturePage()` 得到渲染图 `work/desktop-window-render-20261216.png`：立绘在窗口右下、名牌「待机中」、余额条完整；`__DSH_MOONPET_ROUTE__`、`window.moonpetDesktop`、`dmp-desktop-window` 均为真。
- 过程中修复：立绘字节 401（改用路由前缀）、小窗内立绘被旧锚点推到左边界外（桌面模式改用窗内锚点）、`readBody` 返回字符串导致 `action/sessionId` 解析为空、缓存 profile 冲突。

## 2. 审批等待：提升 + 点击跳转

### Host

- `lib/pet-state.js`：`snapshot()` 新增 `waiting: [{ sessionId, approvals }]`（按会话聚合待批次数）。
- `scheduleStatePublish()`：状态首次进入 `waiting` 时向桌面窗口发 `elevate`（置顶并移到最前）。
- 新路由 `POST /dsh-moonpet/api/jump { sessionId }`：校验后向所有 SSE 订阅者广播 `event: jump`，并让桌面窗口 `activate-main`（Windows 下用 `WScript.Shell.AppActivate(<DSH 主进程 pid>)` 尝试把 DSH 窗口拉到前台）。

### 客户端

- `lib/client-module.js`（新的 `exports["./client"]`，`dsh.client: { platform: web, immediately: true, inject: ["@deepseek-ai/dsh-client-ui-workspace"] }`）：在 DSH 页面的 Cordis 上下文里用 `ctx.get('uiWorkspace')` 取导航能力，订阅 SSE 的 `jump` 事件 → `uiWorkspace.openSession(sessionId)` → `window.focus()` → 已渲染后将 `[data-approval]` / 审批卡片滚动到视口中央。`inject` 用惰性取用，页面没有 workspace 服务时仍可加载。
- `client.js`：
  - `applyPet` 把 `waiting` 写进状态；名牌变成「待你确认 N 项 · 点击前往」；根节点 `data-pet-attention="waiting"` → CSS 琥珀色呼吸高亮 + 气泡投影；
  - 首次进入等待：气泡固定显示「有 N 项操作等你确认 · 点这里前往 →」，不自动隐藏（`scheduleAutoHide/hideDialog` 均让路），桌面窗口内同时 `moonpetDesktop.elevate()`；
  - 点击对话框（等待状态）或立绘（`onSpriteClick` → `jumpToApproval` 同路径）：`POST /dsh-moonpet/api/jump`；成功后气泡改为「已前往你确认的位置，处理完我就回去 →」。
  - 等待结束：恢复自动隐藏与普通样式。

### 验证

- `node --test`：**118 项通过**（新增：waiting 明细随批准变化、jump 广播到 SSE、window 状态接口；原 115 项不变）。
- `npm run check`：通过，40.26 MB / 294 文件，包含 `runtime/desktop-helper/*`、`lib/desktop-window.js`、`lib/client-module.js`。
- 真机：Host 重载后窗口自动拉起（日志见上）；审批路径的 Host/客户端逻辑由单测覆盖，**尚未在真实审批弹窗上做端到端点击验证**（需要触发一次 `approval/asked`，待你下次遇到审批时确认）。

## 3. 已知限制 / 下一步

1. 置顶窗在整屏 GDI 截图里未能确认可见（页面渲染已由 Electron `capturePage` 证实）；请在真实桌面观察一次是否显示、置顶、可拖动、透明区可穿透。
2. 点击穿透按 `elementFromPoint`（控件边界）判断，不是立绘 alpha 蒙版；如需像素级可再细化。
3. 桌面窗口内 `ofm` 余额补充接口（`/api/our-free-model/summary`、`/api/channel-pack`）仍走 DSH 主服务的鉴权，在独立窗口中会失败并静默降级（仅显示 MoonPet 自己的账本）。
4. 新机器首次开启需下载约 130 MB 的 Electron zip（先查本机缓存）；不随 npm 包分发。

## 4. 追加（0.1.10-preview.10）：单一立绘开关 + P1-d / P1-f

- **显示位置开关**：宠物面板与 DSH 设置页都把开关标为「在 DSH 外显示（桌面窗口）」。开启 → Host 打开独立窗口，`petSnapshot().desktopRunning` 变为 true，页面内挂件按该字段自动隐藏；关闭 → 窗口销毁，页面内立绘恢复。默认关闭，只保留页面内那一个。
- **P1-d 角色包导入**（`lib/pack-import.js` + 路由 `/api/packs/import`、`/api/packs/register`、`/api/packs/registered`，见 [api.md](api.md) 第 6 节）：纯 Node zip 解析（store/deflate），扩展名白名单、路径穿越防护与体积上限；`owner/repo` 经 GitHub tree API 找包、raw 下载安装为 `gh-<owner>-<repo>` 并写 `pack-registry.json`。宠物面板「常用」与 DSH 设置页都可操作。
- **P1-f 设置并入 DSH 设置页**：`lib/client-module.js`（`dsh.client` 客户端模块）通过 `slots.inject('settings.section', …)` 注册 `MoonPet` 设置页：状态联动、在 DSH 外显示、大小、音量、角色下拉、zip 导入、仓库登记；读写同一套 `/dsh-moonpet/api/config` 等接口。
- 验证：`node --test` 122 项通过（新增 zip 解析、导入穿越防护、仓库登记与非法 repo 拒绝）；`npm run check` 通过（40.27 MB / 296 文件）；插件已重新加载，`desktopWindow=false`、无桌面助手进程。
- 待你在页面里确认：刷新 DSH 窗口后，宠物面板「常用」应出现新行；DSH 设置 →「MoonPet」页（由客户端模块提供，需页面加载到新版本 client-module）。真实审批弹窗的端到端跳转仍待一次实际审批验证。

## 5. 参照 dsh-pet 重做桌面窗口（0.1.10-preview.12）

解包阅读了 `dsh-pet@0.4.14` 的 `runtime/electron-helper`（`main.js`、`main/windows.js`、`sprite/input.js`），按它的经验修改了 MoonPet 的 helper：

| dsh-pet 的做法 | 之前 MoonPet 的问题 | 现在 |
|---|---|---|
| Windows 下 `app.disableHardwareAcceleration()` + `--disable-gpu-sandbox`（透明分层窗在 DWM 硬件合成下拖拽出黑边/内容丢失；虚拟显示器会让 GPU 进程崩） | 未关闭，透明窗可能内容异常/拖拽残影 | 已在 `runtime/desktop-helper/main.cjs` 启用（可用 `DSH_MOONPET_GPU_SANDBOX=1` 关掉） |
| `app.setName` + 自管 userData + `paintWhenInitiallyHidden:false` | 默认 userData 与别的 Electron 冲突 | 独立 profile；`ready-to-show` 之外加 400ms `showInactive` 兜底 |
| `input-busy`：指针按下到松手期间禁止翻转点击穿透 | 此前拖拽时 `pointermove` 命中测试会把窗口翻回穿透 → 丢 `pointerup` → 窗口粘着光标跑（位置错乱、拖拽失灵） | 渲染端 `moonpet:busy` + 主进程忽略穿透切换并 30s 兜底复位；`window` 级 `pointerup/pointercancel/blur` 兜底结束拖拽 |
| `useContentSize`、`enableLargerThanScreen`、`focusable:true`、窗口级 `context-menu` 屏蔽 | 部分缺失 | 已补齐 |

重新提供「在 DSH 外显示（桌面窗口）」开关（宠物面板 + DSH 设置页）。开启后 `petSnapshot().desktopRunning` 为真、页面内挂载的立绘隐藏（单一立绘）；关闭后恢复。

验证：122 项测试通过、打包检查通过；插件重载后 helper 日志 `control port 57232 → ready → loaded`，`electron` 助手进程运行中。GDI 整屏截图捕不到分层窗口，需要你在真实桌面上确认：外窗右下角位置、拖动是否跟手、松手是否停在原地。若拖动或位置仍有问题请描述现象（哪个方向偏、是否粘着鼠标）。
