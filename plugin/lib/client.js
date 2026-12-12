window.__ModuleLoader__.load({
	id: "dsh-era",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let _deepseek_ai_dsh_client_ui_primitives = require("@deepseek-ai/dsh-client-ui-primitives");
		let react = require("react");
		let react_jsx_runtime = require("react/jsx-runtime");
		var EraApiError = class extends Error {
			code;
			status;
			constructor(code, message, status) {
				super(message);
				this.code = code;
				this.status = status;
				this.name = "EraApiError";
			}
		};
		var EraApi = class {
			prefix;
			fetchImpl;
			timeoutMs;
			constructor(options = {}) {
				this.prefix = options.prefix ?? "/era/api";
				this.fetchImpl = options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
				this.timeoutMs = options.timeoutMs ?? 15e3;
			}
			async call(method, params, signal) {
				const timeout = AbortSignal.timeout(this.timeoutMs);
				const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
				const response = await this.fetchImpl(`${this.prefix}/${method}`, {
					method: "POST",
					headers: {
						"content-type": "application/json",
						accept: "application/json"
					},
					body: JSON.stringify({ params }),
					signal: combined
				});
				let body;
				try {
					body = await response.json();
				} catch (error) {
					if (combined.aborted) throw error;
					throw new EraApiError("internal", `the host answered HTTP ${response.status} with a body that is not JSON`, response.status);
				}
				if (typeof body !== "object" || body === null) throw new EraApiError("internal", `the host answered HTTP ${response.status} without an answer body`, response.status);
				if (body.ok !== true) throw new EraApiError(body.error?.code ?? "internal", body.error?.message ?? "unknown error", response.status);
				return body.value;
			}
			config(signal) {
				return this.call("client.config", {}, signal);
			}
			settings(signal) {
				return this.call("settings.get", {}, signal);
			}
			/** Saves a patch; `passwords`, by server name: '' forgets, a server left out keeps its password. */
			saveSettings(patch, apiKey, passwords, signal) {
				const extra = {
					...apiKey === void 0 ? {} : { apiKey },
					...passwords === void 0 || Object.keys(passwords).length === 0 ? {} : { passwords }
				};
				return this.call("settings.update", {
					patch,
					...extra
				}, signal);
			}
			testTarget(target, signal) {
				return this.call("targets.test", { target }, signal);
			}
			/** Where a target keeps its folders when its own are left empty (shown as hints in the form). */
			targetDefaults(target, signal) {
				return this.call("targets.defaults", { target }, signal);
			}
			/** Records a server's host key the user decided to trust. */
			trustHostKey(host, line, signal) {
				return this.call("targets.trust", {
					host,
					key: line
				}, signal);
			}
			/** One folder, on a saved server, on a draft server, or (no target) on this machine. */
			fsList(args, signal) {
				return this.call("fs.list", {
					path: args.path,
					files: args.files ?? false,
					...args.target ? { target: args.target } : {},
					...args.draft ? { draft: args.draft } : {}
				}, signal);
			}
			fsMkdir(args, signal) {
				return this.call("fs.mkdir", {
					path: args.path,
					...args.target ? { target: args.target } : {},
					...args.draft ? { draft: args.draft } : {}
				}, signal);
			}
			deploy(target, signal) {
				return this.call("targets.deploy", { target }, signal);
			}
			jobLog(jobId, since, signal) {
				return this.call("targets.log", {
					jobId,
					since
				}, signal);
			}
			testModel(args, signal) {
				return this.call("model.test", args, signal);
			}
			listTasks(target, signal) {
				return this.call("tasks.list", { target }, signal);
			}
			/** Saves a task; with `spec` (the definition as JSON) the service writes task.yaml itself. */
			saveTask(taskId, files, spec, signal) {
				return this.call("tasks.save", {
					taskId,
					files,
					...spec === void 0 ? {} : { spec }
				}, signal);
			}
			taskFiles(taskId, target, signal) {
				return this.call("tasks.files", {
					taskId,
					target
				}, signal);
			}
			deleteTask(taskId, signal) {
				return this.call("tasks.delete", { taskId }, signal);
			}
			validateTask(taskId, target, signal) {
				return this.call("tasks.validate", {
					taskId,
					target
				}, signal);
			}
			listRuns(target, signal) {
				return this.call("runs.list", { target }, signal);
			}
			getRun(runId, target, signal) {
				return this.call("runs.get", {
					runId,
					target
				}, signal);
			}
			createRun(body, target, signal) {
				return this.call("runs.create", {
					body,
					target
				}, signal);
			}
			stopRun(runId, target, signal) {
				return this.call("runs.stop", {
					runId,
					target
				}, signal);
			}
			events(runId, since, target, signal) {
				return this.call("runs.events", {
					runId,
					since,
					limit: 2e3,
					target
				}, signal);
			}
			candidate(runId, candidateId, target, signal) {
				return this.call("candidates.get", {
					runId,
					candidateId,
					target
				}, signal);
			}
			/** A file of a run folder. `maxBytes` is the most that is read: a longer text comes back as
			* its end (with `truncated`), a longer binary file is refused. */
			file(runId, path, target, signal, maxBytes = 262144) {
				return this.call("files.get", {
					runId,
					path,
					maxBytes,
					target
				}, signal);
			}
			/** The entries a machine knows, each with what is true of it there right now. */
			listEntries(target, signal) {
				return this.call("entries.list", { target }, signal);
			}
			/** Starts an original entry with only the inputs it declares. The same `request_id` sent
			* twice (a retry, a double click) is one run. */
			startEntry(entryId, body, target, signal) {
				return this.call("entries.start", {
					entryId,
					body,
					target
				}, signal);
			}
			/** An original-entry run: the submission, the launch, the log and the results. */
			upstreamRun(runId, target, signal) {
				return this.call("runs.upstream", {
					runId,
					target
				}, signal);
			}
		};
		/** The service of an error, for the banner. */
		function describeError(error) {
			return error instanceof EraApiError ? error.message : error instanceof Error ? error.message : String(error);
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
		function completed(view) {
			return view.rows.filter((row) => row.state === "completed");
		}
		function kpisOf(view, direction) {
			const rows = view.rows;
			const finished = completed(view);
			const passing = finished.filter((row) => row.guardsPassed !== false);
			const better = (a, b) => direction === "max" ? (a.value ?? -Infinity) >= (b.value ?? -Infinity) ? a : b : (a.value ?? Infinity) <= (b.value ?? Infinity) ? a : b;
			return {
				finishedCandidates: finished.length,
				failedCandidates: rows.filter((row) => row.state === "failed").length,
				current: rows.find((row) => row.state === "generating" || row.state === "executing" || row.state === "evaluating") ?? rows.find((row) => row.state === "queued") ?? null,
				bestWithinGuards: passing.reduce((best, row) => best === null ? row : better(best, row), null),
				runningAttempts: rows.filter((row) => row.state === "executing" || row.state === "evaluating").length
			};
		}
		function rowById(view, candidateId) {
			if (view.baseline?.candidateId === candidateId) return view.baseline;
			return rowOf(view.rows, candidateId);
		}
		// \0dsh-era-css:src/client/EraPanel.module.css.mjs
		const css = ".-\\30 M9JG_root{height:100%;min-height:0;color:var(--dsw-alias-label-primary);font-family:var(--dsh-font-family,inherit);flex-direction:column;gap:14px;padding:0 20px 28px;font-size:13px;line-height:1.55;display:flex;overflow-y:auto}.-\\30 M9JG_root>*{flex-shrink:0}.-\\30 M9JG_pinned{z-index:5;background:var(--dsw-alias-bg-base);flex-direction:column;gap:14px;margin:0 -20px;padding:16px 20px 10px;display:flex;position:sticky;top:0}.-\\30 M9JG_header{justify-content:space-between;align-items:flex-start;gap:16px;display:flex}.-\\30 M9JG_title{margin:0;font-size:18px;font-weight:600}.-\\30 M9JG_muted{color:var(--dsw-alias-label-secondary)}.-\\30 M9JG_errorText{color:var(--dsw-alias-state-error-primary)}.-\\30 M9JG_okText{color:var(--dsw-alias-state-success-primary)}.-\\30 M9JG_mono{font-family:var(--dsh-code-font-family,ui-monospace, monospace);font-size:12px}.-\\30 M9JG_headerSide{align-items:center;gap:10px;display:flex}.-\\30 M9JG_targetChip{color:var(--dsw-alias-label-secondary);align-items:center;gap:5px;font-size:12px;display:inline-flex}.-\\30 M9JG_targetChip .-\\30 M9JG_dot{margin-right:2px}.-\\30 M9JG_dot{border-radius:50%;width:8px;height:8px}.-\\30 M9JG_dotOk{background:var(--dsw-alias-state-success-primary)}.-\\30 M9JG_dotError{background:var(--dsw-alias-state-error-primary)}.-\\30 M9JG_link{color:var(--dsw-alias-brand-text,var(--dsw-alias-brand-primary));cursor:pointer;font:inherit;text-align:left;text-underline-offset:2px;word-break:break-all;background:0 0;border:0;padding:0;text-decoration:underline}.-\\30 M9JG_button{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;cursor:pointer;border-radius:8px;padding:6px 12px}.-\\30 M9JG_button:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary)}.-\\30 M9JG_button:disabled{opacity:.5;cursor:not-allowed}.-\\30 M9JG_buttonPrimary{background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-inverted);border-color:#0000}.-\\30 M9JG_buttonDanger{color:var(--dsw-alias-state-error-primary);background:0 0;border-color:#0000}.-\\30 M9JG_banner{border-radius:8px;flex-direction:column;justify-content:space-between;align-items:flex-start;gap:12px;padding:9px 12px;display:flex}.-\\30 M9JG_banner>.-\\30 M9JG_link{align-self:flex-end;text-decoration:none}.-\\30 M9JG_bannerError{background:color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent);color:var(--dsw-alias-state-error-primary)}.-\\30 M9JG_bannerWarn{background:color-mix(in srgb, var(--dsw-alias-state-warn-primary) 14%, transparent);color:var(--dsw-alias-state-warn-label,var(--dsw-alias-state-warn-primary))}.-\\30 M9JG_bannerInfo{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}.-\\30 M9JG_toolbar{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:10px;flex-wrap:wrap;align-items:flex-end;gap:10px;padding:12px;display:flex}.-\\30 M9JG_field{color:var(--dsw-alias-label-secondary);flex-direction:column;gap:4px;font-size:12px;display:flex}.-\\30 M9JG_fieldGrow{flex:260px}.-\\30 M9JG_field input,.-\\30 M9JG_field select,.-\\30 M9JG_inline select{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;border-radius:7px;padding:6px 8px;font-size:13px}.-\\30 M9JG_field input{width:96px}.-\\30 M9JG_kpis{grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;display:grid}.-\\30 M9JG_card{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:10px;padding:12px 14px}.-\\30 M9JG_card h3{margin:0 0 8px;font-size:13px;font-weight:600}.-\\30 M9JG_cardLabel{color:var(--dsw-alias-label-secondary);font-size:12px}.-\\30 M9JG_cardValue{font-variant-numeric:tabular-nums;margin-top:2px;font-size:20px;font-weight:600}.-\\30 M9JG_cardUnit{color:var(--dsw-alias-label-secondary);margin-left:6px;font-size:12px;font-weight:400}.-\\30 M9JG_cardNote{color:var(--dsw-alias-label-secondary);margin-top:4px;font-size:12px}.-\\30 M9JG_cardHeader{justify-content:space-between;align-items:center;gap:12px;margin-bottom:6px;display:flex}.-\\30 M9JG_cardHeader h3{margin:0}.-\\30 M9JG_inline{color:var(--dsw-alias-label-secondary);align-items:center;gap:6px;font-size:12px;display:flex}.-\\30 M9JG_body{grid-template-columns:minmax(0,1fr) minmax(320px,38%);align-items:start;gap:12px;display:grid}.-\\30 M9JG_main{flex-direction:column;gap:12px;min-width:0;display:flex}.-\\30 M9JG_side{min-width:0}.-\\30 M9JG_detailEmpty{border:1px dashed var(--dsw-alias-border-l1);text-align:center;border-radius:10px;padding:28px}.-\\30 M9JG_scatterWrap{flex-direction:column;gap:4px;display:flex}.-\\30 M9JG_scatter{width:100%;height:auto;overflow:visible}.-\\30 M9JG_gridLine{stroke:var(--dsw-alias-border-l1);stroke-width:1px;stroke-opacity:.6}.-\\30 M9JG_axisLine{stroke:var(--dsw-alias-border-l1)}.-\\30 M9JG_axisText{fill:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;font-size:11px}.-\\30 M9JG_axisTitle{fill:var(--dsw-alias-label-secondary);font-size:11px}.-\\30 M9JG_refLine{stroke:var(--dsw-alias-label-secondary);stroke-dasharray:5 4;stroke-width:1px}.-\\30 M9JG_refLineFaint{stroke:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));stroke-dasharray:2 4;stroke-width:1px}.-\\30 M9JG_refText{fill:var(--dsw-alias-label-secondary);font-size:11px}.-\\30 M9JG_pointGroup{cursor:pointer}.-\\30 M9JG_pointHit{fill:#0000}.-\\30 M9JG_point{stroke-width:2px}.-\\30 M9JG_pointOk{fill:var(--dsw-alias-state-success-primary);stroke:none}.-\\30 M9JG_pointViolated{fill:var(--dsw-alias-state-error-primary);stroke:none}.-\\30 M9JG_pointFailed{fill:none;stroke:var(--dsw-alias-state-error-primary);stroke-width:2px}.-\\30 M9JG_pointPending{fill:var(--dsw-alias-bg-layer-1);stroke:var(--dsw-alias-brand-primary);stroke-dasharray:3 2}.-\\30 M9JG_pointBaseline{fill:var(--dsw-alias-label-secondary);stroke:none}.-\\30 M9JG_pointStopped{fill:var(--dsw-alias-bg-layer-1);stroke:var(--dsw-alias-label-secondary);stroke-dasharray:2 2}.-\\30 M9JG_pointSelected{stroke:var(--dsw-alias-brand-primary);stroke-width:2.5px}.-\\30 M9JG_pointRing{fill:none;stroke:var(--dsw-alias-brand-primary);stroke-width:1.5px}.-\\30 M9JG_pointLabel{fill:var(--dsw-alias-label-secondary);font-size:10px}.-\\30 M9JG_tooltip rect{fill:var(--dsw-alias-bg-layer-2);stroke:var(--dsw-alias-border-l1)}.-\\30 M9JG_tooltipText{fill:var(--dsw-alias-label-primary);font-size:11px}.-\\30 M9JG_legend{color:var(--dsw-alias-label-secondary);flex-wrap:wrap;align-items:center;gap:12px;font-size:12px;display:flex}.-\\30 M9JG_legend>span{align-items:center;gap:5px;display:inline-flex}.-\\30 M9JG_swatch{background:var(--dsw-alias-label-secondary);border-radius:50%;width:9px;height:9px;display:inline-block}.-\\30 M9JG_swatch.-\\30 M9JG_pointOk{background:var(--dsw-alias-state-success-primary)}.-\\30 M9JG_swatch.-\\30 M9JG_pointViolated,.-\\30 M9JG_swatch.-\\30 M9JG_pointFailed{background:var(--dsw-alias-state-error-primary)}.-\\30 M9JG_swatch.-\\30 M9JG_pointPending{background:var(--dsw-alias-bg-layer-1);border:2px dashed var(--dsw-alias-brand-primary)}.-\\30 M9JG_swatch.-\\30 M9JG_pointBaseline{border-radius:1px;transform:rotate(45deg)}.-\\30 M9JG_legendNote{margin-left:auto}.-\\30 M9JG_queue{flex-direction:column;gap:2px;max-height:320px;display:flex;overflow:auto}.-\\30 M9JG_queueRow{font-variant-numeric:tabular-nums;border-radius:6px;grid-template-columns:56px 52px minmax(120px,1.2fr) minmax(70px,.8fr) minmax(70px,.8fr);align-items:center;gap:8px;padding:5px 8px;display:grid}.-\\30 M9JG_queueRow:not(.-\\30 M9JG_queueHead){cursor:pointer}.-\\30 M9JG_queueRow:not(.-\\30 M9JG_queueHead):hover{background:var(--dsw-alias-bg-layer-2)}.-\\30 M9JG_queueRowSelected{outline:1px solid var(--dsw-alias-brand-primary)}.-\\30 M9JG_queueRowFailed{color:var(--dsw-alias-label-secondary)}.-\\30 M9JG_queueHead{color:var(--dsw-alias-label-secondary);font-size:12px}.-\\30 M9JG_queueId{font-weight:600}.-\\30 M9JG_detail{flex-direction:column;gap:10px;max-height:78vh;display:flex;overflow:auto}.-\\30 M9JG_detailHeader{justify-content:space-between;align-items:flex-start;gap:12px;display:flex}.-\\30 M9JG_detailTitle{align-items:center;gap:8px;font-size:16px;font-weight:600;display:flex}.-\\30 M9JG_badge{border-radius:999px;padding:1px 8px;font-size:11px;font-weight:500}.-\\30 M9JG_badgeOk{background:color-mix(in srgb, var(--dsw-alias-state-success-primary) 16%, transparent);color:var(--dsw-alias-state-success-primary)}.-\\30 M9JG_badgeError{background:color-mix(in srgb, var(--dsw-alias-state-error-primary) 16%, transparent);color:var(--dsw-alias-state-error-primary)}.-\\30 M9JG_badgeInfo{background:color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, transparent);color:var(--dsw-alias-brand-text,var(--dsw-alias-brand-primary))}.-\\30 M9JG_detailProgress{min-width:120px;color:var(--dsw-alias-label-secondary);text-align:right;flex-direction:column;gap:4px;font-size:12px;display:flex}.-\\30 M9JG_progressBar{width:100%;height:6px}.-\\30 M9JG_section h4{color:var(--dsw-alias-label-secondary);margin:0 0 6px;font-size:12px;font-weight:600}.-\\30 M9JG_hypothesis{white-space:pre-wrap;margin:0}.-\\30 M9JG_changes{margin:6px 0 0;padding-left:18px}.-\\30 M9JG_table{border-collapse:collapse;font-variant-numeric:tabular-nums;width:100%}.-\\30 M9JG_table th,.-\\30 M9JG_table td{border-bottom:1px solid var(--dsw-alias-border-l1);text-align:left;padding:4px 6px}.-\\30 M9JG_table th{color:var(--dsw-alias-label-secondary);font-size:12px;font-weight:500}.-\\30 M9JG_tabs{border-bottom:1px solid var(--dsw-alias-border-l1);gap:4px;display:flex}.-\\30 M9JG_tab,.-\\30 M9JG_segmented button{color:var(--dsw-alias-label-secondary);font:inherit;cursor:pointer;background:0 0;border:0;border-bottom:2px solid #0000;padding:5px 10px}.-\\30 M9JG_segmented{border:1px solid var(--dsw-alias-border-l1);border-radius:8px;gap:2px;margin-bottom:6px;padding:2px;display:inline-flex}.-\\30 M9JG_segmented button{border-radius:6px}.-\\30 M9JG_tabActive{border-bottom-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary)}.-\\30 M9JG_segmented .-\\30 M9JG_tabActive{background:var(--dsw-alias-bg-layer-2);border-bottom-color:#0000}.-\\30 M9JG_pre{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);font-family:var(--dsh-code-font-family,ui-monospace, monospace);white-space:pre-wrap;word-break:break-word;border-radius:8px;margin:0;padding:8px 10px;font-size:12px}.-\\30 M9JG_preScroll{white-space:pre;max-height:320px;overflow:auto}.-\\30 M9JG_details summary{cursor:pointer;color:var(--dsw-alias-brand-text,var(--dsw-alias-brand-primary));margin-top:6px}.-\\30 M9JG_kv{grid-template-columns:80px 1fr;gap:2px 10px;margin:0 0 6px;font-size:12px;display:grid}.-\\30 M9JG_kv dt{color:var(--dsw-alias-label-secondary)}.-\\30 M9JG_kv dd{word-break:break-all;margin:0}.-\\30 M9JG_artifacts{flex-direction:column;gap:4px;margin:0;padding:0;list-style:none;display:flex}.-\\30 M9JG_artifactKind{min-width:76px;color:var(--dsw-alias-label-secondary);font-size:11px;display:inline-block}.-\\30 M9JG_diff{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);max-height:360px;font-family:var(--dsh-code-font-family,ui-monospace, monospace);border-radius:8px;margin:0;padding:6px 0;font-size:12px;line-height:1.5;overflow:auto}.-\\30 M9JG_diffLine{white-space:pre;padding:0 10px}.-\\30 M9JG_diff_add{background:color-mix(in srgb, var(--dsw-alias-state-success-primary) 16%, transparent)}.-\\30 M9JG_diff_del{background:color-mix(in srgb, var(--dsw-alias-state-error-primary) 16%, transparent)}.-\\30 M9JG_diff_hunk{color:var(--dsw-alias-brand-text,var(--dsw-alias-brand-primary))}.-\\30 M9JG_diff_meta{color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary))}.-\\30 M9JG_diff_ctx{color:var(--dsw-alias-label-secondary)}.-\\30 M9JG_intro{margin:0 0 12px;font-size:12px}.-\\30 M9JG_statusLine{flex-wrap:wrap;gap:4px 18px;margin-top:-6px;font-size:12px;display:flex}.-\\30 M9JG_form{grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px 14px;margin-bottom:12px;display:grid}.-\\30 M9JG_form .-\\30 M9JG_field input,.-\\30 M9JG_form .-\\30 M9JG_field select{width:100%;min-width:0}.-\\30 M9JG_field .-\\30 M9JG_hint{color:var(--dsw-alias-label-secondary);font-size:11px}.-\\30 M9JG_fieldWide{grid-column:1/-1}.-\\30 M9JG_editor{border:1px dashed var(--dsw-alias-border-l1);border-radius:10px;margin-bottom:12px;padding:12px}.-\\30 M9JG_actions{flex-wrap:wrap;gap:8px;display:flex}.-\\30 M9JG_buttonSmall{padding:2px 8px;font-size:12px}.-\\30 M9JG_rowActions{flex-wrap:wrap;gap:6px;display:flex}.-\\30 M9JG_tableWrap{overflow-x:auto}.-\\30 M9JG_cellName{align-items:center;gap:6px;font-weight:600;display:flex}.-\\30 M9JG_cellStatus{white-space:nowrap;align-items:center;gap:5px;display:inline-flex}.-\\30 M9JG_cellDetail{max-width:280px;font-size:11px;font-weight:400}.-\\30 M9JG_report{white-space:pre-wrap;word-break:break-word;border-radius:8px;margin:0 0 12px;padding:8px 10px;font-size:12px}.-\\30 M9JG_reportTitle{margin-bottom:4px;font-weight:600}.-\\30 M9JG_reportOk{background:color-mix(in srgb, var(--dsw-alias-state-success-primary) 12%, transparent)}.-\\30 M9JG_reportWarn{background:color-mix(in srgb, var(--dsw-alias-state-warn-primary) 14%, transparent)}.-\\30 M9JG_reportError{background:color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent);color:var(--dsw-alias-state-error-primary)}.-\\30 M9JG_deployLog{max-height:260px;margin-top:6px}.-\\30 M9JG_badge,.-\\30 M9JG_nowrap,.-\\30 M9JG_cellName{white-space:nowrap}.-\\30 M9JG_rowActions{flex-wrap:nowrap}.-\\30 M9JG_table th:last-child,.-\\30 M9JG_table td:last-child{white-space:nowrap}.-\\30 M9JG_gpuCell{min-width:190px}.-\\30 M9JG_cellAddress{overflow-wrap:anywhere;min-width:220px;max-width:260px}.-\\30 M9JG_wizard{margin-bottom:12px}.-\\30 M9JG_stepper{flex-wrap:wrap;gap:4px;margin:0 0 12px;padding:0;list-style:none;display:flex}.-\\30 M9JG_step{border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);font:inherit;cursor:pointer;background:0 0;border-radius:999px;align-items:center;gap:6px;padding:5px 10px;display:inline-flex}.-\\30 M9JG_stepNumber{background:var(--dsw-alias-bg-layer-2);border-radius:50%;justify-content:center;align-items:center;width:18px;height:18px;font-size:11px;display:inline-flex}.-\\30 M9JG_stepActive{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary)}.-\\30 M9JG_stepActive .-\\30 M9JG_stepNumber{background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-inverted)}.-\\30 M9JG_stepBroken:not(.-\\30 M9JG_stepActive){border-color:var(--dsw-alias-state-error-primary)}.-\\30 M9JG_codeArea{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);width:100%;color:var(--dsw-alias-label-primary);font-family:var(--dsh-code-font-family,ui-monospace, monospace);resize:vertical;border-radius:8px;padding:8px 10px;font-size:12px;line-height:1.5}.-\\30 M9JG_sectionTitle{color:var(--dsw-alias-label-secondary);margin-top:6px;font-size:12px;font-weight:600}.-\\30 M9JG_rowsTable{overflow-x:auto}.-\\30 M9JG_rowsTable input,.-\\30 M9JG_inlineRows input,.-\\30 M9JG_growInput{width:100%;min-width:90px}.-\\30 M9JG_inlineRows{grid-template-columns:1fr 1fr 1fr 1fr 110px auto;align-items:end;gap:8px;display:grid}.-\\30 M9JG_fileChips{flex-wrap:wrap;gap:6px;display:flex}.-\\30 M9JG_chip{border:1px solid var(--dsw-alias-border-l1);border-radius:999px;align-items:center;gap:6px;padding:2px 8px;font-size:12px;display:inline-flex}.-\\30 M9JG_hiddenInput{display:none}.-\\30 M9JG_pathField{align-items:center;gap:6px;display:flex}.-\\30 M9JG_pathField input{flex:auto;min-width:0}.-\\30 M9JG_modalOverlay{z-index:50;background:#0000008c;justify-content:center;align-items:center;padding:24px;display:flex;position:fixed;inset:0}.-\\30 M9JG_dialog{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:12px;flex-direction:column;gap:10px;width:min(760px,100%);max-height:100%;padding:14px 16px;display:flex;box-shadow:0 18px 48px #00000073}.-\\30 M9JG_dialogHeader{justify-content:space-between;align-items:center;gap:12px;display:flex}.-\\30 M9JG_dialogHeader h3{margin:0;font-size:14px;font-weight:600}.-\\30 M9JG_dialog .-\\30 M9JG_toolbar{align-items:flex-end}.-\\30 M9JG_crumbs{overflow-wrap:anywhere;font-size:12px}.-\\30 M9JG_filter{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;border-radius:7px;padding:5px 8px;font-size:12px}.-\\30 M9JG_dialogList{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);border-radius:8px;min-height:160px;max-height:320px;overflow-y:auto}.-\\30 M9JG_pickerRow{cursor:pointer;align-items:center;gap:8px;padding:4px 10px;display:flex}.-\\30 M9JG_pickerRow:hover,.-\\30 M9JG_pickerRowSelected{background:color-mix(in srgb, var(--dsw-alias-brand-primary) 18%, transparent)}.-\\30 M9JG_pickerFile{color:var(--dsw-alias-label-secondary)}.-\\30 M9JG_pickerName{text-overflow:ellipsis;white-space:nowrap;flex:auto;overflow:hidden}.-\\30 M9JG_dialogFooter{align-items:center;gap:8px;display:flex}.-\\30 M9JG_pickerCurrent{text-overflow:ellipsis;white-space:nowrap;min-width:0;color:var(--dsw-alias-label-secondary);flex:auto;overflow:hidden}.-\\30 M9JG_trustBox{cursor:pointer;align-items:flex-start;gap:8px;margin-top:6px;display:flex}.-\\30 M9JG_trustBox .-\\30 M9JG_link{margin-left:8px}";
		const tagId = "dsh-era/EraPanel.module.css";
		if (typeof document !== "undefined" && document.querySelector("style[data-plugin-css=" + JSON.stringify(tagId) + "]") === null) {
			const tag = document.createElement("style");
			tag.dataset.plugin = "dsh-era";
			tag.dataset.pluginCss = tagId;
			tag.textContent = css;
			document.head.appendChild(tag);
		}
		var EraPanel_module_css_default = {
			"tooltip": "-0M9JG_tooltip",
			"wizard": "-0M9JG_wizard",
			"errorText": "-0M9JG_errorText",
			"reportTitle": "-0M9JG_reportTitle",
			"point": "-0M9JG_point",
			"diff_hunk": "-0M9JG_diff_hunk",
			"detailEmpty": "-0M9JG_detailEmpty",
			"badge": "-0M9JG_badge",
			"queueRowSelected": "-0M9JG_queueRowSelected",
			"nowrap": "-0M9JG_nowrap",
			"queueRow": "-0M9JG_queueRow",
			"fieldWide": "-0M9JG_fieldWide",
			"gpuCell": "-0M9JG_gpuCell",
			"card": "-0M9JG_card",
			"trustBox": "-0M9JG_trustBox",
			"header": "-0M9JG_header",
			"okText": "-0M9JG_okText",
			"rowsTable": "-0M9JG_rowsTable",
			"pointViolated": "-0M9JG_pointViolated",
			"tab": "-0M9JG_tab",
			"editor": "-0M9JG_editor",
			"pointOk": "-0M9JG_pointOk",
			"reportError": "-0M9JG_reportError",
			"tableWrap": "-0M9JG_tableWrap",
			"bannerInfo": "-0M9JG_bannerInfo",
			"crumbs": "-0M9JG_crumbs",
			"cardHeader": "-0M9JG_cardHeader",
			"filter": "-0M9JG_filter",
			"bannerWarn": "-0M9JG_bannerWarn",
			"pointHit": "-0M9JG_pointHit",
			"queue": "-0M9JG_queue",
			"stepNumber": "-0M9JG_stepNumber",
			"chip": "-0M9JG_chip",
			"scatterWrap": "-0M9JG_scatterWrap",
			"section": "-0M9JG_section",
			"gridLine": "-0M9JG_gridLine",
			"detailHeader": "-0M9JG_detailHeader",
			"report": "-0M9JG_report",
			"kpis": "-0M9JG_kpis",
			"cellName": "-0M9JG_cellName",
			"cardValue": "-0M9JG_cardValue",
			"queueId": "-0M9JG_queueId",
			"detailTitle": "-0M9JG_detailTitle",
			"diff_meta": "-0M9JG_diff_meta",
			"button": "-0M9JG_button",
			"pointStopped": "-0M9JG_pointStopped",
			"growInput": "-0M9JG_growInput",
			"segmented": "-0M9JG_segmented",
			"axisTitle": "-0M9JG_axisTitle",
			"dialogList": "-0M9JG_dialogList",
			"fieldGrow": "-0M9JG_fieldGrow",
			"refLineFaint": "-0M9JG_refLineFaint",
			"stepActive": "-0M9JG_stepActive",
			"changes": "-0M9JG_changes",
			"codeArea": "-0M9JG_codeArea",
			"axisText": "-0M9JG_axisText",
			"swatch": "-0M9JG_swatch",
			"targetChip": "-0M9JG_targetChip",
			"legendNote": "-0M9JG_legendNote",
			"detailProgress": "-0M9JG_detailProgress",
			"stepBroken": "-0M9JG_stepBroken",
			"pathField": "-0M9JG_pathField",
			"pointGroup": "-0M9JG_pointGroup",
			"buttonDanger": "-0M9JG_buttonDanger",
			"field": "-0M9JG_field",
			"diff_del": "-0M9JG_diff_del",
			"pointRing": "-0M9JG_pointRing",
			"dialog": "-0M9JG_dialog",
			"pickerFile": "-0M9JG_pickerFile",
			"pointPending": "-0M9JG_pointPending",
			"cellAddress": "-0M9JG_cellAddress",
			"dot": "-0M9JG_dot",
			"scatter": "-0M9JG_scatter",
			"queueRowFailed": "-0M9JG_queueRowFailed",
			"form": "-0M9JG_form",
			"dialogHeader": "-0M9JG_dialogHeader",
			"axisLine": "-0M9JG_axisLine",
			"inlineRows": "-0M9JG_inlineRows",
			"headerSide": "-0M9JG_headerSide",
			"pinned": "-0M9JG_pinned",
			"pointSelected": "-0M9JG_pointSelected",
			"badgeError": "-0M9JG_badgeError",
			"intro": "-0M9JG_intro",
			"body": "-0M9JG_body",
			"legend": "-0M9JG_legend",
			"buttonSmall": "-0M9JG_buttonSmall",
			"inline": "-0M9JG_inline",
			"pointFailed": "-0M9JG_pointFailed",
			"tooltipText": "-0M9JG_tooltipText",
			"reportOk": "-0M9JG_reportOk",
			"queueHead": "-0M9JG_queueHead",
			"badgeInfo": "-0M9JG_badgeInfo",
			"pickerCurrent": "-0M9JG_pickerCurrent",
			"bannerError": "-0M9JG_bannerError",
			"pointLabel": "-0M9JG_pointLabel",
			"rowActions": "-0M9JG_rowActions",
			"diff_ctx": "-0M9JG_diff_ctx",
			"reportWarn": "-0M9JG_reportWarn",
			"fileChips": "-0M9JG_fileChips",
			"muted": "-0M9JG_muted",
			"hint": "-0M9JG_hint",
			"hiddenInput": "-0M9JG_hiddenInput",
			"mono": "-0M9JG_mono",
			"hypothesis": "-0M9JG_hypothesis",
			"stepper": "-0M9JG_stepper",
			"pickerRow": "-0M9JG_pickerRow",
			"tabs": "-0M9JG_tabs",
			"artifacts": "-0M9JG_artifacts",
			"title": "-0M9JG_title",
			"dotError": "-0M9JG_dotError",
			"cardNote": "-0M9JG_cardNote",
			"preScroll": "-0M9JG_preScroll",
			"deployLog": "-0M9JG_deployLog",
			"sectionTitle": "-0M9JG_sectionTitle",
			"statusLine": "-0M9JG_statusLine",
			"cellDetail": "-0M9JG_cellDetail",
			"progressBar": "-0M9JG_progressBar",
			"buttonPrimary": "-0M9JG_buttonPrimary",
			"tabActive": "-0M9JG_tabActive",
			"modalOverlay": "-0M9JG_modalOverlay",
			"pickerName": "-0M9JG_pickerName",
			"cardUnit": "-0M9JG_cardUnit",
			"toolbar": "-0M9JG_toolbar",
			"cardLabel": "-0M9JG_cardLabel",
			"refText": "-0M9JG_refText",
			"detail": "-0M9JG_detail",
			"artifactKind": "-0M9JG_artifactKind",
			"dialogFooter": "-0M9JG_dialogFooter",
			"refLine": "-0M9JG_refLine",
			"diff_add": "-0M9JG_diff_add",
			"link": "-0M9JG_link",
			"details": "-0M9JG_details",
			"banner": "-0M9JG_banner",
			"pointBaseline": "-0M9JG_pointBaseline",
			"dotOk": "-0M9JG_dotOk",
			"root": "-0M9JG_root",
			"pickerRowSelected": "-0M9JG_pickerRowSelected",
			"cellStatus": "-0M9JG_cellStatus",
			"table": "-0M9JG_table",
			"badgeOk": "-0M9JG_badgeOk",
			"pre": "-0M9JG_pre",
			"diffLine": "-0M9JG_diffLine",
			"step": "-0M9JG_step",
			"actions": "-0M9JG_actions",
			"diff": "-0M9JG_diff",
			"main": "-0M9JG_main",
			"side": "-0M9JG_side",
			"kv": "-0M9JG_kv"
		};
		// src/client/components/DiffView.tsx
		function parseDiff(text) {
			return text.split("\n").filter((line, index, all) => !(index === all.length - 1 && line === "")).map((line) => {
				if (line.startsWith("@@")) return {
					kind: "hunk",
					text: line
				};
				if (line.startsWith("+")) return {
					kind: "add",
					text: line.slice(1)
				};
				if (line.startsWith("-")) return {
					kind: "del",
					text: line.slice(1)
				};
				if (line.startsWith("---") || line.startsWith("+++")) return {
					kind: "meta",
					text: line
				};
				return {
					kind: "ctx",
					text: line.startsWith(" ") ? line.slice(1) : line
				};
			});
		}
		/** A unified diff rendered line by line (additions and removals highlighted). */
		function DiffView({ text, emptyText }) {
			if (!text.trim()) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				className: EraPanel_module_css_default.muted,
				children: emptyText
			});
			const lines = parseDiff(text);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
				className: EraPanel_module_css_default.diff,
				children: lines.map((line, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: `${EraPanel_module_css_default.diffLine} ${EraPanel_module_css_default[`diff_${line.kind}`] ?? ""}`,
					children: line.text
				}, index))
			});
		}
		// src/client/format.ts
		function fmtValue(value, digits = 4) {
			if (value === null || value === void 0 || !Number.isFinite(value)) return "–";
			return Number(value.toPrecision(Math.abs(value) >= 1e3 ? 7 : digits)).toString();
		}
		function fmtDelta(delta, digits = 4) {
			if (delta === null || delta === void 0 || !Number.isFinite(delta)) return "–";
			const text = fmtValue(Math.abs(delta), digits);
			return delta > 0 ? `+${text}` : delta < 0 ? `−${text}` : text;
		}
		/** "3/5" rounds of a search. An original entry reports no rounds: then `none` ("未提供"),
		* never a made-up count. */
		function fmtRounds(run, none) {
			return run.iterations ? `${run.iterations.completed}/${run.iterations.total}` : none;
		}
		function fmtTime(iso) {
			if (!iso) return "–";
			const date = new Date(iso);
			if (Number.isNaN(date.getTime())) return iso;
			return date.toLocaleTimeString([], {
				hour: "2-digit",
				minute: "2-digit",
				second: "2-digit"
			});
		}
		function fmtDuration(seconds) {
			if (seconds === null || seconds === void 0 || !Number.isFinite(seconds)) return "–";
			if (seconds < 60) return `${seconds.toFixed(seconds < 10 ? 1 : 0)}s`;
			const minutes = Math.floor(seconds / 60);
			if (minutes < 60) return `${minutes}m ${Math.round(seconds - minutes * 60)}s`;
			const hours = Math.floor(minutes / 60);
			return `${hours}h ${minutes - hours * 60}m`;
		}
		/** Seconds between two ISO timestamps. */
		function secondsBetween(start, end) {
			if (!start || !end) return null;
			const ms = new Date(end).getTime() - new Date(start).getTime();
			return Number.isFinite(ms) ? Math.max(0, ms / 1e3) : null;
		}
		function fmtBytes(bytes) {
			if (bytes === null || bytes === void 0) return "";
			if (bytes < 1024) return `${bytes} B`;
			if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
			return `${(bytes / 1048576).toFixed(1)} MB`;
		}
		const round1 = (value) => Math.round(value * 10) / 10;
		/** One line for a server's GPUs; null when the server reports none. */
		function gpuSummary(gpus) {
			if (gpus.length === 0) return null;
			const counts = /* @__PURE__ */ new Map();
			for (const gpu of gpus) {
				const name = gpu.name.replace(/^NVIDIA\s+/i, "");
				counts.set(name, (counts.get(name) ?? 0) + 1);
			}
			const names = [...counts].map(([name, count]) => count > 1 ? `${name} ×${count}` : name).join("、");
			const usedMb = gpus.reduce((sum, gpu) => sum + (gpu.memory_used_mb ?? 0), 0);
			const totalMb = gpus.reduce((sum, gpu) => sum + gpu.memory_total_mb, 0);
			const reporting = gpus.filter((gpu) => gpu.utilization_pct !== void 0);
			const util = reporting.length === 0 ? 0 : Math.round(reporting.reduce((sum, gpu) => sum + (gpu.utilization_pct ?? 0), 0) / reporting.length);
			return {
				names,
				usedGb: round1(usedMb / 1024),
				totalGb: round1(totalMb / 1024),
				util
			};
		}
		/** "Nice" tick candidates covering [low, high] (about `count` ticks). */
		function niceTicks(low, high, count = 5) {
			if (!Number.isFinite(low) || !Number.isFinite(high)) return [];
			if (high === low) high = low + 1;
			const step0 = (high - low) / Math.max(1, count);
			const magnitude = 10 ** Math.floor(Math.log10(step0));
			const residual = step0 / magnitude;
			const step = (residual >= 5 ? 10 : residual >= 2 ? 5 : residual >= 1 ? 2 : 1) * magnitude;
			const start = Math.ceil(low / step) * step;
			const ticks = [];
			for (let value = start; value <= high + step * 1e-9; value += step) ticks.push(Number(value.toPrecision(12)));
			return ticks;
		}
		// src/client/components/CandidatePanel.tsx
		const ACTIVE = /* @__PURE__ */ new Set([
			"queued",
			"generating",
			"executing",
			"evaluating"
		]);
		/** One candidate: hypothesis, metrics with guard verdicts, code diff, config, log, artifacts. */
		function CandidatePanel(props) {
			const { detail, loading, error, parentMetrics, baselineMetrics, loadFile, onSelect, t } = props;
			const [tab, setTab] = (0, react.useState)("diff");
			const [diffTarget, setDiffTarget] = (0, react.useState)("parent");
			const [preview, setPreview] = (0, react.useState)(null);
			const [previewError, setPreviewError] = (0, react.useState)(null);
			(0, react.useEffect)(() => {
				setTab("diff");
				setDiffTarget("parent");
				setPreview(null);
				setPreviewError(null);
			}, [detail?.candidate_id]);
			if (loading && detail === null) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: EraPanel_module_css_default.muted,
				children: t("loading")
			});
			if (error) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: `${EraPanel_module_css_default.banner} ${EraPanel_module_css_default.bannerError}`,
				children: error
			});
			if (detail === null) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: `${EraPanel_module_css_default.detailEmpty} ${EraPanel_module_css_default.muted}`,
				children: t("pickCandidate")
			});
			const failure = detail.failure;
			const baselineDeltas = baselineMetrics ? Object.keys(detail.metrics).map((name) => {
				return `${name} ${fmtDelta((detail.metrics[name] ?? NaN) - (baselineMetrics[name] ?? NaN))}`;
			}) : [];
			const duration = secondsBetween(detail.started_at ?? null, detail.finished_at ?? null);
			const stateKey = `cstate_${detail.state}`;
			const active = ACTIVE.has(detail.state);
			const openFile = async (path) => {
				setPreviewError(null);
				try {
					const file = await loadFile(path);
					if (file.encoding !== "utf-8") {
						setPreviewError(t("binaryFile", { size: fmtBytes(file.size_bytes) }));
						return;
					}
					setPreview({
						title: file.path,
						text: file.content,
						truncated: file.truncated
					});
				} catch (err) {
					setPreviewError(err instanceof Error ? err.message : String(err));
				}
			};
			const logPath = detail.artifacts.find((a) => a.kind === "log")?.path ?? detail.attempts[0]?.log_path ?? null;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.detail,
				"data-testid": "era-detail",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("header", {
						className: EraPanel_module_css_default.detailHeader,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.detailTitle,
							children: [detail.candidate_id, /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: `${EraPanel_module_css_default.badge} ${detail.state === "failed" ? EraPanel_module_css_default.badgeError : active ? EraPanel_module_css_default.badgeInfo : EraPanel_module_css_default.badgeOk}`,
								children: t(stateKey)
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.muted,
							children: [
								t("round", { n: detail.iteration }),
								" · ",
								t("parent"),
								":",
								" ",
								detail.parent_id ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: EraPanel_module_css_default.link,
									onClick: () => onSelect(detail.parent_id),
									children: detail.parent_id
								}) : "–",
								duration !== null ? ` · ${fmtDuration(duration)}` : "",
								detail.cached ? ` · ${t("cachedScore")}` : ""
							]
						})] }), detail.epoch !== null && detail.epochs && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.detailProgress,
							children: [t("epoch", {
								done: detail.epoch,
								total: detail.epochs
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("progress", {
								className: EraPanel_module_css_default.progressBar,
								max: detail.epochs,
								value: detail.epoch
							})]
						})]
					}),
					failure && detail.state === "failed" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: `${EraPanel_module_css_default.banner} ${EraPanel_module_css_default.bannerError}`,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("b", { children: t("failedAt", { stage: failure.stage }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
							className: EraPanel_module_css_default.pre,
							children: failure.reason
						})]
					}),
					failure && detail.state === "stopped" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: `${EraPanel_module_css_default.banner} ${EraPanel_module_css_default.bannerInfo}`,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("b", { children: t("stoppedByUser") })
					}),
					detail.score_reason && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: `${EraPanel_module_css_default.banner} ${EraPanel_module_css_default.bannerWarn}`,
						children: detail.score_reason
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: EraPanel_module_css_default.section,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", { children: t("hypothesis") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: EraPanel_module_css_default.hypothesis,
								children: detail.hypothesis || /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: EraPanel_module_css_default.muted,
									children: t("noHypothesis")
								})
							}),
							detail.changes.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
								className: EraPanel_module_css_default.changes,
								children: detail.changes.map((change, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", { children: change }, index))
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: EraPanel_module_css_default.section,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", { children: t("metrics") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("table", {
								className: EraPanel_module_css_default.table,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("metric") }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: detail.candidate_id }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("th", { children: ["Δ ", t("vsParent")] }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("guards") })
								] }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tbody", { children: [Object.entries(detail.metrics).length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("tr", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
									colSpan: 4,
									className: EraPanel_module_css_default.muted,
									children: active ? t("waitingForEval") : t("noMetrics")
								}) }), Object.entries(detail.metrics).map(([name, value]) => {
									const guard = detail.guards.find((g) => g.metric === name);
									const parentValue = parentMetrics?.[name];
									return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: name === detail.primary_metric ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("b", { children: name }) : name }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: fmtValue(value) }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
											className: EraPanel_module_css_default.muted,
											children: parentValue === void 0 ? "–" : fmtDelta(value - parentValue)
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
											className: guard ? guard.passed ? EraPanel_module_css_default.okText : EraPanel_module_css_default.errorText : EraPanel_module_css_default.muted,
											children: guard ? `${guard.op} ${fmtValue(guard.value, 3)} · ${guard.passed ? t("passed") : t("violated")}` : ""
										})
									] }, name);
								})] })]
							}),
							detail.guards.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: EraPanel_module_css_default.muted,
								children: t("noGuards")
							}),
							baselineDeltas.length > 0 && detail.parent_id !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: EraPanel_module_css_default.muted,
								children: [
									t("vsBaseline"),
									": ",
									baselineDeltas.join(" · ")
								]
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("nav", {
						className: EraPanel_module_css_default.tabs,
						role: "tablist",
						children: [
							"diff",
							"config",
							"log",
							"artifacts"
						].map((name) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							role: "tab",
							"aria-selected": tab === name,
							className: `${EraPanel_module_css_default.tab} ${tab === name ? EraPanel_module_css_default.tabActive : ""}`,
							onClick: () => setTab(name),
							children: t(`tab_${name}`)
						}, name))
					}),
					tab === "diff" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: EraPanel_module_css_default.section,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: EraPanel_module_css_default.segmented,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: diffTarget === "parent" ? EraPanel_module_css_default.tabActive : "",
									onClick: () => setDiffTarget("parent"),
									children: t("diff", { id: detail.parent_id ?? "C00" })
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: diffTarget === "baseline" ? EraPanel_module_css_default.tabActive : "",
									onClick: () => setDiffTarget("baseline"),
									children: t("diffBaseline")
								})]
							}),
							diffTarget === "parent" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(DiffView, {
								text: detail.diff_vs_parent,
								emptyText: t("noDiff")
							}) : detail.candidate_id === "C00" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: EraPanel_module_css_default.muted,
								children: t("isBaseline")
							}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(DiffView, {
								text: detail.diff_vs_baseline,
								emptyText: t("noDiff")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
								className: EraPanel_module_css_default.details,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("summary", { children: t("programPath", { path: detail.program_path || "program" }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
									className: EraPanel_module_css_default.pre,
									children: detail.program
								})]
							})
						]
					}),
					tab === "config" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: EraPanel_module_css_default.section,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dl", {
							className: EraPanel_module_css_default.kv,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "model" }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: detail.model || "–" }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "commit" }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
									className: EraPanel_module_css_default.mono,
									children: detail.commit ?? "–"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "program" }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
									className: EraPanel_module_css_default.mono,
									children: detail.program_hash ? `${detail.program_hash.slice(0, 16)}…` : "–"
								}),
								detail.seed !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: "seed" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: detail.seed })] })
							]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
							className: EraPanel_module_css_default.pre,
							children: JSON.stringify(detail.config, null, 2)
						})]
					}),
					tab === "log" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: EraPanel_module_css_default.section,
						children: [previewError && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: `${EraPanel_module_css_default.banner} ${EraPanel_module_css_default.bannerError}`,
							children: previewError
						}), preview ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.muted,
							children: [preview.title, preview.truncated ? ` · ${t("truncated")}` : ""]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
							className: `${EraPanel_module_css_default.pre} ${EraPanel_module_css_default.preScroll}`,
							children: preview.text
						})] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
							className: `${EraPanel_module_css_default.pre} ${EraPanel_module_css_default.preScroll}`,
							children: detail.log_tail || (active ? t("running") : t("noLog"))
						}), logPath && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: EraPanel_module_css_default.button,
							onClick: () => void openFile(logPath),
							children: t("loadFullLog")
						})] })]
					}),
					tab === "artifacts" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: EraPanel_module_css_default.section,
						children: [previewError && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: `${EraPanel_module_css_default.banner} ${EraPanel_module_css_default.bannerError}`,
							children: previewError
						}), preview ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.muted,
							children: [preview.title, preview.truncated ? ` · ${t("truncated")}` : ""]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
							className: `${EraPanel_module_css_default.pre} ${EraPanel_module_css_default.preScroll}`,
							children: preview.text
						})] }) : detail.artifacts.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: EraPanel_module_css_default.muted,
							children: t("noArtifacts")
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
							className: EraPanel_module_css_default.artifacts,
							children: detail.artifacts.map((artifact) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", { children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: EraPanel_module_css_default.artifactKind,
									children: artifact.kind
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: EraPanel_module_css_default.link,
									onClick: () => void openFile(artifact.path),
									children: artifact.path
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: EraPanel_module_css_default.muted,
									children: artifact.label ? ` · ${artifact.label}` : ""
								})
							] }, artifact.path))
						})]
					})
				]
			});
		}
		// src/client/components/Field.tsx
		/** A labelled form control (the label wraps the control, so clicking the text focuses it). */
		function Field({ label, hint, wide, grow, children }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
				className: `${EraPanel_module_css_default.field} ${wide ? EraPanel_module_css_default.fieldWide : ""} ${grow ? EraPanel_module_css_default.fieldGrow : ""}`,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: label }),
					children,
					hint ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: EraPanel_module_css_default.hint,
						children: hint
					}) : null
				]
			});
		}
		// src/client/components/PathPicker.tsx
		/**
		* The directory picker: one dialog for every path field of the dashboard.
		*
		* A field asks `pickPath({ title, mode, target, start })` and receives the chosen path or null.
		* The folders come from the host route `fs.list`: through the ERA service of an online server,
		* over ssh for a server without the service yet, or from this machine when no server is named.
		*/
		/** A draft of a `local` target: the host lists this machine's own folders. */
		const THIS_MACHINE = {
			name: "",
			kind: "local",
			serviceUrl: "http://127.0.0.1:18765",
			sshHost: "",
			remotePort: 18765,
			localPort: 18766,
			sshArgs: [],
			pythonBin: "",
			tasksDir: "",
			userTasksDir: "",
			runsDir: "",
			logDir: ""
		};
		const PathPickerContext = (0, react.createContext)(() => Promise.resolve(null));
		/** The dialog opener every page uses. */
		function usePathPicker() {
			return (0, react.useContext)(PathPickerContext);
		}
		/** Renders the dialog; put it once around the pages (the shell does). */
		function PathPickerProvider({ api, t, targets, children }) {
			const [open, setOpen] = (0, react.useState)(null);
			const pick = (0, react.useCallback)((request) => new Promise((resolve) => setOpen({
				...request,
				resolve
			})), []);
			const close = (path) => {
				open?.resolve(path);
				setOpen(null);
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(PathPickerContext.Provider, {
				value: pick,
				children: [children, open !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PathPickerDialog, {
					api,
					t,
					request: open,
					targets,
					onClose: close
				})]
			});
		}
		/** The separator a path is written with, and its crumbs (`C:` › `Users` on Windows, `/` › `home` otherwise). */
		function crumbsOf(path) {
			return {
				separator: path.includes("\\") && !path.slice(2).includes("/") ? "\\" : "/",
				parts: path.split(/[\\/]/).filter((part) => part !== "")
			};
		}
		function joinPath(path, name) {
			const { separator } = crumbsOf(path);
			return path.endsWith(separator) ? `${path}${name}` : `${path}${separator}${name}`;
		}
		/** How a listing is fetched: by server name, by a draft, or a draft of this machine. */
		function whereOf(choice, draft) {
			if (choice === "machine") return { draft: THIS_MACHINE };
			if (choice === "draft" && draft !== void 0) return { draft };
			return { target: choice };
		}
		function PathPickerDialog({ api, t, request, targets, onClose }) {
			const choices = (0, react.useMemo)(() => {
				const list = targets.map((target) => ({
					id: target.name,
					label: target.name
				}));
				if (request.target?.draft !== void 0) list.unshift({
					id: "draft",
					label: t("pickerDraftServer")
				});
				list.unshift({
					id: "machine",
					label: t("pickerThisMachine")
				});
				return list;
			}, [
				targets,
				request.target?.draft,
				t
			]);
			const initial = request.target?.draft !== void 0 ? "draft" : request.target?.name ?? "machine";
			const [choice, setChoice] = (0, react.useState)(initial);
			const [listing, setListing] = (0, react.useState)(null);
			const [pathInput, setPathInput] = (0, react.useState)(request.start ?? "~");
			const [selected, setSelected] = (0, react.useState)(null);
			const [filter, setFilter] = (0, react.useState)("");
			const [error, setError] = (0, react.useState)(null);
			const [loading, setLoading] = (0, react.useState)(false);
			const [newName, setNewName] = (0, react.useState)("");
			const draft = choice === "draft" ? request.target?.draft : void 0;
			const current = selected ?? listing?.path ?? pathInput;
			const load = (0, react.useCallback)(async (path) => {
				setLoading(true);
				setError(null);
				try {
					const base = whereOf(choice, draft);
					const result = await api.fsList({
						...base,
						path,
						files: request.mode === "file"
					});
					setListing(result);
					setPathInput(result.path);
					setSelected(null);
				} catch (err) {
					setError(describeError(err));
				} finally {
					setLoading(false);
				}
			}, [
				api,
				choice,
				draft,
				request.mode
			]);
			(0, react.useEffect)(() => {
				load(request.start && choice === initial ? request.start : "~");
			}, [choice]);
			const enter = (entry) => {
				if (entry === null || entry.kind !== "dir") return;
				load(entry.path);
			};
			const choose = () => {
				if (request.mode === "file" && selected !== null && selected !== listing?.path) {
					if ((listing?.entries.find((item) => item.path === selected))?.kind === "file") {
						onClose(selected);
						return;
					}
				}
				if (selected !== null) onClose(selected);
				else onClose(listing?.path ?? (pathInput.trim() || null));
			};
			const shown = (0, react.useMemo)(() => {
				const entries = listing?.entries ?? [];
				const needle = filter.trim().toLowerCase();
				return needle === "" ? entries : entries.filter((entry) => entry.name.toLowerCase().includes(needle));
			}, [listing, filter]);
			const createFolder = async () => {
				const name = newName.trim();
				if (name === "" || listing === null) return;
				try {
					const base = whereOf(choice, draft);
					const made = await api.fsMkdir({
						...base,
						path: joinPath(listing.path, name)
					});
					setNewName("");
					await load(made.path);
					setSelected(made.path);
				} catch (err) {
					setError(describeError(err));
				}
			};
			const crumbs = crumbsOf(listing?.path ?? pathInput);
			const sep = crumbs.separator;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: EraPanel_module_css_default.modalOverlay,
				role: "presentation",
				onKeyDown: (event) => event.key === "Escape" && onClose(null),
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: EraPanel_module_css_default.dialog,
					role: "dialog",
					"aria-modal": "true",
					"aria-label": request.title,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.dialogHeader,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: request.title }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: EraPanel_module_css_default.link,
								onClick: () => onClose(null),
								"aria-label": t("cancel"),
								children: "✕"
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.toolbar,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
									className: EraPanel_module_css_default.field,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("pickerServer") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
										value: choice,
										onChange: (event) => setChoice(event.target.value),
										children: choices.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: item.id,
											children: item.label
										}, item.id))
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
									className: `${EraPanel_module_css_default.field} ${EraPanel_module_css_default.fieldGrow}`,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("pickerPath") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										value: pathInput,
										onChange: (event) => setPathInput(event.target.value),
										onKeyDown: (event) => event.key === "Enter" && void load(pathInput.trim()),
										className: EraPanel_module_css_default.mono
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: EraPanel_module_css_default.button,
									onClick: () => listing?.parent && void load(listing.parent),
									disabled: listing?.parent == null,
									children: t("pickerUp")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: EraPanel_module_css_default.button,
									onClick: () => listing && void load(listing.home),
									children: t("pickerHome")
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: EraPanel_module_css_default.crumbs,
							"aria-label": "breadcrumb",
							children: crumbs.parts.length === 0 ? sep : crumbs.parts.map((part, index) => {
								const upTo = crumbs.parts.slice(0, index + 1).join(sep);
								const target = sep === "\\" && index === 0 ? `${upTo}${sep}` : `${sep}${upTo}`;
								return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [index > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: EraPanel_module_css_default.muted,
									children: " › "
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: EraPanel_module_css_default.link,
									onClick: () => void load(target),
									children: part
								})] }, upTo);
							})
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							className: EraPanel_module_css_default.filter,
							value: filter,
							onChange: (event) => setFilter(event.target.value),
							placeholder: t("pickerFilter")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.dialogList,
							children: [
								loading && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: EraPanel_module_css_default.muted,
									children: t("loading")
								}),
								error !== null && !loading && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: EraPanel_module_css_default.errorText,
									children: error
								}),
								!loading && error === null && shown.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: EraPanel_module_css_default.muted,
									children: t("pickerEmpty")
								}),
								shown.map((entry) => {
									const pickable = entry.kind === "dir" || request.mode === "file";
									return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										role: "option",
										"aria-selected": selected === entry.path,
										className: `${EraPanel_module_css_default.pickerRow} ${selected === entry.path ? EraPanel_module_css_default.pickerRowSelected : ""} ${entry.kind === "dir" ? "" : EraPanel_module_css_default.pickerFile}`,
										onClick: () => pickable && setSelected(entry.path),
										onDoubleClick: () => enter(entry),
										onKeyDown: (event) => event.key === "Enter" && (entry.kind === "dir" ? enter(entry) : setSelected(entry.path)),
										tabIndex: pickable ? 0 : -1,
										children: [
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												"aria-hidden": "true",
												children: entry.kind === "dir" ? "📁" : "📄"
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: EraPanel_module_css_default.pickerName,
												children: entry.name
											}),
											entry.kind === "file" && entry.size !== null && entry.size !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
												className: EraPanel_module_css_default.muted,
												children: [Math.max(1, Math.round(entry.size / 1024)), " KB"]
											})
										]
									}, entry.path);
								}),
								listing?.truncated && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: EraPanel_module_css_default.muted,
									children: t("pickerTruncated")
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.toolbar,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: `${EraPanel_module_css_default.field} ${EraPanel_module_css_default.fieldGrow}`,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("pickerNewFolder") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									value: newName,
									onChange: (event) => setNewName(event.target.value),
									placeholder: t("pickerFolderName")
								})]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: EraPanel_module_css_default.button,
								onClick: () => void createFolder(),
								disabled: newName.trim() === "" || listing === null,
								children: t("pickerCreate")
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.dialogFooter,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: `${EraPanel_module_css_default.mono} ${EraPanel_module_css_default.pickerCurrent}`,
									title: current ?? "",
									children: current
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: EraPanel_module_css_default.button,
									onClick: () => onClose(null),
									children: t("cancel")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
									onClick: choose,
									disabled: listing === null,
									children: t("pickerChoose")
								})
							]
						})
					]
				})
			});
		}
		// src/client/components/PathField.tsx
		/** A path field with a "browse" button: the dialog fills the box, typing still works. */
		function PathField({ t, label, hint, value, onChange, mode = "dir", target, placeholder, wide }) {
			const pick = usePathPicker();
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
				label,
				hint,
				wide,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
					className: EraPanel_module_css_default.pathField,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
						value,
						placeholder,
						onChange: (event) => onChange(event.target.value)
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: EraPanel_module_css_default.button,
						onClick: () => void pick({
							title: label,
							mode,
							target,
							start: value === "" ? void 0 : value
						}).then((chosen) => chosen !== null && onChange(chosen)),
						children: t("browse")
					})]
				})
			});
		}
		// src/client/components/EntryStartForm.tsx
		/**
		* What an entry is on this machine and what it takes: whether it can start here and why not,
		* how it gets its question, and a control for each input it declares — nothing else. No model
		* setting, round budget or guard line has a place on this form.
		*/
		function EntryStartForm({ entry, values, problems, onChange, target, t }) {
			const question = entry.prompt.channel === "builtin" ? `${t("builtinTask")}${entry.prompt.note ? ` ${entry.prompt.note}` : ""}` : entry.prompt.channel === "none" ? t("promptNone") : entry.prompt.note;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.detail,
				"data-testid": "era-entry-form",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
					className: EraPanel_module_css_default.section,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: entry.summary }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.muted,
							children: [
								t("originUpstream"),
								" · ",
								entry.source.label,
								" · ",
								t("version"),
								" ",
								entry.source.version,
								entry.source.commit ? ` · ${entry.source.commit}` : ""
							]
						}),
						question && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: `${EraPanel_module_css_default.banner} ${EraPanel_module_css_default.bannerInfo}`,
							children: question
						}),
						!entry.launchable && entry.manual && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: `${EraPanel_module_css_default.banner} ${EraPanel_module_css_default.bannerWarn}`,
							children: t("entryManual", { manual: entry.manual })
						}),
						entry.blockers.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
							className: EraPanel_module_css_default.changes,
							children: entry.blockers.map((blocker) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", {
								className: EraPanel_module_css_default.errorText,
								children: blocker
							}, blocker))
						}),
						entry.dependencies.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
							className: EraPanel_module_css_default.changes,
							children: entry.dependencies.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", { children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: item.ok ? EraPanel_module_css_default.okText : EraPanel_module_css_default.errorText,
									children: item.ok ? "✓" : "✗"
								}),
								" ",
								item.label,
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: EraPanel_module_css_default.muted,
									children: [" · ", item.detail]
								})
							] }, `${item.kind}:${item.label}:${item.detail}`))
						})
					]
				}), entry.inputs.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("section", {
					className: EraPanel_module_css_default.section,
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: EraPanel_module_css_default.form,
						children: entry.inputs.map((input) => {
							const raw = values[input.id];
							const problem = problems.find((item) => item.id === input.id);
							const label = `${input.label || input.id}${input.required ? " *" : ""}`;
							const hint = [input.channel === "argv" ? input.flag : t(`channel_${input.channel}`), input.help].filter(Boolean).join(" · ");
							const sent = raw === void 0 ? t("willOmit") : raw === "" && (input.type === "text" || input.type === "file") ? t("willSendEmpty") : t("willSend");
							const footer = /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
								hint && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: EraPanel_module_css_default.muted,
									children: hint
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: EraPanel_module_css_default.muted,
									children: [sent, raw !== void 0 && !(input.type === "flag") ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [" · ", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: EraPanel_module_css_default.link,
										onClick: () => onChange(input.id, void 0),
										children: t("omitAgain")
									})] }) : null]
								}),
								problem && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: EraPanel_module_css_default.errorText,
									children: t(`f_${problem.code}`, {
										min: problem.min,
										max: problem.max
									})
								})
							] });
							if (input.type === "flag") return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: EraPanel_module_css_default.field,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										type: "checkbox",
										checked: raw === true,
										onChange: (event) => onChange(input.id, event.target.checked)
									}),
									" ",
									label
								] }), footer]
							}, input.id);
							if (input.type === "file") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PathField, {
								t,
								label,
								hint: "",
								value: typeof raw === "string" ? raw : "",
								onChange: (path) => onChange(input.id, path),
								mode: "file",
								target,
								wide: true
							}, input.id);
							return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Field, {
								label,
								wide: input.type === "text",
								children: [input.type === "text" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
									rows: 3,
									value: typeof raw === "string" ? raw : "",
									onChange: (event) => onChange(input.id, event.target.value)
								}) : input.type === "choice" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
									value: typeof raw === "string" ? raw : "",
									onChange: (event) => onChange(input.id, event.target.value),
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
										value: "",
										children: t("willOmit")
									}), input.choices.map((choice) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
										value: choice,
										children: choice
									}, choice))]
								}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									type: "number",
									value: typeof raw === "string" || typeof raw === "number" ? String(raw) : "",
									min: input.min ?? void 0,
									max: input.max ?? void 0,
									step: input.type === "int" ? 1 : "any",
									placeholder: input.default === null || input.default === void 0 ? "" : String(input.default),
									onChange: (event) => onChange(input.id, event.target.value)
								}), footer]
							}, input.id);
						})
					})
				})]
			});
		}
		// src/client/components/Kpis.tsx
		function Kpis({ run, view, direction, t }) {
			const kpis = kpisOf(view, direction);
			const total = run?.iterations?.total ?? view.iterationsTotal ?? 0;
			const current = run?.current ?? null;
			const best = run?.best ?? null;
			const highest = run?.highest ?? null;
			const stageKey = current ? `cstate_${current.state}` : null;
			const elapsed = secondsBetween(view.createdAt, view.finishedAt ?? (view.state === "running" ? (/* @__PURE__ */ new Date()).toISOString() : null));
			const higherIsBetter = highest && highest.candidate_id !== best?.candidate_id;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.kpis,
				"data-testid": "era-kpis",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.card,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: EraPanel_module_css_default.cardLabel,
								children: t("finished")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: EraPanel_module_css_default.cardValue,
								children: [kpis.finishedCandidates, /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: EraPanel_module_css_default.cardUnit,
									children: ["/ ", total]
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: EraPanel_module_css_default.cardNote,
								children: [
									t("failed"),
									": ",
									kpis.failedCandidates,
									" · ",
									view.state === "running" ? `${t("elapsed")} ${formatElapsed(elapsed)}` : t(`state_${view.state}`)
								]
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.card,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: EraPanel_module_css_default.cardLabel,
								children: t("current")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: EraPanel_module_css_default.cardValue,
								children: current ? `${t("round", { n: current.iteration })} · ${current.candidate_id}` : t("idle")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: EraPanel_module_css_default.cardNote,
								children: current && stageKey ? `${t(stageKey)}${current.epoch !== null && current.epochs ? ` · ${t("epoch", {
									done: current.epoch,
									total: current.epochs
								})}` : ""}` : view.state === "running" ? t("waitingForWorker") : view.state === "stopped" ? t("stoppedByUser") : view.error ?? t(`state_${view.state}`)
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.card,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: EraPanel_module_css_default.cardLabel,
								children: t("best")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: EraPanel_module_css_default.cardValue,
								children: [best ? fmtValue(best.value) : "–", best && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: EraPanel_module_css_default.cardUnit,
									children: best.candidate_id
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: EraPanel_module_css_default.cardNote,
								children: [best ? "" : t("bestNone"), higherIsBetter && highest ? t("highestViolates", {
									id: highest.candidate_id,
									value: fmtValue(highest.value)
								}) : ""]
							})
						]
					})
				]
			});
		}
		function formatElapsed(seconds) {
			if (seconds === null) return "–";
			if (seconds < 60) return `${Math.floor(seconds)}s`;
			if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${Math.floor(seconds % 60)}s`;
			return `${Math.floor(seconds / 3600)}h ${Math.floor(seconds % 3600 / 60)}m`;
		}
		// src/client/components/ProgressList.tsx
		/** One row per candidate, newest first; the baseline sits at the end. */
		function ProgressList({ rows, baseline, metric, selectedId, onSelect, t }) {
			const ordered = [...rows].reverse();
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.queue,
				"data-testid": "era-queue",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: `${EraPanel_module_css_default.queueRow} ${EraPanel_module_css_default.queueHead}`,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("candidate") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("parent") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("progress") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("metrics") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("guards") })
						]
					}),
					baseline && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Row, {
						row: baseline,
						metric,
						selected: selectedId === baseline.candidateId,
						onSelect,
						t
					}),
					ordered.map((row) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Row, {
						row,
						metric,
						selected: selectedId === row.candidateId,
						onSelect,
						t
					}, row.candidateId)),
					rows.length === 0 && !baseline && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: EraPanel_module_css_default.muted,
						children: t("loading")
					})
				]
			});
		}
		function Row({ row, metric, selected, onSelect, t }) {
			const progress = row.state === "executing" && row.epoch !== null && row.epochs ? t("epoch", {
				done: row.epoch,
				total: row.epochs
			}) : row.state === "failed" && row.failure ? `${t("cstate_failed")} · ${row.failure.stage}` : t(`cstate_${row.state}`);
			const guards = row.guardsPassed === null ? "" : row.guardsPassed ? t("passed") : t("violated");
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: `${EraPanel_module_css_default.queueRow} ${selected ? EraPanel_module_css_default.queueRowSelected : ""} ${row.state === "failed" ? EraPanel_module_css_default.queueRowFailed : ""}`,
				role: "button",
				tabIndex: 0,
				onClick: () => onSelect(row.candidateId),
				onKeyDown: (event) => {
					if (event.key === "Enter" || event.key === " ") onSelect(row.candidateId);
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: EraPanel_module_css_default.queueId,
						children: row.candidateId
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: EraPanel_module_css_default.muted,
						children: row.parentId ?? "–"
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: row.state === "failed" ? EraPanel_module_css_default.errorText : "",
						children: progress
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: fmtValue(row.metrics[metric] ?? row.value) }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: row.guardsPassed === false ? EraPanel_module_css_default.errorText : EraPanel_module_css_default.muted,
						children: guards
					})
				]
			});
		}
		// src/client/components/Scatter.tsx
		const WIDTH = 760;
		const HEIGHT = 320;
		const MARGIN = {
			top: 26,
			right: 24,
			bottom: 58,
			left: 68
		};
		const PENDING = /* @__PURE__ */ new Set([
			"queued",
			"generating",
			"executing",
			"evaluating"
		]);
		function toPoints(view, metric) {
			const map = (row, isBaseline) => ({
				id: row.candidateId,
				iteration: row.iteration,
				value: isBaseline || row.state === "completed" ? row.metrics[metric] ?? row.value : null,
				state: row.state,
				guardsPassed: row.guardsPassed,
				hypothesis: row.hypothesis,
				isBaseline
			});
			return [...view.baseline ? [map(view.baseline, true)] : [], ...view.rows.map((row) => map(row, false))];
		}
		/** Enough significant digits for neighbouring ticks to read differently (ranges can be very narrow). */
		function tickDigits(ticks) {
			const step = ticks.length > 1 ? (ticks[1] ?? 0) - (ticks[0] ?? 0) : 1;
			if (step === 0) return 6;
			return Math.min(8, Math.max(3, 2 - Math.floor(Math.log10(Math.abs(step)))));
		}
		/** One formal evaluation point per round; the y axis follows the task's metric direction. */
		function Scatter(props) {
			const { points, metricLabel, direction, totalRounds, baselineValue, taskBaseline, selectedId, onSelect, t } = props;
			const [hover, setHover] = (0, react.useState)(null);
			const geometry = (0, react.useMemo)(() => {
				const innerW = WIDTH - MARGIN.left - MARGIN.right;
				const innerH = HEIGHT - MARGIN.top - MARGIN.bottom;
				const known = points.filter((p) => p.value !== null).map((p) => p.value);
				if (baselineValue !== null) known.push(baselineValue);
				if (taskBaseline !== null && taskBaseline !== void 0 && Number.isFinite(taskBaseline)) known.push(taskBaseline);
				const low = known.length ? Math.min(...known) : 0;
				const high = known.length ? Math.max(...known) : 1;
				const pad = (high - low) * .12 || Math.abs(high) * .05 || 1;
				const yLow = low - pad;
				const yHigh = high + pad;
				const xMax = Math.max(1, totalRounds, ...points.map((p) => p.iteration));
				return {
					innerW,
					innerH,
					x: (iteration) => MARGIN.left + iteration / xMax * innerW,
					y: (value) => MARGIN.top + (yHigh - value) / (yHigh - yLow) * innerH,
					ticks: niceTicks(yLow, yHigh, 5),
					pendingY: MARGIN.top + 10,
					failedY: MARGIN.top + innerH - 10
				};
			}, [
				points,
				baselineValue,
				taskBaseline,
				totalRounds
			]);
			const evaluated = points.filter((p) => p.value !== null).length;
			const pending = points.filter((p) => PENDING.has(p.state)).length;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.scatterWrap,
				"data-testid": "era-scatter",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
					viewBox: `0 0 ${WIDTH} ${HEIGHT}`,
					className: EraPanel_module_css_default.scatter,
					role: "img",
					"aria-label": metricLabel,
					children: [
						geometry.ticks.map((tick) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("g", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("line", {
							x1: MARGIN.left,
							x2: WIDTH - MARGIN.right,
							y1: geometry.y(tick),
							y2: geometry.y(tick),
							className: EraPanel_module_css_default.gridLine
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("text", {
							x: MARGIN.left - 10,
							y: geometry.y(tick) + 4,
							className: EraPanel_module_css_default.axisText,
							textAnchor: "end",
							children: fmtValue(tick, tickDigits(geometry.ticks))
						})] }, tick)),
						Array.from({ length: Math.max(1, totalRounds) + 1 }, (_, i) => i).map((i) => i % Math.ceil(Math.max(1, totalRounds) / 12) === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("text", {
							x: geometry.x(i),
							y: HEIGHT - MARGIN.bottom + 20,
							className: EraPanel_module_css_default.axisText,
							textAnchor: "middle",
							children: i
						}, i) : null),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("line", {
							x1: MARGIN.left,
							x2: WIDTH - MARGIN.right,
							y1: HEIGHT - MARGIN.bottom,
							y2: HEIGHT - MARGIN.bottom,
							className: EraPanel_module_css_default.axisLine
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("line", {
							x1: MARGIN.left,
							x2: MARGIN.left,
							y1: MARGIN.top,
							y2: HEIGHT - MARGIN.bottom,
							className: EraPanel_module_css_default.axisLine
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("text", {
							x: MARGIN.left - 46,
							y: MARGIN.top - 8,
							className: EraPanel_module_css_default.axisTitle,
							children: metricLabel
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("text", {
							x: WIDTH - MARGIN.right,
							y: 312,
							className: EraPanel_module_css_default.axisTitle,
							textAnchor: "end",
							children: t("iterations")
						}),
						baselineValue !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("g", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("line", {
							x1: MARGIN.left,
							x2: WIDTH - MARGIN.right,
							y1: geometry.y(baselineValue),
							y2: geometry.y(baselineValue),
							className: EraPanel_module_css_default.refLine
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("text", {
							x: WIDTH - MARGIN.right - 4,
							y: geometry.y(baselineValue) - 4,
							className: EraPanel_module_css_default.refText,
							textAnchor: "end",
							children: [
								t("baseline"),
								" ",
								fmtValue(baselineValue, 3)
							]
						})] }),
						taskBaseline !== null && taskBaseline !== void 0 && Number.isFinite(taskBaseline) && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("g", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("line", {
							x1: MARGIN.left,
							x2: WIDTH - MARGIN.right,
							y1: geometry.y(taskBaseline),
							y2: geometry.y(taskBaseline),
							className: EraPanel_module_css_default.refLineFaint
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("text", {
							x: MARGIN.left + 4,
							y: geometry.y(taskBaseline) - 4,
							className: EraPanel_module_css_default.refText,
							children: [
								t("taskBaseline"),
								" ",
								fmtValue(taskBaseline, 3)
							]
						})] }),
						points.map((p) => {
							const selected = p.id === selectedId;
							const isPending = PENDING.has(p.state);
							const cx = geometry.x(p.iteration);
							const cy = p.value === null ? p.state === "failed" ? geometry.failedY : geometry.pendingY : geometry.y(p.value);
							const cls = [
								EraPanel_module_css_default.point,
								p.isBaseline && EraPanel_module_css_default.pointBaseline,
								isPending && EraPanel_module_css_default.pointPending,
								p.state === "failed" && EraPanel_module_css_default.pointFailed,
								p.state === "stopped" && EraPanel_module_css_default.pointStopped,
								p.guardsPassed === false && EraPanel_module_css_default.pointViolated,
								selected && EraPanel_module_css_default.pointSelected
							].filter(Boolean).join(" ");
							const label = `${p.id} · ${t("round", { n: p.iteration })}${p.value !== null ? ` · ${metricLabel} ${fmtValue(p.value)}` : ` · ${t(`cstate_${p.state}`)}`}${p.guardsPassed === false ? ` · ${t("violated")}` : ""}`;
							return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("g", {
								className: EraPanel_module_css_default.pointGroup,
								onMouseEnter: () => setHover(p.id),
								onMouseLeave: () => setHover(null),
								onClick: () => onSelect(p.id),
								role: "button",
								"aria-label": label,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("title", { children: `${label}\n${p.hypothesis}` }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
										cx,
										cy,
										r: 14,
										className: EraPanel_module_css_default.pointHit
									}),
									p.isBaseline ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
										x: cx - 5,
										y: cy - 5,
										width: 10,
										height: 10,
										transform: `rotate(45 ${cx} ${cy})`,
										className: cls
									}) : p.state === "failed" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
										d: `M${cx - 5} ${cy - 5}L${cx + 5} ${cy + 5}M${cx - 5} ${cy + 5}L${cx + 5} ${cy - 5}`,
										className: cls
									}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
										cx,
										cy,
										r: 5,
										className: cls
									}),
									selected && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
										cx,
										cy,
										r: 10,
										className: EraPanel_module_css_default.pointRing
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("text", {
										x: cx,
										y: cy - (selected ? 15 : 10),
										className: EraPanel_module_css_default.pointLabel,
										textAnchor: "middle",
										children: p.id
									})
								]
							}, p.id);
						}),
						hover && (() => {
							const p = points.find((q) => q.id === hover);
							if (!p) return null;
							const lines = [`${p.id} · ${t("round", { n: p.iteration })} · ${t(`cstate_${p.state}`)}`, p.hypothesis];
							const width = 320;
							const x = Math.min(Math.max(MARGIN.left, geometry.x(p.iteration) - width / 2), WIDTH - MARGIN.right - width);
							const y = Math.min(Math.max(MARGIN.top, (p.value === null ? geometry.pendingY : geometry.y(p.value)) + 16), HEIGHT - MARGIN.bottom - 56);
							return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("g", {
								className: EraPanel_module_css_default.tooltip,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
									x,
									y,
									width,
									height: 52,
									rx: 6
								}), lines.map((line, i) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("text", {
									x: x + 10,
									y: y + 20 + i * 16,
									className: EraPanel_module_css_default.tooltipText,
									children: line.length > 52 ? `${line.slice(0, 51)}…` : line
								}, i))]
							});
						})()
					]
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: EraPanel_module_css_default.legend,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", { className: `${EraPanel_module_css_default.swatch} ${EraPanel_module_css_default.pointOk}` }),
							" ",
							t("passed")
						] }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", { className: `${EraPanel_module_css_default.swatch} ${EraPanel_module_css_default.pointViolated}` }),
							" ",
							t("violated")
						] }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", { className: `${EraPanel_module_css_default.swatch} ${EraPanel_module_css_default.pointPending}` }),
							" ",
							t("inProgress")
						] }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", { className: `${EraPanel_module_css_default.swatch} ${EraPanel_module_css_default.pointFailed}` }),
							" ",
							t("cstate_failed")
						] }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", { className: `${EraPanel_module_css_default.swatch} ${EraPanel_module_css_default.pointBaseline}` }),
							" ",
							t("baseline")
						] }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: EraPanel_module_css_default.legendNote,
							children: [
								evaluated,
								" ",
								t("evaluatedPoints"),
								pending > 0 ? ` · ${pending} ${t("inProgress")}` : "",
								direction === "min" ? ` · ${t("lowerIsBetter")}` : ` · ${t("higherIsBetter")}`
							]
						})
					]
				})]
			});
		}
		// src/client/upstream.ts
		/** The service's own records, present in every run folder. */
		const RECORD_FILES = /* @__PURE__ */ new Set([
			"request.json",
			"plan.json",
			"entry.json",
			"source_check.json",
			"launch.json",
			"supervisor.json",
			"process.json",
			"upstream.log",
			"supervisor.log",
			"upstream.json"
		]);
		/** Whether a run was started from an original entry. A record without `source` is an old plugin run. */
		function isUpstream(run) {
			return run?.source === "upstream";
		}
		/**
		* The artifacts of a run in the order worth reading: the service's records, then what the
		* entry declared (each group under its own label), then the rest of the output folder.
		*/
		function artifactGroups(detail, entry, labels) {
			const listed = new Map(detail.artifacts.map((artifact) => [artifact.path, artifact]));
			const take = (path) => {
				const key = listed.get(path) ? path : [...listed.keys()].find((candidate) => candidate.endsWith(`/${path}`));
				const artifact = key === void 0 ? void 0 : listed.get(key);
				if (key !== void 0) listed.delete(key);
				return artifact ? [artifact] : [];
			};
			const groups = [];
			const records = detail.artifacts.filter((artifact) => RECORD_FILES.has(artifact.path));
			for (const artifact of records) listed.delete(artifact.path);
			if (records.length > 0) groups.push({
				id: "records",
				label: labels.records,
				files: records
			});
			const declared = new Map((entry?.artifacts ?? []).map((group) => [group.id, group.label]));
			for (const [id, paths] of Object.entries(detail.artifact_groups)) {
				const files = paths.flatMap(take);
				if (files.length > 0) groups.push({
					id,
					label: declared.get(id) ?? id,
					files
				});
			}
			if (listed.size > 0) groups.push({
				id: "other",
				label: labels.other,
				files: [...listed.values()]
			});
			return groups;
		}
		/** Every number the entry exported, each with the file and pointer it came from. */
		function metricLines(metrics) {
			return metrics.map((metric) => ({
				id: metric.id,
				title: metric.label || metric.id,
				unit: metric.unit,
				direction: metric.direction,
				value: metric.value,
				samples: metric.values,
				problem: metric.problem
			}));
		}
		/** The name a file is saved under when it is downloaded (the last stretch of its path in the run). */
		function downloadName(path) {
			const parts = path.replace(/\\/g, "/").split("/");
			return parts[parts.length - 1] || path;
		}
		// src/client/filesave.ts
		function fileBytes(file) {
			if (file.encoding === "utf-8") return new TextEncoder().encode(file.content);
			const binary = atob(file.content);
			const bytes = new Uint8Array(binary.length);
			for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
			return bytes;
		}
		// src/client/components/UpstreamRunView.tsx
		/** The most a file may be to be brought back whole: the limit of `files.get`. */
		const WHOLE_FILE_BYTES = 8388608;
		/** A submitted value as shown in the table: a long text by its first line, whole in the log. */
		function shown(value) {
			if (value === null) return "–";
			const text = String(value);
			return text.length > 80 ? `${text.slice(0, 80)}…` : text;
		}
		/** A file's digest by its first digits (the whole of it in the tooltip), and its size. */
		function digestOf(sha256, sizeBytes) {
			if (!sha256) return "";
			const size = sizeBytes === null ? "" : ` · ${fmtBytes(sizeBytes)}`;
			return `${sha256.slice(0, 12)}…${size}`;
		}
		/**
		* An original-entry run as the entry left it: what was submitted, how it was started, how it
		* ended, its raw log, the numbers it exported (each with the file it came from) and the files
		* it wrote. There are no rounds, candidates or guard verdicts on this page: the entry reports
		* none, and nothing here is counted or judged by the plugin.
		*/
		function UpstreamRunView({ run, detail, loading, error, entry, loadFile, notice, t }) {
			const [preview, setPreview] = (0, react.useState)(null);
			const [previewError, setPreviewError] = (0, react.useState)(null);
			(0, react.useEffect)(() => {
				setPreview(null);
				setPreviewError(null);
			}, [run.run_id]);
			if (error) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: `${EraPanel_module_css_default.banner} ${EraPanel_module_css_default.bannerError}`,
				children: error
			});
			if (detail === null) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: EraPanel_module_css_default.muted,
				children: loading ? t("loading") : t("noRun")
			});
			const failureKey = detail.failure ? `failure_${detail.failure}` : null;
			const duration = secondsBetween(detail.started_at, detail.finished_at ?? (/* @__PURE__ */ new Date()).toISOString());
			const groups = artifactGroups(detail, entry, {
				records: t("records"),
				other: t("otherFiles")
			});
			const metrics = metricLines(detail.metrics);
			const builtin = entry?.prompt.channel === "builtin";
			const open = async (path) => {
				setPreviewError(null);
				try {
					const file = await loadFile(path);
					if (file.encoding !== "utf-8") {
						setPreviewError(t("binaryFile", { size: fmtBytes(file.size_bytes) }));
						return;
					}
					setPreview({
						title: file.path,
						text: file.content,
						truncated: file.truncated
					});
				} catch (err) {
					setPreviewError(err instanceof Error ? err.message : String(err));
				}
			};
			/** Brings a file back whole. One that is too large for that says where it is instead of saving a part as if it were all. */
			const save = async (path) => {
				setPreviewError(null);
				try {
					const file = await loadFile(path, WHOLE_FILE_BYTES);
					if (file.truncated || file.size_bytes > WHOLE_FILE_BYTES) {
						notice(t("tooLargeToDownload", {
							limit: fmtBytes(WHOLE_FILE_BYTES),
							folder: detail.output_dir
						}));
						return;
					}
					const url = URL.createObjectURL(new Blob([fileBytes(file)]));
					const anchor = document.createElement("a");
					anchor.href = url;
					anchor.download = downloadName(path);
					anchor.click();
					URL.revokeObjectURL(url);
				} catch (err) {
					notice(err instanceof Error ? err.message : String(err));
				}
			};
			const fileRow = (path, size) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: EraPanel_module_css_default.mono,
					children: path
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
					className: EraPanel_module_css_default.muted,
					children: [" · ", fmtBytes(size)]
				}),
				" · ",
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
					type: "button",
					className: EraPanel_module_css_default.link,
					onClick: () => void open(path),
					children: t("view")
				}),
				" · ",
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
					type: "button",
					className: EraPanel_module_css_default.link,
					onClick: () => void save(path),
					children: t("download")
				})
			] }, path);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.detail,
				"data-testid": "era-upstream",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("header", {
						className: EraPanel_module_css_default.detailHeader,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.detailTitle,
							children: [detail.entry_title, /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: `${EraPanel_module_css_default.badge} ${run.state === "failed" ? EraPanel_module_css_default.badgeError : run.state === "completed" ? EraPanel_module_css_default.badgeOk : EraPanel_module_css_default.badgeInfo}`,
								children: t(`state_${run.state}`)
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.muted,
							children: [
								t("originUpstream"),
								" · ",
								detail.source.label,
								" · ",
								detail.source.version,
								detail.source.commit ? ` · ${detail.source.commit}` : "",
								detail.started_at ? ` · ${t("elapsed")} ${fmtDuration(duration)}` : ""
							]
						})] })
					}),
					run.error && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: `${EraPanel_module_css_default.banner} ${run.state === "stopped" ? EraPanel_module_css_default.bannerInfo : EraPanel_module_css_default.bannerError}`,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("b", { children: failureKey ? t(failureKey) : "" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
							className: EraPanel_module_css_default.pre,
							children: run.error
						})]
					}),
					detail.supervisor_log_tail && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
						className: EraPanel_module_css_default.details,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("summary", { children: t("supervisorLog") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
							className: `${EraPanel_module_css_default.pre} ${EraPanel_module_css_default.preScroll}`,
							children: detail.supervisor_log_tail
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: EraPanel_module_css_default.section,
						"data-testid": "era-upstream-inputs",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", { children: t("submission") }),
							builtin && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: t("builtinTask") }),
							detail.inputs.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: EraPanel_module_css_default.muted,
								children: t("noInputs")
							}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("table", {
								className: EraPanel_module_css_default.table,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("input") }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("inputState") }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("value") }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("fileDigest") })
								] }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("tbody", { children: detail.inputs.map((record) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: record.id }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
										className: EraPanel_module_css_default.muted,
										children: t(`istate_${record.state}`)
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
										className: EraPanel_module_css_default.mono,
										children: shown(record.value)
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
										className: EraPanel_module_css_default.mono,
										title: record.sha256,
										children: digestOf(record.sha256, record.size_bytes)
									})
								] }, record.id)) })]
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: EraPanel_module_css_default.section,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", { children: t("launch") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dl", {
							className: EraPanel_module_css_default.kv,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("command") }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
									className: EraPanel_module_css_default.mono,
									children: detail.command.join(" ")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("workingDir") }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
									className: EraPanel_module_css_default.mono,
									children: detail.cwd || "–"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("outputDir") }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
									className: EraPanel_module_css_default.mono,
									children: detail.output_dir || "–"
								}),
								detail.interpreter && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("interpreter") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
									className: EraPanel_module_css_default.mono,
									children: detail.interpreter
								})] }),
								detail.source_check && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("sourceCheck") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
									className: detail.source_check.ok === true ? EraPanel_module_css_default.okText : detail.source_check.ok === false ? EraPanel_module_css_default.errorText : "",
									children: detail.source_check.ok === true ? t("sourceOk", { commit: detail.source_check.commit }) : t("sourceBad", { problems: detail.source_check.problems })
								})] }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("process") }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dd", { children: [
									detail.process.pid === null ? "–" : `pid ${detail.process.pid}`,
									detail.process.started_at ? ` · ${fmtTime(detail.process.started_at)}` : "",
									detail.process.finished_at ? ` → ${fmtTime(detail.process.finished_at)}` : "",
									detail.process.exit_code !== null ? ` · ${t("exitCode")} ${detail.process.exit_code}` : ""
								] })
							]
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: EraPanel_module_css_default.section,
						"data-testid": "era-upstream-metrics",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", { children: t("metrics") }), metrics.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: EraPanel_module_css_default.muted,
							children: t("noMetrics")
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("table", {
							className: EraPanel_module_css_default.table,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("metric") }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("value") }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("metricSource") })
							] }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("tbody", { children: metrics.map((metric) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MetricRows, {
								metric,
								open,
								t
							}, metric.id)) })]
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: EraPanel_module_css_default.section,
						"data-testid": "era-upstream-log",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", { children: preview ? preview.title : t("rawLog") }),
							previewError && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: `${EraPanel_module_css_default.banner} ${EraPanel_module_css_default.bannerError}`,
								children: previewError
							}),
							preview ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: EraPanel_module_css_default.muted,
								children: [preview.truncated ? `${t("truncated")} · ` : "", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: EraPanel_module_css_default.link,
									onClick: () => setPreview(null),
									children: t("backToLog")
								})]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
								className: `${EraPanel_module_css_default.pre} ${EraPanel_module_css_default.preScroll}`,
								children: preview.text
							})] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
									className: `${EraPanel_module_css_default.pre} ${EraPanel_module_css_default.preScroll}`,
									children: detail.log_tail || (run.state === "running" ? t("running") : t("noLog"))
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: EraPanel_module_css_default.button,
									onClick: () => void open(detail.log_path),
									children: t("loadFullLog")
								}),
								"  ",
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: EraPanel_module_css_default.button,
									onClick: () => void save(detail.log_path),
									children: t("download")
								})
							] })
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: EraPanel_module_css_default.section,
						"data-testid": "era-upstream-artifacts",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", { children: t("artifacts") }),
							detail.artifacts.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: EraPanel_module_css_default.muted,
								children: t("noArtifacts")
							}) : groups.map((group) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: EraPanel_module_css_default.muted,
								children: group.label
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
								className: EraPanel_module_css_default.artifacts,
								children: group.files.map((file) => fileRow(file.path, file.size_bytes))
							})] }, group.id)),
							detail.artifacts_truncated && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: EraPanel_module_css_default.muted,
								children: t("moreFiles", { folder: detail.output_dir })
							})
						]
					})
				]
			});
		}
		/**
		* One metric of the entry. A single number is a row; a list the entry exported is a row per
		* value. Each names the file and the place in it the number was read from.
		*/
		function MetricRows({ metric, open, t }) {
			const way = metric.direction === "max" ? t("higherIsBetter") : t("lowerIsBetter");
			const name = /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				metric.title,
				metric.unit ? ` (${metric.unit})` : "",
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
					className: EraPanel_module_css_default.muted,
					children: [" · ", way]
				})
			] });
			if (metric.problem) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: name }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
				className: EraPanel_module_css_default.errorText,
				colSpan: 2,
				children: metric.problem
			})] });
			if (metric.value !== null) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: name }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: fmtValue(metric.value) }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: [...new Set(metric.samples.map((sample) => sample.path ?? sample.file))].map((path) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
					type: "button",
					className: `${EraPanel_module_css_default.link} ${EraPanel_module_css_default.mono}`,
					onClick: () => void open(path),
					title: metric.samples[0]?.pointer,
					children: path
				}, path)) })
			] });
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(react_jsx_runtime.Fragment, { children: metric.samples.map((sample, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: index === 0 ? name : "" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: fmtValue(sample.value) }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("td", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
					type: "button",
					className: `${EraPanel_module_css_default.link} ${EraPanel_module_css_default.mono}`,
					onClick: () => void open(sample.path ?? sample.file),
					children: sample.pointer
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
					className: EraPanel_module_css_default.muted,
					children: [" · ", sample.file]
				})] })
			] }, `${metric.id}:${index}`)) });
		}
		// src/client/entryform.ts
		/** The inputs the user fills. A value the service fills in itself is not among them. */
		function formInputs(entry) {
			return entry.inputs.filter((input) => input.origin !== "service");
		}
		/** What keeps the form from being sent, in the order the entry lists its inputs. */
		function formProblems(entry, values) {
			const problems = [];
			for (const input of formInputs(entry)) {
				const raw = values[input.id];
				const numeric = input.type === "int" || input.type === "number";
				const text = input.type === "text" || input.type === "file";
				if (raw === void 0 || raw === "" || numeric && String(raw).trim() === "") {
					if (input.required && !(text && raw === "")) problems.push({
						id: input.id,
						code: "required"
					});
					continue;
				}
				if (!numeric) continue;
				const value = Number(String(raw).trim());
				if (!Number.isFinite(value)) {
					problems.push({
						id: input.id,
						code: input.type === "int" ? "integer" : "number"
					});
					continue;
				}
				if (input.type === "int" && !Number.isInteger(value)) problems.push({
					id: input.id,
					code: "integer"
				});
				if (input.min !== null && value < input.min) problems.push({
					id: input.id,
					code: "min",
					min: input.min
				});
				if (input.max !== null && value > input.max) problems.push({
					id: input.id,
					code: "max",
					max: input.max
				});
			}
			return problems;
		}
		/**
		* The request the entry takes. Each touched input goes as its own type has it: a number as a
		* number, a switch as `true` (off is left out), text exactly as typed, and the empty text as
		* the empty text. A cleared number is left out, as if never touched.
		*/
		function entryStartBody(entry, values, extra = {}) {
			const inputs = {};
			for (const input of formInputs(entry)) {
				const raw = values[input.id];
				if (input.type === "flag") {
					if (raw === true) inputs[input.id] = true;
					continue;
				}
				if (raw === void 0) continue;
				if (raw === "") {
					if (input.type === "text" || input.type === "file") inputs[input.id] = "";
					continue;
				}
				if ((input.type === "int" || input.type === "number") && String(raw).trim() === "") continue;
				if (input.type === "int" || input.type === "number") inputs[input.id] = Number(String(raw).trim());
				else inputs[input.id] = String(raw);
			}
			const body = { inputs };
			if (extra.label) body.label = extra.label;
			if (extra.requestId) body.request_id = extra.requestId;
			return body;
		}
		/** A request id for one click of "start": the service makes a repeated send the same run. */
		function newRequestId(now = Date.now(), random = randomHex) {
			return `run-${now.toString(36)}-${random()}`;
		}
		function randomHex() {
			const source = globalThis.crypto;
			if (source && typeof source.getRandomValues === "function") {
				const bytes = /* @__PURE__ */ new Uint8Array(8);
				source.getRandomValues(bytes);
				return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
			}
			return `${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 10)}`;
		}
		/**
		* Whether the answer was lost on the way rather than refused: the exchange timed out or the
		* connection dropped. A start may legitimately take longer than one request: the service
		* verifies the source tree before it lets a run begin.
		*/
		function answerWasLost(error) {
			if (error instanceof EraApiError) return /timeout|abort/i.test(error.message);
			if (error instanceof Error) return error.name === "TimeoutError" || error.name === "AbortError" || error instanceof TypeError;
			return false;
		}
		/**
		* Sends a start and, when the answer is lost, asks again with the same request id. The service
		* answers the second ask with the run the first one started, so a slow start is never two runs.
		*/
		async function startEntrySurely(send, body, options = {}) {
			const attempts = options.attempts ?? 20;
			for (let attempt = 1;; attempt += 1) try {
				return await send(body);
			} catch (error) {
				if (!answerWasLost(error) || attempt >= attempts) throw error;
				await new Promise((resolve) => setTimeout(resolve, options.pauseMs ?? 3e3));
			}
		}
		// src/client/pages/ExperimentsPage.tsx
		const LAST_RUN_KEY = "dsh-era:last-run";
		const LAST_TARGET_KEY = "dsh-era:last-target";
		const DEFAULT_POLL_MS = 3e3;
		/** The runs list is refreshed every Nth poll (each poll already refreshes the selected run). */
		const LIST_EVERY_N_POLLS = 6;
		/** What to start: an original entry (`entry:<id>`) or a task of the plugin's own (`task:<id>`). */
		const ofEntry = (entry) => `entry:${entry.entry_id}`;
		const ofTask = (task) => `task:${task.id}`;
		/** Read every event of a run from the start (used on refresh so the view equals the log). */
		async function readAllEvents(api, runId, target) {
			const events = [];
			let since = 0;
			for (;;) {
				const page = await api.events(runId, since, target);
				events.push(...page.events);
				if (page.next_seq === null) return events;
				since = page.next_seq;
			}
		}
		/**
		* The experiment dashboard: pick a target and an entry (or a task of the plugin's own), start
		* or follow a run. A run of an original entry is shown as the entry left it; a plugin run gets
		* its progress, the candidate scatter, and any candidate down to its diff, config, log and
		* artifacts.
		*/
		function ExperimentsPage({ api, t, targets, settings, report, notice, openTab, focus }) {
			const pollMs = settings?.pollMs ?? DEFAULT_POLL_MS;
			const [tasks, setTasks] = (0, react.useState)([]);
			const [entries, setEntries] = (0, react.useState)([]);
			const [entriesProblem, setEntriesProblem] = (0, react.useState)(null);
			const [runs, setRuns] = (0, react.useState)([]);
			const [targetName, setTargetName] = (0, react.useState)(() => globalThis.localStorage?.getItem(LAST_TARGET_KEY) || null);
			const [runId, setRunId] = (0, react.useState)(() => globalThis.localStorage?.getItem(LAST_RUN_KEY) || null);
			const [runTarget, setRunTarget] = (0, react.useState)(void 0);
			const [events, setEvents] = (0, react.useState)([]);
			const [run, setRun] = (0, react.useState)(null);
			const [upstream, setUpstream] = (0, react.useState)(null);
			const [upstreamError, setUpstreamError] = (0, react.useState)(null);
			const [selectedId, setSelectedId] = (0, react.useState)(null);
			const [metric, setMetric] = (0, react.useState)(null);
			const [choice, setChoice] = (0, react.useState)("");
			const [form, setForm] = (0, react.useState)({});
			const [label, setLabel] = (0, react.useState)("");
			const [iterations, setIterations] = (0, react.useState)("");
			const [busy, setBusy] = (0, react.useState)(false);
			const [detail, setDetail] = (0, react.useState)(null);
			const [resyncToken, setResyncToken] = (0, react.useState)(0);
			const [detailError, setDetailError] = (0, react.useState)(null);
			const selection = (0, react.useRef)(0);
			const starting = (0, react.useRef)(false);
			const selectedTarget = (0, react.useMemo)(() => targets.find((target) => target.name === targetName) ?? targets[0] ?? null, [targets, targetName]);
			const gpu = (0, react.useMemo)(() => gpuSummary(selectedTarget?.health?.gpus ?? []), [selectedTarget?.health?.gpus]);
			const targetsRef = (0, react.useRef)(targets);
			targetsRef.current = targets;
			const refreshLists = (0, react.useCallback)(async (target) => {
				try {
					const current = targetsRef.current;
					const runLists = await Promise.all(current.map(async (item) => {
						try {
							return (await api.listRuns(item.name)).map((entry) => ({
								...entry,
								target: item.name
							}));
						} catch {
							return [];
						}
					}));
					setRuns(runLists.flat());
					if (target === void 0 || !current.some((item) => item.name === target)) {
						setTasks([]);
						setEntries([]);
						return [];
					}
					const [taskList, entryList] = await Promise.all([api.listTasks(target), api.listEntries(target).catch((error) => {
						setEntriesProblem(describeError(error));
						return null;
					})]);
					setTasks(taskList);
					if (entryList === null) setEntries([]);
					else {
						setEntries(entryList);
						setEntriesProblem(null);
					}
					return runLists.flat();
				} catch (error) {
					report(error);
					return [];
				}
			}, [api, report]);
			(0, react.useEffect)(() => {
				if (targets.length === 0) return;
				const first = targets[0]?.name ?? null;
				setTargetName((current) => current !== null && targets.some((target) => target.name === current) ? current : first);
			}, [targets]);
			(0, react.useEffect)(() => {
				if (targetName === null) return;
				globalThis.localStorage?.setItem(LAST_TARGET_KEY, targetName);
				refreshLists(targetName);
			}, [refreshLists, targetName]);
			(0, react.useEffect)(() => {
				if (focus === null) return;
				if (focus.ref.target !== void 0) setTargetName(focus.ref.target);
				setRunTarget(focus.ref.target);
				setRunId(focus.ref.runId);
			}, [focus]);
			(0, react.useEffect)(() => {
				selection.current += 1;
				const mine = selection.current;
				setEvents([]);
				setSelectedId(null);
				setMetric(null);
				setDetail(null);
				setDetailError(null);
				setUpstream(null);
				setUpstreamError(null);
				globalThis.localStorage?.setItem(LAST_RUN_KEY, runId ?? "");
				if (runId === null) {
					setRun(null);
					return;
				}
				(async () => {
					try {
						const summary = await api.getRun(runId, runTarget);
						if (selection.current !== mine) return;
						if (isUpstream(summary)) {
							setRun(summary);
							try {
								const own = await api.upstreamRun(runId, runTarget);
								if (selection.current === mine) setUpstream(own);
							} catch (error) {
								if (selection.current === mine) setUpstreamError(describeError(error));
							}
							return;
						}
						const log = await readAllEvents(api, runId, runTarget);
						if (selection.current !== mine) return;
						setRun(summary);
						setEvents(log);
						setSelectedId(summary.best?.candidate_id ?? log.find((e) => e.type === "candidate.evaluated")?.data.candidate_id ?? null);
					} catch (error) {
						if (selection.current !== mine) return;
						report(error);
						setRun(null);
					}
				})();
			}, [
				api,
				runId,
				runTarget,
				resyncToken,
				report
			]);
			const view = (0, react.useMemo)(() => foldEvents(emptyView(), events), [events]);
			const chosenEntry = (0, react.useMemo)(() => entries.find((item) => ofEntry(item) === choice) ?? null, [entries, choice]);
			const chosenTaskId = choice.startsWith("task:") ? choice.slice(5) : "";
			const task = (0, react.useMemo)(() => tasks.find((item) => item.id === (run === null || isUpstream(run) ? chosenTaskId : run.task_id)) ?? null, [
				tasks,
				run,
				chosenTaskId
			]);
			const startable = (0, react.useMemo)(() => tasks.filter((item) => item.archived !== true), [tasks]);
			const entryProblems = (0, react.useMemo)(() => chosenEntry ? formProblems(chosenEntry, form) : [], [chosenEntry, form]);
			(0, react.useEffect)(() => {
				setChoice((current) => {
					if (entries.some((item) => ofEntry(item) === current) || tasks.some((item) => ofTask(item) === current)) return current;
					const ready = entries.find((item) => item.launchable && item.ready) ?? entries.find((item) => item.launchable);
					if (ready) return ofEntry(ready);
					const first = tasks.find((item) => item.ready && item.archived !== true);
					return first ? ofTask(first) : "";
				});
			}, [entries, tasks]);
			const plottedMetric = metric ?? task?.primary_metric ?? "value";
			const points = (0, react.useMemo)(() => toPoints(view, plottedMetric), [view, plottedMetric]);
			const metricChoices = (0, react.useMemo)(() => {
				const names = /* @__PURE__ */ new Set();
				if (task?.primary_metric) names.add(task.primary_metric);
				for (const row of view.rows) for (const name of Object.keys(row.metrics)) names.add(name);
				if (view.baseline) for (const name of Object.keys(view.baseline.metrics)) names.add(name);
				return [...names];
			}, [task, view]);
			(0, react.useEffect)(() => {
				if (runId === null) return;
				let tick = 0;
				let inFlight = false;
				const controller = new AbortController();
				const timer = setInterval(() => {
					if (globalThis.document?.hidden) return;
					if (inFlight) return;
					inFlight = true;
					tick += 1;
					(async () => {
						try {
							const lastSeq = events.at(-1)?.seq ?? 0;
							const own = isUpstream(run);
							const [summary, page, record] = await Promise.all([
								api.getRun(runId, runTarget, controller.signal),
								own ? Promise.resolve(null) : api.events(runId, lastSeq, runTarget, controller.signal),
								own ? api.upstreamRun(runId, runTarget, controller.signal) : Promise.resolve(null)
							]);
							setRun(summary);
							if (page?.events.length) setEvents((previous) => [...previous, ...page.events]);
							if (record !== null) setUpstream(record);
							setRuns((previous) => previous.map((entry) => entry.run_id === summary.run_id ? {
								...summary,
								target: entry.target
							} : entry));
						} catch (error) {
							if (!(error instanceof DOMException && error.name === "AbortError")) report(error);
						} finally {
							inFlight = false;
						}
					})();
					if (tick % LIST_EVERY_N_POLLS === 0) refreshLists(targetName ?? void 0);
				}, pollMs);
				return () => {
					clearInterval(timer);
					controller.abort();
				};
			}, [
				api,
				events.length,
				pollMs,
				refreshLists,
				report,
				run?.source,
				runId,
				runTarget,
				targetName
			]);
			const selectedRow = selectedId ? rowById(view, selectedId) : void 0;
			const selectedStateKey = selectedRow ? `${selectedRow.state}:${selectedRow.epoch ?? ""}:${selectedRow.value ?? ""}` : "";
			(0, react.useEffect)(() => {
				if (runId === null || selectedId === null) {
					setDetail(null);
					return;
				}
				const controller = new AbortController();
				setDetailError(null);
				api.candidate(runId, selectedId, runTarget, controller.signal).then((result) => {
					if (!controller.signal.aborted) setDetail(result);
				}).catch((error) => {
					if (controller.signal.aborted) return;
					if (!(error instanceof DOMException && error.name === "AbortError")) setDetailError(describeError(error));
				});
				return () => controller.abort();
			}, [
				api,
				runId,
				runTarget,
				selectedId,
				selectedStateKey,
				events.length
			]);
			(0, react.useEffect)(() => {
				if (selectedId !== null || runId === null) return;
				const leader = run?.best?.candidate_id ?? view.rows.find((row) => row.state === "completed")?.candidateId ?? null;
				if (leader) setSelectedId(leader);
			}, [
				run?.best?.candidate_id,
				runId,
				selectedId,
				view.rows
			]);
			const startRun = async () => {
				if (selectedTarget === null || starting.current) return;
				starting.current = true;
				setBusy(true);
				try {
					if (chosenEntry !== null) {
						const created = await startEntrySurely((toSend) => api.startEntry(chosenEntry.entry_id, toSend, selectedTarget.name), entryStartBody(chosenEntry, form, {
							label,
							requestId: newRequestId()
						}));
						setForm({});
						setLabel("");
						setRunTarget(selectedTarget.name);
						setRunId(created.run_id);
					} else {
						if (!chosenTaskId) return;
						const body = { task_id: chosenTaskId };
						const parsed = Number.parseInt(iterations, 10);
						if (Number.isFinite(parsed) && parsed > 0) body.iterations = parsed;
						const created = await api.createRun(body, selectedTarget.name);
						setRunTarget(selectedTarget.name);
						setRunId(created.run_id);
					}
					await refreshLists(selectedTarget.name);
				} catch (error) {
					report(error);
				} finally {
					starting.current = false;
					setBusy(false);
				}
			};
			const stopRun = async () => {
				if (runId === null) return;
				if (!globalThis.confirm(t("confirmStop"))) return;
				try {
					const result = await api.stopRun(runId, runTarget);
					if (!result.accepted) report(new Error(t(`state_${result.state}`)));
				} catch (error) {
					report(error);
				}
			};
			/** Lists plus the selected run's whole log: what to press after an interruption. */
			const resync = async () => {
				await refreshLists(selectedTarget?.name);
				setResyncToken((token) => token + 1);
			};
			const selectRun = (id, target) => {
				setRunTarget(target);
				setRunId(id === "" ? null : id);
			};
			const running = run?.state === "running" || run?.state === "queued";
			const targetOnline = selectedTarget?.online === true;
			const startBlocked = busy || running || !targetOnline || (chosenEntry ? !chosenEntry.ready || entryProblems.length > 0 : !task?.ready);
			const startTitle = chosenEntry ? [...chosenEntry.blockers, ...entryProblems.map((problem) => `${problem.id}: ${t(`f_${problem.code}`, {
				min: problem.min,
				max: problem.max
			})}`)].join("\n") : task && !task.ready ? task.blockers.join("\n") : void 0;
			/** What the run menu says of a run: an original run names its entry; a plugin run, its rounds. */
			const runLabel = (item) => isUpstream(item) ? `${t("originUpstream")} ${item.entry_id ?? ""}`.trim() : fmtRounds(item, t("notProvided"));
			const shownDetail = detail && detail.candidate_id === selectedId ? detail : null;
			const parentRow = selectedId ? rowById(view, selectedId)?.parentId : void 0;
			const parentMetrics = parentRow ? rowById(view, parentRow)?.metrics ?? null : null;
			if (targets.length === 0) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: `${EraPanel_module_css_default.detailEmpty} ${EraPanel_module_css_default.muted}`,
				"data-testid": "era-no-targets",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: t("noTargets") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
					type: "button",
					className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
					onClick: () => openTab("servers"),
					children: t("addServer")
				})]
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: EraPanel_module_css_default.toolbar,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("target"),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
								value: selectedTarget?.name ?? "",
								onChange: (event) => setTargetName(event.target.value),
								disabled: busy || running,
								children: targets.map((target) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("option", {
									value: target.name,
									children: [target.name, target.online ? "" : ` (${t("targetOffline")})`]
								}, target.name))
							})
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("entry"),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
								value: choice,
								onChange: (event) => {
									setChoice(event.target.value);
									setForm({});
								},
								disabled: busy || running,
								children: [
									entries.length === 0 && startable.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
										value: "",
										children: t("noEntries")
									}),
									entries.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("optgroup", {
										label: t("entries"),
										children: entries.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("option", {
											value: ofEntry(item),
											disabled: !item.launchable,
											title: item.blockers.join("\n") || item.summary,
											children: [item.title, item.ready ? "" : ` (${t("taskNotReady")})`]
										}, item.entry_id))
									}),
									startable.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("optgroup", {
										label: t("legacyTasks"),
										children: startable.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("option", {
											value: ofTask(item),
											disabled: !item.ready,
											title: item.blockers.join("\n"),
											children: [item.title, item.ready ? "" : ` (${t("taskNotReady")})`]
										}, item.id))
									})
								]
							})
						}),
						chosenEntry === null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("iterations"),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								type: "number",
								min: 1,
								max: 999,
								value: iterations,
								placeholder: String(task?.default_iterations ?? ""),
								onChange: (event) => setIterations(event.target.value),
								disabled: busy || running
							})
						}),
						chosenEntry !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("label"),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								value: label,
								maxLength: 200,
								onChange: (event) => setLabel(event.target.value),
								disabled: busy || running
							})
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
							"data-testid": "era-start",
							onClick: () => void startRun(),
							disabled: startBlocked,
							title: startTitle,
							children: busy ? t("starting") : t("start")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonDanger}`,
							onClick: () => void stopRun(),
							disabled: busy || !running,
							children: t("stop")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("run"),
							grow: true,
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
								value: runId ?? "",
								onChange: (event) => {
									const option = event.target.selectedOptions[0];
									selectRun(event.target.value, option?.getAttribute("data-target") ?? void 0);
								},
								disabled: busy,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: "",
									children: runs.length === 0 ? t("emptyRuns") : `— ${t("pickRun")} —`
								}), runs.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("option", {
									value: item.run_id,
									"data-target": item.target,
									children: [
										item.target,
										" · ",
										item.run_id,
										" · ",
										t(`state_${item.state}`),
										" · ",
										runLabel(item)
									]
								}, `${item.target}:${item.run_id}`))]
							})
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: EraPanel_module_css_default.button,
							onClick: () => void resync(),
							children: t("retry")
						})
					]
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: `${EraPanel_module_css_default.muted} ${EraPanel_module_css_default.statusLine}`,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
							t("load"),
							": ",
							t("queueSummary", {
								active: selectedTarget?.health?.active_runs ?? "–",
								queued: selectedTarget?.health?.queued_runs ?? "–"
							})
						] }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: gpu ? t("gpuSummary", {
							names: gpu.names,
							used: gpu.usedGb,
							total: gpu.totalGb,
							util: gpu.util
						}) : selectedTarget?.health ? t("noGpu") : "" }),
						selectedTarget?.detail && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: EraPanel_module_css_default.errorText,
							children: selectedTarget.detail
						})
					]
				}),
				entriesProblem && entries.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: `${EraPanel_module_css_default.banner} ${EraPanel_module_css_default.bannerWarn}`,
					children: entriesProblem
				}),
				chosenEntry !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("section", {
					className: EraPanel_module_css_default.card,
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(EntryStartForm, {
						entry: chosenEntry,
						values: form,
						problems: entryProblems,
						onChange: (id, value) => setForm((previous) => ({
							...previous,
							[id]: value
						})),
						target: selectedTarget ? { name: selectedTarget.name } : void 0,
						t
					})
				}),
				runId !== null && run === null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: EraPanel_module_css_default.muted,
					children: t("loading")
				}),
				runId === null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: `${EraPanel_module_css_default.detailEmpty} ${EraPanel_module_css_default.muted}`,
					children: t("noRun")
				}),
				run !== null && isUpstream(run) && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("section", {
					className: EraPanel_module_css_default.card,
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(UpstreamRunView, {
						run,
						detail: upstream,
						loading: upstream === null && upstreamError === null,
						error: upstreamError,
						entry: entries.find((item) => item.entry_id === run.entry_id) ?? null,
						loadFile: (path, maxBytes) => api.file(run.run_id, path, runTarget, void 0, maxBytes),
						notice,
						t
					})
				}),
				run !== null && !isUpstream(run) && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Kpis, {
					run,
					view,
					direction: task?.direction ?? "max",
					t
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: EraPanel_module_css_default.body,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.main,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
							className: EraPanel_module_css_default.card,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: EraPanel_module_css_default.cardHeader,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: t("scatter") }), metricChoices.length > 1 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
									className: EraPanel_module_css_default.inline,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("plottedMetric") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
										value: plottedMetric,
										onChange: (event) => setMetric(event.target.value),
										children: metricChoices.map((name) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: name,
											children: name
										}, name))
									})]
								})]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Scatter, {
								points,
								metricLabel: plottedMetric === task?.primary_metric ? `${task?.primary_label ?? plottedMetric}${task?.unit ? ` (${task.unit})` : ""}` : plottedMetric,
								direction: task?.direction ?? "max",
								totalRounds: run.iterations?.total ?? 0,
								baselineValue: run.baseline_value,
								taskBaseline: task?.baseline,
								selectedId,
								onSelect: setSelectedId,
								t
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
							className: EraPanel_module_css_default.card,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: EraPanel_module_css_default.cardHeader,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: t("progress") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: EraPanel_module_css_default.muted,
									children: [
										fmtRounds(run, t("notProvided")),
										" · ",
										t(`state_${run.state}`),
										run.error ? ` · ${run.error}` : ""
									]
								})]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ProgressList, {
								rows: view.rows,
								baseline: view.baseline,
								metric: plottedMetric,
								selectedId,
								onSelect: setSelectedId,
								t
							})]
						})]
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("aside", {
						className: EraPanel_module_css_default.side,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
							className: EraPanel_module_css_default.card,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: t("detail") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CandidatePanel, {
								detail: shownDetail,
								loading: selectedId !== null && shownDetail === null && detailError === null,
								error: detailError,
								parentMetrics,
								baselineMetrics: view.baseline?.metrics ?? null,
								loadFile: (path) => api.file(run.run_id, path, runTarget),
								onSelect: setSelectedId,
								t
							})]
						})
					})]
				})] })
			] });
		}
		// src/client/pages/ModelPage.tsx
		function fromSettings(view) {
			const { generator } = view;
			return {
				kind: generator.kind,
				model: generator.model,
				baseUrl: generator.baseUrl,
				apiKeyEnv: generator.apiKeyEnv,
				apiKey: "",
				temperature: String(generator.temperature),
				scriptedPrograms: generator.scriptedPrograms,
				pollMs: String(view.pollMs),
				toolsEnabled: view.toolsEnabled
			};
		}
		/**
		* The generator settings: which model (if any) writes the candidates, where its key comes
		* from, and the two general switches. Everything is saved through the settings store of the
		* host half and travels with every run; the stored key itself is never sent to the browser.
		*/
		function ModelPage({ api, t, settings, report, notice, reload }) {
			const [form, setForm] = (0, react.useState)(null);
			const [dirty, setDirty] = (0, react.useState)(false);
			const [saving, setSaving] = (0, react.useState)(false);
			const [testing, setTesting] = (0, react.useState)(false);
			const [testResult, setResult] = (0, react.useState)(null);
			(0, react.useEffect)(() => {
				if (settings === null || dirty) return;
				setForm(fromSettings(settings));
			}, [settings, dirty]);
			if (settings === null || form === null) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: EraPanel_module_css_default.muted,
				children: t("loading")
			});
			const patch = (changes) => {
				setDirty(true);
				setResult(null);
				setForm((current) => current === null ? current : {
					...current,
					...changes
				});
			};
			const save = async () => {
				const parsed = Number.parseInt(form.pollMs, 10);
				if (!Number.isFinite(parsed) || parsed < 500 || parsed > 6e4) {
					report(new Error(t("pollMs")));
					return;
				}
				setSaving(true);
				try {
					const generator = {
						kind: form.kind,
						model: form.model.trim(),
						baseUrl: form.baseUrl.trim(),
						apiKeyEnv: form.apiKeyEnv.trim(),
						temperature: Number(form.temperature),
						scriptedPrograms: form.scriptedPrograms.trim()
					};
					await api.saveSettings({
						generator,
						pollMs: parsed,
						toolsEnabled: form.toolsEnabled
					}, form.apiKey.trim() === "" ? void 0 : form.apiKey.trim());
					setDirty(false);
					await reload();
					notice(t("saved"));
				} catch (error) {
					report(error);
				} finally {
					setSaving(false);
				}
			};
			const forget = async () => {
				try {
					await api.saveSettings({}, "");
					setDirty(false);
					await reload();
					notice(t("saved"));
				} catch (error) {
					report(error);
				}
			};
			const test = async () => {
				setTesting(true);
				setResult(null);
				try {
					const typed = form.apiKey.trim();
					const result = await api.testModel({
						model: form.model.trim(),
						baseUrl: form.baseUrl.trim(),
						apiKeyEnv: form.apiKeyEnv.trim(),
						...typed === "" ? {} : { apiKey: typed }
					});
					setResult({
						ok: result.ok,
						text: result.ok ? `${t("modelTestOk", { ms: result.latencyMs })} — ${result.message}` : `${t("modelTestFail")} — ${result.message}`
					});
				} catch (error) {
					report(error);
				} finally {
					setTesting(false);
				}
			};
			const keyStatus = settings.apiKeyStored ? t("apiKeyStored") : settings.apiKeyFromEnv ? t("apiKeyFromEnv", { name: settings.generator.apiKeyEnv }) : t("apiKeyNone");
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: EraPanel_module_css_default.card,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: t("modelTitle") }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: `${EraPanel_module_css_default.muted} ${EraPanel_module_css_default.intro}`,
						children: t("modelIntro")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.form,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("generatorKind"),
							wide: true,
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
								value: form.kind,
								onChange: (event) => patch({ kind: event.target.value === "openai" ? "openai" : "scripted" }),
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: "openai",
									children: t("gen_openai")
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: "scripted",
									children: t("gen_scripted")
								})]
							})
						}), form.kind === "openai" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("modelName"),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									value: form.model,
									onChange: (event) => patch({ model: event.target.value }),
									placeholder: "deepseek-chat"
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("baseUrl"),
								hint: t("baseUrlHint"),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									value: form.baseUrl,
									onChange: (event) => patch({ baseUrl: event.target.value })
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("apiKeyEnv"),
								hint: t("apiKeyEnvHint"),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									value: form.apiKeyEnv,
									onChange: (event) => patch({ apiKeyEnv: event.target.value })
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("temperature"),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									type: "number",
									min: 0,
									max: 2,
									step: .1,
									value: form.temperature,
									onChange: (event) => patch({ temperature: event.target.value })
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("apiKey"),
								hint: `${keyStatus} ${t("unsavedKeyHint")}`,
								wide: true,
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									type: "password",
									value: form.apiKey,
									onChange: (event) => patch({ apiKey: event.target.value }),
									placeholder: settings.apiKeyStored ? "••••••••" : "sk-…",
									autoComplete: "off"
								})
							})
						] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PathField, {
							t,
							label: t("scriptedPrograms"),
							hint: t("scriptedProgramsHint"),
							wide: true,
							value: form.scriptedPrograms,
							onChange: (scriptedPrograms) => patch({ scriptedPrograms })
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.actions,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
								onClick: () => void save(),
								disabled: saving,
								children: t("save")
							}),
							form.kind === "openai" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: EraPanel_module_css_default.button,
								onClick: () => void test(),
								disabled: testing || form.model.trim() === "" || form.baseUrl.trim() === "",
								children: testing ? t("testing") : t("testModel")
							}),
							settings.apiKeyStored && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonDanger}`,
								onClick: () => void forget(),
								children: t("forgetKey")
							})
						]
					}),
					testResult && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: `${EraPanel_module_css_default.report} ${testResult.ok ? EraPanel_module_css_default.reportOk : EraPanel_module_css_default.reportError}`,
						role: "status",
						children: testResult.text
					}),
					form.kind === "openai" && !settings.apiKeyStored && !settings.apiKeyFromEnv && form.apiKey.trim() === "" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: `${EraPanel_module_css_default.report} ${EraPanel_module_css_default.reportWarn}`,
						children: t("apiKeyNone")
					})
				]
			}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: EraPanel_module_css_default.card,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: t("general") }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.form,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("pollMs"),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								type: "number",
								min: 500,
								max: 6e4,
								step: 100,
								value: form.pollMs,
								onChange: (event) => patch({ pollMs: event.target.value })
							})
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("toolsEnabled"),
							hint: t("toolsEnabledHint"),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
								value: form.toolsEnabled ? "on" : "off",
								onChange: (event) => patch({ toolsEnabled: event.target.value === "on" }),
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: "on",
									children: t("on")
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: "off",
									children: t("off")
								})]
							})
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: EraPanel_module_css_default.actions,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
							onClick: () => void save(),
							disabled: saving,
							children: t("save")
						})
					})
				]
			})] });
		}
		// src/client/pages/ServersPage.tsx
		const FIRST_SERVICE_PORT = 18765;
		const FIRST_TUNNEL_PORT = 18766;
		const KINDS = [
			{
				id: "local",
				label: "kind_local",
				help: "kindHelp_local"
			},
			{
				id: "ssh",
				label: "kind_ssh",
				help: "kindHelp_ssh"
			},
			{
				id: "url",
				label: "kind_url",
				help: "kindHelp_url"
			}
		];
		/** Ports a target definition uses: its service port and its tunnel port. */
		function portsOf(target) {
			const ports = [target.localPort];
			try {
				ports.push(Number(new URL(target.serviceUrl).port || "80"));
			} catch {}
			return ports;
		}
		/** A fresh draft of a given kind, with ports no existing target uses. */
		function newTarget(kind, existing) {
			const taken = /* @__PURE__ */ new Set();
			for (const target of existing) for (const port of portsOf(target)) taken.add(port);
			const free = (start) => {
				let port = start;
				while (taken.has(port)) port += 1;
				taken.add(port);
				return port;
			};
			const tunnelPort = free(FIRST_TUNNEL_PORT);
			return {
				name: "",
				kind,
				serviceUrl: `http://127.0.0.1:${kind === "local" ? free(FIRST_SERVICE_PORT) : tunnelPort}`,
				sshHost: "",
				remotePort: FIRST_SERVICE_PORT,
				localPort: tunnelPort,
				sshArgs: [],
				pythonBin: "",
				tasksDir: "",
				userTasksDir: "",
				runsDir: "",
				logDir: ""
			};
		}
		/** Splits extra ssh arguments on whitespace (quotes are not interpreted: none are needed here). */
		function splitArgs(text) {
			return text.trim() === "" ? [] : text.trim().split(/\s+/);
		}
		/** The problem with the way a draft is reached (needed to test it), or null. */
		function addressProblem(draft) {
			if (draft.kind === "ssh" && draft.sshHost.trim() === "") return "sshHostRequired";
			try {
				const url = new URL(draft.serviceUrl);
				if (url.protocol !== "http:" && url.protocol !== "https:") return "addressInvalid";
			} catch {
				return "addressInvalid";
			}
			return null;
		}
		/** The problem that keeps a draft from being saved, or null. */
		function draftProblem(draft, others) {
			const name = draft.name.trim();
			if (name === "") return "nameRequired";
			if (others.some((target) => target.name === name)) return "nameDuplicate";
			return addressProblem(draft);
		}
		/** The address line of the server list. */
		function addressOf(target) {
			if (target.kind === "ssh") return `${target.sshHost}:${target.remotePort} → 127.0.0.1:${target.localPort}`;
			if (target.kind === "local") return target.serviceUrl;
			return target.serviceUrl;
		}
		/**
		* The execution servers: what is configured, whether it is reachable right now, what it has
		* (GPUs, queue, version), and the buttons that change any of it — all through the settings
		* store of the host half, so nothing here needs a restart.
		*/
		function ServersPage({ api, t, targets, settings, report, notice, reload }) {
			const configs = settings?.targets ?? [];
			const defaultTarget = settings?.defaultTarget ?? "";
			const localVersion = targets.find((target) => target.kind === "local" && target.health)?.health?.version ?? null;
			const [editor, setEditor] = (0, react.useState)(null);
			const [advanced, setAdvanced] = (0, react.useState)(false);
			const [sshArgsText, setSshArgsText] = (0, react.useState)("");
			const [testing, setTesting] = (0, react.useState)(false);
			const [saving, setSaving] = (0, react.useState)(false);
			const [test, setTest] = (0, react.useState)(null);
			const [deploy, setDeploy] = (0, react.useState)(null);
			const [passwordInput, setPasswordInput] = (0, react.useState)("");
			const [forget, setForget] = (0, react.useState)(false);
			const [trusted, setTrusted] = (0, react.useState)(false);
			const [defaults, setDefaults] = (0, react.useState)(null);
			const jobId = deploy?.jobId;
			(0, react.useEffect)(() => {
				if (jobId === void 0) return;
				let since = 0;
				let stopped = false;
				const timer = setInterval(() => {
					(async () => {
						try {
							const log = await api.jobLog(jobId, since);
							if (stopped) return;
							since = log.until;
							setDeploy((current) => current === null || current.jobId !== jobId ? current : {
								...current,
								lines: [...current.lines, ...log.lines],
								done: log.done,
								ok: log.ok
							});
							if (log.done) {
								clearInterval(timer);
								reload();
							}
						} catch (error) {
							if (stopped) return;
							clearInterval(timer);
							report(error);
						}
					})();
				}, 1e3);
				return () => {
					stopped = true;
					clearInterval(timer);
				};
			}, [
				api,
				jobId,
				reload,
				report
			]);
			const statusOf = (name) => targets.find((target) => target.name === name);
			const openNew = () => {
				setAdvanced(false);
				setSshArgsText("");
				setTest(null);
				setPasswordInput("");
				setForget(false);
				setTrusted(false);
				setEditor({
					index: null,
					draft: newTarget("ssh", configs),
					hasPassword: false
				});
			};
			const openEdit = (index) => {
				const saved = configs[index];
				if (saved === void 0) return;
				const { hasPassword = false, ...draft } = saved;
				const folders = [
					draft.tasksDir,
					draft.userTasksDir,
					draft.runsDir,
					draft.logDir
				];
				setAdvanced(folders.some((folder) => folder !== ""));
				setSshArgsText(draft.sshArgs.join(" "));
				setTest(null);
				setPasswordInput("");
				setForget(false);
				setTrusted(false);
				setEditor({
					index,
					draft: {
						...draft,
						password: void 0
					},
					hasPassword
				});
			};
			const draftKind = editor?.draft.kind;
			const draftFolders = editor === null ? "" : [
				editor.draft.tasksDir,
				editor.draft.userTasksDir,
				editor.draft.runsDir,
				editor.draft.logDir
			].join("\n");
			(0, react.useEffect)(() => {
				if (draftKind === void 0) return;
				const current = editor?.draft;
				if (current === void 0) return;
				const controller = new AbortController();
				api.targetDefaults(current, controller.signal).then((value) => setDefaults(value)).catch(() => setDefaults(null));
				return () => controller.abort();
			}, [
				api,
				draftKind,
				draftFolders
			]);
			const patchDraft = (patch) => {
				setEditor((current) => {
					if (current === null) return current;
					return {
						...current,
						draft: {
							...current.draft,
							...patch
						}
					};
				});
			};
			const changeKind = (kind) => {
				setEditor((current) => {
					if (current === null) return current;
					const fresh = newTarget(kind, current.index === null ? configs : configs.filter((_, index) => index !== current.index));
					return {
						...current,
						draft: {
							...fresh,
							name: current.draft.name,
							sshHost: current.draft.sshHost,
							pythonBin: current.draft.pythonBin,
							serviceUrl: current.draft.serviceUrl
						}
					};
				});
				setTest(null);
			};
			/** The draft as it would be saved (the argument list is edited as text); never the password. */
			const finished = () => {
				if (editor === null) return null;
				const { name, sshHost, serviceUrl } = editor.draft;
				const { password: _typed, ...rest } = editor.draft;
				return {
					...rest,
					name: name.trim(),
					sshHost: sshHost.trim(),
					serviceUrl: serviceUrl.trim(),
					sshArgs: splitArgs(sshArgsText)
				};
			};
			/** The draft with the password typed in the form, for the host to log in with (tests, browsing). */
			const withPassword = () => {
				const draft = finished();
				if (draft === null) return draft;
				return passwordInput === "" ? draft : {
					...draft,
					password: passwordInput
				};
			};
			const runTest = async (draft) => {
				const problem = addressProblem(draft);
				if (problem !== null) {
					report(new Error(t(problem)));
					return;
				}
				if (draft.auth === "password" && draft.password === void 0 && !editor?.hasPassword) {
					report(new Error(t("v_password")));
					return;
				}
				setTesting(true);
				setTest(null);
				setTrusted(false);
				try {
					setTest({
						name: draft.name === "" ? "—" : draft.name,
						report: await api.testTarget(draft)
					});
				} catch (error) {
					report(error);
				} finally {
					setTesting(false);
				}
			};
			/** First contact with a server: the user compared the fingerprint and ticked the box. */
			const trust = async () => {
				const draft = withPassword();
				const key = test?.report.hostKey;
				if (draft === null || key === void 0 || key === null) return;
				try {
					await api.trustHostKey(draft.sshHost, key.line);
					setTrusted(true);
					await runTest(draft);
				} catch (error) {
					report(error);
				}
			};
			const save = async () => {
				const draft = finished();
				if (draft === null || editor === null) return;
				const problem = draftProblem(draft, editor.index === null ? configs : configs.filter((_, index) => index !== editor.index));
				if (problem !== null) {
					report(new Error(t(problem, { name: draft.name })));
					return;
				}
				if (draft.auth === "password" && passwordInput === "" && !editor.hasPassword) {
					report(new Error(t("v_password")));
					return;
				}
				setSaving(true);
				try {
					const passwords = {};
					if (forget) passwords[draft.name] = "";
					else if (passwordInput !== "") passwords[draft.name] = passwordInput;
					await api.saveSettings({ targets: editor.index === null ? [...configs, draft] : configs.map((target, index) => index === editor.index ? draft : target) }, void 0, passwords);
					setEditor(null);
					await reload();
					notice(t("saved"));
				} catch (error) {
					report(error);
				} finally {
					setSaving(false);
				}
			};
			const makeDefault = async (name) => {
				try {
					await api.saveSettings({ defaultTarget: name });
					await reload();
				} catch (error) {
					report(error);
				}
			};
			/** Runs a server has going (running or queued); a server with runs is not removed. */
			const loadOf = (target) => {
				const health = statusOf(target.name)?.health;
				return (health?.active_runs ?? 0) + (health?.queued_runs ?? 0);
			};
			const remove = async (target) => {
				const load = loadOf(target);
				if (load > 0) {
					report(new Error(t("serverBusy", {
						name: target.name,
						n: load
					})));
					return;
				}
				if (!globalThis.confirm(t("confirmDeleteServer", { name: target.name }))) return;
				try {
					await api.saveSettings({ targets: configs.filter((item) => item.name !== target.name) });
					await reload();
				} catch (error) {
					report(error);
				}
			};
			const startDeploy = async (target) => {
				if (!globalThis.confirm(t("confirmDeploy", { name: target.name }))) return;
				try {
					const { jobId: id } = await api.deploy(target);
					setDeploy({
						name: target.name,
						jobId: id,
						lines: [],
						done: false,
						ok: null
					});
				} catch (error) {
					report(error);
				}
			};
			const testExisting = async (target) => {
				setTesting(true);
				setTest(null);
				setTrusted(false);
				try {
					setTest({
						name: target.name,
						report: await api.testTarget(target)
					});
				} catch (error) {
					report(error);
				} finally {
					setTesting(false);
				}
			};
			const draft = editor?.draft ?? null;
			const kindInfo = draft === null ? null : KINDS.find((kind) => kind.id === draft.kind) ?? null;
			/** The password login asks for, and whether a saved one exists (shown as a hint, never the value). */
			const savedPassword = editor?.hasPassword ?? false;
			const emptyHint = (key) => defaults === null ? t("optionalHint") : t("defaultIs", { path: defaults[key] });
			const browse = draft === null ? void 0 : { draft: withPassword() ?? draft };
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [deploy !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: EraPanel_module_css_default.card,
				"data-testid": "era-deploy-log",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.cardHeader,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: deploy.done ? deploy.ok ? t("deployDone") : t("deployFailed") : t("deploying", { name: deploy.name }) }), deploy.done && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: EraPanel_module_css_default.link,
							onClick: () => setDeploy(null),
							children: t("closeLog")
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: EraPanel_module_css_default.muted,
						children: t("deployLog")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
						className: `${EraPanel_module_css_default.pre} ${EraPanel_module_css_default.preScroll} ${EraPanel_module_css_default.deployLog}`,
						children: deploy.lines.join("\n") || t("loading")
					})
				]
			}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: EraPanel_module_css_default.card,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.cardHeader,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: t("serversTitle") }), editor === null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
							onClick: openNew,
							children: t("addServer")
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: `${EraPanel_module_css_default.muted} ${EraPanel_module_css_default.intro}`,
						children: t("serversIntro")
					}),
					editor !== null && draft !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.editor,
						"data-testid": "era-server-editor",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: EraPanel_module_css_default.form,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
										label: t("serverKind"),
										hint: kindInfo ? t(kindInfo.help) : void 0,
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
											value: draft.kind,
											onChange: (event) => changeKind(event.target.value),
											children: KINDS.map((kind) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
												value: kind.id,
												children: t(kind.label)
											}, kind.id))
										})
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
										label: t("serverName"),
										hint: t("serverNameHint"),
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
											value: draft.name,
											onChange: (event) => patchDraft({ name: event.target.value }),
											placeholder: "gpu-server",
											autoFocus: true
										})
									}),
									draft.kind === "ssh" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
											label: t("sshHost"),
											hint: t("sshHostHint"),
											children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
												value: draft.sshHost,
												onChange: (event) => patchDraft({ sshHost: event.target.value }),
												placeholder: "user@192.168.1.10"
											})
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
											label: t("remotePort"),
											children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
												type: "number",
												min: 1,
												max: 65535,
												value: draft.remotePort,
												onChange: (event) => patchDraft({ remotePort: Number(event.target.value) })
											})
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
											label: t("localPort"),
											children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
												type: "number",
												min: 1024,
												max: 65535,
												value: draft.localPort,
												onChange: (event) => patchDraft({ localPort: Number(event.target.value) })
											})
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
											label: t("sshArgs"),
											hint: t("sshArgsHint"),
											wide: true,
											children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
												value: sshArgsText,
												onChange: (event) => setSshArgsText(event.target.value),
												placeholder: "-i ~/.ssh/id_ed25519 -p 22"
											})
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Field, {
											label: t("authMethod"),
											wide: true,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
												value: draft.auth ?? "key",
												onChange: (event) => patchDraft({
													auth: event.target.value === "password" ? "password" : "key",
													savePassword: event.target.value === "password" ? draft.savePassword ?? true : void 0
												}),
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
													value: "key",
													children: t("auth_key")
												}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
													value: "password",
													children: t("auth_password")
												})]
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: EraPanel_module_css_default.hint,
												children: draft.auth === "password" ? t("authPasswordHint") : t("authKeyHint")
											})]
										}),
										draft.auth === "password" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
											label: t("sshPassword"),
											hint: savedPassword && passwordInput === "" ? t("passwordStored") : draft.savePassword === false ? t("passwordSessionHint") : t("passwordFileHint"),
											wide: true,
											children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
												className: EraPanel_module_css_default.pathField,
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
													type: "password",
													value: passwordInput,
													onChange: (event) => {
														setPasswordInput(event.target.value);
														setForget(false);
													},
													placeholder: savedPassword ? "••••••••" : "",
													autoComplete: "new-password"
												}), savedPassword && passwordInput === "" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
													type: "button",
													className: EraPanel_module_css_default.button,
													onClick: () => setForget(true),
													disabled: forget,
													children: forget ? t("passwordForgotten") : t("forgetPassword")
												})]
											})
										}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
											label: t("savePassword"),
											children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
												value: draft.savePassword === false ? "0" : "1",
												onChange: (event) => patchDraft({ savePassword: event.target.value === "1" }),
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
													value: "1",
													children: t("passwordSaveFile")
												}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
													value: "0",
													children: t("passwordSaveSession")
												})]
											})
										})] })
									] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
										label: t("serverAddress"),
										hint: draft.kind === "local" ? t("serverAddressHint_local") : void 0,
										wide: true,
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
											value: draft.serviceUrl,
											onChange: (event) => patchDraft({ serviceUrl: event.target.value }),
											placeholder: "http://127.0.0.1:18765"
										})
									}), draft.kind === "local" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PathField, {
										t,
										label: t("pythonBin"),
										hint: t("pythonBinHint"),
										mode: "file",
										value: draft.pythonBin,
										onChange: (pythonBin) => patchDraft({ pythonBin }),
										target: browse,
										placeholder: "C:\\\\path\\\\to\\\\dsh-era\\\\python\\\\.venv\\\\Scripts\\\\era.exe"
									})] }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.advancedToggle}`,
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
											type: "button",
											className: EraPanel_module_css_default.link,
											onClick: () => setAdvanced((current) => !current),
											children: [
												advanced ? "▾" : "▸",
												" ",
												t("advanced")
											]
										})
									}),
									advanced && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(PathField, {
											t,
											label: t("tasksDir"),
											hint: emptyHint("tasksDir"),
											value: draft.tasksDir,
											onChange: (tasksDir) => patchDraft({ tasksDir }),
											target: browse
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(PathField, {
											t,
											label: t("userTasksDir"),
											hint: emptyHint("userTasksDir"),
											value: draft.userTasksDir,
											onChange: (userTasksDir) => patchDraft({ userTasksDir }),
											target: browse
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(PathField, {
											t,
											label: t("runsDir"),
											hint: emptyHint("runsDir"),
											value: draft.runsDir,
											onChange: (runsDir) => patchDraft({ runsDir }),
											target: browse
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(PathField, {
											t,
											label: t("logDir"),
											hint: emptyHint("logDir"),
											value: draft.logDir,
											onChange: (logDir) => patchDraft({ logDir }),
											target: browse
										})
									] })
								]
							}),
							test !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: `${EraPanel_module_css_default.report} ${test.report.serviceOk ? EraPanel_module_css_default.reportOk : test.report.hostKey ? EraPanel_module_css_default.reportWarn : EraPanel_module_css_default.reportError}`,
								"data-testid": "era-test-report",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: EraPanel_module_css_default.reportTitle,
										children: [
											t("testingReport"),
											" · ",
											test.name
										]
									}),
									test.report.messages.map((line, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: line }, index)),
									test.report.hostKey !== void 0 && test.report.hostKey !== null && !test.report.serviceOk && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
										className: EraPanel_module_css_default.trustBox,
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
											type: "checkbox",
											checked: trusted,
											onChange: (event) => !event.target.checked && setTrusted(false)
										}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [t("trustHost", { fingerprint: test.report.hostKey.fingerprint }), !trusted && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
											type: "button",
											className: EraPanel_module_css_default.link,
											onClick: () => void trust(),
											children: t("trustAndRetest")
										})] })]
									})
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: EraPanel_module_css_default.actions,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: EraPanel_module_css_default.button,
										onClick: () => withPassword() !== null && void runTest(withPassword()),
										disabled: testing || saving,
										children: testing ? t("testing") : t("testConnection")
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
										onClick: () => void save(),
										disabled: testing || saving,
										children: t("save")
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: EraPanel_module_css_default.button,
										onClick: () => {
											setEditor(null);
											setTest(null);
										},
										children: t("cancel")
									})
								]
							})
						]
					}),
					configs.length === 0 && editor === null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: `${EraPanel_module_css_default.detailEmpty} ${EraPanel_module_css_default.muted}`,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: t("noServers") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
							onClick: openNew,
							children: t("addServer")
						})]
					}),
					configs.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: EraPanel_module_css_default.tableWrap,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("table", {
							className: EraPanel_module_css_default.table,
							"data-testid": "era-server-table",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("serverName") }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("serverKind") }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("serverAddress") }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("status") }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("gpus") }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("load") }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("version") }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { "aria-label": t("editServer") })
							] }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("tbody", { children: configs.map((target, index) => {
								const status = statusOf(target.name);
								const health = status?.health ?? null;
								const gpu = gpuSummary(health?.gpus ?? []);
								const stale = health !== null && localVersion !== null && target.kind !== "local" && health.version !== localVersion;
								return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: EraPanel_module_css_default.cellName,
										children: [target.name, target.name === defaultTarget && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: `${EraPanel_module_css_default.badge} ${EraPanel_module_css_default.badgeInfo}`,
											children: t("isDefault")
										})]
									}) }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
										className: EraPanel_module_css_default.nowrap,
										title: t(KINDS.find((kind) => kind.id === target.kind)?.help ?? "kindHelp_url"),
										children: t(KINDS.find((kind) => kind.id === target.kind)?.label ?? "kind_url")
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
										className: `${EraPanel_module_css_default.mono} ${EraPanel_module_css_default.cellAddress}`,
										title: target.kind === "local" ? target.pythonBin === "" ? "era" : target.pythonBin : void 0,
										children: addressOf(target)
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("td", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										className: EraPanel_module_css_default.cellStatus,
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: `${EraPanel_module_css_default.dot} ${status?.online ? EraPanel_module_css_default.dotOk : EraPanel_module_css_default.dotError}`,
											"aria-hidden": "true"
										}), status?.online ? t("online") : t("offline")]
									}), status?.detail && !status.online && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: `${EraPanel_module_css_default.cellDetail} ${EraPanel_module_css_default.errorText}`,
										children: status.detail
									})] }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
										className: EraPanel_module_css_default.gpuCell,
										children: gpu === null ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: EraPanel_module_css_default.muted,
											children: health ? t("noGpu") : "–"
										}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
											title: t("gpuLine", {
												name: gpu.names,
												used: gpu.usedGb,
												total: gpu.totalGb,
												util: gpu.util
											}),
											children: [gpu.names, /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: EraPanel_module_css_default.muted,
												children: [
													gpu.usedGb,
													" / ",
													gpu.totalGb,
													" GB · ",
													gpu.util,
													"%"
												]
											})]
										})
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
										className: `${EraPanel_module_css_default.muted} ${EraPanel_module_css_default.nowrap}`,
										children: health ? t("queueSummary", {
											active: health.active_runs,
											queued: health.queued_runs
										}) : "–"
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("td", {
										className: EraPanel_module_css_default.nowrap,
										children: [health ? t("versionLine", { version: health.version }) : "–", stale && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
											className: EraPanel_module_css_default.cellDetail,
											children: t("versionStale")
										})]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: EraPanel_module_css_default.rowActions,
										children: [
											target.name !== defaultTarget && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
												type: "button",
												className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall}`,
												onClick: () => void makeDefault(target.name),
												children: t("setDefault")
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
												type: "button",
												className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall}`,
												onClick: () => void testExisting(target),
												disabled: testing,
												children: t("testConnection")
											}),
											target.kind === "ssh" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
												type: "button",
												className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall} ${EraPanel_module_css_default.buttonPrimary}`,
												onClick: () => void startDeploy(target),
												disabled: deploy !== null && !deploy.done,
												children: t("deploy")
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
												type: "button",
												className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall}`,
												onClick: () => openEdit(index),
												children: t("editServer")
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
												type: "button",
												className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall} ${EraPanel_module_css_default.buttonDanger}`,
												onClick: () => void remove(target),
												disabled: loadOf(target) > 0,
												title: loadOf(target) > 0 ? t("serverBusy", {
													name: target.name,
													n: loadOf(target)
												}) : void 0,
												children: t("deleteServer")
											})
										]
									}) })
								] }, target.name);
							}) })]
						})
					}),
					test !== null && editor === null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: `${EraPanel_module_css_default.report} ${test.report.serviceOk ? EraPanel_module_css_default.reportOk : EraPanel_module_css_default.reportWarn}`,
						"data-testid": "era-test-report",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.reportTitle,
							children: [
								t("testingReport"),
								" · ",
								test.name
							]
						}), test.report.messages.map((line, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: line }, index))]
					})
				]
			})] });
		}
		// src/client/taskspec.ts
		const TEMPLATES = [
			{
				id: "python_function",
				label: "Python 函数",
				hint: "候选是一个函数：引擎按你声明的参数（输入的路径）调用它，保存返回的预测或指标。"
			},
			{
				id: "script",
				label: "脚本 / 命令",
				hint: "候选是一个文件，按你写的命令运行（可以是脚本，也可以是配置文件）。"
			},
			{
				id: "trainer",
				label: "训练器（Trainer 类）",
				hint: "候选是一个类；任务自带固定的启动脚本去训练它，逐 epoch 上报进度。nnU-Net 这类训练用这个。"
			},
			{
				id: "notebook",
				label: "Notebook 单元格",
				hint: "候选是 notebook 里带标记的一个 cell 的内容；整个 notebook 被执行。"
			}
		];
		const EVALUATORS = [
			{
				id: "metrics_json",
				label: "从指标文件读 JSON",
				hint: "候选把 {\"指标\": 数值} 写到输出目录的 metrics.json。"
			},
			{
				id: "stdout_json",
				label: "从标准输出读 JSON",
				hint: "候选打印的最后一行 JSON 对象就是指标。"
			},
			{
				id: "script",
				label: "运行任务自带的评估脚本",
				hint: "任务里的评估脚本读取候选的输出，打印一行 JSON 指标。评估逻辑永远在候选之外。"
			}
		];
		const ID_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;
		const METRIC_PATTERN = /^[a-z][a-z0-9_]*$/;
		const NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
		/** Input names the engine fills in itself; a task input must not shadow them. */
		const RESERVED_INPUTS = /* @__PURE__ */ new Set([
			"task",
			"data",
			"candidate",
			"candidate_file",
			"out",
			"work",
			"python"
		]);
		const PROBLEM_FILE = "problem.md";
		const INITIAL_STUBS = {
			python_function: {
				editable: "solution.py",
				entry: "predict",
				code: "\"\"\"Baseline (C00): the root of the search tree.\"\"\"\n\n\ndef predict(data_path):\n    # Read the input, return the predictions (a list or array; one per row).\n    raise NotImplementedError\n"
			},
			script: {
				editable: "script.py",
				entry: "",
				code: "\"\"\"Baseline (C00): the root of the search tree.\n\nInputs and folders arrive as environment variables: ERA_INPUT_<NAME>, ERA_OUT, ERA_WORK.\n\"\"\"\nimport os\n\nprint('{\"score\": 0.0}')\n"
			},
			trainer: {
				editable: "model.py",
				entry: "Model",
				code: "\"\"\"Baseline (C00): the root of the search tree. The task's launcher drives this class.\"\"\"\n\n\nclass Model:\n    def fit(self, report):\n        \"\"\"Train; call report(epoch, **metrics) once per epoch.\"\"\"\n        raise NotImplementedError\n"
			},
			notebook: {
				editable: "cell.py",
				entry: "",
				code: "# Baseline (C00): the content of the tagged cell.\n"
			}
		};
		/** A default launcher of the trainer template: a task author edits it to fit the training. */
		const DEFAULT_LAUNCHER = `"""Launcher of this task: drives whatever class the candidate defines.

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
`;
		/** A default evaluator script: reads the candidate's output and prints one JSON line. */
		const DEFAULT_EVALUATOR = `"""Evaluator of this task: prints one JSON object of metrics (the engine reads nothing else)."""
from era_runner.engine import runtime

args = runtime.parse_evaluator_flags()
config = runtime.evaluator_config()
# predictions = (args.out / "predictions.npy") ... targets = (args.data / "targets.npy") ...
runtime.write_metrics({"score": 0.0})
`;
		function emptyWizard(template = "script") {
			const stub = INITIAL_STUBS[template];
			return {
				id: "",
				title: "",
				summary: "",
				archived: false,
				description: "# 任务\n\n（写给模型看：目标、数据、约束、要返回什么。）\n",
				template,
				editable: stub.editable,
				initial: stub.code,
				entryPoint: stub.entry,
				functionReturns: "predictions",
				className: template === "trainer" ? "Model" : "",
				launcher: "launch.py",
				launcherCode: DEFAULT_LAUNCHER,
				epochs: "10",
				notebookFile: "notebook.ipynb",
				cellTag: "era_candidate",
				inputs: [],
				prepare: "",
				command: template === "script" ? "{python} {candidate_file}" : "",
				cwd: "candidate",
				env: [],
				python: "",
				timeout: "600",
				retries: "0",
				seed: "123",
				metrics: [{
					name: "score",
					label: "得分",
					unit: "",
					direction: "max",
					primary: true
				}],
				guards: [],
				evaluatorKind: template === "script" ? "stdout_json" : "metrics_json",
				evaluatorScript: "evaluate.py",
				evaluatorCode: DEFAULT_EVALUATOR,
				evaluatorCommand: "",
				metricsFile: "{out}/metrics.json",
				evaluatorVersion: "",
				evaluatorConfig: "",
				iterations: "10",
				cPuct: "1.0",
				extraFiles: {}
			};
		}
		/** The template-specific parts change when the template changes; what was typed elsewhere stays. */
		function withTemplate(current, template) {
			if (template === current.template) return current;
			const stub = INITIAL_STUBS[template];
			return {
				...current,
				template,
				editable: stub.editable,
				initial: stub.code,
				entryPoint: stub.entry,
				functionReturns: current.functionReturns,
				className: template === "trainer" ? "Model" : "",
				command: template === "script" ? current.command || "{python} {candidate_file}" : current.command,
				evaluatorKind: template === "script" ? current.evaluatorKind : current.evaluatorKind === "stdout_json" ? "metrics_json" : current.evaluatorKind
			};
		}
		const initialName = (editable) => `initial_${editable}`;
		function num(text, fallback) {
			const parsed = Number(text);
			return text.trim() === "" ? fallback : Number.isFinite(parsed) ? parsed : fallback;
		}
		/** The files of the task as saved: the description, the baseline candidate, the launcher and the
		*  evaluator typed in the wizard, everything that was uploaded. */
		function filesOf(wizard) {
			const extra = { ...wizard.extraFiles };
			if (wizard.template === "trainer" && wizard.launcher.trim() !== "" && wizard.launcherCode.trim() !== "") extra[wizard.launcher.trim()] = wizard.launcherCode;
			if (wizard.evaluatorKind === "script" && wizard.evaluatorScript.trim() !== "" && wizard.evaluatorCode.trim() !== "") extra[wizard.evaluatorScript.trim()] = wizard.evaluatorCode;
			return {
				[PROBLEM_FILE]: wizard.description,
				[initialName(wizard.editable)]: wizard.initial,
				...extra
			};
		}
		/** The definition the service turns into task.yaml. */
		function toSpec(wizard) {
			const inputs = Object.fromEntries(wizard.inputs.filter((row) => row.name.trim() !== "").map((row) => [row.name.trim(), {
				source: row.source,
				path: row.path.trim()
			}]));
			const executor = {
				template: wizard.template,
				inputs,
				env: Object.fromEntries(wizard.env.filter((row) => row.key.trim() !== "").map((row) => [row.key.trim(), row.value])),
				budget: {
					timeout_sec: num(wizard.timeout, null),
					retries: num(wizard.retries, 0) ?? 0
				},
				seed: num(wizard.seed, null)
			};
			if (wizard.prepare.trim() !== "") executor.prepare = wizard.prepare.trim();
			if (wizard.python.trim() !== "") executor.python = wizard.python.trim();
			if (wizard.template === "python_function") executor.function = {
				entry_point: wizard.entryPoint.trim(),
				arguments: Object.keys(inputs),
				returns: wizard.functionReturns
			};
			else if (wizard.template === "script") executor.script = {
				command: wizard.command.trim(),
				cwd: wizard.cwd
			};
			else if (wizard.template === "trainer") executor.trainer = {
				launcher: wizard.launcher.trim(),
				class_name: wizard.className.trim(),
				epochs: num(wizard.epochs, null)
			};
			else executor.notebook = {
				file: wizard.notebookFile.trim(),
				cell_tag: wizard.cellTag.trim() || "era_candidate"
			};
			const evaluator = { kind: wizard.evaluatorKind };
			if (wizard.evaluatorKind === "script") {
				evaluator.script = wizard.evaluatorScript.trim();
				if (wizard.evaluatorCommand.trim() !== "") evaluator.command = wizard.evaluatorCommand.trim();
			} else if (wizard.evaluatorKind === "metrics_json") evaluator.metrics_file = wizard.metricsFile.trim() || "{out}/metrics.json";
			if (wizard.evaluatorVersion.trim() !== "") evaluator.version = wizard.evaluatorVersion.trim();
			if (wizard.evaluatorConfig.trim() !== "") evaluator.config = JSON.parse(wizard.evaluatorConfig);
			return {
				schema_version: 2,
				id: wizard.id.trim(),
				title: wizard.title.trim(),
				summary: wizard.summary.trim(),
				...wizard.archived ? { archived: true } : {},
				problem: {
					description_file: PROBLEM_FILE,
					initial_solution: initialName(wizard.editable),
					editable: [wizard.editable.trim()]
				},
				executor,
				evaluator,
				metrics: wizard.metrics.filter((row) => row.name.trim() !== "").map((row) => ({
					name: row.name.trim(),
					label: row.label.trim(),
					unit: row.unit.trim(),
					direction: row.direction,
					primary: row.primary
				})),
				guards: wizard.guards.filter((row) => row.metric.trim() !== "").map((row) => ({
					metric: row.metric.trim(),
					op: row.op,
					value: num(row.value, 0) ?? 0,
					label: row.label.trim(),
					locked: row.locked
				})),
				baseline: null,
				search: {
					num_iterations: num(wizard.iterations, 10) ?? 10,
					c_puct: num(wizard.cPuct, 1) ?? 1
				}
			};
		}
		/** A wizard filled from a saved v2 task (its definition and its files). */
		function fromSpec(spec, files) {
			const problem = spec.problem ?? {};
			const executor = spec.executor ?? {};
			const evaluator = spec.evaluator ?? {};
			const search = spec.search ?? {};
			const budget = executor.budget ?? {};
			const template = executor.template ?? "script";
			const base = emptyWizard(template);
			const editable = problem.editable?.[0] ?? base.editable;
			const initialFile = problem.initial_solution ?? initialName(editable);
			const descriptionFile = problem.description_file ?? "problem.md";
			const rows = Object.entries(executor.inputs ?? {}).map(([name, item]) => ({
				name,
				source: item.source ?? "task",
				path: item.path
			}));
			const owned = /* @__PURE__ */ new Set([descriptionFile, initialFile]);
			const extraFiles = Object.fromEntries(Object.entries(files).filter(([name]) => !owned.has(name)));
			const functionSpec = executor.function;
			const scriptSpec = executor.script;
			const trainerSpec = executor.trainer;
			const notebookSpec = executor.notebook;
			return {
				...base,
				id: String(spec.id ?? ""),
				title: String(spec.title ?? ""),
				summary: String(spec.summary ?? ""),
				archived: spec.archived === true,
				description: files[descriptionFile] ?? "",
				template,
				editable,
				initial: files[initialFile] ?? base.initial,
				entryPoint: String(functionSpec?.entry_point ?? base.entryPoint),
				functionReturns: functionSpec?.returns ?? "predictions",
				className: String(trainerSpec?.class_name ?? ""),
				launcher: String(trainerSpec?.launcher ?? "launch.py"),
				launcherCode: files[String(trainerSpec?.launcher ?? "")] ?? base.launcherCode,
				epochs: trainerSpec?.epochs === void 0 || trainerSpec.epochs === null ? "" : String(trainerSpec.epochs),
				notebookFile: String(notebookSpec?.file ?? "notebook.ipynb"),
				cellTag: String(notebookSpec?.cell_tag ?? "era_candidate"),
				inputs: rows,
				prepare: String(executor.prepare ?? ""),
				command: String(scriptSpec?.command ?? ""),
				cwd: scriptSpec?.cwd ?? "candidate",
				env: Object.entries(executor.env ?? {}).map(([key, value]) => ({
					key,
					value
				})),
				python: String(executor.python ?? ""),
				timeout: budget.timeout_sec === void 0 || budget.timeout_sec === null ? "" : String(budget.timeout_sec),
				retries: String(budget.retries ?? 0),
				seed: executor.seed === void 0 || executor.seed === null ? "" : String(executor.seed),
				metrics: (spec.metrics ?? []).map((metric) => ({
					name: String(metric.name ?? ""),
					label: String(metric.label ?? ""),
					unit: String(metric.unit ?? ""),
					direction: metric.direction ?? "max",
					primary: metric.primary === true
				})),
				guards: (spec.guards ?? []).map((guard) => ({
					metric: String(guard.metric ?? ""),
					op: guard.op ?? ">=",
					value: String(guard.value ?? 0),
					label: String(guard.label ?? ""),
					locked: guard.locked === true
				})),
				evaluatorKind: evaluator.kind ?? base.evaluatorKind,
				evaluatorScript: String(evaluator.script ?? "evaluate.py"),
				evaluatorCode: files[String(evaluator.script ?? "")] ?? base.evaluatorCode,
				evaluatorCommand: String(evaluator.command ?? ""),
				metricsFile: String(evaluator.metrics_file ?? "{out}/metrics.json"),
				evaluatorVersion: String(evaluator.version ?? ""),
				evaluatorConfig: evaluator.config === void 0 ? "" : JSON.stringify(evaluator.config, null, 2),
				iterations: String(search.num_iterations ?? 10),
				cPuct: String(search.c_puct ?? 1),
				extraFiles
			};
		}
		/** What keeps the wizard from being saved (empty = fine). Keys name the step: `1:`…`5:`. */
		function problems(wizard) {
			const found = [];
			if (!ID_PATTERN.test(wizard.id.trim())) found.push("1:id");
			if (wizard.title.trim() === "") found.push("1:title");
			if (wizard.description.trim() === "") found.push("2:description");
			if (wizard.editable.trim() === "" || /[\\/\s]/.test(wizard.editable.trim())) found.push("3:editable");
			if (wizard.initial.trim() === "") found.push("3:initial");
			if (wizard.template === "python_function" && !NAME_PATTERN.test(wizard.entryPoint.trim())) found.push("3:entryPoint");
			if (wizard.template === "trainer") {
				if (!NAME_PATTERN.test(wizard.className.trim())) found.push("3:className");
				if (wizard.launcher.trim() === "" || !filesOf(wizard)[wizard.launcher.trim()]) found.push("3:launcher");
			}
			if (wizard.template === "notebook" && !(wizard.notebookFile.trim() in filesOf(wizard))) found.push("3:notebookFile");
			if (wizard.template === "script" && wizard.command.trim() === "") found.push("4:command");
			const names = /* @__PURE__ */ new Set();
			for (const row of wizard.inputs) {
				if (!NAME_PATTERN.test(row.name.trim())) found.push("4:inputs");
				if (names.has(row.name.trim()) || RESERVED_INPUTS.has(row.name.trim())) found.push("4:inputs");
				if (row.path.trim() === "") found.push("4:inputs");
				if (row.source === "server" && !/^([A-Za-z]:[\\/]|\/)/.test(row.path.trim())) found.push("4:inputs");
			}
			if (num(wizard.timeout, 0) !== null && (num(wizard.timeout, 0) ?? 0) <= 0) found.push("4:timeout");
			if (wizard.metrics.filter((row) => row.name.trim() !== "").length === 0) found.push("5:metrics");
			if (wizard.metrics.filter((row) => row.primary).length !== 1) found.push("5:primary");
			for (const row of wizard.metrics) if (row.name.trim() !== "" && !METRIC_PATTERN.test(row.name.trim())) found.push("5:metrics");
			if (wizard.evaluatorKind === "script" && !filesOf(wizard)[wizard.evaluatorScript.trim()]) found.push("5:evaluatorScript");
			if (wizard.evaluatorConfig.trim() !== "") try {
				const parsed = JSON.parse(wizard.evaluatorConfig);
				if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) found.push("5:evaluatorConfig");
			} catch {
				found.push("5:evaluatorConfig");
			}
			if ((num(wizard.iterations, 1) ?? 0) < 1) found.push("5:iterations");
			return [...new Set(found)];
		}
		// src/client/components/TaskWizard.tsx
		const STEP_LABELS = [
			"step1",
			"step2",
			"step3",
			"step4",
			"step5"
		];
		/** A multi-line text control that keeps its content exactly as typed (code and markdown). */
		function CodeArea({ value, onChange, rows = 10, label, hint }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
				label,
				hint,
				wide: true,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
					className: EraPanel_module_css_default.codeArea,
					rows,
					spellCheck: false,
					value,
					onChange: (event) => onChange(event.target.value)
				})
			});
		}
		/** Reads text files the user picks into the task's extra files (one per file, by name). */
		function UploadButton({ t, onFiles }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
				className: EraPanel_module_css_default.button,
				children: [t("upload"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
					type: "file",
					multiple: true,
					className: EraPanel_module_css_default.hiddenInput,
					onChange: (event) => {
						for (const file of Array.from(event.target.files ?? [])) {
							if (file.size > 2097152) {
								onFiles(file.name, `# too large to upload here (${file.size} bytes): put it on the server and reference it as an input\n`);
								continue;
							}
							file.text().then((text) => onFiles(file.name, text));
						}
						event.target.value = "";
					}
				})]
			});
		}
		function TextRow({ value, onChange, placeholder, wide }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
				value,
				placeholder,
				onChange: (event) => onChange(event.target.value),
				className: wide ? EraPanel_module_css_default.growInput : void 0
			});
		}
		/** A file typed in by hand (a small csv, a helper module): the alternative to uploading. */
		function TypedFile({ t, onAdd }) {
			const [name, setName] = (0, react.useState)("");
			const [text, setText] = (0, react.useState)("");
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
				className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.details}`,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("summary", { children: t("addTypedFile") }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
						label: t("fileName"),
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							value: name,
							onChange: (event) => setName(event.target.value),
							placeholder: "data/scores.csv"
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(CodeArea, {
						value: text,
						onChange: setText,
						rows: 6,
						label: t("fileContent")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: EraPanel_module_css_default.actions,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall}`,
							disabled: name.trim() === "",
							onClick: () => {
								onAdd(name.trim(), text);
								setName("");
								setText("");
							},
							children: t("addRow")
						})
					})
				]
			});
		}
		/** The five steps of the task form. Everything it shows lives in the `wizard` object. */
		function TaskWizard({ t, wizard: w, onChange, step, onStep, problems, isNew, server }) {
			const browse = server === void 0 ? void 0 : { name: server };
			const set = (patch) => onChange({
				...w,
				...patch
			});
			const shown = problems.filter((problem) => problem.startsWith(`${step}:`));
			const message = (key) => t(`v_${key}`);
			const stepBody = (() => {
				switch (step) {
					case 1: return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("taskId"),
							hint: t("taskIdHint"),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								value: w.id,
								onChange: (event) => set({ id: event.target.value }),
								disabled: !isNew,
								placeholder: "my_task"
							})
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("taskTitle"),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								value: w.title,
								onChange: (event) => set({ title: event.target.value })
							})
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("taskSummary"),
							wide: true,
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								value: w.summary,
								onChange: (event) => set({ summary: event.target.value })
							})
						})
					] });
					case 2: return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CodeArea, {
						value: w.description,
						onChange: (description) => set({ description }),
						rows: 14,
						label: t("taskDescription"),
						hint: t("taskDescriptionHint")
					});
					case 3: return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Field, {
							label: t("template"),
							wide: true,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
								value: w.template,
								onChange: (event) => onChange(withTemplate(w, event.target.value)),
								children: TEMPLATES.map((template) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: template.id,
									children: template.label
								}, template.id))
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: EraPanel_module_css_default.hint,
								children: TEMPLATES.find((template) => template.id === w.template)?.hint
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("editableFile"),
							hint: t("editableFileHint"),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								value: w.editable,
								onChange: (event) => set({ editable: event.target.value })
							})
						}),
						w.template === "python_function" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("entryPoint"),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								value: w.entryPoint,
								onChange: (event) => set({ entryPoint: event.target.value }),
								placeholder: "predict"
							})
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("functionReturns"),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
								value: w.functionReturns,
								onChange: (event) => set({ functionReturns: event.target.value }),
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
										value: "predictions",
										children: t("returns_predictions")
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
										value: "metrics",
										children: t("returns_metrics")
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
										value: "none",
										children: t("returns_none")
									})
								]
							})
						})] }),
						w.template === "trainer" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("className"),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								value: w.className,
								onChange: (event) => set({ className: event.target.value })
							})
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("epochs"),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								type: "number",
								min: 1,
								value: w.epochs,
								onChange: (event) => set({ epochs: event.target.value })
							})
						})] }),
						w.template === "notebook" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("notebookFile"),
							hint: t("taskFilesHint"),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								value: w.notebookFile,
								onChange: (event) => set({ notebookFile: event.target.value })
							})
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("cellTag"),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								value: w.cellTag,
								onChange: (event) => set({ cellTag: event.target.value })
							})
						})] }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(CodeArea, {
							value: w.initial,
							onChange: (initial) => set({ initial }),
							rows: 12,
							label: `${t("baselineProgram")} · ${w.editable}`
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: EraPanel_module_css_default.actions,
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(UploadButton, {
								t,
								onFiles: (name, text) => {
									if (name === w.editable) set({ initial: text });
									else set({ extraFiles: {
										...w.extraFiles,
										[name]: text
									} });
								}
							})
						})
					] });
					case 4: {
						const patchInput = (index, patch) => set({ inputs: w.inputs.map((row, position) => position === index ? {
							...row,
							...patch
						} : row) });
						const patchEnv = (index, patch) => set({ env: w.env.map((row, position) => position === index ? {
							...row,
							...patch
						} : row) });
						const sources = [
							"task",
							"data",
							"server"
						];
						return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.sectionTitle}`,
								children: t("inputs")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.rowsTable}`,
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("table", {
									className: EraPanel_module_css_default.table,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("inputName") }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("inputSource") }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("inputPath") }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", {})
									] }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tbody", { children: [w.inputs.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("tr", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
										colSpan: 4,
										className: EraPanel_module_css_default.muted,
										children: t("optionalHint")
									}) }), w.inputs.map((row, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextRow, {
											value: row.name,
											onChange: (value) => patchInput(index, { name: value }),
											placeholder: "train"
										}) }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
											value: row.source,
											onChange: (event) => patchInput(index, { source: event.target.value }),
											children: sources.map((source) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
												value: source,
												children: t(`source_${source}`)
											}, source))
										}) }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: row.source === "server" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PathField, {
											t,
											label: "",
											value: row.path,
											onChange: (path) => patchInput(index, { path }),
											target: browse,
											placeholder: "/data/dataset"
										}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextRow, {
											value: row.path,
											onChange: (value) => patchInput(index, { path: value }),
											placeholder: "data/train.csv",
											wide: true
										}) }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
											type: "button",
											className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall} ${EraPanel_module_css_default.buttonDanger}`,
											onClick: () => set({ inputs: w.inputs.filter((_, position) => position !== index) }),
											children: t("removeRow")
										}) })
									] }, index))] })]
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.actions}`,
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall}`,
									onClick: () => set({ inputs: [...w.inputs, {
										name: "",
										source: "task",
										path: ""
									}] }),
									children: t("addInput")
								})
							}),
							w.template === "script" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("command"),
								hint: t("commandHint"),
								wide: true,
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									value: w.command,
									onChange: (event) => set({ command: event.target.value })
								})
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("workDir"),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
									value: w.cwd,
									onChange: (event) => set({ cwd: event.target.value }),
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
										value: "candidate",
										children: t("workDirCandidate")
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
										value: "task",
										children: t("workDirTask")
									})]
								})
							})] }),
							w.template === "trainer" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("launcher"),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									value: w.launcher,
									onChange: (event) => set({ launcher: event.target.value })
								})
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CodeArea, {
								value: w.launcherCode,
								onChange: (launcherCode) => set({ launcherCode }),
								rows: 12,
								label: t("launcherCode")
							})] }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("prepare"),
								hint: t("prepareHint"),
								wide: true,
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									value: w.prepare,
									onChange: (event) => set({ prepare: event.target.value }),
									placeholder: "{python} {task}/prepare.py --out {data}"
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.sectionTitle}`,
								children: t("envVars")
							}),
							w.env.map((row, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.inlineRows}`,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
										label: t("envKey"),
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextRow, {
											value: row.key,
											onChange: (value) => patchEnv(index, { key: value }),
											placeholder: "CUDA_VISIBLE_DEVICES"
										})
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
										label: t("envValue"),
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextRow, {
											value: row.value,
											onChange: (value) => patchEnv(index, { value }),
											placeholder: "0"
										})
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall} ${EraPanel_module_css_default.buttonDanger}`,
										onClick: () => set({ env: w.env.filter((_, position) => position !== index) }),
										children: t("removeRow")
									})
								]
							}, index)),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.actions}`,
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall}`,
									onClick: () => set({ env: [...w.env, {
										key: "",
										value: ""
									}] }),
									children: t("addRow")
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(PathField, {
								t,
								label: t("pythonBin2"),
								mode: "file",
								value: w.python,
								onChange: (python) => set({ python }),
								target: browse,
								placeholder: "python"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("timeout"),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									type: "number",
									min: 1,
									value: w.timeout,
									onChange: (event) => set({ timeout: event.target.value })
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("retries"),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									type: "number",
									min: 0,
									value: w.retries,
									onChange: (event) => set({ retries: event.target.value })
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("seed"),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									type: "number",
									min: 0,
									value: w.seed,
									onChange: (event) => set({ seed: event.target.value })
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.sectionTitle}`,
								children: t("otherTaskFiles")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.muted} ${EraPanel_module_css_default.hint}`,
								children: t("taskFilesHint")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.actions}`,
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(UploadButton, {
									t,
									onFiles: (name, text) => set({ extraFiles: {
										...w.extraFiles,
										[name]: text
									} })
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(TypedFile, {
								t,
								onAdd: (name, text) => set({ extraFiles: {
									...w.extraFiles,
									[name]: text
								} })
							}),
							Object.keys(w.extraFiles).length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.fileChips}`,
								children: Object.entries(w.extraFiles).map(([name, text]) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: EraPanel_module_css_default.chip,
									title: `${text.length} characters`,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: EraPanel_module_css_default.mono,
										children: name
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: EraPanel_module_css_default.link,
										onClick: () => {
											const { [name]: _removed, ...rest } = w.extraFiles;
											set({ extraFiles: rest });
										},
										children: "✕"
									})]
								}, name))
							})
						] });
					}
					default: {
						const patchMetric = (index, patch) => set({ metrics: w.metrics.map((row, position) => position === index ? {
							...row,
							...patch
						} : row) });
						const patchGuard = (index, patch) => set({ guards: w.guards.map((row, position) => position === index ? {
							...row,
							...patch
						} : row) });
						const ops = [
							">=",
							"<=",
							">",
							"<",
							"=="
						];
						return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.sectionTitle}`,
								children: t("metricRows")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.rowsTable}`,
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("table", {
									className: EraPanel_module_css_default.table,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("metricName") }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("metricLabel") }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("unit") }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("direction") }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("primary") }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", {})
									] }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("tbody", { children: w.metrics.map((row, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextRow, {
											value: row.name,
											onChange: (value) => patchMetric(index, { name: value }),
											placeholder: "rmse"
										}) }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextRow, {
											value: row.label,
											onChange: (value) => patchMetric(index, { label: value })
										}) }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextRow, {
											value: row.unit,
											onChange: (value) => patchMetric(index, { unit: value })
										}) }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
											value: row.direction,
											onChange: (event) => patchMetric(index, { direction: event.target.value }),
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
												value: "max",
												children: t("higherIsBetter")
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
												value: "min",
												children: t("lowerIsBetter")
											})]
										}) }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
											type: "radio",
											name: "era-primary-metric",
											checked: row.primary,
											onChange: () => set({ metrics: w.metrics.map((other, position) => ({
												...other,
												primary: position === index
											})) })
										}) }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
											type: "button",
											className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall} ${EraPanel_module_css_default.buttonDanger}`,
											onClick: () => set({ metrics: w.metrics.filter((_, position) => position !== index) }),
											children: t("removeRow")
										}) })
									] }, index)) })]
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.actions}`,
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall}`,
									onClick: () => set({ metrics: [...w.metrics, {
										name: "",
										label: "",
										unit: "",
										direction: "max",
										primary: w.metrics.length === 0
									}] }),
									children: t("addRow")
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.sectionTitle}`,
								children: t("guards2")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.muted} ${EraPanel_module_css_default.hint}`,
								children: t("lockedHint")
							}),
							w.guards.map((row, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.inlineRows}`,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
										label: t("guardMetric"),
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextRow, {
											value: row.metric,
											onChange: (value) => patchGuard(index, { metric: value }),
											placeholder: "metric_name"
										})
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
										label: t("guardOp"),
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
											value: row.op,
											onChange: (event) => patchGuard(index, { op: event.target.value }),
											children: ops.map((op) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
												value: op,
												children: op
											}, op))
										})
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
										label: t("guardValue"),
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextRow, {
											value: row.value,
											onChange: (value) => patchGuard(index, { value })
										})
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
										label: t("guardLabel"),
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextRow, {
											value: row.label,
											onChange: (value) => patchGuard(index, { label: value })
										})
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
										label: t("locked"),
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
											value: row.locked ? "1" : "0",
											onChange: (event) => patchGuard(index, { locked: event.target.value === "1" }),
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
												value: "1",
												children: t("locked")
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
												value: "0",
												children: t("unlocked")
											})]
										})
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall} ${EraPanel_module_css_default.buttonDanger}`,
										onClick: () => set({ guards: w.guards.filter((_, position) => position !== index) }),
										children: t("removeRow")
									})
								]
							}, index)),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.actions}`,
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall}`,
									onClick: () => set({ guards: [...w.guards, {
										metric: "",
										op: ">=",
										value: "0",
										label: "",
										locked: false
									}] }),
									children: t("addRow")
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Field, {
								label: t("evaluatorKind"),
								wide: true,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
									value: w.evaluatorKind,
									onChange: (event) => set({ evaluatorKind: event.target.value }),
									children: EVALUATORS.map((kind) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
										value: kind.id,
										children: kind.label
									}, kind.id))
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: EraPanel_module_css_default.hint,
									children: EVALUATORS.find((kind) => kind.id === w.evaluatorKind)?.hint
								})]
							}),
							w.evaluatorKind === "script" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
									label: t("evaluatorScript"),
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										value: w.evaluatorScript,
										onChange: (event) => set({ evaluatorScript: event.target.value })
									})
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(CodeArea, {
									value: w.evaluatorCode,
									onChange: (evaluatorCode) => set({ evaluatorCode }),
									rows: 10,
									label: t("evaluatorCode")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
									label: t("evaluatorCommand"),
									wide: true,
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										value: w.evaluatorCommand,
										onChange: (event) => set({ evaluatorCommand: event.target.value }),
										placeholder: "{python} {script} --candidate {candidate} --out {out} --work {work} --data {data}"
									})
								})
							] }),
							w.evaluatorKind === "metrics_json" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("metricsFile"),
								wide: true,
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									value: w.metricsFile,
									onChange: (event) => set({ metricsFile: event.target.value })
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("evaluatorVersion"),
								wide: true,
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									value: w.evaluatorVersion,
									onChange: (event) => set({ evaluatorVersion: event.target.value })
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(CodeArea, {
								value: w.evaluatorConfig,
								onChange: (evaluatorConfig) => set({ evaluatorConfig }),
								rows: 4,
								label: t("evaluatorConfig")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("iterations2"),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									type: "number",
									min: 1,
									value: w.iterations,
									onChange: (event) => set({ iterations: event.target.value })
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("cPuct"),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									type: "number",
									min: .01,
									step: .1,
									value: w.cPuct,
									onChange: (event) => set({ cPuct: event.target.value })
								})
							})
						] });
					}
				}
			})();
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.wizard,
				"data-testid": "era-task-wizard",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("ol", {
						className: EraPanel_module_css_default.stepper,
						children: STEP_LABELS.map((label, index) => {
							const number = index + 1;
							const broken = problems.some((problem) => problem.startsWith(`${number}:`));
							return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "button",
								className: `${EraPanel_module_css_default.step} ${step === number ? EraPanel_module_css_default.stepActive : ""} ${broken ? EraPanel_module_css_default.stepBroken : ""}`,
								onClick: () => onStep(number),
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: EraPanel_module_css_default.stepNumber,
									children: number
								}), t(label)]
							}) }, label);
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: EraPanel_module_css_default.form,
						children: stepBody
					}),
					shown.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: `${EraPanel_module_css_default.report} ${EraPanel_module_css_default.reportError}`,
						role: "alert",
						children: shown.map((problem) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: message(problem.slice(problem.indexOf(":") + 1)) }, problem))
					})
				]
			});
		}
		// src/client/pages/TasksPage.tsx
		/**
		* The tasks of one server: what is there, whether each one is ready to run, the way to find
		* out (a baseline validation: the initial solution only, no model), and the form that
		* creates and changes tasks without touching files — a five-step wizard whose result is the
		* task definition plus its files.
		*/
		function TasksPage({ api, t, targets, report, notice, openTab, onOpenRun }) {
			const online = targets.filter((target) => target.online);
			const [chosen, setChosen] = (0, react.useState)(null);
			const [tasks, setTasks] = (0, react.useState)(null);
			const [busyId, setBusyId] = (0, react.useState)(null);
			const [showArchived, setShowArchived] = (0, react.useState)(false);
			const [editor, setEditor] = (0, react.useState)(null);
			const [saving, setSaving] = (0, react.useState)(false);
			const targetName = (online.find((item) => item.name === chosen) ?? online[0] ?? null)?.name ?? null;
			const load = (0, react.useCallback)(async () => {
				if (targetName === null) {
					setTasks(null);
					return;
				}
				try {
					setTasks(await api.listTasks(targetName));
				} catch (error) {
					report(error);
				}
			}, [
				api,
				targetName,
				report
			]);
			(0, react.useEffect)(() => {
				load();
			}, [load]);
			const validate = async (taskId) => {
				if (targetName === null) return;
				setBusyId(taskId);
				try {
					onOpenRun({
						runId: (await api.validateTask(taskId, targetName)).run_id,
						target: targetName
					});
				} catch (error) {
					report(error);
				} finally {
					setBusyId(null);
				}
			};
			const remove = async (task) => {
				if (!globalThis.confirm(t("confirmDeleteTask", { id: task.id }))) return;
				setBusyId(task.id);
				try {
					await api.deleteTask(task.id);
					await load();
				} catch (error) {
					report(error);
				} finally {
					setBusyId(null);
				}
			};
			/** The files and the parsed definition of a task (only v2 tasks can be edited here). */
			const read = async (task) => {
				if (targetName === null) return null;
				const bundle = await api.taskFiles(task.id, targetName);
				if (bundle.spec === void 0 || bundle.spec === null || bundle.spec.schema_version !== 2) {
					report(new Error(t("legacyTask")));
					return null;
				}
				return {
					spec: bundle.spec,
					files: bundle.files
				};
			};
			const openEdit = async (task) => {
				setBusyId(task.id);
				try {
					const loaded = await read(task);
					if (loaded !== null) setEditor({
						wizard: fromSpec(loaded.spec, loaded.files),
						step: 1,
						isNew: false
					});
				} catch (error) {
					report(error);
				} finally {
					setBusyId(null);
				}
			};
			const openCopy = async (task) => {
				setBusyId(task.id);
				try {
					const loaded = await read(task);
					if (loaded === null) return;
					const taken = new Set((tasks ?? []).map((item) => item.id));
					let id = `${task.id}-copy`;
					for (let index = 2; taken.has(id); index += 1) id = `${task.id}-copy${index}`;
					const wizard = fromSpec(loaded.spec, loaded.files);
					setEditor({
						wizard: {
							...wizard,
							id,
							title: `${task.title} ${t("copyTask")}`,
							archived: false
						},
						step: 1,
						isNew: true
					});
				} catch (error) {
					report(error);
				} finally {
					setBusyId(null);
				}
			};
			const setArchived = async (task, archived) => {
				setBusyId(task.id);
				try {
					const loaded = await read(task);
					if (loaded === null) return;
					const { "task.yaml": _definition, ...files } = loaded.files;
					await api.saveTask(task.id, files, {
						...loaded.spec,
						archived
					});
					await load();
					notice(t("saved"));
				} catch (error) {
					report(error);
				} finally {
					setBusyId(null);
				}
			};
			const save = async (thenValidate) => {
				if (editor === null) return;
				const broken = problems(editor.wizard);
				if (broken.length > 0) {
					setEditor({
						...editor,
						step: Number(broken[0]?.split(":")[0] ?? 1)
					});
					return;
				}
				const wizard = editor.wizard;
				setSaving(true);
				try {
					const result = await api.saveTask(wizard.id.trim(), filesOf(wizard), toSpec(wizard));
					setEditor(null);
					await load();
					notice(result.result.ready ? t("saved") : t("savedNotReady", { blockers: result.result.blockers.join("；") }));
					if (thenValidate && result.result.ready) await validate(wizard.id.trim());
				} catch (error) {
					report(error);
				} finally {
					setSaving(false);
				}
			};
			const visible = (tasks ?? []).filter((task) => showArchived || task.archived !== true);
			const archivedCount = (tasks ?? []).length - visible.length;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: EraPanel_module_css_default.card,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: EraPanel_module_css_default.cardHeader,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: t("tasksTitle") }), editor === null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.actions,
						children: [archivedCount > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: EraPanel_module_css_default.button,
							onClick: () => setShowArchived((current) => !current),
							children: showArchived ? t("hideArchived") : `${t("showArchived")} (${archivedCount})`
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
							onClick: () => setEditor({
								wizard: emptyWizard("script"),
								step: 1,
								isNew: true
							}),
							"data-testid": "era-new-task",
							children: t("newTask")
						})]
					})]
				}), editor !== null ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: `${EraPanel_module_css_default.muted} ${EraPanel_module_css_default.intro}`,
						children: t("stepOf", { n: editor.step })
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(TaskWizard, {
						t,
						server: targetName ?? void 0,
						wizard: editor.wizard,
						isNew: editor.isNew,
						step: editor.step,
						problems: problems(editor.wizard),
						onStep: (step) => setEditor({
							...editor,
							step
						}),
						onChange: (wizard) => setEditor({
							...editor,
							wizard
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.actions,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: EraPanel_module_css_default.button,
								disabled: editor.step === 1,
								onClick: () => setEditor({
									...editor,
									step: editor.step - 1
								}),
								children: t("prevStep")
							}),
							editor.step < STEP_LABELS.length ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
								onClick: () => setEditor({
									...editor,
									step: editor.step + 1
								}),
								children: t("nextStep")
							}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
								disabled: saving,
								onClick: () => void save(false),
								children: t("save")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: EraPanel_module_css_default.button,
								disabled: saving,
								onClick: () => void save(true),
								children: t("saveAndValidate")
							})] }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: EraPanel_module_css_default.button,
								disabled: saving,
								onClick: () => setEditor(null),
								children: t("cancel")
							})
						]
					})
				] }) : targetName === null ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: `${EraPanel_module_css_default.detailEmpty} ${EraPanel_module_css_default.muted}`,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: t("noTargets") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
						onClick: () => openTab("servers"),
						children: t("addServer")
					})]
				}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: `${EraPanel_module_css_default.muted} ${EraPanel_module_css_default.intro}`,
						children: t("tasksIntro")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: EraPanel_module_css_default.toolbar,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("tasksOn"),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
								value: targetName,
								onChange: (event) => setChosen(event.target.value),
								children: online.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: item.name,
									children: item.name
								}, item.name))
							})
						})
					}),
					tasks === null ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: EraPanel_module_css_default.muted,
						children: t("loading")
					}) : visible.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: `${EraPanel_module_css_default.detailEmpty} ${EraPanel_module_css_default.muted}`,
						children: t("noTasks")
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: EraPanel_module_css_default.tableWrap,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("table", {
							className: EraPanel_module_css_default.table,
							"data-testid": "era-task-table",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("task") }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("template") }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("metric") }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("source") }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("taskState") }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { "aria-label": t("validateBaseline") })
							] }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("tbody", { children: visible.map((task) => {
								const user = task.source === "user";
								const editable = user && task.schema_version === 2;
								return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", {
									"data-testid": "era-task-row",
									"data-task": task.id,
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("td", { children: [
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: EraPanel_module_css_default.cellName,
												children: [task.title, task.archived && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: EraPanel_module_css_default.badge,
													children: t("archivedBadge")
												})]
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
												className: `${EraPanel_module_css_default.muted} ${EraPanel_module_css_default.mono}`,
												children: task.id
											}),
											task.summary && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
												className: EraPanel_module_css_default.cellDetail,
												children: task.summary
											})
										] }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
											className: EraPanel_module_css_default.nowrap,
											children: task.template || "v1"
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("td", { children: [
											task.primary_label || task.primary_metric,
											task.unit ? ` (${task.unit})` : "",
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
												className: EraPanel_module_css_default.muted,
												children: t(task.direction === "min" ? "lowerIsBetter" : "higherIsBetter")
											})
										] }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("td", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: `${EraPanel_module_css_default.badge} ${user ? EraPanel_module_css_default.badgeInfo : ""}`,
											children: t(task.source === "user" ? "source_user" : task.source === "synced" ? "source_synced" : "source_builtin")
										}), task.version && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
											className: `${EraPanel_module_css_default.muted} ${EraPanel_module_css_default.mono}`,
											children: t("taskVersion", { version: task.version })
										})] }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: task.ready ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: `${EraPanel_module_css_default.badge} ${EraPanel_module_css_default.badgeOk}`,
											children: t("passed")
										}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: `${EraPanel_module_css_default.badge} ${EraPanel_module_css_default.badgeError} ${EraPanel_module_css_default.cellDetail}`,
											children: [t("taskNotReady"), task.blockers.length > 0 && ` · ${task.blockers.join("；")}`]
										}) }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: EraPanel_module_css_default.rowActions,
											children: [
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
													type: "button",
													className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall} ${EraPanel_module_css_default.buttonPrimary}`,
													onClick: () => void validate(task.id),
													disabled: !task.ready || busyId !== null,
													title: t("validateHint"),
													children: t("validateBaseline")
												}),
												editable && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
														type: "button",
														className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall}`,
														onClick: () => void openEdit(task),
														disabled: busyId !== null,
														children: t("editTask")
													}),
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
														type: "button",
														className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall}`,
														onClick: () => void openCopy(task),
														disabled: busyId !== null,
														children: t("copyTask")
													}),
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
														type: "button",
														className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall}`,
														onClick: () => void setArchived(task, task.archived !== true),
														disabled: busyId !== null,
														children: task.archived ? t("unarchiveTask") : t("archiveTask")
													})
												] }),
												user && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
													type: "button",
													className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall} ${EraPanel_module_css_default.buttonDanger}`,
													onClick: () => void remove(task),
													disabled: busyId !== null,
													children: t("deleteTask")
												})
											]
										}) })
									]
								}, task.id);
							}) })]
						})
					})
				] })]
			});
		}
		// src/client/EraPanel.tsx
		const TAB_KEY = "dsh-era:tab";
		/** How often the target statuses (online, GPUs, queue) are re-read while the panel is visible. */
		const STATUS_EVERY_MS = 15e3;
		const TABS = [
			{
				id: "experiments",
				label: "tab_experiments"
			},
			{
				id: "tasks",
				label: "tab_tasks"
			},
			{
				id: "servers",
				label: "tab_servers"
			},
			{
				id: "model",
				label: "tab_model"
			}
		];
		function readTab() {
			const saved = globalThis.localStorage?.getItem(TAB_KEY);
			return TABS.some((tab) => tab.id === saved) ? saved : "experiments";
		}
		/**
		* The ERA panel: a shell with four pages behind one banner — experiments (the dashboard),
		* tasks, servers and the generator. Settings live in the host half; this shell only holds
		* what the pages share (the settings view, the target statuses) and keeps it current.
		*/
		function EraPanel({ t }) {
			const api = (0, react.useMemo)(() => new EraApi(), []);
			const [tab, setTab] = (0, react.useState)(readTab);
			const [targets, setTargets] = (0, react.useState)([]);
			const [settings, setSettings] = (0, react.useState)(null);
			const [banner, setBanner] = (0, react.useState)(null);
			const [focus, setFocus] = (0, react.useState)(null);
			const rootRef = (0, react.useRef)(null);
			(0, react.useEffect)(() => {
				rootRef.current?.scrollTo({ top: 0 });
			}, [tab]);
			const report = (0, react.useCallback)((error) => setBanner({
				kind: "error",
				text: describeError(error)
			}), []);
			const notice = (0, react.useCallback)((text) => setBanner({
				kind: "info",
				text
			}), []);
			const reload = (0, react.useCallback)(async (signal) => {
				const [config, view] = await Promise.all([api.config(signal), api.settings(signal)]);
				setTargets(config.targets);
				setSettings(view);
			}, [api]);
			(0, react.useEffect)(() => {
				const controller = new AbortController();
				reload(controller.signal).catch((error) => {
					if (!(error instanceof DOMException && error.name === "AbortError")) report(error);
				});
				const timer = setInterval(() => {
					if (globalThis.document?.hidden || settings === null) return;
					api.config().then((config) => setTargets(config.targets), () => void 0);
				}, STATUS_EVERY_MS);
				return () => {
					controller.abort();
					clearInterval(timer);
				};
			}, [
				api,
				reload,
				report,
				settings === null
			]);
			(0, react.useEffect)(() => {
				globalThis.localStorage?.setItem(TAB_KEY, tab);
			}, [tab]);
			const openTab = (0, react.useCallback)((next) => {
				setBanner(null);
				setTab(next);
			}, []);
			const openRun = (0, react.useCallback)((ref) => {
				setFocus((current) => ({
					ref,
					token: (current?.token ?? 0) + 1
				}));
				setTab("experiments");
			}, []);
			const props = settings === null ? null : {
				api,
				t,
				targets,
				settings,
				report,
				notice,
				reload,
				openTab
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				ref: rootRef,
				className: EraPanel_module_css_default.root,
				"data-testid": "era-panel",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.pinned,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("header", {
							className: EraPanel_module_css_default.header,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
								className: EraPanel_module_css_default.title,
								children: t("title")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: EraPanel_module_css_default.muted,
								children: t("subtitle")
							})] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: EraPanel_module_css_default.headerSide,
								children: targets.map((target) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: EraPanel_module_css_default.targetChip,
									title: `${t("target")} · ${target.name}${target.detail ? ` — ${target.detail}` : ""}`,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: `${EraPanel_module_css_default.dot} ${target.online ? EraPanel_module_css_default.dotOk : EraPanel_module_css_default.dotError}`,
										"aria-hidden": "true"
									}), target.name]
								}, target.name))
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("nav", {
							className: EraPanel_module_css_default.tabs,
							role: "tablist",
							"aria-label": t("navigation"),
							children: TABS.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								role: "tab",
								"aria-selected": tab === item.id,
								className: `${EraPanel_module_css_default.tab} ${tab === item.id ? EraPanel_module_css_default.tabActive : ""}`,
								onClick: () => openTab(item.id),
								children: t(item.label)
							}, item.id))
						})]
					}),
					banner && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: `${EraPanel_module_css_default.banner} ${banner.kind === "error" ? EraPanel_module_css_default.bannerError : EraPanel_module_css_default.bannerInfo}`,
						role: "status",
						children: [banner.text, /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: EraPanel_module_css_default.link,
							onClick: () => setBanner(null),
							"aria-label": t("dismiss"),
							children: "✕"
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)(PathPickerProvider, {
						api,
						t,
						targets,
						children: [
							!props && !banner && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: EraPanel_module_css_default.muted,
								children: t("loading")
							}),
							props && tab === "experiments" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ExperimentsPage, {
								...props,
								focus
							}),
							props && tab === "tasks" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TasksPage, {
								...props,
								onOpenRun: openRun
							}),
							props && tab === "servers" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ServersPage, { ...props }),
							props && tab === "model" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ModelPage, { ...props })
						]
					})
				]
			});
		}
		// src/client/locales.ts
		/** Dictionaries of the `dsh-era` namespace. `EraLocaleKey` is the key set every locale must cover. */
		const zh = {
			panel: "ERA",
			title: "ERA 实验看板",
			subtitle: "Flat UCB 树搜索 · 每轮一个候选",
			serviceOk: "服务正常",
			unavailable: "ERA 服务不可用",
			retry: "刷新",
			dismiss: "关闭提示",
			task: "任务",
			noTasks: "没有可用任务",
			taskNotReady: "未就绪",
			run: "运行",
			target: "执行目标",
			targetOffline: "离线",
			pickRun: "选择运行",
			noRun: "选择一个运行，或开始新实验",
			emptyRuns: "还没有运行",
			iterations: "轮次",
			/** A field the run's source does not report (an original entry has no rounds or candidates). */
			notProvided: "未提供",
			start: "开始实验",
			stop: "停止",
			confirmStop: "确定停止这次搜索？正在执行的候选会被终止，已完成的候选保留。",
			finished: "已完成候选",
			failed: "失败",
			current: "当前",
			best: "保护线内最佳",
			bestNone: "暂无通过保护线的候选",
			highestViolates: "最优原始值 {id} = {value} 违反保护线",
			stoppedByUser: "已停止（用户操作）",
			idle: "空闲",
			elapsed: "已用时",
			waitingForWorker: "等待工作进程",
			round: "第 {n} 轮",
			candidate: "候选",
			parent: "父方案",
			hypothesis: "研究假设",
			diff: "代码差异（相对 {id}）",
			diffBaseline: "代码差异（相对基线）",
			noHypothesis: "（尚无）",
			progress: "进度",
			scatter: "候选性能",
			plottedMetric: "纵轴",
			detail: "候选详情",
			pickCandidate: "点击散点或候选行查看详情",
			metrics: "指标",
			metric: "指标",
			vsParent: "相对父方案",
			vsBaseline: "相对基线",
			guards: "保护线",
			passed: "通过",
			violated: "违反",
			noGuards: "任务未设保护线",
			inProgress: "进行中",
			evaluatedPoints: "个已评估",
			lowerIsBetter: "越小越好",
			higherIsBetter: "越大越好",
			baseline: "基线",
			taskBaseline: "同预算基线",
			cachedScore: "分数来自缓存",
			failedAt: "{stage} 阶段失败",
			noMetrics: "尚无指标",
			waitingForEval: "评估后显示",
			noDiff: "与目标完全相同",
			isBaseline: "这就是基线本身",
			programPath: "查看完整程序（{path}）",
			tab_diff: "代码差异",
			tab_config: "配置",
			tab_log: "日志",
			tab_artifacts: "产物",
			config: "执行配置",
			logs: "日志",
			artifacts: "产物",
			loadFullLog: "加载完整日志",
			noLog: "没有日志",
			noArtifacts: "没有产物",
			binaryFile: "二进制文件（{size}），无法预览",
			truncated: "仅显示末尾",
			running: "运行中",
			loading: "加载中…",
			state_queued: "排队中",
			state_running: "运行中",
			state_completed: "已完成",
			state_failed: "失败",
			state_stopped: "已停止",
			cstate_queued: "排队",
			cstate_generating: "生成方案",
			cstate_executing: "执行",
			cstate_evaluating: "评估",
			cstate_completed: "完成",
			cstate_failed: "失败",
			cstate_stopped: "停止",
			epoch: "epoch {done}/{total}",
			tab_experiments: "实验",
			tab_tasks: "任务",
			tab_servers: "服务器",
			tab_model: "模型",
			navigation: "ERA 面板导航",
			saved: "已保存，立即生效",
			noTargets: "还没有执行服务器。到「服务器」页添加一台，就可以在这里开始实验。",
			addServer: "添加服务器",
			gpuSummary: "GPU：{names} · 显存已用 {used} / {total} GB · 利用率 {util}%",
			queueSummary: "进行中 {active} · 排队 {queued}",
			load: "负载",
			serversTitle: "执行服务器",
			serversIntro: "每台服务器上运行一个 ERA 服务。添加、修改、删除都立即生效，不用改配置文件，也不用重启 DSH。",
			noServers: "还没有服务器。添加一台本机或 SSH 服务器后，「实验」页就能选择它来运行任务。",
			editServer: "编辑",
			deleteServer: "删除",
			serverBusy: "「{name}」上还有 {n} 个运行在进行或排队，结束后才能删除它（现在可以把它设为非默认，或先停止那些运行）",
			confirmDeleteServer: "删除服务器「{name}」？只断开本机的连接，服务器上的服务、任务和运行都保留。",
			setDefault: "设为默认",
			isDefault: "默认",
			serverKind: "类型",
			status: "状态",
			version: "版本",
			kind_local: "本机",
			kind_ssh: "SSH 服务器",
			kind_url: "已有地址",
			kindHelp_local: "插件在本机启动并守护 ERA 服务（CPU 实验或本机 GPU）。",
			kindHelp_ssh: "通过 SSH 免密登录建隧道连接；可以从这里一键部署或更新服务。",
			kindHelp_url: "服务已经在别处运行并能直接访问，插件只连接。",
			serverName: "名称",
			serverNameHint: "显示在「实验」页的下拉框里，例如 gpu-server",
			serverAddress: "服务地址",
			serverAddressHint_local: "插件按这里的端口启动本机服务",
			sshHost: "SSH 主机",
			sshHostHint: "~/.ssh/config 里的别名，或 user@192.168.1.10",
			remotePort: "服务器端口",
			localPort: "本机隧道端口",
			sshArgs: "额外 SSH 参数",
			sshArgsHint: "例如 -i ~/.ssh/id_ed25519；按空格分开",
			pythonBin: "启动程序的路径",
			pythonBinHint: "留空自动查找 PATH 上的 era 或仓库内 python/.venv 虚拟环境",
			tasksDir: "内置任务目录",
			userTasksDir: "我的任务目录",
			runsDir: "运行数据目录",
			logDir: "日志目录",
			optionalHint: "留空使用默认位置",
			advanced: "高级（目录与端口）",
			testConnection: "测试连接",
			testing: "测试中…",
			save: "保存",
			cancel: "取消",
			online: "在线",
			offline: "离线",
			gpus: "GPU",
			gpuLine: "{name}：显存已用 {used} / {total} GB，利用率 {util}%",
			noGpu: "没有检测到 GPU",
			versionLine: "版本 {version}",
			versionStale: "与本机版本不同，建议重新部署",
			deploy: "部署 / 更新",
			confirmDeploy: "把 ERA 服务部署到「{name}」？服务器上的旧服务会重启，进行中的搜索不受影响。首次部署需要几分钟（安装 uv 与依赖）。",
			deploying: "正在部署到 {name}…",
			deployDone: "部署完成，服务已启动",
			deployFailed: "部署没有成功，看下面的日志",
			deployLog: "部署日志",
			closeLog: "收起日志",
			nameRequired: "请给服务器起个名字",
			nameDuplicate: "已经有一台叫「{name}」的服务器",
			sshHostRequired: "请填写 SSH 主机",
			addressInvalid: "服务地址不是合法的 URL（形如 http://127.0.0.1:18766）",
			testingReport: "测试结果",
			modelTitle: "方案生成器",
			modelIntro: "决定每一轮的候选方案从哪里来：大模型按 ERA 的提示词改写程序，或者按固定顺序播放一组脚本（不需要模型和密钥）。这里的设置随每次运行下发到所选服务器，服务器上不保存密钥。",
			generatorKind: "生成方式",
			gen_openai: "大模型（OpenAI 兼容接口）",
			gen_scripted: "脚本序列（不需要模型）",
			modelName: "模型名",
			baseUrl: "接口地址",
			baseUrlHint: "例如 https://api.deepseek.com/v1",
			apiKeyEnv: "密钥环境变量名",
			apiKeyEnvHint: "启动 DSH 的环境里有这个变量时，直接用它",
			apiKey: "API 密钥",
			apiKeyStored: "已保存一个密钥（不再显示）。留空保持不变，输入新值会替换它。",
			apiKeyFromEnv: "当前从环境变量 {name} 读取密钥。",
			apiKeyNone: "没有可用的密钥：在下面输入并保存，或设置环境变量后重启 DSH。没有密钥时仍可试跑基线和运行「脚本序列」。",
			forgetKey: "忘记已保存的密钥",
			temperature: "温度",
			scriptedPrograms: "脚本目录",
			scriptedProgramsHint: "留空默认使用仓库自带的 examples/scripted；服务器使用部署时自带的示例脚本",
			testModel: "测试模型",
			modelTestOk: "可用，{ms} 毫秒",
			modelTestFail: "不可用",
			general: "常规",
			on: "开启",
			off: "关闭",
			pollMs: "看板刷新间隔（毫秒）",
			toolsEnabled: "允许对话里的 ERA 工具（列出运行、查看候选、对比）",
			toolsEnabledHint: "这一项重启 DSH 后生效",
			unsavedKeyHint: "输入框里的密钥会先用于测试，点「保存」才会写入本机设置文件（仅本人可读）。",
			tasksTitle: "任务",
			deleteTask: "删除",
			taskState: "状态",
			source: "来源",
			tasksIntro: "任务是一个文件夹（task.yaml、问题描述、初始方案和数据）。内置任务随 ERA 发布、只读；「我的任务」保存在本机，保存后同步到所有在线服务器。",
			source_builtin: "内置",
			source_user: "我的",
			source_synced: "同步",
			taskVersion: "版本 {version}",
			tasksOn: "查看服务器",
			validateBaseline: "试跑基线",
			validateHint: "只评估初始方案，不调用模型：用来确认任务在这台服务器上能跑通",
			confirmDeleteTask: "删除任务「{id}」？它的历史运行会保留。",
			taskFiles: "文件",
			tasksCount: "{n} 个任务",
			validateStarted: "基线试跑已开始，正在打开运行",
			newTask: "新建任务",
			editTask: "编辑",
			copyTask: "复制",
			archiveTask: "归档",
			unarchiveTask: "取消归档",
			showArchived: "显示已归档",
			hideArchived: "隐藏已归档",
			archivedBadge: "已归档",
			step1: "基本信息",
			step2: "问题描述",
			step3: "候选",
			step4: "执行",
			step5: "评分",
			stepOf: "第 {n} 步，共 5 步",
			taskId: "任务 ID",
			taskIdHint: "小写字母、数字、- 或 _；保存时就是文件夹名",
			taskTitle: "标题",
			taskSummary: "一句话说明",
			taskDescription: "问题描述（写给模型）",
			taskDescriptionHint: "目标、数据、约束、要返回什么。评估逻辑不要写在这里。",
			template: "执行模板",
			editableFile: "候选文件名",
			editableFileHint: "模型每一轮改写的就是这个文件",
			baselineProgram: "初始方案（基线 C00）",
			upload: "上传文本文件",
			entryPoint: "函数名",
			functionReturns: "函数返回",
			returns_predictions: "预测数组（保存为 predictions.npy）",
			returns_metrics: "指标字典（保存为 metrics.json）",
			returns_none: "不返回（结果写到 ERA_OUT 目录）",
			className: "类名",
			launcher: "启动脚本文件名",
			launcherCode: "启动脚本内容",
			epochs: "训练 epoch 数",
			notebookFile: "Notebook 文件（在下方上传）",
			cellTag: "Cell 标记",
			inputs: "输入",
			inputName: "名称",
			inputSource: "位置",
			source_task: "任务目录",
			source_data: "准备数据目录",
			source_server: "服务器绝对路径",
			inputPath: "路径",
			addInput: "添加输入",
			addRow: "添加一行",
			removeRow: "移除",
			prepare: "准备命令（可选）",
			prepareHint: "首次运行前执行一次，输出到 {data}；任务文件变化后会重新执行",
			command: "运行命令",
			commandHint: "按空格分开；{python} {candidate_file} {out} {work} {task} {data} 和输入名会替换为路径",
			workDir: "工作目录",
			workDirCandidate: "候选目录",
			workDirTask: "任务目录（只读）",
			envVars: "环境变量",
			envKey: "变量名",
			envValue: "值",
			pythonBin2: "Python 解释器（可选）",
			timeout: "超时（秒）",
			retries: "失败重试次数",
			seed: "随机种子",
			otherTaskFiles: "其他任务文件",
			taskFilesHint: "数据、参考资料、辅助模块等文本文件；大文件请放到服务器上，再用「输入」引用",
			addTypedFile: "手动添加一个文件",
			fileName: "文件名（可含子目录）",
			fileContent: "文件内容",
			metricRows: "指标",
			metricName: "指标名",
			metricLabel: "显示名",
			unit: "单位",
			direction: "方向",
			primary: "主指标",
			guards2: "保护线",
			guardMetric: "指标",
			guardOp: "条件",
			guardValue: "阈值",
			guardLabel: "说明",
			locked: "已锁定",
			unlocked: "未锁定",
			lockedHint: "有未锁定的保护线时任务不能开始运行",
			evaluatorKind: "评估方式",
			evaluatorScript: "评估脚本文件名",
			evaluatorCode: "评估脚本内容",
			evaluatorCommand: "评估命令（可选）",
			metricsFile: "指标文件",
			evaluatorVersion: "评估版本",
			evaluatorConfig: "评估配置（JSON，可选）",
			iterations2: "搜索轮数",
			cPuct: "探索系数 c_puct",
			prevStep: "上一步",
			nextStep: "下一步",
			saveAndValidate: "保存并试跑基线",
			fixStep: "第 {n} 步还有没填好的地方",
			legacyTask: "旧协议（v1）任务：可以运行，不能在这里编辑",
			savedNotReady: "已保存，但还不能运行：{blockers}",
			v_id: "任务 ID 只能是小写字母、数字、- 或 _",
			v_title: "请填写标题",
			v_description: "请填写问题描述",
			v_editable: "候选文件名不能为空，也不能含路径分隔符或空格",
			v_initial: "请填写初始方案",
			v_entryPoint: "请填写函数名",
			v_className: "请填写类名",
			v_launcher: "请填写启动脚本文件名",
			v_notebookFile: "notebook 文件不在任务文件里：请在第 4 步上传",
			v_command: "请填写运行命令",
			v_inputs: "输入名称需是标识符且不重复，路径不能为空；服务器路径必须是绝对路径",
			v_timeout: "超时必须是正数（秒）",
			v_metrics: "至少一个指标；指标名以小写字母开头，只含小写字母、数字和 _",
			v_primary: "恰好一个主指标",
			v_evaluatorScript: "请填写评估脚本文件名",
			v_evaluatorConfig: "评估配置必须是 JSON 对象",
			v_iterations: "搜索轮数至少为 1",
			browse: "浏览…",
			pickerThisMachine: "本机",
			pickerDraftServer: "当前表单里的服务器",
			pickerServer: "在哪台机器上找",
			pickerPath: "路径（回车跳转）",
			pickerUp: "上级",
			pickerHome: "家目录",
			pickerFilter: "过滤…",
			pickerEmpty: "这个目录里没有可选的内容",
			pickerTruncated: "条目太多，只显示前面一部分；用过滤框缩小范围",
			pickerNewFolder: "新建文件夹",
			pickerFolderName: "文件夹名",
			pickerCreate: "新建",
			pickerChoose: "选择",
			defaultIs: "留空 = {path}",
			authMethod: "登录方式",
			auth_key: "密钥（用本机的 ssh 配置）",
			auth_password: "账号密码",
			authKeyHint: "用 ~/.ssh/config 的别名、密钥或 ssh-agent；服务器要先放好本机公钥。",
			authPasswordHint: "用密码登录。密码只交给 ssh 进程，不进任何脚本；可以存到本机设置文件，也可以只在本次运行中使用。",
			sshPassword: "密码",
			passwordStored: "已经保存了一个密码（不再显示）。留空保持不变，输入新值会替换它。",
			passwordSessionHint: "不保存时只在本次 DSH 运行里有效，重启后要重新输入。",
			passwordFileHint: "保存到本机设置文件（仅本人可读），保存后界面不再显示它。",
			savePassword: "密码怎么保存",
			passwordSaveFile: "保存到本机设置文件（仅本人可读）",
			passwordSaveSession: "只在本次运行中记住",
			forgetPassword: "忘记已保存的密码",
			passwordForgotten: "保存后会忘记密码",
			v_password: "选择了密码登录：请填写密码",
			trustHost: "这是第一次连接这台服务器，它的身份指纹是 {fingerprint}。请与服务器管理员核对后再信任。",
			trustAndRetest: "我已核对，信任并重新测试",
			entry: "入口",
			entries: "原版入口",
			legacyTasks: "旧版插件任务",
			noEntries: "这台机器上没有原版入口",
			entryManual: "只能手工运行：{manual}",
			builtinTask: "此入口使用内置任务。",
			promptNone: "此入口不接收问题文本。",
			promptNote: "入口说明：{note}",
			originUpstream: "原版入口",
			originPlugin: "旧版插件运行",
			label: "标签",
			submission: "提交内容",
			input: "输入",
			inputState: "状态",
			value: "值",
			fileDigest: "文件摘要",
			noInputs: "没有提交任何输入：入口使用自己的默认值。",
			istate_omitted: "省略（用入口默认）",
			istate_explicit: "显式传值",
			istate_empty: "空文本",
			istate_service: "由服务填写",
			launch: "启动方式",
			workingDir: "工作目录",
			outputDir: "结果文件夹",
			interpreter: "解释器",
			sourceCheck: "源码树",
			sourceOk: "符合固定提交 {commit}",
			sourceBad: "不是固定提交的那棵树（{problems} 处问题）",
			process: "入口进程",
			exitCode: "退出码",
			supervisorLog: "服务端这一侧的记录（监督进程日志末尾）",
			metricSource: "来源（文件与位置）",
			rawLog: "原始日志",
			backToLog: "回到日志",
			records: "运行记录",
			otherFiles: "其他文件",
			view: "查看",
			download: "下载",
			tooLargeToDownload: "文件超过 {limit}，无法整份取回；请在服务器的结果文件夹取用：{folder}",
			moreFiles: "还有未列出的文件；完整列表在结果文件夹：{folder}",
			failure_cancelled: "排队时取消",
			failure_stopped: "已停止（用户操作）",
			failure_experiment: "实验报错",
			"failure_no-result": "没有写出要求的结果",
			failure_launch: "入口进程没有启动",
			"failure_source-check": "源码树校验未通过",
			failure_interrupted: "进程意外结束",
			f_required: "必填",
			f_integer: "需要整数",
			f_number: "需要数字",
			f_min: "不能小于 {min}",
			f_max: "不能大于 {max}",
			starting: "启动中…",
			channel_argv: "命令行参数",
			channel_stdin: "标准输入",
			channel_file: "写入工作目录的文件",
			willOmit: "将省略（用入口的默认值）",
			willSend: "将按原样提交",
			willSendEmpty: "将提交空文本",
			omitAgain: "恢复省略"
		};
		/** English covers every key of the Chinese source dictionary. */
		const en = {
			panel: "ERA",
			title: "ERA experiment dashboard",
			subtitle: "Flat UCB tree search · one candidate per round",
			serviceOk: "service ok",
			unavailable: "ERA service unavailable",
			retry: "Refresh",
			dismiss: "Dismiss",
			task: "Task",
			noTasks: "No tasks available",
			taskNotReady: "not ready",
			run: "Run",
			target: "Target",
			targetOffline: "offline",
			pickRun: "pick a run",
			noRun: "Select a run, or start a new experiment",
			emptyRuns: "No runs yet",
			iterations: "Rounds",
			notProvided: "not reported",
			start: "Start",
			stop: "Stop",
			confirmStop: "Stop this search? The running candidate is terminated; finished candidates are kept.",
			finished: "Finished candidates",
			failed: "failed",
			current: "Current",
			best: "Best within guard lines",
			bestNone: "No candidate passes every guard line yet",
			highestViolates: "Best raw value {id} = {value} violates a guard line",
			stoppedByUser: "Stopped by user",
			idle: "idle",
			elapsed: "elapsed",
			waitingForWorker: "waiting for the worker process",
			round: "Round {n}",
			candidate: "Candidate",
			parent: "Parent",
			hypothesis: "Hypothesis",
			diff: "Code diff (against {id})",
			diffBaseline: "Code diff (against baseline)",
			noHypothesis: "(none yet)",
			progress: "Progress",
			scatter: "Candidate performance",
			plottedMetric: "y axis",
			detail: "Candidate detail",
			pickCandidate: "Click a point or a row to open a candidate",
			metrics: "Metrics",
			metric: "Metric",
			vsParent: "vs parent",
			vsBaseline: "vs baseline",
			guards: "Guard lines",
			passed: "passed",
			violated: "violated",
			noGuards: "The task has no guard line",
			inProgress: "in progress",
			evaluatedPoints: "evaluated",
			lowerIsBetter: "lower is better",
			higherIsBetter: "higher is better",
			baseline: "baseline",
			taskBaseline: "same-budget baseline",
			cachedScore: "score from cache",
			failedAt: "Failed at {stage}",
			noMetrics: "No metrics yet",
			waitingForEval: "Shown after evaluation",
			noDiff: "Identical to the target",
			isBaseline: "This is the baseline itself",
			programPath: "Show the full program ({path})",
			tab_diff: "Code diff",
			tab_config: "Config",
			tab_log: "Log",
			tab_artifacts: "Artifacts",
			config: "Execution config",
			logs: "Logs",
			artifacts: "Artifacts",
			loadFullLog: "Load the full log",
			noLog: "No log",
			noArtifacts: "No artifacts",
			binaryFile: "Binary file ({size}), not previewable",
			truncated: "tail only",
			running: "running",
			loading: "Loading…",
			state_queued: "queued",
			state_running: "running",
			state_completed: "completed",
			state_failed: "failed",
			state_stopped: "stopped",
			cstate_queued: "queued",
			cstate_generating: "generating",
			cstate_executing: "executing",
			cstate_evaluating: "evaluating",
			cstate_completed: "completed",
			cstate_failed: "failed",
			cstate_stopped: "stopped",
			epoch: "epoch {done}/{total}",
			tab_experiments: "Experiments",
			tab_tasks: "Tasks",
			tab_servers: "Servers",
			tab_model: "Model",
			navigation: "ERA panel navigation",
			saved: "Saved — effective immediately",
			noTargets: "No execution server yet. Add one under \"Servers\" to start experiments here.",
			addServer: "Add a server",
			gpuSummary: "GPUs: {names} · memory {used} / {total} GB · utilization {util}%",
			queueSummary: "{active} active · {queued} queued",
			load: "Load",
			serversTitle: "Execution servers",
			serversIntro: "Each server runs one ERA service. Adding, editing and removing take effect at once — no config file, no restart of DSH.",
			noServers: "No server yet. Add a local or an SSH server and the \"Experiments\" page can run tasks on it.",
			editServer: "Edit",
			deleteServer: "Delete",
			serverBusy: "\"{name}\" still has {n} run(s) going or queued; it can be removed once they end (stop them, or make another server the default for now)",
			confirmDeleteServer: "Remove the server \"{name}\"? Only the connection from this machine is closed; the service, tasks and runs on the server stay.",
			setDefault: "Set as default",
			isDefault: "default",
			serverKind: "Kind",
			status: "Status",
			version: "Version",
			kind_local: "This machine",
			kind_ssh: "SSH server",
			kind_url: "Reachable URL",
			kindHelp_local: "The plugin starts and supervises the ERA service here (CPU experiments or a local GPU).",
			kindHelp_ssh: "Connected through a key-based SSH tunnel; the service can be deployed or updated from here.",
			kindHelp_url: "The service already runs somewhere reachable; the plugin only connects.",
			serverName: "Name",
			serverNameHint: "Shown in the target list of \"Experiments\", e.g. gpu-server",
			serverAddress: "Service URL",
			serverAddressHint_local: "The plugin starts the local service on this port",
			sshHost: "SSH host",
			sshHostHint: "An alias from ~/.ssh/config, or user@192.168.1.10",
			remotePort: "Server port",
			localPort: "Local tunnel port",
			sshArgs: "Extra SSH arguments",
			sshArgsHint: "e.g. -i ~/.ssh/id_ed25519, separated by spaces",
			pythonBin: "Path of the launcher",
			pythonBinHint: "Leave empty to auto-detect era on PATH or python/.venv in this repository",
			tasksDir: "Built-in tasks folder",
			userTasksDir: "My tasks folder",
			runsDir: "Runs folder",
			logDir: "Logs folder",
			optionalHint: "Leave empty for the default location",
			advanced: "Advanced (folders and ports)",
			testConnection: "Test connection",
			testing: "Testing…",
			save: "Save",
			cancel: "Cancel",
			online: "online",
			offline: "offline",
			gpus: "GPUs",
			gpuLine: "{name}: memory {used} / {total} GB, utilization {util}%",
			noGpu: "No GPU detected",
			versionLine: "version {version}",
			versionStale: "differs from this machine — deploy again",
			deploy: "Deploy / update",
			confirmDeploy: "Deploy the ERA service to \"{name}\"? The old service on the server restarts; running searches are not affected. The first deploy takes a few minutes (uv and dependencies).",
			deploying: "Deploying to {name}…",
			deployDone: "Deployed — the service is up",
			deployFailed: "The deploy did not succeed; see the log below",
			deployLog: "Deploy log",
			closeLog: "Hide the log",
			nameRequired: "Give the server a name",
			nameDuplicate: "A server named \"{name}\" already exists",
			sshHostRequired: "Fill in the SSH host",
			addressInvalid: "The service URL is not a valid URL (like http://127.0.0.1:18766)",
			testingReport: "Test result",
			modelTitle: "Solution generator",
			modelIntro: "Where each round's candidate comes from: a model rewrites the program following the ERA prompt, or a fixed sequence of scripts plays back (no model, no key). These settings travel with every run to the chosen server; no key is stored on a server.",
			generatorKind: "Generator",
			gen_openai: "Model (OpenAI-compatible API)",
			gen_scripted: "Scripted sequence (no model)",
			modelName: "Model",
			baseUrl: "Base URL",
			baseUrlHint: "e.g. https://api.deepseek.com/v1",
			apiKeyEnv: "Key environment variable",
			apiKeyEnvHint: "When the environment DSH starts in has this variable, it is used directly",
			apiKey: "API key",
			apiKeyStored: "A key is stored (never shown again). Leave empty to keep it; type a new one to replace it.",
			apiKeyFromEnv: "The key currently comes from the environment variable {name}.",
			apiKeyNone: "No key available: type one below and save, or set the environment variable and restart DSH. Without a key you can still validate baselines and run the scripted generator.",
			forgetKey: "Forget the stored key",
			temperature: "Temperature",
			scriptedPrograms: "Scripts folder",
			scriptedProgramsHint: "Leave empty to use examples/scripted in this repository; servers use the examples shipped at deploy",
			testModel: "Test the model",
			modelTestOk: "Works, {ms} ms",
			modelTestFail: "Not working",
			general: "General",
			on: "On",
			off: "Off",
			pollMs: "Dashboard refresh interval (ms)",
			toolsEnabled: "ERA conversation tools (list runs, read a candidate, compare)",
			toolsEnabledHint: "Takes effect after a restart of DSH",
			unsavedKeyHint: "A key typed here is used for the test first; \"Save\" writes it to this machine's settings file (readable by you only).",
			tasksTitle: "Tasks",
			deleteTask: "Delete",
			taskState: "State",
			source: "Source",
			tasksIntro: "A task is a folder (task.yaml, the problem statement, the initial solution and data). Built-in tasks ship with ERA and are read-only; \"my tasks\" are kept on this machine and synced to every online server on save.",
			source_builtin: "built-in",
			source_user: "mine",
			source_synced: "synced",
			taskVersion: "version {version}",
			tasksOn: "Server",
			validateBaseline: "Validate baseline",
			validateHint: "Evaluates only the initial solution, without a model: checks that the task runs on this server",
			confirmDeleteTask: "Delete the task \"{id}\"? Its past runs are kept.",
			taskFiles: "files",
			tasksCount: "{n} tasks",
			validateStarted: "Baseline validation started — opening the run",
			newTask: "New task",
			editTask: "Edit",
			copyTask: "Copy",
			archiveTask: "Archive",
			unarchiveTask: "Unarchive",
			showArchived: "Show archived",
			hideArchived: "Hide archived",
			archivedBadge: "archived",
			step1: "Basics",
			step2: "Problem",
			step3: "Candidate",
			step4: "Execution",
			step5: "Scoring",
			stepOf: "Step {n} of 5",
			taskId: "Task ID",
			taskIdHint: "lowercase letters, digits, - or _; it is the folder name",
			taskTitle: "Title",
			taskSummary: "One-line summary",
			taskDescription: "Problem statement (for the model)",
			taskDescriptionHint: "Goal, data, constraints, what to return. Keep the scoring logic out of it.",
			template: "Execution template",
			editableFile: "Candidate file name",
			editableFileHint: "the file the model rewrites every round",
			baselineProgram: "Initial solution (baseline C00)",
			upload: "Upload text files",
			entryPoint: "Function name",
			functionReturns: "The function returns",
			returns_predictions: "a predictions array (saved as predictions.npy)",
			returns_metrics: "a dict of metrics (saved as metrics.json)",
			returns_none: "nothing (results are written to the ERA_OUT folder)",
			className: "Class name",
			launcher: "Launcher file name",
			launcherCode: "Launcher source",
			epochs: "Training epochs",
			notebookFile: "Notebook file (upload it below)",
			cellTag: "Cell tag",
			inputs: "Inputs",
			inputName: "Name",
			inputSource: "Where",
			source_task: "task folder",
			source_data: "prepared data folder",
			source_server: "absolute path on the server",
			inputPath: "Path",
			addInput: "Add input",
			addRow: "Add row",
			removeRow: "Remove",
			prepare: "Prepare command (optional)",
			prepareHint: "runs once before the first run, into {data}; again when a task file changes",
			command: "Command",
			commandHint: "space separated; {python} {candidate_file} {out} {work} {task} {data} and input names become paths",
			workDir: "Working directory",
			workDirCandidate: "candidate folder",
			workDirTask: "task folder (read-only)",
			envVars: "Environment variables",
			envKey: "Name",
			envValue: "Value",
			pythonBin2: "Python interpreter (optional)",
			timeout: "Time limit (s)",
			retries: "Retries after a failure",
			seed: "Random seed",
			otherTaskFiles: "Other task files",
			taskFilesHint: "data, research materials, helper modules (text files); put large files on the server and reference them as inputs",
			addTypedFile: "Add a file by hand",
			fileName: "File name (subfolders allowed)",
			fileContent: "File content",
			metricRows: "Metrics",
			metricName: "Name",
			metricLabel: "Label",
			unit: "Unit",
			direction: "Direction",
			primary: "primary",
			guards2: "Guard lines",
			guardMetric: "Metric",
			guardOp: "Condition",
			guardValue: "Threshold",
			guardLabel: "Note",
			locked: "locked",
			unlocked: "unlocked",
			lockedHint: "a task with an unlocked guard line cannot start a run",
			evaluatorKind: "Evaluator",
			evaluatorScript: "Evaluator script file name",
			evaluatorCode: "Evaluator script source",
			evaluatorCommand: "Evaluator command (optional)",
			metricsFile: "Metrics file",
			evaluatorVersion: "Evaluator version",
			evaluatorConfig: "Evaluator config (JSON, optional)",
			iterations2: "Search rounds",
			cPuct: "Exploration c_puct",
			prevStep: "Back",
			nextStep: "Next",
			saveAndValidate: "Save and validate baseline",
			fixStep: "Step {n} still has something to fill in",
			legacyTask: "Schema v1 task: it runs, but cannot be edited here",
			savedNotReady: "Saved, but not runnable yet: {blockers}",
			v_id: "the task ID takes lowercase letters, digits, - or _ only",
			v_title: "fill in the title",
			v_description: "fill in the problem statement",
			v_editable: "the candidate file name cannot be empty or contain separators or spaces",
			v_initial: "fill in the initial solution",
			v_entryPoint: "fill in the function name",
			v_className: "fill in the class name",
			v_launcher: "fill in the launcher file name",
			v_notebookFile: "the notebook is not among the task files: upload it in step 4",
			v_command: "fill in the command",
			v_inputs: "input names must be unique identifiers, paths cannot be empty, server paths must be absolute",
			v_timeout: "the time limit must be a positive number of seconds",
			v_metrics: "at least one metric; names start with a lowercase letter and take lowercase letters, digits and _ only",
			v_primary: "exactly one primary metric",
			v_evaluatorScript: "fill in the evaluator script file name",
			v_evaluatorConfig: "the evaluator config must be a JSON object",
			v_iterations: "at least one search round",
			browse: "Browse…",
			pickerThisMachine: "This machine",
			pickerDraftServer: "The server in the form",
			pickerServer: "Look on",
			pickerPath: "Path (Enter to go)",
			pickerUp: "Up",
			pickerHome: "Home",
			pickerFilter: "Filter…",
			pickerEmpty: "Nothing to choose in this folder",
			pickerTruncated: "Too many entries; only the first part is shown. Use the filter to narrow down.",
			pickerNewFolder: "New folder",
			pickerFolderName: "Folder name",
			pickerCreate: "Create",
			pickerChoose: "Choose",
			defaultIs: "Leave empty = {path}",
			authMethod: "Log in with",
			auth_key: "Key (this machine's ssh setup)",
			auth_password: "Password",
			authKeyHint: "Uses ~/.ssh/config aliases, keys or ssh-agent; this machine's public key must be on the server.",
			authPasswordHint: "Log in with a password. It is handed to the ssh process only, never written into a script; keep it in the settings file or only for this session.",
			sshPassword: "Password",
			passwordStored: "A password is stored (never shown again). Leave empty to keep it; type a new one to replace it.",
			passwordSessionHint: "When not saved, it lasts for this DSH session only; type it again after a restart.",
			passwordFileHint: "Kept in this machine's settings file (readable by you only) and never shown again.",
			savePassword: "Keep the password",
			passwordSaveFile: "In this machine's settings file (readable by you only)",
			passwordSaveSession: "Only for this session",
			forgetPassword: "Forget the stored password",
			passwordForgotten: "It will be forgotten on save",
			v_password: "Password login is selected: type the password",
			trustHost: "This is the first contact with this server; its identity fingerprint is {fingerprint}. Confirm it with the server's administrator before trusting it.",
			trustAndRetest: "I checked it — trust and test again",
			entry: "Entry",
			entries: "Original entries",
			legacyTasks: "Plugin tasks (legacy)",
			noEntries: "This machine has no original entry",
			entryManual: "Can only be run by hand: {manual}",
			builtinTask: "This entry uses its own built-in task.",
			promptNone: "This entry takes no question text.",
			promptNote: "About this entry: {note}",
			originUpstream: "original entry",
			originPlugin: "plugin run (legacy)",
			label: "Label",
			submission: "What was submitted",
			input: "Input",
			inputState: "State",
			value: "Value",
			fileDigest: "File digest",
			noInputs: "No input was submitted: the entry uses its own defaults.",
			istate_omitted: "omitted (the entry's default)",
			istate_explicit: "given",
			istate_empty: "empty text",
			istate_service: "filled in by the service",
			launch: "How it was started",
			workingDir: "Working folder",
			outputDir: "Results folder",
			interpreter: "Interpreter",
			sourceCheck: "Source tree",
			sourceOk: "matches the pinned commit {commit}",
			sourceBad: "is not the pinned tree ({problems} problems)",
			process: "Entry process",
			exitCode: "exit code",
			supervisorLog: "What went wrong on the service side (end of the supervisor log)",
			metricSource: "Source (file and place)",
			rawLog: "Raw log",
			backToLog: "Back to the log",
			records: "Run records",
			otherFiles: "Other files",
			view: "View",
			download: "Download",
			tooLargeToDownload: "The file is over {limit} and cannot be fetched whole; take it from the results folder on the server: {folder}",
			moreFiles: "Some files are not listed; the full list is in the results folder: {folder}",
			failure_cancelled: "Cancelled while queued",
			failure_stopped: "Stopped (by the user)",
			failure_experiment: "The experiment failed",
			"failure_no-result": "Did not write the results it must",
			failure_launch: "The entry process could not be started",
			"failure_source-check": "The source tree did not verify",
			failure_interrupted: "The processes ended unexpectedly",
			f_required: "required",
			f_integer: "needs a whole number",
			f_number: "needs a number",
			f_min: "cannot be below {min}",
			f_max: "cannot be above {max}",
			starting: "Starting…",
			channel_argv: "command-line argument",
			channel_stdin: "standard input",
			channel_file: "written to a file in the working folder",
			willOmit: "will be left out (the entry's default)",
			willSend: "will be sent exactly as typed",
			willSendEmpty: "the empty text will be sent",
			omitAgain: "leave out"
		};
		// src/client/index.tsx
		/** Dictionary namespace owned by this plugin. */
		const NS = "dsh-era";
		/** The id shared by the sidebar entry and the main panel it opens. */
		const PANEL_ID = "era";
		const inject = [
			"slots",
			"locale",
			"layout"
		];
		/** The sidebar's ERA entry icon; the sidebar owns the button, label and selected state around it. */
		function EraPanelIcon({ size }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconGaugeOutlineRegular, { size });
		}
		function apply(ctx) {
			ctx.effect(() => ctx.locale.register(NS, "zh", zh), "dsh-era: zh dictionary");
			ctx.effect(() => ctx.locale.register(NS, "en", en), "dsh-era: en dictionary");
			const t = ctx.locale.bind(NS);
			ctx.effect(() => ctx.slots.inject("main", function* () {
				yield ctx.slots.register({
					name: "main",
					key: "era",
					locale: NS,
					inject: () => ({ t })
				}, EraPanel);
			}), "dsh-era: main panel");
			ctx.effect(() => ctx.slots.inject("sidebar.panellist", () => ctx.slots.register({
				name: "sidebar.panellist",
				id: "era",
				order: 60,
				label: () => t("panel"),
				locale: NS
			}, EraPanelIcon)), "dsh-era: sidebar entry");
		}
		exports.NS = NS;
		exports.PANEL_ID = PANEL_ID;
		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});

//# sourceMappingURL=client.js.map