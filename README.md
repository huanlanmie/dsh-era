# dsh-era

<div align="center">
  <b>把 Google ERA 的 Flat UCB 树搜索引擎封装为 DeepSeek Harness（DSH）实验看板与远程 GPU 编排插件</b><br /><br />
  <a href="https://github.com/huanlanmie/dsh-era/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/huanlanmie/dsh-era/actions/workflows/ci.yml/badge.svg" /></a>
  <a href="./LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/badge/License-Apache--2.0-blue.svg" /></a>
  <img alt="DSH 0.2.2-rc.5" src="https://img.shields.io/badge/DSH-0.2.2--rc.5-4d6bfe" />
  <img alt="Node >=20" src="https://img.shields.io/badge/Node-%3E%3D20-339933" />
  <img alt="Python >=3.10" src="https://img.shields.io/badge/Python-%3E%3D3.10-3776ab" /><br /><br />
  🌏 <a href="./README.md"><b>中文</b></a> · <a href="./README_EN.md">English</a>
</div>

<br />

<div align="center">
  <img alt="dsh-era 实验看板总览" src="./docs/assets/dashboard-experiments.png" width="100%" />
</div>

---

## 📑 目录

- [✨ 核心特性](#-核心特性)
- [🖼️ 界面预览](#️-界面预览)
- [🏗️ 架构与设计原则](#️-架构与设计原则)
- [📋 环境要求与支持版本](#-环境要求与支持版本)
- [🚀 安装与部署](#-安装与部署)
- [⚡ 5 分钟快速上手](#-5-分钟快速上手)
- [🖥️ 远程 GPU 服务器部署](#️-远程-gpu-服务器部署)
- [🧩 任务协议与内置模板](#-任务协议与内置模板)
- [💬 对话只读工具](#-对话只读工具)
- [🔐 安全说明与已知限制](#-安全说明与已知限制)
- [🛠️ 开发、测试与目录结构](#️-开发测试与目录结构)
- [📚 相关文档](#-相关文档)
- [📄 许可与致谢](#-许可与致谢)

---

## ✨ 核心特性

- **原生 Google ERA 搜索引擎**：原样 vendored 上游 `futs.py`（提交 `012c2d39`，测试校验 SHA-256），不魔改搜索算法；通过观测回调与镜像树完整记录每轮选父、生成、执行与评分。
- **全界面热配置，无需改 YAML / 重启 DSH**：侧边栏一键打开「ERA 实验看板」，涵盖 **实验 / 任务 / 服务器 / 模型** 四个页签，所有配置持久化在 `~/.dsh/era/settings.json` 并热生效。
- **远程 GPU 服务器一键部署与 SSH 隧道**：支持 **SSH 密钥** 或 **账号 + 密码**（`SSH_ASKPASS`）登录、首次连接主机指纹核验（独立 `known_hosts`）、一键打包上传并安装远端 `era-runner` 服务（无需 root）、实时展示多卡 GPU 显存与利用率、内置 **在线目录浏览与新建目录弹窗**。
- **五步任务向导（协议 v2）**：零适配器代码创建自己的科研/工程优化任务——支持 `python_function`、`script`、`trainer`、`notebook` 四种执行模板 × `metrics_json`、`stdout_json`、`script` 三种评估方式，保存后自动同步到所有在线服务器。
- **事件溯源与独立 Worker 进程**：每次搜索运行在独立子进程中，重启 DSH 或服务端均不中断正在进行的搜索；所有事件追加写入 `events.jsonl`，前端支持 KPI 卡片、轮次散点图、候选谱系、研究假设、保护线判定与统一代码 Diff。
- **灵活的模型与无密钥试跑**：支持任意 OpenAI 兼容 `/chat/completions` 接口（API 密钥随每次运行经内存环境变量下发，**不落盘到远程服务器**），同时自带 `scripted` 脚本序列生成器与「试跑基线」模式，零成本验证整条链路。
- **对话只读工具（可选）**：向 DSH 会话注册 `era_list_runs`、`era_get_run`、`era_get_candidate`、`era_compare_candidates`，可在对话中直接查询和对比实验结果。

---

## 🖼️ 界面预览

| | |
|---|---|
| **🧪 实验页：KPI · 散点图 · 候选谱系 · 代码差异**<br/><sub>实时查看轮次进度、保护线内最佳方案、相对父方案与基线的指标差值、研究假设、统一代码 Diff 与完整日志。</sub><br/><img alt="实验页" src="./docs/assets/dashboard-experiments.png" width="100%" /> | **📋 任务页：内置 / 同步 / 我的任务 · 一键试跑基线**<br/><sub>按目标服务器查看任务就绪状态、执行模板与保护线校验，支持五步向导新建、编辑（自动 git 版本记录）、复制与归档。</sub><br/><img alt="任务页" src="./docs/assets/dashboard-tasks.png" width="100%" /> |
| **🖥️ 服务器页：本机 & 远程 GPU 集群管理**<br/><sub>添加 SSH 服务器、密钥/密码登录、首次指纹确认、一键部署/更新服务端、实时查看 GPU 显存/利用率与任务队列。</sub><br/><img alt="服务器页" src="./docs/assets/dashboard-servers.png" width="100%" /> | **🤖 模型页：OpenAI 兼容接口 & 常规设置**<br/><sub>配置模型名、Base URL、温度、API Key（本机加密权限保存或读环境变量）并一键测活，支持切换脚本序列生成器。</sub><br/><img alt="模型页" src="./docs/assets/dashboard-model.png" width="100%" /> |

---

## 🏗️ 架构与设计原则

```text
浏览器（DSH 侧栏「ERA」）
  └─ React 实验看板：实验 / 任务 / 服务器 / 模型 · 五步任务向导 · 目录选择弹窗
       │  POST /era/api/<method>（带回环 / 受信任 Host 围栏）
DSH 宿主半（plugin/，Node / Cordis 插件）
  ├─ 设置存储（~/.dsh/era/settings.json，带 .bak 自动恢复）
  ├─ 执行目标注册表（本机进程守护 / OpenSSH 隧道 / 已有 HTTP 地址）
  └─ 路由 + 类型化客户端（runs.create 按需下发模型配置与密钥，仅在内存）
       │  HTTP（本机直连 127.0.0.1:18765，远程经 SSH 隧道）
era-runner 服务（python/，FastAPI）
  └─ 每次运行拉起独立 Worker 进程（重启 DSH 或服务不中断搜索）
       └─ 原样 vendored 的 futs.search + 观测回调 → events.jsonl（唯一事实源）
          任务协议 v2：模板（python_function / script / trainer / notebook）
                    × 评估（metrics_json / stdout_json / script）
```

- **不改上游算法**：`python/src/era_runner/vendor/era/futs.py` 保持与 Google ERA 提交 `012c2d39` 字节一致（见 [`VENDORED.md`](./python/src/era_runner/vendor/era/VENDORED.md)）。
- **失败不中断搜索**：候选崩溃或超时获得有限哨兵分并保留在搜索树中；重复程序不重复执行。
- **保护线（Guard）语义明确**：任务声明主指标方向（`max` / `min`）与多条保护线，违反任一保护线的候选搜索分低于任何合法候选；原始指标、搜索分与保护线判定全部落盘。

---

## 📋 环境要求与支持版本

| 组件 | 要求 | 说明 |
|---|---|---|
| **DeepSeek Harness (DSH)** | `0.2.2-rc.5`（`>=0.2.2-rc.5 <0.2.3-0`） | 支持桌面版（`desktop` profile）与 Web 版（`web` profile） |
| **Python + uv** | Python `>=3.10` + [`uv`](https://docs.astral.sh/uv/) | 用于运行本机 `era-runner` 服务（`uv` 可自动下载托管 Python 3.12） |
| **OpenSSH 客户端** | 系统自带 `ssh`（可选） | 仅在连接/一键部署远程 Linux GPU 服务器时需要 |
| **Node.js / pnpm** | 仅二次开发需要 | 仓库已包含预构建的 `plugin/lib/`，**普通部署无需编译前端** |

---

## 🚀 安装与部署

> **为什么需要整仓 `git clone`？**
> `dsh-era` 的宿主半需要直接访问仓库中的 `python/`、`tasks/`、`examples/scripted/` 和 `deploy/era-server-install.sh`（用于本机守护和一键打包部署到远程 GPU 服务器），因此通过克隆整仓再挂载 `plugin/` 子目录的方式安装。仓库已自带预构建产物 `plugin/lib/`，安装过程**无需构建 TypeScript / React**。

### 方式一：标准步骤安装（推荐）

#### 1. 克隆仓库

```sh
git clone https://github.com/huanlanmie/dsh-era.git
cd dsh-era
```

#### 2. 初始化本机 Python 运行环境

> 若尚未安装 `uv`，请先参考 [uv 安装文档](https://docs.astral.sh/uv/getting-started/installation/) 安装。

```sh
cd python
uv sync --all-extras
cd ..
```

（可选）下载内置 `cpu_regression` 示例任务的数据集（3.6 MB，带 SHA-256 校验）：

```sh
uv run --directory python python ../tasks/cpu_regression/fetch_data.py
```

#### 3. 将插件挂载到 DSH

根据你使用的 DSH 模式选择对应的 `--profile`（`desktop` 为桌面版，`web` 为命令行 `dsh web`）：

- **macOS / Linux**：

```sh
# 桌面版用 desktop，Web 版用 web
dsh plugin --profile desktop add "link:$(pwd)/plugin"
```

- **Windows（PowerShell / Git Bash）**：

```powershell
# 如果 dsh 不在 PATH 中，桌面版 CLI 位于：<DSH安装目录>\resources\runtime\cli\bin\dsh.cmd
dsh plugin --profile desktop add "link:C:\path\to\dsh-era\plugin"
```

> **提示**：如果你只打算在隔离测试环境里试用，先设置 `DSH_HOME=~/.dsh-era-test` 再执行 `dsh plugin --profile web add ...` 与 `dsh web --port 3099`。

#### 4. 完全重启 DSH

完全退出并重新打开 DeepSeek Harness（Web 版重启 `dsh web`）。左侧栏即会出现 **ERA** 入口。

> 首次启动时，插件会自动查找 `PATH` 上的 `era` 或仓库内的 `python/.venv` 虚拟环境并拉起本机 ERA 服务（`127.0.0.1:18765`），同时默认使用 `examples/scripted/` 示例程序，**无需任何手工配置即可开始体验**。

---

### 方式二：让 DSH 自己帮你装

把下面这段提示词直接发给任意一个 DSH 对话，它会自动完成克隆、依赖同步与挂载：

```text
帮我安装 dsh-era 插件（https://github.com/huanlanmie/dsh-era），步骤：
1. 克隆 https://github.com/huanlanmie/dsh-era.git 到本地合适目录（例如 ~/dsh-era）
2. 在 dsh-era/python 目录下执行 uv sync --all-extras（如缺少 uv 请提醒我先安装）
3. 执行 uv run --directory python python ../tasks/cpu_regression/fetch_data.py 拉取内置示例数据
4. 执行 dsh plugin --profile desktop add "link:<克隆目录>/plugin"（如果是 Web 版则把 desktop 改为 web；Windows 桌面版若 dsh 不在 PATH，使用 DSH 安装目录下的 resources/runtime/cli/bin/dsh.cmd）
5. 完成后提醒我完全退出并重启 DSH，在左侧栏打开「ERA」即可使用。
遇到问题先查仓库 README 和 docs/安装与测试说明.md 的排查表。
```

---

### 更新与卸载

<details>
<summary><b>更新到最新版本</b></summary>

```sh
cd /path/to/dsh-era
git pull
# 关闭 DSH 后再同步 Python 依赖（Windows 下运行中的服务会锁定 era.exe）
cd python && uv sync --all-extras
```

然后重新打开 DSH。如果连接了远程 GPU 服务器，在看板「服务器」页点击 **部署 / 更新** 即可同步更新远端服务。

</details>

<details>
<summary><b>卸载插件</b></summary>

```sh
dsh plugin --profile desktop remove dsh-era   # Web 版将 desktop 改为 web
```

重启 DSH 即可。本机运行记录与设置位于 `~/.dsh/era/`，远程服务器部署位于 `~/era/`，按需手动删除。

</details>

---

## ⚡ 5 分钟快速上手

1. **验证闭环（无需 API Key）**
   - 打开侧栏 **ERA → 实验** 页，选择目标 `local`、任务 `CPU 回归（cpu_regression）`、轮次 `3`，点击 **开始实验**。
   - 约 10–15 秒后完成：散点图出现 C01–C03，保护线内最佳 RMSE 约 `0.6255`（基线 `0.7339`），点击任意候选可在右侧查看研究假设与代码 Diff。
2. **接入大模型**
   - 切换到 **模型** 页，生成方式选 **大模型（OpenAI 兼容接口）**，填写模型名（如 `deepseek-chat`）、接口地址（如 `https://api.deepseek.com/v1`）与 API Key（或指定环境变量名 `ERA_LLM_API_KEY`）。
   - 点击 **测试模型** 确认连通后点击 **保存**。配置立即对所有服务器生效，且密钥不会落盘到远程服务器。
3. **创建自己的优化任务**
   - 切换到 **任务** 页点击 **新建任务**，按五步向导填写问题描述、选择执行模板、贴入基线代码、指定数据输入（支持 **浏览…** 在线选择本机或服务器目录）与指标/保护线，保存后可先点 **试跑基线** 验证环境再正式搜索。

更详细的操作与排障见 [`docs/安装与测试说明.md`](./docs/安装与测试说明.md)。

---

## 🖥️ 远程 GPU 服务器部署

目标服务器只需满足：**Linux + SSH 可达 + 能访问 PyPI/uv（或预装 `uv`）**，**不需要 root / sudo 权限**，所有服务端文件隔离在 `~/era/` 下。

### 方式 A：看板一键部署（推荐）

1. 打开 **ERA → 服务器 → 添加服务器**，类型选 **SSH 服务器**。
2. 填写名称、SSH 主机（`~/.ssh/config` 别名或 `user@host`），选择 **SSH 密钥（免密）** 或 **账号 + 密码**。
3. 点击 **测试连接**：首次连接陌生主机会展示 `SHA-256` 主机指纹，核对后勾选信任（写入插件专用的 `~/.dsh/era/known_hosts`）。
4. 若服务器尚未安装服务，直接点击 **部署 / 更新**：插件在本地打包 `python/`、`examples/scripted/` 与 `tasks/`，通过 SSH 上传并自动执行 `deploy/era-server-install.sh`（安装 `uv`、Python 3.12、同步依赖并启动仅监听 `127.0.0.1:18765` 的服务），日志实时回传。
5. 点击 **保存**：SSH 隧道立即建立，服务器立即出现在「实验」页目标列表中。

### 方式 B：命令行脚本部署

```sh
bash deploy/deploy-server.sh <ssh-alias> 18765
```

---

## 🧩 任务协议与内置模板

`dsh-era` 使用声明式任务协议 v2（详规范见 [`docs/protocol.md`](./docs/protocol.md)），内置两类参考任务：

| 内置任务 | 模板 × 评估 | 适用场景 | 状态 |
|---|---|---|---|
| [`tasks/cpu_regression`](./tasks/cpu_regression) | `python_function` × `script` | 加州房价表格回归（上游 ERA 示例），单候选几秒完成 | 下载数据后开箱即用 |
| [`tasks/nnunet_lidc`](./tasks/nnunet_lidc) | `trainer` × `script` | GPU 医学影像分割（nnU-Net v2 自定义 Trainer + 逐 epoch `ERA_PROGRESS` 上报 + 病灶级保护线） | 通用模板，需填写你的服务器数据/Python 路径并锁定保护线 |

支持四种执行模板，覆盖绝大多数 ML/科研实验形态：

- `python_function`：候选为单文件 Python 函数
- `script`：候选为脚本或配置文件，由自定义命令执行
- `trainer`：候选为训练器类，固定启动脚本接管训练预算、逐 epoch 进度与验证推理
- `notebook`：替换指定 `.ipynb` 单元格并执行

---

## 💬 对话只读工具

在 **模型 → 常规** 开启「允许对话里的 ERA 工具」（重启 DSH 生效）后，插件会向 DSH 注册 4 个只读工具：

- `era_list_runs`：列出目标服务器上的历史与进行中运行
- `era_get_run`：查看单次运行的 KPI、最佳候选与迭代摘要
- `era_get_candidate`：查看指定候选的研究假设、指标、保护线判定与代码 Diff
- `era_compare_candidates`：对比任意两个候选的指标与代码改动

---

## 🔐 安全说明与已知限制

- **候选代码无 OS 级沙箱**：模型生成的候选程序运行在独立子进程中（带超时与最小化环境变量），但不提供容器或内核级沙箱。**请仅在可信环境与只读/隔离数据集上运行**。
- **凭据边界**：
  - 本机保存的 API Key 与 SSH 密码写在 `~/.dsh/era/settings.json`（仅当前用户可读权限），界面永不回显。
  - 大模型 API Key 仅随运行请求以内存环境变量传给工作进程，**不落盘到远程服务器**。
  - SSH 密码登录通过 OpenSSH `SSH_ASKPASS` 传递，不出现在命令行参数中；支持选择「仅本次运行记住」，不支持交互式 2FA（短信/动态令牌）。
- **并发与队列**：每台服务器默认同时执行 1 个搜索运行（可通过服务端环境变量 `ERA_MAX_ACTIVE_RUNS` 调整），其余自动排队。
- **不支持断点续跑**：重启 DSH 或服务端不会影响正在运行的独立 Worker 进程，但 Worker 进程自身崩溃后需重新发起运行。

---

## 🛠️ 开发、测试与目录结构

```text
dsh-era/
├── plugin/                  # DSH 插件包（Host Node + Client React + 预构建 lib/）
│   ├── src/                 # 宿主半：设置存储、目标注册表、SSH 隧道/密码、一键部署、路由、工具
│   ├── src/client/          # 浏览器半：实验/任务/服务器/模型四页签、五步向导、目录选择弹窗
│   ├── test/                # Vitest 单元测试与真实 OpenSSH 集成测试
│   ├── lib/                 # 预构建产物（随仓库提交，零构建安装）
│   └── cordis.patch.yml     # DSH 自动挂载补丁（含双挂载退让保护）
├── python/                  # era-runner Python 包（引擎、协议 v1/v2、生成器、FastAPI 服务、CLI）
│   ├── src/era_runner/      # 含原样 vendored 的 vendor/era/futs.py
│   └── tests/               # Pytest 测试套件
├── tasks/                   # 内置任务（cpu_regression、nnunet_lidc 模板）
├── examples/scripted/       # 无密钥脚本序列示例程序
├── deploy/                  # 远程服务器一键安装与部署脚本
├── tools/                   # DSH 工具链封装（dsh-toolchain.mjs）与 asar 检查工具
└── docs/                    # 协议契约、设计决策、安装排查说明与界面截图
```

### 运行测试与本地构建

```sh
# 插件：类型检查 / 测试 / 构建（也可使用 pnpm，若环境被 nvm 拦截可用 DSH 自带工具链）
node tools/dsh-toolchain.mjs install
node tools/dsh-toolchain.mjs run typecheck
node tools/dsh-toolchain.mjs run test
node tools/dsh-toolchain.mjs run build

# Python：依赖同步 / 规范检查 / 测试 / 命令行独立运行
cd python
uv sync --all-extras
uv run ruff check . && uv run ruff format --check .
uv run pytest
uv run era run ../tasks/cpu_regression/task.yaml --generator scripted \
  --scripted ../examples/scripted --runs-dir ../runs
```

> 升级 DSH 版本后，可运行 `node tools/dsh-asar.mjs packages` 核对宿主捆绑依赖版本，并按 [`docs/dsh-0.2.2-rc.5-check.md`](./docs/dsh-0.2.2-rc.5-check.md) 逐项校验。

---

## 📚 相关文档

- [`docs/安装与测试说明.md`](./docs/安装与测试说明.md)：详细安装、看板使用、远程部署与故障排查指南
- [`docs/protocol.md`](./docs/protocol.md)：任务协议（v2 / v1）、事件日志、HTTP API、DSH 路由与工具契约
- [`docs/decisions.md`](./docs/decisions.md)：架构与工程决策记录（D1–D17）
- [`docs/dsh-0.2.2-rc.5-check.md`](./docs/dsh-0.2.2-rc.5-check.md)：DSH 0.2.2-rc.5 宿主接口核对表
- [`tasks/nnunet_lidc/README.md`](./tasks/nnunet_lidc/README.md)：nnU-Net v2 GPU 分割任务模板配置说明

---

## 📄 许可与致谢

本项目采用 [Apache License 2.0](./LICENSE) 开源。第三方代码来源与许可声明见 [`NOTICE`](./NOTICE)：

- 搜索核心 `futs.py` 原样 vendored 自 [google-research/era](https://github.com/google-research/era)（Apache-2.0）。
- 浏览器信任围栏、构建配置与双挂载退让模式参考了 [dsh-better-sidebar](https://github.com/omdsh-dev/DSH-better-sidebar)（MIT）与 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（MIT）。
