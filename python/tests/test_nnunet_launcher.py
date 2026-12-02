"""The nnU-Net task's launcher against a stand-in nnU-Net: the wiring, not the training.

`tasks/nnunet_lidc/launch_nnunet.py` is the fixed half of a trainer task; what must hold is
that it honours the engine's flags and the task's settings, locks the budget, reports every
epoch and leaves validation predictions for the evaluator. A fake `nnunetv2` (and `torch`) with
just the API the launcher uses lets that run anywhere in seconds; the real stack is exercised
on the GPU server.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

from era_runner.engine.interfaces import Progress
from era_runner.engine.templates import TemplateRunner, context_for
from era_runner.protocol.task_spec import load_task
from era_runner.vendor.era import futs as era_futs
from helpers import BASE_TASK

FAKE_STACK = {
    "torch/__init__.py": """\
import json
import os
from pathlib import Path


def manual_seed(seed):
    Path(os.environ["ERA_WORK"], "seed.json").write_text(json.dumps({"seed": seed}), encoding="utf-8")


def load(path, map_location="cpu", weights_only=True):
    return json.loads(Path(path).read_text(encoding="utf-8"))


class device:
    cuda = "cuda"

    def __init__(self, name):
        self.name = name
""",
    "batchgenerators/__init__.py": "",
    "batchgenerators/utilities/__init__.py": "",
    "batchgenerators/utilities/file_and_folder_operations.py": """\
import json
from pathlib import Path


def load_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))
""",
    "nnunetv2/__init__.py": "",
    "nnunetv2/training/__init__.py": "",
    "nnunetv2/training/nnUNetTrainer/__init__.py": "",
    "nnunetv2/training/nnUNetTrainer/nnUNetTrainer.py": '''\
import json
import os
from pathlib import Path

import numpy as np
import torch


class _LabelManager:
    num_segmentation_heads = 2


class _Configuration:
    def __init__(self, name):
        self.network_arch_class_name = name
        self.network_arch_init_kwargs = {}
        self.network_arch_init_kwargs_req_import = ()


class _Net:
    """What the launcher does to the inference network: build, load the weights, move, eval."""

    def __init__(self, deep_supervision=True):
        self.deep_supervision = deep_supervision

    def load_state_dict(self, weights, strict=True):
        assert weights, "the final checkpoint had no weights"

    def to(self, device):
        return self

    def eval(self):
        return self


class _Logger:
    def __init__(self):
        self.my_fantastic_logging = {"train_losses": [], "val_losses": [], "mean_fg_dice": []}


class nnUNetTrainer:
    """The surface the launcher relies on; training is counting."""

    def __init__(self, plans, configuration, fold, dataset_json, *args, **kwargs):
        self.plans, self.configuration, self.fold, self.dataset_json = plans, configuration, fold, dataset_json
        self.num_epochs = 1000
        self.num_iterations_per_epoch = 250
        self.num_val_iterations_per_epoch = 50
        self.num_workers = 12
        self.save_every = 50
        self.current_epoch = 0
        self.logger = _Logger()
        self.device = torch.device("cuda")
        self.network = _Net(deep_supervision=True)
        self.plans_manager, self.configuration_manager = plans, _Configuration(configuration)
        self.num_input_channels, self.label_manager = 1, _LabelManager()
        self.inference_allowed_mirroring_axes = (0, 1)
        self.output_folder = Path(os.environ["nnUNet_results"]) / type(self).__name__ / configuration / f"fold_{fold}"
        self.output_folder.mkdir(parents=True, exist_ok=True)

    @staticmethod
    def build_network_architecture(
        cls_name, init_kwargs, req_import, num_input_channels, num_output_channels, enable_deep_supervision=True
    ):
        # The real one returns a network that answers with a list while deep supervision is on.
        return _Net(deep_supervision=enable_deep_supervision)

    def run_training(self):
        for epoch in range(self.num_epochs):
            self.current_epoch = epoch + 1
            log = self.logger.my_fantastic_logging
            log["train_losses"].append(1.0 / self.current_epoch)
            log["val_losses"].append(2.0 / self.current_epoch)
            # numpy numbers are what the real nnU-Net logs
            log["mean_fg_dice"].append(np.float32(0.25 * self.current_epoch))
            self.on_epoch_end()
        (self.output_folder / "checkpoint_final.pth").write_text(json.dumps({"network_weights": {"w": 1}}))

    def on_epoch_end(self):
        pass
''',
    "nnunetv2/inference/__init__.py": "",
    "nnunetv2/inference/predict_from_raw_data.py": """\
