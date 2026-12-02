"""Baseline (C00): the plain nnU-Net v2 trainer under the task's fixed budget.

The task's launcher sets the budget (epochs, iterations per epoch, seed, one dataloader
worker) and drives this class; it is the only file a candidate replaces.
"""

from nnunetv2.training.nnUNetTrainer.nnUNetTrainer import nnUNetTrainer


class EraTrainer(nnUNetTrainer):
    """Plain nnU-Net with the plans of the dataset: the root of the search tree."""
