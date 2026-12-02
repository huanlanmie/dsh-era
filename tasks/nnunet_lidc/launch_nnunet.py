#!/usr/bin/env python
"""Launcher of the nnunet_lidc task (a task file: the model never edits it).

The engine starts it as
    <python> launch_nnunet.py --candidate-file era_trainer.py --class-name EraTrainer
                         --epochs 50 --seed 123 --out <out> --work <work> --data <data>
                         --input raw=<nnUNet_raw> --input preprocessed=<nnUNet_preprocessed>

and it
  1. points nnU-Net at the data (the two inputs) and at a results folder of its own,
  2. builds the candidate Trainer class with the plans of the dataset,
  3. locks the budget (epochs, iterations per epoch, seed, one dataloader worker),
  4. trains, printing one ERA_PROGRESS line per epoch,
  5. predicts the validation cases with the final checkpoint into {out}/validation
     (original image space; tile step 0.5, Gaussian importance, mirroring).
evaluate_lidc_val.py scores those predictions.

Task settings arrive as environment variables:
    ERA_NNUNET_DATASET          dataset folder name (e.g. Dataset001_LIDC)
    ERA_NNUNET_CONFIG           plans configuration (e.g. 2d or 3d_fullres)
    ERA_NNUNET_FOLDS            fold(s) to train, comma separated (0)
    ERA_NNUNET_ITERS_PER_EPOCH  training iterations per epoch (250)
    ERA_NNUNET_GPU              one GPU index to use; by default the one with the most free memory
    ERA_SMOKE=1                 a dry run: 1 epoch, 2 iterations, the first 2 validation cases
"""

from __future__ import annotations

import math
import os
import random
import subprocess
import sys
import time
from numbers import Real
from pathlib import Path

from era_runner.engine import runtime

SMOKE_EPOCHS = 1
SMOKE_ITERS = 2
SMOKE_VAL_ITERS = 4
SMOKE_CASES = 2


def setting(name: str, default: str) -> str:
    value = os.environ.get(name, "").strip()
    return value or default


def pick_gpu() -> str | None:
    """The GPU the task names, else the one with the most free memory right now."""
    chosen = os.environ.get("ERA_NNUNET_GPU", "").strip()
    if chosen:
        return chosen
    try:
        listing = subprocess.run(
            ["nvidia-smi", "--query-gpu=index,memory.free", "--format=csv,noheader,nounits"],
            capture_output=True,
            text=True,
            timeout=30,
            check=False,
        ).stdout
        free = [(int(index), float(mb)) for index, mb in (line.split(",") for line in listing.splitlines() if "," in line)]
        return str(max(free, key=lambda item: item[1])[0]) if free else None
    except (OSError, ValueError):
        return None


def main() -> int:
    args = runtime.parse_flags()
    inputs = args.inputs
    missing = [name for name in ("raw", "preprocessed") if name not in inputs]
    if missing:
        print(f"launcher needs the inputs {missing}", file=sys.stderr)
        return 2
    raw, preprocessed = inputs["raw"], inputs["preprocessed"]
    dataset = setting("ERA_NNUNET_DATASET", "")
    configuration = setting("ERA_NNUNET_CONFIG", "2d_896")
    folds = [int(part) for part in setting("ERA_NNUNET_FOLDS", "0").split(",") if part.strip()]
    iters_per_epoch = int(setting("ERA_NNUNET_ITERS_PER_EPOCH", "250"))
    smoke = setting("ERA_SMOKE", "") == "1"
    if not dataset:
        print("ERA_NNUNET_DATASET is not set", file=sys.stderr)
        return 2

    # nnU-Net finds data and writes results through these three variables. The results folder is
    # the candidate's own, so nothing is written into the lab's experiment folders.
    os.environ["nnUNet_raw"] = str(raw)
    os.environ["nnUNet_preprocessed"] = str(preprocessed)
    results = args.work / "nnUNet_results"
    results.mkdir(parents=True, exist_ok=True)
    os.environ["nnUNet_results"] = str(results)
    os.environ["nnUNet_compile"] = "f"  # compiling costs minutes per candidate; not for a search
    if "CUDA_VISIBLE_DEVICES" not in os.environ:
        gpu = pick_gpu()
        if gpu is not None:
            os.environ["CUDA_VISIBLE_DEVICES"] = gpu
    print(
        f"dataset {dataset} configuration {configuration} folds {folds} "
        f"gpu {os.environ.get('CUDA_VISIBLE_DEVICES', 'default')}{' (smoke)' if smoke else ''}",
        flush=True,
    )

    import numpy as np
    import torch
    from batchgenerators.utilities.file_and_folder_operations import load_json
    from nnunetv2.training.nnUNetTrainer.nnUNetTrainer import nnUNetTrainer

    candidate = args.load_class()
    if not (isinstance(candidate, type) and issubclass(candidate, nnUNetTrainer)):
        print(f"{args.class_name} must be a subclass of nnUNetTrainer", file=sys.stderr)
        return 2

    seed = args.seed if args.seed is not None else runtime.seed()
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)

    plans = load_json(str(preprocessed / dataset / "nnUNetPlans.json"))
    dataset_json = load_json(str(raw / dataset / "dataset.json"))
    for fold in folds:
        trainer = candidate(plans=plans, configuration=configuration, fold=fold, dataset_json=dataset_json)
        # The budget is the task's, not the candidate's: scores must stay comparable.
        trainer.num_epochs = SMOKE_EPOCHS if smoke else (args.epochs or 50)
        trainer.num_iterations_per_epoch = SMOKE_ITERS if smoke else iters_per_epoch
        if smoke:
            trainer.num_val_iterations_per_epoch = SMOKE_VAL_ITERS
        trainer.num_workers = 1
        trainer.save_every = trainer.num_epochs  # checkpoints only at the end of training
        _report_epochs(trainer)
        started = time.monotonic()
        trainer.run_training()
        print(f"fold {fold}: trained {trainer.num_epochs} epochs in {time.monotonic() - started:.0f}s", flush=True)
        cases = load_json(str(preprocessed / dataset / "splits_final.json"))[fold]["val"]
        if smoke:
            cases = cases[:SMOKE_CASES]
        _predict(trainer, raw, dataset, cases, args.out / "validation")
    return 0


