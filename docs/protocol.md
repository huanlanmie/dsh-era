# 契约：任务协议 · 事件 · HTTP API · DSH 路由 · 工具

本文件是 dsh-era 的契约。同一份契约有三处实现，改动任何一处都要同步另外两处：

| 位置 | 形式 |
|---|---|
| `python/src/era_runner/protocol/` | pydantic 模型（校验的事实源） |
| `plugin/src/wire.ts` | zod schema 与推断类型（宿主半校验，浏览器半只用类型） |
| 本文 | 人读的说明 |

编号 D1–D12 见 [`decisions.md`](decisions.md)。

## 1. 任务协议（`task.yaml`）

一个任务 = 一个文件夹：`task.yaml` 加任务文件（问题描述、初始方案、数据、启动脚本、评估脚本）。候选永远是**单文件**：它替换运行工作区里的 `problem.editable[0]`；这个文件里必须有什么，由执行模板决定（D11）。

协议有两个版本。**v2**（新任务）只选一个执行模板和一种评估方式，引擎里没有针对某个任务的适配器代码；**v1**（原始协议，按适配器 id 运行）仍然可以加载，旧运行和旧安装不受影响。

### 1.1 v2：模板与评估方式

```yaml
schema_version: 2
id: cpu_regression                 # ^[a-z0-9][a-z0-9_-]*$，也是文件夹名
title: …
summary: …
archived: false                    # 归档的任务可读、历史运行可看，但不能开始新运行
problem:
  description_file: problem.md            # 给模型看的问题描述
  initial_solution: initial_solution.py   # 基线（搜索树的根，C00）：候选文件的初始内容
  editable: [solution.py]                 # 恰好一项：候选在工作区里替换的文件
  research_materials: []                  # 可选：交给模型的参考资料
executor:
  template: python_function       # python_function | script | trainer | notebook
  inputs:                          # 命名的输入（文件或目录），名字是标识符
    train: data/train.csv          # 简写 = {source: task, path: data/train.csv}
    test: {source: data, path: local_test.csv}
  prepare: "{python} {task}/prepare_split.py --out {data}"   # 可选：首次运行前执行一次
  env: {}                          # 环境变量
  budget: {timeout_sec: 60, retries: 0}
  seed: 123
  python: null                     # 可选：运行候选的解释器，默认服务自己的
  function:                        # 只属于 python_function
    entry_point: train_and_predict
    arguments: [train, test]       # 按顺序传给函数的输入名（路径）
    returns: predictions           # predictions | metrics | none
    output: predictions.npy
evaluator:
  kind: script                     # metrics_json | stdout_json | script
  script: evaluate.py              # 只属于 script
  command: null                    # 可选：评估命令模板
  metrics_file: "{out}/metrics.json"   # 只属于 metrics_json
  version: playground-s3e1-local-split-80-20   # 数据与评估版本，写进每个候选记录
  config: {}                       # 任意 JSON，评估脚本通过 ERA_EVALUATOR_CONFIG 读取
metrics:                           # 至少一项，恰好一项 primary
  - {name: rmse, label: RMSE, unit: "", direction: min, primary: true}
guards: []                         # 保护线；locked=false 的保护线让任务「未就绪」
baseline: null                     # 可选：同预算基线值，键必须是已声明的指标
search:
  num_iterations: 5
  c_puct: 1.0
  failure_score: -1000000.0        # 执行失败时的搜索分数（必须有限）
  violation_score: -1000000.0      # 违反保护线时的搜索分数（不低于 failure_score）
  dedupe_by_program_hash: true     # D4
```

`metrics`、`guards`、`baseline`、`search` 与 v1 相同。

**执行模板**（`executor.template`；`executor` 里只能有该模板对应的那一段）：

