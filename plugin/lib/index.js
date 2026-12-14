import { appendFileSync, closeSync, copyFileSync, createReadStream, existsSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import z from "@deepseek-ai/schemastery";
import { execFile, spawn, spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { promisify } from "node:util";
import { z as z$1 } from "zod";
import { createServer } from "node:net";
import { pipeline } from "node:stream";
import { defineTool } from "@deepseek-ai/dsh-tools";
// src/config.ts
/**
* Plugin configuration: the `dsh-era` row config, validated by the Loader. It must be a
* schemastery Schema (a plain object is rejected and fails the load).
*
* Secrets never live here: `tokenEnv` and `llmApiKeyEnv` are NAMES of environment variables,
* matching how DSH profiles reference provider keys (`apiKeyEnv`). DSH loads `~/.dsh/.env` at boot,
* so a desktop-launched Harness picks the key up from there.
*/
const CONFIG_NS = "dsh-era";
const TargetSchema = z.object({
	name: z.string().required(),
	kind: z.union([
		"local",
		"ssh",
		"url"
	]).default("url"),
	serviceUrl: z.string().default("http://127.0.0.1:18765"),
	sshHost: z.string().default(""),
	localPort: z.number().step(1).min(1024).max(65535).default(18766),
	remotePort: z.number().step(1).min(1).max(65535).default(18765),
	sshArgs: z.array(z.string()).default([]),
	pythonBin: z.string().default(""),
	tasksDir: z.string().default(""),
	runsDir: z.string().default(""),
	logDir: z.string().default("")
});
const Config = z.object({
	mode: z.union(["local", "remote"]).default("remote"),
	serviceUrl: z.string().default("http://127.0.0.1:18765"),
	pollMs: z.number().step(1).min(500).max(6e4).default(2500),
	tokenEnv: z.string().default("ERA_SERVICE_TOKEN"),
	toolsEnabled: z.boolean().default(true),
	pythonBin: z.string().default("era"),
	tasksDir: z.string().default(""),
	runsDir: z.string().default(""),
	logDir: z.string().default(""),
	generator: z.union(["openai", "scripted"]).default("openai"),
	llmModel: z.string().default(""),
	llmBaseUrl: z.string().default(""),
	llmApiKeyEnv: z.string().default("ERA_LLM_API_KEY"),
	scriptedPrograms: z.string().default(""),
	targets: z.array(TargetSchema).default([])
});
// src/wire.ts
/**
* Wire protocol shared by the host half and the browser half of dsh-era.
*
* It mirrors `python/src/era_runner/protocol/*` (pydantic); the contract document is
* `docs/protocol.md`. Keep the three in sync.
*
* The browser half imports TYPES ONLY from this file (`import type { ... }`): zod is a host
* dependency here, and type-only imports are erased from the client bundle.
*/
const RunState = z$1.enum([
	"queued",
	"running",
	"completed",
	"failed",
	"stopped"
]);
const CandidateState = z$1.enum([
	"queued",
	"generating",
	"executing",
	"evaluating",
	"completed",
	"failed",
	"stopped"
]);
const Direction = z$1.enum(["max", "min"]);
const ErrorCode = z$1.enum([
	"bad-request",
	"not-found",
	"forbidden",
	"method-error",
	"too-large",
	"task-not-ready",
	"entry-not-ready",
	"service-unavailable",
	"conflict",
	"internal"
]);
const NonNegativeInt = z$1.number().int().nonnegative();
const PositiveInt = z$1.number().int().positive();
const ArtifactRef = z$1.object({
	kind: z$1.enum([
		"program",
		"diff",
		"log",
		"config",
		"checkpoint",
		"eval",
		"other"
	]),
	path: z$1.string(),
	label: z$1.string(),
	size_bytes: NonNegativeInt.nullable()
});
const GuardVerdict = z$1.object({
	metric: z$1.string(),
	op: z$1.enum([
		"<=",
		">=",
		"<",
		">",
		"=="
	]),
	value: z$1.number(),
	actual: z$1.number(),
	passed: z$1.boolean(),
	reason: z$1.string()
});
const EventEnvelope = {
	schema_version: z$1.literal(1),
	seq: PositiveInt,
	time: z$1.string().datetime({ offset: true }),
	run_id: z$1.string()
};
const PuctEntry = z$1.object({
	candidate_id: z$1.string(),
	rank_score: z$1.number(),
	num_visits: NonNegativeInt,
	puct: z$1.number()
});
/** Shared by `baseline.evaluated` and `candidate.evaluated`. */
const ScoredData = z$1.object({
	candidate_id: z$1.string(),
	iteration: NonNegativeInt,
	metrics: z$1.record(z$1.string(), z$1.number()),
	primary_metric: z$1.string(),
	primary_value: z$1.number(),
	search_score: z$1.number(),
	guards: z$1.array(GuardVerdict),
	cached: z$1.boolean(),
	duration_sec: z$1.number().nonnegative().nullable(),
	artifacts: z$1.array(ArtifactRef)
});
const EventDto = z$1.discriminatedUnion("type", [
	z$1.object({
		...EventEnvelope,
		type: z$1.literal("run.created"),
		data: z$1.object({
			task_id: z$1.string(),
			num_iterations: PositiveInt,
			c_puct: z$1.number(),
			era_commit: z$1.string(),
			generator: z$1.string(),
			config_hash: z$1.string()
		})
	}),
	z$1.object({
		...EventEnvelope,
		type: z$1.literal("baseline.evaluated"),
		data: ScoredData
	}),
	z$1.object({
		...EventEnvelope,
		type: z$1.literal("iteration.started"),
		data: z$1.object({
			iteration: PositiveInt,
			parent_id: z$1.string(),
			num_nodes: PositiveInt,
			puct: z$1.array(PuctEntry)
		})
	}),
	z$1.object({
		...EventEnvelope,
		type: z$1.literal("candidate.generated"),
		data: z$1.object({
			candidate_id: z$1.string(),
			iteration: PositiveInt,
			parent_id: z$1.string(),
			hypothesis: z$1.string(),
			changes: z$1.array(z$1.string()),
			program_hash: z$1.string(),
			model: z$1.string(),
			usage: z$1.record(z$1.string(), z$1.number().int()),
			attempt: PositiveInt,
			raw_response_path: z$1.string().nullable()
		})
	}),
	z$1.object({
		...EventEnvelope,
		type: z$1.literal("attempt.started"),
		data: z$1.object({
			candidate_id: z$1.string(),
			attempt_id: z$1.string(),
			stage: z$1.enum(["execute", "evaluate"])
		})
	}),
	z$1.object({
		...EventEnvelope,
		type: z$1.literal("attempt.progress"),
		data: z$1.object({
			candidate_id: z$1.string(),
			attempt_id: z$1.string(),
			epoch: PositiveInt.nullable(),
			epochs: PositiveInt.nullable(),
			completed: z$1.number().nonnegative().nullable(),
			total: z$1.number().nonnegative().nullable(),
			metrics: z$1.record(z$1.string(), z$1.number()),
			message: z$1.string()
		})
	}),
	z$1.object({
		...EventEnvelope,
		type: z$1.literal("attempt.finished"),
		data: z$1.object({
			candidate_id: z$1.string(),
			attempt_id: z$1.string(),
			stage: z$1.enum(["execute", "evaluate"]),
			exit_code: z$1.number().int().nullable(),
			duration_sec: z$1.number().nonnegative()
		})
	}),
	z$1.object({
		...EventEnvelope,
		type: z$1.literal("candidate.evaluated"),
		data: ScoredData
	}),
	z$1.object({
		...EventEnvelope,
		type: z$1.literal("candidate.failed"),
		data: z$1.object({
			candidate_id: z$1.string(),
			iteration: PositiveInt,
			attempt_id: z$1.string().nullable(),
			stage: z$1.enum([
				"generate",
				"execute",
				"evaluate"
			]),
			parent_id: z$1.string().nullable(),
			reason: z$1.string(),
			log_path: z$1.string().nullable()
		})
	}),
	z$1.object({
		...EventEnvelope,
		type: z$1.literal("iteration.completed"),
		data: z$1.object({
			iteration: PositiveInt,
			candidate_id: z$1.string(),
			best_id: z$1.string(),
			best_value: z$1.number()
		})
	}),
	z$1.object({
		...EventEnvelope,
		type: z$1.literal("run.completed"),
		data: z$1.object({
			best_id: z$1.string(),
			best_value: z$1.number(),
			iterations_completed: NonNegativeInt
		})
	}),
	z$1.object({
		...EventEnvelope,
		type: z$1.literal("run.stopped"),
		data: z$1.object({
			reason: z$1.string(),
			by: z$1.enum(["user", "system"])
		})
	}),
	z$1.object({
		...EventEnvelope,
		type: z$1.literal("run.error"),
		data: z$1.object({
			message: z$1.string(),
			fatal: z$1.boolean()
		})
	})
]);
const GpuInfo = z$1.object({
	index: NonNegativeInt,
	name: z$1.string(),
	memory_total_mb: NonNegativeInt,
	memory_used_mb: NonNegativeInt.optional(),
	utilization_pct: NonNegativeInt.optional()
});
const HealthResponse = z$1.object({
	service: z$1.literal("era-runner"),
	version: z$1.string(),
	era_commit: z$1.string(),
	python: z$1.string(),
	tasks_dir: z$1.string(),
	runs_dir: z$1.string(),
	generator: z$1.string(),
	max_active_runs: NonNegativeInt,
	tasks: NonNegativeInt,
	gpus: z$1.array(GpuInfo),
	active_runs: NonNegativeInt,
	queued_runs: NonNegativeInt,
	hostname: z$1.string(),
	/** What the service can do beyond the plugin's own runs (e.g. 'entries'). Absent on an older
	* service: original-entry requests must not be sent to it. */
	capabilities: z$1.array(z$1.string()).optional(),
	upstream: z$1.object({
		commit: z$1.string(),
		root_tree: z$1.string(),
		state: z$1.enum([
			"verified",
			"mismatch",
			"verifying",
			"missing",
			"unknown"
		]),
		problems: z$1.array(z$1.string())
	}).optional()
});
/** A task definition as JSON; the service writes it as task.yaml (the browser never parses YAML). */
const TaskSpecJson = z$1.record(z$1.string(), z$1.unknown());
z$1.object({
	task_id: z$1.string(),
	files: z$1.record(z$1.string(), z$1.string()),
	spec: TaskSpecJson.optional(),
	/** True for a copy pushed from another target: the service keeps it out of the user root. */
	sync: z$1.boolean().optional()
});
const TaskImportResponse = z$1.object({
	task_id: z$1.string(),
	hash: z$1.string(),
	files: NonNegativeInt,
	ready: z$1.boolean(),
	blockers: z$1.array(z$1.string()),
	version: z$1.string().nullable()
});
z$1.object({
	task_id: z$1.string(),
	files: z$1.record(z$1.string(), z$1.string()),
	hash: z$1.string(),
	/** task.yaml parsed; absent when it does not load. */
	spec: TaskSpecJson.nullable().optional()
});
const TargetKind = z$1.enum([
	"local",
	"ssh",
	"url"
]);
const GuardLine = z$1.object({
	metric: z$1.string(),
	op: z$1.string(),
	value: z$1.number(),
	label: z$1.string(),
	locked: z$1.boolean()
});
z$1.object({
	id: z$1.string(),
	title: z$1.string(),
	summary: z$1.string(),
	primary_metric: z$1.string(),
	primary_label: z$1.string(),
	unit: z$1.string(),
	direction: Direction,
	ready: z$1.boolean(),
	blockers: z$1.array(z$1.string()),
	/** `builtin` (read-only, shipped with the app) or `user` (created in the dashboard). */
	source: z$1.string().optional(),
	/** Short git commit of the last save of a user task. */
	version: z$1.string().nullable().optional(),
	updated_at: z$1.string().nullable().optional(),
	schema_version: z$1.number().int().optional(),
	/** How a candidate runs and is scored: the v2 template and evaluator kind, or the v1 adapter ids. */
	template: z$1.string().optional(),
	evaluator: z$1.string().optional(),
	archived: z$1.boolean().optional(),
	editable: z$1.string().optional(),
	entry_point: z$1.string().optional(),
	default_iterations: PositiveInt.nullable(),
	/** Same-budget reference value of the primary metric, when the task declares one. */
	baseline: z$1.number().nullable(),
	guards: z$1.array(GuardLine)
});
const CreateRunRequest = z$1.object({
	task_id: z$1.string(),
	iterations: PositiveInt.optional(),
	label: z$1.string().optional(),
	env: z$1.record(z$1.string(), z$1.string()).optional()
});
const RunSummary = z$1.object({
	run_id: z$1.string(),
	task_id: z$1.string(),
	label: z$1.string(),
	state: RunState,
	created_at: z$1.string(),
	updated_at: z$1.string(),
	iterations: z$1.object({
		completed: NonNegativeInt,
		total: NonNegativeInt
	}).nullable().optional(),
	candidates: z$1.object({
		completed: NonNegativeInt,
		failed: NonNegativeInt,
		running: NonNegativeInt
	}).nullable().optional(),
	best: z$1.object({
		candidate_id: z$1.string(),
		iteration: NonNegativeInt,
		value: z$1.number(),
		guards_passed: z$1.boolean()
	}).nullable(),
	current: z$1.object({
		candidate_id: z$1.string(),
		iteration: PositiveInt,
		state: CandidateState,
		epoch: PositiveInt.nullable(),
		epochs: PositiveInt.nullable()
	}).nullable(),
	/** The baseline's primary value (the dashed line on the chart). */
	baseline_value: z$1.number().nullable(),
	/** The completed candidate with the best raw primary value, guard lines ignored. */
	highest: z$1.object({
		candidate_id: z$1.string(),
		iteration: NonNegativeInt,
		value: z$1.number().nullable(),
		guards_passed: z$1.boolean()
	}).nullable(),
	generator: z$1.string(),
	error: z$1.string().nullable(),
	source: z$1.enum(["plugin", "upstream"]).optional(),
	entry_id: z$1.string().nullable().optional(),
	exit_code: z$1.number().int().nullable().optional()
});
z$1.object({
	run_id: z$1.string(),
	events: z$1.array(EventDto),
	last_seq: NonNegativeInt,
	next_seq: PositiveInt.nullable()
});
z$1.object({
	runs: z$1.array(RunSummary),
	next: z$1.string().nullable()
});
const AttemptInfo = z$1.object({
	attempt_id: z$1.string(),
	exit_code: z$1.number().int().nullable(),
	duration_sec: z$1.number().nonnegative().nullable(),
	log_path: z$1.string().nullable()
});
const CandidateDetail = z$1.object({
	run_id: z$1.string(),
	candidate_id: z$1.string(),
	iteration: NonNegativeInt,
	parent_id: z$1.string().nullable(),
	state: CandidateState,
	hypothesis: z$1.string(),
	changes: z$1.array(z$1.string()),
	program: z$1.string(),
	/** File the candidate replaces in the run workspace (the task's `problem.editable[0]`). */
	program_path: z$1.string(),
	program_hash: z$1.string(),
	diff_vs_parent: z$1.string(),
	diff_vs_baseline: z$1.string(),
	metrics: z$1.record(z$1.string(), z$1.number()),
	primary_metric: z$1.string(),
	primary_value: z$1.number().nullable(),
	search_score: z$1.number().nullable(),
	guards: z$1.array(GuardVerdict),
	commit: z$1.string().nullable(),
	config: z$1.record(z$1.string(), z$1.unknown()),
	seed: NonNegativeInt.nullable(),
	attempts: z$1.array(AttemptInfo),
	artifacts: z$1.array(ArtifactRef),
	model: z$1.string(),
	cached: z$1.boolean(),
	/** Why a sentinel score was used (empty when the raw metric was used). */
	score_reason: z$1.string(),
	epoch: PositiveInt.nullable(),
	epochs: PositiveInt.nullable(),
	failure: z$1.object({
		stage: z$1.string(),
		reason: z$1.string()
	}).nullable(),
	/** The last lines of the execution log; the file itself is available through files.get. */
	log_tail: z$1.string(),
	started_at: z$1.string().nullable(),
	finished_at: z$1.string().nullable()
});
z$1.object({
	run_id: z$1.string(),
	a: CandidateDetail,
	b: CandidateDetail,
	metric_deltas: z$1.record(z$1.string(), z$1.number())
});
z$1.object({
	run_id: z$1.string(),
	path: z$1.string(),
	encoding: z$1.enum(["utf-8", "base64"]),
	content: z$1.string(),
	size_bytes: NonNegativeInt,
	truncated: z$1.boolean()
});
z$1.object({
	run_id: z$1.string(),
	accepted: z$1.boolean(),
	state: RunState
});
/** One value of a start request. The rules are the same in `StartEntryRequest` (pydantic) and
* both are tested against one sample file: `docs/contracts/entry-launch.samples.json`. */
const InputValue = z$1.union([
	z$1.string(),
	z$1.number(),
	z$1.boolean()
]);
const InputId = z$1.string().regex(/^[a-z][a-z0-9_]{0,39}$/);
const MAX_INPUTS = 64;
const MAX_TEXT_BYTES = 1048576;
/** UTF-8 bytes of a string (the unit both sides limit text by). */
function utf8Length(text) {
	return new TextEncoder().encode(text).length;
}
/** Characters, not UTF-16 units: "😀" is one character on both sides. */
function characterLength(text) {
	return Array.from(text).length;
}
function overlongInput(inputs) {
	if (typeof inputs !== "object" || inputs === null) return void 0;
	return Object.entries(inputs).find(([, value]) => typeof value === "string" && utf8Length(value) > MAX_TEXT_BYTES)?.[0];
}
const StartEntryRequest = z$1.strictObject({
	/** Keyed by the ids the entry declares. An id that is absent means "leave it to the entry's
	* default"; a value is passed on as given; '' is an explicit empty text. */
	inputs: z$1.record(InputId, InputValue).refine((inputs) => Object.keys(inputs).length <= MAX_INPUTS, {
		message: `at most ${MAX_INPUTS} inputs`,
		path: ["inputs"]
	}).refine((inputs) => overlongInput(inputs) === void 0, {
		path: ["inputs"],
		error: (issue) => `input ${JSON.stringify(overlongInput(issue.input) ?? "")} is longer than ${MAX_TEXT_BYTES} bytes`
	}).optional(),
	label: z$1.string().refine((label) => characterLength(label) <= 200, { message: "String should have at most 200 characters" }).optional(),
	/** Makes a retried request return the run it started instead of starting another. */
	request_id: z$1.string().regex(/^(?:[A-Za-z0-9][A-Za-z0-9._-]{7,79})?$/).optional()
});
const EntrySourceView = z$1.object({
	kind: z$1.string(),
	commit: z$1.string().optional(),
	label: z$1.string(),
	/** The upstream commit (short) or the digest of a project entry's own files. */
	version: z$1.string(),
	/** The registered files that are no longer what was registered. Absent from a service that
	* predates the field: nothing is then said to have changed. */
	changed: z$1.array(z$1.string()).optional()
});
const EntryLaunchView = z$1.object({
	cwd: z$1.string(),
	command: z$1.array(z$1.string()),
	platforms: z$1.array(z$1.string())
});
const EntryInputView = z$1.object({
	id: z$1.string(),
	label: z$1.string(),
	help: z$1.string(),
	type: z$1.enum([
		"int",
		"number",
		"text",
		"choice",
		"flag",
		"file"
	]),
	flag: z$1.string(),
	channel: z$1.enum([
		"argv",
		"stdin",
		"file"
	]),
	required: z$1.boolean(),
	/** A hint only: the entry's own default, never sent unless the user types it. */
	default: z$1.union([
		z$1.string(),
		z$1.number(),
		z$1.boolean()
	]).nullable().optional(),
	min: z$1.number().nullable(),
	max: z$1.number().nullable(),
	choices: z$1.array(z$1.string()),
	origin: z$1.string()
});
const EntryPromptView = z$1.object({
	/** 'builtin': the entry uses its own task text; argv / stdin / file: an input carries it. */
	channel: z$1.enum([
		"builtin",
		"argv",
		"stdin",
		"file",
		"none"
	]),
	input: z$1.string(),
	note: z$1.string()
});
const EntryCredentialView = z$1.object({
	kind: z$1.string(),
	label: z$1.string(),
	name: z$1.string(),
	path: z$1.string(),
	present: z$1.boolean().nullable()
});
const EntryDependencyView = z$1.object({
	kind: z$1.string(),
	label: z$1.string(),
	ok: z$1.boolean(),
	detail: z$1.string()
});
const EntryOutputsView = z$1.object({ root: z$1.string() });
const EntryArtifactView = z$1.object({
	id: z$1.string(),
	label: z$1.string(),
	paths: z$1.array(z$1.string())
});
const EntryMetricView = z$1.object({
	id: z$1.string(),
	label: z$1.string(),
	direction: Direction,
	unit: z$1.string()
});
const EntrySuccessView = z$1.object({
	exit_code: z$1.number().int(),
	files: z$1.array(z$1.string())
});
const EntrySummary = z$1.object({
	entry_id: z$1.string(),
	title: z$1.string(),
	summary: z$1.string(),
	kind: z$1.string(),
	launchable: z$1.boolean(),
	ready: z$1.boolean(),
	blockers: z$1.array(z$1.string()),
	/** 'builtin' (shipped with the plugin) or 'user' (written on the machine). */
	origin: z$1.string(),
	file: z$1.string(),
	source: EntrySourceView,
	root: z$1.string(),
	launch: EntryLaunchView.nullable(),
	/** The interpreter the command runs with when it uses the service's; '' when the command
	* names its own. */
	interpreter: z$1.string(),
	inputs: z$1.array(EntryInputView),
	prompt: EntryPromptView,
	credential: EntryCredentialView.nullable(),
	dependencies: z$1.array(EntryDependencyView),
	outputs: EntryOutputsView,
	artifacts: z$1.array(EntryArtifactView),
	metrics: z$1.array(EntryMetricView),
	success: EntrySuccessView,
	manual: z$1.string()
});
/** Why a descriptor — a file on the machine, or a draft — cannot be used. `file` is '' for a
* draft; `field` says where in the descriptor (`inputs.2.flag`, `files`, `root`, `entry`). */
const EntryProblem = z$1.object({
	file: z$1.string(),
	field: z$1.string(),
	message: z$1.string()
});
z$1.object({ problems: z$1.array(EntryProblem) });
/** One file of a project entry and the digest of its bytes as they are on the machine. */
const EntryFingerprint = z$1.object({
	path: z$1.string(),
	sha256: z$1.string(),
	size_bytes: NonNegativeInt
});
/** An entry of that id registered on the machine already. */
const EntryExisting = z$1.object({
	origin: z$1.string(),
	file: z$1.string(),
	title: z$1.string()
});
/** A descriptor as JSON. Its rules live in one place, the service's model: the host half passes it on. */
const EntryDescriptorJson = z$1.record(z$1.string(), z$1.unknown());
z$1.object({
	file: z$1.string(),
	descriptor: EntryDescriptorJson.nullable(),
	version: z$1.string(),
	fingerprints: z$1.array(EntryFingerprint),
	summary: EntrySummary.nullable(),
	existing: EntryExisting.nullable(),
	problems: z$1.array(EntryProblem)
});
/** Characters, not UTF-16 units: the unit the service limits a path by. */
function pathLength(text) {
	return Array.from(text).length;
}
/** Why `item` is not a file of a project as a registration names it (a relative path of clean
* parts). The same rule is `own_file_problem` in `api_models.py`; both are tested against
* `docs/contracts/entry-registration.samples.json`. */
function ownFileProblem(item) {
	const parts = item.split("/");
	if (item === "" || pathLength(item) > 500) return "a path of 1 to 500 characters";
	if (item.includes("\\") || item.includes(":")) return "a path with / between folders and no \":\"";
	if (parts.some((part) => part === "" || part === "." || part === "..")) return "a path inside the project folder, without \"..\" or an empty part";
}
/** The body of `POST /entries/preview` and `POST /entries/registration`: a descriptor draft and
* the launcher's own files whose digests become its version. The same rules as
* `EntryRegistrationRequest` (pydantic); both are tested against one sample file. */
const EntryRegistrationBody = z$1.strictObject({
	descriptor: EntryDescriptorJson.refine((value) => !Array.isArray(value), "the descriptor is a JSON object"),
	/** Left out: nothing is fingerprinted (the entry then has no version of its own). */
	files: z$1.array(z$1.string().superRefine((item, ctx) => {
		const problem = ownFileProblem(item);
		if (problem !== void 0) ctx.addIssue({
			code: "custom",
			message: `files must name ${problem}: ${JSON.stringify(item)}`
		});
	})).max(400).refine((files) => new Set(files).size === files.length, {
		message: "files names one file twice",
		path: ["files"]
	}).optional(),
	/** Write over an entry of the same id (one of the machine's own, or a built-in one it then
	* replaces in the listing). Without it an existing entry is refused. */
	replace: z$1.boolean().optional()
});
const InputRecord = z$1.object({
	/** 'omitted', 'explicit' or 'empty' for what the user sent; 'service' for a value filled in
	* by the service. */
	state: z$1.enum([
		"omitted",
		"explicit",
		"empty",
		"service"
	]),
	id: z$1.string(),
	/** The value as submitted. */
	value: InputValue.nullable(),
	/** What reached the entry (the argument, or where the bytes were put). */
	delivered: z$1.string(),
	/** Digest of the bytes the entry received. */
	sha256: z$1.string(),
	size_bytes: NonNegativeInt.nullable(),
	source_path: z$1.string()
});
const ProcessInfo = z$1.object({
	pid: NonNegativeInt.nullable(),
	create_time: z$1.number().nullable(),
	command: z$1.array(z$1.string()),
	cwd: z$1.string(),
	interpreter: z$1.string(),
	started_at: z$1.string().nullable(),
	finished_at: z$1.string().nullable(),
	exit_code: z$1.number().int().nullable()
});
const SourceCheck = z$1.object({
	ok: z$1.boolean().nullable(),
	commit: z$1.string(),
	root_tree: z$1.string(),
	entries: NonNegativeInt,
	mode_check: z$1.string(),
	problems: NonNegativeInt,
	report_path: z$1.string()
});
/** A file of the run. `path` is what `files.get` takes: relative to the run, with `results/…`
* standing for the entry's output folder when it lies outside the run. */
const UpstreamArtifact = z$1.object({
	path: z$1.string(),
	size_bytes: NonNegativeInt
});
const MetricSample = z$1.object({
	value: z$1.number(),
	file: z$1.string(),
	pointer: z$1.string(),
	sha256: z$1.string(),
	/** How `files.get` names the file; absent in the answer of a service that predates it. */
	path: z$1.string().optional()
});
/** A number read from the entry's own output files; every value names the file and the place
* it was read from. */
const MetricValue = z$1.object({
	id: z$1.string(),
	label: z$1.string(),
	direction: Direction,
	unit: z$1.string(),
	value: z$1.number().nullable(),
	values: z$1.array(MetricSample),
	problem: z$1.string()
});
z$1.object({
	run_id: z$1.string(),
	entry_id: z$1.string(),
	entry_title: z$1.string(),
	source: EntrySourceView,
	origin: z$1.string(),
	label: z$1.string(),
	state: RunState,
	created_at: z$1.string(),
	updated_at: z$1.string(),
	started_at: z$1.string().nullable(),
	finished_at: z$1.string().nullable(),
	exit_code: z$1.number().int().nullable(),
	error: z$1.string().nullable(),
	failure: z$1.string(),
	request_id: z$1.string(),
	inputs: z$1.array(InputRecord),
	/** The argv the entry was started with; a long or multi-line text is shown as its digest
	* (the text itself is in `inputs`). */
	command: z$1.array(z$1.string()),
	cwd: z$1.string(),
	work_dir: z$1.string(),
	output_dir: z$1.string(),
	/** The interpreter the command ran with when it used the service's; '' when the command
	* names its own. */
	interpreter: z$1.string(),
	credential: EntryCredentialView.nullable(),
	source_check: SourceCheck.nullable(),
	process: ProcessInfo,
	supervisor: ProcessInfo,
	log_path: z$1.string(),
	log_tail: z$1.string(),
	/** The last lines of the service's own log of the run; empty unless something went wrong on
	* this side (a supervisor that could not even start). */
	supervisor_log_tail: z$1.string(),
	artifacts: z$1.array(UpstreamArtifact),
	artifacts_truncated: z$1.boolean(),
	/** What the entry declared, by group, with the files each group matched. */
	artifact_groups: z$1.record(z$1.string(), z$1.array(z$1.string())),
	metrics: z$1.array(MetricValue)
});
const ErrorResponse = z$1.object({
	code: ErrorCode,
	message: z$1.string()
});
/** One execution target as the dashboard edits it. */
const TargetConfig = z$1.object({
	name: z$1.string().min(1).max(80),
	kind: z$1.enum([
		"local",
		"ssh",
		"url"
	]),
	/** Base URL of the ERA service as the HOST half reaches it (for ssh: the local tunnel port). */
	serviceUrl: z$1.string().min(1),
	sshHost: z$1.string(),
	remotePort: z$1.number().int().min(1).max(65535),
	localPort: z$1.number().int().min(1024).max(65535),
	sshArgs: z$1.array(z$1.string()),
	/** key (default): the user's ssh setup. password: answered through an askpass helper of the host. */
	auth: z$1.enum(["key", "password"]).optional(),
	/** The password itself; only ever sent by the browser to store it, never sent back. */
	password: z$1.string().max(4096).optional(),
	/** Whether a typed password is kept in the settings file (default) or only for this session. */
	savePassword: z$1.boolean().optional(),
	pythonBin: z$1.string(),
	tasksDir: z$1.string(),
	userTasksDir: z$1.string(),
	runsDir: z$1.string(),
	logDir: z$1.string()
});
/** Where child programs come from, and (for a model) which one. */
const GeneratorSettings = z$1.object({
	kind: z$1.enum(["openai", "scripted"]),
	model: z$1.string(),
	baseUrl: z$1.string(),
	/** Name of the environment variable that holds the API key. */
	apiKeyEnv: z$1.string().min(1),
	/** The key itself when the user chose to store it in the settings file (never shown again). */
	apiKey: z$1.string(),
	temperature: z$1.number().min(0).max(2),
	scriptedPrograms: z$1.string()
});
const EraSettings = z$1.object({
	pollMs: z$1.number().int().min(500).max(6e4),
	tokenEnv: z$1.string(),
	toolsEnabled: z$1.boolean(),
	defaultTarget: z$1.string(),
	generator: GeneratorSettings,
	targets: z$1.array(TargetConfig).max(32)
});
/** A full target definition for "test this before saving it" and for deployment. */
const TargetDraft = TargetConfig;
/** The same, for looking up folders: "this machine" is a draft with no name. */
const FolderTargetDraft = TargetConfig.extend({ name: z$1.string().max(80) });
z$1.object({
	/** The ssh login itself worked in batch mode (no password prompt). */
	sshOk: z$1.boolean(),
	sshDetail: z$1.string(),
	/** The ERA service answered its health check on the target. */
	serviceOk: z$1.boolean(),
	health: HealthResponse.nullable(),
	versionMatches: z$1.boolean().nullable(),
	messages: z$1.array(z$1.string()),
	/** The server's host key when it was met for the first time (not trusted until the user says so). */
	hostKey: z$1.object({
		line: z$1.string(),
		fingerprint: z$1.string()
	}).nullable().optional()
});
z$1.object({ jobId: z$1.string() });
/** A deploy as the host remembers it, across restarts of its own: the job is gone with the
* process, the record of it is not. */
const DeployJobInfo = z$1.object({
	jobId: z$1.string(),
	/** The machine the service was deployed to. */
	target: z$1.string(),
	startedAt: z$1.number(),
	done: z$1.boolean(),
	ok: z$1.boolean().nullable(),
	/** Whether the server had a service when the deploy began. */
	hadService: z$1.boolean(),
	/** The host was restarted while the deploy went: how it ended is not known here, and the
	* server's service is asked what is true now. */
	interrupted: z$1.boolean()
});
z$1.object({
	lines: z$1.array(z$1.string()),
	done: z$1.boolean(),
	ok: z$1.boolean().nullable(),
	exitCode: z$1.number().int().nullable(),
	/** Cursor for the next poll. */
	until: z$1.number().int().nonnegative(),
	/** The machine the deploy went to, and whether a restart of the host cut it short. */
	target: z$1.string().optional(),
	hadService: z$1.boolean().optional(),
	interrupted: z$1.boolean().optional()
});
z$1.object({
	ok: z$1.boolean(),
	latencyMs: z$1.number().int().nonnegative(),
	message: z$1.string()
});
z$1.object({
	result: TaskImportResponse,
	synced: z$1.array(z$1.object({
		target: z$1.string(),
		ok: z$1.boolean(),
		error: z$1.string().nullable()
	}))
});
z$1.object({
	target: z$1.string(),
	ok: z$1.boolean(),
	error: z$1.string().nullable(),
	/** What the machine holds once it took the task; null when it did not. */
	result: TaskImportResponse.nullable()
});
/** One target as the host manages it: the config facts plus what it last learned about the service. */
const TargetStatus = z$1.object({
	name: z$1.string(),
	kind: TargetKind,
	online: z$1.boolean(),
	/** The last connection problem, if any (shown in the server list). */
	detail: z$1.string().nullable()
}).extend({ health: HealthResponse.nullable() });
z$1.object({
	tasksDir: z$1.string(),
	userTasksDir: z$1.string(),
	syncedTasksDir: z$1.string(),
	runsDir: z$1.string(),
	logDir: z$1.string(),
	/** Where this machine's own entry descriptors are read from (the projects page says so). */
	entriesDir: z$1.string().optional()
});
const FsEntry = z$1.object({
	name: z$1.string(),
	path: z$1.string(),
	kind: z$1.enum(["dir", "file"]),
	size: NonNegativeInt.nullable().optional()
});
z$1.object({
	path: z$1.string(),
	parent: z$1.string().nullable(),
	home: z$1.string(),
	entries: z$1.array(FsEntry),
	truncated: z$1.boolean().default(false)
});
/** What the browser half may see of a target: whether a password is held, never the password. */
const TargetView = TargetConfig.extend({
	password: z$1.never().optional(),
	hasPassword: z$1.boolean().optional()
});
z$1.object({
	pollMs: z$1.number().int().positive(),
	defaultTarget: z$1.string().nullable(),
	targets: z$1.array(TargetStatus),
	/** The deploys the host remembers (finished, failed, or cut short by a restart of it). */
	deploys: z$1.array(DeployJobInfo).optional()
});
EraSettings.extend({
	generator: GeneratorSettings.extend({ apiKey: z$1.never().optional() }),
	targets: z$1.array(TargetView),
	apiKeyStored: z$1.boolean(),
	apiKeyFromEnv: z$1.boolean()
});
/** Route prefix the host half registers on the DSH web server (same as the service's own prefix). */
const ERA_API_PREFIX = "/era/api";
const ERA_METHODS = [
	"client.config",
	"settings.get",
	"settings.update",
	"targets.defaults",
	"targets.trust",
	"fs.list",
	"fs.mkdir",
	"health",
	"targets.test",
	"targets.deploy",
	"targets.log",
	"model.test",
	"tasks.list",
	"tasks.save",
	"tasks.files",
	"tasks.delete",
	"tasks.validate",
	"runs.create",
	"runs.list",
	"runs.get",
	"runs.events",
	"candidates.get",
	"candidates.compare",
	"files.get",
	"runs.stop",
	"entries.list",
	"entries.start",
	"runs.upstream",
	"entries.preview",
	"entries.register",
	"entries.refresh",
	"entries.problems",
	"runs.page",
	"tasks.sync"
];
const RunId = z$1.string().min(1).max(200).regex(/^[A-Za-z0-9._-]+$/);
const CandidateId = z$1.string().min(1).max(80);
const TargetName = z$1.string().min(1).max(80);
const TaskId = z$1.string().min(1).max(80);
const EntryId = z$1.string().min(1).max(80).regex(/^[a-z0-9][a-z0-9.-]*$/);
const BundleFiles = z$1.record(z$1.string().min(1).max(500), z$1.string());
/** A settings patch: only the fields present are changed (nested objects are replaced whole). */
const SettingsPatch = z$1.object({
	pollMs: z$1.number().int().min(500).max(6e4).optional(),
	tokenEnv: z$1.string().optional(),
	toolsEnabled: z$1.boolean().optional(),
	defaultTarget: z$1.string().optional(),
	generator: GeneratorSettings.partial().optional(),
	targets: z$1.array(TargetConfig).max(32).optional()
});
/**
* `params` of each host-route method, validated on the host before anything reaches the service.
* Every service-backed method carries an optional `target`: the execution target the call goes to
* (omitted = the default target).
*/
const EraParamSchemas = {
	"client.config": z$1.strictObject({}),
	"settings.get": z$1.strictObject({}),
	"settings.update": z$1.strictObject({
		patch: SettingsPatch,
		apiKey: z$1.string().max(4096).optional(),
		passwords: z$1.record(z$1.string(), z$1.string().max(4096)).optional()
	}),
	"targets.defaults": z$1.strictObject({ target: FolderTargetDraft }),
	"targets.trust": z$1.strictObject({
		host: z$1.string().min(1),
		port: z$1.number().int().min(1).max(65535).optional(),
		key: z$1.string().min(1)
	}),
	"fs.list": z$1.strictObject({
		target: TargetName.optional(),
		draft: FolderTargetDraft.optional(),
		path: z$1.string().min(1).max(4096),
		files: z$1.boolean().optional()
	}),
	"fs.mkdir": z$1.strictObject({
		target: TargetName.optional(),
		draft: FolderTargetDraft.optional(),
		path: z$1.string().min(1).max(4096)
	}),
	health: z$1.strictObject({ target: TargetName.optional() }),
	"targets.test": z$1.strictObject({ target: TargetDraft }),
	"targets.deploy": z$1.strictObject({ target: TargetDraft }),
	"targets.log": z$1.strictObject({
		jobId: z$1.string(),
		since: z$1.number().int().nonnegative().optional()
	}),
	"model.test": z$1.strictObject({
		model: z$1.string().min(1),
		baseUrl: z$1.string().min(1),
		apiKeyEnv: z$1.string().min(1),
		apiKey: z$1.string().max(4096).optional()
	}),
	"tasks.list": z$1.strictObject({ target: TargetName.optional() }),
	"tasks.save": z$1.strictObject({
		taskId: TaskId,
		files: BundleFiles,
		spec: TaskSpecJson.optional()
	}),
	"tasks.files": z$1.strictObject({
		taskId: TaskId,
		target: TargetName.optional()
	}),
	"tasks.delete": z$1.strictObject({ taskId: TaskId }),
	"tasks.validate": z$1.strictObject({
		taskId: TaskId,
		target: TargetName.optional()
	}),
	"runs.create": z$1.strictObject({
		body: CreateRunRequest,
		target: TargetName.optional()
	}),
	"runs.list": z$1.strictObject({ target: TargetName.optional() }),
	"runs.get": z$1.strictObject({
		runId: RunId,
		target: TargetName.optional()
	}),
	"runs.events": z$1.strictObject({
		runId: RunId,
		since: z$1.number().int().nonnegative().optional(),
		limit: z$1.number().int().min(1).max(5e3).optional(),
		target: TargetName.optional()
	}),
	"candidates.get": z$1.strictObject({
		runId: RunId,
		candidateId: CandidateId,
		target: TargetName.optional()
	}),
	"candidates.compare": z$1.strictObject({
		runId: RunId,
		a: CandidateId,
		b: CandidateId,
		target: TargetName.optional()
	}),
	"files.get": z$1.strictObject({
		runId: RunId,
		path: z$1.string().min(1).max(1e3),
		maxBytes: z$1.number().int().min(1).max(8388608).optional(),
		target: TargetName.optional()
	}),
	"runs.stop": z$1.strictObject({
		runId: RunId,
		target: TargetName.optional()
	}),
	"entries.list": z$1.strictObject({ target: TargetName.optional() }),
	"entries.start": z$1.strictObject({
		entryId: EntryId,
		body: StartEntryRequest,
		target: TargetName.optional()
	}),
	"runs.upstream": z$1.strictObject({
		runId: RunId,
		target: TargetName.optional()
	}),
	"entries.preview": z$1.strictObject({
		body: EntryRegistrationBody,
		target: TargetName.optional()
	}),
	"entries.register": z$1.strictObject({
		body: EntryRegistrationBody,
		target: TargetName.optional()
	}),
	"entries.refresh": z$1.strictObject({
		entryId: EntryId,
		target: TargetName.optional()
	}),
	"entries.problems": z$1.strictObject({ target: TargetName.optional() }),
	"runs.page": z$1.strictObject({
		limit: z$1.number().int().min(1).max(200).optional(),
		/** The id of the last run of the page before. */
		before: z$1.string().min(1).max(200).optional(),
		query: z$1.string().max(200).optional(),
		state: RunState.optional(),
		target: TargetName.optional()
	}),
	"tasks.sync": z$1.strictObject({
		taskId: TaskId,
		target: TargetName
	})
};
/** Request body; the method itself is the last path segment. */
const EraRequestBody = z$1.object({ params: z$1.record(z$1.string(), z$1.unknown()) });
const FileStreamQuery = z$1.strictObject({
	target: TargetName.optional(),
	runId: RunId,
	path: z$1.string().min(1).max(1e3)
});
z$1.union([z$1.object({
	ok: z$1.literal(true),
	value: z$1.unknown()
}), z$1.object({
	ok: z$1.literal(false),
	error: ErrorResponse
})]);
// src/era-client.ts
/** Path prefix of every route of the era-runner service. */
const SERVICE_PREFIX = "/era/api";
var EraClientError = class extends Error {
	code;
	status;
	constructor(code, message, status) {
		super(message);
		this.code = code;
		this.status = status;
		this.name = "EraClientError";
	}
};
const encode = encodeURIComponent;
function describe$1(error) {
	return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}
var EraClient = class {
	baseUrl;
	token;
	timeoutMs;
	fetchImpl;
	constructor(options) {
		this.baseUrl = options.baseUrl.replace(/\/+$/, "");
		this.token = options.token || void 0;
		this.timeoutMs = options.timeoutMs ?? 1e4;
		this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
	}
	health() {
		return this.get("/health");
	}
	importTask(body) {
		return this.post("/tasks/import", body);
	}
	/** One task as a bundle (its text files, data included), for editing and for syncing. */
	taskFiles(taskId) {
		return this.get(`/tasks/${encode(taskId)}/files`);
	}
	deleteTask(taskId) {
		return this.delete(`/tasks/${encode(taskId)}`);
	}
	/** A baseline-only run: the task must be executable on this target before a search starts. */
	validateTask(taskId, body) {
		return this.post(`/tasks/${encode(taskId)}/validate`, body);
	}
	fsList(path, files = false) {
		const query = new URLSearchParams({
			path,
			files: files ? "1" : "0"
		});
		return this.get(`/fs?${query}`);
	}
	fsMkdir(path) {
		return this.post("/fs/mkdir", { path });
	}
	listTasks() {
		return this.get("/tasks");
	}
	createRun(body) {
		return this.post("/runs", body);
	}
	listRuns() {
		return this.get("/runs");
	}
	/** One page of a runs, newest first. Only a service that lists "runs-page" in /health
	* `capabilities` has the route; an older one is read whole, by `listRuns`. */
	pageRuns(query = {}) {
		const params = new URLSearchParams();
		for (const [name, value] of Object.entries(query)) if (value !== void 0 && value !== "") params.set(name, String(value));
		const search = params.toString();
		return this.get(`/runs/page${search === "" ? "" : `?${search}`}`);
	}
	getRun(runId) {
		return this.get(`/runs/${encode(runId)}`);
	}
	getEvents(runId, since = 0, limit = 500) {
		const query = new URLSearchParams({
			since: String(since),
			limit: String(limit)
		});
		return this.get(`/runs/${encode(runId)}/events?${query}`);
	}
	getCandidate(runId, candidateId) {
		return this.get(`/runs/${encode(runId)}/candidates/${encode(candidateId)}`);
	}
	compare(runId, a, b) {
		const query = new URLSearchParams({
			a,
			b
		});
		return this.get(`/runs/${encode(runId)}/compare?${query}`);
	}
	getFile(runId, path, maxBytes) {
		const query = new URLSearchParams({ path });
		if (maxBytes !== void 0) query.set("max_bytes", String(maxBytes));
		return this.get(`/runs/${encode(runId)}/files?${query}`);
	}
	stopRun(runId) {
		return this.post(`/runs/${encode(runId)}/stop`);
	}
	/** The entries the service knows, each with what is true of it on its machine right now. */
	listEntries() {
		return this.get("/entries");
	}
	/** Starts an original entry. The body travels as given: the entry decides its prompt, model,
	* budget and guard lines itself, so nothing of the plugin's settings is added here. */
	startEntry(entryId, body) {
		return this.post(`/entries/${encode(entryId)}/start`, body);
	}
	/** An original-entry run: what was submitted, how it was started and what it produced. */
	upstreamRun(runId) {
		return this.get(`/runs/${encode(runId)}/upstream`);
	}
	/** What a registration comes to on this machine; nothing is written. */
	previewEntry(body) {
		return this.post("/entries/preview", body);
	}
	/** Writes the descriptor into the folder of the machine's own descriptors, and says how the
	* machine lists the entry from then on. */
	registerEntry(body) {
		return this.post("/entries/registration", body);
	}
	/** Records the version of the machine's own entry as its files are now (the same files, read again). */
	refreshEntry(entryId) {
		return this.post(`/entries/${encode(entryId)}/refresh`);
	}
	/** The descriptor files of the machine that did not load, each with its file, field and reason. */
	entryProblems() {
		return this.get("/entries/problems");
	}
	/**
	* A file of a run as the service sends it: the answer itself — its status, its headers and a
	* body that streams, so a file of any size goes out without being held. The status is the
	* caller's to read: a refusal is the service's own JSON. Only a service that lists
	* "file-stream" has the route. No timeout of its own: `signal` is the caller's.
	*/
	async streamFile(runId, path, signal) {
		const headers = { accept: "application/octet-stream" };
		if (this.token !== void 0) headers.authorization = `Bearer ${this.token}`;
		try {
			return await this.fetchImpl(`${this.baseUrl}${SERVICE_PREFIX}/runs/${encode(runId)}/file?${new URLSearchParams({ path })}`, {
				method: "GET",
				headers,
				signal
			});
		} catch (error) {
			throw new EraClientError("unreachable", `ERA service unreachable at ${this.baseUrl}: ${describe$1(error)}`);
		}
	}
	get(path) {
		return this.request("GET", path);
	}
	post(path, body) {
		return this.request("POST", path, body);
	}
	delete(path) {
		return this.request("DELETE", path);
	}
	async request(method, path, body) {
		const headers = { accept: "application/json" };
		if (this.token !== void 0) headers.authorization = `Bearer ${this.token}`;
		if (body !== void 0) headers["content-type"] = "application/json";
		let response;
		try {
			response = await this.fetchImpl(`${this.baseUrl}${SERVICE_PREFIX}${path}`, {
				method,
				headers,
				body: body === void 0 ? void 0 : JSON.stringify(body),
				signal: AbortSignal.timeout(this.timeoutMs)
			});
		} catch (error) {
			throw new EraClientError("unreachable", `ERA service unreachable at ${this.baseUrl}: ${describe$1(error)}`);
		}
		if (!response.ok) {
			const errorBody = ErrorResponse.safeParse(await response.json().catch(() => null));
			if (errorBody.success) throw new EraClientError(errorBody.data.code, errorBody.data.message, response.status);
			throw new EraClientError("internal", `ERA service answered ${response.status} ${response.statusText}`, response.status);
		}
		return await response.json();
	}
};
// src/ssh.ts
/**
* Reaching a server over ssh, from the host half of the plugin.
*
* Two ways to authenticate. `key` is the user's own ssh setup (agent, ~/.ssh/config, keys) and
* runs in batch mode: a server that asks for a password fails fast with a readable reason.
* `password` is answered through an askpass helper — a tiny script the host writes beside its
* settings, which prints an environment variable. OpenSSH calls it instead of prompting on a
* terminal (SSH_ASKPASS_REQUIRE=force); the password lives only in the environment of that one
* ssh process, never in a file or on a command line.
*
* First contact with a server: ssh refuses an unknown host key. `scanHostKey` fetches the key so
* the dashboard can show its fingerprint; `trustHostKey` records it in a known_hosts file of the
* plugin's own, which every ssh started here reads next to the user's.
*/
const BASE = [
	"-o",
	"ConnectTimeout=10",
	"-o",
	"LogLevel=ERROR"
];
function quoteRemote(text) {
	return `'${text.split("'").join("'\\''")}'`;
}
/** A path as one shell word on the server; `~` means the login user's home there. */
function remotePathArg(raw) {
	const text = raw.trim();
	if (text === "~" || text === "~/") return "\"$HOME\"";
	if (text.startsWith("~/")) return `"$HOME"/${quoteRemote(text.slice(2))}`;
	return quoteRemote(text);
}
/** The askpass helper for this platform, written once; it contains no secret. */
function askpassHelper(dataHome) {
	const folder = join(dataHome, "askpass");
	const windows = process.platform === "win32";
	const file = join(folder, windows ? "askpass.cmd" : "askpass.sh");
	if (!existsSync(file)) {
		mkdirSync(folder, { recursive: true });
		writeFileSync(file, windows ? "@echo off\r\necho %ERA_SSH_PASSWORD%\r\n" : "#!/bin/sh\nprintf '%s\\n' \"$ERA_SSH_PASSWORD\"\n", {
			encoding: "utf8",
			mode: 448
		});
	}
	return file;
}
/** The known_hosts file of the plugin (`<data home>/known_hosts`), when there is one. */
function pluginKnownHosts(dataHome) {
	const file = join(dataHome, "known_hosts");
	return existsSync(file) ? file : void 0;
}
function userKnownHosts() {
	const file = join(homedir(), ".ssh", "known_hosts");
	return existsSync(file) ? file : void 0;
}
/** ssh options and environment for one target: batch mode for keys, askpass for passwords. */
function sshInvocation(target, home) {
	const password = target.auth === "password";
	const args = [
		...BASE,
		...password ? [
			"-o",
			"NumberOfPasswordPrompts=1",
			"-o",
			"PreferredAuthentications=keyboard-interactive,password"
		] : ["-o", "BatchMode=yes"],
		...target.sshArgs ?? []
	];
	const known = [userKnownHosts(), pluginKnownHosts(home.dataHome)].filter((part) => part !== void 0);
	if (known.length > 1) args.unshift("-o", `UserKnownHostsFile=${known.join(" ")}`);
	const env = { ...process.env };
	if (password) {
		if (!target.password) throw new Error("password authentication was chosen but no password is available for this server");
		env.SSH_ASKPASS = askpassHelper(home.dataHome);
		env.SSH_ASKPASS_REQUIRE = "force";
		env.DISPLAY = env.DISPLAY ?? ":0";
		env.ERA_SSH_PASSWORD = target.password;
	}
	return {
		args,
		env
	};
}
/** `ssh <target> <remote command>`, optionally feeding `input` to its stdin. */
function runSsh(target, remote, input, timeoutMs = 12e4, onOutput) {
	return new Promise((resolve, reject) => {
		const { args, env } = sshInvocation(target, target);
		const child = spawn("ssh", [
			...args,
			target.sshHost,
			remote
		], {
			windowsHide: true,
			env,
			stdio: [
				"pipe",
				"pipe",
				"pipe"
			]
		});
		let stdout = "";
		let stderr = "";
		let settled = false;
		const timer = setTimeout(() => {
			child.kill();
			if (!settled) {
				settled = true;
				reject(/* @__PURE__ */ new Error(`ssh ${target.sshHost}: timed out after ${Math.round(timeoutMs / 1e3)}s`));
			}
		}, timeoutMs);
		child.stdout.setEncoding("utf8");
		child.stderr.setEncoding("utf8");
		child.stdout.on("data", (chunk) => {
			stdout += chunk;
			onOutput?.(chunk);
		});
		child.stderr.on("data", (chunk) => {
			stderr += chunk;
			onOutput?.(chunk);
		});
		child.on("error", (error) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			reject(/* @__PURE__ */ new Error(`cannot run ssh (${error.message}); is an OpenSSH client installed and on PATH?`));
		});
		child.on("close", (code) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			resolve({
				code: code ?? -1,
				stdout,
				stderr
			});
		});
		if (input !== void 0 && !Buffer.isBuffer(input)) pipeline(input, child.stdin, (error) => {
			if (!error || settled || error.code === "EPIPE") return;
			settled = true;
			clearTimeout(timer);
			child.kill();
			reject(error);
		});
		else if (input !== void 0) {
			child.stdin.on("error", () => {});
			child.stdin.end(input);
		} else child.stdin.end();
	});
}
/** Whether `target` can be logged into right now, and if not, which of the three usual reasons it is. */
async function probeLogin(target) {
	if (target.auth === "password" && !target.password) return {
		ok: false,
		reason: "denied",
		detail: "no password is available for this server: type it in the form"
	};
	try {
		const result = await runSsh(target, "true", void 0, 25e3);
		if (result.code === 0) return { ok: true };
		const text = `${result.stderr.trim()} ${result.stdout.trim()}`.trim();
		if (/host key verification failed|host key for .* has changed|REMOTE HOST IDENTIFICATION HAS CHANGED/i.test(text)) return {
			ok: false,
			reason: "host-key",
			detail: text
		};
		if (/permission denied|password|authentication failed|too many authentication failures/i.test(text)) return {
			ok: false,
			reason: "denied",
			detail: text || (target.auth === "password" ? "the server refused the password" : "the server refused the key: put this machine's public key in the server's authorized_keys, or switch to password authentication")
		};
		return {
			ok: false,
			reason: "other",
			detail: text || `ssh exited with code ${result.code}`
		};
	} catch (error) {
		return {
			ok: false,
			reason: "other",
			detail: error instanceof Error ? error.message : String(error)
		};
	}
}
/** The fingerprint of a public key line, the way `ssh-keygen -l` prints it.
*  Accepts `keytype key` or a whole known_hosts line (`host keytype key`). */
function fingerprintOf(line) {
	const parts = line.trim().split(/\s+/);
	const [type = "", key = ""] = parts.length >= 3 ? parts.slice(1, 3) : parts;
	const blob = Buffer.from(key, "base64");
	return `SHA256:${createHash("sha256").update(blob).digest("base64").replace(/=+$/, "")} ${type}`.trim();
}
/** The value of a `-o Name=value` (or `Name=value`) option in a target's extra ssh arguments. */
function sshOption(args, name) {
	const wanted = name.toLowerCase();
	for (let index = 0; index < (args?.length ?? 0); index += 1) {
		const arg = args?.[index] ?? "";
		if (arg === "-o" && index + 1 < (args?.length ?? 0)) {
			const [key = "", ...rest] = (args?.[index + 1] ?? "").split("=");
			if (key.toLowerCase() === wanted) return rest.join("=") || void 0;
		} else if (arg.startsWith("-o") && arg.length > 2) {
			const [key = "", ...rest] = arg.slice(2).split("=");
			if (key.toLowerCase() === wanted) return rest.join("=") || void 0;
		} else if (arg.startsWith(`${name}=`) && arg.toLowerCase().startsWith(`${name.toLowerCase()}=`)) return arg.slice(name.length + 1) || void 0;
	}
}
/**
* Asks the server for its public host keys (first contact: nothing is trusted yet).
* The extra ssh options are honoured the way ssh does: `HostName` says which machine to ask,
* `HostKeyAlias` says under which name its key is recorded.
*/
function scanHostKey(host, port, sshArgs) {
	const machine = sshOption(sshArgs, "HostName") ?? host.split("@").at(-1) ?? host;
	const alias = sshOption(sshArgs, "HostKeyAlias");
	const scanPort = port !== void 0 ? String(port) : sshOption(sshArgs, "Port");
	const numeric = scanPort !== void 0 && /^\d+$/.test(scanPort) ? Number(scanPort) : void 0;
	const done = spawnSync("ssh-keyscan", [
		"-T",
		"10",
		"-t",
		"ed25519,ecdsa,rsa",
		...numeric === void 0 ? [] : ["-p", String(numeric)],
		machine
	], {
		encoding: "utf8",
		timeout: 4e4,
		windowsHide: true
	});
	if (done.error !== void 0 || done.status !== 0) return void 0;
	const line = done.stdout.split(/\r?\n/).map((text) => text.trim()).find((text) => text !== "" && !text.startsWith("#"));
	if (line === void 0) return void 0;
	const [scanned, ...rest] = line.split(/\s+/);
	return {
		line: alias === void 0 ? line : [alias, ...rest].join(" "),
		fingerprint: fingerprintOf(line),
		host: alias ?? scanned ?? machine
	};
}
/** Records a host key the user decided to trust, in the plugin's known_hosts file. */
function trustHostKey(dataHome, key) {
	mkdirSync(dataHome, { recursive: true });
	appendFileSync(join(dataHome, "known_hosts"), `${key.line}\n`, {
		encoding: "utf8",
		mode: 384
	});
}
const REMOTE_MAX_ENTRIES = 5e3;
/** One folder of the server, with a portable shell loop (names only). */
async function listRemoteFolder(target, raw, files = false) {
	const result = await runSsh(target, `cd -- ${remotePathArg(raw)} || exit 3; printf 'ERA_PATH=%s\\nERA_HOME=%s\\n' "$(pwd)" "$HOME"; for f in .* *; do if [ "\$f" = . ] || [ "\$f" = .. ]; then continue; fi; [ -e "\$f" ] || [ -L "\$f" ] || continue; if [ -d "$f" ]; then printf 'd\\t%s\\n' "$f"; elif [ -f "$f" ]; then printf 'f\\t%s\\n' "$f"; fi; done; true`, void 0, 3e4);
	if (result.code !== 0) {
		const text = (result.stderr.trim() || result.stdout.trim() || `exit ${result.code}`).split("\n")[0] ?? "";
		const error = new Error(text);
		error.code = /no such file or directory|not a directory/i.test(text) ? "not-found" : /permission denied/i.test(text) ? "forbidden" : "unreachable";
		throw error;
	}
	const lines = result.stdout.split(/\r?\n/);
	const path = lines.find((line) => line.startsWith("ERA_PATH="))?.slice(9) ?? raw;
	const home = lines.find((line) => line.startsWith("ERA_HOME="))?.slice(9) ?? "";
	const entries = [];
	let truncated = false;
	for (const line of lines) {
		const match = /^([df])\t(.*)$/.exec(line);
		if (match === null) continue;
		const marker = match[1] ?? "";
		const name = match[2] ?? "";
		if (name === "." || name === "..") continue;
		if (entries.length >= REMOTE_MAX_ENTRIES) {
			truncated = true;
			break;
		}
		if (!files && marker === "f") continue;
		entries.push({
			name,
			path: joinPosix(path, name),
			kind: marker === "d" ? "dir" : "file",
			size: null
		});
	}
	return {
		path,
		parent: path.includes("/") && path !== "/" ? path.slice(0, Math.max(path.lastIndexOf("/"), 1)) : null,
		home,
		entries: sortEntries(entries),
		truncated
	};
}
/** Creates a folder on the server (with whatever parents it needs). */
async function makeRemoteFolder(target, raw) {
	const result = await runSsh(target, `mkdir -p -- ${remotePathArg(raw)} && cd -- ${remotePathArg(raw)} && pwd`, void 0, 3e4);
	if (result.code !== 0) {
		const text = (result.stderr.trim() || `exit ${result.code}`).split("\n")[0] ?? "";
		const error = new Error(text);
		error.code = /permission denied|read-only/i.test(text) ? "forbidden" : "bad-request";
		throw error;
	}
	return result.stdout.trim().split(/\r?\n/).at(-1) ?? raw;
}
function joinPosix(folder, name) {
	return folder.endsWith("/") ? `${folder}${name}` : `${folder}/${name}`;
}
function sortEntries(entries) {
	return [...entries].sort((a, b) => Number(a.kind !== "dir") - Number(b.kind !== "dir") || Number(a.name.startsWith(".")) - Number(b.name.startsWith(".")) || a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
}
/** A loopback port nobody is listening on right now (for a short-lived probe tunnel). */
function freeLoopbackPort() {
	return new Promise((resolve, reject) => {
		const server = createServer();
		server.unref();
		server.on("error", reject);
		server.listen(0, "127.0.0.1", () => {
			const address = server.address();
			const port = typeof address === "object" && address !== null ? address.port : 0;
			server.close(() => port > 0 ? resolve(port) : reject(/* @__PURE__ */ new Error("no free loopback port")));
		});
	});
}
// src/tunnels.ts
/**
* SSH tunnel to one remote execution target.
*
* The service on the target listens on its loopback only; the tunnel is the only path to it:
*   ssh -N -o BatchMode=yes -o ExitOnForwardFailure=yes -L 127.0.0.1:<local>:127.0.0.1:<remote> <host>
* (a target with password authentication drops BatchMode and answers through the askpass helper,
* see ssh.ts).
*
* The tunnel dies with the plugin (an effect disposer). A tunnel that exits on its own is
* restarted with a backoff, because network drops are routine; the search on the target is a
* separate process and does not care.
*/
const RETRY_DELAYS_MS = [
	1e3,
	2e3,
	4e3,
	8e3,
	15e3
];
const RETRY_CAP_MS = 3e4;
var SshTunnel = class {
	options;
	home;
	child;
	state = "stopped";
	retryTimer;
	attempt = 0;
	stoppedByUs = false;
	constructor(options, home) {
		this.options = options;
		this.home = home;
	}
	getState() {
		return this.state;
	}
	/** The ssh command line, exposed for tests and for the settings card. */
	commandLine() {
		return [
			"ssh",
			"-N",
			...sshInvocation(this.options, this.home).args,
			"-o",
			"ExitOnForwardFailure=yes",
			"-o",
			"ServerAliveInterval=15",
			"-o",
			"ServerAliveCountMax=3",
			"-L",
			`127.0.0.1:${this.options.localPort}:127.0.0.1:${this.options.remotePort ?? 18765}`,
			this.options.sshHost
		];
	}
	start() {
		if (this.child !== void 0) return;
		this.stoppedByUs = false;
		this.spawn();
	}
	stop() {
		this.stoppedByUs = true;
		if (this.retryTimer !== void 0) {
			clearTimeout(this.retryTimer);
			this.retryTimer = void 0;
		}
		const child = this.child;
		this.child = void 0;
		if (child !== void 0) {
			this.setState("stopped");
			child.kill();
		} else this.setState("stopped");
	}
	setState(state, message) {
		this.state = state;
		this.options.onState?.(state, message);
	}
	spawn() {
		const [command = "ssh", ...args] = this.commandLine();
		let env;
		try {
			env = sshInvocation(this.options, this.home).env;
		} catch (error) {
			this.setState("error", error instanceof Error ? error.message : String(error));
			return;
		}
		const child = spawn(command, args, {
			stdio: [
				"ignore",
				"ignore",
				"ignore"
			],
			windowsHide: true,
			env
		});
		this.child = child;
		this.setState(this.attempt === 0 ? "starting" : "retrying");
		child.on("exit", (code) => {
			if (this.child !== child) return;
			this.child = void 0;
			if (this.stoppedByUs) return;
			this.setState("error", `the tunnel exited (code ${code ?? "null"}); retrying`);
			const delay = RETRY_DELAYS_MS[Math.min(this.attempt, RETRY_DELAYS_MS.length - 1)] ?? RETRY_CAP_MS;
			this.attempt += 1;
			this.retryTimer = setTimeout(() => {
				this.retryTimer = void 0;
				if (!this.stoppedByUs) this.spawn();
			}, delay);
		});
		setTimeout(() => {
			if (this.child === child && !this.stoppedByUs) {
				this.attempt = 0;
				this.setState("up");
			}
		}, 3e3).unref?.();
	}
};
// src/deploy.ts
/** Both deployment paths use the Python release packer and the same remote installer. */
async function buildAppTarball(repoRoot, output) {
	const windows = process.platform === "win32";
	const venv = join(repoRoot, "python", ".venv", windows ? "Scripts/python.exe" : "bin/python");
	const python = existsSync(venv) ? venv : windows ? "python" : "python3";
	const { stdout } = await promisify(execFile)(python, [
		"-X",
		"utf8",
		join(repoRoot, "tools", "era_bundle.py"),
		"--out",
		output
	], {
		cwd: repoRoot,
		windowsHide: true
	});
	const digest = stdout.trim();
	if (!/^[a-f0-9]{64}$/.test(digest)) throw new Error("missing deployment bundle checksum");
	return digest;
}
/** Installs or updates the service on `target` (kind ssh) and restarts it there. */
async function deployTarget(options) {
	const { target, repoRoot, log, dataHome } = options;
	if (target.kind !== "ssh") {
		log("only ssh targets are deployed from here");
		return {
			ok: false,
			exitCode: null
		};
	}
	const ssh = {
		sshHost: target.sshHost,
		sshArgs: target.sshArgs,
		auth: target.auth ?? "key",
		password: options.password,
		dataHome
	};
	log(`packing era-runner from ${repoRoot}`);
	const folder = await mkdtemp(join(tmpdir(), "era-deploy-"));
	const archive = join(folder, "app.tgz");
	const remote = `app-${randomUUID()}.tgz`;
	let digest;
	try {
		digest = await buildAppTarball(repoRoot, archive);
		log(`uploading ${Math.round((await stat(archive)).size / 1024)} KB to ${target.sshHost}`);
		const upload = await runSsh(ssh, `umask 077 && mkdir -p ~/era && cat > ~/era/${remote}`, createReadStream(archive), 9e5);
		if (upload.code !== 0) {
			log(upload.stderr.trim() || `upload failed (exit ${upload.code})`);
			return {
				ok: false,
				exitCode: upload.code
			};
		}
	} finally {
		await rm(folder, {
			recursive: true,
			force: true
		});
	}
	const script = readFileSync(join(repoRoot, "deploy", "era-server-install.sh"), "utf8").replace(/\r\n/g, "\n");
	log("installing on the server (uv, Python 3.12, dependencies) and starting the service");
	const install = await runSsh(ssh, `bash -s -- ${target.remotePort} ${options.generatorKind === "scripted" ? "scripted" : "openai"} '' ${remote} ${digest}`, Buffer.from(script, "utf8"), 9e5, log);
	if (install.code !== 0) log(`install exited with code ${install.code}`);
	return {
		ok: install.code === 0,
		exitCode: install.code
	};
}
const sleep$1 = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function pollHealth(client, timeoutMs) {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) try {
		return await client.health();
	} catch {
		await sleep$1(500);
	}
	return null;
}
/**
* Checks a target the way the "测试连接" button does: for ssh first the login (key or password),
* then the service through a short-lived tunnel; the report says in plain words what to do next.
* A server not met before gets its host key in the report, for the user to confirm or refuse.
*/
async function testTarget(options) {
	const { target } = options;
	const messages = [];
	if (target.kind === "local") {
		const bin = target.pythonBin === "" ? "era" : target.pythonBin;
		if (!options.pythonBinResolves(bin)) return {
			sshOk: true,
			sshDetail: "",
			serviceOk: false,
			health: null,
			versionMatches: null,
			messages: [`本机找不到启动服务的程序「${bin}」：在表单里填 era.exe 的完整路径`]
		};
		messages.push("本机服务的启动程序可用；保存后插件会自动启动它");
		return {
			sshOk: true,
			sshDetail: "",
			serviceOk: false,
			health: null,
			versionMatches: null,
			messages
		};
	}
	if (target.kind === "url") {
		const health = await pollHealth(new EraClient({
			baseUrl: target.serviceUrl,
			timeoutMs: 3e3
		}), 4e3);
		messages.push(health ? "服务正常" : `在 ${target.serviceUrl} 上没有找到 ERA 服务`);
		return {
			sshOk: true,
			sshDetail: "",
			serviceOk: health !== null,
			health,
			versionMatches: null,
			messages
		};
	}
	const probe = await probeLogin({
		sshHost: target.sshHost,
		sshArgs: target.sshArgs,
		auth: target.auth ?? "key",
		password: options.password,
		dataHome: options.dataHome
	});
	if (!probe.ok) {
		if (probe.reason === "host-key") {
			const key = scanHostKey(target.sshHost, void 0, target.sshArgs);
			if (key !== void 0) {
				messages.push(`第一次连接这台服务器，它的身份还没有被信任：指纹 ${key.fingerprint}`);
				return {
					sshOk: false,
					sshDetail: probe.detail,
					serviceOk: false,
					health: null,
					versionMatches: null,
					messages,
					hostKey: key
				};
			}
		}
		const advice = probe.reason === "denied" ? target.auth === "password" ? "密码登录被拒绝：核对用户名和密码（需要短信或令牌的两步验证无法在这里完成）" : "免密登录未通过：把本机公钥加到服务器的 authorized_keys，或改用密码登录" : "登录没有成功";
		messages.push(advice);
		messages.push(probe.detail);
		return {
			sshOk: false,
			sshDetail: probe.detail,
			serviceOk: false,
			health: null,
			versionMatches: null,
			messages
		};
	}
	messages.push(target.auth === "password" ? "密码登录正常" : "免密登录正常");
	const port = await freeLoopbackPort();
	const tunnel = new SshTunnel({
		sshHost: target.sshHost,
		localPort: port,
		remotePort: target.remotePort,
		sshArgs: target.sshArgs,
		auth: target.auth ?? "key",
		password: options.password
	}, { dataHome: options.dataHome });
	tunnel.start();
	try {
		const health = await pollHealth(new EraClient({
			baseUrl: `http://127.0.0.1:${port}`,
			timeoutMs: 3e3
		}), 12e3);
		if (health === null) {
			messages.push("服务器上还没有 ERA 服务，或者它没有在运行");
			return {
				sshOk: true,
				sshDetail: "",
				serviceOk: false,
				health: null,
				versionMatches: null,
				messages
			};
		}
		const matches = options.localVersion === null ? null : health.version === options.localVersion;
		const gpus = health.gpus.map((gpu) => gpu.name).filter((name, index, all) => all.indexOf(name) === index);
		messages.push(`服务正常：${health.hostname || target.sshHost}，Python ${health.python}` + (gpus.length > 0 ? `，${health.gpus.length} 张 GPU（${gpus.join("、")}）` : ""));
		if (matches === false) messages.push(`服务器上的 ERA 是 ${health.version}，本机是 ${options.localVersion}`);
		return {
			sshOk: true,
			sshDetail: "",
			serviceOk: true,
			health,
			versionMatches: matches,
			messages
		};
	} finally {
		tunnel.stop();
	}
}
// src/localfs.ts
/**
* Folders of THIS machine, for the directory picker when the target is the local service or a
* server that is not saved yet: the host half lists them itself (node:fs), names only.
*/
const MAX_ENTRIES = 5e3;
/** `~` is this user's home; anything else must be absolute. */
function expandHome(raw) {
	const text = raw.trim();
	if (text === "" || text === "~") return homedir();
	if (text === "~/") return homedir();
	if (text.startsWith("~/") || text.startsWith("~\\")) return join(homedir(), text.slice(2));
	if (!isAbsolute(text)) throw Object.assign(/* @__PURE__ */ new Error(`not an absolute path: ${raw} (start with the drive or /, or ~)`), { code: "bad-request" });
	return resolve(text);
}
function failure(path, error) {
	if (error.code === "ENOENT") throw Object.assign(/* @__PURE__ */ new Error(`not a folder: ${path}`), { code: "not-found" });
	if (error.code === "EACCES" || error.code === "EPERM") throw Object.assign(/* @__PURE__ */ new Error(`permission denied: ${path}`), { code: "forbidden" });
	if (error.code === "ENOTDIR") throw Object.assign(/* @__PURE__ */ new Error(`not a folder: ${path}`), { code: "not-found" });
	throw Object.assign(/* @__PURE__ */ new Error(`cannot read ${path}: ${error.message}`), { code: "internal" });
}
/** The folders (and with `files`, the files) directly inside one folder. */
function listLocalFolder(raw, files = false) {
	const path = expandHome(raw);
	let names;
	try {
		if (!statSync(path).isDirectory()) failure(path, Object.assign(/* @__PURE__ */ new Error("ENOTDIR"), { code: "ENOTDIR" }));
		names = readdirSync(path);
	} catch (error) {
		failure(path, error);
	}
	const entries = [];
	let truncated = false;
	for (const name of names.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))) {
		if (entries.length >= MAX_ENTRIES) {
			truncated = true;
			break;
		}
		try {
			const info = statSync(join(path, name));
			if (info.isDirectory()) entries.push({
				name,
				path: join(path, name),
				kind: "dir",
				size: null
			});
			else if (files && info.isFile()) entries.push({
				name,
				path: join(path, name),
				kind: "file",
				size: info.size
			});
		} catch {}
	}
	entries.sort((a, b) => Number(a.kind !== "dir") - Number(b.kind !== "dir") || Number(a.name.startsWith(".")) - Number(b.name.startsWith(".")) || a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
	const parent = dirname(path);
	return {
		path,
		parent: parent === path ? null : parent,
		home: homedir(),
		entries,
		truncated
	};
}
/** Creates a folder (and whatever parents it needs); an existing folder is fine. */
function makeLocalFolder(raw) {
	const path = expandHome(raw);
	try {
		mkdirSync(path, { recursive: true });
	} catch (error) {
		failure(path, error);
	}
	if (!existsSync(path)) failure(path, Object.assign(/* @__PURE__ */ new Error("ENOENT"), { code: "ENOENT" }));
	return path;
}
// src/jobs.ts
/**
* Log jobs: a deploy or a test runs in the background and the dashboard polls its lines.
*
* A deploy is also written to disk as it goes. The job itself does not survive a restart of the
* host — the process that ran it is gone — but its record does: what was deployed where, what it
* had printed, and whether a restart cut it short. On the next start the record is read back, a
* job that was still going is marked interrupted, and the dashboard asks the server what is true
* of its service now, instead of showing a deploy "in progress" that nobody is running.
*
* Nothing here can fail a deploy: a record that cannot be written or read is doing without.
*/
const FINISHED_RETENTION_MS = 18e5;
const MAX_LINES = 4e3;
/** How long a deploy is remembered across restarts of the host. */
const REMEMBERED_MS = 864e5;
/** One job as it was written, with every field checked: a damaged record is skipped, never trusted. */
function readStored(item) {
	const record = item;
	if (typeof record !== "object" || record === null) return void 0;
	const { id, lines, done, ok, exitCode, startedAt, kind, target, hadService, interrupted } = record;
	if (typeof id !== "string" || typeof startedAt !== "number" || typeof target !== "string") return void 0;
	if (kind !== "deploy" && kind !== "test") return void 0;
	return {
		id,
		lines: Array.isArray(lines) ? lines.filter((line) => typeof line === "string").slice(-4e3) : [],
		done: done === true,
		ok: typeof ok === "boolean" ? ok : null,
		exitCode: typeof exitCode === "number" ? exitCode : null,
		startedAt,
		kind,
		target,
		hadService: hadService === true,
		interrupted: interrupted === true
	};
}
var JobRegistry = class {
	jobs = /* @__PURE__ */ new Map();
	file;
	now;
	saveDelayMs;
	timer;
	flush = () => this.saveNow();
	constructor(options = {}) {
		this.file = options.file;
		this.now = options.now ?? (() => Date.now());
		this.saveDelayMs = options.saveDelayMs ?? 300;
		if (this.file !== void 0) process.once("exit", this.flush);
	}
	create(kind = {}) {
		const job = {
			id: randomUUID(),
			lines: [],
			done: false,
			ok: null,
			exitCode: null,
			startedAt: this.now(),
			kind: kind.kind ?? "test",
			target: kind.target ?? "",
			hadService: kind.hadService === true,
			interrupted: false
		};
		this.jobs.set(job.id, job);
		this.prune();
		this.saveNow();
		return job;
	}
	get(id) {
		return this.jobs.get(id);
	}
	/** The deploys that are remembered, newest first (finished, failed, or cut short by a restart). */
	list() {
		return [...this.jobs.values()].filter((job) => job.kind === "deploy").sort((a, b) => b.startedAt - a.startedAt);
	}
	append(job, text) {
		for (const line of text.split(/\r?\n/)) {
			if (line === "") continue;
			if (job.lines.length >= MAX_LINES) job.lines.shift();
			job.lines.push(line);
		}
		if (job.kind === "deploy") this.saveSoon();
	}
	finish(job, ok, exitCode) {
		job.done = true;
		job.ok = ok;
		job.exitCode = exitCode;
		if (job.kind === "deploy") this.saveSoon();
	}
	/**
	* Reads back what was written before a restart. A deploy that was still going then is marked
	* interrupted and is no longer "in progress": what became of the server is for the dashboard to
	* ask the server (its log is kept for the record).
	*/
	restore() {
		if (this.file === void 0) return;
		let stored;
		try {
			stored = JSON.parse(readFileSync(this.file, "utf8"));
		} catch {
			return;
		}
		const items = stored?.jobs;
		if (!Array.isArray(items)) return;
		for (const item of items) {
			const job = readStored(item);
			if (job === void 0 || this.now() - job.startedAt > REMEMBERED_MS) continue;
			if (!job.done) {
				job.done = true;
				job.ok = null;
				job.exitCode = null;
				job.interrupted = true;
			}
			this.jobs.set(job.id, job);
		}
		this.saveNow();
	}
	/** Writes the record now, whole: a reader finds the old one or the new one. */
	saveNow() {
		if (this.timer !== void 0) {
			clearTimeout(this.timer);
			this.timer = void 0;
		}
		if (this.file === void 0) return;
		const since = this.now() - REMEMBERED_MS;
		const jobs = this.list().filter((job) => !job.done || job.startedAt >= since).map((job) => ({ ...job }));
		const temporary = `${this.file}.tmp`;
		try {
			mkdirSync(dirname(this.file), { recursive: true });
			writeFileSync(temporary, JSON.stringify({
				version: 1,
				jobs
			}), "utf8");
			renameSync(temporary, this.file);
		} catch {
			try {
				rmSync(temporary, { force: true });
			} catch {}
		}
	}
	saveSoon() {
		if (this.file === void 0) return;
		if (this.timer !== void 0) clearTimeout(this.timer);
		this.timer = setTimeout(() => this.saveNow(), this.saveDelayMs);
		this.timer.unref?.();
	}
	prune() {
		const now = this.now();
		for (const [id, job] of this.jobs) if (job.done && now - job.startedAt > FINISHED_RETENTION_MS) this.jobs.delete(id);
	}
};
// src/settings.ts
/**
* The settings store: everything the dashboard can change, persisted by the host half.
*
* One JSON file, validated as a whole on every write, replaced atomically; the previous good
* copy is kept as `.bak` and used when the file is ever found corrupt. The row config in
* `cordis.patch.yml` only seeds the store the first time (migration), so editing YAML and
* restarting is no longer the way to change anything.
*
* Two secrets may live here, by the user's explicit choice: the model API key (instead of an
* environment variable) and the ssh passwords of servers whose "save password" is ticked; the
* file is written with owner-only permissions where the platform supports it. Neither is ever
* shown again; a password the user did not tick is kept in memory for the session only.
*/
var SettingsError = class extends Error {
	constructor(message) {
		super(message);
		this.name = "SettingsError";
	}
};
var EraSettingsStore = class {
	file;
	current;
	/** Passwords the user chose not to save, by target name; gone when DSH exits. */
	session = /* @__PURE__ */ new Map();
	/** Targets whose password the last update replaced (the tunnel must be restarted for them). */
	passwordChanges = /* @__PURE__ */ new Set();
	listeners = /* @__PURE__ */ new Set();
	/** Set when the file was unreadable and a fallback (backup or seed) was used. */
	recovered = null;
	constructor(file, seed) {
		this.file = file;
		this.current = this.load(seed);
	}
	load(seed) {
		const fromFile = (path) => {
			if (!existsSync(path)) return null;
			try {
				return EraSettings.parse(JSON.parse(readFileSync(path, "utf8")));
			} catch (error) {
				this.recovered = `${path} is not a valid settings file: ${error instanceof Error ? error.message : String(error)}`;
				return null;
			}
		};
		const loaded = fromFile(this.file);
		if (loaded !== null) {
			this.recovered = null;
			return loaded;
		}
		const backup = fromFile(`${this.file}.bak`);
		if (backup !== null) {
			this.recovered = `${this.recovered ?? "settings unreadable"} — restored from ${this.file}.bak`;
			this.replace(backup);
			return backup;
		}
		if (existsSync(this.file)) {
			renameSync(this.file, `${this.file}.corrupt`);
			this.recovered = `${this.recovered ?? "settings unreadable"} — reset to defaults (kept as ${basename(this.file)}.corrupt)`;
		}
		const seeded = EraSettings.safeParse(seed());
		if (!seeded.success) {
			this.recovered = `${this.recovered ? `${this.recovered}; ` : ""}the row config is not valid settings (${seeded.error.issues[0]?.message ?? "invalid"}) — built-in defaults`;
			return this.replace(defaultSettings());
		}
		return this.replace(seeded.data);
	}
	get() {
		return this.current;
	}
	/** The settings as the browser half may see them: never a stored key or password. */
	view(keyFromEnv) {
		const { apiKey, ...generator } = this.current.generator;
		const { targets, ...rest } = this.current;
		return {
			...rest,
			generator,
			targets: targets.map((target) => {
				const { password: _password, ...shown } = target;
				return {
					...shown,
					hasPassword: this.passwordOf(target) !== ""
				};
			}),
			apiKeyStored: apiKey !== "",
			apiKeyFromEnv: (keyFromEnv(this.current.generator.apiKeyEnv) ?? "") !== ""
		};
	}
	/** The password to reach a target with: the saved one, or the one given for this session only. */
	passwordOf(target) {
		return target.password !== void 0 && target.password !== "" ? target.password : this.session.get(target.name) ?? "";
	}
	/**
	* Applies a patch (nested objects replaced whole) and persists the result.
	* `apiKey`: undefined keeps the stored key, an empty string forgets it, anything else stores it.
	* `passwords`, by target name, work the same way for a target's ssh password; a target the
	* map leaves out keeps whatever it had. A password is written to the file only when the
	* target says `savePassword` (the default); otherwise it lives in memory for this session.
	*/
	update(patch, apiKey, passwords = {}) {
		const nextGenerator = {
			...this.current.generator,
			...patch.generator ?? {}
		};
		if (apiKey === "") nextGenerator.apiKey = "";
		else if (apiKey !== void 0) nextGenerator.apiKey = apiKey;
		const before = new Map(this.current.targets.map((target) => [target.name, target]));
		const replaced = /* @__PURE__ */ new Set();
		const targets = patch.targets?.map((target) => {
			const typed = passwords[target.name] ?? target.password;
			const effective = typed !== void 0 ? typed : before.has(target.name) ? this.passwordOf(before.get(target.name)) : "";
			const save = target.savePassword !== false;
			const { password: _typed, savePassword: _flag, ...rest } = target;
			if (typed !== void 0) replaced.add(target.name);
			if (save) this.session.delete(target.name);
			else if (effective !== "") this.session.set(target.name, effective);
			else this.session.delete(target.name);
			return {
				...rest,
				password: save ? effective : "",
				savePassword: save
			};
		});
		for (const name of [...this.session.keys()]) if (!targets?.some((target) => target.name === name)) this.session.delete(name);
		const candidate = {
			...this.current,
			...patch,
			...targets ? { targets } : {},
			generator: nextGenerator
		};
		const parsed = EraSettings.safeParse(candidate);
		if (!parsed.success) {
			const issue = parsed.error.issues[0];
			throw new SettingsError(`invalid settings${issue ? ` at ${issue.path.join(".")}: ${issue.message}` : ""}`);
		}
		const names = /* @__PURE__ */ new Set();
		for (const target of parsed.data.targets) {
			if (names.has(target.name)) throw new SettingsError(`duplicate execution target name: "${target.name}"`);
			names.add(target.name);
		}
		if (parsed.data.targets.length > 0 && !names.has(parsed.data.defaultTarget)) parsed.data.defaultTarget = parsed.data.targets[0]?.name ?? "";
		this.write(parsed.data);
		this.current = parsed.data;
		this.passwordChanges = replaced;
		for (const listener of [...this.listeners]) listener();
		return this.current;
	}
	/** The targets whose password the last update replaced; reading clears the list. */
	takePasswordChanges() {
		const changed = this.passwordChanges;
		this.passwordChanges = /* @__PURE__ */ new Set();
		return changed;
	}
	subscribe(listener) {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	}
	write(next) {
		if (existsSync(this.file)) try {
			copyFileSync(this.file, `${this.file}.bak`);
		} catch {}
		this.replace(next);
	}
	/** Puts `next` in place atomically, without touching the backup. */
	replace(next) {
		mkdirSync(dirname(this.file), { recursive: true });
		const tmp = `${this.file}.tmp`;
		writeFileSync(tmp, JSON.stringify(next, null, 2), {
			encoding: "utf8",
			mode: 384
		});
		renameSync(tmp, this.file);
		return next;
	}
};
/** What the store falls back to when there is nothing to migrate and nothing to restore. */
function defaultSettings() {
	return {
		pollMs: 2500,
		tokenEnv: "ERA_SERVICE_TOKEN",
		toolsEnabled: true,
		defaultTarget: "",
		generator: {
			kind: "scripted",
			model: "",
			baseUrl: "",
			apiKeyEnv: "ERA_LLM_API_KEY",
			apiKey: "",
			temperature: .7,
			scriptedPrograms: ""
		},
		targets: []
	};
}
/** True when two target definitions mean the same thing (no reconnect needed). */
function sameTarget(a, b) {
	return JSON.stringify(a) === JSON.stringify(b);
}
// src/supervisor.ts
/**
* Local topology (D9): the plugin starts and supervises `era serve` and releases it when the
* plugin unloads. In `remote` mode no supervisor exists and the plugin only connects.
*
* Search runs never live in this process's memory: each run is a worker subprocess of the
* service, so a DSH restart or a service restart leaves running searches untouched.
*/
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
var EraSupervisor = class {
	options;
	child;
	status = { state: "stopped" };
	constructor(options) {
		this.options = options;
	}
	getStatus() {
		return this.status;
	}
	/** Spawns the service and waits until it answers the health check. */
	async start() {
		if (this.child !== void 0) return;
		const [command, ...args] = this.options.command;
		if (command === void 0 || command === "") {
			this.status = {
				state: "error",
				message: "no executable configured for the ERA service"
			};
			throw new Error(this.status.message);
		}
		let logFd;
		if (this.options.logDir) {
			mkdirSync(this.options.logDir, { recursive: true });
			logFd = openSync(join(this.options.logDir, `era-service-${(/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-")}.log`), "a");
		}
		this.status = { state: "starting" };
		const child = spawn(command, args, {
			cwd: this.options.cwd,
			env: {
				...process.env,
				...this.options.env
			},
			stdio: [
				"ignore",
				logFd ?? "ignore",
				logFd ?? "ignore"
			],
			windowsHide: true
		});
		this.child = child;
		const onParentExit = () => {
			if (child.exitCode === null) child.kill();
		};
		process.on("exit", onParentExit);
		const exited = new Promise((resolve) => child.once("exit", () => resolve()));
		child.on("error", (error) => {
			this.status = {
				state: "error",
				message: `cannot start the ERA service: ${error.message}`
			};
		});
		child.on("exit", (code, signal) => {
			process.off("exit", onParentExit);
			if (logFd !== void 0) closeSync(logFd);
			if (this.child === child) {
				this.child = void 0;
				const wasStopping = this.status.state === "stopping";
				this.status = wasStopping ? { state: "stopped" } : {
					state: "error",
					message: `the ERA service exited (code ${code ?? "null"}, signal ${signal ?? "none"})`
				};
				this.options.onExit?.(this.status);
			}
		});
		const deadline = Date.now() + (this.options.healthTimeoutMs ?? 2e4);
		while (Date.now() < deadline) {
			if (child.exitCode !== null) throw new Error(`the ERA service exited early with code ${child.exitCode}`);
			try {
				await this.options.probe();
				this.status = {
					state: "running",
					pid: child.pid
				};
				return;
			} catch {
				await sleep(250);
			}
		}
		await this.stop();
		await exited;
		throw new Error(`the ERA service did not become healthy within ${this.options.healthTimeoutMs ?? 2e4} ms`);
	}
	/** Stops the service. Running searches are worker subprocesses and keep going. */
	async stop() {
		const child = this.child;
		if (child === void 0) return;
		this.status = { state: "stopping" };
		const exited = new Promise((resolve) => child.once("exit", () => resolve()));
		child.kill();
		await Promise.race([exited, sleep(5e3)]);
		if (child.exitCode === null) child.kill("SIGKILL");
		await exited;
		this.status = { state: "stopped" };
	}
};
// src/registry.ts
const HEALTH_INTERVAL_MS = 15e3;
/** Where a target keeps its folders when its own fields are left empty (what the form shows). */
function targetDefaults(target, opts) {
	if (target.kind === "local") return {
		tasksDir: target.tasksDir === "" ? resolve(opts.repositoryRoot, "tasks") : target.tasksDir,
		userTasksDir: target.userTasksDir === "" ? join(opts.dataHome, "tasks") : target.userTasksDir,
		syncedTasksDir: target.userTasksDir === "" ? join(opts.dataHome, "tasks-synced") : resolve(target.userTasksDir, "..", "tasks-synced"),
		runsDir: target.runsDir === "" ? join(opts.dataHome, "runs") : target.runsDir,
		logDir: target.logDir === "" ? join(opts.dataHome, "logs") : target.logDir,
		entriesDir: join(opts.dataHome, "entries")
	};
	return {
		tasksDir: target.tasksDir === "" ? "~/era/app/tasks" : target.tasksDir,
		userTasksDir: target.userTasksDir === "" ? "~/era/tasks" : target.userTasksDir,
		syncedTasksDir: target.userTasksDir === "" ? "~/era/tasks-synced" : "~/tasks-synced",
		runsDir: target.runsDir === "" ? "~/era/runs" : target.runsDir,
		logDir: target.logDir === "" ? "~/era/logs" : target.logDir,
		entriesDir: "~/era/entries"
	};
}
/** Whether `pythonBin` names a runnable program (`era` on PATH only counts when PATH really has it). */
function resolvesCommand(pythonBin) {
	if (pythonBin === "") return false;
	if (pythonBin.includes("/") || pythonBin.includes("\\")) return existsSync(pythonBin);
	return spawnSync(process.platform === "win32" ? "where" : "which", [pythonBin], { windowsHide: true }).status === 0;
}
/**
* Resolves the local `era` launcher: an explicit path stays untouched; an empty value or bare
* `era` prefers PATH and otherwise falls back to `<repo>/python/.venv` created by `uv sync`.
*/
function resolveLocalPythonBin(pythonBin, repositoryRoot, platform = process.platform, hasCommand = resolvesCommand) {
	const configured = pythonBin.trim();
	if (configured !== "" && configured !== "era") return configured;
	if (hasCommand("era")) return "era";
	const venvBin = platform === "win32" ? join(repositoryRoot, "python", ".venv", "Scripts", "era.exe") : join(repositoryRoot, "python", ".venv", "bin", "era");
	if (existsSync(venvBin)) return venvBin;
	return "era";
}
var TargetRegistry = class {
	ctx;
	entries = /* @__PURE__ */ new Map();
	opts;
	constructor(ctx, opts) {
		this.ctx = ctx;
		this.opts = opts;
	}
	/**
	* Reconciles the managed targets with the settings (see the module comment). A target in
	* `changed` is restarted even if its definition reads the same: its password, which is not part
	* of that definition, was replaced.
	*/
	apply(settings, changed = /* @__PURE__ */ new Set()) {
		const wanted = new Map(settings.targets.map((target) => [target.name, target]));
		for (const [name, entry] of [...this.entries]) {
			const next = wanted.get(name);
			if (next === void 0) {
				this.opts.log(`target ${name}: removed`);
				this.stop(entry);
				this.entries.delete(name);
			} else if (!sameTarget(next, entry.config) || changed.has(name)) {
				this.opts.log(`target ${name}: changed, restarting`);
				this.stop(entry);
				this.entries.set(name, this.start(next));
			} else entry.config = next;
		}
		for (const [name, target] of wanted) if (!this.entries.has(name)) {
			this.opts.log(`target ${name}: added (${target.kind})`);
			this.entries.set(name, this.start(target));
		}
	}
	resolve(name) {
		if (name === void 0) return this.entries.values().next().value;
		return this.entries.get(name);
	}
	/** The target through which tasks are created and read: the local one if there is, else the first. */
	source() {
		for (const entry of this.entries.values()) if (entry.config.kind === "local") return entry;
		return this.entries.values().next().value;
	}
	status() {
		return [...this.entries.values()].map((entry) => ({
			name: entry.config.name,
			kind: entry.config.kind,
			online: entry.online,
			detail: entry.detail,
			health: entry.health
		}));
	}
	disposeAll() {
		for (const entry of this.entries.values()) this.stop(entry);
		this.entries.clear();
	}
	stop(entry) {
		entry.dispose();
	}
	start(target) {
		const entry = {
			config: target,
			client: new EraClient({
				baseUrl: target.serviceUrl,
				token: this.opts.token,
				timeoutMs: 15e3
			}),
			online: target.kind === "url",
			detail: null,
			health: null,
			tunnelState: "stopped",
			probing: false,
			dispose: () => {},
			supervisorStatus: () => entry.supervisor?.getStatus()
		};
		const disposers = [];
		entry.dispose = () => {
			for (const dispose of disposers.splice(0)) dispose();
		};
		if (target.kind === "local") this.startLocal(entry, disposers);
		if (target.kind === "ssh") this.startTunnel(entry, disposers);
		const probe = setInterval(() => void this.probe(entry), HEALTH_INTERVAL_MS);
		probe.unref?.();
		entry.probe = probe;
		disposers.push(() => clearInterval(probe));
		this.probe(entry);
		return entry;
	}
	startLocal(entry, disposers) {
		const target = entry.config;
		const pythonBin = resolveLocalPythonBin(target.pythonBin, this.opts.repositoryRoot);
		if (!resolvesCommand(pythonBin)) {
			entry.online = false;
			entry.detail = `找不到启动服务的程序「${pythonBin}」`;
			this.ctx.logger.warn(`dsh-era: target ${target.name}: ${entry.detail}`);
			return;
		}
		const url = new URL(target.serviceUrl);
		const home = this.opts.dataHome;
		const supervisor = new EraSupervisor({
			command: [
				pythonBin,
				"serve",
				"--host",
				url.hostname,
				"--port",
				url.port || "80",
				"--tasks-dir",
				target.tasksDir === "" ? resolve(this.opts.repositoryRoot, "tasks") : target.tasksDir,
				"--user-tasks-dir",
				target.userTasksDir === "" ? join(home, "tasks") : target.userTasksDir,
				"--synced-tasks-dir",
				target.userTasksDir === "" ? join(home, "tasks-synced") : resolve(target.userTasksDir, "..", "tasks-synced"),
				"--runs-dir",
				target.runsDir === "" ? join(home, "runs") : target.runsDir,
				"--entries-dir",
				resolve(this.opts.repositoryRoot, "entries"),
				"--user-entries-dir",
				join(home, "entries")
			],
			cwd: this.opts.repositoryRoot,
			logDir: target.logDir === "" ? join(home, "logs") : target.logDir,
			probe: () => entry.client.health(),
			healthTimeoutMs: 3e4,
			onExit: () => {
				entry.online = false;
				entry.health = null;
			}
		});
		entry.supervisor = supervisor;
		disposers.push(() => supervisor.stop());
		supervisor.start().then(() => {
			entry.online = true;
			this.opts.log(`target ${entry.config.name}: ERA service is up at ${entry.config.serviceUrl}`);
		}).catch((error) => {
			entry.online = false;
			const detail = supervisor.getStatus().message ?? (error instanceof Error ? error.message : String(error));
			entry.detail = detail;
			this.ctx.logger.warn(`dsh-era: target ${entry.config.name}: ${detail}`);
		});
	}
	startTunnel(entry, disposers) {
		const target = entry.config;
		const tunnel = new SshTunnel({
			sshHost: target.sshHost,
			localPort: target.localPort,
			remotePort: target.remotePort,
			sshArgs: target.sshArgs,
			auth: target.auth ?? "key",
			password: this.opts.passwordOf(target),
			onState: (state, message) => {
				entry.tunnelState = state;
				if (state === "error") {
					entry.detail = message ?? "tunnel problem";
					entry.online = false;
				}
				if (state === "up") {
					entry.detail = null;
					this.probe(entry);
				}
				if (state === "error" && message !== void 0) entry.detail = message;
			}
		}, { dataHome: this.opts.dataHome });
		entry.tunnel = tunnel;
		disposers.push(() => tunnel.stop());
		tunnel.start();
	}
	async probe(entry) {
		if (entry.probing) return;
		if (entry.config.kind === "local" && entry.supervisor?.getStatus().state !== "running") return;
		if (entry.config.kind === "ssh" && entry.tunnelState !== "up" && entry.tunnelState !== "starting") {
			entry.online = false;
			return;
		}
		entry.probing = true;
		try {
			entry.health = await entry.client.health();
			entry.online = true;
			entry.detail = null;
		} catch (error) {
			const starting = entry.config.kind === "ssh" && entry.tunnelState === "starting";
			entry.online = false;
			entry.health = null;
			entry.detail = starting ? null : entry.config.kind === "ssh" ? "连不上服务器上的 ERA 服务：检查服务器上的服务是否在运行，或在「服务器」页点「部署 / 更新」" : error instanceof Error ? error.message : String(error);
		} finally {
			entry.probing = false;
		}
	}
};
// src/trust-fence.ts
function header(headers, name) {
	const value = headers[name];
	return typeof value === "string" ? value : void 0;
}
/** Normalized URL of a Host-header authority, or undefined when unparsable. */
function parseAuthority(authority) {
	try {
		return new URL(`http://${authority}`);
	} catch {
		return;
	}
}
/** Whether a normalized URL hostname names the local loopback authority. */
function isLoopbackHostname(hostname) {
	if (hostname === "localhost" || hostname === "[::1]") return true;
	const parts = hostname.split(".");
	return parts.length === 4 && parts[0] === "127" && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}
