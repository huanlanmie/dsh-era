# 契约：任务协议 · 事件 · HTTP API · DSH 路由 · 工具 · 原版入口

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
| `GET /health` | — | `HealthResponse { service, version, era_commit, python, tasks_dir, runs_dir, generator, max_active_runs, tasks, hostname, gpus[], active_runs, queued_runs, capabilities[], upstream{} }` | `gpus[]`：`{ index, name, memory_total_mb, memory_used_mb?, utilization_pct? }`，来自 nvidia-smi（缓存 10 秒）。`capabilities[]` 列出服务会做的事：`entries` 表示能启动原版入口（第 8 节）；`entry-registration` 表示能从看板登记自己的项目、列出读不出来的描述文件、重新记录版本（第 7 节）；`runs-page` 表示历史能按页读取并由服务自己搜索；`file-stream` 表示运行里的文件能整份流式下载。没有这个字段的是旧服务。`upstream{}` 是服务用自己的进程对官方源码树的结论：`{ commit, root_tree, state, problems[] }`，`state` 为 `verified`（每个文件都是固定提交的）、`mismatch`（`problems[]` 写明差在哪）、`verifying`（正在算）、`missing`（这台机器没有源码树、清单或校验工具）或 `unknown`；旧服务没有这个字段 |
| `GET /tasks` | — | `TaskSummary[]` | 三个任务根里的全部任务，按名字去重，用户根优先 |
| `GET /tasks/{task_id}/files` | — | `TaskFilesResponse { task_id, files, hash, spec }` | 任务包（文本文件，含 `data/`）；`spec` 是解析后的 `task.yaml`（JSON） |
| `POST /tasks/import` | `{ task_id, files, spec?, sync? }` | `TaskImportResponse { task_id, hash, files, ready, blockers, version }` | `spec` 给出时由服务写成 `task.yaml`（`files` 里就不需要它）；`sync: true` 是从别的目标推送来的副本，进同步根，不做版本提交。包不合法 400；`task_id` 必须等于文件夹名 |
| `DELETE /tasks/{task_id}` | — | `{ deleted: true }` | 只能删用户根里的任务；其他 404 |
| `POST /tasks/{task_id}/validate` | `{ env? }` | `RunSummary`（202） | 只试跑基线（`num_iterations = 0`），不调用模型，不需要密钥 |
| `POST /runs` | `CreateRunRequest { task_id, iterations?, label?, baseline_only?, env? }` | `RunSummary`（202；名额已满时 `queued`） | `env` 只给工作进程（生成器配置与密钥），永远不落盘：`request.json` 只记变量名。启动前检查任务就绪、模板可构建、生成器配置、脚本目录与并发上限，任何一项不满足都是 4xx 且不留下运行目录 |
| `GET /runs` | — | `RunSummary[]`（新的在前） | 一次给出全部历史 |
| `GET /runs/page` | 查询参数 `limit`（1–200，默认 50）、`before`（上一页最后一个运行的 id）、`query`、`state` | `RunPage { runs: RunSummary[], next }` | 按页读历史，新的在前。`next` 是下一页的起点（这一页最后一个运行的 id），没有更多时为 `null`。`query` 匹配运行的名字、运行 id、项目的 id 和名字；`state` 只留一种状态（`failed` 也含文件里还写着「运行中」而工作进程已经不在的运行）。只把可能落在这页上的运行读全，长历史里其余的每次只看一个小文件。游标上的运行被删掉不影响翻页 |
| `GET /runs/{run_id}` | — | `RunSummary` | 工作进程已不在的「运行中」运行会被改报为 `failed`；只有空壳、从未记录工作进程的运行在 120 秒宽限期后同样报 `failed`（不再占名额） |
| `GET /runs/{run_id}/events` | 查询参数 `since`（≥0，默认 0）、`limit`（1–5000，默认 500） | `EventsPage { run_id, events[], last_seq, next_seq? }` | |
| `GET /runs/{run_id}/candidates/{candidate_id}` | — | `CandidateDetail` | 候选记录尚未产生时 404 |
| `GET /runs/{run_id}/compare` | 查询参数 `a`、`b` | `CompareResult { run_id, a, b, metric_deltas }` | |
| `GET /runs/{run_id}/files` | 查询参数 `path`、`max_bytes`（1–8 MiB，默认 256 KiB） | `FileContent` | 路径必须落在运行目录内，工作区的 `.git` 不可读，文本保留末尾，超限的二进制文件返回 413 |
| `POST /runs/{run_id}/stop` | — | `StopRunResponse` | 写入运行目录的 `STOP` 文件，运行已结束则 `accepted: false` |
| `GET /runs/{run_id}/file` | 查询参数 `path` | 字节流（`application/octet-stream`） | 把文件**整份**下载，不限大小：每次读 1 MiB 就发 1 MiB，服务里同时只有一块在内存里。响应带 `content-length` 和 `content-disposition`（文件名取路径的最后一段）。路径规则与 `files` 相同（必须在运行目录内，工作区的 `.git` 不可读）；不存在 404、不是文件 400、越界 403，这时回答的是 `ErrorResponse`。只有声明了 `file-stream` 的服务有这条路由 |
| `GET /fs` | 查询参数 `path`（默认 `~`）、`files`（默认 `false`） | `FsListing { path, parent?, home, entries[], truncated }` | 列出该服务器上的目录（`files=true` 时也列文件），用于看板目录选择弹窗；路径必须为绝对路径或 `~` 开头，上限 5000 项，不存在 404 / 无权限 403 / 非目录 400 |
| `POST /fs/mkdir` | `{ path }` | `{ path }` | 在该服务器上新建目录（含上级目录），返回展开后的绝对路径 |
| `GET /entries` | — | `EntrySummary[]` | 原版入口及其在这台机器上此刻的真实状态（第 8 节）。官方入口的源码树用 T02 的校验工具在后台核对：核对进行中时阻塞项写明「正在校验，稍后再看」，不阻塞列表本身 |
| `POST /entries/{entry_id}/start` | `StartEntryRequest { inputs{}, label?, request_id? }`（202） | `RunSummary` | 按入口描述原样启动（第 8 节）。名额已满时 `queued`；入口未知 404，入口在这台机器上不能启动 409 `entry-not-ready`，请求里有入口没声明的输入 400 |
| `GET /runs/{run_id}/upstream` | — | `UpstreamRunDetail` | 一次原版运行的提交、启动方式、结束方式、日志、产物与指标；不是原版运行的 run 返回 404 |
| `GET /entries/problems` | — | `EntryProblems { problems: [{ file, field, message }] }` | 这台机器上读不出来的入口描述文件，每个带文件名、出错的字段和原因。`era entries` 的输出说的是同一批文件 |
| `POST /entries/preview` | `EntryRegistrationRequest { descriptor, files[]?, replace? }` | `EntryRegistrationView` | 登记之前在这台机器上看一眼，**什么都不写**：读项目文件夹里 `files` 列出的文件并算出摘要，填进 `descriptor.source.files`，算出入口的版本，并按清单的口径说出这个入口会是什么状态。描述不合规则时在 `problems` 里逐字段说明（`file` 为空串表示说的是草稿）；项目文件夹落在官方源码树或内置入口目录里也在这里拒绝——那两处只读 |
| `POST /entries/registration` | 同上 | `EntryRegistrationView` | 保存登记：把描述写进这台机器自己的入口目录（`<entry_id>.json`，先写在旁边再整体替换，读的人只会看到旧的或新的一份），然后按清单重新读一遍，`summary` 是它从那一刻起在清单里的样子。已有同名登记（内置的或这台机器自己的）时只有 `replace: true` 才覆盖，否则 409 `conflict`；服务启动时没有自己的入口目录 409 `service-unavailable`；写入位置落在该目录之外 403。**登记不运行项目，也不写项目文件夹里的任何文件** |
| `POST /entries/{entry_id}/refresh` | — | `EntryRegistrationView` | 把这台机器自己的项目入口的版本记为这些文件**现在**的内容：同一批文件重读一遍摘要，改写描述里的 `source.files`。不是自己的入口、或描述里没有自己的文件，409 `conflict`；入口未知 404。有文件读不出来时在 `problems` 里指名（`field: files`），登记保持原样 |

