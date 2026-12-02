/**
 * The v2 task definition as the wizard edits it. The dashboard works on plain JSON and the
 * service writes `task.yaml` from it: the browser bundle carries no YAML parser.
 *
 * A task is four things (see `docs/protocol.md`): the problem the model is shown, the file a
 * candidate replaces, how a candidate runs (template) and how it is scored (evaluator kind).
 */
import type { TaskSpecJson } from '../wire.ts'

export type TemplateName = 'python_function' | 'script' | 'trainer' | 'notebook'
export type EvaluatorKind = 'metrics_json' | 'stdout_json' | 'script'
export type InputSource = 'task' | 'data' | 'server'
export type Direction = 'max' | 'min'
export type GuardOp = '<=' | '>=' | '<' | '>' | '=='

export interface InputRow {
  name: string
  source: InputSource
  path: string
}

export interface EnvRow {
  key: string
  value: string
}

export interface MetricRow {
  name: string
  label: string
  unit: string
  direction: Direction
  primary: boolean
}

export interface GuardRow {
  metric: string
  op: GuardOp
  value: string
  label: string
  locked: boolean
}

export interface Wizard {
  // 1 基本信息
  id: string
  title: string
  summary: string
  archived: boolean
  // 2 问题描述
  description: string
  // 3 候选
  template: TemplateName
  editable: string
  initial: string
  entryPoint: string
  /** What the function returns (template python_function). */
  functionReturns: 'predictions' | 'metrics' | 'none'
  className: string
  launcher: string
  launcherCode: string
  epochs: string
  notebookFile: string
  cellTag: string
  // 4 执行
  inputs: InputRow[]
  prepare: string
  command: string
  cwd: 'candidate' | 'task'
  env: EnvRow[]
  python: string
  timeout: string
  retries: string
  seed: string
  // 5 评分
  metrics: MetricRow[]
  guards: GuardRow[]
  evaluatorKind: EvaluatorKind
  evaluatorScript: string
  evaluatorCode: string
  evaluatorCommand: string
  metricsFile: string
  evaluatorVersion: string
  evaluatorConfig: string
  iterations: string
  cPuct: string
  /** Every other file of the task (data, research materials, helper modules), re-sent unchanged. */
  extraFiles: Record<string, string>
}

export const TEMPLATES: ReadonlyArray<{ id: TemplateName; label: string; hint: string }> = [
  { id: 'python_function', label: 'Python 函数', hint: '候选是一个函数：引擎按你声明的参数（输入的路径）调用它，保存返回的预测或指标。' },
  { id: 'script', label: '脚本 / 命令', hint: '候选是一个文件，按你写的命令运行（可以是脚本，也可以是配置文件）。' },
  { id: 'trainer', label: '训练器（Trainer 类）', hint: '候选是一个类；任务自带固定的启动脚本去训练它，逐 epoch 上报进度。nnU-Net 这类训练用这个。' },
  { id: 'notebook', label: 'Notebook 单元格', hint: '候选是 notebook 里带标记的一个 cell 的内容；整个 notebook 被执行。' },
]

export const EVALUATORS: ReadonlyArray<{ id: EvaluatorKind; label: string; hint: string }> = [
  { id: 'metrics_json', label: '从指标文件读 JSON', hint: '候选把 {"指标": 数值} 写到输出目录的 metrics.json。' },
  { id: 'stdout_json', label: '从标准输出读 JSON', hint: '候选打印的最后一行 JSON 对象就是指标。' },
  { id: 'script', label: '运行任务自带的评估脚本', hint: '任务里的评估脚本读取候选的输出，打印一行 JSON 指标。评估逻辑永远在候选之外。' },
]

export const ID_PATTERN = /^[a-z0-9][a-z0-9_-]*$/
export const METRIC_PATTERN = /^[a-z][a-z0-9_]*$/
export const NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/
/** Input names the engine fills in itself; a task input must not shadow them. */
export const RESERVED_INPUTS: ReadonlySet<string> = new Set(['task', 'data', 'candidate', 'candidate_file', 'out', 'work', 'python'])

