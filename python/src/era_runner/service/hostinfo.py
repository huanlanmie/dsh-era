"""Host information for the health endpoint: GPUs, queue depth (best effort everywhere)."""

from __future__ import annotations

import shutil
import subprocess
import time

from era_runner.protocol.api_models import GpuInfo

_CACHE_TTL_SEC = 10.0
_cache: tuple[float, list[GpuInfo]] = (0.0, [])


def _query_nvidia_smi() -> list[GpuInfo]:
    """One `nvidia-smi` call, parsed; an empty list when the tool or the driver is absent."""
    exe = shutil.which("nvidia-smi")
    if exe is None:
        return []
    try:
        result = subprocess.run(  # noqa: S603 - fixed argv
            [
                exe,
                "--query-gpu=index,name,memory.total,memory.used,utilization.gpu",
                "--format=csv,noheader,nounits",
            ],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return []
    gpus: list[GpuInfo] = []
    for line in result.stdout.splitlines():
        parts = [p.strip() for p in line.split(",")]
        if len(parts) != 5 or not parts[0].isdigit():
            continue
        try:
            memory_mb = int(float(parts[2]))
            used_mb = int(float(parts[3]))
            utilization = int(float(parts[4]))
        except ValueError:
            continue
        gpus.append(
            GpuInfo(
                index=int(parts[0]),
                name=parts[1],
                memory_total_mb=memory_mb,
                memory_used_mb=used_mb,
                utilization_pct=utilization,
            )
        )
    return gpus


def gpu_info() -> list[GpuInfo]:
    """The host's GPUs, cached for ten seconds (the call costs ~100 ms)."""
    global _cache
    now = time.monotonic()
    if now - _cache[0] > _CACHE_TTL_SEC:
        _cache = (now, _query_nvidia_smi())
    return _cache[1]