| 模板 | 候选文件是什么 | 引擎怎么运行它 |
|---|---|---|
| `python_function` | 一个 Python 模块，定义 `function.entry_point` | 独立进程（`python -I`）加载它，用 `arguments` 对应输入的**路径**调用函数；返回预测数组则存为 `{out}/<output>`，返回字典则存为 `{out}/metrics.json` |
| `script` | 任何文件（脚本或配置） | 按 `script.command` 模板分词后直接运行（无 shell）；工作目录是候选目录或（`cwd: task`）任务目录 |
| `trainer` | 一个 Python 模块，定义 `trainer.class_name` 类 | 运行任务自带的 `trainer.launcher`：`{python} <launcher> --candidate-file … --class-name … --epochs N --seed S --out … --work … --data … --input name=path …` |
| `notebook` | `notebook.file` 里带 `notebook.cell_tag` 标记的那个 cell 的内容 | 替换该 cell 后逐 cell 执行整个 notebook（`python -m era_runner.engine.notebook_exec`，需要 `notebook` extra） |

**输入与占位符**。`inputs` 的每一项有名字、`source`（`task` 任务目录 / `data` 准备数据目录 / `server` 服务器上的绝对路径）和 `path`。命令与路径里的 `{名字}` 会被替换成路径：`{task}` 任务目录（只读）、`{data}` 任务准备好的数据目录、`{candidate}` 候选工作目录、`{candidate_file}` 候选文件、`{out}` 候选的输出目录、`{work}` 候选的临时目录、`{python}` 解释器，以及每个输入的名字。这些名字不能用作输入名。分词规则：空白分隔，引号成组，反斜杠是字面量（Windows 路径）；未知的 `{名字}` 是错误。

**准备命令**（`prepare`）：每个运行目录在首次需要时执行一次，工作目录是 `{data}`，输出写到 `{data}/prepare.log`；以命令和任务文件的指纹为标记，任务文件变了会重新执行。失败则任务「未就绪」，原因带日志尾部。

**环境变量**。候选、启动脚本、评估脚本看到的变量是：最小系统变量 + `executor.env` + `ERA_TASK`、`ERA_DATA`、`ERA_CANDIDATE`、`ERA_OUT`、`ERA_WORK`、`ERA_SEED`、每个输入的 `ERA_INPUT_<NAME>`（大写）、`PYTHONPATH`（任务自己的，后面跟上 era_runner 包所在目录——启动脚本和评估脚本因此可以在别的解释器里 `from era_runner.engine import runtime`）。

**评估方式**（`evaluator.kind`；评估逻辑永远在候选之外，也不进给模型的提示词）：

| 方式 | 指标从哪里来 |
|---|---|
| `metrics_json` | `metrics_file`（默认 `{out}/metrics.json`）里的 JSON 对象，数值字段（嵌套用 `.` 连接） |
| `stdout_json` | 候选在标准输出打印的**最后一个** JSON 对象（`ERA_PROGRESS` 行不算） |
| `script` | 运行任务自带的 `evaluator.script`：默认命令 `{python} {script} --candidate {candidate} --out {out} --work {work} --data {data}` 加每个输入的 `--input name=path`；读它打印的最后一个 JSON 对象，没有则读 `{out}/metrics.json`。`evaluator.config` 另写到 `{out}/era_evaluator_config.json` |

声明的指标缺任何一个、或值是 NaN/inf，都是评估失败。

**进度约定**：候选的标准输出里的一行 `ERA_PROGRESS {"epoch": 3, "epochs": 50, "loss": 0.42, …}` 成为一条 `attempt.progress` 事件；`epoch`/`epochs`/`completed`/`total`/`message` 是约定字段，其余数值进 `metrics`。`era_runner.engine.runtime.report_progress()` 打印这一行；启动脚本和评估脚本还可以用 `runtime.parse_flags()` / `parse_evaluator_flags()`、`runtime.inputs()`、`runtime.write_metrics()`。

**程序契约**（写进给模型的提示词）由模板决定：`python_function` 要求定义 `entry_point(arguments)`；`script` 给出运行命令；`trainer` 要求定义 `class_name` 并说明启动脚本；`notebook` 说明 cell 标记。没有入口名的模板（`script`、`notebook`）不校验候选文件的语法。

**校验规则**（`TaskSpecV2`）：