export const PROBLEM_FILE = 'problem.md'

const INITIAL_STUBS: Record<TemplateName, { editable: string; entry: string; code: string }> = {
  python_function: {
    editable: 'solution.py',
    entry: 'predict',
    code: '"""Baseline (C00): the root of the search tree."""\n\n\ndef predict(data_path):\n    # Read the input, return the predictions (a list or array; one per row).\n    raise NotImplementedError\n',
  },
  script: {
    editable: 'script.py',
    entry: '',
    code: '"""Baseline (C00): the root of the search tree.\n\nInputs and folders arrive as environment variables: ERA_INPUT_<NAME>, ERA_OUT, ERA_WORK.\n"""\nimport os\n\nprint(\'{"score": 0.0}\')\n',
  },
  trainer: {
    editable: 'model.py',
    entry: 'Model',
    code: '"""Baseline (C00): the root of the search tree. The task\'s launcher drives this class."""\n\n\nclass Model:\n    def fit(self, report):\n        """Train; call report(epoch, **metrics) once per epoch."""\n        raise NotImplementedError\n',
  },
  notebook: {
    editable: 'cell.py',
    entry: '',
    code: '# Baseline (C00): the content of the tagged cell.\n',
  },
}

/** A default launcher of the trainer template: a task author edits it to fit the training. */
export const DEFAULT_LAUNCHER = `"""Launcher of this task: drives whatever class the candidate defines.

The engine starts it with standard flags (see era_runner.engine.runtime.parse_flags).
"""
from era_runner.engine import runtime


def main():
    args = runtime.parse_flags()
    candidate = args.load_class()()
    epochs = args.epochs or 1

    def report(epoch, **metrics):
        runtime.report_progress(epoch=epoch, epochs=epochs, **metrics)

    candidate.fit(report)
    runtime.write_metrics({"score": 0.0})


if __name__ == "__main__":
    main()
`

/** A default evaluator script: reads the candidate's output and prints one JSON line. */
export const DEFAULT_EVALUATOR = `"""Evaluator of this task: prints one JSON object of metrics (the engine reads nothing else)."""
from era_runner.engine import runtime

args = runtime.parse_evaluator_flags()
config = runtime.evaluator_config()
# predictions = (args.out / "predictions.npy") ... targets = (args.data / "targets.npy") ...
runtime.write_metrics({"score": 0.0})
`

export function emptyWizard(template: TemplateName = 'script'): Wizard {
  const stub = INITIAL_STUBS[template]
  return {
    id: '',
    title: '',
    summary: '',
    archived: false,
    description: '# 任务\n\n（写给模型看：目标、数据、约束、要返回什么。）\n',
    template,
    editable: stub.editable,
    initial: stub.code,
    entryPoint: stub.entry,
    functionReturns: 'predictions',
    className: template === 'trainer' ? 'Model' : '',
    launcher: 'launch.py',
    launcherCode: DEFAULT_LAUNCHER,
    epochs: '10',
    notebookFile: 'notebook.ipynb',
    cellTag: 'era_candidate',
    inputs: [],
    prepare: '',
    command: template === 'script' ? '{python} {candidate_file}' : '',
    cwd: 'candidate',
    env: [],
    python: '',
    timeout: '600',
    retries: '0',
    seed: '123',
    metrics: [{ name: 'score', label: '得分', unit: '', direction: 'max', primary: true }],
    guards: [],
    evaluatorKind: template === 'script' ? 'stdout_json' : 'metrics_json',
    evaluatorScript: 'evaluate.py',
    evaluatorCode: DEFAULT_EVALUATOR,
    evaluatorCommand: '',
    metricsFile: '{out}/metrics.json',
    evaluatorVersion: '',
    evaluatorConfig: '',
    iterations: '10',
    cPuct: '1.0',
    extraFiles: {},
  }
}

