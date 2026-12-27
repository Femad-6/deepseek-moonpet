# MoonPet 竞品与市场分析（2026-12-13）

数据来源：npm registry 搜索与包元数据、`api.npmjs.org` 最近 30 天下载量、GitHub API 仓库统计、以及本轮下载并解包的 `dsh-pet@0.4.14`、`dsh-pet-lite@0.3.2`、`dsh-piggy@0.37.2` 源码包。

## 1. 市场现状：同类插件不是一个物种

| 插件 | 本月下载 | GitHub | 包体（解包） | 文件数 | 定位 |
|---|---:|---:|---:|---:|---|
| `dsh-pet` | 226,660 | 7,192★ / 685 fork | 77.2 MB | 1,371 | 平台级桌宠：真窗口 + 聊天 + 养成 + 生态 |
| `dsh-pet-component` | 3,154 | — | — | — | 把 dsh-pet / Codex Pet 协议收进一个 React 组件 |
| `dsh-pet-lite` | 3,345 | 1★ | 0.6 MB | 17 | 极简真桌宠：置顶透明 + 穿透 + 抛射 |
| `dsh-piggy` | 2,134 | — | 25.5 MB | 892 | 养成系：吃你的真实工作长大 |
| `dsh-pet-studio` | 1,502 | — | — | — | 照片 → Q 版宠物的资源生成器 |
| `dsh-pet-workout` | 1,389 | — | — | — | 锻炼/喝水提醒（依赖 dsh-pet） |
| `dsh-pet-split` | — | — | — | — | 撞击分裂幻影（依赖 dsh-pet） |
| `dsh-pet-lan` / `-blivechat` / `-douyin-live` / `-see-live` / `-live2d` / `-to-family` / `-wallpaper-engine-pet-link` | 1,139（lan） | — | — | — | 直播、局域网、Live2D、壁纸引擎桥接 |
| `dsh-gal`（MoonPet 的上游） | 已下架 | 7★ | — | — | 早期挂件 |
| **`dsh-moonpet`** | **423** | **2★** | **22.4 MB @0.1.7 / 工作区 341 MB** | 91 | 状态宠物 + 番茄钟 |

两个结论：

1. **差 500 倍不是美术差距，是形态差距。** `dsh-pet` 本体 22.7 万下载，它的卫星插件（workout、studio、lan、split、blivechat…）单拎出来都比 MoonPet 高 3–4 倍。真正被下载的不是「一个好看的挂件」，而是「一个可被扩展的桌宠平台 + 一堆小玩法」。
2. **包体已经是硬门槛。** 榜首 77 MB 里含 115 个 WebM 动作、1,371 个文件；轻量组 `dsh-pet-lite` 只有 0.6 MB。MoonPet 当前预览包 144 MB（`npm pack` 实测），是头部产品的近两倍，还只是「一个挂件」。

## 2. 高热度产品到底做了什么

### 2.1 `dsh-pet`：把插件做成平台

源码结构（`src/` 741 个文件，含测试）：

- `runtime/electron-helper/`：**真正的桌面窗口**。`main/windows.js` 建透明无边框置顶窗，`topmost-watchdog.js` 周期性抢回 topmost，`pointer-target.js` / `x11-pointer.js` 做命中测试实现点击穿透，`dpi-linearization.js` 处理混合 DPI，`x11-taskbar.js` 走 EWMH 跳过任务栏，`main/tray.js` 托盘，`main/autostart.js` 开机自启。
- `src/client/`：`chat/`（和宠物聊天）、`memory/`、`persona/`、`note/`、`todo/`、`tool-detail/`、`balance/`、`playback/`、`voice/`、`physics/`。
- `bin.dsh-pet-standalone`：**不开 DSH 也能单跑**桌宠。
- 资源：`assets/webm` 115 个 VP9-alpha 640×360 视频（55.5 MB），而不是逐帧图集 —— 视频解码有硬件加速，体积也更小。
- `dsh.compatibility.dshReleases` 逐版本声明兼容性。

### 2.2 `dsh-pet-lite`：0.6 MB 做出「真桌宠」

README 直接列出它的取舍，几乎是一份 MoonPet 的缺失清单：

- 透明、无边框、置顶；**整窗点击穿透，指针进到宠物身上才可交互**。
- 拖动跟随、**甩抛 + 撞边回弹**（可关）。
- 设置落在 **设置 → 宠物**，改完立刻作用到已打开的窗口。
- 内置预设 + **Codex `.zip` 资源包一键导入** + 填 `owner/repo` 登记 GitHub 宠物（只存地址，按需播放）。
- **复用宿主自带 Electron**，没有才下载；拿不到就明确报错，不静默。
- 明确写了平台限制（Wayland、X11 60ms 轮询、GitHub 限流）。

### 2.3 `dsh-piggy`：把「陪」变成「养」

吃真实工作长大、会学习/打工/旅行/生病/需要照顾 —— 用状态机把使用时长换成养成反馈。这是留存设计，不是美术设计。

## 3. MoonPet 的问题清单（按影响排序）

### P0-1 包体 144 MB，动作图集占 112.7 MB

实测构成（工作区 `assets/packs/`）：

