/**
 * Wire protocol shared by the host half and the browser half of dsh-era.
 *
 * It mirrors `python/src/era_runner/protocol/*` (pydantic); the contract document is
 * `docs/protocol.md`. Keep the three in sync.
 *
 * The browser half imports TYPES ONLY from this file (`import type { ... }`): zod is a host
 * dependency here, and type-only imports are erased from the client bundle.
 */
import { z } from 'zod';
export declare const RunState: z.ZodEnum<{
    queued: "queued";
    running: "running";
    completed: "completed";
    failed: "failed";
    stopped: "stopped";
}>;
export declare const CandidateState: z.ZodEnum<{
    queued: "queued";
    completed: "completed";
    failed: "failed";
    stopped: "stopped";
    generating: "generating";
    executing: "executing";
    evaluating: "evaluating";
}>;
export declare const Direction: z.ZodEnum<{
    max: "max";
    min: "min";
}>;
export declare const ErrorCode: z.ZodEnum<{
    "bad-request": "bad-request";
    "not-found": "not-found";
    forbidden: "forbidden";
    "method-error": "method-error";
    "too-large": "too-large";
    "task-not-ready": "task-not-ready";
    "entry-not-ready": "entry-not-ready";
    "service-unavailable": "service-unavailable";
    conflict: "conflict";
    internal: "internal";
}>;
export declare const ArtifactRef: z.ZodObject<{
    kind: z.ZodEnum<{
        program: "program";
        diff: "diff";
        log: "log";
        config: "config";
        checkpoint: "checkpoint";
        eval: "eval";
        other: "other";
    }>;
    path: z.ZodString;
    label: z.ZodString;
    size_bytes: z.ZodNullable<z.ZodNumber>;
}, z.core.$strip>;
export declare const GuardVerdict: z.ZodObject<{
    metric: z.ZodString;
    op: z.ZodEnum<{
        "<=": "<=";
        ">=": ">=";
        "<": "<";
        ">": ">";
        "==": "==";
    }>;
    value: z.ZodNumber;
    actual: z.ZodNumber;
    passed: z.ZodBoolean;
    reason: z.ZodString;
}, z.core.$strip>;
export declare const EventDto: z.ZodDiscriminatedUnion<[z.ZodObject<{
    type: z.ZodLiteral<"run.created">;
    data: z.ZodObject<{
        task_id: z.ZodString;
        num_iterations: z.ZodNumber;
        c_puct: z.ZodNumber;
        era_commit: z.ZodString;
        generator: z.ZodString;
        config_hash: z.ZodString;
    }, z.core.$strip>;
    schema_version: z.ZodLiteral<1>;
    seq: z.ZodNumber;
    time: z.ZodString;
    run_id: z.ZodString;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"baseline.evaluated">;
    data: z.ZodObject<{
        candidate_id: z.ZodString;
        iteration: z.ZodNumber;
        metrics: z.ZodRecord<z.ZodString, z.ZodNumber>;
        primary_metric: z.ZodString;
        primary_value: z.ZodNumber;
        search_score: z.ZodNumber;
        guards: z.ZodArray<z.ZodObject<{
            metric: z.ZodString;
            op: z.ZodEnum<{
                "<=": "<=";
                ">=": ">=";
                "<": "<";
                ">": ">";
                "==": "==";
            }>;
            value: z.ZodNumber;
            actual: z.ZodNumber;
            passed: z.ZodBoolean;
            reason: z.ZodString;
        }, z.core.$strip>>;
        cached: z.ZodBoolean;
        duration_sec: z.ZodNullable<z.ZodNumber>;
        artifacts: z.ZodArray<z.ZodObject<{
            kind: z.ZodEnum<{
                program: "program";
                diff: "diff";
                log: "log";
                config: "config";
                checkpoint: "checkpoint";
                eval: "eval";
                other: "other";
            }>;
            path: z.ZodString;
            label: z.ZodString;
            size_bytes: z.ZodNullable<z.ZodNumber>;
        }, z.core.$strip>>;
    }, z.core.$strip>;
    schema_version: z.ZodLiteral<1>;
    seq: z.ZodNumber;
    time: z.ZodString;
    run_id: z.ZodString;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"iteration.started">;
    data: z.ZodObject<{
        iteration: z.ZodNumber;
        parent_id: z.ZodString;
        num_nodes: z.ZodNumber;
        puct: z.ZodArray<z.ZodObject<{
            candidate_id: z.ZodString;
            rank_score: z.ZodNumber;
            num_visits: z.ZodNumber;
            puct: z.ZodNumber;
        }, z.core.$strip>>;
    }, z.core.$strip>;
    schema_version: z.ZodLiteral<1>;
    seq: z.ZodNumber;
    time: z.ZodString;
    run_id: z.ZodString;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"candidate.generated">;
    data: z.ZodObject<{
        candidate_id: z.ZodString;
        iteration: z.ZodNumber;
        parent_id: z.ZodString;
        hypothesis: z.ZodString;
        changes: z.ZodArray<z.ZodString>;
        program_hash: z.ZodString;
        model: z.ZodString;
        usage: z.ZodRecord<z.ZodString, z.ZodNumber>;
        attempt: z.ZodNumber;
        raw_response_path: z.ZodNullable<z.ZodString>;
    }, z.core.$strip>;
    schema_version: z.ZodLiteral<1>;
    seq: z.ZodNumber;
    time: z.ZodString;
    run_id: z.ZodString;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"attempt.started">;
    data: z.ZodObject<{
        candidate_id: z.ZodString;
        attempt_id: z.ZodString;
        stage: z.ZodEnum<{
            execute: "execute";
            evaluate: "evaluate";
        }>;
    }, z.core.$strip>;
    schema_version: z.ZodLiteral<1>;
    seq: z.ZodNumber;
    time: z.ZodString;
    run_id: z.ZodString;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"attempt.progress">;
    data: z.ZodObject<{
        candidate_id: z.ZodString;
        attempt_id: z.ZodString;
        epoch: z.ZodNullable<z.ZodNumber>;
        epochs: z.ZodNullable<z.ZodNumber>;
        completed: z.ZodNullable<z.ZodNumber>;
        total: z.ZodNullable<z.ZodNumber>;
        metrics: z.ZodRecord<z.ZodString, z.ZodNumber>;
        message: z.ZodString;
    }, z.core.$strip>;
    schema_version: z.ZodLiteral<1>;
    seq: z.ZodNumber;
    time: z.ZodString;
    run_id: z.ZodString;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"attempt.finished">;
    data: z.ZodObject<{
        candidate_id: z.ZodString;
        attempt_id: z.ZodString;
        stage: z.ZodEnum<{
            execute: "execute";
            evaluate: "evaluate";
        }>;
        exit_code: z.ZodNullable<z.ZodNumber>;
        duration_sec: z.ZodNumber;
    }, z.core.$strip>;
    schema_version: z.ZodLiteral<1>;
    seq: z.ZodNumber;
    time: z.ZodString;
    run_id: z.ZodString;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"candidate.evaluated">;
    data: z.ZodObject<{
        candidate_id: z.ZodString;
        iteration: z.ZodNumber;
        metrics: z.ZodRecord<z.ZodString, z.ZodNumber>;
        primary_metric: z.ZodString;
        primary_value: z.ZodNumber;
        search_score: z.ZodNumber;
        guards: z.ZodArray<z.ZodObject<{
            metric: z.ZodString;
            op: z.ZodEnum<{
                "<=": "<=";
                ">=": ">=";
                "<": "<";
                ">": ">";
                "==": "==";
            }>;
            value: z.ZodNumber;
            actual: z.ZodNumber;
            passed: z.ZodBoolean;
            reason: z.ZodString;
        }, z.core.$strip>>;
        cached: z.ZodBoolean;
        duration_sec: z.ZodNullable<z.ZodNumber>;
        artifacts: z.ZodArray<z.ZodObject<{
            kind: z.ZodEnum<{
                program: "program";
                diff: "diff";
                log: "log";
                config: "config";
                checkpoint: "checkpoint";
                eval: "eval";
                other: "other";
            }>;
            path: z.ZodString;
            label: z.ZodString;
            size_bytes: z.ZodNullable<z.ZodNumber>;
        }, z.core.$strip>>;
    }, z.core.$strip>;
    schema_version: z.ZodLiteral<1>;
    seq: z.ZodNumber;
    time: z.ZodString;
    run_id: z.ZodString;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"candidate.failed">;
    data: z.ZodObject<{
        candidate_id: z.ZodString;
        iteration: z.ZodNumber;
        attempt_id: z.ZodNullable<z.ZodString>;
        stage: z.ZodEnum<{
            execute: "execute";
            evaluate: "evaluate";
            generate: "generate";
        }>;
        parent_id: z.ZodNullable<z.ZodString>;
        reason: z.ZodString;
        log_path: z.ZodNullable<z.ZodString>;
    }, z.core.$strip>;
    schema_version: z.ZodLiteral<1>;
    seq: z.ZodNumber;
    time: z.ZodString;
    run_id: z.ZodString;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"iteration.completed">;
    data: z.ZodObject<{
        iteration: z.ZodNumber;
        candidate_id: z.ZodString;
        best_id: z.ZodString;
        best_value: z.ZodNumber;
    }, z.core.$strip>;
    schema_version: z.ZodLiteral<1>;
    seq: z.ZodNumber;
    time: z.ZodString;
    run_id: z.ZodString;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"run.completed">;
    data: z.ZodObject<{
        best_id: z.ZodString;
        best_value: z.ZodNumber;
        iterations_completed: z.ZodNumber;
    }, z.core.$strip>;
    schema_version: z.ZodLiteral<1>;
    seq: z.ZodNumber;
    time: z.ZodString;
    run_id: z.ZodString;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"run.stopped">;
    data: z.ZodObject<{
        reason: z.ZodString;
        by: z.ZodEnum<{
            user: "user";
            system: "system";
        }>;
    }, z.core.$strip>;
    schema_version: z.ZodLiteral<1>;
    seq: z.ZodNumber;
    time: z.ZodString;
    run_id: z.ZodString;
}, z.core.$strip>, z.ZodObject<{
    type: z.ZodLiteral<"run.error">;
    data: z.ZodObject<{
        message: z.ZodString;
        fatal: z.ZodBoolean;
    }, z.core.$strip>;
    schema_version: z.ZodLiteral<1>;
    seq: z.ZodNumber;
    time: z.ZodString;
    run_id: z.ZodString;
}, z.core.$strip>], "type">;
export type EraEvent = z.infer<typeof EventDto>;
export declare const GpuInfo: z.ZodObject<{
    index: z.ZodNumber;
    name: z.ZodString;
    memory_total_mb: z.ZodNumber;
    memory_used_mb: z.ZodOptional<z.ZodNumber>;
    utilization_pct: z.ZodOptional<z.ZodNumber>;
}, z.core.$strip>;
export declare const HealthResponse: z.ZodObject<{
    service: z.ZodLiteral<"era-runner">;
    version: z.ZodString;
    era_commit: z.ZodString;
    python: z.ZodString;
    tasks_dir: z.ZodString;
    runs_dir: z.ZodString;
    generator: z.ZodString;
    max_active_runs: z.ZodNumber;
    tasks: z.ZodNumber;
    gpus: z.ZodArray<z.ZodObject<{
        index: z.ZodNumber;
        name: z.ZodString;
        memory_total_mb: z.ZodNumber;
        memory_used_mb: z.ZodOptional<z.ZodNumber>;
        utilization_pct: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strip>>;
    active_runs: z.ZodNumber;
    queued_runs: z.ZodNumber;
    hostname: z.ZodString;
    capabilities: z.ZodOptional<z.ZodArray<z.ZodString>>;
    upstream: z.ZodOptional<z.ZodObject<{
        commit: z.ZodString;
        root_tree: z.ZodString;
        state: z.ZodEnum<{
            unknown: "unknown";
            verified: "verified";
            mismatch: "mismatch";
            verifying: "verifying";
            missing: "missing";
        }>;
        problems: z.ZodArray<z.ZodString>;
    }, z.core.$strip>>;
}, z.core.$strip>;
/** A task definition as JSON; the service writes it as task.yaml (the browser never parses YAML). */
export declare const TaskSpecJson: z.ZodRecord<z.ZodString, z.ZodUnknown>;
export declare const TaskImportRequest: z.ZodObject<{
    task_id: z.ZodString;
    files: z.ZodRecord<z.ZodString, z.ZodString>;
    spec: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    sync: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strip>;
export declare const TaskImportResponse: z.ZodObject<{
    task_id: z.ZodString;
    hash: z.ZodString;
    files: z.ZodNumber;
    ready: z.ZodBoolean;
    blockers: z.ZodArray<z.ZodString>;
    version: z.ZodNullable<z.ZodString>;
}, z.core.$strip>;
export declare const TaskFilesResponse: z.ZodObject<{
    task_id: z.ZodString;
    files: z.ZodRecord<z.ZodString, z.ZodString>;
    hash: z.ZodString;
    spec: z.ZodOptional<z.ZodNullable<z.ZodRecord<z.ZodString, z.ZodUnknown>>>;
}, z.core.$strip>;
export declare const TargetKind: z.ZodEnum<{
    local: "local";
    ssh: "ssh";
    url: "url";
}>;
export declare const GuardLine: z.ZodObject<{
    metric: z.ZodString;
    op: z.ZodString;
    value: z.ZodNumber;
    label: z.ZodString;
    locked: z.ZodBoolean;
}, z.core.$strip>;
export declare const TaskSummary: z.ZodObject<{
    id: z.ZodString;
    title: z.ZodString;
    summary: z.ZodString;
    primary_metric: z.ZodString;
    primary_label: z.ZodString;
    unit: z.ZodString;
    direction: z.ZodEnum<{
        max: "max";
        min: "min";
    }>;
    ready: z.ZodBoolean;
    blockers: z.ZodArray<z.ZodString>;
    source: z.ZodOptional<z.ZodString>;
    version: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    updated_at: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    schema_version: z.ZodOptional<z.ZodNumber>;
    template: z.ZodOptional<z.ZodString>;
    evaluator: z.ZodOptional<z.ZodString>;
    archived: z.ZodOptional<z.ZodBoolean>;
    editable: z.ZodOptional<z.ZodString>;
    entry_point: z.ZodOptional<z.ZodString>;
    default_iterations: z.ZodNullable<z.ZodNumber>;
    baseline: z.ZodNullable<z.ZodNumber>;
    guards: z.ZodArray<z.ZodObject<{
        metric: z.ZodString;
        op: z.ZodString;
        value: z.ZodNumber;
        label: z.ZodString;
        locked: z.ZodBoolean;
    }, z.core.$strip>>;
}, z.core.$strip>;
export declare const CreateRunRequest: z.ZodObject<{
    task_id: z.ZodString;
    iterations: z.ZodOptional<z.ZodNumber>;
    label: z.ZodOptional<z.ZodString>;
    env: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>;
}, z.core.$strip>;
export declare const RunSummary: z.ZodObject<{
    run_id: z.ZodString;
    task_id: z.ZodString;
    label: z.ZodString;
    state: z.ZodEnum<{
        queued: "queued";
        running: "running";
        completed: "completed";
        failed: "failed";
        stopped: "stopped";
    }>;
    created_at: z.ZodString;
    updated_at: z.ZodString;
    iterations: z.ZodOptional<z.ZodNullable<z.ZodObject<{
        completed: z.ZodNumber;
        total: z.ZodNumber;
    }, z.core.$strip>>>;
    candidates: z.ZodOptional<z.ZodNullable<z.ZodObject<{
        completed: z.ZodNumber;
        failed: z.ZodNumber;
        running: z.ZodNumber;
    }, z.core.$strip>>>;
    best: z.ZodNullable<z.ZodObject<{
        candidate_id: z.ZodString;
        iteration: z.ZodNumber;
        value: z.ZodNumber;
        guards_passed: z.ZodBoolean;
    }, z.core.$strip>>;
    current: z.ZodNullable<z.ZodObject<{
        candidate_id: z.ZodString;
        iteration: z.ZodNumber;
        state: z.ZodEnum<{
            queued: "queued";
            completed: "completed";
            failed: "failed";
            stopped: "stopped";
            generating: "generating";
            executing: "executing";
            evaluating: "evaluating";
        }>;
        epoch: z.ZodNullable<z.ZodNumber>;
        epochs: z.ZodNullable<z.ZodNumber>;
    }, z.core.$strip>>;
    baseline_value: z.ZodNullable<z.ZodNumber>;
    highest: z.ZodNullable<z.ZodObject<{
        candidate_id: z.ZodString;
        iteration: z.ZodNumber;
        value: z.ZodNullable<z.ZodNumber>;
        guards_passed: z.ZodBoolean;
    }, z.core.$strip>>;
    generator: z.ZodString;
    error: z.ZodNullable<z.ZodString>;
    source: z.ZodOptional<z.ZodEnum<{
        upstream: "upstream";
        plugin: "plugin";
    }>>;
    entry_id: z.ZodOptional<z.ZodNullable<z.ZodString>>;
    exit_code: z.ZodOptional<z.ZodNullable<z.ZodNumber>>;
}, z.core.$strip>;
export declare const EventsPage: z.ZodObject<{
    run_id: z.ZodString;
    events: z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
        type: z.ZodLiteral<"run.created">;
        data: z.ZodObject<{
            task_id: z.ZodString;
            num_iterations: z.ZodNumber;
            c_puct: z.ZodNumber;
            era_commit: z.ZodString;
            generator: z.ZodString;
            config_hash: z.ZodString;
        }, z.core.$strip>;
        schema_version: z.ZodLiteral<1>;
        seq: z.ZodNumber;
        time: z.ZodString;
        run_id: z.ZodString;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"baseline.evaluated">;
        data: z.ZodObject<{
            candidate_id: z.ZodString;
            iteration: z.ZodNumber;
            metrics: z.ZodRecord<z.ZodString, z.ZodNumber>;
            primary_metric: z.ZodString;
            primary_value: z.ZodNumber;
            search_score: z.ZodNumber;
            guards: z.ZodArray<z.ZodObject<{
                metric: z.ZodString;
                op: z.ZodEnum<{
                    "<=": "<=";
                    ">=": ">=";
                    "<": "<";
                    ">": ">";
                    "==": "==";
                }>;
                value: z.ZodNumber;
                actual: z.ZodNumber;
                passed: z.ZodBoolean;
                reason: z.ZodString;
            }, z.core.$strip>>;
            cached: z.ZodBoolean;
            duration_sec: z.ZodNullable<z.ZodNumber>;
            artifacts: z.ZodArray<z.ZodObject<{
                kind: z.ZodEnum<{
                    program: "program";
                    diff: "diff";
                    log: "log";
                    config: "config";
                    checkpoint: "checkpoint";
                    eval: "eval";
                    other: "other";
                }>;
                path: z.ZodString;
                label: z.ZodString;
                size_bytes: z.ZodNullable<z.ZodNumber>;
            }, z.core.$strip>>;
        }, z.core.$strip>;
        schema_version: z.ZodLiteral<1>;
        seq: z.ZodNumber;
        time: z.ZodString;
        run_id: z.ZodString;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"iteration.started">;
        data: z.ZodObject<{
            iteration: z.ZodNumber;
            parent_id: z.ZodString;
            num_nodes: z.ZodNumber;
            puct: z.ZodArray<z.ZodObject<{
                candidate_id: z.ZodString;
                rank_score: z.ZodNumber;
                num_visits: z.ZodNumber;
                puct: z.ZodNumber;
            }, z.core.$strip>>;
        }, z.core.$strip>;
        schema_version: z.ZodLiteral<1>;
        seq: z.ZodNumber;
        time: z.ZodString;
        run_id: z.ZodString;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"candidate.generated">;
        data: z.ZodObject<{
            candidate_id: z.ZodString;
            iteration: z.ZodNumber;
            parent_id: z.ZodString;
            hypothesis: z.ZodString;
            changes: z.ZodArray<z.ZodString>;
            program_hash: z.ZodString;
            model: z.ZodString;
            usage: z.ZodRecord<z.ZodString, z.ZodNumber>;
            attempt: z.ZodNumber;
            raw_response_path: z.ZodNullable<z.ZodString>;
        }, z.core.$strip>;
        schema_version: z.ZodLiteral<1>;
        seq: z.ZodNumber;
        time: z.ZodString;
        run_id: z.ZodString;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"attempt.started">;
        data: z.ZodObject<{
            candidate_id: z.ZodString;
            attempt_id: z.ZodString;
            stage: z.ZodEnum<{
                execute: "execute";
                evaluate: "evaluate";
            }>;
        }, z.core.$strip>;
        schema_version: z.ZodLiteral<1>;
        seq: z.ZodNumber;
        time: z.ZodString;
        run_id: z.ZodString;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"attempt.progress">;
        data: z.ZodObject<{
            candidate_id: z.ZodString;
            attempt_id: z.ZodString;
            epoch: z.ZodNullable<z.ZodNumber>;
            epochs: z.ZodNullable<z.ZodNumber>;
            completed: z.ZodNullable<z.ZodNumber>;
            total: z.ZodNullable<z.ZodNumber>;
            metrics: z.ZodRecord<z.ZodString, z.ZodNumber>;
            message: z.ZodString;
        }, z.core.$strip>;
        schema_version: z.ZodLiteral<1>;
        seq: z.ZodNumber;
        time: z.ZodString;
        run_id: z.ZodString;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"attempt.finished">;
        data: z.ZodObject<{
            candidate_id: z.ZodString;
            attempt_id: z.ZodString;
            stage: z.ZodEnum<{
                execute: "execute";
                evaluate: "evaluate";
            }>;
            exit_code: z.ZodNullable<z.ZodNumber>;
            duration_sec: z.ZodNumber;
        }, z.core.$strip>;
        schema_version: z.ZodLiteral<1>;
        seq: z.ZodNumber;
        time: z.ZodString;
        run_id: z.ZodString;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"candidate.evaluated">;
        data: z.ZodObject<{
            candidate_id: z.ZodString;
            iteration: z.ZodNumber;
            metrics: z.ZodRecord<z.ZodString, z.ZodNumber>;
            primary_metric: z.ZodString;
            primary_value: z.ZodNumber;
            search_score: z.ZodNumber;
            guards: z.ZodArray<z.ZodObject<{
                metric: z.ZodString;
                op: z.ZodEnum<{
                    "<=": "<=";
                    ">=": ">=";
                    "<": "<";
                    ">": ">";
                    "==": "==";
                }>;
                value: z.ZodNumber;
                actual: z.ZodNumber;
                passed: z.ZodBoolean;
                reason: z.ZodString;
            }, z.core.$strip>>;
            cached: z.ZodBoolean;
            duration_sec: z.ZodNullable<z.ZodNumber>;
            artifacts: z.ZodArray<z.ZodObject<{
                kind: z.ZodEnum<{
                    program: "program";
                    diff: "diff";
                    log: "log";
                    config: "config";
                    checkpoint: "checkpoint";
                    eval: "eval";
                    other: "other";
                }>;
                path: z.ZodString;
                label: z.ZodString;
                size_bytes: z.ZodNullable<z.ZodNumber>;
            }, z.core.$strip>>;
        }, z.core.$strip>;
        schema_version: z.ZodLiteral<1>;
        seq: z.ZodNumber;
        time: z.ZodString;
        run_id: z.ZodString;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"candidate.failed">;
        data: z.ZodObject<{
            candidate_id: z.ZodString;
            iteration: z.ZodNumber;
            attempt_id: z.ZodNullable<z.ZodString>;
            stage: z.ZodEnum<{
                execute: "execute";
                evaluate: "evaluate";
                generate: "generate";
            }>;
            parent_id: z.ZodNullable<z.ZodString>;
            reason: z.ZodString;
            log_path: z.ZodNullable<z.ZodString>;
        }, z.core.$strip>;
        schema_version: z.ZodLiteral<1>;
        seq: z.ZodNumber;
        time: z.ZodString;
        run_id: z.ZodString;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"iteration.completed">;
        data: z.ZodObject<{
            iteration: z.ZodNumber;
            candidate_id: z.ZodString;
            best_id: z.ZodString;
            best_value: z.ZodNumber;
        }, z.core.$strip>;
        schema_version: z.ZodLiteral<1>;
        seq: z.ZodNumber;
        time: z.ZodString;
        run_id: z.ZodString;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"run.completed">;
        data: z.ZodObject<{
            best_id: z.ZodString;
            best_value: z.ZodNumber;
            iterations_completed: z.ZodNumber;
        }, z.core.$strip>;
        schema_version: z.ZodLiteral<1>;
        seq: z.ZodNumber;
        time: z.ZodString;
        run_id: z.ZodString;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"run.stopped">;
        data: z.ZodObject<{
            reason: z.ZodString;
            by: z.ZodEnum<{
                user: "user";
                system: "system";
            }>;
        }, z.core.$strip>;
        schema_version: z.ZodLiteral<1>;
        seq: z.ZodNumber;
        time: z.ZodString;
        run_id: z.ZodString;
    }, z.core.$strip>, z.ZodObject<{
        type: z.ZodLiteral<"run.error">;
        data: z.ZodObject<{
            message: z.ZodString;
            fatal: z.ZodBoolean;
        }, z.core.$strip>;
        schema_version: z.ZodLiteral<1>;
        seq: z.ZodNumber;
        time: z.ZodString;
        run_id: z.ZodString;
    }, z.core.$strip>], "type">>;
    last_seq: z.ZodNumber;
    next_seq: z.ZodNullable<z.ZodNumber>;
}, z.core.$strip>;
/** One page of a machine's runs, newest first (GET /runs/page). `next` is the id of the last run
 * of the page and the cursor of the page after it; null when nothing follows. */