/** The template-specific parts change when the template changes; what was typed elsewhere stays. */
export function withTemplate(current: Wizard, template: TemplateName): Wizard {
  if (template === current.template) return current
  const stub = INITIAL_STUBS[template]
  return {
    ...current,
    template,
    editable: stub.editable,
    initial: stub.code,
    entryPoint: stub.entry,
    functionReturns: current.functionReturns,
    className: template === 'trainer' ? 'Model' : '',
    command: template === 'script' ? (current.command || '{python} {candidate_file}') : current.command,
    evaluatorKind: template === 'script' ? current.evaluatorKind : current.evaluatorKind === 'stdout_json' ? 'metrics_json' : current.evaluatorKind,
  }
}

export const initialName = (editable: string): string => `initial_${editable}`

function num(text: string, fallback: number | null): number | null {
  const parsed = Number(text)
  return text.trim() === '' ? fallback : Number.isFinite(parsed) ? parsed : fallback
}

/** The files of the task as saved: the description, the baseline candidate, the launcher and the
 *  evaluator typed in the wizard, everything that was uploaded. */
export function filesOf(wizard: Wizard): Record<string, string> {
  const extra: Record<string, string> = { ...wizard.extraFiles }
  if (wizard.template === 'trainer' && wizard.launcher.trim() !== '' && wizard.launcherCode.trim() !== '') {
    extra[wizard.launcher.trim()] = wizard.launcherCode
  }
  if (wizard.evaluatorKind === 'script' && wizard.evaluatorScript.trim() !== '' && wizard.evaluatorCode.trim() !== '') {
    extra[wizard.evaluatorScript.trim()] = wizard.evaluatorCode
  }
  return { [PROBLEM_FILE]: wizard.description, [initialName(wizard.editable)]: wizard.initial, ...extra }
}

/** The definition the service turns into task.yaml. */
export function toSpec(wizard: Wizard): TaskSpecJson {
  const inputs = Object.fromEntries(wizard.inputs.filter((row) => row.name.trim() !== '').map((row) => [row.name.trim(), { source: row.source, path: row.path.trim() }]))
  const executor: Record<string, unknown> = {
    template: wizard.template,
    inputs,
    env: Object.fromEntries(wizard.env.filter((row) => row.key.trim() !== '').map((row) => [row.key.trim(), row.value])),
    budget: { timeout_sec: num(wizard.timeout, null), retries: num(wizard.retries, 0) ?? 0 },
    seed: num(wizard.seed, null),
  }
  if (wizard.prepare.trim() !== '') executor.prepare = wizard.prepare.trim()
  if (wizard.python.trim() !== '') executor.python = wizard.python.trim()
  if (wizard.template === 'python_function') {
    executor.function = { entry_point: wizard.entryPoint.trim(), arguments: Object.keys(inputs), returns: wizard.functionReturns }
  } else if (wizard.template === 'script') {
    executor.script = { command: wizard.command.trim(), cwd: wizard.cwd }
  } else if (wizard.template === 'trainer') {
    executor.trainer = { launcher: wizard.launcher.trim(), class_name: wizard.className.trim(), epochs: num(wizard.epochs, null) }
  } else {
    executor.notebook = { file: wizard.notebookFile.trim(), cell_tag: wizard.cellTag.trim() || 'era_candidate' }
  }
  const evaluator: Record<string, unknown> = { kind: wizard.evaluatorKind }
  if (wizard.evaluatorKind === 'script') {
    evaluator.script = wizard.evaluatorScript.trim()
    if (wizard.evaluatorCommand.trim() !== '') evaluator.command = wizard.evaluatorCommand.trim()
  } else if (wizard.evaluatorKind === 'metrics_json') {
    evaluator.metrics_file = wizard.metricsFile.trim() || '{out}/metrics.json'
  }
  if (wizard.evaluatorVersion.trim() !== '') evaluator.version = wizard.evaluatorVersion.trim()
  if (wizard.evaluatorConfig.trim() !== '') evaluator.config = JSON.parse(wizard.evaluatorConfig) as unknown
  return {
    schema_version: 2,
    id: wizard.id.trim(),
    title: wizard.title.trim(),
    summary: wizard.summary.trim(),
    ...(wizard.archived ? { archived: true } : {}),
    problem: { description_file: PROBLEM_FILE, initial_solution: initialName(wizard.editable), editable: [wizard.editable.trim()] },
    executor,
    evaluator,
    metrics: wizard.metrics.filter((row) => row.name.trim() !== '').map((row) => ({
      name: row.name.trim(),
      label: row.label.trim(),
      unit: row.unit.trim(),
      direction: row.direction,
      primary: row.primary,
    })),
    guards: wizard.guards.filter((row) => row.metric.trim() !== '').map((row) => ({
      metric: row.metric.trim(),
      op: row.op,
      value: num(row.value, 0) ?? 0,
      label: row.label.trim(),
      locked: row.locked,
    })),
    baseline: null,
    search: { num_iterations: num(wizard.iterations, 10) ?? 10, c_puct: num(wizard.cPuct, 1) ?? 1 },
  }
}

