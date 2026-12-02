# tasks/

每个子目录是一个任务：一份 `task.yaml`（协议见 [`../docs/protocol.md`](../docs/protocol.md) 第 1 节）加上任务文件。内置任务随应用发布、只读；看板里创建的任务在别处（本机 `~/.dsh/era/tasks/`）。

| 任务 | 状态 | 模板 | 用途 |
|---|---|---|---|
| `cpu_regression/` | 可加载、就绪 | `python_function` + `script` 评估 | 验收①：CPU 回归（California Housing，RMSE 越小越好）。一个候选几秒到一分钟 |
| `nnunet_lidc/` | 文件齐全，**未就绪**（两条保护线的阈值等团队锁定） | `trainer` + `script` 评估 | 验收③：LIDC-IDRI 肺结节分割（nnU-Net v2），见其 [README](nnunet_lidc/README.md) |

说明：

- `cpu_regression` 的数据不在仓库里。运行 `python tasks/cpu_regression/fetch_data.py` 从上游取 `train.csv`；任务的 `prepare` 命令（`prepare_split.py`）在首次运行前做 80/20 本地划分，与 `playground_s3e1.py` 的 `prepare_data()` 一致（划分结果与 v1 适配器逐字节相同）。
- 新增任务不需要改引擎：在看板里用「新建任务」向导创建，或者在这里新建一个目录写 `task.yaml`（四种执行模板、三种评估方式，见协议）。v1 协议（`executor.runner` / `evaluator.evaluator` 适配器 id）仍然可以加载，只为兼容旧安装。