def _report_epochs(trainer) -> None:
    """One progress line after every epoch, with the numbers nnU-Net logged for it.

    Reporting must never end a training: anything unexpected in the logger is skipped.
    """
    original = trainer.on_epoch_end

    def on_epoch_end() -> None:
        original()
        try:
            log = trainer.logger.my_fantastic_logging
            runtime.report_progress(
                epoch=trainer.current_epoch,
                epochs=trainer.num_epochs,
                train_loss=_number(_last(log, "train_losses")),
                val_loss=_number(_last(log, "val_losses")),
                # The training batches' foreground Dice (the "pseudo dice" of nnU-Net's log).
                pseudo_dice=_number(_last(log, "mean_fg_dice")),
            )
        except Exception as error:  # noqa: BLE001 - progress is optional, training is not
            print(f"progress line skipped: {type(error).__name__}: {error}", flush=True)

    trainer.on_epoch_end = on_epoch_end


def _last(log: dict, key: str):
    values = log.get(key) or []
    return values[-1] if values else None


def _number(value) -> float | None:
    """A finite real number as float (numpy numbers included); None for anything else."""
    if isinstance(value, bool) or not isinstance(value, Real):
        return None
    number = float(value)
    return number if math.isfinite(number) else None


def _predict(trainer, raw: Path, dataset: str, cases: list[str], target: Path) -> None:
    """Full-CT predictions of the validation cases with what the candidate just trained.

    The predictor is initialized from the trainer itself (manual initialization): some nnU-Net
    forks keep plans.json and dataset.json in the output folder's parent, where
    ``initialize_from_trained_model_folder`` does not look. Using the trainer's own network
    also means a candidate that changed the architecture is predicted with that architecture.
    """
    import torch
    from nnunetv2.inference.predict_from_raw_data import nnUNetPredictor

    checkpoint = Path(trainer.output_folder) / "checkpoint_final.pth"
    if not checkpoint.is_file():
        raise SystemExit(f"no final checkpoint at {checkpoint}")
    weights = torch.load(str(checkpoint), map_location="cpu", weights_only=False)["network_weights"]
    # The inference network is the candidate's architecture built without deep supervision: the
    # training network answers with a list of scales (one per stage), the predictor wants one map.
    network = trainer.build_network_architecture(
        trainer.configuration_manager.network_arch_class_name,
        trainer.configuration_manager.network_arch_init_kwargs,
        trainer.configuration_manager.network_arch_init_kwargs_req_import,
        trainer.num_input_channels,
        trainer.label_manager.num_segmentation_heads,
        enable_deep_supervision=False,
    )
    network.load_state_dict(weights, strict=True)
    network.to(trainer.device).eval()
    options = {
        "tile_step_size": 0.5,
        "use_gaussian": True,
        "use_mirroring": True,
        "perform_everything_on_device": True,
        "device": trainer.device,
        "verbose": False,
        "verbose_preprocessing": False,
    }
    try:
        predictor = nnUNetPredictor(allow_tqdm=False, **options)
    except TypeError:  # the upstream predictor has no allow_tqdm
        predictor = nnUNetPredictor(**options)
    predictor.manual_initialization(
        network,
        trainer.plans_manager,
        trainer.configuration_manager,
        [weights],
        trainer.dataset_json,
        type(trainer).__name__,
        trainer.inference_allowed_mirroring_axes,
    )
    target.mkdir(parents=True, exist_ok=True)
    by_case: dict[str, list[str]] = {}
    for image in sorted((raw / dataset / "imagesTr").glob("*.nii.gz")):
        by_case.setdefault(image.name[: -len("_0000.nii.gz")], []).append(str(image))
    missing = [case for case in cases if case not in by_case]
    if missing:
        raise SystemExit(f"no input image for the validation cases {missing[:3]}")
    started = time.monotonic()
    predictor.predict_from_files(
        [[*by_case[case]] for case in cases],
        str(target),
        save_probabilities=False,
        overwrite=True,
        num_processes_preprocessing=1,
        num_processes_segmentation_export=1,
    )
    print(f"predicted {len(cases)} validation cases in {time.monotonic() - started:.0f}s -> {target}", flush=True)


if __name__ == "__main__":
    raise SystemExit(main())