- 模板段必须存在且只能是当前模板的那一段；`function.arguments` 必须是已声明的输入；输入名是标识符且不与占位符重名。
- `script` 评估必须有 `evaluator.script`；其他方式不能有 `script`/`command`。
- 指标、保护线、基线、分数的规则与 v1 相同；未知字段一律拒绝。
- `TaskSpec.blockers(task_dir)` 返回不能启动运行的原因：缺少任务文件、`source: task` 的输入不存在、`source: server` 的路径不是绝对路径、存在未锁定的保护线、任务已归档。空列表表示就绪。

### 1.2 v1（仍然可加载）

```yaml
schema_version: 1
problem: {…, entry_point: train_and_predict}   # 候选必须定义的符号
executor: {runner: python_subprocess, …}       # 适配器 id
evaluator: {evaluator: rmse, …}                # 适配器 id
```

v1 的任务由 `era_runner.engine.adapters.registry` 按适配器 id 解析（`python_subprocess` + `rmse`）。它没有模板段，其余字段与 v2 相同。`TaskSpec.entry_point` 在 v1 里是 `problem.entry_point`，在 v2 里是 `function.entry_point` 或 `trainer.class_name`。

评分（D2）：FUTS 最大化搜索分数。`direction: max` 时 `search_score = 原始值`，`direction: min` 时 `search_score = -原始值`。执行失败取 `failure_score`；违反任一保护线取 `violation_score`。原始指标、搜索分数、保护线判定与理由三者都落盘，界面只展示原始单位。

## 2. 事件（`events.jsonl`）

### 身份

| 字段 | 含义 |
|---|---|
| `run_id` | 一次完整搜索 |
| `iteration` | 一次 ERA 扩展（看板的一轮）；`0` 表示基线 |
| `candidate_id` | `C01`、`C02`…；`C00` 是基线 |
| `parent_id` | 父候选 |
| `attempt_id` | 一次实际执行或重试，如 `C03-a1` |
| `epoch` | 候选内部的进度 |

### 状态

- 候选：`queued → generating → executing → evaluating → completed | failed | stopped`
- 运行：`queued | running | completed | failed | stopped`（`queued`：目标上的执行名额已满，在排队）

### 信封

每一行是一个 JSON 对象：`{ schema_version: 1, seq, time, run_id, type, data }`。`seq` 从 1 起单调递增；读取方按顺序折叠事件重建状态，刷新或重连后用 `since=<seq>` 补齐。

### 事件类型

| `type` | `data` 的字段 | 何时写入 |
|---|---|---|
| `run.created` | `task_id, num_iterations, c_puct, era_commit, generator, config_hash` | 运行创建（`num_iterations` 可以是 0：只试跑基线） |
| `baseline.evaluated` | 同 `candidate.evaluated`，`iteration = 0` | 基线程序评分完成 |
| `iteration.started` | `iteration, parent_id, num_nodes, puct[]` | FUTS 选出父节点。`puct[]` 是全部节点的 `candidate_id, rank_score, num_visits, puct` |
| `candidate.generated` | `candidate_id, iteration, parent_id, hypothesis, changes[], program_hash, model, usage{}, attempt, raw_response_path` | 生成器返回一个候选 |
| `attempt.started` | `candidate_id, attempt_id, stage: execute \| evaluate` | 一次尝试开始 |
| `attempt.progress` | `candidate_id, attempt_id, epoch?, epochs?, completed?, total?, metrics{}, message` | 候选打印了 `ERA_PROGRESS` 行 |
| `attempt.finished` | `candidate_id, attempt_id, stage, exit_code?, duration_sec` | 一次尝试结束 |
| `candidate.evaluated` | `candidate_id, iteration, metrics{}, primary_metric, primary_value, search_score, guards[], cached, duration_sec?, artifacts[]` | 候选评分完成。`cached` 表示分数来自程序哈希缓存（D4） |
| `candidate.failed` | `candidate_id, iteration, attempt_id?, stage: generate \| execute \| evaluate, reason, log_path?, parent_id?` | 候选失败；失败节点留在树里。`parent_id` 是它本要改进的候选（生成阶段就失败时，这是它父方案的唯一来源） |
| `iteration.completed` | `iteration, candidate_id, best_id, best_value` | 一轮结束 |
| `run.completed` | `best_id, best_value, iterations_completed` | 搜索正常结束 |
| `run.stopped` | `reason, by: user \| system` | 用户或系统停止 |
| `run.error` | `message, fatal` | 运行级错误（基线失败也是一种） |

