# dsh-era

<div align="center">
  <b>Google ERA (Flat UCB Tree Search) experiment dashboard & remote GPU orchestration plugin for DeepSeek Harness (DSH)</b><br /><br />
  <a href="https://github.com/huanlanmie/dsh-era/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/huanlanmie/dsh-era/actions/workflows/ci.yml/badge.svg" /></a>
  <a href="./LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/badge/License-Apache--2.0-blue.svg" /></a>
  <img alt="DSH 0.2.2-rc.5" src="https://img.shields.io/badge/DSH-0.2.2--rc.5-4d6bfe" />
  <img alt="Node >=20" src="https://img.shields.io/badge/Node-%3E%3D20-339933" />
  <img alt="Python >=3.10" src="https://img.shields.io/badge/Python-%3E%3D3.10-3776ab" /><br /><br />
  🌏 <a href="./README.md">中文</a> · <a href="./README_EN.md"><b>English</b></a>
</div>

<br />

<div align="center">
  <img alt="dsh-era Experiment Dashboard" src="./docs/assets/dashboard-experiments.png" width="100%" />
</div>

---

## 📑 Contents

- [✨ Key Features](#-key-features)
- [🖼️ Screenshots](#️-screenshots)
- [🏗️ Architecture & Design](#️-architecture--design)
- [📋 Requirements & Compatibility](#-requirements--compatibility)
- [🚀 Installation & Deployment](#-installation--deployment)
- [⚡ 5-Minute Quick Start](#-5-minute-quick-start)
- [🖥️ Remote GPU Server Deployment](#️-remote-gpu-server-deployment)
- [🧩 Task Protocol & Built-in Templates](#-task-protocol--built-in-templates)
- [💬 Conversation Read-Only Tools](#-conversation-read-only-tools)
- [🔐 Security & Known Limitations](#-security--known-limitations)
- [🛠️ Development, Testing & Layout](#️-development-testing--layout)
- [📚 Documentation](#-documentation)
- [📄 License & Acknowledgements](#-license--acknowledgements)

---

## ✨ Key Features

- **Unmodified Upstream Google ERA Engine**: `futs.py` is vendored byte-for-byte from Google ERA commit `012c2d39` (verified by SHA-256 tests). Parent selection, generation, execution, and scoring are observed non-invasively via callbacks and a shadow tree.
- **100% UI-Configurable, Hot-Applied**: Open **ERA** from the DSH sidebar to manage **Experiments / Tasks / Servers / Model** without hand-editing YAML files or restarting DSH. Settings persist in `~/.dsh/era/settings.json` with automatic backup recovery.
- **One-Click Remote GPU Deployment & SSH Tunnels**: Supports both **SSH key** and **password** (`SSH_ASKPASS`) authentication, first-contact host-key SHA-256 fingerprint verification (isolated `known_hosts`), one-click tarball upload & rootless remote service install under `~/era/`, live GPU memory/utilization telemetry, and an **online directory picker + mkdir dialog**.
- **5-Step Task Wizard (Protocol v2)**: Define custom ML/research tasks without writing engine adapters — supports 4 execution templates (`python_function`, `script`, `trainer`, `notebook`) × 3 evaluation modes (`metrics_json`, `stdout_json`, `script`), with automatic task bundle sync to all online servers.
- **Event-Sourced & Crash-Isolated Workers**: Each search runs in its own worker process (restarting DSH or the service never kills an active search). Everything appends to `events.jsonl`, powering KPIs, iteration scatter plots, parent lineage, hypotheses, guard checks, and unified code diffs.
- **Flexible LLM & Keyless Dry Runs**: Works with any OpenAI-compatible `/chat/completions` endpoint (API keys are passed per run in worker memory and **never written to disk on remote servers**), plus a built-in `scripted` generator and **Validate Baseline** action for keyless end-to-end verification.
- **Conversation Tools (Optional)**: Registers 4 read-only DSH tools (`era_list_runs`, `era_get_run`, `era_get_candidate`, `era_compare_candidates`) so chat agents can inspect and compare runs directly.

---

## 🖼️ Screenshots

| | |
|---|---|
| **🧪 Experiments: KPIs · Scatter Plot · Lineage · Diff**<br/><sub>Track iteration progress, best within-guard score, deltas vs. parent & baseline, research hypothesis, unified code diff, and logs.</sub><br/><img alt="Experiments page" src="./docs/assets/dashboard-experiments.png" width="100%" /> | **📋 Tasks: Built-in / Synced / User Tasks · Baseline Validation**<br/><sub>Inspect task readiness, template, metrics, and guard lock status per target; create, version-edit, clone, or archive via the 5-step wizard.</sub><br/><img alt="Tasks page" src="./docs/assets/dashboard-tasks.png" width="100%" /> |
| **🖥️ Servers: Local & Remote GPU Fleet**<br/><sub>Add SSH targets with key or password auth, verify host fingerprints, one-click deploy/update `era-runner`, and monitor GPU load & queues.</sub><br/><img alt="Servers page" src="./docs/assets/dashboard-servers.png" width="100%" /> | **🤖 Model: OpenAI-Compatible Endpoints & General Settings**<br/><sub>Configure model, base URL, temperature, and API key (stored locally with user-only permissions or via env var), test connectivity, or use scripted playback.</sub><br/><img alt="Model page" src="./docs/assets/dashboard-model.png" width="100%" /> |

---

## 🏗️ Architecture & Design

```text
Browser (DSH Sidebar "ERA")
  └─ React Dashboard: Experiments / Tasks / Servers / Model · Task Wizard · Folder Picker
       │  POST /era/api/<method> (loopback / trusted-host fence)
DSH Host Half (plugin/, Node / Cordis plugin)
  ├─ Settings store (~/.dsh/era/settings.json with .bak recovery)
  ├─ Execution target registry (supervised local service / OpenSSH tunnels / reachable URLs)
  └─ Routes + typed client (attaches model config & API key per run in memory only)
       │  HTTP (local 127.0.0.1:18765, remote via SSH tunnel)
era-runner Service (python/, FastAPI)
  └─ One independent worker process per search (survives DSH / service restarts)
       └─ Vendored futs.search + observation hooks → events.jsonl (single source of truth)
          Task protocol v2: templates (python_function / script / trainer / notebook)
                          × evaluators (metrics_json / stdout_json / script)
```

- **Faithful upstream algorithm**: `python/src/era_runner/vendor/era/futs.py` is byte-identical to Google ERA commit `012c2d39` (see [`VENDORED.md`](./python/src/era_runner/vendor/era/VENDORED.md)).
- **Resilient search**: Failed or timed-out candidates receive a finite sentinel score and remain in the tree; duplicate programs are skipped without re-execution.
- **Explicit guard semantics**: Tasks declare one primary metric (`max` / `min`) and optional guards. Violating any guard yields a search score strictly worse than any valid candidate; raw metrics, search scores, and guard verdicts are all recorded.

---

## 📋 Requirements & Compatibility

| Component | Requirement | Notes |
|---|---|---|
| **DeepSeek Harness (DSH)** | `0.2.2-rc.5` (`>=0.2.2-rc.5 <0.2.3-0`) | Supports both `desktop` and `web` profiles |
| **Python + uv** | Python `>=3.10` + [`uv`](https://docs.astral.sh/uv/) | Runs the local `era-runner` service (`uv` manages Python automatically) |
| **OpenSSH client** | System `ssh` (optional) | Required only for remote Linux GPU targets |
| **Node.js / pnpm** | Development only | Prebuilt `plugin/lib/` is committed — **no build step required to install** |

---

## 🚀 Installation & Deployment

> **Why clone the full repository?**
> The host plugin locates `python/`, `tasks/`, `examples/scripted/`, and `deploy/era-server-install.sh` relative to the repository root (for supervising the local service and packing remote server deployments). Because prebuilt `plugin/lib/` artifacts are committed, recipients do **not** need to compile TypeScript or React.

### Option 1: Standard Installation (Recommended)

#### 1. Clone the repository

```sh
git clone https://github.com/huanlanmie/dsh-era.git
cd dsh-era
```

#### 2. Set up the Python environment

> Install [`uv`](https://docs.astral.sh/uv/getting-started/installation/) first if it is not on your machine.

```sh
cd python
uv sync --all-extras
cd ..
```

(Optional) Fetch the sample dataset for the built-in `cpu_regression` task (3.6 MB, SHA-256 verified):

```sh
uv run --directory python python ../tasks/cpu_regression/fetch_data.py
```

#### 3. Link the plugin into DSH

Choose `--profile desktop` (DSH Desktop) or `--profile web` (`dsh web`):

- **macOS / Linux**:

```sh
dsh plugin --profile desktop add "link:$(pwd)/plugin"
```

- **Windows (PowerShell / Git Bash)**:

```powershell
# If `dsh` is not on PATH, Desktop's CLI is at: <DSH install dir>\resources\runtime\cli\bin\dsh.cmd
dsh plugin --profile desktop add "link:C:\path\to\dsh-era\plugin"
```

> **Tip**: To try it in an isolated home without touching your live profile, set `DSH_HOME=~/.dsh-era-test` and use `--profile web` with `dsh web --port 3099`.

#### 4. Fully Restart DSH

Quit and reopen DeepSeek Harness (or restart `dsh web`). **ERA** will appear in the left sidebar.

> Out of the box, the plugin automatically detects `era` on `PATH` or inside `<repo>/python/.venv`, starts the local ERA service (`127.0.0.1:18765`), and defaults scripted playback to `<repo>/examples/scripted/` — **zero manual path configuration required**.

---

### Option 2: Let DSH Install It for You

Paste this prompt into any DSH conversation:

```text
Install the dsh-era plugin (https://github.com/huanlanmie/dsh-era) for me:
1. Clone https://github.com/huanlanmie/dsh-era.git to a local folder (e.g. ~/dsh-era)
2. Run `uv sync --all-extras` inside `dsh-era/python` (remind me if `uv` is missing)
3. Run `uv run --directory python python ../tasks/cpu_regression/fetch_data.py` to fetch the sample dataset
4. Run `dsh plugin --profile desktop add "link:<clone-dir>/plugin"` (use `--profile web` for `dsh web`; on Windows Desktop use `<DSH install dir>/resources/runtime/cli/bin/dsh.cmd` if `dsh` is not on PATH)
5. Remind me to restart DSH and open "ERA" in the left sidebar.
```

---

### Upgrading & Uninstalling

<details>
<summary><b>Upgrade</b></summary>

```sh
cd /path/to/dsh-era
git pull
# Close DSH first on Windows so the running service does not lock era.exe
cd python && uv sync --all-extras
```

Restart DSH, then click **Deploy / Update** on any remote GPU targets in the **Servers** tab.

</details>

<details>
<summary><b>Uninstall</b></summary>

```sh
dsh plugin --profile desktop remove dsh-era   # or --profile web
```

Restart DSH. Local data lives in `~/.dsh/era/` and remote deployments live in `~/era/` — remove them manually if desired.

</details>

---

## ⚡ 5-Minute Quick Start

1. **Keyless End-to-End Check**: Open **ERA → Experiments**, select target `local`, task `CPU Regression (cpu_regression)`, iterations `3`, and click **Start**. In ~10–15 seconds you should see C01–C03 on the scatter plot with best RMSE ~`0.6255` (baseline `0.7339`), plus hypothesis & code diff on click.
2. **Connect an LLM**: Open **Model**, choose **LLM (OpenAI-compatible)**, fill in the model name (e.g. `deepseek-chat`), base URL (e.g. `https://api.deepseek.com/v1`), and API key (or env var name `ERA_LLM_API_KEY`). Click **Test model**, then **Save**.
3. **Create Your Own Task**: Open **Tasks → New task** to walk through the 5-step wizard (problem description, template, initial solution, inputs with folder picker, metrics & guards), save, and run **Validate baseline** before launching a full search.

---

## 🖥️ Remote GPU Server Deployment

Remote servers only need **Linux + SSH access** (no `sudo`/root required; everything lives in `~/era/`).

### Via the Dashboard (Recommended)

1. Go to **ERA → Servers → Add server** and pick **SSH server**.
2. Enter a display name, SSH host (`~/.ssh/config` alias or `user@host`), and choose **SSH key** or **Username + password**.
3. Click **Test connection**: first contact displays the server's `SHA-256` host-key fingerprint for you to trust (saved to `~/.dsh/era/known_hosts`).
4. Click **Deploy / Update**: the plugin packs `python/`, `examples/scripted/`, and `tasks/` locally, uploads over SSH, and runs `deploy/era-server-install.sh` (installs `uv`, Python 3.12, syncs dependencies, and starts `era serve` bound strictly to `127.0.0.1:18765`) with live log streaming.
5. Click **Save** — the SSH tunnel starts immediately and the server appears in **Experiments**.

### Via CLI Script

```sh
bash deploy/deploy-server.sh <ssh-alias> 18765
```

---

## 🧩 Task Protocol & Built-in Templates

See [`docs/protocol.md`](./docs/protocol.md) for the full v2 specification. Two reference tasks ship in `tasks/`:

| Built-in Task | Template × Evaluator | Use Case | Status |
|---|---|---|---|
| [`tasks/cpu_regression`](./tasks/cpu_regression) | `python_function` × `script` | California Housing tabular regression (upstream ERA example); finishes in seconds | Ready after fetching data |
| [`tasks/nnunet_lidc`](./tasks/nnunet_lidc) | `trainer` × `script` | GPU medical image segmentation (nnU-Net v2 custom Trainer, per-epoch `ERA_PROGRESS`, lesion-level guards) | Template — set your server paths & lock guard thresholds before running |

Supported templates: `python_function`, `script`, `trainer`, `notebook`.

---

## 💬 Conversation Read-Only Tools

When enabled under **Model → General** (takes effect after restarting DSH), four read-only tools are registered:

- `era_list_runs` — list runs on a target
- `era_get_run` — inspect KPIs, best candidate, and iteration summary
- `era_get_candidate` — inspect a candidate's hypothesis, metrics, guard verdicts, and code diff
- `era_compare_candidates` — compare metrics and code diffs between two candidates

---

## 🔐 Security & Known Limitations

- **No OS-level code sandbox**: Candidate programs execute in isolated subprocesses with timeouts and minimal environment variables, not containers or kernel sandboxes. Treat LLM-generated code as untrusted and run only on trusted hosts with read-only or isolated datasets.
- **Credential boundaries**:
  - Locally saved API keys and SSH passwords live in `~/.dsh/era/settings.json` with user-only file permissions and are never echoed back to the UI.
  - LLM API keys are passed per run in worker process memory and are **never written to disk on remote servers**.
  - SSH password auth uses OpenSSH `SSH_ASKPASS` (never passed on command lines) with an optional session-only mode; multi-step interactive 2FA is not supported.
- **Queueing**: Each server defaults to 1 active search at a time (`ERA_MAX_ACTIVE_RUNS` on the server); additional runs queue automatically.
- **No mid-run resume**: Active workers survive DSH or service restarts, but a crashed worker requires starting a new run.

---

## 🛠️ Development, Testing & Layout

```text
dsh-era/
├── plugin/                  # DSH plugin package (Host Node + Client React + prebuilt lib/)
│   ├── src/                 # Host half: settings store, target registry, SSH, deploy, routes, tools
│   ├── src/client/          # Browser half: 4-tab dashboard, 5-step task wizard, folder picker
│   ├── test/                # Vitest unit tests & real OpenSSH integration tests
│   ├── lib/                 # Prebuilt bundles (committed for zero-build installs)
│   └── cordis.patch.yml     # DSH bundle auto-mount patch (with duplicate-mount guard)
├── python/                  # era-runner Python package (engine, protocol, generators, FastAPI, CLI)
│   ├── src/era_runner/      # Includes unmodified vendored vendor/era/futs.py
│   └── tests/               # Pytest suite
├── tasks/                   # Built-in tasks (cpu_regression, nnunet_lidc template)
├── examples/scripted/       # Keyless scripted example candidates
├── deploy/                  # Remote server install & deployment scripts
├── tools/                   # DSH bundled toolchain runner & asar inspector
└── docs/                    # Protocol spec, architecture decisions, install guide & screenshots
```

### Build & Test

```sh
# Plugin (uses DSH's bundled Node/pnpm; or run pnpm directly inside plugin/)
node tools/dsh-toolchain.mjs install
node tools/dsh-toolchain.mjs run typecheck
node tools/dsh-toolchain.mjs run test
node tools/dsh-toolchain.mjs run build

# Python
cd python
uv sync --all-extras
uv run ruff check . && uv run ruff format --check .
uv run pytest
uv run era run ../tasks/cpu_regression/task.yaml --generator scripted \
  --scripted ../examples/scripted --runs-dir ../runs
```

---

## 📚 Documentation

- [`docs/安装与测试说明.md`](./docs/安装与测试说明.md): Detailed installation, usage, remote deployment & troubleshooting guide (Chinese)
- [`docs/protocol.md`](./docs/protocol.md): Task protocol (v2 / v1), event log, HTTP API, DSH routes & tool schemas
- [`docs/decisions.md`](./docs/decisions.md): Key architecture & engineering decisions (D1–D17)
- [`docs/dsh-0.2.2-rc.5-check.md`](./docs/dsh-0.2.2-rc.5-check.md): Host interface compatibility checklist for DSH 0.2.2-rc.5
- [`tasks/nnunet_lidc/README.md`](./tasks/nnunet_lidc/README.md): nnU-Net v2 GPU task template setup guide

---

## 📄 License & Acknowledgements

Licensed under the [Apache License 2.0](./LICENSE). See [`NOTICE`](./NOTICE) for full third-party attributions:

- Core search algorithm `futs.py` is vendored unmodified from [google-research/era](https://github.com/google-research/era) (Apache-2.0).
- Browser trust fence, tsdown client bundling, and double-mount guard follow patterns from [dsh-better-sidebar](https://github.com/omdsh-dev/DSH-better-sidebar) (MIT) and [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (MIT).