| 类别 | 文件 | 体积 | 说明 |
|---|---:|---:|---|
| 动作图集 `.webp`（无损，exact） | 75 | **112.7 MB** | 平均 1.5 MB/页；每页 4×2 格、单格 384×512 |
| 动作图集 `.png` 原稿 | 107 | 195.6 MB | 已用 `.npmignore` 排除，仅本地保留 |
| 静态立绘 `.png` | 35 | 20.2 MB | 1536×1024 / 1254×1254，单张最高 2 MB |
| 语音 `.wav` | 92 | 15.5 MB | 44.1 kHz 立体声 |
| 其余（UI、清单） | — | ~0.5 MB | |

根因不是「美术太大」，是**编码选择**：图集用无损 WebP（保持 RGBA 完全一致），静态立绘用未优化的 PNG。实测无损 → 有损 q92 后，图集体积只有原来的 **18–24%**（1.5 MB → 0.26–0.37 MB/页），静态立绘转 WebP 后只有 **10–13%**。

### P0-2 只有页面内挂件，没有桌面形态

没有置顶透明窗、没有点击穿透、没有拖拽物理、没有托盘/自启、没有独立运行模式。用户在 DSH 窗口最小化后看不到宠物 —— 这正是「桌宠」类产品的核心价值，也是 `dsh-pet` / `dsh-pet-lite` 拉开差距的地方。

### P0-3 没有对外状态接口，形成不了生态

`dsh-pet` 对外发布 `/state` 与事件流，于是才有 lan / 直播 / Live2D / 壁纸引擎 / 桥接等十余个卫星插件。MoonPet 的 `/dsh-moonpet/api/state` 只服务自己的前端脚本，没有稳定 schema、没有订阅通道、没有 idle/motion 事件的文档 —— 第三方无法基于它做任何东西。

### P1-4 资源包只能手放目录

用户要自己往 `~/.dsh/dsh-moonpet/packs/` 里摆 `pack.json` / `pet.json` / sprites / voices。对比 `dsh-pet-lite` 的 zip 导入与 `owner/repo` 登记、`dsh-pet-studio` 的「照片 → 宠物包」生成器，MoonPet 的自定义门槛高一档。

### P1-5 市场元数据偏弱

- `keywords` 只有 7 个，没有 `pet`、`pomodoro`、`focus`、`floating-widget`、`番茄钟` 等搜索词。
- 描述里没有「桌宠 / 番茄钟 / 待办提醒」这些用户真正会搜的词。
- 没有 `locale/*.json` 的 `meta.title` / `meta.description`，也没有 `docs/DETAIL.md` 单图详情页（市场详情页只能退回 README）。
- 没有 `engines.dsh` / `dsh.compatibility.dshReleases`，市场无法显示兼容徽章。

### P1-6 设置不在 DSH 设置页

自己的浮层设置（四个分区做得不错），但发现性差；`dsh-pet-lite` 把入口放进「设置 → 宠物」，用户找得到。

### P2-7 界面无 i18n

UI 文案硬编码中文（`applyPet` 里的状态标签等），英文用户只能看 README。

### P2-8 动作帧率

`timings` 是 75–120 ms/帧（约 8–13 fps），`dsh-pet` 用 24 fps 视频。视觉流畅度差一档，这是「手工逐帧 + 图集」路线的固有代价。

### 应该保留的优势

- 四角色 × 六动作 × 24 帧，且逐帧做了落地/收手/脚底对齐与透明度校验 —— 素材质量高于多数同类。
- 番茄钟崩溃安全（30 秒落盘）、暂停/休息不累计专注时长、休息结束一键下一轮。
- 本地 usage / 余额账本，明确「不替代供应商账单」。
- `prefers-reduced-motion` 合规、动画期间自动停 CSS 呼吸。
- 105 项 Node 测试 + 打包清单校验。

## 4. 优化路线（建议执行顺序）

| 优先级 | 事项 | 预期收益 | 成本 |
|---|---|---|---|
| P0-a | 图集切有损 WebP q92（或 VP9-alpha 视频） | 包体 144 MB → **~56 MB**；单动作首播流量 -75% | 脚本已备，需一次视觉确认 |
| P0-b | 桌面窗口（复用宿主 Electron） | 补齐最核心形态差距 | 2–3 周 |
| P0-c | 对外状态/事件接口 + 文档 | 打开生态位，卫星插件才有可能 | 3–5 天 |
| P1-d | 资源包 zip 导入 + `owner/repo` 登记 | 自定义门槛降到 1 次点击 | 约 1 周 |
| P1-e | 市场元数据（locale/meta、DETAIL、keywords、兼容声明） | 市场搜索与详情页转化 | 1–2 天 |
| P1-f | 设置并入 DSH 设置页 | 发现性 | 2–3 天 |
| P2-g | UI i18n（zh/en） | 覆盖英文用户 | 2 天 |
| P2-h | 帧时统一到 ~24 fps 并复测 CPU | 流畅度 | 需重测解码开销 |

本轮已经落地的是 P0-a 的一半（静态立绘）与 P1-e 的一部分，见 [本轮优化记录](optimization-2026-12-13.md)。