/** Canonical authority form: hostname, or hostname:port when a port was written. */
function canonicalAuthority(entry, entryUrl) {
	const port = entryUrl.port !== "" ? entryUrl.port : new URL(`https://${entry}`).port;
	return port === "" ? entryUrl.hostname : `${entryUrl.hostname}:${port}`;
}
/** Whether the request authority matches a trustedHosts entry (exact or port-less). */
function isTrustedAuthority(hostUrl, trustedHosts) {
	return trustedHosts.some((entry) => {
		const entryUrl = parseAuthority(entry);
		if (entryUrl === void 0) return false;
		return canonicalAuthority(entry, entryUrl) === entryUrl.hostname ? entryUrl.hostname === hostUrl.hostname : entryUrl.host === hostUrl.host;
	});
}
/**
* Decide whether one sidebar request may reach the plugin routes.
* @param request - node HTTP request facts (headers).
* @param trustedHosts - non-loopback authorities this deployment serves.
* @returns true when the Host is ours (loopback or trusted) and browser markers are same-origin.
*/
function isTrustedApiRequest(request, trustedHosts) {
	const host = header(request.headers, "host");
	if (host === void 0) return false;
	const hostUrl = parseAuthority(host);
	if (hostUrl === void 0) return false;
	if (!isLoopbackHostname(hostUrl.hostname) && !isTrustedAuthority(hostUrl, trustedHosts)) return false;
	if (header(request.headers, "sec-fetch-site") === "cross-site") return false;
	const origin = header(request.headers, "origin");
	if (origin === void 0) return true;
	try {
		return new URL(origin).hostname === hostUrl.hostname;
	} catch {
		return false;
	}
}
// src/routes.ts
/**
* The host route that carries the dashboard (D5): one prefix route, `/era/api`, fenced the same
* way as the `/api` gateway, answering every method with a `{ ok, value } | { ok, error }` envelope.
*
* Every service-backed method names its execution target (`params.target`, omitted = the default).
* `runs.create` first syncs the task to that target and attaches the run's worker environment
* (generator config, key), so the same settings drive every server. An original entry
* (`entries.start`) is the opposite: its request carries only the entry, the machine and the
* inputs the entry declares, and reaches the service unchanged — no task sync, no worker
* environment, no fallback to a plugin run when the service is too old to know entries.
*
* Rules this module lives by:
*   - the prefix is registered exactly once (a duplicate fails the whole plugin tree at boot);
*   - no exception ever escapes the handler: an unhandled rejection kills the dsh process;
*   - every request passes the browser-trust fence before anything else happens.
*/
/** Body size bound of one request (defense against unbounded reads). */
const MAX_BODY_BYTES = 1 << 20;
/** Task bundles carry their (text) data; the CPU regression's CSV alone is 3.6 MB. */
const MAX_BUNDLE_BODY_BYTES = 64 << 20;
const BUNDLE_METHODS = /* @__PURE__ */ new Set(["tasks.save", "runs.create"]);
/** A start request may carry one text input of 1 MiB; the JSON around it needs some room. */
const MAX_START_BODY_BYTES = 4 << 20;
/** The most a method's body may weigh. */
function bodyLimitOf(method) {
	if (BUNDLE_METHODS.has(method)) return MAX_BUNDLE_BODY_BYTES;
	if (method === "entries.start") return MAX_START_BODY_BYTES;
	return MAX_BODY_BYTES;
}
/** What a user is told whose service predates original entries. */
const UPGRADE_NOTICE = "这台机器上的 ERA 服务版本较旧，不支持启动原版入口：请先在「服务器」页升级该机器的服务，再回来启动";
/** What a user is told whose service predates registering a project from the dashboard. */
const REGISTRATION_NOTICE = "这台机器上的 ERA 服务版本较旧，不支持图形化登记：请先在「服务器」页部署 / 更新该机器的服务，再回来登记";
/** What a user is told whose service predates downloading a file whole. */
const FILE_NOTICE = "这台机器上的 ERA 服务版本较旧，不支持整份下载：请先在「服务器」页部署 / 更新该机器的服务；完整文件在它所在的运行目录里";
/** What a service can do beyond the plugin's own runs: each is a name in /health `capabilities`. */
const CAPABILITY_ENTRIES = "entries";
/** Whether a health report, of any age, says the service has a capability. */
function announces(health, capability) {
	const capabilities = health?.capabilities;
	return Array.isArray(capabilities) && capabilities.includes(capability);
}
/**
* Asks whether the target's service has a capability. Its last health report settles it when that
* says yes; otherwise it is asked now, so a service that was just upgraded is recognised at once,
* and one that was never upgraded is told apart before anything reaches it.
*/
async function supports(entry, capability) {
	if (announces(entry.health, capability)) return true;
	try {
		entry.health = await entry.client.health();
	} catch {
		return false;
	}
	return announces(entry.health, capability);
}
/** Whether the target's service starts original entries. */
function supportsEntries(entry) {
	return supports(entry, CAPABILITY_ENTRIES);
}
/** One service-backed method: how it maps onto the target's client. */
const DISPATCH = {
	health: (client) => client.health(),
	"tasks.list": (client) => client.listTasks(),
	"runs.create": (client, params, env) => client.createRun({
		...params.body,
		env: {
			...env,
			...params.body.env ?? {}
		}
	}),
	"runs.list": (client) => client.listRuns(),
	"runs.page": (client, params) => client.pageRuns({
		limit: params.limit,
		before: params.before,
		query: params.query,
		state: params.state
	}),
	"runs.get": (client, params) => client.getRun(params.runId),
	"runs.events": (client, params) => client.getEvents(params.runId, params.since ?? 0, params.limit ?? 500),
	"candidates.get": (client, params) => client.getCandidate(params.runId, params.candidateId),
	"candidates.compare": (client, params) => client.compare(params.runId, params.a, params.b),
	"files.get": (client, params) => client.getFile(params.runId, params.path, params.maxBytes),
	"runs.stop": (client, params) => client.stopRun(params.runId),
	"entries.list": (client) => client.listEntries(),
	"entries.start": (client, params) => client.startEntry(params.entryId, params.body),
	"runs.upstream": (client, params) => client.upstreamRun(params.runId),
	"entries.preview": (client, params) => client.previewEntry(params.body),
	"entries.register": (client, params) => client.registerEntry(params.body),
	"entries.refresh": (client, params) => client.refreshEntry(params.entryId),
	"entries.problems": (client) => client.entryProblems()
};
const FOLDER_ERRORS = /* @__PURE__ */ new Set([
	"not-found",
	"forbidden",
	"bad-request",
	"service-unavailable"
]);
/** A failure that is the client's or the deployment's fault and maps to a clean HTTP answer. */
var RouteError = class extends Error {
	code;
	status;
	constructor(code, message, status) {
		super(message);
		this.code = code;
		this.status = status;
		this.name = "RouteError";
	}
};
function isEraMethod(value) {
	return ERA_METHODS.includes(value);
}
/** The method is the single path segment after the prefix; anything else is not a method. */
function extractMethod(requestUrl) {
	const pathname = new URL(requestUrl ?? "/", "http://dsh.internal").pathname;
	if (!pathname.startsWith(`/era/api/`)) return void 0;
	const rest = pathname.slice(9);
	return rest === "" || rest.includes("/") ? void 0 : rest;
}
async function readJsonBody(req, maxBytes) {
	const chunks = [];
	let total = 0;
	let tooLarge = false;
	for await (const chunk of req) {
		if (tooLarge) continue;
		const buffer = Buffer.from(chunk);
		total += buffer.length;
		if (total > maxBytes) {
			tooLarge = true;
			chunks.length = 0;
			continue;
		}
		chunks.push(buffer);
	}
	if (tooLarge) throw new RouteError("too-large", "request body too large", 413);
	const text = Buffer.concat(chunks).toString("utf8");
	if (text.trim() === "") return {};
	try {
		return JSON.parse(text);
	} catch {
		throw new RouteError("bad-request", "request body is not valid JSON", 400);
	}
}
function writeJson(res, status, body) {
	res.writeHead(status, {
		"content-type": "application/json; charset=utf-8",
		"cache-control": "no-store"
	});
	res.end(JSON.stringify(body));
}
/** Best-effort failure writer: never throws while the handler is already failing. */
function writeError(res, error, status) {
	try {
		if (res.headersSent) {
			res.destroy();
			return;
		}
		writeJson(res, status, {
			ok: false,
			error
		});
	} catch {}
}
function describe(error) {
	return error instanceof Error ? error.message : String(error);
}
/** HTTP status for a failure the service reported; `undefined` keeps the service's own status. */
function statusFor(code, fallback) {
	switch (code) {
		case "unreachable": return 503;
		case "bad-request": return 400;
		case "not-found": return 404;
		case "forbidden": return 403;
		case "method-error": return 405;
		case "too-large": return 413;
		case "task-not-ready":
		case "service-unavailable": return 409;
		default: return fallback ?? 502;
	}
}
/** The target a call is meant for, or a clean error saying why there is none. */
function requireTarget(host, name) {
	const entry = host.entry(name);
	if (entry === void 0) throw new RouteError("service-unavailable", name ? `unknown execution target "${name}"` : "no execution target is configured: add one under 服务器", 503);
	if (!entry.online) throw new RouteError("service-unavailable", `execution target "${entry.config.name}" is not online: ${entry.detail ?? "not reachable"}`, 503);
	return entry;
}
/**
* `GET /era/api/file`: a file of a run passed on as it comes from the service, byte for byte, so
* a file of any size is downloaded without being held in memory (or put in a JSON envelope). The
* same request fence and the same target rules as every other method; a refusal — a service too
* old for the route, a file that is not there — is the JSON envelope the others answer with.
*/
async function streamFile(req, res, host) {
	const url = new URL(req.url ?? "/", "http://dsh.internal");
	const query = FileStreamQuery.safeParse(Object.fromEntries(url.searchParams));
	if (!query.success) {
		writeError(res, {
			code: "bad-request",
			message: `invalid query for "file": ${query.error.message}`
		}, 400);
		return;
	}
	const entry = requireTarget(host, query.data.target);
	if (!await supports(entry, "file-stream")) throw new RouteError("service-unavailable", FILE_NOTICE, 409);
	const upstream = await entry.client.streamFile(query.data.runId, query.data.path);
	if (!upstream.ok) {
		const refusal = await upstream.json().catch(() => null);
		writeError(res, {
			code: (ErrorResponseCodes.has(String(refusal?.code)) ? String(refusal?.code) : void 0) ?? "internal",
			message: String(refusal?.message ?? `the service answered HTTP ${upstream.status}`)
		}, upstream.status);
		return;
	}
	const length = upstream.headers.get("content-length");
	res.writeHead(200, {
		"content-type": upstream.headers.get("content-type") ?? "application/octet-stream",
		...length === null ? {} : { "content-length": length },
		"content-disposition": upstream.headers.get("content-disposition") ?? "attachment",
		"cache-control": upstream.headers.get("cache-control") ?? "no-store"
	});
	if (upstream.body === null) {
		res.end();
		return;
	}
	const reader = upstream.body.getReader();
	res.on("close", () => void reader.cancel().catch(() => void 0));
	try {
		for (;;) {
			const { done, value } = await reader.read();
			if (done || res.destroyed || res.writableEnded) break;
			if (!res.write(Buffer.from(value))) await new Promise((resolve) => {
				res.once("drain", resolve);
				res.once("close", resolve);
			});
		}
		if (!res.destroyed) res.end();
	} catch (error) {
		res.destroy(error instanceof Error ? error : void 0);
	}
}
const ErrorResponseCodes = /* @__PURE__ */ new Set([
	"bad-request",
	"not-found",
	"forbidden",
	"method-error",
	"too-large",
	"task-not-ready",
	"entry-not-ready",
	"service-unavailable",
	"conflict",
	"internal"
]);
async function handle(req, res, host) {
	if (!isTrustedApiRequest(req, host.trustedHosts())) {
		writeError(res, {
			code: "forbidden",
			message: "forbidden"
		}, 403);
		return;
	}
	const method = extractMethod(req.url);
	if (req.method === "GET" && req.url !== void 0 && new URL(req.url, "http://dsh.internal").pathname === "/era/api/file") {
		await streamFile(req, res, host);
		return;
	}
	if (method === void 0 || !isEraMethod(method)) {
		writeError(res, {
			code: "not-found",
			message: `unknown ERA API method "${method ?? ""}"`
		}, 404);
		return;
	}
	if (req.method !== "POST") {
		writeError(res, {
			code: "method-error",
			message: "method not allowed"
		}, 405);
		return;
	}
	const body = EraRequestBody.safeParse(await readJsonBody(req, bodyLimitOf(method)));
	if (!body.success) {
		writeError(res, {
			code: "bad-request",
			message: `invalid request body: ${body.error.message}`
		}, 400);
		return;
	}
	const params = EraParamSchemas[method].safeParse(body.data.params);
	if (!params.success) {
		writeError(res, {
			code: "bad-request",
			message: `invalid params for "${method}": ${params.error.message}`
		}, 400);
		return;
	}
	writeJson(res, 200, {
		ok: true,
		value: await dispatch(host, method, params.data)
	});
}
async function dispatch(host, method, data) {
	switch (method) {
		case "client.config": return {
			pollMs: host.settingsView().pollMs,
			defaultTarget: host.defaultTarget(),
			targets: host.targets(),
			deploys: host.deployJobs()
		};
		case "settings.get": return host.settingsView();
		case "settings.update": {
			const { patch, apiKey, passwords } = data;
			return host.updateSettings(patch, apiKey, passwords);
		}
		case "targets.defaults": return host.targetDefaults(data.target);
		case "targets.trust": {
			const { host: server, port, key } = data;
			return host.trustHostKey(server, port, key);
		}
		case "fs.list": {
			const { target, draft, path, files } = data;
			return host.listFolder({
				target,
				draft
			}, path, files ?? false);
		}
		case "fs.mkdir": {
			const { target, draft, path } = data;
			return { path: await host.makeFolder({
				target,
				draft
			}, path) };
		}
		case "targets.test": return host.testTarget(data.target);
		case "targets.deploy": return { jobId: host.deploy(data.target) };
		case "targets.log": {
			const { jobId, since } = data;
			return host.jobLog(jobId, since);
		}
		case "model.test": return host.testModel(data);
		case "tasks.save": {
			const { taskId, files, spec } = data;
			const source = host.taskSource();
			if (source === void 0) throw new RouteError("service-unavailable", "no execution target to save the task on", 503);
			const bundle = {
				task_id: taskId,
				files,
				...spec === void 0 ? {} : { spec }
			};
			const result = await source.client.importTask(bundle);
			const others = host.targets().filter((target) => target.online && target.name !== source.config.name);
			return {
				result,
				synced: await Promise.all(others.map(async (target) => {
					const entry = host.entry(target.name);
					if (entry === void 0) return {
						target: target.name,
						ok: false,
						error: "target vanished"
					};
					try {
						await entry.client.importTask({
							...bundle,
							sync: true
						});
						return {
							target: target.name,
							ok: true,
							error: null
						};
					} catch (error) {
						return {
							target: target.name,
							ok: false,
							error: describe(error)
						};
					}
				}))
			};
		}
		case "tasks.files": return requireTarget(host, data.target).client.taskFiles(data.taskId);
		case "tasks.delete": {
			const { taskId } = data;
			const source = host.taskSource();
			if (source === void 0) throw new RouteError("service-unavailable", "no execution target to delete the task on", 503);
			await source.client.deleteTask(taskId);
			for (const target of host.targets()) {
				if (!target.online || target.name === source.config.name) continue;
				await host.entry(target.name)?.client.deleteTask(taskId).catch(() => void 0);
			}
			return { deleted: true };
		}
		case "tasks.validate": {
			const { taskId, target } = data;
			const entry = requireTarget(host, target);
			await host.syncTask(entry, taskId);
			return entry.client.validateTask(taskId, { env: host.runEnv(entry) });
		}
		case "tasks.sync": {
			const { taskId, target } = data;
			return host.syncTaskTo(requireTarget(host, target), taskId);
		}
		case "runs.create": {
			const entry = requireTarget(host, data.target);
			const env = host.runEnv(entry);
			if (env.ERA_GENERATOR === "openai" && !env.ERA_LLM_API_KEY) throw new RouteError("service-unavailable", "旧版插件任务的模型密钥还没有配置：到「设置 → 旧版插件任务 → 生成方式」填写，或设置环境变量后重启 DSH", 409);
			if (env.ERA_SCRIPTED_PROGRAMS !== void 0 && !existsSync(env.ERA_SCRIPTED_PROGRAMS)) throw new RouteError("service-unavailable", `脚本序列的目录不存在：${env.ERA_SCRIPTED_PROGRAMS}（到「设置 → 旧版插件任务 → 生成方式」修改脚本目录）`, 409);
			await host.syncTask(entry, data.body.task_id);
			return DISPATCH[method](entry.client, data, env);
		}
		case "entries.list":
		case "entries.start": {
			const named = data.target;
			const entry = requireTarget(host, named);
			if (!await supportsEntries(entry)) throw new RouteError("service-unavailable", UPGRADE_NOTICE, 409);
			return DISPATCH[method](entry.client, data, {});
		}
		case "entries.preview":
		case "entries.register":
		case "entries.refresh":
		case "entries.problems": {
			const named = data.target;
			const entry = requireTarget(host, named);
			if (!await supports(entry, "entry-registration")) throw new RouteError("service-unavailable", REGISTRATION_NOTICE, 409);
			return DISPATCH[method](entry.client, data, {});
		}
		default: {
			const named = data.target;
			const entry = method === "health" ? host.entry(named) ?? requireTarget(host, named) : requireTarget(host, named);
			return DISPATCH[method](entry.client, data, {});
		}
	}
}
/** Registers `/era/api` on `ctx.webServer` and returns the disposer. */
function registerEraRoutes(ctx, host) {
	return ctx.webServer.register({
		kind: "prefix",
		path: ERA_API_PREFIX,
		handler: async (req, res) => {
			try {
				await handle(req, res, host);
			} catch (error) {
				if (error instanceof EraClientError) {
					writeError(res, {
						code: error.code === "unreachable" ? "service-unavailable" : error.code,
						message: error.message
					}, statusFor(error.code, error.status));
					return;
				}
				const folderCode = error.code;
				if (!(error instanceof RouteError) && typeof folderCode === "string" && FOLDER_ERRORS.has(folderCode)) {
					const code = folderCode;
					writeError(res, {
						code,
						message: describe(error)
					}, statusFor(code, void 0));
					return;
				}
				if (error instanceof SettingsError) {
					writeError(res, {
						code: "service-unavailable",
						message: error.message
					}, 409);
					return;
				}
				const failure = error instanceof RouteError ? error : new RouteError("internal", describe(error), 500);
				if (failure.code === "internal") ctx.logger.error(`dsh-era: /era/api failure — ${failure.message}`);
				writeError(res, {
					code: failure.code,
					message: failure.message
				}, failure.status);
			}
		}
	});
}
/** The web runtime's trust list, read per request (`ctx.get` is a lazy probe: the service is optional). */
function trustedHostsOf(ctx) {
	return () => {
		return ctx.get("webRuntime")?.trustedHosts ?? [];
	};
}
// src/viewmodel.ts
function emptyView() {
	return {
		runId: null,
		taskId: null,
		state: "running",
		iterationsTotal: null,
		iterationsDone: 0,
		createdAt: null,
		finishedAt: null,
		lastSeq: 0,
		baseline: null,
		rows: [],
		bestId: null,
		bestValue: null,
		stoppedReason: null,
		error: null
	};
}
function newRow(candidateId, iteration, parentId) {
	return {
		candidateId,
		iteration,
		parentId,
		state: "queued",
		hypothesis: "",
		changes: [],
		programHash: null,
		model: null,
		value: null,
		searchScore: null,
		guardVerdicts: [],
		guardsPassed: null,
		failure: null,
		attemptId: null,
		epoch: null,
		epochs: null,
		progressMetrics: {},
		metrics: {},
		artifacts: [],
		cached: false,
		startedAt: null,
		finishedAt: null
	};
}
const allGuardsPassed = (verdicts) => verdicts.every((verdict) => verdict.passed);
/**
* Folds new events (in `seq` order) into `view` and returns the next view. `view` is not mutated.
*/
function foldEvents(view, events) {
	let next = view;
	for (const event of events) {
		if (event.seq <= next.lastSeq) continue;
		next = foldOne(next, event);
	}
	return next;
}
const BASELINE_ID = "C00";
function foldOne(view, event) {
	switch (event.type) {
		case "run.created": return {
			...view,
			runId: event.run_id,
			taskId: event.data.task_id,
			iterationsTotal: event.data.num_iterations,
			createdAt: event.time,
			lastSeq: event.seq
		};
		case "baseline.evaluated": return {
			...view,
			lastSeq: event.seq,
			baseline: scoredRow(newRow(event.data.candidate_id, 0, null), event.time, event.data)
		};
		case "candidate.generated": return {
			...view,
			lastSeq: event.seq,
			rows: [...view.rows, {
				...newRow(event.data.candidate_id, event.data.iteration, event.data.parent_id),
				hypothesis: event.data.hypothesis,
				changes: event.data.changes,
				programHash: event.data.program_hash,
				model: event.data.model
			}]
		};
		case "attempt.started":
			if (event.data.candidate_id === BASELINE_ID) return withBaseline(view, event.seq, {
				attemptId: event.data.attempt_id,
				state: event.data.stage === "execute" ? "executing" : "evaluating",
				startedAt: event.time
			});
			return {
				...view,
				lastSeq: event.seq,
				rows: update(view.rows, event.data.candidate_id, {
					attemptId: event.data.attempt_id,
					state: event.data.stage === "execute" ? "executing" : "evaluating",
					startedAt: event.time
				})
			};
		case "attempt.progress":
			if (event.data.candidate_id === BASELINE_ID) return withBaseline(view, event.seq, {
				epoch: event.data.epoch,
				epochs: event.data.epochs
			});
			return {
				...view,
				lastSeq: event.seq,
				rows: update(view.rows, event.data.candidate_id, {
					epoch: event.data.epoch,
					epochs: event.data.epochs,
					progressMetrics: {
						...rowOf(view.rows, event.data.candidate_id)?.progressMetrics,
						...event.data.metrics
					}
				})
			};
		case "candidate.evaluated": return {
			...view,
			lastSeq: event.seq,
			rows: update(view.rows, event.data.candidate_id, (row) => scoredRow(row, event.time, event.data))
		};
		case "candidate.failed": return {
			...view,
			lastSeq: event.seq,
			rows: update(view.rows, event.data.candidate_id, {
				state: "failed",
				failure: {
					stage: event.data.stage,
					reason: event.data.reason
				},
				finishedAt: event.time
			}, {
				iteration: event.data.iteration,
				parentId: event.data.parent_id
			})
		};
		case "iteration.completed": return {
			...view,
			lastSeq: event.seq,
			iterationsDone: event.data.iteration
		};
		case "run.completed": return {
			...view,
			lastSeq: event.seq,
			state: "completed",
			bestId: event.data.best_id,
			bestValue: event.data.best_value,
			finishedAt: event.time
		};
		case "run.stopped": return {
			...view,
			lastSeq: event.seq,
			state: "stopped",
			stoppedReason: event.data.reason,
			finishedAt: event.time,
			rows: view.rows.map((row) => ACTIVE_STATES.has(row.state) ? {
				...row,
				state: "stopped"
			} : row)
		};
		case "run.error": return event.data.fatal ? {
			...view,
			lastSeq: event.seq,
			state: "failed",
			error: event.data.message,
			finishedAt: event.time
		} : {
			...view,
			lastSeq: event.seq,
			error: event.data.message
		};
		case "attempt.finished":
		case "iteration.started": return {
			...view,
			lastSeq: event.seq
		};
	}
}
/** Folds an attempt event of the baseline (C00): it lives in `view.baseline`, never in the candidate rows. */
function withBaseline(view, seq, patch) {
	return {
		...view,
		lastSeq: seq,
		baseline: {
			...view.baseline ?? newRow(BASELINE_ID, 0, null),
			...patch
		}
	};
}
function rowOf(rows, candidateId) {
	return rows.find((row) => row.candidateId === candidateId);
}
const ACTIVE_STATES = /* @__PURE__ */ new Set([
	"queued",
	"generating",
	"executing",
	"evaluating"
]);
function update(rows, candidateId, patch, identity) {
	if (rowOf(rows, candidateId) === void 0) {
		const created = { ...newRow(candidateId, identity?.iteration ?? 0, identity?.parentId ?? null) };
		return [...rows, typeof patch === "function" ? patch(created) : {
			...created,
			...patch
		}];
	}
	return rows.map((row) => row.candidateId === candidateId ? typeof patch === "function" ? patch(row) : {
		...row,
		...patch
	} : row);
}
function scoredRow(row, time, scored) {
	return {
		...row,
		state: "completed",
		metrics: scored.metrics,
		value: scored.primary_value,
		searchScore: scored.search_score,
		guardVerdicts: scored.guards,
		guardsPassed: allGuardsPassed(scored.guards),
		artifacts: scored.artifacts,
		cached: scored.cached,
		finishedAt: time
	};
}
/** The candidate a user refers to by round ("第 4 轮"): iteration N is candidate C0N. */
function candidateIdForIteration(iteration) {
	return `C${String(iteration).padStart(2, "0")}`;
}
// src/tools.ts
/** Program text carried for the diff card, per side. */
const MAX_DIFF_CHARS = 4e4;
/** The model-facing tools this plugin registers (all read-only, D7). */
const ERA_TOOL_NAMES = [
	"era_list_runs",
	"era_get_run",
	"era_get_candidate",
	"era_compare_candidates",
	"era_get_upstream_run"
];
/** Required nullable outputs: the DSL marks requiredness with `required: true` on each property. */
const NullableString = {
	oneOf: [{ type: "string" }, { type: "null" }],
	required: true
};
const NullableNumber = {
	oneOf: [{ type: "number" }, { type: "null" }],
	required: true
};
const NullableInteger = {
	oneOf: [{ type: "integer" }, { type: "null" }],
	required: true
};
const NullableBoolean = {
	oneOf: [{ type: "boolean" }, { type: "null" }],
	required: true
};
const RUN_ROW = {
	type: "object",
	additionalProperties: false,
	properties: {
		run_id: {
			type: "string",
			required: true
		},
		task_id: {
			type: "string",
			required: true
		},
		label: {
			type: "string",
			required: true
		},
		state: {
			type: "string",
			required: true,
			description: "running | completed | failed | stopped"
		},
		/** 'plugin': one of the plugin's own tree searches. 'upstream': an original entry launched as
		* it is; it reports no rounds or candidates, only how it ended and what it wrote. */
		source: {
			type: "string",
			required: true,
			description: "'plugin' (a tree search of this plugin) or 'upstream' (an original entry)"
		},
		entry_id: NullableString,
		iterations_done: NullableInteger,
		iterations_total: NullableInteger,
		best_candidate_id: NullableString,
		best_value: NullableNumber,
		created_at: NullableString
	}
};
const CANDIDATE_ROW = {
	type: "object",
	additionalProperties: false,
	properties: {
		candidate_id: {
			type: "string",
			required: true
		},
		iteration: {
			type: "integer",
			required: true
		},
		parent_id: NullableString,
		state: {
			type: "string",
			required: true
		},
		hypothesis: {
			type: "string",
			required: true
		},
		primary_value: NullableNumber,
		guards_passed: NullableBoolean
	}
};
const GUARD_ROW = {
	type: "object",
	additionalProperties: false,
	properties: {
		metric: {
			type: "string",
			required: true
		},
		op: {
			type: "string",
			required: true
		},
		value: {
			type: "number",
			required: true
		},
		actual: {
			type: "number",
			required: true
		},
		passed: {
			type: "boolean",
			required: true
		},
		reason: {
			type: "string",
			required: true
		}
	}
};
const ARTIFACT_ROW = {
	type: "object",
	additionalProperties: false,
	properties: {
		kind: {
			type: "string",
			required: true
		},
		path: {
			type: "string",
			required: true
		},
		label: {
			type: "string",
			required: true
		}
	}
};
const METRIC_ROW = {
	type: "object",
	additionalProperties: false,
	properties: {
		name: {
			type: "string",
			required: true
		},
		value: {
			type: "number",
			required: true
		}
	}
};
/** One input of an original run as it was handed to the entry. */
const SUBMITTED_ROW = {
	type: "object",
	additionalProperties: false,
	properties: {
		id: {
			type: "string",
			required: true
		},
		state: {
			type: "string",
			required: true,
			description: "omitted (the entry used its default) | explicit | empty | service"
		},
		value: NullableString,
		delivered: {
			type: "string",
			required: true
		},
		sha256: {
			type: "string",
			required: true,
			description: "Of the bytes a file input delivered; empty when there were none."
		}
	}
};
/** A number the entry exported, with every place it was read from. */
const EXPORTED_METRIC_ROW = {
	type: "object",
	additionalProperties: false,
	properties: {
		id: {
			type: "string",
			required: true
		},
		label: {
			type: "string",
			required: true
		},
		direction: {
			type: "string",
			required: true,
			description: "max | min: which way is better, as the entry says"
		},
		value: NullableNumber,
		sources: {
			type: "array",
			required: true,
			items: {
				type: "object",
				additionalProperties: false,
				properties: {
					value: {
						type: "number",
						required: true
					},
					file: {
						type: "string",
						required: true
					},
					pointer: {
						type: "string",
						required: true
					},
					sha256: {
						type: "string",
						required: true
					}
				}
			}
		},
		problem: {
			type: "string",
			required: true
		}
	}
};
const EXPORTED_FILE_ROW = {
	type: "object",
	additionalProperties: false,
	properties: {
		path: {
			type: "string",
			required: true
		},
		size_bytes: {
			type: "integer",
			required: true
		}
	}
};
/** "3/5" rounds of a search; an original entry reports none, and the text says so. */
function roundsOf(row) {
	return row.iterations_done === null || row.iterations_total === null ? "not reported (original entry)" : `${row.iterations_done}/${row.iterations_total}`;
}
function toRunRow(run) {
	return {
		run_id: run.run_id,
		task_id: run.task_id,
		label: run.label,
		state: run.state,
		source: run.source ?? "plugin",
		entry_id: run.entry_id ?? null,
		iterations_done: run.iterations?.completed ?? null,
		iterations_total: run.iterations?.total ?? null,
		best_candidate_id: run.best?.candidate_id ?? null,
		best_value: run.best?.value ?? null,
		created_at: run.created_at
	};
}
function toCandidateRow(row) {
	return {
		candidate_id: row.candidateId,
		iteration: row.iteration,
		parent_id: row.parentId,
		state: row.state,
		hypothesis: row.hypothesis,
		primary_value: row.value,
		guards_passed: row.guardsPassed
	};
}
function fmt(value) {
	return value === null ? "-" : Number(value.toPrecision(5)).toString();
}
function signed(value) {
	if (value === null) return "-";
	const text = fmt(value);
	return value > 0 ? `+${text}` : text;
}
function requireClient(client) {
	const found = client();
	if (found === void 0) throw new Error("the ERA service is not available (check the dsh-era configuration)");
	return found;
}
function clip(text) {
	return text.length > MAX_DIFF_CHARS ? {
		text: text.slice(0, MAX_DIFF_CHARS),
		truncated: true
	} : {
		text,
		truncated: false
	};
}
/** The candidate with the highest search score among those passing every guard line (the search score is "larger is better" for both directions). */
function bestWithinGuards(rows) {
	let best = null;
	for (const row of rows) {
		if (row.state !== "completed" || row.guardsPassed !== true || row.searchScore === null) continue;
		if (best === null || row.searchScore > (best.searchScore ?? -Infinity)) best = row;
	}
	return best;
}
/**
* Registers the ERA tools on the tool registry of `ctx` (a context where `tools` is available) and
* returns the disposer that unregisters them.
*
* Every tool is `host: 'independent'`: it reads the ERA target the plugin picks (the dashboard's
* default, or the one chosen there), not the machine the session runs on, so it answers under any
* execution-host selection.
*/
function registerEraTools(ctx, client) {
	const disposers = [];
	const register = (tool) => {
		disposers.push(ctx.tools.register(tool));
	};
	register(defineTool({
		name: "era_list_runs",
		host: "independent",
		description: "List ERA experiment runs (Flat UCB tree searches) with their state, round progress and best candidate. Use it to find a run id before asking about candidates.",
		parameters: {},
		output: {
			schema: {
				type: "array",
				items: RUN_ROW
			},
			render: (_args, value) => [{
				type: "text",
				text: value.length === 0 ? "No ERA runs." : value.map((r) => `• ${r.run_id} [${r.state}] task=${r.task_id}${r.source === "upstream" ? " (original entry)" : ""} rounds ${roundsOf(r)} best=${r.best_candidate_id ?? "-"} value=${fmt(r.best_value)}`).join("\n")
			}]
		},
		async execute(_args, exec) {
			exec.signal.throwIfAborted();
			return (await requireClient(client).listRuns()).map(toRunRow);
		}
	}));
	register(defineTool({
		name: "era_get_run",
		host: "independent",
		description: "Get one ERA run: progress, the best candidates, and the candidate table by round (state, parent, hypothesis, primary metric, guard-line verdict).",
		parameters: { runId: {
			type: "string",
			required: true,
			description: "Run id from era_list_runs."
		} },
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: {
					...RUN_ROW.properties,
					candidates_done: NullableInteger,
					candidates_failed: NullableInteger,
					best_within_guards: NullableString,
					candidates: {
						type: "array",
						required: true,
						items: CANDIDATE_ROW
					}
				}
			},
			render: (_args, value) => [{
				type: "text",
				text: [
					`Run ${value.run_id} [${value.state}] task=${value.task_id} rounds ${roundsOf(value)}`,
					...value.source === "upstream" ? ["an original entry: it has no rounds or candidates; its log, results and metrics are in era_get_upstream_run"] : [],
					`best candidate: ${value.best_candidate_id ?? "-"} (value ${fmt(value.best_value)}); best within guard lines: ${value.best_within_guards ?? "-"}`,
					...value.candidates.map((c) => `  ${c.candidate_id} round ${c.iteration} ← ${c.parent_id ?? "baseline"} [${c.state}] value=${fmt(c.primary_value)}${c.guards_passed === false ? " GUARD VIOLATED" : ""} :: ${c.hypothesis}`)
				].join("\n")
			}]
		},
		async execute(args, exec) {
			exec.signal.throwIfAborted();
			const api = requireClient(client);
			const run = await api.getRun(args.runId);
			if (run.source === "upstream") return {
				...toRunRow(run),
				candidates_done: null,
				candidates_failed: null,
				best_within_guards: null,
				candidates: []
			};
			const view = foldEvents(emptyView(), (await api.getEvents(args.runId, 0, 5e3)).events);
			return {
				...toRunRow(run),
				candidates_done: run.candidates?.completed ?? null,
				candidates_failed: run.candidates?.failed ?? null,
				best_within_guards: bestWithinGuards(view.rows)?.candidateId ?? null,
				candidates: view.rows.map(toCandidateRow)
			};
		}
	}));
	register(defineTool({
		name: "era_get_candidate",
		host: "independent",
		description: "Get one candidate of an ERA run, by candidate id (\"C04\") or by round number (4). Returns the research hypothesis, the code diff against its parent, raw metrics with guard-line verdicts, and artifact paths. Answers questions such as \"what changed in round 4\".",
		parameters: {
			runId: {
				type: "string",
				required: true,
				description: "Run id from era_list_runs."
			},
			candidateId: {
				type: "string",
				description: "Candidate id such as \"C04\"."
			},
			iteration: {
				type: "integer",
				description: "Round number instead of a candidate id (round N is candidate C0N)."
			}
		},
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: {
					run_id: {
						type: "string",
						required: true
					},
					candidate_id: {
						type: "string",
						required: true
					},
					iteration: {
						type: "integer",
						required: true
					},
					parent_id: NullableString,
					state: {
						type: "string",
						required: true
					},
					hypothesis: {
						type: "string",
						required: true
					},
					changes: {
						type: "array",
						required: true,
						items: { type: "string" }
					},
					metrics: {
						type: "array",
						required: true,
						items: METRIC_ROW
					},
					primary_metric: {
						type: "string",
						required: true
					},
					primary_value: NullableNumber,
					guards_passed: NullableBoolean,
					guards: {
						type: "array",
						required: true,
						items: GUARD_ROW
					},
					diff_vs_parent: {
						type: "string",
						required: true,
						description: "Unified diff of the candidate against its parent."
					},
					artifacts: {
						type: "array",
						required: true,
						items: ARTIFACT_ROW
					},
					program_path: {
						type: "string",
						required: true
					},
					old_text: {
						type: "string",
						required: true
					},
					new_text: {
						type: "string",
						required: true
					},
					diff_truncated: {
						type: "boolean",
						required: true
					}
				}
			},
			presentationMeta: (_args, value) => ({
				title: `${value.candidate_id} vs ${value.parent_id ?? "baseline"}`,
				diffs: [{
					path: value.program_path,
					oldText: value.old_text,
					newText: value.new_text
				}]
			}),
			render: (_args, value) => [{
				type: "text",
				text: [
					`${value.candidate_id} (round ${value.iteration}, parent ${value.parent_id ?? "baseline"}) [${value.state}]`,
					`hypothesis: ${value.hypothesis}`,
					...value.changes.map((change) => `  - ${change}`),
					`metrics: ${value.metrics.map((m) => `${m.name}=${fmt(m.value)}`).join(", ")}`,
					...value.guards.map((g) => `guard ${g.metric} ${g.op} ${g.value}: ${g.passed ? "ok" : "VIOLATED"} (${g.reason})`),
					value.diff_truncated ? "diff: too long to show here; open the candidate in the ERA dashboard" : `diff:\n${value.diff_vs_parent}`
				].join("\n")
			}]
		},
		async execute(args, exec) {
			exec.signal.throwIfAborted();
			const api = requireClient(client);
			const candidateId = args.candidateId ?? (args.iteration !== void 0 ? candidateIdForIteration(args.iteration) : void 0);
			if (candidateId === void 0) throw new Error("pass either candidateId or iteration");
			const candidate = await api.getCandidate(args.runId, candidateId);
			exec.signal.throwIfAborted();
			const oldText = clip((candidate.parent_id ? await api.getCandidate(args.runId, candidate.parent_id) : void 0)?.program ?? "");
			const newText = clip(candidate.program);
			return {
				run_id: candidate.run_id,
				candidate_id: candidate.candidate_id,
				iteration: candidate.iteration,
				parent_id: candidate.parent_id,
				state: candidate.state,
				hypothesis: candidate.hypothesis,
				changes: candidate.changes,
				metrics: Object.entries(candidate.metrics).map(([name, value]) => ({
					name,
					value
				})),
				primary_metric: candidate.primary_metric,
				primary_value: candidate.primary_value,
				guards_passed: candidate.guards.length === 0 ? null : candidate.guards.every((g) => g.passed),
				guards: candidate.guards.map((g) => ({
					metric: g.metric,
					op: g.op,
					value: g.value,
					actual: g.actual,
					passed: g.passed,
					reason: g.reason
				})),
				diff_vs_parent: candidate.diff_vs_parent,
				artifacts: candidate.artifacts.map((a) => ({
					kind: a.kind,
					path: a.path,
					label: a.label
				})),
				program_path: candidate.program_path,
				old_text: oldText.text,
				new_text: newText.text,
				diff_truncated: oldText.truncated || newText.truncated
			};
		},
		presentResult: (_args, result) => {
			const meta = result.meta;
			if (meta === void 0 || meta.diffs.length === 0) return void 0;
			return {
				card: "diff",
				title: meta.title,
				diffs: meta.diffs
			};
		}
	}));
	register(defineTool({
		name: "era_compare_candidates",
		host: "independent",
		description: "Compare two candidates of one ERA run metric by metric (b minus a).",
		parameters: {
			runId: {
				type: "string",
				required: true,
				description: "Run id from era_list_runs."
			},
			a: {
				type: "string",
				required: true,
				description: "First candidate id, e.g. \"C01\"."
			},
			b: {
				type: "string",
				required: true,
				description: "Second candidate id, e.g. \"C04\"."
			}
		},
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: {
					run_id: {
						type: "string",
						required: true
					},
					a: {
						type: "string",
						required: true
					},
					b: {
						type: "string",
						required: true
					},
					deltas: {
						type: "array",
						required: true,
						items: {
							type: "object",
							additionalProperties: false,
							properties: {
								name: {
									type: "string",
									required: true
								},
								a: NullableNumber,
								b: NullableNumber,
								delta: NullableNumber
							}
						}
					}
				}
			},
			render: (_args, value) => [{
				type: "text",
				text: `${value.b} minus ${value.a}:\n${value.deltas.map((d) => `  ${d.name}: ${fmt(d.a)} → ${fmt(d.b)} (${signed(d.delta)})`).join("\n")}`
			}]
		},
		async execute(args, exec) {
			exec.signal.throwIfAborted();
			const result = await requireClient(client).compare(args.runId, args.a, args.b);
			return {
				run_id: result.run_id,
				a: result.a.candidate_id,
				b: result.b.candidate_id,
				deltas: Object.keys(result.metric_deltas).map((name) => ({
					name,
					a: result.a.metrics[name] ?? null,
					b: result.b.metrics[name] ?? null,
					delta: result.metric_deltas[name] ?? null
				}))
			};
		}
	}));
	register(defineTool({
		name: "era_get_upstream_run",
		host: "independent",
		description: "Get one run of an original ERA entry (a run whose source is \"upstream\"): what was submitted, how the entry was started, how it ended (failure and error), every number the entry exported with the file each was read from, and the files it wrote. The entry reports no rounds, candidates or guard lines: it decides those itself, so none are made up here.",
		parameters: { runId: {
			type: "string",
			required: true,
			description: "Run id from era_list_runs whose source is \"upstream\"."
		} },
		output: {
			schema: {
				type: "object",
				additionalProperties: false,
				properties: {
					run_id: {
						type: "string",
						required: true
					},
					entry_id: {
						type: "string",
						required: true
					},
					entry_title: {
						type: "string",
						required: true
					},
					state: {
						type: "string",
						required: true
					},
					failure: {
						type: "string",
						required: true,
						description: "How a run that did not complete ended: stopped | cancelled | experiment | no-result | launch | source-check | interrupted; empty otherwise."
					},
					error: NullableString,
					exit_code: NullableInteger,
					source_version: {
						type: "string",
						required: true
					},
					source_commit: {
						type: "string",
						required: true
					},
					command: {
						type: "array",
						required: true,
						items: { type: "string" }
					},
					inputs: {
						type: "array",
						required: true,
						items: SUBMITTED_ROW
					},
					metrics: {
						type: "array",
						required: true,
						items: EXPORTED_METRIC_ROW
					},
					artifacts: {
						type: "array",
						required: true,
						items: EXPORTED_FILE_ROW
					},
					log_tail: {
						type: "string",
						required: true
					}
				}
			},
			render: (_args, value) => [{
				type: "text",
				text: [
					`Run ${value.run_id} [${value.state}] original entry ${value.entry_id} ("${value.entry_title}") version ${value.source_version}`,
					`command: ${value.command.join(" ")}`,
					`inputs: ${value.inputs.length === 0 ? "none (the entry used its own defaults)" : value.inputs.map((input) => `${input.id} ${input.state}${input.value === null ? "" : `=${JSON.stringify(input.value)}`}`).join("; ")}`,
					`metrics: ${value.metrics.length === 0 ? "none exported" : value.metrics.map((m) => `${m.label || m.id} (${m.direction}) = ${fmt(m.value)}${m.value === null ? ` [${m.sources.map((s) => fmt(s.value)).join(", ")}]` : ""} from ${[...new Set(m.sources.map((s) => s.file))].join(", ")}${m.problem ? ` — ${m.problem}` : ""}`).join("; ")}`,
					`files: ${value.artifacts.length === 0 ? "none" : value.artifacts.map((file) => `${file.path} (${file.size_bytes} B)`).join(", ")}`,
					value.failure ? `ended as ${value.failure}: ${value.error ?? "-"} (exit code ${value.exit_code ?? "-"})` : `exit code ${value.exit_code ?? "-"}`,
					value.log_tail ? `log (end):\n${value.log_tail}` : ""
				].filter(Boolean).join("\n")
			}]
		},
		async execute(args, exec) {
			exec.signal.throwIfAborted();
			const detail = await requireClient(client).upstreamRun(args.runId);
			return {
				run_id: detail.run_id,
				entry_id: detail.entry_id,
				entry_title: detail.entry_title,
				state: detail.state,
				failure: detail.failure,
				error: detail.error,
				exit_code: detail.exit_code,
				source_version: detail.source.version,
				source_commit: detail.source.commit ?? "",
				command: detail.command,
				inputs: detail.inputs.map((record) => ({
					id: record.id,
					state: record.state,
					value: record.value === null || record.value === void 0 ? null : String(record.value),
					delivered: record.delivered,
					sha256: record.sha256
				})),
				metrics: detail.metrics.map((metric) => ({
					id: metric.id,
					label: metric.label,
					direction: metric.direction,
					value: metric.value,
					sources: metric.values.map((sample) => ({
						value: sample.value,
						file: sample.file,
						pointer: sample.pointer,
						sha256: sample.sha256
					})),
					problem: metric.problem
				})),
				artifacts: detail.artifacts.map((file) => ({
					path: file.path,
					size_bytes: file.size_bytes
				})),
				log_tail: detail.log_tail
			};
		}
	}));
	return () => {
		for (const dispose of disposers.splice(0)) dispose();
	};
}
// src/index.ts
/**
* dsh-era — host half entry.
*
* Settings live in one store (`~/.dsh/era/settings.json`, see settings.ts) that the dashboard
* edits; the row config in `cordis.patch.yml` only seeds it the first time. Every target is an
* `era-runner` service somewhere — this machine (`local`), a server reached through an SSH tunnel
* (`ssh`), or an already reachable URL (`url`); the registry starts, stops and restarts them as
* the settings change, with no restart of DSH.
*
* Named exports only (`name` / `inject` / `apply` / `Config`): a default export drops `inject`.
*/
/** Plugin identity for cordis.yml rows. */
const name = "dsh-era";
/** Services required before mounting: the web server that carries `/era/api`. */
const inject = ["webServer"];
/** `<plugin>/lib`: an empty path in the row config falls back to the repository around the plugin. */
const here = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(here, "..", "..");
const dataHome = join(process.env.DSH_HOME ?? join(homedir(), ".dsh"), "era");
const SETTINGS_FILE = join(dataHome, "settings.json");
function messageOf(error) {
	return error instanceof Error ? error.message : String(error);
}
/** The effective target list of a row config: the configured one, or one built from the legacy fields. */
function effectiveTargets(config) {
	if (config.targets.length > 0) return config.targets.map((target) => ({
		...target,
		userTasksDir: ""
	}));
	return [{
		name: "local",
		kind: config.mode === "local" ? "local" : "url",
		serviceUrl: config.serviceUrl,
		sshHost: "",
		localPort: 18766,
		remotePort: 18765,
		sshArgs: [],
		pythonBin: config.pythonBin,
		tasksDir: config.tasksDir,
		userTasksDir: "",
		runsDir: config.runsDir,
		logDir: config.logDir
	}];
}
/** The first store content: whatever the row config says (the one-time migration off YAML). */
function migrateConfig(config) {
	const targets = effectiveTargets(config);
	const generator = {
		kind: config.generator,
		model: config.llmModel,
		baseUrl: config.llmBaseUrl,
		apiKeyEnv: config.llmApiKeyEnv,
		apiKey: "",
		temperature: .7,
		scriptedPrograms: config.scriptedPrograms
	};
	return {
		pollMs: config.pollMs,
		tokenEnv: config.tokenEnv,
		toolsEnabled: config.toolsEnabled,
		defaultTarget: targets[0]?.name ?? "local",
		generator,
		targets
	};
}
/**
* The worker environment of one run: generator config and, for a model, the key. The key comes
* from the store (the user's explicit choice) or from the named environment variable.
*/
function buildRunEnv(generator, envKey, isLocal, defaultScriptedDir = "") {
	const env = { ERA_GENERATOR: generator.kind };
	if (generator.kind === "openai") {
		env.ERA_LLM_API_KEY_ENV = "ERA_LLM_API_KEY";
		if (generator.model !== "") env.ERA_LLM_MODEL = generator.model;
		if (generator.baseUrl !== "") env.ERA_LLM_BASE_URL = generator.baseUrl;
		env.ERA_LLM_TEMPERATURE = String(generator.temperature);
		const key = generator.apiKey !== "" ? generator.apiKey : envKey(generator.apiKeyEnv) ?? "";
		if (key !== "") env.ERA_LLM_API_KEY = key;
	} else if (isLocal) {
		const scriptedDir = generator.scriptedPrograms !== "" ? generator.scriptedPrograms : defaultScriptedDir;
		if (scriptedDir !== "") env.ERA_SCRIPTED_PROGRAMS = scriptedDir;
	}
	return env;
}
function apply(ctx, config) {
	const store = new EraSettingsStore(SETTINGS_FILE, () => migrateConfig(config));
	if (store.recovered !== null) ctx.logger.warn(`dsh-era: ${store.recovered}`);
	const registry = new TargetRegistry(ctx, {
		repositoryRoot,
		dataHome,
		token: process.env[store.get().tokenEnv],
		passwordOf: (target) => store.passwordOf(target),
		log: (message) => ctx.logger.info(`dsh-era: ${message}`)
	});
	registry.apply(store.get());
	ctx.effect(() => () => registry.disposeAll(), "dsh-era: execution targets");
	ctx.effect(() => store.subscribe(() => {
		registry.apply(store.get(), store.takePasswordChanges());
	}), "dsh-era: settings → execution targets");
	const jobs = new JobRegistry({ file: join(dataHome, "deploys.json") });
	jobs.restore();
	/** Hash of the task bundle each target last received; a target that is up to date is not re-sent. */
	const synced = /* @__PURE__ */ new Map();
	const envKey = (name) => process.env[name];
	const settingsView = () => store.view(envKey);
	const entryOf = (name) => {
		if (name !== void 0) return registry.resolve(name);
		const settings = store.get();
		const preferred = settings.targets.some((target) => target.name === settings.defaultTarget) ? settings.defaultTarget : settings.targets[0]?.name;
		return preferred === void 0 ? void 0 : registry.resolve(preferred);
	};
	const syncTask = async (entry, taskId) => {
		const source = registry.source();
		if (source === void 0 || source.config.name === entry.config.name) return;
		const bundle = await source.client.taskFiles(taskId);
		const key = `${entry.config.name}\n${taskId}`;
		if (synced.get(key) === bundle.hash) return;
		await entry.client.importTask({
			task_id: taskId,
			files: bundle.files,
			sync: true
		});
		synced.set(key, bundle.hash);
	};
	/**
	* Pushes a task to one machine by hand — what a save pushes to every online machine, for the
	* one that did not take it. It is the same import and nothing more: no run comes of it, however
	* often it is asked for.
	*/
	const syncTaskTo = async (entry, taskId) => {
		const source = registry.source();
		if (source === void 0 || source.config.name === entry.config.name) return {
			target: entry.config.name,
			ok: true,
			error: null,
			result: null
		};
		try {
			const bundle = await source.client.taskFiles(taskId);
			const result = await entry.client.importTask({
				task_id: taskId,
				files: bundle.files,
				sync: true
			});
			synced.set(`${entry.config.name}\n${taskId}`, bundle.hash);
			return {
				target: entry.config.name,
				ok: true,
				error: null,
				result
			};
		} catch (error) {
			return {
				target: entry.config.name,
				ok: false,
				error: messageOf(error),
				result: null
			};
		}
	};
	/** A draft as the form holds it, completed with what is stored for a server of that name. */
	const fullTarget = (target) => {
		const saved = store.get().targets.find((item) => item.name === target.name);
		return {
			...target,
			auth: target.auth ?? saved?.auth ?? "key",
			password: target.password !== void 0 ? target.password : saved ? store.passwordOf(saved) : ""
		};
	};
	/** Folders of a target: through its service when online, else over ssh or on this machine. */
	const listFolder = async (where, path, files) => {
		const entry = where.target === void 0 ? void 0 : registry.resolve(where.target);
		const config = where.draft ?? entry?.config;
		if (config === void 0) throw Object.assign(/* @__PURE__ */ new Error(`unknown execution target "${where.target ?? ""}"`), { code: "not-found" });
		if (entry !== void 0 && entry.online) try {
			return await entry.client.fsList(path, files);
		} catch (error) {
			const missingRoute = error instanceof EraClientError && error.status === 404 && error.code === "internal";
			if (!(config.kind === "ssh" && missingRoute)) throw error;
		}
		if (config.kind === "local") return listLocalFolder(path, files);
		if (config.kind === "ssh") {
			const listing = await listRemoteFolder({
				...fullTarget(config),
				dataHome
			}, path, files);
			return {
				...listing,
				entries: listing.entries.map((item) => ({
					...item,
					size: null
				}))
			};
		}
		throw Object.assign(/* @__PURE__ */ new Error(`execution target "${config.name}" is not online: ${entry?.detail ?? "not reachable"}`), { code: "service-unavailable" });
	};
	const makeFolder = async (where, path) => {
		const entry = where.target === void 0 ? void 0 : registry.resolve(where.target);
		const config = where.draft ?? entry?.config;
		if (entry !== void 0 && entry.online) try {
			return (await entry.client.fsMkdir(path)).path;
		} catch (error) {
			const missingRoute = error instanceof EraClientError && error.status === 404 && error.code === "internal";
			if (!(config?.kind === "ssh" && missingRoute)) throw error;
		}
		if (config === void 0) throw Object.assign(/* @__PURE__ */ new Error(`unknown execution target "${where.target ?? ""}"`), { code: "not-found" });
		if (config.kind === "local") return makeLocalFolder(path);
		if (config.kind === "ssh") return makeRemoteFolder({
			...fullTarget(config),
			dataHome
		}, path);
		throw Object.assign(/* @__PURE__ */ new Error(`execution target "${config.name}" is not online: ${entry?.detail ?? "not reachable"}`), { code: "service-unavailable" });
	};
	const host = {
		settingsView,
		updateSettings: (patch, apiKey, passwords = {}) => {
			if (patch.targets !== void 0) {
				const kept = new Set(patch.targets.map((target) => target.name));
				const busy = registry.status().filter((target) => !kept.has(target.name) && (target.health?.active_runs ?? 0) + (target.health?.queued_runs ?? 0) > 0);
				if (busy.length > 0) throw new SettingsError(`execution target ${busy.map((target) => target.name).join(", ")} still has runs going or queued`);
			}
			store.update(patch, apiKey, passwords);
			return settingsView();
		},
		targets: () => registry.status(),
		defaultTarget: () => store.get().defaultTarget || null,
		entry: entryOf,
		runEnv: (entry) => {
			const bundledScripted = join(repositoryRoot, "examples", "scripted");
			return buildRunEnv(store.get().generator, envKey, entry.config.kind === "local", existsSync(bundledScripted) ? bundledScripted : "");
		},
		syncTask,
		syncTaskTo,
		taskSource: () => registry.source(),
		testTarget: (target) => testTarget({
			target,
			localVersion: registry.source()?.health?.version ?? null,
			pythonBinResolves: (bin) => resolvesCommand(resolveLocalPythonBin(bin, repositoryRoot)),
			dataHome,
			password: target.auth === "password" ? target.password ?? (store.get().targets.find((item) => item.name === target.name) ? store.passwordOf(store.get().targets.find((item) => item.name === target.name)) : "") : void 0
		}),
		deploy: (target) => {
			const hadService = registry.status().find((status) => status.name === target.name)?.online === true;
			const job = jobs.create({
				kind: "deploy",
				target: target.name,
				hadService
			});
			const started = Date.now();
			const saved = store.get().targets.find((item) => item.name === target.name);
			deployTarget({
				target,
				generatorKind: store.get().generator.kind,
				repoRoot: repositoryRoot,
				dataHome,
				password: target.auth === "password" ? target.password ?? (saved ? store.passwordOf(saved) : "") : void 0,
				log: (line) => jobs.append(job, line)
			}).then((outcome) => {
				jobs.append(job, outcome.ok ? "done: the service is up on the server" : "deploy failed");
				jobs.finish(job, outcome.ok, outcome.exitCode);
			}).catch((error) => {
				jobs.append(job, `deploy failed: ${messageOf(error)} (${Math.round((Date.now() - started) / 1e3)}s)`);
				jobs.finish(job, false, null);
			});
			return job.id;
		},
		jobLog: (jobId, since) => {
			const job = jobs.get(jobId);
			if (job === void 0) return {
				lines: [],
				done: true,
				ok: null,
				exitCode: null,
				until: 0
			};
			const from = Math.min(since ?? 0, job.lines.length);
			return {
				lines: job.lines.slice(from),
				done: job.done,
				ok: job.ok,
				exitCode: job.exitCode,
				until: job.lines.length,
				target: job.target,
				hadService: job.hadService,
				interrupted: job.interrupted
			};
		},
		deployJobs: () => jobs.list().map((job) => ({
			jobId: job.id,
			target: job.target,
			startedAt: job.startedAt,
			done: job.done,
			ok: job.ok,
			hadService: job.hadService,
			interrupted: job.interrupted
		})),
		targetDefaults: (target) => targetDefaults(target, {
			dataHome,
			repositoryRoot
		}),
		listFolder,
		makeFolder,
		trustHostKey: (_host, _port, line) => {
			const fingerprint = fingerprintOf(line);
			trustHostKey(dataHome, {
				line,
				fingerprint,
				host: line.split(/\s+/)[0] ?? ""
			});
			return {
				trusted: true,
				fingerprint
			};
		},
		testModel: async (args) => {
			const generator = store.get().generator;
			const key = args.apiKey !== void 0 && args.apiKey !== "" ? args.apiKey : generator.apiKey !== "" ? generator.apiKey : envKey(args.apiKeyEnv) ?? "";
			const redact = (text) => key === "" ? text : text.split(key).join("•");
			if (key === "") return {
				ok: false,
				latencyMs: 0,
				message: "没有可用的密钥：填写密钥，或设置环境变量后重启 DSH"
			};
			const started = Date.now();
			try {
				const response = await fetch(`${args.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
					method: "POST",
					headers: {
						authorization: `Bearer ${key}`,
						"content-type": "application/json"
					},
					body: JSON.stringify({
						model: args.model,
						messages: [{
							role: "user",
							content: "Reply with the single word: ok"
						}],
						max_tokens: 8
					}),
					signal: AbortSignal.timeout(3e4)
				});
				const latencyMs = Date.now() - started;
				if (!response.ok) return {
					ok: false,
					latencyMs,
					message: `接口返回 HTTP ${response.status}：${redact((await response.text()).slice(0, 200))}`
				};
				const content = (await response.json()).choices?.[0]?.message?.content;
				return typeof content === "string" ? {
					ok: true,
					latencyMs,
					message: `模型回复：${content.slice(0, 60)}`
				} : {
					ok: false,
					latencyMs,
					message: "接口可用，但返回里没有 choices[0].message.content"
				};
			} catch (error) {
				return {
					ok: false,
					latencyMs: Date.now() - started,
					message: redact(messageOf(error))
				};
			}
		},
		trustedHosts: trustedHostsOf(ctx)
	};
	ctx.effect(() => registerEraRoutes(ctx, host), "dsh-era: /era/api");
	ctx.inject(["tools"], (toolsCtx) => {
		if (!store.get().toolsEnabled) return;
		toolsCtx.effect(() => {
			const dispose = registerEraTools(toolsCtx, (targetName) => entryOf(targetName)?.client ?? void 0);
			ctx.logger.info(`dsh-era: ${ERA_TOOL_NAMES.length} conversation tools registered (${ERA_TOOL_NAMES.join(", ")})`);
			return dispose;
		}, "dsh-era: tools");
	});
}
/** The server-side install script, for anything that needs to show or ship it. */
function installScript() {
	const path = join(repositoryRoot, "deploy", "era-server-install.sh");
	return existsSync(path) ? readFileSync(path, "utf8").replace(/\r\n/g, "\n") : "";
}
export { CONFIG_NS, Config, EraSettingsStore, SettingsError, apply, buildRunEnv, effectiveTargets, inject, installScript, isLoopbackHostname, isTrustedApiRequest, migrateConfig, name };
