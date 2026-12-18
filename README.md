# Codex_SuperSwarm

**v0.1.2 · Astra 星图**　两名执行者并行处理任务，一名验收者独立复核。出错时只退回对应的任务。看板会保留每次提交、退回理由和验收依据。

![SuperSwarm 协作看板，B 已通过，A 正在修订](examples/board.png)

本例让 A 检查吞吐变化，B 比对并发参数。第 6 条消息中，验收者指出初稿用了未完成的估算值。点击播放，观察 A 如何从 12% 的估算改为 5% 的最终结果，B 的已通过版本保持不变。**压测数值为演示样本**，随仓库提供的[脱敏记录](examples/native-run.json)来自一次真实的 Codex 子代理协作。

## 1　先看回放

已打包的 Demo 可直接用浏览器打开 `SuperSwarm.html`。从源码生成回放需要 Node.js 22.13+，推荐 Node.js 24。请在仓库根目录用 PowerShell 执行。

```powershell
npm.cmd run demo
Start-Process .\dist\SuperSwarm.html
```

离线模式无需安装依赖、登录或调用模型。看板默认打开星图。北极星负责协调，天狼星和织女星分别执行 A、B 两项任务，大角星负责独立验收。星名是界面给角色的称呼。背景星点和刻度只作装饰。

| 视图 | 操作 |
| --- | --- |
| 星图 | 在「全部连线」和「当前消息」间切换。箭头由发送者指向接收者，橙色表示退回，绿色表示通过。点击星星筛选相关消息，点击下方摘要查看原文与依据。按 Esc 退出专注模式。 |
| 概览 | 查看目标、通过数量和待办。展开任务可按顺序核对分派、提交和验收。 |
| 消息板 | 按成员、内容或证据搜索。「验收证据」集中显示依据。有 App Server 记录时，「运行事件」展示整轮状态变化，子代理按首次出现顺序编号。 |
| 成员 | 搜索角色、星名和任务，选择成员查看相关的收发消息与验收结果。 |

![窄侧栏中的概览、按执行者 A 筛选的消息和成员状态](examples/panels.png)

四个视图共用一个播放位置。拖动进度条、逐条前进或以 0.5× 到 2× 的速度回放。实时任务中查看历史时会暂停跟随，点击「跟随」返回最新消息。

## 2　实际跑一轮

使用已登录的 Codex CLI，需要原生子代理和 MCP 能力。先确认 `codex` 和 `node` 在 PATH 中。

```powershell
npm.cmd run probe
npm.cmd run native
```

- `probe` 用临时配置握手并查询默认能力。不会启动模型任务。
- **`native` 会消耗模型额度。** 它在临时目录启动自己的 Codex App Server，以只读沙箱运行固定演示。使用本机登录与现有 Codex 策略，仅向当前进程登记源码里的 Skill 和本地 MCP 服务。不会接管已有聊天或永久安装插件。
- 终端出现 `Live board` 后，在本机浏览器打开后面的完整地址。地址包含随机访问路径，请勿转发。任务结束时本地服务退出，成功后在 `dist/SuperSwarm-native.html` 写入本次回放。失败时已有的导出文件仍是上次记录。
- 回放中的角色和验收内容由协调者登记。独立的运行事件来自 App Server。只有实际观察到三个成员活动、两次不同成员跟进，并验证 B 首版通过、A 退回与第二版通过，脚本才导出。模型调度存在差异，可能无法满足这套演示条件。最长运行约五分钟，可按 Ctrl+C 请求中断。

## 3　作为本地插件安装

这一步可选，会添加个人市场并启用插件。仓库目录需要保留。以下命令使用 npm 安装的 Codex CLI。如果 PATH 中只有桌面版自带的 `codex.exe`，请将命令里的 `codex.cmd` 换成 `codex.exe`。

```powershell
codex.cmd plugin marketplace add (Get-Location).Path
codex.cmd plugin add super-swarm@superswarm-local
codex.cmd plugin list --marketplace superswarm-local --json
```

### 验证会话侧面板

安装或更新后，保存手头工作，完全退出并重新打开桌面应用。**新建本地 Codex 会话**，通过 `@` 选择 **SuperSwarm**。先发送以下请求。

> 测试插件。请在当前会话调用 swarm_board({}) 打开内置示例，不创建任务。

看板应显示「MCP 已连接 · v0.1.2」及「模拟回放」，默认定位在第 6/9 条。示例不会派发子代理。也可在会话的内容标签入口中手动选择 SuperSwarm。只有宿主完成握手后才显示已连接。宿主最终决定显示位置。

要测试真实协作，再发送以下请求。此步骤会使用模型额度。

> 运行 SuperSwarm 演示。派发两名原生执行者和一名独立验收者，只对未通过的任务返工，并打开本次看板。

手动打开会话面板时默认显示模拟样例。点击右上角的「连接任务」（窄栏显示为链环图标），输入协调者返回的 `runId` 可绑定指定任务。面板只刷新指定的记录，完成后停止轮询。若客户端不提供面板，可请求用 `swarm_read` 汇总。

