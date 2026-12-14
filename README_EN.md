# dsh-era

<div align="center">
  <b>Google ERA (Flat UCB Tree Search) experiment dashboard & remote GPU orchestration plugin for DeepSeek Harness (DSH)</b><br /><br />
  <a href="https://github.com/huanlanmie/dsh-era/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/huanlanmie/dsh-era/actions/workflows/ci.yml/badge.svg" /></a>
  <a href="./LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/badge/License-Apache--2.0-blue.svg" /></a>
  <img alt="DSH 0.3.0-rc.1" src="https://img.shields.io/badge/DSH-0.3.0--rc.1-4d6bfe" />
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

- **Original entries** run from the full upstream checkout pinned to `012c2d39`. The [entry descriptor](./entries/README.md) supplies the original command and its inputs. The program controls prompting, search, execution and scoring. Register a project of your own from the dashboard (5 steps; registering runs nothing), see the version of its own files, and record the version again once they changed.
- **100% UI-Configurable, Hot-Applied**: Open **ERA** from the DSH sidebar to manage **Experiments / Projects & samples / Servers / Settings** without hand-editing YAML files or restarting DSH. Settings persist in `~/.dsh/era/settings.json` with automatic backup recovery.
- **One-Click Remote GPU Deployment & SSH Tunnels**: Supports both **SSH key** and **password** (`SSH_ASKPASS`) authentication, first-contact host-key SHA-256 fingerprint verification (isolated `known_hosts`), one-click tarball upload & rootless remote service install under `~/era/`, live GPU memory/utilization telemetry, and an **online directory picker + mkdir dialog**.
- **5-Step Task Wizard (Protocol v2)**: Define custom ML/research tasks without writing engine adapters — supports 4 execution templates (`python_function`, `script`, `trainer`, `notebook`) × 3 evaluation modes (`metrics_json`, `stdout_json`, `script`), with automatic task bundle sync to all online servers, reported per server and retryable for the one that did not take it.
- **Event-Sourced & Crash-Isolated Workers**: Each search runs in its own worker process (restarting DSH or the service never kills an active search). Everything appends to `events.jsonl`, powering KPIs, iteration scatter plots, parent lineage, hypotheses, guard checks, and unified code diffs.
- **Flexible LLM & Keyless Dry Runs**: Works with any OpenAI-compatible `/chat/completions` endpoint (API keys are passed per run in worker memory and **never written to disk on remote servers**), plus a built-in `scripted` generator and **Validate Baseline** action for keyless end-to-end verification.
- **Conversation Tools (Optional)**: Registers 4 read-only DSH tools (`era_list_runs`, `era_get_run`, `era_get_candidate`, `era_compare_candidates`) so chat agents can inspect and compare runs directly.

---

## 🖼️ Screenshots

| | |
|---|---|
| **🧪 Experiments: Run List · Detail by State · Legacy Candidate Analysis**<br/><sub>Every state has its own first screen: results, why it failed, queued, running, connection lost. History is read a page at a time (Load earlier runs), a search is answered by each machine over its whole history, and result files download whole whatever their size. Runs of the plugin’s own tasks keep the KPIs, scatter plot, lineage, guard lines and unified code diff, with the chart and the table finding the same candidate.</sub><br/><img alt="Experiments page" src="./docs/assets/dashboard-experiments.png" width="100%" /> | **📋 Projects & samples: My Projects · Official Samples · Sample Result · Plugin Tasks (legacy)**<br/><sub>Per machine, whether each project can start and what it lacks; projects of your own show the version of their files and are registered with the 5-step Register my project wizard. Legacy tasks: create with the 5-step wizard, version-edit, validate the baseline, clone, or archive.</sub><br/><img alt="Plugin tasks (legacy)" src="./docs/assets/dashboard-tasks.png" width="100%" /> |
| **🖥️ Servers: Local & Remote GPU Fleet**<br/><sub>Choose where first (this machine / an SSH server / an existing service URL); the first contact shows the `SHA-256` host-key fingerprint and one action trusts it; see what a deploy installs before confirming, with progress and result shown in place; a deploy cut short by a restart of DSH comes back with what the server says is running now.</sub><br/><img alt="Servers page" src="./docs/assets/dashboard-servers.png" width="100%" /> | **⚙️ Settings: Generator for Legacy Tasks · General**<br/><sub>Model, base URL, API key (stored locally with user-only permissions or via env var) and the scripted generator; general settings are saved separately.</sub><br/><img alt="Settings page" src="./docs/assets/dashboard-model.png" width="100%" /> |

---

## 🏗️ Architecture & Design

```text
Browser (DSH Sidebar "ERA")
  └─ React Dashboard: Experiments / Projects & samples / Servers / Settings · Task Wizard · Path Picker
       │  POST /era/api/<method> (loopback / trusted-host fence)
DSH Host Half (plugin/, Node / Cordis plugin)
  ├─ Settings store (~/.dsh/era/settings.json with .bak recovery)
  ├─ Execution target registry (supervised local service / OpenSSH tunnels / reachable URLs)
  └─ Routes + typed client (attaches model config & API key per run in memory only)
       │  HTTP (local 127.0.0.1:18765, remote via SSH tunnel)
era-runner Service (python/, FastAPI)
  ├─ Original entry → source verification → original command → logs and artifacts
  └─ Legacy plugin task → independent worker
       └─ Vendored futs.search + observation hooks → events.jsonl (single source of truth)
          Task protocol v2: templates (python_function / script / trainer / notebook)
                          × evaluators (metrics_json / stdout_json / script)
```