export declare const RunPage: z.ZodObject<{
    runs: z.ZodArray<z.ZodObject<{
        run_id: z.ZodString;
        task_id: z.ZodString;
        label: z.ZodString;
        state: z.ZodEnum<{
            queued: "queued";
            running: "running";
            completed: "completed";
            failed: "failed";
            stopped: "stopped";
        }>;
        created_at: z.ZodString;
        updated_at: z.ZodString;
        iterations: z.ZodOptional<z.ZodNullable<z.ZodObject<{
            completed: z.ZodNumber;
            total: z.ZodNumber;
        }, z.core.$strip>>>;
        candidates: z.ZodOptional<z.ZodNullable<z.ZodObject<{
            completed: z.ZodNumber;
            failed: z.ZodNumber;
            running: z.ZodNumber;
        }, z.core.$strip>>>;
        best: z.ZodNullable<z.ZodObject<{
            candidate_id: z.ZodString;
            iteration: z.ZodNumber;
            value: z.ZodNumber;
            guards_passed: z.ZodBoolean;
        }, z.core.$strip>>;
        current: z.ZodNullable<z.ZodObject<{
            candidate_id: z.ZodString;
            iteration: z.ZodNumber;
            state: z.ZodEnum<{
                queued: "queued";
                completed: "completed";
                failed: "failed";
                stopped: "stopped";
                generating: "generating";
                executing: "executing";
                evaluating: "evaluating";
            }>;
            epoch: z.ZodNullable<z.ZodNumber>;
            epochs: z.ZodNullable<z.ZodNumber>;
        }, z.core.$strip>>;
        baseline_value: z.ZodNullable<z.ZodNumber>;
        highest: z.ZodNullable<z.ZodObject<{
            candidate_id: z.ZodString;
            iteration: z.ZodNumber;
            value: z.ZodNullable<z.ZodNumber>;
            guards_passed: z.ZodBoolean;
        }, z.core.$strip>>;
        generator: z.ZodString;
        error: z.ZodNullable<z.ZodString>;
        source: z.ZodOptional<z.ZodEnum<{
            upstream: "upstream";
            plugin: "plugin";
        }>>;
        entry_id: z.ZodOptional<z.ZodNullable<z.ZodString>>;
        exit_code: z.ZodOptional<z.ZodNullable<z.ZodNumber>>;
    }, z.core.$strip>>;
    next: z.ZodNullable<z.ZodString>;
}, z.core.$strip>;
export declare const CandidateDetail: z.ZodObject<{
    run_id: z.ZodString;
    candidate_id: z.ZodString;
    iteration: z.ZodNumber;
    parent_id: z.ZodNullable<z.ZodString>;
    state: z.ZodEnum<{
        queued: "queued";
        completed: "completed";
        failed: "failed";
        stopped: "stopped";
        generating: "generating";
        executing: "executing";
        evaluating: "evaluating";
    }>;
    hypothesis: z.ZodString;
    changes: z.ZodArray<z.ZodString>;
    program: z.ZodString;
    program_path: z.ZodString;
    program_hash: z.ZodString;
    diff_vs_parent: z.ZodString;
    diff_vs_baseline: z.ZodString;
    metrics: z.ZodRecord<z.ZodString, z.ZodNumber>;
    primary_metric: z.ZodString;
    primary_value: z.ZodNullable<z.ZodNumber>;
    search_score: z.ZodNullable<z.ZodNumber>;
    guards: z.ZodArray<z.ZodObject<{
        metric: z.ZodString;
        op: z.ZodEnum<{
            "<=": "<=";
            ">=": ">=";
            "<": "<";
            ">": ">";
            "==": "==";
        }>;
        value: z.ZodNumber;
        actual: z.ZodNumber;
        passed: z.ZodBoolean;
        reason: z.ZodString;
    }, z.core.$strip>>;
    commit: z.ZodNullable<z.ZodString>;
    config: z.ZodRecord<z.ZodString, z.ZodUnknown>;
    seed: z.ZodNullable<z.ZodNumber>;
    attempts: z.ZodArray<z.ZodObject<{
        attempt_id: z.ZodString;
        exit_code: z.ZodNullable<z.ZodNumber>;
        duration_sec: z.ZodNullable<z.ZodNumber>;
        log_path: z.ZodNullable<z.ZodString>;
    }, z.core.$strip>>;
    artifacts: z.ZodArray<z.ZodObject<{
        kind: z.ZodEnum<{
            program: "program";
            diff: "diff";
            log: "log";
            config: "config";
            checkpoint: "checkpoint";
            eval: "eval";
            other: "other";
        }>;
        path: z.ZodString;
        label: z.ZodString;
        size_bytes: z.ZodNullable<z.ZodNumber>;
    }, z.core.$strip>>;
    model: z.ZodString;
    cached: z.ZodBoolean;
    score_reason: z.ZodString;
    epoch: z.ZodNullable<z.ZodNumber>;
    epochs: z.ZodNullable<z.ZodNumber>;
    failure: z.ZodNullable<z.ZodObject<{
        stage: z.ZodString;
        reason: z.ZodString;
    }, z.core.$strip>>;
    log_tail: z.ZodString;
    started_at: z.ZodNullable<z.ZodString>;
    finished_at: z.ZodNullable<z.ZodString>;
}, z.core.$strip>;
export declare const CompareResult: z.ZodObject<{
    run_id: z.ZodString;
    a: z.ZodObject<{
        run_id: z.ZodString;
        candidate_id: z.ZodString;
        iteration: z.ZodNumber;
        parent_id: z.ZodNullable<z.ZodString>;
        state: z.ZodEnum<{
            queued: "queued";
            completed: "completed";
            failed: "failed";
            stopped: "stopped";
            generating: "generating";
            executing: "executing";
            evaluating: "evaluating";
        }>;
        hypothesis: z.ZodString;
        changes: z.ZodArray<z.ZodString>;
        program: z.ZodString;
        program_path: z.ZodString;
        program_hash: z.ZodString;
        diff_vs_parent: z.ZodString;
        diff_vs_baseline: z.ZodString;
        metrics: z.ZodRecord<z.ZodString, z.ZodNumber>;
        primary_metric: z.ZodString;
        primary_value: z.ZodNullable<z.ZodNumber>;
        search_score: z.ZodNullable<z.ZodNumber>;
        guards: z.ZodArray<z.ZodObject<{
            metric: z.ZodString;
            op: z.ZodEnum<{
                "<=": "<=";
                ">=": ">=";
                "<": "<";
                ">": ">";
                "==": "==";
            }>;
            value: z.ZodNumber;
            actual: z.ZodNumber;
            passed: z.ZodBoolean;
            reason: z.ZodString;
        }, z.core.$strip>>;
        commit: z.ZodNullable<z.ZodString>;
        config: z.ZodRecord<z.ZodString, z.ZodUnknown>;
        seed: z.ZodNullable<z.ZodNumber>;
        attempts: z.ZodArray<z.ZodObject<{
            attempt_id: z.ZodString;
            exit_code: z.ZodNullable<z.ZodNumber>;
            duration_sec: z.ZodNullable<z.ZodNumber>;
            log_path: z.ZodNullable<z.ZodString>;
        }, z.core.$strip>>;
        artifacts: z.ZodArray<z.ZodObject<{
            kind: z.ZodEnum<{
                program: "program";
                diff: "diff";
                log: "log";
                config: "config";
                checkpoint: "checkpoint";
                eval: "eval";
                other: "other";
            }>;
            path: z.ZodString;
            label: z.ZodString;
            size_bytes: z.ZodNullable<z.ZodNumber>;
        }, z.core.$strip>>;
        model: z.ZodString;
        cached: z.ZodBoolean;
        score_reason: z.ZodString;
        epoch: z.ZodNullable<z.ZodNumber>;
        epochs: z.ZodNullable<z.ZodNumber>;
        failure: z.ZodNullable<z.ZodObject<{
            stage: z.ZodString;
            reason: z.ZodString;
        }, z.core.$strip>>;
        log_tail: z.ZodString;
        started_at: z.ZodNullable<z.ZodString>;
        finished_at: z.ZodNullable<z.ZodString>;
    }, z.core.$strip>;
    b: z.ZodObject<{
        run_id: z.ZodString;
        candidate_id: z.ZodString;
        iteration: z.ZodNumber;
        parent_id: z.ZodNullable<z.ZodString>;
        state: z.ZodEnum<{
            queued: "queued";
            completed: "completed";
            failed: "failed";
            stopped: "stopped";
            generating: "generating";
            executing: "executing";
            evaluating: "evaluating";
        }>;
        hypothesis: z.ZodString;
        changes: z.ZodArray<z.ZodString>;
        program: z.ZodString;
        program_path: z.ZodString;
        program_hash: z.ZodString;
        diff_vs_parent: z.ZodString;
        diff_vs_baseline: z.ZodString;
        metrics: z.ZodRecord<z.ZodString, z.ZodNumber>;
        primary_metric: z.ZodString;
        primary_value: z.ZodNullable<z.ZodNumber>;
        search_score: z.ZodNullable<z.ZodNumber>;
        guards: z.ZodArray<z.ZodObject<{
            metric: z.ZodString;
            op: z.ZodEnum<{
                "<=": "<=";
                ">=": ">=";
                "<": "<";
                ">": ">";
                "==": "==";
            }>;
            value: z.ZodNumber;
            actual: z.ZodNumber;
            passed: z.ZodBoolean;
            reason: z.ZodString;
        }, z.core.$strip>>;
        commit: z.ZodNullable<z.ZodString>;
        config: z.ZodRecord<z.ZodString, z.ZodUnknown>;
        seed: z.ZodNullable<z.ZodNumber>;
        attempts: z.ZodArray<z.ZodObject<{
            attempt_id: z.ZodString;
            exit_code: z.ZodNullable<z.ZodNumber>;
            duration_sec: z.ZodNullable<z.ZodNumber>;
            log_path: z.ZodNullable<z.ZodString>;
        }, z.core.$strip>>;
        artifacts: z.ZodArray<z.ZodObject<{
            kind: z.ZodEnum<{
                program: "program";
                diff: "diff";
                log: "log";
                config: "config";
                checkpoint: "checkpoint";
                eval: "eval";
                other: "other";
            }>;
            path: z.ZodString;
            label: z.ZodString;
            size_bytes: z.ZodNullable<z.ZodNumber>;
        }, z.core.$strip>>;
        model: z.ZodString;
        cached: z.ZodBoolean;
        score_reason: z.ZodString;
        epoch: z.ZodNullable<z.ZodNumber>;
        epochs: z.ZodNullable<z.ZodNumber>;
        failure: z.ZodNullable<z.ZodObject<{
            stage: z.ZodString;
            reason: z.ZodString;
        }, z.core.$strip>>;
        log_tail: z.ZodString;
        started_at: z.ZodNullable<z.ZodString>;
        finished_at: z.ZodNullable<z.ZodString>;
    }, z.core.$strip>;
    metric_deltas: z.ZodRecord<z.ZodString, z.ZodNumber>;
}, z.core.$strip>;
export declare const FileContent: z.ZodObject<{
    run_id: z.ZodString;
    path: z.ZodString;
    encoding: z.ZodEnum<{
        "utf-8": "utf-8";
        base64: "base64";
    }>;
    content: z.ZodString;
    size_bytes: z.ZodNumber;
    truncated: z.ZodBoolean;
}, z.core.$strip>;
export declare const StopRunResponse: z.ZodObject<{
    run_id: z.ZodString;
    accepted: z.ZodBoolean;
    state: z.ZodEnum<{
        queued: "queued";
        running: "running";
        completed: "completed";
        failed: "failed";
        stopped: "stopped";
    }>;
}, z.core.$strip>;
/** One value of a start request. The rules are the same in `StartEntryRequest` (pydantic) and
 * both are tested against one sample file: `docs/contracts/entry-launch.samples.json`. */
