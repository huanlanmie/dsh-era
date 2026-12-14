/**
 * The only transport module of the browser half (D5): typed access to the host route
 * `POST /era/api/<method>`. Types come from the shared wire module; validation lives on the host.
 *
 * Every service-backed call carries an optional `target` (the execution target's name); the host
 * resolves it and, for runs.create, syncs the task bundle first. An original entry
 * (`entries.start`) is sent as given: the entry decides its prompt, model and budget itself.
 */
import type { EraMethod, EraParams, EraResults } from '../wire.ts';
export declare const DEFAULT_API_PREFIX = "/era/api";
export declare class EraApiError extends Error {
    readonly code: string;
    readonly status?: number | undefined;
    constructor(code: string, message: string, status?: number | undefined);
}
export interface EraApiOptions {
    prefix?: string;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
}
export declare class EraApi {
    private readonly prefix;
    private readonly fetchImpl;
    private readonly timeoutMs;
    constructor(options?: EraApiOptions);
    call<M extends EraMethod>(method: M, params: EraParams[M], signal?: AbortSignal): Promise<EraResults[M]>;
    config(signal?: AbortSignal): Promise<{
        pollMs: number;
        defaultTarget: string | null;
        targets: {
            name: string;
            kind: "local" | "ssh" | "url";
            online: boolean;
            detail: string | null;
            health: {
                service: "era-runner";
                version: string;
                era_commit: string;
                python: string;
                tasks_dir: string;
                runs_dir: string;
                generator: string;
                max_active_runs: number;
                tasks: number;
                gpus: {
                    index: number;
                    name: string;
                    memory_total_mb: number;
                    memory_used_mb?: number | undefined;
                    utilization_pct?: number | undefined;
                }[];
                active_runs: number;
                queued_runs: number;
                hostname: string;
                capabilities?: string[] | undefined;
                upstream?: {
                    commit: string;
                    root_tree: string;
                    state: "unknown" | "verified" | "mismatch" | "verifying" | "missing";
                    problems: string[];
                } | undefined;
            } | null;
        }[];
        deploys?: {
            jobId: string;
            target: string;
            startedAt: number;
            done: boolean;
            ok: boolean | null;
            hadService: boolean;
            interrupted: boolean;
        }[] | undefined;
    }>;
    settings(signal?: AbortSignal): Promise<{
        pollMs: number;
        tokenEnv: string;
        toolsEnabled: boolean;
        defaultTarget: string;
        generator: {
            kind: "openai" | "scripted";
            model: string;
            baseUrl: string;
            apiKeyEnv: string;
            temperature: number;
            scriptedPrograms: string;
            apiKey?: undefined;
        };
        targets: {
            name: string;
            kind: "local" | "ssh" | "url";
            serviceUrl: string;
            sshHost: string;
            remotePort: number;
            localPort: number;
            sshArgs: string[];
            pythonBin: string;
            tasksDir: string;
            userTasksDir: string;
            runsDir: string;
            logDir: string;
            auth?: "key" | "password" | undefined;
            savePassword?: boolean | undefined;
            password?: undefined;
            hasPassword?: boolean | undefined;
        }[];
        apiKeyStored: boolean;
        apiKeyFromEnv: boolean;
    }>;
    /** Saves a patch; `passwords`, by server name: '' forgets, a server left out keeps its password. */
    saveSettings(patch: EraParams['settings.update']['patch'], apiKey?: string, passwords?: Record<string, string>, signal?: AbortSignal): Promise<{
        pollMs: number;
        tokenEnv: string;
        toolsEnabled: boolean;
        defaultTarget: string;
        generator: {
            kind: "openai" | "scripted";
            model: string;
            baseUrl: string;
            apiKeyEnv: string;
            temperature: number;
            scriptedPrograms: string;
            apiKey?: undefined;
        };
        targets: {
            name: string;
            kind: "local" | "ssh" | "url";
            serviceUrl: string;
            sshHost: string;
            remotePort: number;
            localPort: number;
            sshArgs: string[];
            pythonBin: string;
            tasksDir: string;
            userTasksDir: string;
            runsDir: string;
            logDir: string;
            auth?: "key" | "password" | undefined;
            savePassword?: boolean | undefined;
            password?: undefined;
            hasPassword?: boolean | undefined;
        }[];
        apiKeyStored: boolean;
        apiKeyFromEnv: boolean;
    }>;
    testTarget(target: EraParams['targets.test']['target'], signal?: AbortSignal): Promise<{
        sshOk: boolean;
        sshDetail: string;
        serviceOk: boolean;
        health: {
            service: "era-runner";
            version: string;
            era_commit: string;
            python: string;
            tasks_dir: string;
            runs_dir: string;
            generator: string;
            max_active_runs: number;
            tasks: number;
            gpus: {
                index: number;
                name: string;
                memory_total_mb: number;
                memory_used_mb?: number | undefined;
                utilization_pct?: number | undefined;
            }[];
            active_runs: number;
            queued_runs: number;
            hostname: string;
            capabilities?: string[] | undefined;
            upstream?: {
                commit: string;
                root_tree: string;
                state: "unknown" | "verified" | "mismatch" | "verifying" | "missing";
                problems: string[];
            } | undefined;
        } | null;
        versionMatches: boolean | null;
        messages: string[];
        hostKey?: {
            line: string;
            fingerprint: string;
        } | null | undefined;
    }>;
    /** Where a target keeps its folders when its own are left empty (shown as hints in the form). */
    targetDefaults(target: EraParams['targets.test']['target'], signal?: AbortSignal): Promise<{
        tasksDir: string;
        userTasksDir: string;
        syncedTasksDir: string;
        runsDir: string;
        logDir: string;
        entriesDir?: string | undefined;
    }>;
    /** Records a server's host key the user decided to trust. */
    trustHostKey(host: string, line: string, signal?: AbortSignal): Promise<{
        trusted: boolean;
        fingerprint: string;
    }>;
    /** One folder, on a saved server, on a draft server, or (no target) on this machine. */
    fsList(args: {
        target?: string;
        draft?: EraParams['targets.test']['target'];
        path: string;
        files?: boolean;
    }, signal?: AbortSignal): Promise<{
        path: string;
        parent: string | null;
        home: string;
        entries: {
            name: string;
            path: string;
            kind: "file" | "dir";
            size?: number | null | undefined;
        }[];
        truncated: boolean;
    }>;
    fsMkdir(args: {
        target?: string;
        draft?: EraParams['targets.test']['target'];
        path: string;
    }, signal?: AbortSignal): Promise<{
        path: string;
    }>;
    deploy(target: EraParams['targets.deploy']['target'], signal?: AbortSignal): Promise<{
        jobId: string;
    }>;
    jobLog(jobId: string, since?: number, signal?: AbortSignal): Promise<{
        lines: string[];
        done: boolean;
        ok: boolean | null;
        exitCode: number | null;
        until: number;
        target?: string | undefined;
        hadService?: boolean | undefined;
        interrupted?: boolean | undefined;
    }>;
    testModel(args: EraParams['model.test'], signal?: AbortSignal): Promise<{
        ok: boolean;
        latencyMs: number;
        message: string;
    }>;
    listTasks(target: string | undefined, signal?: AbortSignal): Promise<{
        id: string;
        title: string;
        summary: string;
        primary_metric: string;
        primary_label: string;
        unit: string;
        direction: "max" | "min";
        ready: boolean;
        blockers: string[];
        default_iterations: number | null;
        baseline: number | null;
        guards: {
            metric: string;
            op: string;
            value: number;
            label: string;
            locked: boolean;
        }[];
        source?: string | undefined;
        version?: string | null | undefined;
        updated_at?: string | null | undefined;
        schema_version?: number | undefined;
        template?: string | undefined;
        evaluator?: string | undefined;
        archived?: boolean | undefined;
        editable?: string | undefined;
        entry_point?: string | undefined;
    }[]>;
    /** Saves a task; with `spec` (the definition as JSON) the service writes task.yaml itself. */
    saveTask(taskId: string, files: Record<string, string>, spec?: EraParams['tasks.save']['spec'], signal?: AbortSignal): Promise<{
        result: {
            task_id: string;
            hash: string;
            files: number;
            ready: boolean;
            blockers: string[];
            version: string | null;
        };
        synced: {
            target: string;
            ok: boolean;
            error: string | null;
        }[];
    }>;
    taskFiles(taskId: string, target: string | undefined, signal?: AbortSignal): Promise<{
        task_id: string;
        files: Record<string, string>;
        hash: string;
        spec?: Record<string, unknown> | null | undefined;
    }>;
    deleteTask(taskId: string, signal?: AbortSignal): Promise<{
        deleted: boolean;
    }>;
    validateTask(taskId: string, target: string | undefined, signal?: AbortSignal): Promise<{
        run_id: string;
        task_id: string;
        label: string;
        state: "queued" | "running" | "completed" | "failed" | "stopped";
        created_at: string;
        updated_at: string;
        best: {
            candidate_id: string;
            iteration: number;
            value: number;
            guards_passed: boolean;
        } | null;
        current: {
            candidate_id: string;
            iteration: number;
            state: "queued" | "completed" | "failed" | "stopped" | "generating" | "executing" | "evaluating";
            epoch: number | null;
            epochs: number | null;
        } | null;
        baseline_value: number | null;
        highest: {
            candidate_id: string;
            iteration: number;
            value: number | null;
            guards_passed: boolean;
        } | null;
        generator: string;
        error: string | null;
        iterations?: {
            completed: number;
            total: number;
        } | null | undefined;
        candidates?: {
            completed: number;
            failed: number;
            running: number;
        } | null | undefined;
        source?: "upstream" | "plugin" | undefined;
        entry_id?: string | null | undefined;
        exit_code?: number | null | undefined;
    }>;
    listRuns(target: string | undefined, signal?: AbortSignal): Promise<{
        run_id: string;
        task_id: string;
        label: string;
        state: "queued" | "running" | "completed" | "failed" | "stopped";
        created_at: string;
        updated_at: string;
        best: {
            candidate_id: string;
            iteration: number;
            value: number;
            guards_passed: boolean;
        } | null;
        current: {
            candidate_id: string;
            iteration: number;
            state: "queued" | "completed" | "failed" | "stopped" | "generating" | "executing" | "evaluating";
            epoch: number | null;
            epochs: number | null;
        } | null;
        baseline_value: number | null;
        highest: {
            candidate_id: string;
            iteration: number;
            value: number | null;
            guards_passed: boolean;
        } | null;
        generator: string;
        error: string | null;
        iterations?: {
            completed: number;
            total: number;
        } | null | undefined;
        candidates?: {
            completed: number;
            failed: number;
            running: number;
        } | null | undefined;
        source?: "upstream" | "plugin" | undefined;
        entry_id?: string | null | undefined;
        exit_code?: number | null | undefined;
    }[]>;
    getRun(runId: string, target: string | undefined, signal?: AbortSignal): Promise<{
        run_id: string;
        task_id: string;
        label: string;
        state: "queued" | "running" | "completed" | "failed" | "stopped";
        created_at: string;
        updated_at: string;
        best: {
            candidate_id: string;
            iteration: number;
            value: number;
            guards_passed: boolean;
        } | null;
        current: {
            candidate_id: string;
            iteration: number;
            state: "queued" | "completed" | "failed" | "stopped" | "generating" | "executing" | "evaluating";
            epoch: number | null;
            epochs: number | null;
        } | null;
        baseline_value: number | null;
        highest: {
            candidate_id: string;
            iteration: number;
            value: number | null;
            guards_passed: boolean;
        } | null;
        generator: string;
        error: string | null;
        iterations?: {
            completed: number;
            total: number;
        } | null | undefined;
        candidates?: {
            completed: number;
            failed: number;
            running: number;
        } | null | undefined;
        source?: "upstream" | "plugin" | undefined;
        entry_id?: string | null | undefined;
        exit_code?: number | null | undefined;
    }>;
    createRun(body: EraParams['runs.create']['body'], target: string | undefined, signal?: AbortSignal): Promise<{
        run_id: string;
        task_id: string;
        label: string;
        state: "queued" | "running" | "completed" | "failed" | "stopped";
        created_at: string;
        updated_at: string;
        best: {
            candidate_id: string;
            iteration: number;
            value: number;
            guards_passed: boolean;
        } | null;
        current: {
            candidate_id: string;
            iteration: number;
            state: "queued" | "completed" | "failed" | "stopped" | "generating" | "executing" | "evaluating";
            epoch: number | null;
            epochs: number | null;
        } | null;
        baseline_value: number | null;
        highest: {
            candidate_id: string;
            iteration: number;
            value: number | null;
            guards_passed: boolean;
        } | null;
        generator: string;
        error: string | null;
        iterations?: {
            completed: number;
            total: number;
        } | null | undefined;
        candidates?: {
            completed: number;
            failed: number;
            running: number;
        } | null | undefined;
        source?: "upstream" | "plugin" | undefined;
        entry_id?: string | null | undefined;
        exit_code?: number | null | undefined;
    }>;
    stopRun(runId: string, target: string | undefined, signal?: AbortSignal): Promise<{
        run_id: string;
        accepted: boolean;
        state: "queued" | "running" | "completed" | "failed" | "stopped";
    }>;
    events(runId: string, since: number, target: string | undefined, signal?: AbortSignal): Promise<{
        run_id: string;
        events: ({
            type: "run.created";
            data: {
                task_id: string;
                num_iterations: number;
                c_puct: number;
                era_commit: string;
                generator: string;
                config_hash: string;
            };
            schema_version: 1;
            seq: number;
            time: string;
            run_id: string;
        } | {
            type: "baseline.evaluated";
            data: {
                candidate_id: string;
                iteration: number;
                metrics: Record<string, number>;
                primary_metric: string;
                primary_value: number;
                search_score: number;
                guards: {
                    metric: string;
                    op: "<=" | ">=" | "<" | ">" | "==";
                    value: number;
                    actual: number;
                    passed: boolean;
                    reason: string;
                }[];
                cached: boolean;
                duration_sec: number | null;
                artifacts: {
                    kind: "program" | "diff" | "log" | "config" | "checkpoint" | "eval" | "other";
                    path: string;
                    label: string;
                    size_bytes: number | null;
                }[];
            };
            schema_version: 1;
            seq: number;
            time: string;
            run_id: string;
        } | {
            type: "iteration.started";
            data: {
                iteration: number;
                parent_id: string;
                num_nodes: number;
                puct: {
                    candidate_id: string;
                    rank_score: number;
                    num_visits: number;
                    puct: number;
                }[];
            };
            schema_version: 1;
            seq: number;
            time: string;
            run_id: string;
        } | {
            type: "candidate.generated";
            data: {
                candidate_id: string;
                iteration: number;
                parent_id: string;
                hypothesis: string;
                changes: string[];
                program_hash: string;
                model: string;
                usage: Record<string, number>;
                attempt: number;
                raw_response_path: string | null;
            };
            schema_version: 1;
            seq: number;
            time: string;
            run_id: string;
        } | {
            type: "attempt.started";
            data: {
                candidate_id: string;
                attempt_id: string;
                stage: "execute" | "evaluate";
            };
            schema_version: 1;
            seq: number;
            time: string;
            run_id: string;
        } | {
            type: "attempt.progress";
            data: {
                candidate_id: string;
                attempt_id: string;
                epoch: number | null;
                epochs: number | null;
                completed: number | null;
                total: number | null;
                metrics: Record<string, number>;
                message: string;
            };
            schema_version: 1;
            seq: number;
            time: string;
            run_id: string;
        } | {
            type: "attempt.finished";
            data: {
                candidate_id: string;
                attempt_id: string;
                stage: "execute" | "evaluate";
                exit_code: number | null;
                duration_sec: number;
            };
            schema_version: 1;
            seq: number;
            time: string;
            run_id: string;
        } | {
            type: "candidate.evaluated";
            data: {
                candidate_id: string;
                iteration: number;
                metrics: Record<string, number>;
                primary_metric: string;
                primary_value: number;
                search_score: number;
                guards: {
                    metric: string;
                    op: "<=" | ">=" | "<" | ">" | "==";
                    value: number;
                    actual: number;
                    passed: boolean;
                    reason: string;
                }[];
                cached: boolean;
                duration_sec: number | null;
                artifacts: {
                    kind: "program" | "diff" | "log" | "config" | "checkpoint" | "eval" | "other";
                    path: string;
                    label: string;
                    size_bytes: number | null;
                }[];
            };
            schema_version: 1;
            seq: number;
            time: string;
            run_id: string;
        } | {
            type: "candidate.failed";
            data: {
                candidate_id: string;
                iteration: number;
                attempt_id: string | null;
                stage: "execute" | "evaluate" | "generate";
                parent_id: string | null;
                reason: string;
                log_path: string | null;
            };
            schema_version: 1;
            seq: number;
            time: string;
            run_id: string;
        } | {
            type: "iteration.completed";
            data: {
                iteration: number;
                candidate_id: string;
                best_id: string;
                best_value: number;
            };
            schema_version: 1;
            seq: number;
            time: string;
            run_id: string;
        } | {
            type: "run.completed";
            data: {
                best_id: string;
                best_value: number;
                iterations_completed: number;
            };
            schema_version: 1;
            seq: number;
            time: string;
            run_id: string;
        } | {
            type: "run.stopped";
            data: {
                reason: string;
                by: "user" | "system";
            };
            schema_version: 1;
            seq: number;
            time: string;
            run_id: string;
        } | {
            type: "run.error";
            data: {
                message: string;
                fatal: boolean;
            };
            schema_version: 1;
            seq: number;
            time: string;
            run_id: string;
        })[];
        last_seq: number;
        next_seq: number | null;
    }>;
    candidate(runId: string, candidateId: string, target: string | undefined, signal?: AbortSignal): Promise<{
        run_id: string;
        candidate_id: string;
        iteration: number;
        parent_id: string | null;
        state: "queued" | "completed" | "failed" | "stopped" | "generating" | "executing" | "evaluating";
        hypothesis: string;
        changes: string[];
        program: string;
        program_path: string;
        program_hash: string;
        diff_vs_parent: string;
        diff_vs_baseline: string;
        metrics: Record<string, number>;
        primary_metric: string;
        primary_value: number | null;
        search_score: number | null;
        guards: {
            metric: string;
            op: "<=" | ">=" | "<" | ">" | "==";
            value: number;
            actual: number;
            passed: boolean;
            reason: string;
        }[];
        commit: string | null;
        config: Record<string, unknown>;
        seed: number | null;
        attempts: {
            attempt_id: string;
            exit_code: number | null;
            duration_sec: number | null;
            log_path: string | null;
        }[];
        artifacts: {
            kind: "program" | "diff" | "log" | "config" | "checkpoint" | "eval" | "other";
            path: string;
            label: string;
            size_bytes: number | null;
        }[];
        model: string;
        cached: boolean;
        score_reason: string;
        epoch: number | null;
        epochs: number | null;
        failure: {
            stage: string;
            reason: string;
        } | null;
        log_tail: string;
        started_at: string | null;
        finished_at: string | null;
    }>;
    /** A file of a run folder. `maxBytes` is the most that is read: a longer text comes back as
     * its end (with `truncated`), a longer binary file is refused. */
    file(runId: string, path: string, target: string | undefined, signal?: AbortSignal, maxBytes?: number): Promise<{
        run_id: string;
        path: string;
        encoding: "utf-8" | "base64";
        content: string;
        size_bytes: number;
        truncated: boolean;
    }>;
    /** The entries a machine knows, each with what is true of it there right now. */
    listEntries(target: string | undefined, signal?: AbortSignal): Promise<{
        entry_id: string;
        title: string;
        summary: string;
        kind: string;
        launchable: boolean;
        ready: boolean;
        blockers: string[];
        origin: string;
        file: string;
        source: {
            kind: string;
            label: string;
            version: string;
            commit?: string | undefined;
            changed?: string[] | undefined;
        };
        root: string;
        launch: {
            cwd: string;
            command: string[];
            platforms: string[];
        } | null;
        interpreter: string;
        inputs: {
            id: string;
            label: string;
            help: string;
            type: "number" | "int" | "file" | "text" | "choice" | "flag";
            flag: string;
            channel: "file" | "argv" | "stdin";
            required: boolean;
            min: number | null;
            max: number | null;
            choices: string[];
            origin: string;
            default?: string | number | boolean | null | undefined;
        }[];
        prompt: {
            channel: "file" | "argv" | "stdin" | "builtin" | "none";
            input: string;
            note: string;
        };
        credential: {
            kind: string;
            label: string;
            name: string;
            path: string;
            present: boolean | null;
        } | null;
        dependencies: {
            kind: string;
            label: string;
            ok: boolean;
            detail: string;
        }[];
        outputs: {
            root: string;
        };
        artifacts: {
            id: string;
            label: string;
            paths: string[];
        }[];
        metrics: {
            id: string;
            label: string;
            direction: "max" | "min";
            unit: string;
        }[];
        success: {
            exit_code: number;
            files: string[];
        };
        manual: string;
    }[]>;
    /** Starts an original entry with only the inputs it declares. The same `request_id` sent
     * twice (a retry, a double click) is one run. */
    startEntry(entryId: string, body: EraParams['entries.start']['body'], target: string | undefined, signal?: AbortSignal): Promise<{
        run_id: string;
        task_id: string;
        label: string;
        state: "queued" | "running" | "completed" | "failed" | "stopped";
        created_at: string;
        updated_at: string;
        best: {
            candidate_id: string;
            iteration: number;
            value: number;
            guards_passed: boolean;
        } | null;
        current: {
            candidate_id: string;
            iteration: number;
            state: "queued" | "completed" | "failed" | "stopped" | "generating" | "executing" | "evaluating";
            epoch: number | null;
            epochs: number | null;
        } | null;
        baseline_value: number | null;
        highest: {
            candidate_id: string;
            iteration: number;
            value: number | null;
            guards_passed: boolean;
        } | null;
        generator: string;
        error: string | null;
        iterations?: {
            completed: number;
            total: number;
        } | null | undefined;
        candidates?: {
            completed: number;
            failed: number;
            running: number;
        } | null | undefined;
        source?: "upstream" | "plugin" | undefined;
        entry_id?: string | null | undefined;
        exit_code?: number | null | undefined;
    }>;
    /** An original-entry run: the submission, the launch, the log and the results. */
    upstreamRun(runId: string, target: string | undefined, signal?: AbortSignal): Promise<{
        run_id: string;
        entry_id: string;
        entry_title: string;
        source: {
            kind: string;
            label: string;
            version: string;
            commit?: string | undefined;
            changed?: string[] | undefined;
        };
        origin: string;
        label: string;
        state: "queued" | "running" | "completed" | "failed" | "stopped";
        created_at: string;
        updated_at: string;
        started_at: string | null;
        finished_at: string | null;
        exit_code: number | null;
        error: string | null;
        failure: string;
        request_id: string;
        inputs: {
            state: "service" | "omitted" | "explicit" | "empty";
            id: string;
            value: string | number | boolean | null;
            delivered: string;
            sha256: string;
            size_bytes: number | null;
            source_path: string;
        }[];
        command: string[];
        cwd: string;
        work_dir: string;
        output_dir: string;
        interpreter: string;
        credential: {
            kind: string;
            label: string;
            name: string;
            path: string;
            present: boolean | null;
        } | null;
        source_check: {
            ok: boolean | null;
            commit: string;
            root_tree: string;
            entries: number;
            mode_check: string;
            problems: number;
            report_path: string;
        } | null;
        process: {
            pid: number | null;
            create_time: number | null;
            command: string[];
            cwd: string;
            interpreter: string;
            started_at: string | null;
            finished_at: string | null;
            exit_code: number | null;
        };
        supervisor: {
            pid: number | null;
            create_time: number | null;
            command: string[];
            cwd: string;
            interpreter: string;
            started_at: string | null;
            finished_at: string | null;
            exit_code: number | null;
        };
        log_path: string;
        log_tail: string;
        supervisor_log_tail: string;
        artifacts: {
            path: string;
            size_bytes: number;
        }[];
        artifacts_truncated: boolean;
        artifact_groups: Record<string, string[]>;
        metrics: {
            id: string;
            label: string;
            direction: "max" | "min";
            unit: string;
            value: number | null;
            values: {
                value: number;
                file: string;
                pointer: string;
                sha256: string;
                path?: string | undefined;
            }[];
            problem: string;
        }[];
    }>;
    /** What a registration comes to on a machine; nothing is written. */
    previewEntry(body: EraParams['entries.preview']['body'], target: string | undefined, signal?: AbortSignal): Promise<{
        file: string;
        descriptor: Record<string, unknown> | null;
        version: string;
        fingerprints: {
            path: string;
            sha256: string;
            size_bytes: number;
        }[];
        summary: {
            entry_id: string;
            title: string;
            summary: string;
            kind: string;
            launchable: boolean;
            ready: boolean;
            blockers: string[];
            origin: string;
            file: string;
            source: {
                kind: string;
                label: string;
                version: string;
                commit?: string | undefined;
                changed?: string[] | undefined;
            };
            root: string;
            launch: {
                cwd: string;
                command: string[];
                platforms: string[];
            } | null;
            interpreter: string;
            inputs: {
                id: string;
                label: string;
                help: string;
                type: "number" | "int" | "file" | "text" | "choice" | "flag";
                flag: string;
                channel: "file" | "argv" | "stdin";
                required: boolean;
                min: number | null;
                max: number | null;
                choices: string[];
                origin: string;
                default?: string | number | boolean | null | undefined;
            }[];
            prompt: {
                channel: "file" | "argv" | "stdin" | "builtin" | "none";
                input: string;
                note: string;
            };
            credential: {
                kind: string;
                label: string;
                name: string;
                path: string;
                present: boolean | null;
            } | null;
            dependencies: {
                kind: string;
                label: string;
                ok: boolean;
                detail: string;
            }[];
            outputs: {
                root: string;
            };
            artifacts: {
                id: string;
                label: string;
                paths: string[];
            }[];
            metrics: {
                id: string;
                label: string;
                direction: "max" | "min";
                unit: string;
            }[];
            success: {
                exit_code: number;
                files: string[];
            };
            manual: string;
        } | null;
        existing: {
            origin: string;
            file: string;
            title: string;
        } | null;
        problems: {
            file: string;
            field: string;
            message: string;
        }[];
    }>;
    /** Writes the descriptor into the folder of the machine's own descriptors, and says how the
     * machine lists the entry from then on. `body.replace`: write over an entry of that id. */
    registerEntry(body: EraParams['entries.register']['body'], target: string | undefined, signal?: AbortSignal): Promise<{
        file: string;
        descriptor: Record<string, unknown> | null;
        version: string;
        fingerprints: {
            path: string;
            sha256: string;
            size_bytes: number;
        }[];
        summary: {
            entry_id: string;
            title: string;
            summary: string;
            kind: string;
            launchable: boolean;
            ready: boolean;
            blockers: string[];
            origin: string;
            file: string;
            source: {
                kind: string;
                label: string;
                version: string;
                commit?: string | undefined;
                changed?: string[] | undefined;
            };
            root: string;
            launch: {
                cwd: string;
                command: string[];
                platforms: string[];
            } | null;
            interpreter: string;
            inputs: {
                id: string;
                label: string;
                help: string;
                type: "number" | "int" | "file" | "text" | "choice" | "flag";
                flag: string;
                channel: "file" | "argv" | "stdin";
                required: boolean;
                min: number | null;
                max: number | null;
                choices: string[];
                origin: string;
                default?: string | number | boolean | null | undefined;
            }[];
            prompt: {
                channel: "file" | "argv" | "stdin" | "builtin" | "none";
                input: string;
                note: string;
            };
            credential: {
                kind: string;
                label: string;
                name: string;
                path: string;
                present: boolean | null;
            } | null;
            dependencies: {
                kind: string;
                label: string;
                ok: boolean;
                detail: string;
            }[];
            outputs: {
                root: string;
            };
            artifacts: {
                id: string;
                label: string;
                paths: string[];
            }[];
            metrics: {
                id: string;
                label: string;
                direction: "max" | "min";
                unit: string;
            }[];
            success: {
                exit_code: number;
                files: string[];
            };
            manual: string;
        } | null;
        existing: {
            origin: string;
            file: string;
            title: string;
        } | null;
        problems: {
            file: string;
            field: string;
            message: string;
        }[];
    }>;
    /** Records the version of the machine's own entry as its files are now. */
    refreshEntry(entryId: string, target: string | undefined, signal?: AbortSignal): Promise<{
        file: string;
        descriptor: Record<string, unknown> | null;
        version: string;
        fingerprints: {
            path: string;
            sha256: string;
            size_bytes: number;
        }[];
        summary: {
            entry_id: string;
            title: string;
            summary: string;
            kind: string;
            launchable: boolean;
            ready: boolean;
            blockers: string[];
            origin: string;
            file: string;
            source: {
                kind: string;
                label: string;
                version: string;
                commit?: string | undefined;
                changed?: string[] | undefined;
            };
            root: string;
            launch: {
                cwd: string;
                command: string[];
                platforms: string[];
            } | null;
            interpreter: string;
            inputs: {
                id: string;
                label: string;
                help: string;
                type: "number" | "int" | "file" | "text" | "choice" | "flag";
                flag: string;
                channel: "file" | "argv" | "stdin";
                required: boolean;
                min: number | null;
                max: number | null;
                choices: string[];
                origin: string;
                default?: string | number | boolean | null | undefined;
            }[];
            prompt: {
                channel: "file" | "argv" | "stdin" | "builtin" | "none";
                input: string;
                note: string;
            };
            credential: {
                kind: string;
                label: string;
                name: string;
                path: string;
                present: boolean | null;
            } | null;
            dependencies: {
                kind: string;
                label: string;
                ok: boolean;
                detail: string;
            }[];
            outputs: {
                root: string;
            };
            artifacts: {
                id: string;
                label: string;
                paths: string[];
            }[];
            metrics: {
                id: string;
                label: string;
                direction: "max" | "min";
                unit: string;
            }[];
            success: {
                exit_code: number;
                files: string[];
            };
            manual: string;
        } | null;
        existing: {
            origin: string;
            file: string;
            title: string;
        } | null;
        problems: {
            file: string;
            field: string;
            message: string;
        }[];
    }>;
    /** The descriptor files of a machine that did not load, each with its file, field and reason. */
    entryProblems(target: string | undefined, signal?: AbortSignal): Promise<{
        problems: {
            file: string;
            field: string;
            message: string;
        }[];
    }>;
    /** One page of a machine's runs. `before` is the cursor the page before ended with. */
    pageRuns(query: Omit<EraParams['runs.page'], 'target'>, target: string | undefined, signal?: AbortSignal): Promise<{
        runs: {
            run_id: string;
            task_id: string;
            label: string;
            state: "queued" | "running" | "completed" | "failed" | "stopped";
            created_at: string;
            updated_at: string;
            best: {
                candidate_id: string;
                iteration: number;
                value: number;
                guards_passed: boolean;
            } | null;
            current: {
                candidate_id: string;
                iteration: number;
                state: "queued" | "completed" | "failed" | "stopped" | "generating" | "executing" | "evaluating";
                epoch: number | null;
                epochs: number | null;
            } | null;
            baseline_value: number | null;
            highest: {
                candidate_id: string;
                iteration: number;
                value: number | null;
                guards_passed: boolean;
            } | null;
            generator: string;
            error: string | null;
            iterations?: {
                completed: number;
                total: number;
            } | null | undefined;
            candidates?: {
                completed: number;
                failed: number;
                running: number;
            } | null | undefined;
            source?: "upstream" | "plugin" | undefined;
            entry_id?: string | null | undefined;
            exit_code?: number | null | undefined;
        }[];
        next: string | null;
    }>;
    /** Pushes a task to one machine by hand. It is the import a save makes, for that machine
     * alone: no run comes of it. */
    syncTask(taskId: string, target: string, signal?: AbortSignal): Promise<{
        target: string;
        ok: boolean;
        error: string | null;
        result: {
            task_id: string;
            hash: string;
            files: number;
            ready: boolean;
            blockers: string[];
            version: string | null;
        } | null;
    }>;
    /**
     * A file of a run as a stream of bytes, whatever its size (`GET /era/api/file`: the one
     * request outside the JSON envelope). The response is the caller's to read as it arrives; a
     * refusal — a service too old for it, a file that is not there — is an error like any other.
     * No timeout of its own: a long download is the caller's to give up (`signal`).
     */
    streamFile(runId: string, path: string, target: string | undefined, signal?: AbortSignal): Promise<Response>;
}
/** The service of an error, for the banner. */
export declare function describeError(error: unknown): string;
