# Stellaris for Codex

**v0.2.0 · 动态团队**　协调者按交付物和风险选择专业成员。工作中可以增派执行者、交接任务、调整验收名单。星图跟随协作更新，成员退场后仍能查到原始提交、复核意见和版本。

[English quick start](#english-quick-start) · [English screenshot](examples/board-en.png) · [协调者技能](plugins/stellaris/skills/stellaris/SKILL.md)

![一名执行者将修订稿同时送给两位验收者，右上方的环境工程师已经退场](examples/board.png)

## 1　先看回放

下载打包版后，直接用浏览器打开 `Stellaris.html`。从源码生成示例需要 Node.js 22.13+，推荐 Node.js 24。在仓库根目录用 PowerShell 执行以下命令。

```powershell
npm.cmd run demo
Start-Process .\dist\Stellaris.html
```

- **Stellaris.html** 为 22 条消息的模拟回放。默认停在第 15 条的退回意见。点击播放栏最左侧的回转箭头从头观看。第 4 条增派环境工程师，第 11 条该成员退场，第 13 条增派统计复核者，第 16 条将修订稿发给两人，第 17 和 18 条分别收齐两票。
- **Stellaris-recorded.html** 使用[一次真实 Codex 协作的脱敏记录](examples/native-team.json)。4 名子代理先后参加，21 条协作消息、29 条原生事件。消息板的「运行事件」中可以看到一名成员完成后线程被卸载，随后新成员启动。**两份回放中的压测数据均为虚构练习数据。**
- 回放不依赖登录、网络或第三方脚本。右上角 **中文 / English** 切换界面。内置示例提供双语文案，真实记录中的专业职务、消息和证据保留原文。允许本地存储时记住偏好，受限宿主中仅本次生效。

| 视图 | 可以查看的内容 |
| --- | --- |
| 星图 | 每个成员有稳定的星名和外观。亮线表示当前消息，箭头指向接收者。多人评审会显示多条线。退场星变暗，仍可点击。大团队可纵向滚动或用 Tab 访问。 |
| 概览 | 组队理由、任务数量、待办。展开每项任务查看负责人、验收名单、轮次和已同意人数。 |
| 消息板 | 按成员、星名、ID、内容或证据搜索。点击星体查看相关消息。可只显示验收证据。有 App Server 记录时还提供整轮原生事件，按首次观察顺序匿名编号。 |
| 成员 | 按专业、任务或状态搜索。在队人数包含协调者，退场成员单独列出。 |

![同一时刻的任务详情、协作消息与在队及已退场成员](examples/panels.png)

四个视图共用一个回放位置。拖动进度条、逐条前进或以 0.5× 到 2× 的速度回放。可见的 MCP 面板每 1.2 秒读取一次绑定的运行，完成后停止。回看历史不会提前显示后来加入的成员，点击「跟随」回到最新消息。

## 2　动态组队

在已启用 Stellaris 的本地 Codex 会话中，通过 `@` 选择 **Stellaris**，直接描述目标，例如下面的审查请求。

> 用 Stellaris 审查本次改动。按实际风险组队，发现跨模块问题时增派专家，并独立核对测试证据。只读，不修改代码。

协调者分析依赖、独立验收条件和可用并发。小任务可以由一名执行者完成，再让一人独立复核。互不冲突的工作可以并行，需要不同证据时分配多位验收者。成员数由协调者在会话里决定，宿主决定实际并发。原生派发和回收由 Codex 管理，MCP 只记录并展示协调者已确认的操作。

### 记录接口

`stellaris_start` 接收首批已派发的专业成员。以下参数示例会建立一项需两人复核的任务。

```json
{
  "title": "收藏数据迁移",
  "rationale": "数据完整性与回滚能力需要分别复核。",
  "workers": [
    {"id":"DB","role":"数据工程师","task":"迁移收藏记录","reviewers":["QA","OPS"]}
  ],
  "verifiers": [
    {"id":"QA","role":"一致性验收"},
    {"id":"OPS","role":"回滚验收"}
  ]
}
```

`workers` 至少一人。可稍后派验收者。省略某项的 `reviewers` 时默认选择当时全部在队验收者。没有验收者的提交会等待指派。任务的永久键为首位负责人的 ID。成员 ID 用 1–16 位大写英文字母、数字或下划线，以字母开头，C 保留，退场后不复用。

`stellaris_post` 每次传入 `runId`、`action`、`text` 和相应参数。可用 `expectedSeq` 拒绝过期操作。连接中断后先用 `stellaris_read({runId})` 确认状态，避免重复执行。

| 操作 | 语义 |
| --- | --- |
| `add_worker` / `add_verifier` | 传新 `member` 和 `role`。增派执行者时 text 是新任务名，可传 reviewers。增派验收者不会自动改动现有任务。 |
| `set_reviewers` | 指定 task 和完整的 reviewers 名单。待审时改名单会保留提交版本、开启新一轮并清空本轮票数，旧意见仍可回放。禁止通过删人自动过关。 |
| `submit` | 传 task、当前负责人的 member 和 evidence，返回新的 revision 与 round。 |
| `accept` / `reject` | 按指定验收者分别提交 task、member、revision、round 和 evidence。本轮全票同意才通过，一票退回只影响对应任务。旧轮次、重复票、自审和已退场成员的投票会被拒绝。 |
| `note` | 可用 member、to、task 记录实际发生的点对点或广播协作。 |
| `handoff` | 传 task、新 member 与 role，必要时传原作者的 resource。用于接手未完成工作或代替已退场作者修订。沿用任务键，保留既有证据。 |
| `release` | 传 member 和已观察到的 resource。未提交的工作须先交接，未完成的评审职责须先完成或改派。已退场的验收者若需参与复验，先增派新成员并更新名单。 |
| `finish` | 全部任务已验收后明确结束。最后一项通过时仍可增派新任务。结束后不可修改。 |

退场表示结束本次职责。宿主明确报告关闭才登记 `closed`，成员完成且由宿主按需回收时登记 `idle`，未确认时为 `unconfirmed`。只在支持关闭的宿主上调用对应的原生接口。中断不能代替关闭。默认面板没有后台进程扫描器，不会自行唤醒成员或审批结果。

### 运行真实协作练习

使用已登录的 Codex CLI，需要原生子代理和 MCP 能力。先确认 `codex` 和 `node` 在 PATH 中。

```powershell
npm.cmd run probe
npm.cmd run native
```

- `probe` 用临时配置握手并查询能力，不启动模型任务。
- **`native` 会消耗模型额度。** 它在独立临时目录启动 Codex App Server，以只读沙箱运行固定练习，只对该进程注册源码里的技能与 MCP 服务。不会接管已有聊天或永久安装插件。
- 终端出现 `Live board` 后可在本机浏览器打开完整地址。地址包含随机路径，请勿转发。成功后写入 `dist/Stellaris-native.html`。本地服务随演示结束关闭。失败时已有的导出仍是上次记录。
- 练习按 A、B、V、R2 的派发顺序比对原生事件与看板时间，检查 B 提前退场、原 A 修订、原 V 复核及 R2 独立验收。生产任务不受此人数和顺序限制。运行时的模型决策可能不同，未满足条件时脚本不会导出。最长约八分钟，Ctrl+C 可请求中断。

## 3　作为本地插件安装

这一步可选，会添加个人市场并启用插件。仓库目录需要保留。以下命令使用 npm 安装的 Codex CLI。如果 PATH 中只有桌面版自带的 `codex.exe`，请将命令里的 `codex.cmd` 换成 `codex.exe`。

```powershell
codex.cmd plugin marketplace add (Get-Location).Path
codex.cmd plugin add stellaris@stellaris-local
codex.cmd plugin list --marketplace stellaris-local --json
```

### 从 SuperSwarm 迁移

插件 ID 已改为 `stellaris@stellaris-local`，技能为 `stellaris:stellaris`，MCP 服务名为 `stellaris`。新会话使用下面四个工具。引用旧工具名的自定义指令或脚本也要更新。

1. 保留旧版数据目录。在 Codex 中停用旧插件 SuperSwarm。若旧会话还有任务运行，保留它的缓存，等任务结束后再重启桌面端。
2. 用 `codex.cmd plugin marketplace list --json` 核对注册路径。如果此前注册了本项目专用的 `superswarm-local`，执行 `codex.cmd plugin marketplace remove superswarm-local` 取消该注册。旧目录更新过源码时，两个目录都可能显示为 `stellaris-local`，导致安装时选中旧目录。
3. 进入要长期保留的项目目录，执行上面的安装命令。检查输出中 `installed[].source.path` 指向该目录的 `plugins\stellaris`，再运行 `npm.cmd run check:installed`。若已从错误目录安装，先核对并更正市场注册，再执行 `codex.cmd plugin add stellaris@stellaris-local` 更新缓存。

| 旧名称 | 当前名称 | 用途 |
| --- | --- | --- |
| `swarm_board` | `stellaris_board` | 打开内置示例或指定运行 |
| `swarm_start` | `stellaris_start` | 创建协作记录 |
| `swarm_post` | `stellaris_post` | 增派、交接、调整评审、提交、验收、退场与交付 |
| `swarm_read` | `stellaris_read` | 读取指定运行 |

在同一个 Codex 配置下从本仓库的本地市场安装时，Stellaris 会按传入的 `runId` 查找旧库。新任务写入新库，旧任务仍使用原库，新旧版本可交替更新同一条记录。请保留原有数据目录。其他宿主或自定义数据目录可通过下文的环境变量选库。旧的单文件回放仍可独立打开，界面保持导出时的版本。

从 Stellaris 0.1.3 升级时，插件 ID 和工具名保持一致，按下文更新即可。原有 `taskA` 和 `taskB` 请求与旧记录继续使用原双任务流程。要使用动态团队，请用 `workers` 新建运行。

### 验证会话侧面板

安装后，**新建本地 Codex 会话**，通过 `@` 选择 **Stellaris**。先发送以下请求。

> 测试插件。请在当前会话调用 stellaris_board({}) 打开内置示例，不创建任务。

看板应显示「MCP 已连接 · v0.2.0」及「模拟回放」，默认定位在第 15/22 条。示例不会派发子代理。也可在会话的内容标签入口中手动选择 Stellaris。只有宿主完成握手后才显示已连接。宿主最终决定显示位置。若桌面版仍显示旧版本，等其他任务结束并保存工作后，再完全退出、重开并新建会话。

要测试真实协作，再发送以下请求。此步骤会使用模型额度。

> 运行 Stellaris 动态组队演示。先派分析师，按练习增派环境工程师与独立验收者，展示双人验收和退场。

手动打开会话面板时默认显示模拟样例。点击右上角的「连接任务」（窄栏显示为链环图标），输入协调者返回的 `runId` 可绑定指定任务。面板只刷新指定的记录，完成后停止轮询。若客户端不提供面板，可请求用 `stellaris_read` 汇总。

### 更新与排查

已经注册 `stellaris-local` 时，拉取新版本后执行以下命令，再按上面的步骤验证。保留原来的本地市场路径，不需要卸载。

```powershell
codex.exe plugin add stellaris@stellaris-local
npm.cmd run check:installed
```

| 现象 | 核对方法 |
| --- | --- |
| 能选中 Skill，四个工具均缺失 | 安装前已打开的会话可能保留旧配置。仅打开新标签或另启 CLI 不会重载原会话。请在重启后的新建本地会话测试。 |
| 工具调用完成，未看见面板 | 确认调用来自当前会话的 `stellaris_board`。检查会话内容标签里的 Stellaris 入口。独立 App Server 的工具调用不会在桌面原会话中弹出界面。 |
| 面板显示「宿主未连接」 | 记录客户端版本和提示文字。正常连接后会显示版本与连接状态，普通浏览器里的离线回放不连接 MCP。 |
| 只看到示例 | 手动入口使用空参数。点击「连接任务」并填写该任务的 32 位运行 ID，或让当前会话调用 `stellaris_board({runId})`。 |

本地市场为目录引用。若安装命令只有 npm 版，将 `codex.exe` 换成 `codex.cmd`。

需要卸载时，可用下面两条命令移除插件和专用市场。

```powershell
codex.cmd plugin remove stellaris@stellaris-local
codex.cmd plugin marketplace remove stellaris-local
```

## 4　验证和边界

```powershell
npm.cmd test
npm.cmd run check:plugin
npm.cmd run check:turn
npm.cmd run check:refresh
npm.cmd run check:capacity
npm.cmd ci --ignore-scripts
npm.cmd run check:ui
```

除界面测试外，以上检查都不依赖 npm 包。Node.js 可能提示其内置 SQLite API 仍处于实验阶段。

- `check:plugin` 在临时配置中安装插件并实际调用四个工具。可选的 `check:installed` 使用当前用户配置，在新开的临时线程读取示例和 HTML，不写入任务或安装插件。两项都不调用模型。
- `check:turn` 在临时配置中使用仅监听本机的模拟模型服务。它通过真实 Codex 首轮工具执行路径检查四个名称、内置示例、面板 URI 和显示偏好，不发送外部模型请求。
- `check:refresh` 使用两个隔离进程复现外部安装。持有旧线程的进程通过 `config/batchWrite` 和 `reloadUserConfig: true` 重载临时用户配置，检查文件内容未变化，并重新调用工具。该测试无法重载正在运行的桌面客户端。
- `check:capacity` 通过独立配置和本机固定回包验证原生 v2 调度。限制两名子代理同时工作，检查超限处理、完成后复用和宿主回收，再确认新成员启动。不会改变用户的并发配置。
- `check:ui` 使用 Playwright Core 与本机 Edge，也可设置 `$env:BROWSER_CHANNEL='chrome'`。覆盖双语切换、四个视图、星图连线、增派与退场、窄屏、键盘、搜索、交接过渡帧、单条记录接入、回看与实时跟随、连接重试、乱序响应与旧记录。

- Windows 验证环境为 Node.js 24.14。桌面内置运行时 0.178.0-alpha.5 和 npm CLI 0.177.4 都已验证动态工具调用、首轮看板入口、配置重载和原生 v2 容量回收。Edge 沙箱用于测试面板交互。宿主内的最终展示需在本地 Codex 会话中确认。
- 手动入口使用 [thread 扩展](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#thread-entrypoint)。[显示模式](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#display-modes)由 HTML 资源声明。另为两个已测 Codex 版本系列提供[工具调用事件的显示提示](https://github.com/openai/codex/blob/rust-v0.178.0-alpha.5/codex-rs/app-server/README.md#mcp-app-ui)。诊断时使用[按线程和服务名定向查询](https://learn.chatgpt.com/docs/app-server)及工具实调。
- 协调者负责维护成员与原生代理的映射。账本校验身份字段、角色、任务归属、版本和投票条件，不会认证内容作者。只有独立 App Server 演示采集原生运行事件。
- 插件使用本地 SQLite，按 `STELLARIS_DATA`、旧变量 `SUPERSWARM_DATA`、`PLUGIN_DATA`、`~/.codex-stellaris` 的顺序选库。前两个变量显式指定的目录独立使用。Codex 模式只兼容已验证的同一配置下的新旧本地插件目录。独立模式默认可回查 `~/.codex-superswarm`。运行 ID 用于定位记录，不提供跨用户权限隔离。只提交可分享的摘要与证据，勿写入凭据或私聊。独立演示的临时数据库随进程退出清理。

## English quick start

Stellaris for Codex lets the coordinator choose specialists for each task, add workers or reviewers mid-run, and hand work over when a member leaves. The star map follows the event history. A submission passes when all assigned reviewers approve the same revision and round. Changing the panel during review starts a new round and preserves earlier evidence.

Switch from 中文 to English at the top right. Original work and evidence stay in their source language. Run `npm run demo` to generate the bilingual simulation in `dist/Stellaris.html` and a sanitized real session in `dist/Stellaris-recorded.html`. Use the leftmost replay button to watch the team assemble. The measurements in both files are fictional. `npm run native` performs a new model-backed exercise using your Codex allowance. Node.js 22.13+ is required to run the tools. No runtime packages are needed.

The plugin ID is `stellaris@stellaris-local`. Open the example with `stellaris_board({})`. To view an existing run, pass its original `runId`. Keep the previous data directory for backwards compatibility. When upgrading, disable SuperSwarm and unregister its dedicated `superswarm-local` marketplace before installing from the new checkout. Check that `installed[].source.path` points to the intended copy of `plugins/stellaris`. Leave the old cache in place while earlier sessions are running. Member release is distinct from thread shutdown. The coordinator uses the available native controls and reports the observed state. Codex may unload completed threads when new work arrives.

See [Codex subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents), [App Server](https://learn.chatgpt.com/docs/app-server), [plugin packaging](https://developers.openai.com/plugins/build/plugins) and [MCP Extensions](https://developers.openai.com/plugins/build/extensions).
