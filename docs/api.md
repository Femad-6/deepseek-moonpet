# 状态接口（给其他插件与外部程序）

MoonPet 把「宠物现在在做什么」当成一份可订阅的状态，而不是只属于自己挂件的一份私有数据。两条通道内容相同：

| 通道 | 给谁用 | 入口 |
|---|---|---|
| Cordis 服务 | 同进程里的其他 DSH 插件 | `ctx.moonpet` |
| Server-Sent Events | 页面外的东西：直播叠加、壁纸引擎桥接、第二个窗口、脚本 | `GET /dsh-moonpet/api/events` |

两条通道都是**只读**：它们不改变配置，不触发动作，不调用模型。

## 1. 状态快照

```json
{
  "status": "thinking",
  "activeCount": 1,
  "enabled": true,
  "sprite": {
    "file": "thinking.webp",
    "url": "/dsh-moonpet/asset/sprite?pack=whale&file=thinking.webp&v=…",
    "size": { "w": 384, "h": 512 },
    "crop": { "x": 0, "y": 0, "w": 1, "h": 1 },
    "pack": "whale"
  },
  "motions": [{ "id": "wave", "name": "招手", "timings": [75, 75], "pages": [{ "file": "opt/wave.webp", "url": "…" }] }]
}
```

| 字段 | 说明 |
|---|---|
| `status` | `idle` / `thinking` / `working` / `waiting` / `done` / `error` / `stopped` / `offline` |
| `activeCount` | 同时工作的会话数（主会话与子代理合并计数，`waiting` 优先） |
| `waiting` | `[{ "sessionId": "…", "approvals": 1 }]`：正在等待用户审批的会话与各自的待批数量 |
| `enabled` | 该 pack 是否声明了 `pet.json` 状态映射；`false` 时其余字段可能缺失 |
| `sprite` | 当前立绘；`crop` 是 `0–1` 归一化的可见区域，`size` 是原图像素尺寸 |
| `motions` | 可用动作目录；`url` 可直接取图，`timings` 是每帧毫秒 |

`status` 的语义来自会话事件（回合开始、工具调用、待审批、回合结束），不是页面状态：聚合的是**已加载会话**。

## 2. 订阅（同进程插件）

在依赖里声明 `moonpet`，然后：

```js
export const inject = ['moonpet']

export function apply(ctx) {
  // 只想知道现在是什么状态
  const state = ctx.moonpet.getState()

  // 每次真实变化都会回调一次；返回值是取消订阅
  const off = ctx.moonpet.subscribe((event) => {
    // event.seq 单调递增；event.at 是毫秒时间戳；event.state 同上面的快照
    if (event.state.status === 'waiting') showOverlay('有任务在等你确认')
  })

  ctx.on('dispose', off)
}
```

- `ctx.moonpet.version` 当前是 `1`，形状变化时递增；消费方可以据此拒绝不认识的版本。
- 快照按内容去重：一个回合里连发六个工具事件，只要聚合结果没变，只回调一次。
- 某个订阅者抛错不会影响其他订阅者，也不会影响挂件本身。

## 3. 事件流（进程外）

```bash
curl -N http://127.0.0.1:<port>/dsh-moonpet/api/events
```

```js
const source = new EventSource('/dsh-moonpet/api/events')
source.addEventListener('state', (message) => {
  const state = JSON.parse(message.data)   // 与 `getState()` 同形
  console.log(message.lastEventId, state.status)
})
```

- 连接建立后先推一条**当前**状态，之后每次变化推一条 `event: state`。
- `id:` 是单调递增的序号；断线由浏览器按 `retry: 3000` 自动重连，重连后请以新推的第一条为准（服务端不做补发）。
- 每 25 秒一行 `: keep-alive` 注释，便于发现死连接；客户端忽略即可。
- 鉴权沿用宿主同源策略：跨站请求会被拒绝，所以它只对同源页面和本机脚本有用。

## 4. 边界

- 状态是**观察**结果：接口不能代替用户点击、不能批准工具调用、不会让宠物动一下。
- 聚合对象里的 `sprite.url` 指向本插件路由，带 `v=` 缓存令牌；替换素材会换令牌，不需要清缓存。
- 同时启用多个宠物类插件时，彼此状态互不可见；MoonPet 只发布自己的聚合结果。

## 5. 审批跳转（跳转到待确认位置）

- `POST /dsh-moonpet/api/jump`，体 `{ "sessionId": "…" }`：向所有 SSE 订阅者广播 `event: jump`（`data: { seq, sessionId, at }`）。MoonPet 自带的客户端模块监听该事件，调用 `uiWorkspace.openSession(sessionId)`、聚焦窗口并把审批卡片滚入视口。第三方消费者可以忽略此事件。
- 状态快照里的 `waiting: [{ sessionId, approvals }]` 给出正在等待审批的会话；`desktopRunning`、`/api/window` 与 DSH 外桌面窗口已移除（仅保留 DSH 页面内立绘）。

## 6. 角色包导入与仓库登记（P1-d）

- `POST /dsh-moonpet/api/packs/import?name=<zip名>`，请求体是 zip 的原始字节（`application/octet-stream`，上限 64 MB）：解析后安装到 `~/.dsh/dsh-moonpet/packs/<id>/`。
  - 只写入图片 / 音频 / 文本清单（png jpg jpeg webp gif avif bmp wav mp3 ogg oga m4a aac flac json csv md txt）；单文件 ≤16 MB、总量 ≤160 MB、条目 ≤3000、文件 ≤400。
  - 拒绝绝对路径、`..`、`__MACOSX` 与点开头文件；不支持的压缩方式与 zip64 直接报错。
  - zip 根或一层目录内需有 `pack.json` / `pet.json` 或 `sprites/`；缺少 `pet.json` 时按 `idle / thinking / working / waiting / done / error / stopped / offline` 文件名自动生成，缺少 `pack.json` 时生成最小清单。同名包会替换。
  - 返回 `{ ok: true, pack: { id, displayName, files, spriteCount, replaced } }`。
- `POST /dsh-moonpet/api/packs/register`，体 `{ "repo": "owner/repo" }`：GitHub tree API 找浅层 `pack.json/pet.json/sprites/` 目录 → 从 `raw.githubusercontent.com/<owner>/<repo>/HEAD/...` 下载允许的文件 → 安装为 `gh-<owner>-<repo>`；登记记录写入 `~/.dsh/dsh-moonpet/pack-registry.json`。返回 `{ ok: true, pack: { id, displayName, repo, files, spriteCount } }`。GitHub 限流（403/429）时返回中文错误。
- `GET /dsh-moonpet/api/packs/registered`：读取登记记录。
- 导入/登记后插件自动 `invalidate` 角色列表；宠物面板「常用 → 导入角色包（zip） / GitHub 角色包」与 DSH 设置页的 MoonPet 页都调用同一组接口。