错误体：`ErrorResponse { code, message }`，`code` 取 `bad-request | not-found | forbidden | method-error | too-large | task-not-ready | entry-not-ready | service-unavailable | conflict | internal`。`conflict`：与这台机器上已有的东西相抵（同名的登记还没被同意覆盖，或要求重新记录一个内置入口的版本）。

`TaskSummary` 另含：`primary_label, unit, default_iterations, baseline, guards[]`（任务声明的保护线），以及 `schema_version`、`template`（v2 模板或 v1 适配器 id）、`evaluator`（v2 评估方式或 v1 适配器 id）、`source`（`user | synced | builtin`）、`archived`、`editable`、`entry_point`、`version`（用户任务最近一次保存的 git 提交）、`updated_at`。

`RunSummary` 另含：`baseline_value`（基线的主指标值）、`best`（含 `guards_passed`）、`highest`（原始主指标最优者，不看保护线）、`generator`、`error`，以及标明来源的三个字段：`source`（`plugin`：本插件自己的树搜索；`upstream`：按入口描述启动的原版运行）、`entry_id`（原版运行的入口，否则 `null`）、`exit_code`（原版运行入口进程的退出码）。原版运行没有轮次和候选的概念，`iterations` 与 `candidates` 为 `null`（界面显示「未提供」，不补 0）。**没有 `source` 字段的记录是旧版插件运行，按 `plugin` 读取。**

`EntrySummary.source` 另含 `changed[]`：登记过的文件里，此刻与登记时不一样的那些（缺失、读不出或摘要变了），顺序与描述里的 `source.files` 一致；都相符时为空数组。清单阻塞项里那句 `not the registered version of the entry's files` 说的是同一件事，`changed[]` 是给界面用的形式（看板据此指名文件并提供「重新记录版本」，不靠认一句英文）。旧服务没有这个字段，按「没有变化」读。

