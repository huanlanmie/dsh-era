#!/usr/bin/env python
"""Evaluator of the nnunet_lidc task: the Val metrics of one candidate, in original CT space.

The engine runs it after the launcher, with
    <python> evaluate_lidc_val.py --candidate <dir> --out <out> --work <work> --data <data>
                                --input raw=<nnUNet_raw> --input preprocessed=<nnUNet_preprocessed>
and reads the one JSON object it prints:

    dice           case-equal-weight 3D Dice of the foreground label, with the ignore label's
                   voxels left out — the lab's locked definition (mdv_s4.py ``dice_ignore``),
                   which also gives 0 to a case where both masks are empty.
    lesion_recall  share of GT nodules (connected components of the foreground label) that the
                   prediction covers by at least ``lesion_overlap`` of their voxels.
    fp_per_scan    predicted components that overlap no GT nodule, averaged over the cases.
    val_cases      how many cases were scored.

The last two follow the task's documented defaults (README.md); the thresholds of the guard
lines on them are the team's to lock (task.yaml, ``guards``).

evaluator.config: foreground_label (1), ignore_label (2), lesion_overlap (0.0), connectivity (26),
                  min_component_voxels (1: predicted components smaller than this are ignored).
"""

from __future__ import annotations

import math
import os
import sys
from pathlib import Path

import numpy as np
import SimpleITK as sitk
from batchgenerators.utilities.file_and_folder_operations import load_json

from era_runner.engine import runtime

SUFFIX = ".nii.gz"


def components(mask: np.ndarray, connectivity: int) -> np.ndarray:
    """Labels the connected components of a boolean volume (int labels, 0 = background)."""
    labeling = sitk.ConnectedComponentImageFilter()
    labeling.SetFullyConnected(connectivity == 26)
    return sitk.GetArrayFromImage(labeling.Execute(sitk.GetImageFromArray(mask.astype(np.uint8))))


def same_geometry(a: sitk.Image, b: sitk.Image) -> bool:
    return (
        a.GetSize() == b.GetSize()
        and np.allclose(a.GetOrigin(), b.GetOrigin(), atol=1e-3)
        and np.allclose(a.GetSpacing(), b.GetSpacing(), atol=1e-4)
        and np.allclose(a.GetDirection(), b.GetDirection(), atol=1e-4)
    )


def main() -> int:
    args = runtime.parse_evaluator_flags()
    config = runtime.evaluator_config()
    foreground = int(config.get("foreground_label", 1))
    ignore = int(config.get("ignore_label", 2))
    overlap_needed = float(config.get("lesion_overlap", 0.0))
    connectivity = int(config.get("connectivity", 26))
    min_voxels = int(config.get("min_component_voxels", 1))
    dataset = os.environ.get("ERA_NNUNET_DATASET", "").strip()
    if not dataset or "raw" not in args.inputs or "preprocessed" not in args.inputs:
        print("evaluator needs ERA_NNUNET_DATASET and the inputs raw and preprocessed", file=sys.stderr)
        return 2
    raw: Path = args.inputs["raw"]
    preprocessed: Path = args.inputs["preprocessed"]
    fold = int(os.environ.get("ERA_NNUNET_FOLDS", "0").split(",")[0])

    predictions = sorted((args.out / "validation").glob(f"*{SUFFIX}"))
    if not predictions:
        print("no predictions in the validation folder: the launcher did not get that far", file=sys.stderr)
        return 1
    expected = set(load_json(str(preprocessed / dataset / "splits_final.json"))[fold]["val"])
    scored = [path for path in predictions if path.name[: -len(SUFFIX)] in expected]
    if not scored:
        print(f"none of the {len(predictions)} predictions is a validation case of fold {fold}", file=sys.stderr)
        return 1

    dice_values: list[float] = []
    nodules_total = 0
    nodules_hit = 0
    false_positives: list[float] = []
    for prediction in scored:
        truth_image = sitk.ReadImage(str(raw / dataset / "labelsTr" / prediction.name))
        predicted_image = sitk.ReadImage(str(prediction))
        if not same_geometry(truth_image, predicted_image):
            # The prediction should already be in the original space; line it up if it is not.
            predicted_image = sitk.Resample(predicted_image, truth_image, sitk.Transform(), sitk.sitkNearestNeighbor, 0)
        truth = sitk.GetArrayFromImage(truth_image)
        predicted = sitk.GetArrayFromImage(predicted_image)
        valid = truth != ignore
        target = (truth == foreground) & valid
        produced = (predicted == foreground) & valid
        if min_voxels > 1:
            # Specks smaller than the threshold are dropped before anything is counted (the
            # "FP/scan 工作点" of the research notes: an untrained network leaves hundreds of
            # thousands of one-voxel components per scan).
            specks = components(produced, connectivity)
            if specks.max():
                produced &= np.bincount(specks.ravel())[specks] >= min_voxels
        intersection = int((target & produced).sum())
        dice_values.append(2 * intersection / max(1, int(produced.sum()) + int(target.sum())))

        nodules = components(target, connectivity)
        count = int(nodules.max())
        nodules_total += count
        found = components(produced, connectivity)
        if count:
            sizes = np.bincount(nodules.ravel(), minlength=count + 1)[1:]
            covered = np.bincount(nodules[target & produced].ravel(), minlength=count + 1)[1:]
            nodules_hit += int((covered >= np.maximum(1, np.ceil(overlap_needed * sizes))).sum())
        overlaps = np.unique(found[(nodules > 0) & (found > 0)])
        false_positives.append(float(int(found.max()) - len(overlaps)))

    metrics = {
        "dice": sum(dice_values) / len(dice_values),
        "lesion_recall": nodules_hit / max(1, nodules_total),
        "fp_per_scan": sum(false_positives) / len(false_positives),
        "val_cases": len(scored),
    }
    if not all(math.isfinite(value) for value in metrics.values()):
        print(f"metrics are not finite: {metrics}", file=sys.stderr)
        return 1
    runtime.write_metrics(metrics)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