公共子结构：

- `GuardVerdict`：`{ metric, op, value, actual, passed, reason }`
- `ArtifactRef`：`{ kind: program | diff | log | config | checkpoint | eval | other, path, label, size_bytes? }`，`path` 相对运行目录

停止的约定：被停止的候选不发 `candidate.failed`，只发 `attempt.finished`（`exit_code` 为空）；随后 `run.stopped` 把所有仍在进行中的候选（`queued / generating / executing / evaluating`）收为 `stopped`。已完成的候选保持原状。

「最佳候选」的口径：搜索分数最高者（FUTS 自己的准则，基线 C00 也参与比较）。正常结束的运行以 `run.completed.best_id` 为准；其余状态（运行中、已停止、失败）每次折叠都重新计算，所以它总是跟着最新结果走。

候选记录（`candidate.evaluated` 事件与候选详情接口）按调研文档保存：指标、保护线判定与理由、起止时间、代码 commit、配置、随机种子、实际训练步数、数据与评估版本、产物路径。

## 3. HTTP API（era-runner）

前缀 `/era/api`。请求体与响应体都是 JSON。可选 Bearer token（环境变量名由插件设置给出）。响应是资源本身；信封属于 DSH 宿主路由。

| 方法与路径 | 请求 | 响应 | 说明 |
|---|---|---|---|
| `GET /health` | — | `HealthResponse { service, version, era_commit, python, tasks_dir, runs_dir, generator, max_active_runs, tasks, hostname, gpus[], active_runs, queued_runs }` | `gpus[]`：`{ index, name, memory_total_mb, memory_used_mb?, utilization_pct? }`，来自 nvidia-smi（缓存 10 秒） |
| `GET /tasks` | — | `TaskSummary[]` | 三个任务根里的全部任务，按名字去重，用户根优先 |
| `GET /tasks/{task_id}/files` | — | `TaskFilesResponse { task_id, files, hash, spec }` | 任务包（文本文件，含 `data/`）；`spec` 是解析后的 `task.yaml`（JSON） |
| `POST /tasks/import` | `{ task_id, files, spec?, sync? }` | `TaskImportResponse { task_id, hash, files, ready, blockers, version }` | `spec` 给出时由服务写成 `task.yaml`（`files` 里就不需要它）；`sync: true` 是从别的目标推送来的副本，进同步根，不做版本提交。包不合法 400；`task_id` 必须等于文件夹名 |
| `DELETE /tasks/{task_id}` | — | `{ deleted: true }` | 只能删用户根里的任务；其他 404 |
| `POST /tasks/{task_id}/validate` | `{ env? }` | `RunSummary`（202） | 只试跑基线（`num_iterations = 0`），不调用模型，不需要密钥 |
| `POST /runs` | `CreateRunRequest { task_id, iterations?, label?, baseline_only?, env? }` | `RunSummary`（202；名额已满时 `queued`） | `env` 只给工作进程（生成器配置与密钥），永远不落盘：`request.json` 只记变量名。启动前检查任务就绪、模板可构建、生成器配置、脚本目录与并发上限，任何一项不满足都是 4xx 且不留下运行目录 |
| `GET /runs` | — | `RunSummary[]`（新的在前） | |
| `GET /runs/{run_id}` | — | `RunSummary` | 工作进程已不在的「运行中」运行会被改报为 `failed`；只有空壳、从未记录工作进程的运行在 120 秒宽限期后同样报 `failed`（不再占名额） |
| `GET /runs/{run_id}/events` | 查询参数 `since`（≥0，默认 0）、`limit`（1–5000，默认 500） | `EventsPage { run_id, events[], last_seq, next_seq? }` | |
| `GET /runs/{run_id}/candidates/{candidate_id}` | — | `CandidateDetail` | 候选记录尚未产生时 404 |
| `GET /runs/{run_id}/compare` | 查询参数 `a`、`b` | `CompareResult { run_id, a, b, metric_deltas }` | |
| `GET /runs/{run_id}/files` | 查询参数 `path`、`max_bytes`（1–8 MiB，默认 256 KiB） | `FileContent` | 路径必须落在运行目录内，工作区的 `.git` 不可读，文本保留末尾，超限的二进制文件返回 413 |
| `POST /runs/{run_id}/stop` | — | `StopRunResponse` | 写入运行目录的 `STOP` 文件，运行已结束则 `accepted: false` |
| `GET /fs` | 查询参数 `path`（默认 `~`）、`files`（默认 `false`） | `FsListing { path, parent?, home, entries[], truncated }` | 列出该服务器上的目录（`files=true` 时也列文件），用于看板目录选择弹窗；路径必须为绝对路径或 `~` 开头，上限 5000 项，不存在 404 / 无权限 403 / 非目录 400 |
| `POST /fs/mkdir` | `{ path }` | `{ path }` | 在该服务器上新建目录（含上级目录），返回展开后的绝对路径 |