The following search settings apply to explicitly selected legacy plugin tasks.

- Legacy tasks use a separate copy of the original `futs.py`. [Source record](./python/src/era_runner/vendor/era/VENDORED.md)
- **Resilient search**: Failed or timed-out candidates receive a finite sentinel score and remain in the tree; duplicate programs are skipped without re-execution.
- **Explicit guard semantics**: Tasks declare one primary metric (`max` / `min`) and optional guards. Violating any guard yields a search score strictly worse than any valid candidate; raw metrics, search scores, and guard verdicts are all recorded.

---

## 📋 Requirements & Compatibility

| Component | Requirement | Notes |
|---|---|---|
| **DeepSeek Harness (DSH)** | `0.3.0-rc.1` (`>=0.3.0-rc.1 <0.4.0-0`) | Supports both `desktop` and `web` profiles; DSH 0.2.x is no longer supported |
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
uv run python ../tools/era_upstream.py sync
uv run era entries --wait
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

> The plugin starts the local service using `era` on `PATH` or inside `<repo>/python/.venv`. If the service is outdated, choose the virtual environment's executable in Servers.

---

### Option 2: Let DSH Install It for You

Paste this prompt into any DSH conversation:

```text
Install the dsh-era plugin (https://github.com/huanlanmie/dsh-era) for me:
1. Clone https://github.com/huanlanmie/dsh-era.git to a local folder (e.g. ~/dsh-era)
2. Run `uv sync --all-extras` inside `dsh-era/python` (remind me if `uv` is missing)
3. Run `uv run python ../tools/era_upstream.py sync` and `uv run era entries --wait` in that same directory to initialize and verify the source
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
cd python
uv sync --all-extras
uv run python ../tools/era_upstream.py sync
uv run era entries --wait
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

Choose a machine and an original entry under **Experiments**. Use `official-futs-test` for a keyless smoke test. The log should show four passing tests. Each experiment declares its own dependencies and reads its own credentials. Register a project of your own from the dashboard (**Projects & samples → Register my project**), or put its descriptor under `~/.dsh/era/entries/` (local) or `~/era/entries/` (remote).

For **legacy plugin tasks**, pick the task explicitly. The generator under **Settings** and the task wizard under **Projects & samples** apply to these tasks.

1. **Keyless End-to-End Check**: Open **ERA**, click **New experiment** under **Experiments**, choose `local` as the machine and `CPU Regression (cpu_regression)` from the legacy tasks, `3` iterations, and click **Start on local**. In ~10–15 seconds you should see C01–C03 on the scatter plot with best RMSE ~`0.6255` (baseline `0.7339`); click any candidate to open its hypothesis & code diff.
2. **Connect an LLM**: Open **Settings**, choose **LLM (OpenAI-compatible)**, fill in the model name (e.g. `deepseek-chat`), base URL (e.g. `https://api.deepseek.com/v1`), and API key (or env var name `ERA_LLM_API_KEY`). Click **Test the model**, then **Save**.
3. **Create Your Own Task**: Under **Projects & samples**, open **Plugin tasks (legacy)** and click **New task** to walk through the 5 steps (Basics → Problem and constraints → Starting program → Run environment → Scoring and checks), picking files and folders on the chosen machine; save, and run **Save and validate baseline** before launching a full search.

---

## 🖥️ Remote GPU Server Deployment

Remote servers only need **Linux + SSH access** (no `sudo`/root required; everything lives in `~/era/`).

### Via the Dashboard (Recommended)

1. Go to **ERA → Servers → Add a server** and choose where first: **this machine**, an **SSH server**, or an **existing service URL**.
2. For an SSH server, enter a display name, SSH host (`~/.ssh/config` alias or `user@host`), and **SSH key** or **Username + password**. Ports and folders are under the advanced settings.
3. Click **Test connection**: the page says what it is checking, and at the first contact shows the server’s `SHA-256` host-key fingerprint; compare it and click **Checked: trust and test again** (saved to `~/.dsh/era/known_hosts`).
4. Click **Deploy / Update** to see what will be installed (target, install location, official version) before confirming. Both deployment paths use `tools/era_bundle.py` to ship the complete official archive, manifest, verification tool, entries and service. The installer stages each release in its own environment and verifies its source before switching. A failed service check triggers restoration of the previous listener.
5. Click **Save**, or **Save and use** to go straight back to the new-experiment page — the SSH tunnel starts immediately and the server appears among the machines to run on.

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

When enabled under **Settings → General** (takes effect after restarting DSH), four read-only tools are registered:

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
- [`docs/decisions.md`](./docs/decisions.md): Key architecture & engineering decisions (D1–D20)
- [`docs/dsh-0.3.0-rc.1-check.md`](./docs/dsh-0.3.0-rc.1-check.md): Host interface compatibility checklist for DSH 0.3.0-rc.1
- [`tasks/nnunet_lidc/README.md`](./tasks/nnunet_lidc/README.md): nnU-Net v2 GPU task template setup guide

---

## 📄 License & Acknowledgements

Licensed under the [Apache License 2.0](./LICENSE). See [`NOTICE`](./NOTICE) for full third-party attributions:

- Core search algorithm `futs.py` is vendored unmodified from [google-research/era](https://github.com/google-research/era) (Apache-2.0).
- Browser trust fence, tsdown client bundling, and double-mount guard follow patterns from [dsh-better-sidebar](https://github.com/omdsh-dev/DSH-better-sidebar) (MIT) and [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (MIT).