export declare const InputValue: z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean]>;
export declare const StartEntryRequest: z.ZodObject<{
    inputs: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean]>>>;
    label: z.ZodOptional<z.ZodString>;
    request_id: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const EntrySourceView: z.ZodObject<{
    kind: z.ZodString;
    commit: z.ZodOptional<z.ZodString>;
    label: z.ZodString;
    version: z.ZodString;
    changed: z.ZodOptional<z.ZodArray<z.ZodString>>;
}, z.core.$strip>;
export declare const EntryLaunchView: z.ZodObject<{
    cwd: z.ZodString;
    command: z.ZodArray<z.ZodString>;
    platforms: z.ZodArray<z.ZodString>;
}, z.core.$strip>;
export declare const EntryInputView: z.ZodObject<{
    id: z.ZodString;
    label: z.ZodString;
    help: z.ZodString;
    type: z.ZodEnum<{
        number: "number";
        int: "int";
        file: "file";
        text: "text";
        choice: "choice";
        flag: "flag";
    }>;
    flag: z.ZodString;
    channel: z.ZodEnum<{
        file: "file";
        argv: "argv";
        stdin: "stdin";
    }>;
    required: z.ZodBoolean;
    default: z.ZodOptional<z.ZodNullable<z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean]>>>;
    min: z.ZodNullable<z.ZodNumber>;
    max: z.ZodNullable<z.ZodNumber>;
    choices: z.ZodArray<z.ZodString>;
    origin: z.ZodString;
}, z.core.$strip>;
export declare const EntryPromptView: z.ZodObject<{
    channel: z.ZodEnum<{
        file: "file";
        argv: "argv";
        stdin: "stdin";
        builtin: "builtin";
        none: "none";
    }>;
    input: z.ZodString;
    note: z.ZodString;
}, z.core.$strip>;
export declare const EntryCredentialView: z.ZodObject<{
    kind: z.ZodString;
    label: z.ZodString;
    name: z.ZodString;
    path: z.ZodString;
    present: z.ZodNullable<z.ZodBoolean>;
}, z.core.$strip>;
export declare const EntryDependencyView: z.ZodObject<{
    kind: z.ZodString;
    label: z.ZodString;
    ok: z.ZodBoolean;
    detail: z.ZodString;
}, z.core.$strip>;
export declare const EntryOutputsView: z.ZodObject<{
    root: z.ZodString;
}, z.core.$strip>;
export declare const EntryArtifactView: z.ZodObject<{
    id: z.ZodString;
    label: z.ZodString;
    paths: z.ZodArray<z.ZodString>;
}, z.core.$strip>;
export declare const EntryMetricView: z.ZodObject<{
    id: z.ZodString;
    label: z.ZodString;
    direction: z.ZodEnum<{
        max: "max";
        min: "min";
    }>;
    unit: z.ZodString;
}, z.core.$strip>;
export declare const EntrySuccessView: z.ZodObject<{
    exit_code: z.ZodNumber;
    files: z.ZodArray<z.ZodString>;
}, z.core.$strip>;
export declare const EntrySummary: z.ZodObject<{
    entry_id: z.ZodString;
    title: z.ZodString;
    summary: z.ZodString;
    kind: z.ZodString;
    launchable: z.ZodBoolean;
    ready: z.ZodBoolean;
    blockers: z.ZodArray<z.ZodString>;
    origin: z.ZodString;
    file: z.ZodString;
    source: z.ZodObject<{
        kind: z.ZodString;
        commit: z.ZodOptional<z.ZodString>;
        label: z.ZodString;
        version: z.ZodString;
        changed: z.ZodOptional<z.ZodArray<z.ZodString>>;
    }, z.core.$strip>;
    root: z.ZodString;
    launch: z.ZodNullable<z.ZodObject<{
        cwd: z.ZodString;
        command: z.ZodArray<z.ZodString>;
        platforms: z.ZodArray<z.ZodString>;
    }, z.core.$strip>>;
    interpreter: z.ZodString;
    inputs: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        label: z.ZodString;
        help: z.ZodString;
        type: z.ZodEnum<{
            number: "number";
            int: "int";
            file: "file";
            text: "text";
            choice: "choice";
            flag: "flag";
        }>;
        flag: z.ZodString;
        channel: z.ZodEnum<{
            file: "file";
            argv: "argv";
            stdin: "stdin";
        }>;
        required: z.ZodBoolean;
        default: z.ZodOptional<z.ZodNullable<z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean]>>>;
        min: z.ZodNullable<z.ZodNumber>;
        max: z.ZodNullable<z.ZodNumber>;
        choices: z.ZodArray<z.ZodString>;
        origin: z.ZodString;
    }, z.core.$strip>>;
    prompt: z.ZodObject<{
        channel: z.ZodEnum<{
            file: "file";
            argv: "argv";
            stdin: "stdin";
            builtin: "builtin";
            none: "none";
        }>;
        input: z.ZodString;
        note: z.ZodString;
    }, z.core.$strip>;
    credential: z.ZodNullable<z.ZodObject<{
        kind: z.ZodString;
        label: z.ZodString;
        name: z.ZodString;
        path: z.ZodString;
        present: z.ZodNullable<z.ZodBoolean>;
    }, z.core.$strip>>;
    dependencies: z.ZodArray<z.ZodObject<{
        kind: z.ZodString;
        label: z.ZodString;
        ok: z.ZodBoolean;
        detail: z.ZodString;
    }, z.core.$strip>>;
    outputs: z.ZodObject<{
        root: z.ZodString;
    }, z.core.$strip>;
    artifacts: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        label: z.ZodString;
        paths: z.ZodArray<z.ZodString>;
    }, z.core.$strip>>;
    metrics: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        label: z.ZodString;
        direction: z.ZodEnum<{
            max: "max";
            min: "min";
        }>;
        unit: z.ZodString;
    }, z.core.$strip>>;
    success: z.ZodObject<{
        exit_code: z.ZodNumber;
        files: z.ZodArray<z.ZodString>;
    }, z.core.$strip>;
    manual: z.ZodString;
}, z.core.$strip>;
/** Why a descriptor — a file on the machine, or a draft — cannot be used. `file` is '' for a
 * draft; `field` says where in the descriptor (`inputs.2.flag`, `files`, `root`, `entry`). */