错误体：`ErrorResponse { code, message }`，`code` 取 `bad-request | not-found | forbidden | method-error | too-large | task-not-ready | service-unavailable | internal`。

`TaskSummary` 另含：`primary_label, unit, default_iterations, baseline, guards[]`（任务声明的保护线），以及 `schema_version`、`template`（v2 模板或 v1 适配器 id）、`evaluator`（v2 评估方式或 v1 适配器 id）、`source`（`user | synced | builtin`）、`archived`、`editable`、`entry_point`、`version`（用户任务最近一次保存的 git 提交）、`updated_at`。

`RunSummary` 另含：`baseline_value`（基线的主指标值）、`best`（含 `guards_passed`）、`highest`（原始主指标最优者，不看保护线）、`generator`、`error`。

`CandidateDetail` 的字段：`run_id, candidate_id, iteration, parent_id, state, hypothesis, changes[], program, program_path, program_hash, diff_vs_parent, diff_vs_baseline, metrics{}, primary_metric, primary_value, search_score, guards[], commit, config{}, seed, attempts[], artifacts[], model, cached, score_reason, epoch, epochs, failure{stage, reason}, log_tail, started_at, finished_at, data_version`。

OpenAPI 文档在服务运行时可通过 `/era/api/openapi.json` 与 `/era/api/docs` 查看。

## 4. DSH 宿主路由

浏览器半只通过 `POST /era/api/<method>` 访问宿主半（D5）。在桌面版里，应用内的请求由 Electron 主进程转发给宿主（任意路径都转发，转发时去掉 `origin` 与 `sec-fetch-site`），所以同一条路由在 Web 版和桌面版上行为一致。

- 每个请求先过信任围栏（`isTrustedApiRequest`：Host 必须是回环地址或受信主机；带 `Origin` 时必须同主机名；`sec-fetch-site: cross-site` 拒绝），失败返回 403。
- 只接受 POST；请求体是 `{ params }`，`params` 按方法校验。
- 响应信封：成功 `{ ok: true, value }`，失败 `{ ok: false, error: { code, message } }`。
- 路由前缀 `/era/api` 只注册一次；重复注册会让整棵插件树启动失败。
- 处理器不得让异常逸出：未处理的拒绝会杀死整个 dsh 进程。
- 每个服务方法都带可选的 `target`（执行目标的名字，省略 = 默认目标）。目标未知或不在线都是 503，并说明是哪一个。