### 更新与排查

已有本地市场时，拉取新版本后只需执行以下两条命令，再按上面的步骤重启并新建会话。保留原来的本地市场路径，不需要卸载。

```powershell
codex.exe plugin add super-swarm@superswarm-local
npm.cmd run check:installed
```

| 现象 | 核对方法 |
| --- | --- |
| 能选中 Skill，四个工具均缺失 | 安装前已打开的会话可能保留旧配置。仅打开新标签或另启 CLI 不会重载原会话。请在重启后的新建本地会话测试。 |
| 工具调用完成，未看见面板 | 确认调用来自当前会话的 `swarm_board`。检查会话内容标签里的 SuperSwarm 入口。独立 App Server 的工具调用不会在桌面原会话中弹出界面。 |
| 面板显示「宿主未连接」 | 记录客户端版本和提示文字。正常连接后会显示版本与连接状态，普通浏览器里的离线回放不连接 MCP。 |
| 只看到示例 | 手动入口使用空参数。点击「连接任务」并填写该任务的 32 位运行 ID，或让当前会话调用 `swarm_board({runId})`。 |

本地市场为目录引用。若安装命令只有 npm 版，将 `codex.exe` 换成 `codex.cmd`。

需要卸载时，可用下面两条命令移除插件和专用市场。

```powershell
codex.cmd plugin remove super-swarm@superswarm-local
codex.cmd plugin marketplace remove superswarm-local
```

## 4　验证和边界

```powershell
npm.cmd test
npm.cmd run check:plugin
npm.cmd run check:turn
npm.cmd run check:refresh
npm.cmd ci --ignore-scripts
npm.cmd run check:ui
```

除界面测试外，以上检查都不依赖 npm 包。Node.js 可能提示其内置 SQLite API 仍处于实验阶段。

- `check:plugin` 在临时配置中安装插件并实际调用四个工具。可选的 `check:installed` 使用当前用户配置，在新开的临时线程读取示例和 HTML，不写入任务或安装插件。两项都不调用模型。
- `check:turn` 在临时配置中使用仅监听本机的模拟模型服务。它通过真实 Codex 首轮工具执行路径检查四个名称、内置示例、面板 URI 和显示偏好，不发送外部模型请求。
- `check:refresh` 使用两个隔离进程复现外部安装。持有旧线程的进程通过 `config/batchWrite` 和 `reloadUserConfig: true` 重载临时用户配置，检查文件内容未变化，并重新调用工具。该测试无法重载正在运行的桌面客户端。
- `check:ui` 使用 Playwright Core 与本机 Edge，也可设置 `$env:BROWSER_CHANNEL='chrome'`。覆盖四个页签、星图连线与文字避让、窄屏、键盘、搜索和回放。四个模拟面板覆盖标准握手、连接失败与重试、乱序响应、任务隔离和兼容模式。

- Windows 验证环境为 Node.js 24.14。桌面内置运行时 0.178.0-alpha.5 和 npm CLI 0.177.4 均通过隔离安装、首轮工具调用与配置重载测试。v0.1.2 已在新建 App Server 线程中校验本机安装，并在 Edge 模拟宿主中使用安装版 HTML 和实际的 `swarm_read` 读取已有记录。**桌面客户端最终的面板展示仍需在本地会话中确认。**
- 手动入口使用 [thread 扩展](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#thread-entrypoint)。[显示模式](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#display-modes)由 HTML 资源声明。另为两个已测 Codex 版本系列提供[工具调用事件的显示提示](https://github.com/openai/codex/blob/rust-v0.178.0-alpha.5/codex-rs/app-server/README.md#mcp-app-ui)。诊断时使用[按线程和服务名定向查询](https://learn.chatgpt.com/docs/app-server)及工具实调。
- 本版限定两个任务。协调者使用原生子代理转交消息，MCP 管理本地记录。Monitor 依据任务状态提示待办。它不会在后台唤醒成员或自动审批。任务状态不代表进程在线，回放不会重复执行工作。
- 插件使用本地 SQLite，按 `SUPERSWARM_DATA`、`PLUGIN_DATA`、`~/.codex-superswarm` 的顺序选择数据目录。运行 ID 用于定位记录，不提供跨用户权限隔离。只提交可分享的摘要与证据，勿写入凭据或私聊。独立演示的临时数据库随进程退出清理。

## English quick start

SuperSwarm coordinates two native Codex workers and an independent reviewer. The included example uses synthetic benchmark data. Run `npm run demo` and open `dist/SuperSwarm.html` for an offline replay. Run `npm run native` for a new model-backed exercise using your Codex allowance. The terminal prints a temporary loopback URL. No runtime packages are required beyond Node.js 22.13+ and, for live runs, an authenticated Codex CLI.

See [Codex subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents), [App Server](https://learn.chatgpt.com/docs/app-server), [plugin packaging](https://developers.openai.com/plugins/build/plugins) and [MCP Extensions](https://developers.openai.com/plugins/build/extensions).
