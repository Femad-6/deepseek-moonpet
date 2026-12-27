# 自定义 MoonPet

## 多帧空闲动作

四位角色还附带用户确认的 A 版动作语音，单独开关、台词与自定义方式见 [动作语音](motion-voices.md)。

0.1.9 为鲸蓝、樱铃、星璃、森柚各增加六组静音动作。设置中的「空闲随机动作」默认开启，可关闭或点击「预览动作」立即预览；预览遵守任务、对话与减少动态效果的优先级。窗口隐藏不补播积压动作。任务聚合状态保持原义，动作不会写入 spriteFile 配置或触发模型调用。

角色包可在根目录添加 `motions.json` 数组，图集放在独立 `motions/` 目录（不能放进普通 sprites 随机池）。每项包含 `id`、`name`、`file`、`columns`、`rows`、`frames` 和逐帧毫秒数组 `timings`；帧数须等于行列乘积，2–60 帧，每帧 40–3000 毫秒，总时长不超过 15 秒。允许包内 PNG 或 WebP 图集（含 `motions/opt/` 一层子目录），单图不超过 8 MiB。想让播放用另一份编码而不改清单时，在该项的 `alternates` 里写 `{"原页名.png": "opt/原页名.webp"}`：候选尺寸须与原页一致才生效，否则回落原页。非均匀行距可用 `rowRanges` 指定每行的 `[开始Y,结束Y]`；原图与坐标须匹配。无动作清单、素材缺失或非法数据时保留普通状态立绘。用户同名角色包整体覆盖内置包，动作也以用户包为准。

内置角色把 WebP 作为发布格式（`pet.json` 直接指向 `.webp`，PNG 原稿只留在仓库）。你自己的包保持 PNG 也能正常工作；如果想减轻体积又不改配置，可在 `sprites/opt/<同名>.webp` 放一份派生——浏览器支持解码时用它，否则继续取 PNG，两者由 Host 协商。

用户素材目录：`~/.dsh/dsh-moonpet/packs/<id>`。配置：`~/.dsh/.dsh-moonpet.json`。

```json
{
  "id": "my-character",
  "displayName": "我的角色",
  "defaultSprite": "idle.png"
}
```

把这个文件保存为角色包的 `pack.json`，图片放在 `sprites/`，再添加 README 中示例格式的 `pet.json`。素材与状态映射每次请求读取，刷新可更新图片；直接手改全局配置需要重启，因为运行中配置保存在内存。UI 设置实时生效。

| 状态 | 来源 |
|---|---|
| idle | 没有活动回合，或六秒终态提示结束 |
| thinking | `turn/start`，或所有工具结果已返回 |
| working | 一个或多个 `tool/call` 未匹配 `tool/result` |
| waiting | `approval/asked` 未匹配 `approval/decided` |
| done | `turn/end` 的 reason.kind 是 completed |
| error | reason.kind 是 error |
| stopped | 其他结束原因，包括 aborted / blocked |
| offline | 客户端无法轮询本地插件 |

等待审批优先于工作和思考。活动回合不会被别的会话的完成事件覆盖；tool 结果使用真实 Harness 的 `message.toolCallId` 配对。没有状态映射的普通角色包仍可作为普通挂件使用。

角色包的目录名就是 ID。用户包与内置包重名时整体覆盖，不会合并。图片支持 PNG、JPG、WebP、GIF、AVIF、BMP；动画 WebP/GIF 可作为素材，但本版默认 PNG 通过 CSS 添加轻微动作。

语音是可选功能，音频放在 `voices/`，台词放在 UTF-8 `script.csv`：

```csv
clip,chapter,speaker_jp,japanese,chinese,english,sec
hello,1,,,你好，今天一起完成任务吧。,Let's take one step at a time.,1.5
```

`hello` 对应 `hello.wav` 等文件名主干；台词语言只切换文本，不翻译音频。状态变化不会自动播放语音。四位内置角色提供独立的动作语音，点击台词仍使用所选语音包。

字幕选项支持中文、英文、日文；英文文本填写在 `english` 列。实际英语发音需要英语音频文件，修改字幕选项不会改变现有音频。

完整的 12 句三语励志字幕示例见 [motivational-subtitles.csv](motivational-subtitles.csv)。每个语言列应填写对应译文；不要把同一段英文重复填进中／日列，否则切换字幕仍会得到英文。只需日文字幕时，可以使用中文或英文语音包配合日文文本，不需要日文音频。

在 `ui/` 目录可以覆盖 `dialog.png`、`dialog.json`、`settings.png` 和 `click.wav`。设置面板专注常用功能，底图、透明度和对话框位置等细节通过文件配置。

新版面板将状态联动、大小、音量和语音自动播放放在常用区域；字幕语言、字幕大小和角色／语音包放在默认折叠的「字幕与资源」。播放顺序继续使用现有配置，默认洗牌。

`pricingFile` 可指向自定义价格 JSON。内置费率是历史快照，金额仅作为估算；实际扣费以供应商账单为准。

## 预览版的多页映射

0.1.10-preview.2 支持 pages 字符串数组，或每页声明 `{file, columns, rows}`。不提供 frameMap 时，各页像素尺寸和网格必须等于顶层，帧数等于所有网格总数；提供 frameMap 时，每项 `{page, cell}` 明确选择已声明页中的合法格，可用1×1原立牌页作为起止帧。registration.reference 和 registration.frames 定义显示尺度及偏移；可选 overflow 的上下左右数值均不超过相应参考尺寸的一半，用于容纳抬手或腾空，不改变原身体锚点。清单上限128KiB。

设置中的「选择预览动作」可选择任意已声明动作，手动预览仍遵守任务、对话、隐藏窗口与减少动态效果的优先级。