export declare const EntryProblem: z.ZodObject<{
    file: z.ZodString;
    field: z.ZodString;
    message: z.ZodString;
}, z.core.$strip>;
/** The descriptor files of a machine that did not load (GET /entries/problems). */
export declare const EntryProblems: z.ZodObject<{
    problems: z.ZodArray<z.ZodObject<{
        file: z.ZodString;
        field: z.ZodString;
        message: z.ZodString;
    }, z.core.$strip>>;
}, z.core.$strip>;
/** One file of a project entry and the digest of its bytes as they are on the machine. */
export declare const EntryFingerprint: z.ZodObject<{
    path: z.ZodString;
    sha256: z.ZodString;
    size_bytes: z.ZodNumber;
}, z.core.$strip>;
/** An entry of that id registered on the machine already. */
export declare const EntryExisting: z.ZodObject<{
    origin: z.ZodString;
    file: z.ZodString;
    title: z.ZodString;
}, z.core.$strip>;
/** A descriptor as JSON. Its rules live in one place, the service's model: the host half passes it on. */
export declare const EntryDescriptorJson: z.ZodRecord<z.ZodString, z.ZodUnknown>;
/** What a registration comes to on a machine — a preview (nothing written) or the entry as the
 * machine lists it once it was saved. `problems` keeps it from being saved; whether it can
 * *start* there is `summary`. */