| `method` | `params` | `value` | 说明 |
|---|---|---|---|
| `client.config` | `{}` | `ClientConfig { pollMs, defaultTarget, targets: TargetStatus[] }` | 不转发：浏览器半要用的宿主设置与各目标的在线状态、最近一次健康报告 |
| `settings.get` | `{}` | `EraSettingsView` | 设置存储的视图：永不含密钥或 SSH 密码本身，只有 `apiKeyStored` / `apiKeyFromEnv` 和每个目标的 `hasPassword` |
| `settings.update` | `{ patch, apiKey?, passwords? }` | `EraSettingsView` | `apiKey` / `passwords[name]` 省略 = 保持已存值，`""` = 忘掉，其他 = 存入（`savePassword: false` 时仅留在宿主内存，不写设置文件）。改动立即生效（加服务器或改认证/密码立刻重建隧道）。删除一个还有运行在进行或排队的服务器会被拒绝（409） |
| `health` | `{ target? }` | `HealthResponse` | `GET /health` |
| `targets.defaults` | `{ target: FolderTargetDraft }` | `TargetDefaults { tasksDir, userTasksDir, syncedTasksDir, runsDir, logDir }` | 返回该目标留空时的真实默认目录路径，供表单提示与目录弹窗起跳使用 |
| `targets.test` | `{ target: TargetConfig }` | `TargetTestReport { sshOk, sshDetail, serviceOk, health, versionMatches, hostKey?, messages[] }` | 「测试连接」：ssh 先查登录（首次遇到陌生主机时经 `ssh-keyscan` 返回 `hostKey { line, fingerprint }` 等用户核对），再建临时隧道查服务；不保存任何东西 |
| `targets.trust` | `{ host, port?, key }` | `{ trusted: true, fingerprint }` | 用户核对指纹后，把这条主机公钥写入插件专用的 `<DSH home>/era/known_hosts` |
| `targets.deploy` | `{ target }` | `{ jobId }` | 后台部署：打包本机代码 → 经 ssh 上传 → 在服务器上执行安装脚本（`deploy/era-server-install.sh`） |
| `targets.log` | `{ jobId, since? }` | `JobLog { lines[], done, ok, exitCode, until }` | 按游标读部署日志 |
| `fs.list` | `{ target?, draft?, path, files? }` | `FsListing` | 浏览目标或表单草稿对应机器上的目录：目标在线时走服务 `GET /fs`；目标尚未部署或服务版本较老（404 `internal`）时，本机走 `node:fs`、SSH 目标经 `ssh` 列目录 |
| `fs.mkdir` | `{ target?, draft?, path }` | `{ path }` | 在目标或表单草稿对应机器上新建目录，同样带本机 / SSH 兜底 |
| `model.test` | `{ model, baseUrl, apiKeyEnv, apiKey? }` | `ModelTestReport { ok, latencyMs, message }` | 发一次最小请求；表单里未保存的密钥只用于测试 |
| `tasks.list` | `{ target? }` | `TaskSummary[]` | `GET /tasks` |
| `tasks.save` | `{ taskId, files, spec? }` | `TaskSaveResult { result: TaskImportResponse, synced: [{target, ok, error}] }` | 在任务来源（本机目标）上保存，并立刻推送给其他在线目标；某个目标推送失败只记录，不报错 |
| `tasks.files` | `{ taskId, target? }` | `TaskFilesResponse` | `GET /tasks/{id}/files` |
| `tasks.delete` | `{ taskId }` | `{ deleted: true }` | 在任务来源上删除，再到其他在线目标上删 |
| `tasks.validate` | `{ taskId, target? }` | `RunSummary` | 先同步任务，再 `POST /tasks/{id}/validate` |
| `runs.create` | `{ body: CreateRunRequest, target? }` | `RunSummary` | 先把任务的最新版本同步到目标，再把生成器配置与密钥（`host.runEnv`）并入 `body.env`。生成器是大模型而没有密钥 409；本机脚本目录不存在 409 |
| `runs.list` | `{ target? }` | `RunSummary[]` | `GET /runs` |
| `runs.get` | `{ runId, target? }` | `RunSummary` | `GET /runs/{id}` |
| `runs.events` | `{ runId, since?, limit?, target? }` | `EventsPage` | `GET /runs/{id}/events` |
| `candidates.get` | `{ runId, candidateId, target? }` | `CandidateDetail` | `GET /runs/{id}/candidates/{cid}` |
| `candidates.compare` | `{ runId, a, b, target? }` | `CompareResult` | `GET /runs/{id}/compare` |
| `files.get` | `{ runId, path, maxBytes?, target? }` | `FileContent` | `GET /runs/{id}/files` |
| `runs.stop` | `{ runId, target? }` | `StopRunResponse` | `POST /runs/{id}/stop` |

