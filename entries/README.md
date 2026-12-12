# 原版入口描述

这个文件夹里的每个 `*.json` 描述一个**原版 ERA 入口**：它从哪来、用什么命令启动、收哪些输入、需要什么才能启动、结果和指标写在哪。有了描述，`era-runner` 服务就能照原样启动它——提示词、模型调用、搜索、执行、评分和结果全部由入口自己决定，插件不替它拼任何东西。

协议见 [`docs/protocol.md`](../docs/protocol.md) 第 7、8 节。

## 内置的入口

都来自固定的官方提交 [`google-research/era@012c2d39`](https://github.com/google-research/era/tree/012c2d3957a3a6a249af2bbeeae53bbbd2182558)，整棵树随发布包交付，启动前按基准清单逐字节校验。

| `entry_id` | 是什么 | 能否从这里启动 | 如实说明 |
|---|---|---|---|
| `official-futs-test` | 搜索引擎核心 `implementation/futs_test.py` 的 absl 单元测试 | 能 | 需要服务环境里有 `absl-py`（`uv sync --extra upstream`）。它验证的是接入方式：校验源码树 → 复制工作副本 → 原样启动 → 读回退出码。**它是测试，不是实验**：不调用模型，没有结果 |
| `official-california-housing` | 官方回归示例 `implementation/playground_s3e1.py`（加州房价，Gemini，负 RMSE） | 能，但目前不会就绪 | 需要 `GEMINI_API_KEY`（入口自己从环境变量读）和几个 Python 包；更需要一个沙箱实现——公开提交里的 `implementation/sandbox.py` 只有接口，`Sandbox.run` 直接抛 `NotImplementedError`。入口清单里会逐条列出缺什么 |
| `official-notebook-experiment-pipeline` | FUTS 在加州房价上的实验流程 notebook | 不能（需要交互） | 导入公开提交里不存在的 `ExecSandbox`；在 Jupyter 里逐单元运行 |
| `official-notebook-single-cell` | 单细胞批次整合任务的官方定义 notebook | 不能 | 它是任务定义，不是搜索入口；数据要从 Kaggle 下载 |
| `official-notebook-flu-forecast` | CDC FluSight 流感预测任务的官方定义 notebook | 不能 | 同上：任务定义，数据与依赖不在固定提交里 |

「不能」不是遗漏：notebook 需要交互，或者依赖不在提交里。登记它们是为了让清单如实说出每一个入口的实际状态。

## 写一个自己的入口

这台机器自己的描述放在服务启动时的 `--user-entries-dir`（默认 `<DSH home>/era/entries`），`origin` 记为 `user`，同名时覆盖内置的。自己写的启动程序用 `source.kind: "project"`，列出自有文件和它们的摘要，版本就是这些摘要的合成：

```json
{
  "schema_version": 1,
  "entry_id": "my-search",
  "title": "我的搜索",
  "summary": "一句话说明它做什么。",
  "source": { "kind": "project", "label": "my project", "files": { "search.py": "<sha256>" } },
  "root": "${entries_dir}",
  "launch": { "command": ["${python}", "search.py"], "cwd": "." },
  "inputs": [
    { "id": "prompt", "type": "text", "flag": "--prompt", "required": true, "label": "提示词" },
    { "id": "nodes", "type": "int", "flag": "--nodes", "default": 10 },
    { "id": "data", "type": "file", "flag": "--data" }
  ],
  "prompt": { "channel": "argv", "input": "prompt" },
  "credential": { "kind": "env", "name": "MY_MODEL_KEY", "label": "模型密钥" },
  "dependencies": [
    { "kind": "env", "name": "MY_MODEL_KEY", "label": "模型密钥" },
    { "kind": "python_module", "name": "scanpy", "label": "scanpy" }
  ],
  "outputs": { "root": "run://results" },
  "artifacts": [{ "id": "best", "label": "最佳程序", "paths": ["best_*.py"] }],
  "metrics": [
    {
      "id": "best_score",
      "label": "最佳得分（越大越好）",
      "direction": "max",
      "source": { "file": "progress.json", "pointer": "/*/score", "aggregate": "max" }
    }
  ],
  "success": { "exit_code": 0, "files": ["progress.json"] }
}
```

几条容易踩的规则：

- `source.files` 里写的是文件的实际摘要（`sha256sum search.py`）；文件变了，入口的版本跟着变，清单会提示它与登记的不符。
- `command` 是 argv 数组，不经 shell。用户提交的文本作为独立的一项到达入口，逐字节不变。
- 没在 `inputs` 里声明的发不过来；请求里出现 `model`、`iterations`、`env`、`guards` 这类旧插件的旋钮会被明确拒绝——模型、预算和保护线由入口自己决定。
- **凭据由入口自己读。** 描述里只写变量名或文件路径；运行记录里只有名字和是否具备，永不含值。环境变量凭据要同时声明为 `env` 依赖，入口清单才会如实报告它缺不缺。
- 官方入口（`source.kind: "official"`）必须写 `launch.workspace: "copy"`，在每次运行的工作副本里跑，已核实的源码树永不被写入。
- `success` 的退出码为 0 不算一次成功的实验：把必须出现的结果文件也写上，没写出来会记为 `no-result`。
- 指标只从入口自己的输出文件里读，界面上的每个数都带着文件、JSON Pointer 和文件摘要。上游只导出最终值时，不要声明逐轮指标。

查看这台机器上的入口清单：`era entries`（以及读不出来的描述文件）。