export declare const EntryRegistrationView: z.ZodObject<{
    file: z.ZodString;
    descriptor: z.ZodNullable<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    version: z.ZodString;
    fingerprints: z.ZodArray<z.ZodObject<{
        path: z.ZodString;
        sha256: z.ZodString;
        size_bytes: z.ZodNumber;
    }, z.core.$strip>>;
    summary: z.ZodNullable<z.ZodObject<{
        entry_id: z.ZodString;
        title: z.ZodString;
        summary: z.ZodString;
        kind: z.ZodString;
        launchable: z.ZodBoolean;
        ready: z.ZodBoolean;
        blockers: z.ZodArray<z.ZodString>;
        origin: z.ZodString;
        file: z.ZodString;
        source: z.ZodObject<{
            kind: z.ZodString;
            commit: z.ZodOptional<z.ZodString>;
            label: z.ZodString;
            version: z.ZodString;
            changed: z.ZodOptional<z.ZodArray<z.ZodString>>;
        }, z.core.$strip>;
        root: z.ZodString;
        launch: z.ZodNullable<z.ZodObject<{
            cwd: z.ZodString;
            command: z.ZodArray<z.ZodString>;
            platforms: z.ZodArray<z.ZodString>;
        }, z.core.$strip>>;
        interpreter: z.ZodString;
        inputs: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            label: z.ZodString;
            help: z.ZodString;
            type: z.ZodEnum<{
                number: "number";
                int: "int";
                file: "file";
                text: "text";
                choice: "choice";
                flag: "flag";
            }>;
            flag: z.ZodString;
            channel: z.ZodEnum<{
                file: "file";
                argv: "argv";
                stdin: "stdin";
            }>;
            required: z.ZodBoolean;
            default: z.ZodOptional<z.ZodNullable<z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean]>>>;
            min: z.ZodNullable<z.ZodNumber>;
            max: z.ZodNullable<z.ZodNumber>;
            choices: z.ZodArray<z.ZodString>;
            origin: z.ZodString;
        }, z.core.$strip>>;
        prompt: z.ZodObject<{
            channel: z.ZodEnum<{
                file: "file";
                argv: "argv";
                stdin: "stdin";
                builtin: "builtin";
                none: "none";
            }>;
            input: z.ZodString;
            note: z.ZodString;
        }, z.core.$strip>;
        credential: z.ZodNullable<z.ZodObject<{
            kind: z.ZodString;
            label: z.ZodString;
            name: z.ZodString;
            path: z.ZodString;
            present: z.ZodNullable<z.ZodBoolean>;
        }, z.core.$strip>>;
        dependencies: z.ZodArray<z.ZodObject<{
            kind: z.ZodString;
            label: z.ZodString;
            ok: z.ZodBoolean;
            detail: z.ZodString;
        }, z.core.$strip>>;
        outputs: z.ZodObject<{
            root: z.ZodString;
        }, z.core.$strip>;
        artifacts: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            label: z.ZodString;
            paths: z.ZodArray<z.ZodString>;
        }, z.core.$strip>>;
        metrics: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            label: z.ZodString;
            direction: z.ZodEnum<{
                max: "max";
                min: "min";
            }>;
            unit: z.ZodString;
        }, z.core.$strip>>;
        success: z.ZodObject<{
            exit_code: z.ZodNumber;
            files: z.ZodArray<z.ZodString>;
        }, z.core.$strip>;
        manual: z.ZodString;
    }, z.core.$strip>>;
    existing: z.ZodNullable<z.ZodObject<{
        origin: z.ZodString;
        file: z.ZodString;
        title: z.ZodString;
    }, z.core.$strip>>;
    problems: z.ZodArray<z.ZodObject<{
        file: z.ZodString;
        field: z.ZodString;
        message: z.ZodString;
    }, z.core.$strip>>;
}, z.core.$strip>;
/** The body of `POST /entries/preview` and `POST /entries/registration`: a descriptor draft and
 * the launcher's own files whose digests become its version. The same rules as
 * `EntryRegistrationRequest` (pydantic); both are tested against one sample file. */
export declare const EntryRegistrationBody: z.ZodObject<{
    descriptor: z.ZodRecord<z.ZodString, z.ZodUnknown>;
    files: z.ZodOptional<z.ZodArray<z.ZodString>>;
    replace: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strict>;
export declare const InputRecord: z.ZodObject<{
    state: z.ZodEnum<{
        service: "service";
        omitted: "omitted";
        explicit: "explicit";
        empty: "empty";
    }>;
    id: z.ZodString;
    value: z.ZodNullable<z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean]>>;
    delivered: z.ZodString;
    sha256: z.ZodString;
    size_bytes: z.ZodNullable<z.ZodNumber>;
    source_path: z.ZodString;
}, z.core.$strip>;
export declare const ProcessInfo: z.ZodObject<{
    pid: z.ZodNullable<z.ZodNumber>;
    create_time: z.ZodNullable<z.ZodNumber>;
    command: z.ZodArray<z.ZodString>;
    cwd: z.ZodString;
    interpreter: z.ZodString;
    started_at: z.ZodNullable<z.ZodString>;
    finished_at: z.ZodNullable<z.ZodString>;
    exit_code: z.ZodNullable<z.ZodNumber>;
}, z.core.$strip>;
export declare const SourceCheck: z.ZodObject<{
    ok: z.ZodNullable<z.ZodBoolean>;
    commit: z.ZodString;
    root_tree: z.ZodString;
    entries: z.ZodNumber;
    mode_check: z.ZodString;
    problems: z.ZodNumber;
    report_path: z.ZodString;
}, z.core.$strip>;
/** A file of the run. `path` is what `files.get` takes: relative to the run, with `results/…`
 * standing for the entry's output folder when it lies outside the run. */