`EntryRegistrationView { file, descriptor, version, fingerprints[], summary, existing, problems[] }`：`file` 是将要写入（或刚写入）的描述文件；`descriptor` 是机器补全后的描述（草稿读不出来时为 `null`）；`version` 是这些文件的版本（没有文件参与版本核验时为空串）；`fingerprints[]` 是 `{ path, sha256, size_bytes }`；`summary` 是按清单口径的状态（草稿读不出来时为 `null`）；`existing` 是同名的已有登记 `{ origin, file, title }`（没有则为 `null`）；`problems[]` 逐条说明不能保存的原因 `{ file, field, message }`，`field` 指向描述里的位置（`inputs.2.flag`、`launch.cwd`、`root`、`files`……）。能不能**保存**看 `problems` 是否为空、`existing` 是否已被同意覆盖；能不能**启动**是 `summary` 的事——登记不要求入口此刻就能启动。

`CandidateDetail` 的字段：`run_id, candidate_id, iteration, parent_id, state, hypothesis, changes[], program, program_path, program_hash, diff_vs_parent, diff_vs_baseline, metrics{}, primary_metric, primary_value, search_score, guards[], commit, config{}, seed, attempts[], artifacts[], model, cached, score_reason, epoch, epochs, failure{stage, reason}, log_tail, started_at, finished_at, data_version`。

OpenAPI 文档在服务运行时可通过 `/era/api/openapi.json` 与 `/era/api/docs` 查看。

## 4. DSH 宿主路由

浏览器半只通过 `POST /era/api/<method>` 访问宿主半（D5）。在桌面版里，应用内的请求由 Electron 主进程转发给宿主（任意路径都转发，转发时去掉 `origin` 与 `sec-fetch-site`），所以同一条路由在 Web 版和桌面版上行为一致。

- 每个请求先过信任围栏（`isTrustedApiRequest`：Host 必须是回环地址或受信主机；带 `Origin` 时必须同主机名；`sec-fetch-site: cross-site` 拒绝），失败返回 403。
- 只接受 POST；请求体是 `{ params }`，`params` 按方法校验。唯一的例外是 `GET /era/api/file`（见下表）。
- 响应信封：成功 `{ ok: true, value }`，失败 `{ ok: false, error: { code, message } }`。
- 路由前缀 `/era/api` 只注册一次；重复注册会让整棵插件树启动失败。
- 处理器不得让异常逸出：未处理的拒绝会杀死整个 dsh 进程。
- 每个服务方法都带可选的 `target`（执行目标的名字，省略 = 默认目标）。目标未知或不在线都是 503，并说明是哪一个。

