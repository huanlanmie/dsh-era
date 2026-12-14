# 关键决策

完整论证见上一级的 `../ERA_DSH_插件开发计划.md` 第 6 节与 `../ERA_配置化方案.md`。本表是工程内的索引：代码注释里的 `D1`–`D12` 指向这里。

| 编号 | 决策 | 落点 | 状态 |
|---|---|---|---|
| D1 | v1 直接调用原样 vendored 的 `futs.search`；事件通过包装 `generate_fn` / `execute_fn` 获得，并用上游纯函数在镜像树上重算 PUCT 表 | `python/src/era_runner/vendor/era/futs.py`（不改）、`engine/` | M1 实现 |
| D2 | 任务声明 `direction`；`search_score = raw` 或 `-raw`；失败取 `failure_score`，违反保护线取 `violation_score`；三者都落盘 | `protocol/task_spec.py`（`SearchSpec`、`MetricSpec.direction`）、`events.ScoredData` | 协议已定，M1 实现映射 |
| D3 | 失败节点被再选为父节点时，把上次报错日志喂给模型做修复 | `engine/interfaces.GenerationContext.last_error_log` | M1 |
| D4 | 按程序哈希缓存分数，重复程序不重复执行 | `SearchSpec.dedupe_by_program_hash`、`ScoredData.cached` | M1 |
| D5 | Host↔Client 用 `ctx.webServer` 前缀路由 `/era/api/<method>` + 信封 + 信任围栏；客户端只经 `EraClient` | `plugin/src/routes.ts`、`era-client.ts`、`trust-fence.ts` | M3 |
| D6 | 看板主入口是官方左侧栏全局面板（`key = 'era'`）；另留 dsh-better-sidebar 标签页适配器，复用同一组件 | `plugin/src/client/index.ts` | M4（槽名 M0 核对） |
| D7 | v1 的对话工具只读：列出运行、查看运行、查看候选（差异卡片）、比较候选 | `plugin/src/tools.ts` | M3 |
| D8 | 事实源在 Python 侧（`events.jsonl`）；DSH 侧持久化的是设置存储（D13：服务器、模型、常规设置），密钥只存环境变量名或设置文件；运行不依赖 DSH 进程内存 | `plugin/src/settings.ts` | M3，配置化阶段 1 改写 |
| D9 | `local` 目标由插件拉起并守护 `era serve`，卸载时回收；`ssh` 目标由插件维持隧道；搜索是服务的子进程，DSH 与服务重启不影响 | `plugin/src/supervisor.ts`、`tunnels.ts`、`registry.ts` | M2 / M3 |
| D10 | 生成器可插拔：`Generator.draw(problem, parent, parent_score, context) -> CandidateDraft`；v1 为 OpenAI 兼容接口；输出结构化，解析失败有限次重试 | `engine/interfaces.py` | M1 |
| D11 | 任务 = 声明式 `task.yaml` + 任务文件；候选是单文件程序。v1（D11 原文）靠适配器 id；v2（D15）靠模板与评估方式 | `protocol/task_spec.py`、`tasks/` | 协议 v2 已落地 |
| D12 | 锁定 DSH 0.3.0-rc.1（`engines.dsh: ">=0.3.0-rc.1 <0.4.0-0"`）与 ERA `012c2d39…` | `plugin/package.json`、`vendor/era/VENDORED.md`、`docs/dsh-0.3.0-rc.1-check.md` | 已落地（初版锁定 0.2.2-rc.5，后适配到 0.3.0-rc.1，0.2.x 不再受支持） |
| D13 | **一切在看板里配置。** 宿主半有一个设置存储（`<DSH home>/era/settings.json`：原子写、`.bak`、整体校验），服务器 / 模型 / 常规设置都从看板改；保存即生效（加服务器立刻建隧道），`cordis.patch.yml` 只在首次启动时迁移一次。密钥可以存在这个文件里（仅本人可读、永不再显示），也可以继续来自环境变量 | `plugin/src/settings.ts`、`index.ts`、`client/pages/ServersPage.tsx`、`ModelPage.tsx` | 配置化阶段 1 |
| D14 | **执行目标是三种资源之一**：本机（插件拉起并守护服务）、ssh（插件维持 `ssh -N -L` 隧道，可从看板一键部署）、url（只连接）。每个服务方法带 `target`；模型配置与密钥随每次运行下发（只在内存里过一遍，不落盘） | `plugin/src/registry.ts`、`deploy.ts`、`ssh.ts`、`routes.ts` | 配置化阶段 1 |
| D15 | **任务协议 v2：模板，不是适配器。** 任务只选执行模板（`python_function` / `script` / `trainer` / `notebook`）与评估方式（`metrics_json` / `stdout_json` / `script`），其余都是任务文件夹里的文件；输入与 `{占位符}`、一次性 `prepare`、`ERA_PROGRESS` 进度约定。v1 仍可加载 | `protocol/task_spec.py`、`engine/templates.py`、`engine/runtime.py` | 配置化阶段 2 |
| D16 | **看板定义任务，服务写 `task.yaml`。** 浏览器半不解析 YAML：`tasks/import` 接受 JSON 的 `spec`，`tasks/{id}/files` 返回解析后的 `spec`；向导只在这两者之间映射 | `service/taskstore.py`、`client/taskspec.ts`、`components/TaskWizard.tsx` | 配置化阶段 2 |
| D17 | **任务的三个根**：用户根（看板创建，git 提交）→ 同步根（推送来的副本，`sync: true`，不提交）→ 内置根（只读）。同名时靠前的胜出，所以一次部署更新了内置任务后不会被旧副本挡住 | `service/taskstore.py` | 配置化阶段 3 |
| D18 | **目录选择弹窗与真实默认路径提示**：凡是填目录/文件的位置都配「浏览…」弹窗，既支持已在线目标（服务 `GET /fs` + `POST /fs/mkdir`），也支持未部署或旧版本服务（本机 `node:fs`、SSH 目标经 `ssh` 兜底）；表单留空提示直接向宿主查询该目标的真实默认路径（`targets.defaults`） | `python/src/era_runner/service/fs.py`、`plugin/src/localfs.ts`、`ssh.ts`、`client/components/PathPicker.tsx`、`PathField.tsx` | 已落地 |
| D19 | **SSH 账号密码登录 + 首次指纹确认**：不引入新运行依赖，直接走 OpenSSH 的 `SSH_ASKPASS` + `SSH_ASKPASS_REQUIRE=force`，由插件在数据目录下写一个不含密码的助手脚本，从子进程环境变量读取密码；密码默认写入仅本人可读的 `settings.json`（可选「只在本次运行中记住」），视图永不回显。首次遇到陌生主机时先 `ssh-keyscan` 展示 SHA256 指纹，用户勾选确认后再写入插件专用的 `known_hosts`（不改用户自己的 `~/.ssh/known_hosts`）。仅在测试依赖中引入 `ssh2` 用于端到端测试 | `plugin/src/ssh.ts`、`settings.ts`、`deploy.ts`、`client/pages/ServersPage.tsx`、`test/sshpassword.test.ts` | 已落地 |
| D20 | **对话工具声明 `host: 'independent'`**。DSH 0.2.3 起工具要声明自己在哪台机器上运行，省略表示只在本地主机可用、指向别的执行主机的调用会失败。ERA 工具读的是插件选定的执行目标（本机或某条 SSH 隧道），由工具自己决定读哪台机器，所以声明为与执行主机无关 | `plugin/src/tools.ts`、`test/tools.integration.test.ts` | 已落地 |

## 落地时对计划的两处修正

1. **`engines.dsh` 的上界写成 `<0.4.0-0`**（锁定 0.2.2-rc.5 时是 `<0.2.3-0`，道理相同）。semver 里 `0.4.0-alpha.1 < 0.4.0`，写成 `<0.4.0` 会把 0.4.0 的预发布版也放进来；`0.4.0-0` 排在所有 `0.4.0-*` 预发布版之前。
2. **`problem.editable` 不参与「任务文件是否存在」的检查**。它命名的是候选在运行工作区里替换的文件，不是随任务发布的文件（基线程序在 `problem.initial_solution`）。这是骨架测试抓到的缺陷。

## 留给 M0 核对的事实

- 浏览器端的平台模块表、侧栏槽名（`main`、`sidebar.panellist`）与 `ctx.layout`、React 主版本：已核对，当前版本的结论在 `dsh-0.3.0-rc.1-check.md`（模块表在 `plugin/tsdown.config.ts` 的 `CLIENT_EXTERNALS`；React 自 DSH 0.2.3 起是 19）。
- 插件注册的工具在 agent preset 下是否对模型可见。