export declare const UpstreamArtifact: z.ZodObject<{
    path: z.ZodString;
    size_bytes: z.ZodNumber;
}, z.core.$strip>;
export declare const MetricSample: z.ZodObject<{
    value: z.ZodNumber;
    file: z.ZodString;
    pointer: z.ZodString;
    sha256: z.ZodString;
    path: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
/** A number read from the entry's own output files; every value names the file and the place
 * it was read from. */
export declare const MetricValue: z.ZodObject<{
    id: z.ZodString;
    label: z.ZodString;
    direction: z.ZodEnum<{
        max: "max";
        min: "min";
    }>;
    unit: z.ZodString;
    value: z.ZodNullable<z.ZodNumber>;
    values: z.ZodArray<z.ZodObject<{
        value: z.ZodNumber;
        file: z.ZodString;
        pointer: z.ZodString;
        sha256: z.ZodString;
        path: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>;
    problem: z.ZodString;
}, z.core.$strip>;
export declare const UpstreamRunDetail: z.ZodObject<{
    run_id: z.ZodString;
    entry_id: z.ZodString;
    entry_title: z.ZodString;
    source: z.ZodObject<{
        kind: z.ZodString;
        commit: z.ZodOptional<z.ZodString>;
        label: z.ZodString;
        version: z.ZodString;
        changed: z.ZodOptional<z.ZodArray<z.ZodString>>;
    }, z.core.$strip>;
    origin: z.ZodString;
    label: z.ZodString;
    state: z.ZodEnum<{
        queued: "queued";
        running: "running";
        completed: "completed";
        failed: "failed";
        stopped: "stopped";
    }>;
    created_at: z.ZodString;
    updated_at: z.ZodString;
    started_at: z.ZodNullable<z.ZodString>;
    finished_at: z.ZodNullable<z.ZodString>;
    exit_code: z.ZodNullable<z.ZodNumber>;
    error: z.ZodNullable<z.ZodString>;
    failure: z.ZodString;
    request_id: z.ZodString;
    inputs: z.ZodArray<z.ZodObject<{
        state: z.ZodEnum<{
            service: "service";
            omitted: "omitted";
            explicit: "explicit";
            empty: "empty";
        }>;
        id: z.ZodString;
        value: z.ZodNullable<z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean]>>;
        delivered: z.ZodString;
        sha256: z.ZodString;
        size_bytes: z.ZodNullable<z.ZodNumber>;
        source_path: z.ZodString;
    }, z.core.$strip>>;
    command: z.ZodArray<z.ZodString>;
    cwd: z.ZodString;
    work_dir: z.ZodString;
    output_dir: z.ZodString;
    interpreter: z.ZodString;
    credential: z.ZodNullable<z.ZodObject<{
        kind: z.ZodString;
        label: z.ZodString;
        name: z.ZodString;
        path: z.ZodString;
        present: z.ZodNullable<z.ZodBoolean>;
    }, z.core.$strip>>;
    source_check: z.ZodNullable<z.ZodObject<{
        ok: z.ZodNullable<z.ZodBoolean>;
        commit: z.ZodString;
        root_tree: z.ZodString;
        entries: z.ZodNumber;
        mode_check: z.ZodString;
        problems: z.ZodNumber;
        report_path: z.ZodString;
    }, z.core.$strip>>;
    process: z.ZodObject<{
        pid: z.ZodNullable<z.ZodNumber>;
        create_time: z.ZodNullable<z.ZodNumber>;
        command: z.ZodArray<z.ZodString>;
        cwd: z.ZodString;
        interpreter: z.ZodString;
        started_at: z.ZodNullable<z.ZodString>;
        finished_at: z.ZodNullable<z.ZodString>;
        exit_code: z.ZodNullable<z.ZodNumber>;
    }, z.core.$strip>;
    supervisor: z.ZodObject<{
        pid: z.ZodNullable<z.ZodNumber>;
        create_time: z.ZodNullable<z.ZodNumber>;
        command: z.ZodArray<z.ZodString>;
        cwd: z.ZodString;
        interpreter: z.ZodString;
        started_at: z.ZodNullable<z.ZodString>;
        finished_at: z.ZodNullable<z.ZodString>;
        exit_code: z.ZodNullable<z.ZodNumber>;
    }, z.core.$strip>;
    log_path: z.ZodString;
    log_tail: z.ZodString;
    supervisor_log_tail: z.ZodString;
    artifacts: z.ZodArray<z.ZodObject<{
        path: z.ZodString;
        size_bytes: z.ZodNumber;
    }, z.core.$strip>>;
    artifacts_truncated: z.ZodBoolean;
    artifact_groups: z.ZodRecord<z.ZodString, z.ZodArray<z.ZodString>>;
    metrics: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        label: z.ZodString;
        direction: z.ZodEnum<{
            max: "max";
            min: "min";
        }>;
        unit: z.ZodString;
        value: z.ZodNullable<z.ZodNumber>;
        values: z.ZodArray<z.ZodObject<{
            value: z.ZodNumber;
            file: z.ZodString;
            pointer: z.ZodString;
            sha256: z.ZodString;
            path: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>>;
        problem: z.ZodString;
    }, z.core.$strip>>;
}, z.core.$strip>;
export declare const ErrorResponse: z.ZodObject<{
    code: z.ZodEnum<{
        "bad-request": "bad-request";
        "not-found": "not-found";
        forbidden: "forbidden";
        "method-error": "method-error";
        "too-large": "too-large";
        "task-not-ready": "task-not-ready";
        "entry-not-ready": "entry-not-ready";
        "service-unavailable": "service-unavailable";
        conflict: "conflict";
        internal: "internal";
    }>;
    message: z.ZodString;
}, z.core.$strip>;
/** One execution target as the dashboard edits it. */
export declare const TargetConfig: z.ZodObject<{
    name: z.ZodString;
    kind: z.ZodEnum<{
        local: "local";
        ssh: "ssh";
        url: "url";
    }>;
    serviceUrl: z.ZodString;
    sshHost: z.ZodString;
    remotePort: z.ZodNumber;
    localPort: z.ZodNumber;
    sshArgs: z.ZodArray<z.ZodString>;
    auth: z.ZodOptional<z.ZodEnum<{
        key: "key";
        password: "password";
    }>>;
    password: z.ZodOptional<z.ZodString>;
    savePassword: z.ZodOptional<z.ZodBoolean>;
    pythonBin: z.ZodString;
    tasksDir: z.ZodString;
    userTasksDir: z.ZodString;
    runsDir: z.ZodString;
    logDir: z.ZodString;
}, z.core.$strip>;
/** Where child programs come from, and (for a model) which one. */
export declare const GeneratorSettings: z.ZodObject<{
    kind: z.ZodEnum<{
        openai: "openai";
        scripted: "scripted";
    }>;
    model: z.ZodString;
    baseUrl: z.ZodString;
    apiKeyEnv: z.ZodString;
    apiKey: z.ZodString;
    temperature: z.ZodNumber;
    scriptedPrograms: z.ZodString;
}, z.core.$strip>;
export declare const EraSettings: z.ZodObject<{
    pollMs: z.ZodNumber;
    tokenEnv: z.ZodString;
    toolsEnabled: z.ZodBoolean;
    defaultTarget: z.ZodString;
    generator: z.ZodObject<{
        kind: z.ZodEnum<{
            openai: "openai";
            scripted: "scripted";
        }>;
        model: z.ZodString;
        baseUrl: z.ZodString;
        apiKeyEnv: z.ZodString;
        apiKey: z.ZodString;
        temperature: z.ZodNumber;
        scriptedPrograms: z.ZodString;
    }, z.core.$strip>;
    targets: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        kind: z.ZodEnum<{
            local: "local";
            ssh: "ssh";
            url: "url";
        }>;
        serviceUrl: z.ZodString;
        sshHost: z.ZodString;
        remotePort: z.ZodNumber;
        localPort: z.ZodNumber;
        sshArgs: z.ZodArray<z.ZodString>;
        auth: z.ZodOptional<z.ZodEnum<{
            key: "key";
            password: "password";
        }>>;
        password: z.ZodOptional<z.ZodString>;
        savePassword: z.ZodOptional<z.ZodBoolean>;
        pythonBin: z.ZodString;
        tasksDir: z.ZodString;
        userTasksDir: z.ZodString;
        runsDir: z.ZodString;
        logDir: z.ZodString;
    }, z.core.$strip>>;
}, z.core.$strip>;
/** A full target definition for "test this before saving it" and for deployment. */
export declare const TargetDraft: z.ZodObject<{
    name: z.ZodString;
    kind: z.ZodEnum<{
        local: "local";
        ssh: "ssh";
        url: "url";
    }>;
    serviceUrl: z.ZodString;
    sshHost: z.ZodString;
    remotePort: z.ZodNumber;
    localPort: z.ZodNumber;
    sshArgs: z.ZodArray<z.ZodString>;
    auth: z.ZodOptional<z.ZodEnum<{
        key: "key";
        password: "password";
    }>>;
    password: z.ZodOptional<z.ZodString>;
    savePassword: z.ZodOptional<z.ZodBoolean>;
    pythonBin: z.ZodString;
    tasksDir: z.ZodString;
    userTasksDir: z.ZodString;
    runsDir: z.ZodString;
    logDir: z.ZodString;
}, z.core.$strip>;
/** The same, for looking up folders: "this machine" is a draft with no name. */
export declare const FolderTargetDraft: z.ZodObject<{
    kind: z.ZodEnum<{
        local: "local";
        ssh: "ssh";
        url: "url";
    }>;
    serviceUrl: z.ZodString;
    sshHost: z.ZodString;
    remotePort: z.ZodNumber;
    localPort: z.ZodNumber;
    sshArgs: z.ZodArray<z.ZodString>;
    auth: z.ZodOptional<z.ZodEnum<{
        key: "key";
        password: "password";
    }>>;
    password: z.ZodOptional<z.ZodString>;
    savePassword: z.ZodOptional<z.ZodBoolean>;
    pythonBin: z.ZodString;
    tasksDir: z.ZodString;
    userTasksDir: z.ZodString;
    runsDir: z.ZodString;
    logDir: z.ZodString;
    name: z.ZodString;
}, z.core.$strip>;
export declare const TargetTestReport: z.ZodObject<{
    sshOk: z.ZodBoolean;
    sshDetail: z.ZodString;
    serviceOk: z.ZodBoolean;
    health: z.ZodNullable<z.ZodObject<{
        service: z.ZodLiteral<"era-runner">;
        version: z.ZodString;
        era_commit: z.ZodString;
        python: z.ZodString;
        tasks_dir: z.ZodString;
        runs_dir: z.ZodString;
        generator: z.ZodString;
        max_active_runs: z.ZodNumber;
        tasks: z.ZodNumber;
        gpus: z.ZodArray<z.ZodObject<{
            index: z.ZodNumber;
            name: z.ZodString;
            memory_total_mb: z.ZodNumber;
            memory_used_mb: z.ZodOptional<z.ZodNumber>;
            utilization_pct: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strip>>;
        active_runs: z.ZodNumber;
        queued_runs: z.ZodNumber;
        hostname: z.ZodString;
        capabilities: z.ZodOptional<z.ZodArray<z.ZodString>>;
        upstream: z.ZodOptional<z.ZodObject<{
            commit: z.ZodString;
            root_tree: z.ZodString;
            state: z.ZodEnum<{
                unknown: "unknown";
                verified: "verified";
                mismatch: "mismatch";
                verifying: "verifying";
                missing: "missing";
            }>;
            problems: z.ZodArray<z.ZodString>;
        }, z.core.$strip>>;
    }, z.core.$strip>>;
    versionMatches: z.ZodNullable<z.ZodBoolean>;
    messages: z.ZodArray<z.ZodString>;
    hostKey: z.ZodOptional<z.ZodNullable<z.ZodObject<{
        line: z.ZodString;
        fingerprint: z.ZodString;
    }, z.core.$strip>>>;
}, z.core.$strip>;
export declare const DeployJob: z.ZodObject<{
    jobId: z.ZodString;
}, z.core.$strip>;
/** A deploy as the host remembers it, across restarts of its own: the job is gone with the
 * process, the record of it is not. */
export declare const DeployJobInfo: z.ZodObject<{
    jobId: z.ZodString;
    target: z.ZodString;
    startedAt: z.ZodNumber;
    done: z.ZodBoolean;
    ok: z.ZodNullable<z.ZodBoolean>;
    hadService: z.ZodBoolean;
    interrupted: z.ZodBoolean;
}, z.core.$strip>;
export declare const JobLog: z.ZodObject<{
    lines: z.ZodArray<z.ZodString>;
    done: z.ZodBoolean;
    ok: z.ZodNullable<z.ZodBoolean>;
    exitCode: z.ZodNullable<z.ZodNumber>;
    until: z.ZodNumber;
    target: z.ZodOptional<z.ZodString>;
    hadService: z.ZodOptional<z.ZodBoolean>;
    interrupted: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strip>;
export declare const ModelTestReport: z.ZodObject<{
    ok: z.ZodBoolean;
    latencyMs: z.ZodNumber;
    message: z.ZodString;
}, z.core.$strip>;
export declare const TaskSaveResult: z.ZodObject<{
    result: z.ZodObject<{
        task_id: z.ZodString;
        hash: z.ZodString;
        files: z.ZodNumber;
        ready: z.ZodBoolean;
        blockers: z.ZodArray<z.ZodString>;
        version: z.ZodNullable<z.ZodString>;
    }, z.core.$strip>;
    synced: z.ZodArray<z.ZodObject<{
        target: z.ZodString;
        ok: z.ZodBoolean;
        error: z.ZodNullable<z.ZodString>;
    }, z.core.$strip>>;
}, z.core.$strip>;
/** What became of one task on one machine when it was pushed there by hand (`tasks.sync`): the
 * same import a save makes, for that machine alone. No run comes of it. */
export declare const TaskSyncResult: z.ZodObject<{
    target: z.ZodString;
    ok: z.ZodBoolean;
    error: z.ZodNullable<z.ZodString>;
    result: z.ZodNullable<z.ZodObject<{
        task_id: z.ZodString;
        hash: z.ZodString;
        files: z.ZodNumber;
        ready: z.ZodBoolean;
        blockers: z.ZodArray<z.ZodString>;
        version: z.ZodNullable<z.ZodString>;
    }, z.core.$strip>>;
}, z.core.$strip>;
export declare const TargetInfo: z.ZodObject<{
    name: z.ZodString;
    kind: z.ZodEnum<{
        local: "local";
        ssh: "ssh";
        url: "url";
    }>;
    online: z.ZodBoolean;
    detail: z.ZodNullable<z.ZodString>;
}, z.core.$strip>;
/** One target as the host manages it: the config facts plus what it last learned about the service. */
export declare const TargetStatus: z.ZodObject<{
    name: z.ZodString;
    kind: z.ZodEnum<{
        local: "local";
        ssh: "ssh";
        url: "url";
    }>;
    online: z.ZodBoolean;
    detail: z.ZodNullable<z.ZodString>;
    health: z.ZodNullable<z.ZodObject<{
        service: z.ZodLiteral<"era-runner">;
        version: z.ZodString;
        era_commit: z.ZodString;
        python: z.ZodString;
        tasks_dir: z.ZodString;
        runs_dir: z.ZodString;
        generator: z.ZodString;
        max_active_runs: z.ZodNumber;
        tasks: z.ZodNumber;
        gpus: z.ZodArray<z.ZodObject<{
            index: z.ZodNumber;
            name: z.ZodString;
            memory_total_mb: z.ZodNumber;
            memory_used_mb: z.ZodOptional<z.ZodNumber>;
            utilization_pct: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strip>>;
        active_runs: z.ZodNumber;
        queued_runs: z.ZodNumber;
        hostname: z.ZodString;
        capabilities: z.ZodOptional<z.ZodArray<z.ZodString>>;
        upstream: z.ZodOptional<z.ZodObject<{
            commit: z.ZodString;
            root_tree: z.ZodString;
            state: z.ZodEnum<{
                unknown: "unknown";
                verified: "verified";
                mismatch: "mismatch";
                verifying: "verifying";
                missing: "missing";
            }>;
            problems: z.ZodArray<z.ZodString>;
        }, z.core.$strip>>;
    }, z.core.$strip>>;
}, z.core.$strip>;
/** The folders a target uses when its own fields are left empty (for the form's hints). */
export declare const TargetDefaults: z.ZodObject<{
    tasksDir: z.ZodString;
    userTasksDir: z.ZodString;
    syncedTasksDir: z.ZodString;
    runsDir: z.ZodString;
    logDir: z.ZodString;
    entriesDir: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const FsEntry: z.ZodObject<{
    name: z.ZodString;
    path: z.ZodString;
    kind: z.ZodEnum<{
        file: "file";
        dir: "dir";
    }>;
    size: z.ZodOptional<z.ZodNullable<z.ZodNumber>>;
}, z.core.$strip>;
export declare const FsListing: z.ZodObject<{
    path: z.ZodString;
    parent: z.ZodNullable<z.ZodString>;
    home: z.ZodString;
    entries: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        path: z.ZodString;
        kind: z.ZodEnum<{
            file: "file";
            dir: "dir";
        }>;
        size: z.ZodOptional<z.ZodNullable<z.ZodNumber>>;
    }, z.core.$strip>>;
    truncated: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strip>;
/** What the browser half may see of a target: whether a password is held, never the password. */
export declare const TargetView: z.ZodObject<{
    name: z.ZodString;
    kind: z.ZodEnum<{
        local: "local";
        ssh: "ssh";
        url: "url";
    }>;
    serviceUrl: z.ZodString;
    sshHost: z.ZodString;
    remotePort: z.ZodNumber;
    localPort: z.ZodNumber;
    sshArgs: z.ZodArray<z.ZodString>;
    auth: z.ZodOptional<z.ZodEnum<{
        key: "key";
        password: "password";
    }>>;
    savePassword: z.ZodOptional<z.ZodBoolean>;
    pythonBin: z.ZodString;
    tasksDir: z.ZodString;
    userTasksDir: z.ZodString;
    runsDir: z.ZodString;
    logDir: z.ZodString;
    password: z.ZodOptional<z.ZodNever>;
    hasPassword: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strip>;
export declare const ClientConfig: z.ZodObject<{
    pollMs: z.ZodNumber;
    defaultTarget: z.ZodNullable<z.ZodString>;
    targets: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        kind: z.ZodEnum<{
            local: "local";
            ssh: "ssh";
            url: "url";
        }>;
        online: z.ZodBoolean;
        detail: z.ZodNullable<z.ZodString>;
        health: z.ZodNullable<z.ZodObject<{
            service: z.ZodLiteral<"era-runner">;
            version: z.ZodString;
            era_commit: z.ZodString;
            python: z.ZodString;
            tasks_dir: z.ZodString;
            runs_dir: z.ZodString;
            generator: z.ZodString;
            max_active_runs: z.ZodNumber;
            tasks: z.ZodNumber;
            gpus: z.ZodArray<z.ZodObject<{
                index: z.ZodNumber;
                name: z.ZodString;
                memory_total_mb: z.ZodNumber;
                memory_used_mb: z.ZodOptional<z.ZodNumber>;
                utilization_pct: z.ZodOptional<z.ZodNumber>;
            }, z.core.$strip>>;
            active_runs: z.ZodNumber;
            queued_runs: z.ZodNumber;
            hostname: z.ZodString;
            capabilities: z.ZodOptional<z.ZodArray<z.ZodString>>;
            upstream: z.ZodOptional<z.ZodObject<{
                commit: z.ZodString;
                root_tree: z.ZodString;
                state: z.ZodEnum<{
                    unknown: "unknown";
                    verified: "verified";
                    mismatch: "mismatch";
                    verifying: "verifying";
                    missing: "missing";
                }>;
                problems: z.ZodArray<z.ZodString>;
            }, z.core.$strip>>;
        }, z.core.$strip>>;
    }, z.core.$strip>>;
    deploys: z.ZodOptional<z.ZodArray<z.ZodObject<{
        jobId: z.ZodString;
        target: z.ZodString;
        startedAt: z.ZodNumber;
        done: z.ZodBoolean;
        ok: z.ZodNullable<z.ZodBoolean>;
        hadService: z.ZodBoolean;
        interrupted: z.ZodBoolean;
    }, z.core.$strip>>>;
}, z.core.$strip>;
/** What the browser half may see: the settings plus where the key comes from, never the key. */
export declare const EraSettingsView: z.ZodObject<{
    pollMs: z.ZodNumber;
    tokenEnv: z.ZodString;
    toolsEnabled: z.ZodBoolean;
    defaultTarget: z.ZodString;
    generator: z.ZodObject<{
        kind: z.ZodEnum<{
            openai: "openai";
            scripted: "scripted";
        }>;
        model: z.ZodString;
        baseUrl: z.ZodString;
        apiKeyEnv: z.ZodString;
        temperature: z.ZodNumber;
        scriptedPrograms: z.ZodString;
        apiKey: z.ZodOptional<z.ZodNever>;
    }, z.core.$strip>;
    targets: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        kind: z.ZodEnum<{
            local: "local";
            ssh: "ssh";
            url: "url";
        }>;
        serviceUrl: z.ZodString;
        sshHost: z.ZodString;
        remotePort: z.ZodNumber;
        localPort: z.ZodNumber;
        sshArgs: z.ZodArray<z.ZodString>;
        auth: z.ZodOptional<z.ZodEnum<{
            key: "key";
            password: "password";
        }>>;
        savePassword: z.ZodOptional<z.ZodBoolean>;
        pythonBin: z.ZodString;
        tasksDir: z.ZodString;
        userTasksDir: z.ZodString;
        runsDir: z.ZodString;
        logDir: z.ZodString;
        password: z.ZodOptional<z.ZodNever>;
        hasPassword: z.ZodOptional<z.ZodBoolean>;
    }, z.core.$strip>>;
    apiKeyStored: z.ZodBoolean;
    apiKeyFromEnv: z.ZodBoolean;
}, z.core.$strip>;
/** Route prefix the host half registers on the DSH web server (same as the service's own prefix). */
export declare const ERA_API_PREFIX = "/era/api";
export declare const ERA_METHODS: readonly ["client.config", "settings.get", "settings.update", "targets.defaults", "targets.trust", "fs.list", "fs.mkdir", "health", "targets.test", "targets.deploy", "targets.log", "model.test", "tasks.list", "tasks.save", "tasks.files", "tasks.delete", "tasks.validate", "runs.create", "runs.list", "runs.get", "runs.events", "candidates.get", "candidates.compare", "files.get", "runs.stop", "entries.list", "entries.start", "runs.upstream", "entries.preview", "entries.register", "entries.refresh", "entries.problems", "runs.page", "tasks.sync"];
export type EraMethod = (typeof ERA_METHODS)[number];
/** A settings patch: only the fields present are changed (nested objects are replaced whole). */
export declare const SettingsPatch: z.ZodObject<{
    pollMs: z.ZodOptional<z.ZodNumber>;
    tokenEnv: z.ZodOptional<z.ZodString>;
    toolsEnabled: z.ZodOptional<z.ZodBoolean>;
    defaultTarget: z.ZodOptional<z.ZodString>;
    generator: z.ZodOptional<z.ZodObject<{
        kind: z.ZodOptional<z.ZodEnum<{
            openai: "openai";
            scripted: "scripted";
        }>>;
        model: z.ZodOptional<z.ZodString>;
        baseUrl: z.ZodOptional<z.ZodString>;
        apiKeyEnv: z.ZodOptional<z.ZodString>;
        apiKey: z.ZodOptional<z.ZodString>;
        temperature: z.ZodOptional<z.ZodNumber>;
        scriptedPrograms: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>;
    targets: z.ZodOptional<z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        kind: z.ZodEnum<{
            local: "local";
            ssh: "ssh";
            url: "url";
        }>;
        serviceUrl: z.ZodString;
        sshHost: z.ZodString;
        remotePort: z.ZodNumber;
        localPort: z.ZodNumber;
        sshArgs: z.ZodArray<z.ZodString>;
        auth: z.ZodOptional<z.ZodEnum<{
            key: "key";
            password: "password";
        }>>;
        password: z.ZodOptional<z.ZodString>;
        savePassword: z.ZodOptional<z.ZodBoolean>;
        pythonBin: z.ZodString;
        tasksDir: z.ZodString;
        userTasksDir: z.ZodString;
        runsDir: z.ZodString;
        logDir: z.ZodString;
    }, z.core.$strip>>>;
}, z.core.$strip>;
/**
 * `params` of each host-route method, validated on the host before anything reaches the service.
 * Every service-backed method carries an optional `target`: the execution target the call goes to
 * (omitted = the default target).
 */
export declare const EraParamSchemas: {
    readonly 'client.config': z.ZodObject<{}, z.core.$strict>;
    readonly 'settings.get': z.ZodObject<{}, z.core.$strict>;
    readonly 'settings.update': z.ZodObject<{
        patch: z.ZodObject<{
            pollMs: z.ZodOptional<z.ZodNumber>;
            tokenEnv: z.ZodOptional<z.ZodString>;
            toolsEnabled: z.ZodOptional<z.ZodBoolean>;
            defaultTarget: z.ZodOptional<z.ZodString>;
            generator: z.ZodOptional<z.ZodObject<{
                kind: z.ZodOptional<z.ZodEnum<{
                    openai: "openai";
                    scripted: "scripted";
                }>>;
                model: z.ZodOptional<z.ZodString>;
                baseUrl: z.ZodOptional<z.ZodString>;
                apiKeyEnv: z.ZodOptional<z.ZodString>;
                apiKey: z.ZodOptional<z.ZodString>;
                temperature: z.ZodOptional<z.ZodNumber>;
                scriptedPrograms: z.ZodOptional<z.ZodString>;
            }, z.core.$strip>>;
            targets: z.ZodOptional<z.ZodArray<z.ZodObject<{
                name: z.ZodString;
                kind: z.ZodEnum<{
                    local: "local";
                    ssh: "ssh";
                    url: "url";
                }>;
                serviceUrl: z.ZodString;
                sshHost: z.ZodString;
                remotePort: z.ZodNumber;
                localPort: z.ZodNumber;
                sshArgs: z.ZodArray<z.ZodString>;
                auth: z.ZodOptional<z.ZodEnum<{
                    key: "key";
                    password: "password";
                }>>;
                password: z.ZodOptional<z.ZodString>;
                savePassword: z.ZodOptional<z.ZodBoolean>;
                pythonBin: z.ZodString;
                tasksDir: z.ZodString;
                userTasksDir: z.ZodString;
                runsDir: z.ZodString;
                logDir: z.ZodString;
            }, z.core.$strip>>>;
        }, z.core.$strip>;
        apiKey: z.ZodOptional<z.ZodString>;
        passwords: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>;
    }, z.core.$strict>;
    readonly 'targets.defaults': z.ZodObject<{
        target: z.ZodObject<{
            kind: z.ZodEnum<{
                local: "local";
                ssh: "ssh";
                url: "url";
            }>;
            serviceUrl: z.ZodString;
            sshHost: z.ZodString;
            remotePort: z.ZodNumber;
            localPort: z.ZodNumber;
            sshArgs: z.ZodArray<z.ZodString>;
            auth: z.ZodOptional<z.ZodEnum<{
                key: "key";
                password: "password";
            }>>;
            password: z.ZodOptional<z.ZodString>;
            savePassword: z.ZodOptional<z.ZodBoolean>;
            pythonBin: z.ZodString;
            tasksDir: z.ZodString;
            userTasksDir: z.ZodString;
            runsDir: z.ZodString;
            logDir: z.ZodString;
            name: z.ZodString;
        }, z.core.$strip>;
    }, z.core.$strict>;
    readonly 'targets.trust': z.ZodObject<{
        host: z.ZodString;
        port: z.ZodOptional<z.ZodNumber>;
        key: z.ZodString;
    }, z.core.$strict>;
    readonly 'fs.list': z.ZodObject<{
        target: z.ZodOptional<z.ZodString>;
        draft: z.ZodOptional<z.ZodObject<{
            kind: z.ZodEnum<{
                local: "local";
                ssh: "ssh";
                url: "url";
            }>;
            serviceUrl: z.ZodString;
            sshHost: z.ZodString;
            remotePort: z.ZodNumber;
            localPort: z.ZodNumber;
            sshArgs: z.ZodArray<z.ZodString>;
            auth: z.ZodOptional<z.ZodEnum<{
                key: "key";
                password: "password";
            }>>;
            password: z.ZodOptional<z.ZodString>;
            savePassword: z.ZodOptional<z.ZodBoolean>;
            pythonBin: z.ZodString;
            tasksDir: z.ZodString;
            userTasksDir: z.ZodString;
            runsDir: z.ZodString;
            logDir: z.ZodString;
            name: z.ZodString;
        }, z.core.$strip>>;
        path: z.ZodString;
        files: z.ZodOptional<z.ZodBoolean>;
    }, z.core.$strict>;
    readonly 'fs.mkdir': z.ZodObject<{
        target: z.ZodOptional<z.ZodString>;
        draft: z.ZodOptional<z.ZodObject<{
            kind: z.ZodEnum<{
                local: "local";
                ssh: "ssh";
                url: "url";
            }>;
            serviceUrl: z.ZodString;
            sshHost: z.ZodString;
            remotePort: z.ZodNumber;
            localPort: z.ZodNumber;
            sshArgs: z.ZodArray<z.ZodString>;
            auth: z.ZodOptional<z.ZodEnum<{
                key: "key";
                password: "password";
            }>>;
            password: z.ZodOptional<z.ZodString>;
            savePassword: z.ZodOptional<z.ZodBoolean>;
            pythonBin: z.ZodString;
            tasksDir: z.ZodString;
            userTasksDir: z.ZodString;
            runsDir: z.ZodString;
            logDir: z.ZodString;
            name: z.ZodString;
        }, z.core.$strip>>;
        path: z.ZodString;
    }, z.core.$strict>;
    readonly health: z.ZodObject<{
        target: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    readonly 'targets.test': z.ZodObject<{
        target: z.ZodObject<{
            name: z.ZodString;
            kind: z.ZodEnum<{
                local: "local";
                ssh: "ssh";
                url: "url";
            }>;
            serviceUrl: z.ZodString;
            sshHost: z.ZodString;
            remotePort: z.ZodNumber;
            localPort: z.ZodNumber;
            sshArgs: z.ZodArray<z.ZodString>;
            auth: z.ZodOptional<z.ZodEnum<{
                key: "key";
                password: "password";
            }>>;
            password: z.ZodOptional<z.ZodString>;
            savePassword: z.ZodOptional<z.ZodBoolean>;
            pythonBin: z.ZodString;
            tasksDir: z.ZodString;
            userTasksDir: z.ZodString;
            runsDir: z.ZodString;
            logDir: z.ZodString;
        }, z.core.$strip>;
    }, z.core.$strict>;
    readonly 'targets.deploy': z.ZodObject<{
        target: z.ZodObject<{
            name: z.ZodString;
            kind: z.ZodEnum<{
                local: "local";
                ssh: "ssh";
                url: "url";
            }>;
            serviceUrl: z.ZodString;
            sshHost: z.ZodString;
            remotePort: z.ZodNumber;
            localPort: z.ZodNumber;
            sshArgs: z.ZodArray<z.ZodString>;
            auth: z.ZodOptional<z.ZodEnum<{
                key: "key";
                password: "password";
            }>>;
            password: z.ZodOptional<z.ZodString>;
            savePassword: z.ZodOptional<z.ZodBoolean>;
            pythonBin: z.ZodString;
            tasksDir: z.ZodString;
            userTasksDir: z.ZodString;
            runsDir: z.ZodString;
            logDir: z.ZodString;
        }, z.core.$strip>;
    }, z.core.$strict>;
    readonly 'targets.log': z.ZodObject<{
        jobId: z.ZodString;
        since: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>;
    readonly 'model.test': z.ZodObject<{
        model: z.ZodString;
        baseUrl: z.ZodString;
        apiKeyEnv: z.ZodString;
        apiKey: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    readonly 'tasks.list': z.ZodObject<{
        target: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    readonly 'tasks.save': z.ZodObject<{
        taskId: z.ZodString;
        files: z.ZodRecord<z.ZodString, z.ZodString>;
        spec: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    }, z.core.$strict>;
    readonly 'tasks.files': z.ZodObject<{
        taskId: z.ZodString;
        target: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    readonly 'tasks.delete': z.ZodObject<{
        taskId: z.ZodString;
    }, z.core.$strict>;
    readonly 'tasks.validate': z.ZodObject<{
        taskId: z.ZodString;
        target: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    readonly 'runs.create': z.ZodObject<{
        body: z.ZodObject<{
            task_id: z.ZodString;
            iterations: z.ZodOptional<z.ZodNumber>;
            label: z.ZodOptional<z.ZodString>;
            env: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>;
        }, z.core.$strip>;
        target: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    readonly 'runs.list': z.ZodObject<{
        target: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    readonly 'runs.get': z.ZodObject<{
        runId: z.ZodString;
        target: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    readonly 'runs.events': z.ZodObject<{
        runId: z.ZodString;
        since: z.ZodOptional<z.ZodNumber>;
        limit: z.ZodOptional<z.ZodNumber>;
        target: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    readonly 'candidates.get': z.ZodObject<{
        runId: z.ZodString;
        candidateId: z.ZodString;
        target: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    readonly 'candidates.compare': z.ZodObject<{
        runId: z.ZodString;
        a: z.ZodString;
        b: z.ZodString;
        target: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    readonly 'files.get': z.ZodObject<{
        runId: z.ZodString;
        path: z.ZodString;
        maxBytes: z.ZodOptional<z.ZodNumber>;
        target: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    readonly 'runs.stop': z.ZodObject<{
        runId: z.ZodString;
        target: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    readonly 'entries.list': z.ZodObject<{
        target: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    readonly 'entries.start': z.ZodObject<{
        entryId: z.ZodString;
        body: z.ZodObject<{
            inputs: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean]>>>;
            label: z.ZodOptional<z.ZodString>;
            request_id: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>;
        target: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    readonly 'runs.upstream': z.ZodObject<{
        runId: z.ZodString;
        target: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    readonly 'entries.preview': z.ZodObject<{
        body: z.ZodObject<{
            descriptor: z.ZodRecord<z.ZodString, z.ZodUnknown>;
            files: z.ZodOptional<z.ZodArray<z.ZodString>>;
            replace: z.ZodOptional<z.ZodBoolean>;
        }, z.core.$strict>;
        target: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    readonly 'entries.register': z.ZodObject<{
        body: z.ZodObject<{
            descriptor: z.ZodRecord<z.ZodString, z.ZodUnknown>;
            files: z.ZodOptional<z.ZodArray<z.ZodString>>;
            replace: z.ZodOptional<z.ZodBoolean>;
        }, z.core.$strict>;
        target: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    readonly 'entries.refresh': z.ZodObject<{
        entryId: z.ZodString;
        target: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    readonly 'entries.problems': z.ZodObject<{
        target: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    readonly 'runs.page': z.ZodObject<{
        limit: z.ZodOptional<z.ZodNumber>;
        before: z.ZodOptional<z.ZodString>;
        query: z.ZodOptional<z.ZodString>;
        state: z.ZodOptional<z.ZodEnum<{
            queued: "queued";
            running: "running";
            completed: "completed";
            failed: "failed";
            stopped: "stopped";
        }>>;
        target: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    readonly 'tasks.sync': z.ZodObject<{
        taskId: z.ZodString;
        target: z.ZodString;
    }, z.core.$strict>;
};
export type EraParams = {
    [M in EraMethod]: z.infer<(typeof EraParamSchemas)[M]>;
};
/** Request body; the method itself is the last path segment. */
export declare const EraRequestBody: z.ZodObject<{
    params: z.ZodRecord<z.ZodString, z.ZodUnknown>;
}, z.core.$strip>;
/** The one request that is not a POST with an envelope: `GET /era/api/file`, a file of a run
 * streamed to the browser (whatever its size) for a download. Its query is validated like params. */
export declare const ERA_FILE_PATH = "/era/api/file";
export declare const FileStreamQuery: z.ZodObject<{
    target: z.ZodOptional<z.ZodString>;
    runId: z.ZodString;
    path: z.ZodString;
}, z.core.$strict>;
/** Response envelope of every method (D5). */
export declare const EraEnvelope: z.ZodUnion<readonly [z.ZodObject<{
    ok: z.ZodLiteral<true>;
    value: z.ZodUnknown;
}, z.core.$strip>, z.ZodObject<{
    ok: z.ZodLiteral<false>;
    error: z.ZodObject<{
        code: z.ZodEnum<{
            "bad-request": "bad-request";
            "not-found": "not-found";
            forbidden: "forbidden";
            "method-error": "method-error";
            "too-large": "too-large";
            "task-not-ready": "task-not-ready";
            "entry-not-ready": "entry-not-ready";
            "service-unavailable": "service-unavailable";
            conflict: "conflict";
            internal: "internal";
        }>;
        message: z.ZodString;
    }, z.core.$strip>;
}, z.core.$strip>]>;
export interface EraResults {
    'client.config': ClientConfig;
    'settings.get': EraSettingsView;
    'settings.update': EraSettingsView;
    'targets.defaults': TargetDefaults;
    'targets.trust': {
        trusted: boolean;
        fingerprint: string;
    };
    'fs.list': FsListing;
    'fs.mkdir': {
        path: string;
    };
    health: HealthResponse;
    'targets.test': TargetTestReport;
    'targets.deploy': DeployJob;
    'targets.log': JobLog;
    'model.test': ModelTestReport;
    'tasks.list': TaskSummary[];
    'tasks.save': TaskSaveResult;
    'tasks.files': TaskFilesResponse;
    'tasks.delete': {
        deleted: boolean;
    };
    'tasks.validate': RunSummary;
    'runs.create': RunSummary;
    'runs.list': RunSummary[];
    'runs.get': RunSummary;
    'runs.events': EventsPage;
    'candidates.get': CandidateDetail;
    'candidates.compare': CompareResult;
    'files.get': FileContent;
    'runs.stop': StopRunResponse;
    'entries.list': EntrySummary[];
    'entries.start': RunSummary;
    'runs.upstream': UpstreamRunDetail;
    'entries.preview': EntryRegistrationView;
    'entries.register': EntryRegistrationView;
    'entries.refresh': EntryRegistrationView;
    'entries.problems': EntryProblems;
    'runs.page': RunPage;
    'tasks.sync': TaskSyncResult;
}
export type RunState = z.infer<typeof RunState>;
export type CandidateState = z.infer<typeof CandidateState>;
export type Direction = z.infer<typeof Direction>;
export type ErrorCode = z.infer<typeof ErrorCode>;
export type ArtifactRef = z.infer<typeof ArtifactRef>;
export type GuardVerdict = z.infer<typeof GuardVerdict>;
export type HealthResponse = z.infer<typeof HealthResponse>;
export type TaskSummary = z.infer<typeof TaskSummary>;
export type CreateRunRequest = z.infer<typeof CreateRunRequest>;
export type RunSummary = z.infer<typeof RunSummary>;
export type EventsPage = z.infer<typeof EventsPage>;
export type CandidateDetail = z.infer<typeof CandidateDetail>;
export type CompareResult = z.infer<typeof CompareResult>;
export type FileContent = z.infer<typeof FileContent>;
export type StopRunResponse = z.infer<typeof StopRunResponse>;
export type ErrorResponse = z.infer<typeof ErrorResponse>;
export type EraRequestBody = z.infer<typeof EraRequestBody>;
export type EraEnvelope = z.infer<typeof EraEnvelope>;
export type GpuInfo = z.infer<typeof GpuInfo>;
export type TargetKind = z.infer<typeof TargetKind>;
export type TargetInfo = z.infer<typeof TargetInfo>;
export type TargetConfig = z.infer<typeof TargetConfig>;
export type TargetDraft = z.infer<typeof TargetDraft>;
export type GeneratorSettings = z.infer<typeof GeneratorSettings>;
export type EraSettings = z.infer<typeof EraSettings>;
export type EraSettingsView = z.infer<typeof EraSettingsView>;
export type SettingsPatch = z.infer<typeof SettingsPatch>;
export type TargetTestReport = z.infer<typeof TargetTestReport>;
export type JobLog = z.infer<typeof JobLog>;
export type ModelTestReport = z.infer<typeof ModelTestReport>;
export type TaskSaveResult = z.infer<typeof TaskSaveResult>;
export type TaskImportRequest = z.infer<typeof TaskImportRequest>;
export type TaskImportResponse = z.infer<typeof TaskImportResponse>;
export type TaskFilesResponse = z.infer<typeof TaskFilesResponse>;
export type TargetDefaults = z.infer<typeof TargetDefaults>;
export type InputValue = z.infer<typeof InputValue>;
export type StartEntryRequest = z.infer<typeof StartEntryRequest>;
export type EntrySourceView = z.infer<typeof EntrySourceView>;
export type EntryInputView = z.infer<typeof EntryInputView>;
export type EntryPromptView = z.infer<typeof EntryPromptView>;
export type EntryCredentialView = z.infer<typeof EntryCredentialView>;
export type EntryDependencyView = z.infer<typeof EntryDependencyView>;
export type EntryMetricView = z.infer<typeof EntryMetricView>;
export type EntrySummary = z.infer<typeof EntrySummary>;
export type EntryProblem = z.infer<typeof EntryProblem>;
export type EntryProblems = z.infer<typeof EntryProblems>;
export type EntryRegistrationView = z.infer<typeof EntryRegistrationView>;
export type EntryRegistrationBody = z.infer<typeof EntryRegistrationBody>;
export type FileStreamQuery = z.infer<typeof FileStreamQuery>;
export type RunPage = z.infer<typeof RunPage>;
export type TaskSyncResult = z.infer<typeof TaskSyncResult>;
export type DeployJobInfo = z.infer<typeof DeployJobInfo>;
export type InputRecord = z.infer<typeof InputRecord>;
export type ProcessInfo = z.infer<typeof ProcessInfo>;
export type SourceCheck = z.infer<typeof SourceCheck>;
export type UpstreamArtifact = z.infer<typeof UpstreamArtifact>;
export type MetricSample = z.infer<typeof MetricSample>;
export type MetricValue = z.infer<typeof MetricValue>;
export type UpstreamRunDetail = z.infer<typeof UpstreamRunDetail>;
export type FsEntry = z.infer<typeof FsEntry>;
export type FsListing = z.infer<typeof FsListing>;
export type TargetView = z.infer<typeof TargetView>;
export type TaskSpecJson = z.infer<typeof TaskSpecJson>;
export type ClientConfig = z.infer<typeof ClientConfig>;
export type DeployJob = z.infer<typeof DeployJob>;
export type TargetStatus = z.infer<typeof TargetStatus>;
