# Vendored upstream code

## `futs.py`

| 项 | 值 |
|---|---|
| 上游 | https://github.com/google-research/era/blob/012c2d3957a3a6a249af2bbeeae53bbbd2182558/implementation/futs.py |
| 提交 | `012c2d3957a3a6a249af2bbeeae53bbbd2182558`（2026-10-13，`main` 当时的 HEAD） |
| 引入提交 | `eb56676ce0a9b22b0c357c218de09ac61e94fc4b`，此后上游从未修改 |
| 许可 | Apache-2.0（文件头保留） |
| 大小 | 4483 字节，154 行（无结尾换行） |
| SHA-256 | `5cc827f3d609105c1bd7b1103e4c33e393043c6db882bd1f44b9e4ec4301b814` |

规则：

- **不要修改这个文件。** 事件、日志、断点都通过包装 `generate_fn` / `execute_fn` 回调实现（计划 D1）。
- 升级 = 整文件替换 + 更新上表与 `era_runner.vendor.era.ERA_FUTS_SHA256`，然后重跑 `tests/test_vendor_futs.py`（它会校验哈希）。
- 该目录被 ruff 排除，不会被格式化。
- M1 做差分测试时可参考同一提交下的 `implementation/futs_test.py`（未 vendored）。