| `method` | `params` | `value` | 说明 |
|---|---|---|---|
| `client.config` | `{}` | `ClientConfig { pollMs, defaultTarget, targets: TargetStatus[], deploys? }` | 不转发：浏览器半要用的宿主设置与各目标的在线状态、最近一次健康报告。`deploys` 是宿主自己记着的部署作业（`DeployJobInfo { jobId, target, startedAt, done, ok, hadService, interrupted }`，新的在前，保留 24 小时，落在 `<DSH home>/era/deploys.json`）：宿主重启之后，看板据此把没走完或没成功的部署带回来。`interrupted: true` 表示宿主在部署途中被重启过，它怎么结束的没有人知道——看板读它的日志，并问服务器现在是什么在运行。早于该字段的宿主不返回它 |
| `settings.get` | `{}` | `EraSettingsView` | 设置存储的视图：永不含密钥或 SSH 密码本身，只有 `apiKeyStored` / `apiKeyFromEnv` 和每个目标的 `hasPassword` |
| `settings.update` | `{ patch, apiKey?, passwords? }` | `EraSettingsView` | `apiKey` / `passwords[name]` 省略 = 保持已存值，`""` = 忘掉，其他 = 存入（`savePassword: false` 时仅留在宿主内存，不写设置文件）。改动立即生效（加服务器或改认证/密码立刻重建隧道）。删除一个还有运行在进行或排队的服务器会被拒绝（409） |
| `health` | `{ target? }` | `HealthResponse` | `GET /health` |
| `targets.defaults` | `{ target: FolderTargetDraft }` | `TargetDefaults { tasksDir, userTasksDir, syncedTasksDir, runsDir, logDir, entriesDir? }` | 返回该目标留空时的真实默认目录路径，供表单提示与目录弹窗起跳使用。`entriesDir` 是这台机器自己的入口描述所在的目录（本机 `<DSH home>/era/entries`，服务器 `~/era/entries`），「项目与示例」页的接入说明用它；早于该字段的宿主不返回它 |
| `targets.test` | `{ target: TargetConfig }` | `TargetTestReport { sshOk, sshDetail, serviceOk, health, versionMatches, hostKey?, messages[] }` | 「测试连接」：ssh 先查登录（首次遇到陌生主机时经 `ssh-keyscan` 返回 `hostKey { line, fingerprint }` 等用户核对），再建临时隧道查服务；不保存任何东西 |
| `targets.trust` | `{ host, port?, key }` | `{ trusted: true, fingerprint }` | 用户核对指纹后，把这条主机公钥写入插件专用的 `<DSH home>/era/known_hosts` |
| `targets.deploy` | `{ target }` | `{ jobId }` | 后台部署：打包本机代码 → 经 ssh 上传 → 在服务器上执行安装脚本（`deploy/era-server-install.sh`） |
| `targets.log` | `{ jobId, since? }` | `JobLog { lines[], done, ok, exitCode, until, target?, hadService?, interrupted? }` | 按游标读部署日志。后三个字段让一条日志自己说清它是哪台机器的部署、部署前那里有没有服务、是否被宿主的重启打断 |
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
| `runs.page` | `{ limit?, before?, query?, state?, target? }` | `RunPage { runs, next }` | `GET /runs/page`。看板只对声明了 `runs-page` 的服务调用它；旧服务仍走 `runs.list`，搜索和筛选在看板这边做 |
| `runs.get` | `{ runId, target? }` | `RunSummary` | `GET /runs/{id}` |
| `runs.events` | `{ runId, since?, limit?, target? }` | `EventsPage` | `GET /runs/{id}/events` |
| `candidates.get` | `{ runId, candidateId, target? }` | `CandidateDetail` | `GET /runs/{id}/candidates/{cid}` |
| `candidates.compare` | `{ runId, a, b, target? }` | `CompareResult` | `GET /runs/{id}/compare` |
| `files.get` | `{ runId, path, maxBytes?, target? }` | `FileContent` | `GET /runs/{id}/files` |
| `GET /era/api/file`（无方法名） | 查询参数 `runId`、`path`、`target?` | 字节流 | 唯一不用 POST、不套信封的请求：把一次运行里的文件整份下载，大小不限；宿主从服务读多少就往浏览器写多少（连接收不下就等着），不在内存里攒。先过同一道信任围栏（403）；参数不合法 400；目标未知或不在线 503；先确认 `file-stream` 能力，旧服务 409 `service-unavailable` 并提示升级；服务拒绝（文件不存在、不是文件、越界）时把它的错误体放进信封 `{ ok: false, error }` 原样回答，状态码照搬。浏览器半边收边存：浏览器支持时先问存到哪里，边收边写；否则收齐后作为一份文件给出 |
| `runs.stop` | `{ runId, target? }` | `StopRunResponse` | `POST /runs/{id}/stop` |
| `entries.list` | `{ target? }` | `EntrySummary[]` | `GET /entries`。先确认目标的服务声明了 `entries` 能力：最近一次健康报告已声明就直接转发，否则当场问 `/health`；旧服务得到 409 `service-unavailable` 与升级提示，不收到任何别的请求 |
| `entries.start` | `{ entryId, body: StartEntryRequest, target? }` | `RunSummary` | `POST /entries/{id}/start`。**`body` 原样转发**：不同步任务，不并入生成器配置或密钥（`host.runEnv`），不走默认 `scripted`，没有任何回退到 `runs.create` 的分支。能力检查同 `entries.list` |
| `runs.upstream` | `{ runId, target? }` | `UpstreamRunDetail` | `GET /runs/{id}/upstream` |
| `tasks.sync` | `{ taskId, target }` | `TaskSyncResult { target, ok, error, result? }` | 把一个任务单独推送到一台机器：就是保存时做的那次导入，只对这一台，**不产生任何运行**，推多少次都一样。`target` 必填（400），未知或不在线 503。推送没成不是异常：`ok: false` 与 `error` 说明原因，看板把它记在那台机器的那一行上，失败留着能查到 |
| `entries.problems` | `{ target? }` | `EntryProblems` | `GET /entries/problems`。先确认目标的服务声明了 `entry-registration` 能力；旧服务得到 409 `service-unavailable` 与升级提示，不收到任何登记请求 |
| `entries.preview` | `{ body: EntryRegistrationRequest, target? }` | `EntryRegistrationView` | `POST /entries/preview`，什么都不写。`body.descriptor` 原样转发（描述的规则只在服务端一处）；`body.files` 至多 400 个互不重复的相对路径（`/` 分隔，不含 `..`、`\`、`:`），否则 400。能力检查同 `entries.problems` |
| `entries.register` | 同上 | `EntryRegistrationView` | `POST /entries/registration`：在目标机器上写一份描述。服务因已有同名登记而拒绝的 409 `conflict` 原样回到浏览器半，看板据此请用户明确选择是否覆盖 |
| `entries.refresh` | `{ entryId, target? }` | `EntryRegistrationView` | `POST /entries/{id}/refresh`。能力检查同上 |

`TargetConfig`：`{ name, kind: local | ssh | url, serviceUrl, sshHost, remotePort, localPort, sshArgs[], auth?: key | password, password?, savePassword?, pythonBin, tasksDir, userTasksDir, runsDir, logDir }`。`local` 由插件启动并守护服务（`pythonBin serve --tasks-dir … --user-tasks-dir … --synced-tasks-dir … --runs-dir … --entries-dir <工程>/entries --user-entries-dir <DSH home>/era/entries`，其余目录空时取 `<DSH home>/era/` 下的默认位置）；`ssh` 由插件维持一条 `ssh -N -L` 隧道（断线重连；`auth: 'key'` 走批量模式免密，`'password'` 通过 OpenSSH `SSH_ASKPASS` 助手脚本从子进程环境变量喂密码，密码不出现在命令行或日志里）；`url` 只连接。`EraSettingsView` 返回的是 `TargetView`（剥离 `password`，改为布尔 `hasPassword`）。

拉取节奏：面板可见时每 `pollMs`（默认 2500 毫秒）调用一次 `runs.events`，带 `since = lastSeq`；标签页隐藏时不轮询。目标状态（在线、GPU、队列）每 15 秒通过 `client.config` 刷新一次。刷新页面后先整份重读事件日志（按 `next_seq` 翻页），看板状态永远等于日志的折叠结果。

状态码：信任围栏拒绝 403；未知方法 404；非 POST 405；参数或请求体不合法 400；请求体超过 1 MiB（`tasks.save`、`runs.create` 为 64 MiB，`entries.start` 为 4 MiB——一个文本输入就可以有 1 MiB）413；服务返回 `not-found` 404、`task-not-ready` / `entry-not-ready` / `service-unavailable` / `conflict` 409；被拒绝的设置改动 409；服务不可达或目标不在线 503（`code` 为 `service-unavailable`）；其余上游错误沿用服务自己的状态码。处理器不让任何异常逸出。超过上限的请求体会被读完后才回答 413（留着不读会让浏览器一直等下去）。

安全边界：这条路由和 DSH 其他插件路由一样，只由回环地址与浏览器信任围栏保护，没有额外的登录态——本机的任何进程都能调用它（包括 `runs.create` 和 `settings.update`）。DSH 自身的登录鉴权只覆盖 `/api`。

## 5. 对话工具

v1 的工具全部只读（D7）；启动与停止只在面板上做。

| 工具 | 参数 | 返回 |
|---|---|---|
| `era_list_runs` | 无 | 运行列表：状态、轮次进度、最佳候选 |
| `era_get_run` | `runId` | 一次运行的状态、KPI、按轮次的候选表 |
| `era_get_candidate` | `runId`，`candidateId` 或 `iteration`（二选一） | 假设、相对父节点的代码差异、原始指标、保护线判定、产物路径；UI 呈现为 `diff` 卡片 |
| `era_compare_candidates` | `runId`，`a`，`b` | 逐指标对比 |

运行行带 `source`（`plugin` / `upstream`）与 `entry_id`。原版运行没有轮次和候选：`iterations_done`、`iterations_total`、`candidates_done`、`candidates_failed` 为 `null`，文本写作 `not reported (original entry)`，`era_get_run` 不去读它的事件日志。

约定：`execute` 只返回一个规范 JSON 值；`render` 是给模型看的文本投影；呈现函数是纯函数（日志回放时会重跑）；遵守 `exec.signal`。

## 6. 同步规则

1. 改协议先改本文，再改 pydantic，再改 zod。
2. 字段只增不删；新增事件类型时同步 `EVENT_TYPES`（Python）与 `EventDto`（TypeScript）。
3. 分数一律有限；时间一律 UTC ISO 8601。

任务在目标上的三个根，按优先级：**用户根**（看板里创建的任务，每次保存是一次 git 提交；默认 `~/.dsh/era/tasks`，服务器上 `~/era/tasks`）→ **同步根**（从别的目标推送来的副本，不提交；默认同级的 `tasks-synced`）→ **内置根**（随应用发布的只读任务）。同名时靠前的根胜出，所以看板里创建的同名任务可以覆盖内置任务，一次部署更新了内置任务后也不会再被旧的推送副本挡住。

推送发生在三处：`tasks.save` 把任务发给所有其他在线目标；`runs.create` 与 `tasks.validate` 在启动前把任务从来源目标同步到要运行的目标（按包的哈希跳过没变的）；`tasks.sync` 把一个任务推到指定的一台机器——看板上保存结果里没收到的那一行有「重试」，点的就是这个。三处都只是导入，不产生运行。离线的目标在下一次运行时补同步。任务包是任务文件夹里的文本文件（含 `data/`，单个与总量各不超过 16 MiB、不超过 400 个文件）；二进制和大文件不随包走，任务用 `source: server` 的输入或准备命令引用它们。

## 7. 入口描述（`entries/*.json`）

一个入口描述说清四件事：入口从哪来、用什么命令启动、收哪些输入并经哪条通道交给它、它需要什么才能启动、结果和指标写在哪。有了它，服务就能**照原样**启动一个官方入口：提示词、模型调用、搜索、执行、评分和结果全部由入口自己决定，插件不替它拼任何东西。

服务从两个文件夹读描述：本工程的 `entries/`（`origin: builtin`，随发布包走），和这台机器自己的文件夹（`era serve --user-entries-dir`，默认 `<DSH home>/era/entries`；`origin: user`）。同名时机器自己的覆盖内置的。读不出来的文件不会被悄悄丢掉：`era entries` 会列出来，服务在日志里记一条（内容变了才再记，不是每次列出都记）。

**从看板登记。** 服务声明了 `entry-registration` 能力时，自己的项目可以在看板里一步步登记（「项目与示例」→「登记我的项目」）：选择机器 → 定位已有项目与启动文件 → 指定它原本支持的输入和输出 → 查看来源指纹 → 保存并验证。前三步只是在浏览器里填出一份描述；第四步把它交给那台机器（`POST /entries/preview`），由机器读文件、算摘要、报出入口会是什么状态，并指出描述里不合格的字段与原因——每一条都能回到表单里对应的那一格；第五步才写（`POST /entries/registration`），写完立刻按清单重新读一遍，确认机器认出了它。**登记项目与启动实验是两次不同的操作**：全程不运行项目。已有的同名登记要先明确勾选才会覆盖。官方源码树与内置入口目录是只读的：项目文件夹落在里面会被拒绝。登记之后文件变了，清单的 `source.changed[]` 指名是哪些文件，看板提供「重新记录版本」（`POST /entries/{entry_id}/refresh`），也可以打开登记向导重新登记。

**从这台机器自己的进程核对。** `era entries --wait` 在服务器上列出每个入口能不能在这里启动（解释器、依赖、数据位置都按这台机器的实际情况查），等源码树核对出结果，并用退出码回答：0 表示官方源码树是固定提交且描述都读得出来；1 表示不是（描述读不出来、源码树缺失或与固定提交不符）。入口因为自己的原因没就绪（缺凭据、数据要另外下载、只能在 Jupyter 里跑）不算失败，照常列出来。安装脚本切换到新版本之前问的就是这一条。`/health` 的 `upstream{}` 是同一份结论，不等核对、按最近一次看到的状态回答（至多每 60 秒重新看一眼源码树）。

```json
{
  "schema_version": 1,
  "entry_id": "official-futs-test",
  "title": "官方单元测试 futs_test.py",
  "summary": "运行固定提交里的 implementation/futs_test.py……",
  "kind": "script",
  "source": {
    "kind": "official",
    "commit": "012c2d3957a3a6a249af2bbeeae53bbbd2182558",
    "label": "google-research/era",
    "paths": ["implementation/futs_test.py", "implementation/futs.py"]
  },
  "root": "${upstream}",
  "launch": {
    "command": ["${python}", "implementation/futs_test.py"],
    "cwd": ".",
    "workspace": "copy",
    "copy_paths": ["implementation/futs_test.py", "implementation/futs.py"]
  },
  "inputs": [],
  "prompt": { "channel": "none", "note": "此入口没有提示词，也不接受输入：它是测试，不是实验。" },
  "dependencies": [{ "kind": "python_module", "label": "absl-py", "name": "absl" }],
  "success": { "exit_code": 0, "files": [] }
}
```

未列出的字段一律拒绝（不认识的键在加载时报错），字段只增不删。

| 字段 | 含义 |
|---|---|
| `entry_id` | `^[a-z0-9][a-z0-9.-]{0,79}$`，也是文件名（`<entry_id>.json`）和这次运行的 `task_id` |
| `source` | `kind: official`：官方入口，属于固定提交 `commit`（40 位十六进制），`paths` 列出它读取的树内文件（必须在基准清单里）；版本就是该提交。`kind: project`：某人自己写的启动程序，`files` 是 `{ 相对路径: sha256 }`；版本是这些文件摘要的合成，所以用户自有任务显示自己的来源与版本 |
| `root` | 入口所在文件夹的模板，必须绝对或以占位符开头 |
| `launch` | `command` 是 **argv 数组**（不经 shell）；`cwd` 相对 `root`；`platforms` 限定可启动的平台。`launch` 为 `null` 表示只登记、不能从这里启动（notebook 等），此时用 `manual` 说明怎么手工运行 |
| `launch.workspace` | `copy`：每次运行从**已通过 T02 校验的**源码树复制 `copy_paths` 到 `runs/<run_id>/work/`，入口在副本里运行（官方入口必须用 `copy`，已核实的树永不被写入）。`inplace`：就在 `root` 里运行（自有启动程序） |
| `inputs[]` | 见下表。**没在这里声明的输入发不过来** |
| `prompt` | 问题文本从哪来：`builtin`（入口自带固定任务，界面明确显示「此入口使用内置任务」）、`argv` / `stdin` / `file`（由 `input` 指定的那个输入携带）、`none` |
| `credential` | 入口**自己**读取的凭据：`kind: env`（变量名）或 `kind: file`（路径）。服务只检查它在不在、原样传下去；运行记录里只有名字和是否具备，永不含值 |
| `dependencies[]` | 启动前必须成立的条件：`file`、`program`（`path`）、`env`（`name`）、`python_module`（`name`，可选 `python`）、`platform`（`platforms`）、`missing`（这里给不了的东西，`message` 写明原因）。环境变量凭据必须同时声明为 `env` 依赖 |
| `outputs.root` | 结果文件夹：`run://results`（默认）或 `run://<folder>` 是运行目录下的文件夹；否则是入口自己的约定，带占位符（如 `${root}/results/${run_id}`） |
| `success` | 成功判据：退出的 `exit_code`，以及随后必须存在的 `files`（相对结果文件夹的 glob）。**只有退出码 0 不算一次成功的实验** |
| `metrics[]` | 从入口自己的输出文件里读的数：`source { file, pointer, aggregate }`。`pointer` 是 JSON Pointer，段可以是 `*`；`aggregate` 取 `max` / `min` / `mean` / `each`。界面上的每个数都能回到文件、指针和文件摘要 |
| `artifacts[]` | 值得展示的产物分组：`{ id, label, paths[] }`，相对结果文件夹的 glob |
| `env` | 原启动程序在入口启动前设置的环境变量（占位符 `root`、`home`、`upstream`、`entries_dir`、`runs_dir`）。不放密钥 |

输入（`inputs[]`）：

| 字段 | 含义 |
|---|---|
| `id` | `^[a-z][a-z0-9_]{0,39}$`，请求里 `inputs` 的键 |
| `type` | `int`、`number`、`text`、`choice`（必须给 `choices`）、`flag`（开关）、`file`（这台机器上的文件路径） |
| `channel` | `argv`（命令行项）、`stdin`（整个进程的标准输入，至多一个输入）、`file`（把文本写到工作目录的 `target`） |
| `flag` | 值前面的 argv 项；`""` 表示位置参数。除开关外，`argv` 通道的输入必须写 `flag` |
| `required`、`min`、`max`、`max_length`、`max_bytes` | 缺了、越界、过长都在建运行之前 400 |
| `default` | 只是提示：入口自己的默认值，用户不填就不发 |
| `origin` | `user`：启动的人给。`service`：服务填——目前只有 `service_value: output_dir`，把准备好的结果文件夹交给入口（界面不列它） |
| `link` | `file` 类型：`copy`（默认）把文件按字节复制到 `runs/<run_id>/inputs/<id>/`，入口读副本；`reference` 原样传路径 |

占位符：`${root}`、`${home}`、`${upstream}`、`${entries_dir}`、`${runs_dir}`、`${run_id}`、`${run_dir}`、`${python}`（服务自己的解释器）。命令、工作目录、输出文件夹各自允许哪些，见 `entry_spec.py` 的 `IN_COMMAND` / `IN_CWD` / `IN_OUTPUTS`。

## 8. 原版启动的最小协议

**能力。** 服务在 `/health` 的 `capabilities` 里列出 `entries`，才有第 3 节的 `GET /entries`、`GET /runs/{run_id}/upstream` 与 `POST /entries/{entry_id}/start`；`entry-registration`、`runs-page`、`file-stream` 各自对应第 3 节里标明的路由。客户端据此决定能向一台机器提交什么：缺哪个能力就不发对应的请求，并说明支持的范围——遇到旧服务显示升级提示，并且**不会向它提交 `/runs`**——原版请求没有任何变成旧 worker 实验的路径。

**请求。** `StartEntryRequest { inputs{}, label?, request_id? }`，外加路由里的 `entryId` 和 `target`。请求只承载入口、机器、该入口已声明的输入和显式给出的参数：

- `inputs` 里**没有的键**表示省略（入口用自己的默认）；**有键有值**表示显式传值；**空字符串**是显式的空文本，入口收到的就是它。三者互不混淆。
- 值作为**独立的 argv 项**交给入口，不经 shell，不拼进字符串。中文、多行、引号、反引号、首尾空白、带空格的路径、shell 元字符都逐字节原样到达；文本按 UTF-8 比较，文件输入对照实际字节。
- 未声明的输入 400，并列出入口真正接受的。旧插件的旋钮（`model`、`iterations`、`env`、`guards`、`generator`、`baseline`、`task_id`）给一句明确的话：模型、预算和保护线由入口自己决定。
- 限制：至多 64 个输入；一个文本至多 1 MiB（UTF-8）；`label` 至多 200 字符；`request_id`（`^[A-Za-z0-9][A-Za-z0-9._-]{7,79}$`）让重试或重复点击回到同一次运行，而不是再启动一次。

**启动。** 每次运行一个独立的监督进程（`python -m era_runner.upstream_worker --run-dir …`），它按计划执行，服务自己不拥有入口：

1. 官方入口先用 T02 的整树校验工具核对源码树，报告写进 `source_check.json`；不是固定提交的那棵树就不启动（`source-check`）。入口列表用同一个工具在后台核对同一棵树，所以点启动之前界面就能说「源码版本符合」，或为什么不符合（见 `GET /entries`）；启动本身会等核对出结果（至多 300 秒），不让一次运行从一棵还没核实的树上开始。
2. 按原相对布局准备工作副本。官方入口对副本中的选定路径再次校验，随后准备输入和结果目录。用户项目在执行前按提交时存下的 `entry.json` 和 `plan.json` 中的 `source_root` 复核 `source.files`，复制模式还会检查相应副本。等待期间的文件变动会使该次启动以 `source-check` 结束，并释放运行槽位。
3. 以自己的会话 / 进程组启动入口， argv、cwd、标准输入都来自计划。入口的环境是服务自己的环境加上描述符的 `env`，去掉插件自己的工作进程旋钮（`ERA_GENERATOR`、`ERA_SCRIPTED_PROGRAMS`、`ERA_LLM_*`）和服务自己的 `ERA_SERVICE_TOKEN`，所以旧设置不会被带进去，服务的密钥也不会流进第三方的进程。
4. 每 0.5 秒看一次停止标记，记录进程身份、起止时间和退出码。

两次并行运行即使写同名文件，也在各自的 `runs/<run_id>/` 里，产物不会混。

**停止、重启与排队。**

- 停止：在运行目录写 `STOP`，监督进程结束**这次运行的整棵进程树**（Windows 用 `taskkill /T`，POSIX 用进程组），最后一遍按运行标记（每个进程环境里的 `ERA_UPSTREAM_RUN_ID`）找出了树的进程（自己开了新会话的、双 fork 的守护进程），一并结束。旧的 `STOP` 标记停不住普通官方脚本，所以不由工作进程自己看标记。监督进程已经不在时，服务直接结束进程树。
- 服务重启只重连或读取已有状态：入口和监督进程不受影响，新服务照常显示、照常能停。两边都不在了又没有最终记录的运行改报 `failed`（`interrupted`），不再占名额，结论里写明监督进程的退出码。这个结论不凭一眼：服务自己启动的监督进程以服务握着的进程句柄为准，不看记录文件；接手来的运行只有记录可看，一次没找到进程不下结论，隔一秒再看一次仍没有才判（记录文件可能恰好被别的程序占着读不到）；启动不到 30 秒的运行也不这样判，监督进程可能只是还没起来（启动在空闲的机器上约三分之一秒，在满载的机器上见过超过 8 秒）。记录文件读不到时会稍等再读，不会当成不存在。
- 取消排队中的请求释放队列位置（`cancelled`）。supervisor 起不来（`launch`）时立刻把这次运行记为失败并归还名额，错误证据保留。

**结果。** 运行目录 `runs/<run_id>/`：

| 文件 | 内容 |
|---|---|
| `request.json` | 提交了什么：入口、每个输入的状态与原值、`request_id`、描述符的来源与版本 |
| `entry.json`、`plan.json` | 启动时的入口描述；监督进程执行的计划（argv、cwd、文件、输出文件夹）。计划里没有凭据 |
| `source_check.json` | 启动前的源码树校验报告（官方入口） |
| `launch.json`、`supervisor.json`、`process.json` | 进程身份、起止时间、退出码：服务刚起监督进程时写的、监督进程自己写的、入口进程的 |
| `upstream.log` | 入口打印的一切 |
| `supervisor.log` | 监督进程这一侧出了什么错（没有就是空的） |
| `upstream.json` | 怎么结束的：状态、失败种类、退出码、时间 |
| `results/` | 入口的输出文件夹（除非入口写在别处） |
| `work/` | 源码树的可写副本（官方入口） |
| `inputs/` | 文件输入的副本 |

状态与 `failure`：`completed`；`stopped`（`stopped`：用户停止；`cancelled`：排队时放弃）；`failed`（`experiment`：退出码不是成功判据要的；`no-result`：退出码对了但没写出要求的结果；`launch`：入口进程起不来；`source-check`：源码树不是固定的那棵；`interrupted`：进程都不在了而没有最终记录）。

`UpstreamRunDetail` 的字段：`run_id, entry_id, entry_title, source, origin, label, state, created_at, updated_at, started_at, finished_at, exit_code, error, failure, request_id, inputs[], command[], cwd, work_dir, output_dir, interpreter, credential, source_check, process, supervisor, log_path, log_tail, supervisor_log_tail, artifacts[], artifacts_truncated, artifact_groups{}, metrics[]`。`command` 里过长或多行的文本显示为它的摘要（原文在 `inputs[]`）。`artifacts[].path` 是 `files.get` 接受的路径，结果文件夹在运行目录之外时以 `results/` 开头；列表先列运行目录里的记录文件，再列入口用 `artifacts[]` 声明的分组（`artifact_groups` 给出每组的标签与路径），最后是结果文件夹里的其余文件——字节码缓存（`__pycache__`、`.pyc`）不算产物，不列。

**契约样例。** `docs/contracts/entry-launch.samples.json`（启动请求与各自的结论）、`docs/contracts/entry-registration.samples.json`（登记请求的信封与各自的结论、登记草稿逐字段的判定）和 `docs/contracts/entry-responses.json`（服务的真实回答）由 Python 与 TypeScript 两侧共同测试：`python/tests/test_contract.py` 与 `plugin/test/entries.test.ts`。改了协议之后有意识地重写响应样例：`ERA_UPDATE_CONTRACTS=1 pytest tests/test_contract.py`，然后两侧都重跑。