type Json = Record<string, unknown>

/** A wizard filled from a saved v2 task (its definition and its files). */
export function fromSpec(spec: TaskSpecJson, files: Record<string, string>): Wizard {
  const problem = (spec.problem ?? {}) as Json
  const executor = (spec.executor ?? {}) as Json
  const evaluator = (spec.evaluator ?? {}) as Json
  const search = (spec.search ?? {}) as Json
  const budget = (executor.budget ?? {}) as Json
  const template = (executor.template as TemplateName) ?? 'script'
  const base = emptyWizard(template)
  const editable = ((problem.editable as string[] | undefined)?.[0] ?? base.editable) as string
  const initialFile = (problem.initial_solution as string) ?? initialName(editable)
  const descriptionFile = (problem.description_file as string) ?? PROBLEM_FILE
  const rows = Object.entries((executor.inputs ?? {}) as Record<string, { source?: InputSource; path: string }>).map(([name, item]) => ({
    name,
    source: item.source ?? 'task',
    path: item.path,
  }))
  const owned = new Set([descriptionFile, initialFile])
  const extraFiles = Object.fromEntries(Object.entries(files).filter(([name]) => !owned.has(name)))
  const functionSpec = executor.function as Json | undefined
  const scriptSpec = executor.script as Json | undefined
  const trainerSpec = executor.trainer as Json | undefined
  const notebookSpec = executor.notebook as Json | undefined
  return {
    ...base,
    id: String(spec.id ?? ''),
    title: String(spec.title ?? ''),
    summary: String(spec.summary ?? ''),
    archived: spec.archived === true,
    description: files[descriptionFile] ?? '',
    template,
    editable,
    initial: files[initialFile] ?? base.initial,
    entryPoint: String(functionSpec?.entry_point ?? base.entryPoint),
    functionReturns: (functionSpec?.returns as Wizard['functionReturns']) ?? 'predictions',
    className: String(trainerSpec?.class_name ?? ''),
    launcher: String(trainerSpec?.launcher ?? 'launch.py'),
    launcherCode: files[String(trainerSpec?.launcher ?? '')] ?? base.launcherCode,
    epochs: trainerSpec?.epochs === undefined || trainerSpec.epochs === null ? '' : String(trainerSpec.epochs),
    notebookFile: String(notebookSpec?.file ?? 'notebook.ipynb'),
    cellTag: String(notebookSpec?.cell_tag ?? 'era_candidate'),
    inputs: rows,
    prepare: String(executor.prepare ?? ''),
    command: String(scriptSpec?.command ?? ''),
    cwd: (scriptSpec?.cwd as 'candidate' | 'task') ?? 'candidate',
    env: Object.entries((executor.env ?? {}) as Record<string, string>).map(([key, value]) => ({ key, value })),
    python: String(executor.python ?? ''),
    timeout: budget.timeout_sec === undefined || budget.timeout_sec === null ? '' : String(budget.timeout_sec),
    retries: String(budget.retries ?? 0),
    seed: executor.seed === undefined || executor.seed === null ? '' : String(executor.seed),
    metrics: ((spec.metrics as Json[] | undefined) ?? []).map((metric) => ({
      name: String(metric.name ?? ''),
      label: String(metric.label ?? ''),
      unit: String(metric.unit ?? ''),
      direction: (metric.direction as Direction) ?? 'max',
      primary: metric.primary === true,
    })),
    guards: ((spec.guards as Json[] | undefined) ?? []).map((guard) => ({
      metric: String(guard.metric ?? ''),
      op: (guard.op as GuardOp) ?? '>=',
      value: String(guard.value ?? 0),
      label: String(guard.label ?? ''),
      locked: guard.locked === true,
    })),
    evaluatorKind: (evaluator.kind as EvaluatorKind) ?? base.evaluatorKind,
    evaluatorScript: String(evaluator.script ?? 'evaluate.py'),
    evaluatorCode: files[String(evaluator.script ?? '')] ?? base.evaluatorCode,
    evaluatorCommand: String(evaluator.command ?? ''),
    metricsFile: String(evaluator.metrics_file ?? '{out}/metrics.json'),
    evaluatorVersion: String(evaluator.version ?? ''),
    evaluatorConfig: evaluator.config === undefined ? '' : JSON.stringify(evaluator.config, null, 2),
    iterations: String(search.num_iterations ?? 10),
    cPuct: String(search.c_puct ?? 1),
    extraFiles,
  }
}

