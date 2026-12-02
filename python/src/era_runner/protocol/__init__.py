"""Wire protocol shared by Python and the DSH plugin.

- ``task_spec``: the declarative half of a task (``task.yaml``).
- ``events``: the append-only ``events.jsonl`` vocabulary.
- ``api_models``: request and response bodies of the HTTP service.

The TypeScript mirror is ``plugin/src/wire.ts``; the contract document is ``docs/protocol.md``.
Keep all three in sync.
"""