`TargetConfig`：`{ name, kind: local | ssh | url, serviceUrl, sshHost, remotePort, localPort, sshArgs[], auth?: key | password, password?, savePassword?, pythonBin, tasksDir, userTasksDir, runsDir, logDir }`。`local` 由插件启动并守护服务（`pythonBin serve --tasks-dir … --user-tasks-dir … --synced-tasks-dir … --runs-dir …`，空目录取 `<DSH home>/era/` 下的默认位置）；`ssh` 由插件维持一条 `ssh -N -L` 隧道（断线重连；`auth: 'key'` 走批量模式免密，`'password'` 通过 OpenSSH `SSH_ASKPASS` 助手脚本从子进程环境变量喂密码，密码不出现在命令行或日志里）；`url` 只连接。`EraSettingsView` 返回的是 `TargetView`（剥离 `password`，改为布尔 `hasPassword`）。

拉取节奏：面板可见时每 `pollMs`（默认 2500 毫秒）调用一次 `runs.events`，带 `since = lastSeq`；标签页隐藏时不轮询。目标状态（在线、GPU、队列）每 15 秒通过 `client.config` 刷新一次。刷新页面后先整份重读事件日志（按 `next_seq` 翻页），看板状态永远等于日志的折叠结果。

状态码：信任围栏拒绝 403；未知方法 404；非 POST 405；参数或请求体不合法 400；请求体超过 1 MiB（`tasks.save`、`runs.create` 为 64 MiB）413；服务返回 `not-found` 404、`task-not-ready` / `service-unavailable` 409；被拒绝的设置改动 409；服务不可达或目标不在线 503（`code` 为 `service-unavailable`）；其余上游错误沿用服务自己的状态码。处理器不让任何异常逸出。

安全边界：这条路由和 DSH 其他插件路由一样，只由回环地址与浏览器信任围栏保护，没有额外的登录态——本机的任何进程都能调用它（包括 `runs.create` 和 `settings.update`）。DSH 自身的登录鉴权只覆盖 `/api`。

## 5. 对话工具

v1 的工具全部只读（D7）；启动与停止只在面板上做。

| 工具 | 参数 | 返回 |
|---|---|---|
| `era_list_runs` | 无 | 运行列表：状态、轮次进度、最佳候选 |
| `era_get_run` | `runId` | 一次运行的状态、KPI、按轮次的候选表 |
| `era_get_candidate` | `runId`，`candidateId` 或 `iteration`（二选一） | 假设、相对父节点的代码差异、原始指标、保护线判定、产物路径；UI 呈现为 `diff` 卡片 |
| `era_compare_candidates` | `runId`，`a`，`b` | 逐指标对比 |

约定：`execute` 只返回一个规范 JSON 值；`render` 是给模型看的文本投影；呈现函数是纯函数（日志回放时会重跑）；遵守 `exec.signal`。

## 6. 同步规则

1. 改协议先改本文，再改 pydantic，再改 zod。
2. 字段只增不删；新增事件类型时同步 `EVENT_TYPES`（Python）与 `EventDto`（TypeScript）。
3. 分数一律有限；时间一律 UTC ISO 8601。

任务在目标上的三个根，按优先级：**用户根**（看板里创建的任务，每次保存是一次 git 提交；默认 `~/.dsh/era/tasks`，服务器上 `~/era/tasks`）→ **同步根**（从别的目标推送来的副本，不提交；默认同级的 `tasks-synced`）→ **内置根**（随应用发布的只读任务）。同名时靠前的根胜出，所以看板里创建的同名任务可以覆盖内置任务，一次部署更新了内置任务后也不会再被旧的推送副本挡住。

推送发生在两处：`tasks.save` 把任务发给所有其他在线目标；`runs.create` 与 `tasks.validate` 在启动前把任务从来源目标同步到要运行的目标（按包的哈希跳过没变的）。离线的目标在下一次运行时补同步。任务包是任务文件夹里的文本文件（含 `data/`，单个与总量各不超过 16 MiB、不超过 400 个文件）；二进制和大文件不随包走，任务用 `source: server` 的输入或准备命令引用它们。
