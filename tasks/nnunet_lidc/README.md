# nnunet_lidc（GPU 分割任务模板示例）

基于任务协议 v2 `trainer` 模板实现的医学影像分割示例任务：候选是一个定义自定义 `nnUNetTrainer` 的单文件 Python 模块，任务自带的启动脚本负责训练和验证推理，评估脚本在原始 CT 空间评分。搜索引擎本身不包含任何针对 nnU-Net 的专用代码。

## 文件说明

| 文件 | 作用 | 谁来修改 |
|---|---|---|
| `task.yaml` | 任务定义：数据路径、环境、预算、指标、保护线 | 使用者（配置本机/服务器路径并锁定保护线） |
| `problem.md` | 给大模型看的问题描述与程序契约 | 使用者 |
| `era_trainer.py` | 基线方案（C00）：标准 nnU-Net v2 Trainer | 大模型每轮自动改写此文件 |
| `launch_nnunet.py` | 固定启动脚本：设置环境 → 构建 Trainer → 锁定训练预算 → 逐 epoch 上报 `ERA_PROGRESS` → 推理验证集 | 使用者（模型不可改） |
| `evaluate_lidc_val.py` | 评估脚本：病例等权 3D Dice（label 2 忽略）、病灶级 Recall、FP/scan，输出一行 JSON | 使用者（模型不可改） |

## 环境前提

在运行此任务的 GPU 服务器上需要提前准备好：

1. **Python / conda 环境**：安装 `nnunetv2`（v2.5+）、PyTorch（CUDA）、`SimpleITK`、`scipy`、`scikit-image` 等依赖。
2. **nnU-Net v2 格式数据集**：在服务器上准备好 `nnUNet_raw` 与 `nnUNet_preprocessed` 目录，并完成目标配置（如 `2d` 或 `3d_fullres`）的预处理与 `splits_final.json` 划分。
3. **只读保护**：训练检查点与验证预测全部写入候选独立目录（`{work}/nnUNet_results/...` 与 `{out}/validation/`），不会修改你的原始数据集目录。

## 使用前需要配置的参数

默认 `task.yaml` 中带有占位路径和未锁定的保护线草案（`locked: false`），因此默认处于「未就绪」状态。在看板的 **「任务 → 复制 / 编辑」** 或直接修改 `task.yaml`：

| 字段 | 说明 |
|---|---|
| `executor.inputs.raw.path` | 服务器上 `nnUNet_raw` 的绝对路径（可用看板的「浏览…」弹窗选择） |
| `executor.inputs.preprocessed.path` | 服务器上 `nnUNet_preprocessed` 的绝对路径 |
| `executor.python` | 装有 `nnunetv2` 的 Python 解释器完整路径 |
| `executor.env.ERA_NNUNET_DATASET` | 数据集目录名，如 `Dataset001_LIDC` |
| `executor.env.ERA_NNUNET_CONFIG` | nnU-Net plans 配置名，如 `2d`、`3d_fullres` |
| `executor.env.ERA_NNUNET_FOLDS` | 训练 fold（默认 `0`） |
| `executor.env.ERA_NNUNET_ITERS_PER_EPOCH` | 每轮训练迭代步数（默认 `250`） |
| `executor.env.ERA_NNUNET_GPU` | 可选，指定 GPU 编号；留空时启动脚本自动选择空闲显存最多的一张卡 |
| `guards[].value` 与 `locked: true` | 设定病灶级召回与 FP/scan 的保护线阈值并锁定（或移除不需要的保护线） |
| `evaluator.config.min_component_voxels` | 可选，丢弃过小假阳性连通域的体素数下限（默认 `1`） |
| `baseline` | 可选，跑出同预算基线后填入 `{dice: <基线值>}`，看板散点图将显示基线虚线 |

### 快速冒烟验证

在正式跑几十个 epoch 之前，建议先在环境变量中添加 `ERA_SMOKE=1`（只跑 1 个 epoch、2 个迭代、前 2 例验证病例），在看板里点击 **「试跑基线」** 确认 GPU 环境、推理与评估链路完全畅通后再去掉 `ERA_SMOKE` 开始正式搜索。

## 评分约定

主指标为验证集病例等权 3D Dice（`direction: max`，忽略标签 2 的体素）。通过全部保护线时搜索分数等于主指标；违反任一保护线返回 `search.violation_score`（`-1.0`），执行失败返回 `search.failure_score`（`-2.0`）。原始指标、搜索分数、保护线判定结果均完整记录在事件日志中。