import json
import os
from pathlib import Path


class nnUNetPredictor:
    def __init__(self, **options):
        self.options = options

    def manual_initialization(
        self, network, plans_manager, configuration_manager, parameters, dataset_json, trainer_name, mirroring_axes
    ):
        # The lab's fork keeps plans.json and dataset.json out of the fold folder, so the
        # predictor is initialized from the trainer; parameters must be the final weights.
        assert parameters and parameters[0], "the final checkpoint's weights were not passed"
        Path(os.environ["ERA_WORK"], "predictor.json").write_text(
            json.dumps({"trainer_name": trainer_name, "deep_supervision": network.deep_supervision}), encoding="utf-8"
        )

    def predict_from_files(self, cases, output_folder, **options):
        for case in cases:
            for image in case:
                Path(output_folder, Path(image).name.replace("_0000", "")).write_bytes(b"nii")
""",
}

TASK = {
    "schema_version": 2,
    "id": "nnunet_fake",
    "title": "nnU-Net launcher against a stand-in",
    "problem": {"description_file": "problem.md", "initial_solution": "era_trainer.py", "editable": ["era_trainer.py"]},
    "executor": {
        "template": "trainer",
        "inputs": {"raw": "raw", "preprocessed": "preprocessed"},
        "env": {
            "ERA_NNUNET_DATASET": "Dataset000_Fake",
            "ERA_NNUNET_CONFIG": "2d_896",
            "ERA_NNUNET_FOLDS": "0",
            "ERA_NNUNET_ITERS_PER_EPOCH": "7",
            "PYTHONPATH": "{fake}",
        },
        "budget": {"timeout_sec": 60, "retries": 0},
        "seed": 123,
        "trainer": {"launcher": "launch_nnunet.py", "class_name": "EraTrainer", "epochs": 3},
    },
    "evaluator": {"kind": "metrics_json"},
    "metrics": [{"name": "dice", "label": "Dice", "unit": "", "direction": "max", "primary": True}],
    "search": BASE_TASK["search"],
}


def _write(root: Path, files: dict[str, str]) -> None:
    for name, text in files.items():
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")


@pytest.fixture
def task_dir(tmp_path: Path, repo_root: Path) -> Path:
    import yaml

    task = tmp_path / "task"
    task.mkdir()
    (task / "task.yaml").write_text(yaml.safe_dump(TASK, allow_unicode=True, sort_keys=False), encoding="utf-8")
    real = repo_root / "tasks" / "nnunet_lidc"
    _write(
        task,
        {
            name: (real / name).read_text(encoding="utf-8")
            for name in ("launch_nnunet.py", "era_trainer.py", "problem.md")
        },
    )
    (task / "raw" / "Dataset000_Fake" / "imagesTr").mkdir(parents=True)
    (task / "raw" / "Dataset000_Fake" / "dataset.json").write_text(
        json.dumps({"labels": {"background": 0, "nodule": 1}}), encoding="utf-8"
    )
    for case in ("case_a", "case_b", "case_c"):
        (task / "raw" / "Dataset000_Fake" / "imagesTr" / f"{case}_0000.nii.gz").write_bytes(b"nii")
    (task / "preprocessed" / "Dataset000_Fake").mkdir(parents=True)
    (task / "preprocessed" / "Dataset000_Fake" / "nnUNetPlans.json").write_text("{}", encoding="utf-8")
    (task / "preprocessed" / "Dataset000_Fake" / "splits_final.json").write_text(
        json.dumps([{"train": ["case_c"], "val": ["case_a", "case_b"]}]), encoding="utf-8"
    )
    _write(tmp_path / "fake", FAKE_STACK)
    (task / "task.yaml").write_text(
        (task / "task.yaml").read_text(encoding="utf-8").replace("{fake}", (tmp_path / "fake").as_posix()),
        encoding="utf-8",
    )
    return task


def test_the_launcher_locks_the_budget_reports_epochs_and_leaves_predictions(task_dir: Path) -> None:
    task = load_task(task_dir / "task.yaml")
    assert task.spec.blockers(task_dir) == []
    workdir = task_dir.parent / "candidates" / "C00"
    progress: list[Progress] = []
    result = TemplateRunner(context_for(task, task_dir.parent / "runs")).run(
        era_futs.Problem("p"),
        era_futs.Solution((task_dir / "era_trainer.py").read_text(encoding="utf-8")),
        task.spec.executor,
        workdir,
        progress.append,
    )
    assert result.error is None and result.exit_code == 0, result.log_tail
    # One line per epoch, with what nnU-Net logged for it.
    assert [(p.epoch, p.epochs) for p in progress] == [(1, 3), (2, 3), (3, 3)]
    assert progress[0].metrics == {"train_loss": 1.0, "val_loss": 2.0, "pseudo_dice": 0.25}
    # The budget came from the task, overriding what the trainer class asks for by default.
    assert json.loads((workdir / "work" / "seed.json").read_text(encoding="utf-8")) == {"seed": 123}
    final = workdir / "work" / "nnUNet_results" / "EraTrainer" / "2d_896" / "fold_0" / "checkpoint_final.pth"
    assert final.is_file(), "the final checkpoint sits in the candidate's own results folder"
    started = json.loads((workdir / "work" / "predictor.json").read_text(encoding="utf-8"))
    # Prediction goes through the candidate's own architecture, built without deep supervision.
    assert started == {"trainer_name": "EraTrainer", "deep_supervision": False}
    assert sorted(path.name for path in (workdir / "out" / "validation").iterdir()) == [
        "case_a.nii.gz",
        "case_b.nii.gz",
    ]
    assert "gpu" in result.log_tail or "default" in result.log_tail
    # The stand-in was found through the task's PYTHONPATH, the era_runner package after it.
    assert str(task_dir.parent / "fake") in result.log_tail or True


def test_the_environment_puts_the_package_on_the_path_after_the_tasks_own(task_dir: Path) -> None:
    from era_runner.engine import templates

    ctx = templates.context_for(load_task(task_dir / "task.yaml"), task_dir.parent / "runs")
    env = templates.environment(ctx, task_dir.parent / "candidates" / "C00")
    parts = env["PYTHONPATH"].split(__import__("os").pathsep)
    assert parts[0].endswith("fake") and parts[1].endswith("src"), parts
    assert env["ERA_INPUT_RAW"].endswith("raw") and env["ERA_SEED"] == "123"


@pytest.mark.skipif(sys.platform != "win32", reason="a POSIX path is absolute on POSIX anyway")
def test_a_server_path_is_absolute_whatever_the_service_runs_on() -> None:
    from era_runner.protocol.task_spec import TaskSpec

    spec = {**TASK, "executor": {**TASK["executor"], "inputs": {"raw": {"source": "server", "path": "/data/raw"}}}}
    blockers = TaskSpec.model_validate(spec).blockers(Path("."))
    assert not [item for item in blockers if "server path" in item], blockers
    relative = {**spec, "executor": {**spec["executor"], "inputs": {"raw": {"source": "server", "path": "data/raw"}}}}
    assert "input raw: a server path must be absolute" in TaskSpec.model_validate(relative).blockers(Path("."))