export type Problem = string

/** What keeps the wizard from being saved (empty = fine). Keys name the step: `1:`…`5:`. */
export function problems(wizard: Wizard): Problem[] {
  const found: Problem[] = []
  if (!ID_PATTERN.test(wizard.id.trim())) found.push('1:id')
  if (wizard.title.trim() === '') found.push('1:title')
  if (wizard.description.trim() === '') found.push('2:description')
  if (wizard.editable.trim() === '' || /[\\/\s]/.test(wizard.editable.trim())) found.push('3:editable')
  if (wizard.initial.trim() === '') found.push('3:initial')
  if (wizard.template === 'python_function' && !NAME_PATTERN.test(wizard.entryPoint.trim())) found.push('3:entryPoint')
  if (wizard.template === 'trainer') {
    if (!NAME_PATTERN.test(wizard.className.trim())) found.push('3:className')
    if (wizard.launcher.trim() === '' || !filesOf(wizard)[wizard.launcher.trim()]) found.push('3:launcher')
  }
  if (wizard.template === 'notebook' && !(wizard.notebookFile.trim() in filesOf(wizard))) found.push('3:notebookFile')
  if (wizard.template === 'script' && wizard.command.trim() === '') found.push('4:command')
  const names = new Set<string>()
  for (const row of wizard.inputs) {
    if (!NAME_PATTERN.test(row.name.trim())) found.push('4:inputs')
    if (names.has(row.name.trim()) || RESERVED_INPUTS.has(row.name.trim())) found.push('4:inputs')
    if (row.path.trim() === '') found.push('4:inputs')
    if (row.source === 'server' && !/^([A-Za-z]:[\\/]|\/)/.test(row.path.trim())) found.push('4:inputs')
  }
  if (num(wizard.timeout, 0) !== null && (num(wizard.timeout, 0) ?? 0) <= 0) found.push('4:timeout')
  if (wizard.metrics.filter((row) => row.name.trim() !== '').length === 0) found.push('5:metrics')
  if (wizard.metrics.filter((row) => row.primary).length !== 1) found.push('5:primary')
  for (const row of wizard.metrics) {
    if (row.name.trim() !== '' && !METRIC_PATTERN.test(row.name.trim())) found.push('5:metrics')
  }
  if (wizard.evaluatorKind === 'script' && !filesOf(wizard)[wizard.evaluatorScript.trim()]) found.push('5:evaluatorScript')
  if (wizard.evaluatorConfig.trim() !== '') {
    try {
      const parsed: unknown = JSON.parse(wizard.evaluatorConfig)
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) found.push('5:evaluatorConfig')
    } catch {
      found.push('5:evaluatorConfig')
    }
  }
  if ((num(wizard.iterations, 1) ?? 0) < 1) found.push('5:iterations')
  return [...new Set(found)]
}
