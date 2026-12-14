window.__ModuleLoader__.load({
	id: "dsh-era",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let _deepseek_ai_dsh_client_ui_primitives_client = require("@deepseek-ai/dsh-client-ui-primitives/client");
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
			/** What a registration comes to on a machine; nothing is written. */
			previewEntry(body, target, signal) {
				return this.call("entries.preview", {
					body,
					target
				}, signal);
			}
			/** Writes the descriptor into the folder of the machine's own descriptors, and says how the
			* machine lists the entry from then on. `body.replace`: write over an entry of that id. */
			registerEntry(body, target, signal) {
				return this.call("entries.register", {
					body,
					target
				}, signal);
			}
			/** Records the version of the machine's own entry as its files are now. */
			refreshEntry(entryId, target, signal) {
				return this.call("entries.refresh", {
					entryId,
					target
				}, signal);
			}
			/** The descriptor files of a machine that did not load, each with its file, field and reason. */
			entryProblems(target, signal) {
				return this.call("entries.problems", { target }, signal);
			}
			/** One page of a machine's runs. `before` is the cursor the page before ended with. */
			pageRuns(query, target, signal) {
				return this.call("runs.page", {
					...query,
					target
				}, signal);
			}
			/** Pushes a task to one machine by hand. It is the import a save makes, for that machine
			* alone: no run comes of it. */
			syncTask(taskId, target, signal) {
				return this.call("tasks.sync", {
					taskId,
					target
				}, signal);
			}
			/**
			* A file of a run as a stream of bytes, whatever its size (`GET /era/api/file`: the one
			* request outside the JSON envelope). The response is the caller's to read as it arrives; a
			* refusal — a service too old for it, a file that is not there — is an error like any other.
			* No timeout of its own: a long download is the caller's to give up (`signal`).
			*/
			async streamFile(runId, path, target, signal) {
				const query = new URLSearchParams({
					runId,
					path
				});
				if (target !== void 0) query.set("target", target);
				const response = await this.fetchImpl(`${this.prefix}/file?${query}`, {
					method: "GET",
					headers: { accept: "application/octet-stream" },
					signal
				});
				if (response.ok) return response;
				let detail;
				try {
					detail = await response.json();
				} catch {}
				throw new EraApiError(detail?.error?.code ?? "internal", detail?.error?.message ?? `the host answered HTTP ${response.status}`, response.status);
			}
		};
		/** The service of an error, for the banner. */
		function describeError(error) {
			return error instanceof EraApiError ? error.message : error instanceof Error ? error.message : String(error);
		}
		// \0dsh-era-css:src/client/EraPanel.module.css.mjs
		const css = ".-\\30 M9JG_root{color-scheme:light;--era-paper:light-dark(#fff,#181b21);--era-quiet:light-dark(#f5f7fb,#12151b);--era-hover:light-dark(#eef2f8,#222a36);--era-field:light-dark(#fff,#20252e);--era-ink:light-dark(#101521,#eef2fa);--era-sub:light-dark(#505b6b,#afb9cb);--era-rule:light-dark(#e0e5ee,#2c3340);--era-edge:light-dark(#d0d7e1,#3b4452);--era-action:light-dark(#1754ed,#2e61e8);--era-accent:light-dark(#1f56eb,#92b2ff);--era-on-action:#fff;--era-picked:light-dark(#e9f0ff,#202f4e);--era-picked-edge:light-dark(#91b0ff,#496bb3);--era-plot:light-dark(#1b59ff,#779cff);--era-good:light-dark(#087940,#58dca3);--era-warn:light-dark(#ac6106,#f9b861);--era-bad:light-dark(#c3393d,#ff888b);--era-shadow:0 2px 4px #26365706, 0 1px 2px #26365706;--era-pad:22px;--era-gap:16px;--era-radius:14px;background:var(--era-paper);min-width:0;height:100%;min-height:0;color:var(--era-ink);font-variant-numeric:tabular-nums;text-align:left;flex-direction:column;scroll-padding-top:80px;font:14.5px/1.55 -apple-system,BlinkMacSystemFont,Segoe UI,PingFang SC,Microsoft YaHei UI,Microsoft YaHei,sans-serif;display:flex;overflow-y:auto}.-\\30 M9JG_root,.-\\30 M9JG_root *,.-\\30 M9JG_root :before,.-\\30 M9JG_root :after{box-sizing:border-box}.-\\30 M9JG_root>*{flex-shrink:0}@media (prefers-color-scheme:dark){.-\\30 M9JG_root{color-scheme:dark}.-\\30 M9JG_moon{display:none}.-\\30 M9JG_sun{display:flex}}@media (prefers-color-scheme:light){.-\\30 M9JG_sun{display:none}.-\\30 M9JG_moon{display:flex}}[data-theme=dark] .-\\30 M9JG_root{color-scheme:dark}[data-theme=light] .-\\30 M9JG_root{color-scheme:light}.-\\30 M9JG_root[data-appearance=dark]{color-scheme:dark}.-\\30 M9JG_root[data-appearance=light]{color-scheme:light}[data-theme=dark] .-\\30 M9JG_root .-\\30 M9JG_moon,[data-theme=light] .-\\30 M9JG_root .-\\30 M9JG_sun{display:none}[data-theme=dark] .-\\30 M9JG_root .-\\30 M9JG_sun,[data-theme=light] .-\\30 M9JG_root .-\\30 M9JG_moon{display:flex}.-\\30 M9JG_root[data-appearance=dark] .-\\30 M9JG_moon,.-\\30 M9JG_root[data-appearance=light] .-\\30 M9JG_sun{display:none}.-\\30 M9JG_root[data-appearance=light] .-\\30 M9JG_moon,.-\\30 M9JG_root[data-appearance=dark] .-\\30 M9JG_sun{display:flex}.-\\30 M9JG_frame{flex-direction:column;flex:1 0 auto;min-height:100%;display:flex;container:-\\30 M9JG_era/inline-size}.-\\30 M9JG_root :is(h1,h2,h3,p,pre,dl,dd,ul,ol){margin:0}.-\\30 M9JG_root :is(h1,h2,h3,p,pre,dd,small,span,button){overflow-wrap:anywhere}.-\\30 M9JG_root :is(h1,h2,h3,strong){font-weight:620}.-\\30 M9JG_root h1{letter-spacing:-.025em;font-size:1.6em;line-height:1.35}.-\\30 M9JG_root h2{letter-spacing:-.02em;font-size:1.25em;line-height:1.4}.-\\30 M9JG_root h3{font-size:1.03em;line-height:1.5}.-\\30 M9JG_root small,.-\\30 M9JG_muted,.-\\30 M9JG_hint{color:var(--era-sub);font-size:.9em}.-\\30 M9JG_errorText{color:var(--era-bad)}.-\\30 M9JG_okText{color:var(--era-good)}.-\\30 M9JG_mono{font-family:SFMono-Regular,Consolas,Liberation Mono,monospace;font-size:.92em}.-\\30 M9JG_wrap{overflow-wrap:anywhere;word-break:break-word}.-\\30 M9JG_icon{flex:none;width:1.16em;height:1.16em;display:block}.-\\30 M9JG_tile{background:var(--era-picked);color:var(--era-accent);border-radius:10px;flex:none;place-items:center;width:42px;height:42px;font-size:18px;display:grid}:where(.-\\30 M9JG_root) :is(button,select,input,textarea){font:inherit;color:inherit;background:var(--era-field);border:1px solid var(--era-edge);border-radius:9px;min-width:0;max-width:100%;min-height:39px;margin:0;padding:8px 12px;line-height:1.45}.-\\30 M9JG_root :is(input,textarea,select){font-size:.95em}.-\\30 M9JG_root :is(input,textarea){width:100%}.-\\30 M9JG_root select{cursor:pointer;text-overflow:ellipsis}.-\\30 M9JG_root input::placeholder,.-\\30 M9JG_root textarea::placeholder{color:var(--era-sub);opacity:.9}.-\\30 M9JG_root input:is([type=checkbox],[type=radio]){width:16px;height:16px;min-height:0;accent-color:var(--era-action);flex:none;padding:0}.-\\30 M9JG_root textarea{resize:vertical;min-height:88px}.-\\30 M9JG_root :is(button,[role=option],[role=tab],summary){cursor:pointer}.-\\30 M9JG_root :is(button,select,input,textarea,summary,a,[tabindex]):focus-visible{outline:3px solid color-mix(in srgb, var(--era-accent) 55%, transparent);outline-offset:2px}.-\\30 M9JG_root summary{min-height:24px;padding-block:2px}.-\\30 M9JG_root [aria-invalid=true]{border-color:var(--era-bad)}.-\\30 M9JG_root button:disabled{opacity:.55;cursor:not-allowed}.-\\30 M9JG_button,.-\\30 M9JG_iconButton,.-\\30 M9JG_link,.-\\30 M9JG_tab,.-\\30 M9JG_segment{text-align:center;white-space:normal;justify-content:center;align-items:center;gap:.48em;font-size:.94em;font-weight:500;transition:background-color .14s,color .14s;display:inline-flex}.-\\30 M9JG_button{border:1px solid var(--era-edge);background:var(--era-field);color:var(--era-ink);box-shadow:var(--era-shadow);padding:8px 15px}.-\\30 M9JG_button:hover:not(:disabled),.-\\30 M9JG_iconButton:hover{background:var(--era-hover)}.-\\30 M9JG_buttonPrimary{background:var(--era-action);color:var(--era-on-action);border-color:#0000;font-weight:600;box-shadow:0 2px 5px #2057e424}.-\\30 M9JG_buttonPrimary:hover:not(:disabled){background:color-mix(in srgb, var(--era-action) 88%, black)}.-\\30 M9JG_buttonDanger{color:var(--era-bad)}.-\\30 M9JG_buttonDanger:hover:not(:disabled){border-color:var(--era-bad)}.-\\30 M9JG_buttonDangerSolid{color:#fff;background:#bc343c;border-color:#0000}.-\\30 M9JG_buttonDangerSolid:hover:not(:disabled){background:#98282f}.-\\30 M9JG_buttonLarge{min-height:42px;padding-inline:20px;font-size:1em}.-\\30 M9JG_buttonSmall{min-height:30px;padding:4px 9px;font-size:.88em}.-\\30 M9JG_iconButton,.-\\30 M9JG_link,.-\\30 M9JG_tab,.-\\30 M9JG_segment{color:inherit;background:0 0;border:0;min-height:0;padding:0}.-\\30 M9JG_iconButton{flex:none;width:37px;height:37px;font-size:17px}.-\\30 M9JG_link{color:var(--era-accent);text-align:left;text-underline-offset:4px}.-\\30 M9JG_link:hover:not(:disabled){text-decoration:underline}.-\\30 M9JG_badge{background:color-mix(in srgb, currentColor 9%, var(--era-paper));border-radius:8px;align-items:center;gap:.38em;padding:.25em .67em;font-size:.92em;font-weight:550;line-height:1.45;display:inline-flex}.-\\30 M9JG_badgeOk{color:var(--era-good)}.-\\30 M9JG_badgeError,.-\\30 M9JG_badgeBad{color:var(--era-bad)}.-\\30 M9JG_badgeInfo,.-\\30 M9JG_badgeBusy{color:var(--era-accent)}.-\\30 M9JG_badgeBusy .-\\30 M9JG_icon{animation:2.5s linear infinite -\\30 M9JG_eraTurn}.-\\30 M9JG_badgeWarn{color:var(--era-warn)}.-\\30 M9JG_badgeQuiet{color:var(--era-sub)}.-\\30 M9JG_status{white-space:nowrap;align-items:center;gap:6px;font-size:12px;font-weight:500;display:inline-flex}.-\\30 M9JG_status:before{content:\"\";background:currentColor;border-radius:50%;flex:none;width:7px;height:7px}.-\\30 M9JG_statusOk{color:var(--era-good)}.-\\30 M9JG_statusBusy{color:var(--era-accent)}.-\\30 M9JG_statusAlert{color:var(--era-warn)}.-\\30 M9JG_statusBad{color:var(--era-bad)}.-\\30 M9JG_statusQuiet{color:var(--era-sub)}.-\\30 M9JG_dot{border-radius:50%;width:8px;height:8px}.-\\30 M9JG_dotOk{background:var(--era-good)}.-\\30 M9JG_dotQuiet{background:var(--era-sub)}.-\\30 M9JG_dotError{background:var(--era-bad)}.-\\30 M9JG_pinned{z-index:5;background:var(--era-paper);flex:none;position:sticky;top:0}.-\\30 M9JG_header{min-height:64px;padding:0 var(--era-pad);border-bottom:1px solid var(--era-edge);flex-wrap:wrap;align-items:center;gap:0 1.35em;display:flex}.-\\30 M9JG_brand{letter-spacing:-.03em;align-items:center;gap:.42em;font:720 1.85em/1 Segoe UI,Arial,sans-serif;display:flex}.-\\30 M9JG_brand:after{content:\"\";background:var(--era-edge);width:1px;height:1em;margin-left:.48em}.-\\30 M9JG_mark{gap:.13em;width:.91em;display:grid;transform:skew(-6deg)rotate(-17deg)}.-\\30 M9JG_mark i{background:linear-gradient(90deg,#4384ff,#154ef0);border-radius:8px;height:.185em;transform:skew(-15deg)}.-\\30 M9JG_mark i:nth-child(2){margin-inline:-1px 1px}.-\\30 M9JG_mark i:nth-child(3){margin-inline:-2px 2px}.-\\30 M9JG_tabs{flex-wrap:wrap;align-self:stretch;gap:0 1.3em;display:flex}.-\\30 M9JG_tab,.-\\30 M9JG_segment{color:var(--era-ink);border-radius:0;min-height:42px;padding:0 4px;font-size:1em;position:relative}.-\\30 M9JG_tab .-\\30 M9JG_icon{width:1.3em;height:1.3em}.-\\30 M9JG_tab:hover,.-\\30 M9JG_tabActive,.-\\30 M9JG_segment:hover,.-\\30 M9JG_segment[aria-selected=true]{color:var(--era-accent)}.-\\30 M9JG_tabActive,.-\\30 M9JG_segment[aria-selected=true]{font-weight:650}.-\\30 M9JG_tabs .-\\30 M9JG_tabActive:after,.-\\30 M9JG_segment[aria-selected=true]:after{content:\"\";background:var(--era-accent);border-radius:3px 3px 0 0;height:3px;position:absolute;inset:auto 0 -1px}.-\\30 M9JG_segmented .-\\30 M9JG_tabActive{background:var(--era-picked);color:var(--era-accent)}.-\\30 M9JG_push{align-items:center;gap:.7em;margin-left:auto;display:flex}.-\\30 M9JG_push .-\\30 M9JG_button{min-height:40px;padding-inline:1.2em;font-size:1em}.-\\30 M9JG_root .-\\30 M9JG_pageArea:focus{outline:none}.-\\30 M9JG_pageArea{flex-direction:column;flex:1 0 auto;min-width:0;display:flex}.-\\30 M9JG_pageArea>:not(.-\\30 M9JG_split){width:100%;max-width:1210px;padding:30px var(--era-pad) 44px;margin-inline:auto}.-\\30 M9JG_page{min-width:0}.-\\30 M9JG_pageArea>.-\\30 M9JG_welcome{max-width:920px}.-\\30 M9JG_pinned .-\\30 M9JG_banner{margin:8px var(--era-pad);max-height:30vh;overflow:auto}.-\\30 M9JG_banner{border-radius:8px;justify-content:space-between;align-items:flex-start;gap:12px;padding:9px 12px;font-size:13px;display:flex}.-\\30 M9JG_banner>.-\\30 M9JG_link{flex:none;text-decoration:none}.-\\30 M9JG_bannerError{background:color-mix(in srgb, var(--era-bad) 12%, transparent);color:var(--era-bad)}.-\\30 M9JG_bannerWarn{background:color-mix(in srgb, var(--era-warn) 16%, transparent);color:var(--era-warn)}.-\\30 M9JG_bannerInfo{background:var(--era-quiet);color:var(--era-ink)}.-\\30 M9JG_row{flex-wrap:wrap;align-items:center;gap:10px;display:flex}.-\\30 M9JG_apart{flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;display:flex}.-\\30 M9JG_inline{color:var(--era-sub);align-items:center;gap:6px;font-size:13px;display:flex}.-\\30 M9JG_stack{gap:var(--era-gap);flex-direction:column;display:flex}.-\\30 M9JG_tiny{flex-direction:column;gap:4px;min-width:0;display:flex}.-\\30 M9JG_grow{flex:200px;min-width:0}.-\\30 M9JG_divider{border-top:1px solid var(--era-rule);padding-top:14px}.-\\30 M9JG_box{border:1px solid var(--era-rule);border-radius:var(--era-radius);background:var(--era-paper);padding:var(--era-gap)}.-\\30 M9JG_box>*+*{border-top:1px solid var(--era-rule)}.-\\30 M9JG_group{flex-direction:column;gap:8px;display:flex}.-\\30 M9JG_groupTitle{font-size:16px}.-\\30 M9JG_notice,.-\\30 M9JG_msg{border-radius:var(--era-radius);padding:12px 14px;font-size:13px}.-\\30 M9JG_msg{background:color-mix(in srgb, var(--era-warn) 10%, var(--era-paper))}.-\\30 M9JG_notice{background:var(--era-quiet)}.-\\30 M9JG_spinner{border:3px solid var(--era-rule);border-top-color:var(--era-accent);border-radius:50%;flex:none;width:18px;height:18px;animation:1s linear infinite -\\30 M9JG_eraTurn}@keyframes -\\30 M9JG_eraTurn{to{transform:rotate(1turn)}}.-\\30 M9JG_doneIcon{background:color-mix(in srgb, var(--era-good) 14%, var(--era-paper));width:48px;height:48px;color:var(--era-good);border-radius:50%;flex:none;place-items:center;font-size:24px;font-weight:700;display:grid}.-\\30 M9JG_pageCrash{gap:var(--era-gap);justify-items:start;max-width:680px;display:grid}.-\\30 M9JG_pageCrash>h1{font-size:18px}.-\\30 M9JG_pageCrash>p,.-\\30 M9JG_pageCrash>pre{margin:0}.-\\30 M9JG_detailEmpty{border:1px dashed var(--era-rule);border-radius:var(--era-radius);text-align:center;flex-direction:column;align-items:center;gap:10px;padding:28px 20px;display:flex}.-\\30 M9JG_form{grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));align-items:start;gap:14px 16px;display:grid}.-\\30 M9JG_fields{grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;display:grid}.-\\30 M9JG_field{flex-direction:column;gap:4px;min-width:0;font-size:13px;display:flex}.-\\30 M9JG_fieldLabel{font-weight:500}.-\\30 M9JG_fieldGrow{flex:260px}.-\\30 M9JG_fieldWide{grid-column:1/-1}.-\\30 M9JG_field .-\\30 M9JG_hint{font-size:12px}.-\\30 M9JG_fieldError{color:var(--era-bad);font-size:12px}.-\\30 M9JG_advancedToggle{margin-top:4px}.-\\30 M9JG_pathField{align-items:center;gap:6px;display:flex}.-\\30 M9JG_pathField input{flex:auto}.-\\30 M9JG_actions{flex-wrap:wrap;gap:8px;display:flex}.-\\30 M9JG_hiddenInput{display:none}.-\\30 M9JG_welcome{grid-template-columns:minmax(0,1.05fr) minmax(0,1fr);align-items:center;gap:clamp(20px,4cqw,54px);max-width:880px;margin:0 auto;padding:16px;display:grid}.-\\30 M9JG_welcomeLead{flex-direction:column;align-items:flex-start;gap:12px;min-width:0;display:flex}.-\\30 M9JG_welcomeLead p{color:var(--era-sub);max-width:400px}.-\\30 M9JG_tagline{font-size:13px;font-weight:600}.-\\30 M9JG_check{justify-content:space-between;align-items:center;gap:12px;padding:12px 0;display:flex}.-\\30 M9JG_checkText{flex-direction:column;gap:2px;min-width:0;display:flex}.-\\30 M9JG_welcomeSupport{flex-wrap:wrap;grid-column:1/-1;justify-content:space-between;align-items:center;gap:16px;margin-top:16px;display:flex}.-\\30 M9JG_split{contain:size;flex:1;grid-template-rows:minmax(0,1fr);grid-template-columns:274px minmax(0,1fr);min-height:350px;display:grid}.-\\30 M9JG_runList{background:var(--era-quiet);border-right:1px solid var(--era-rule);flex-direction:column;gap:.82em;min-width:0;padding:1.4em .82em 0;display:flex;overflow:auto}.-\\30 M9JG_listHead{padding:0 .36em .24em;font-size:1.24em}.-\\30 M9JG_listHead .-\\30 M9JG_muted{margin-left:.25em;font-size:.8em;font-weight:400}.-\\30 M9JG_searchField,.-\\30 M9JG_runFilters{align-items:center;gap:.72em;margin-inline:.35em;display:flex}.-\\30 M9JG_searchField{position:relative}.-\\30 M9JG_searchField .-\\30 M9JG_icon{color:var(--era-sub);pointer-events:none;position:absolute;left:.85em}.-\\30 M9JG_searchField .-\\30 M9JG_search{padding:.55em .8em .55em 2.65em}.-\\30 M9JG_runFilters select{flex:1;min-height:36px;padding:.5em;font-size:.89em}.-\\30 M9JG_runList select,.-\\30 M9JG_search{box-shadow:var(--era-shadow)}.-\\30 M9JG_offlineNote,.-\\30 M9JG_hiddenBar{background:color-mix(in srgb, var(--era-warn) 12%, var(--era-paper));color:var(--era-warn);border-radius:8px;padding:8px 10px;font-size:.88em}.-\\30 M9JG_hiddenBar{color:var(--era-sub);background:var(--era-paper)}.-\\30 M9JG_runItems{scrollbar-width:thin;scrollbar-color:var(--era-edge) transparent;flex:1;min-height:128px;padding:4px .82em 10px;list-style:none;overflow-y:auto}.-\\30 M9JG_root .-\\30 M9JG_runItems{margin-inline:-.82em}.-\\30 M9JG_loadMore{flex:none;margin-bottom:10px}.-\\30 M9JG_runItem{border:1px solid #0000;border-radius:11px;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:.32em .5em;margin-bottom:.26em;padding:.92em .68em;transition:background-color .14s;display:grid;position:relative}.-\\30 M9JG_runItem:hover{background:var(--era-hover)}.-\\30 M9JG_runItemPicked,.-\\30 M9JG_runItemPicked:hover{background:var(--era-picked);border-color:var(--era-picked-edge)}.-\\30 M9JG_runItem:not(.-\\30 M9JG_runItemPicked)+.-\\30 M9JG_runItem:not(.-\\30 M9JG_runItemPicked):before{content:\"\";background:var(--era-rule);height:1px;position:absolute;inset:-.16em .7em auto}.-\\30 M9JG_runItem .-\\30 M9JG_badge{white-space:nowrap;background:0 0;justify-self:end;padding:0;font-weight:500}.-\\30 M9JG_rowTitle,.-\\30 M9JG_rowMeta{white-space:nowrap;text-overflow:ellipsis;overflow:hidden}.-\\30 M9JG_rowTitle{font-size:1.02em;font-weight:620;line-height:1.42}.-\\30 M9JG_rowMeta,.-\\30 M9JG_rowTop,.-\\30 M9JG_runItem .-\\30 M9JG_badge{font-size:.9em}.-\\30 M9JG_rowMeta,.-\\30 M9JG_rowTop{color:var(--era-sub)}.-\\30 M9JG_rowTop{justify-self:end}.-\\30 M9JG_listEmpty{color:var(--era-sub);padding:20px 12px;font-size:.92em}.-\\30 M9JG_detailPane{scrollbar-width:thin;min-width:0;overflow:auto}.-\\30 M9JG_detailPane>.-\\30 M9JG_detailEmpty{margin:var(--era-pad)}.-\\30 M9JG_runDetail{padding:var(--era-pad);flex-direction:column;gap:1.08em;min-width:0;max-width:1280px;margin-inline:auto;display:flex}.-\\30 M9JG_back{align-self:flex-start;display:none}.-\\30 M9JG_detailHead{flex-wrap:wrap;align-items:center;gap:.55em 1.08em;display:flex}.-\\30 M9JG_root .-\\30 M9JG_detailTitle{font-size:1.6em;line-height:1.32}.-\\30 M9JG_runMeta{color:var(--era-ink);flex-wrap:wrap;align-items:center;row-gap:8px;font-size:.93em;display:flex}.-\\30 M9JG_runMeta>span{align-items:center;gap:.5em;line-height:1.35;display:inline-flex}.-\\30 M9JG_runMeta>span+span{border-left:1px solid var(--era-edge);margin-left:.9em;padding-left:.9em}.-\\30 M9JG_segments{border-bottom:1px solid var(--era-edge);flex-wrap:wrap;gap:2.1em;display:flex}.-\\30 M9JG_segment{min-height:0;padding:5px 3px .73em;font-size:1.06em}.-\\30 M9JG_detailBody{min-width:0}.-\\30 M9JG_selfTestDone>.-\\30 M9JG_tiny{align-items:flex-start;gap:12px}.-\\30 M9JG_selfTestDone>.-\\30 M9JG_row{border-radius:var(--era-radius);border:1px solid color-mix(in srgb, var(--era-good) 16%, var(--era-paper));background:color-mix(in srgb, var(--era-good) 5%, var(--era-paper));padding:16px}.-\\30 M9JG_fileRow .-\\30 M9JG_tile[data-code=true]{background:color-mix(in srgb, #7757ef 10%, var(--era-paper));color:light-dark(#704ed1,#b2a0ff)}.-\\30 M9JG_detailFoot{justify-content:flex-end;gap:8px;display:flex}.-\\30 M9JG_runIdLine{flex-wrap:wrap;align-items:center;gap:.7em;font-size:.93em;display:flex}.-\\30 M9JG_runIdLine .-\\30 M9JG_mono{color:var(--era-sub);font-size:.98em}.-\\30 M9JG_runIdLine .-\\30 M9JG_iconButton{width:30px;height:30px;color:var(--era-sub);font-size:1.1em}.-\\30 M9JG_metricCard{border:1px solid var(--era-edge);background:var(--era-paper);min-width:0;box-shadow:var(--era-shadow);border-radius:15px;flex-direction:column;gap:.95em;padding:1.1em;display:flex}.-\\30 M9JG_metricCard>.-\\30 M9JG_apart{gap:6px 14px}.-\\30 M9JG_metricCard .-\\30 M9JG_link{min-height:30px;font-size:.93em}.-\\30 M9JG_metricCard h3,.-\\30 M9JG_detailBody h3{font-size:1.25em;line-height:1.38}.-\\30 M9JG_figure{grid-template-columns:minmax(168px,27%) minmax(0,1fr);gap:.85em;display:grid}.-\\30 M9JG_metricNumber{min-width:0;color:var(--era-sub);flex-direction:column;justify-content:center;gap:.56em;display:flex}.-\\30 M9JG_figure .-\\30 M9JG_metricNumber{border-right:1px solid var(--era-rule);padding-right:10px}.-\\30 M9JG_metricRow{flex-wrap:wrap;align-items:baseline;gap:6px;min-width:0;display:flex}.-\\30 M9JG_metricValue{color:var(--era-ink);letter-spacing:-.04em;font-variant-numeric:tabular-nums;font:650 clamp(37px,4cqw,62px)/1.18 Segoe UI,Arial,sans-serif}.-\\30 M9JG_metricUnit{color:var(--era-sub);font-size:.94em}.-\\30 M9JG_plot{min-width:0;height:clamp(168px,min(17.4cqw,24vh),265px);color:var(--era-plot);position:relative}.-\\30 M9JG_plot svg{display:block}.-\\30 M9JG_plot line{stroke:var(--era-rule);stroke-dasharray:3 4}.-\\30 M9JG_plot text{fill:var(--era-sub);font-family:inherit;font-size:max(12px,.76em)}.-\\30 M9JG_plotTip{pointer-events:none;background:var(--era-ink);width:max-content;max-width:150px;color:var(--era-paper);border-radius:8px;padding:6px 10px;font-size:13px;position:absolute}.-\\30 M9JG_artifacts{border-top:1px solid var(--era-rule);padding:0;list-style:none}.-\\30 M9JG_fileRow{border-bottom:1px solid var(--era-rule);flex-wrap:wrap;align-items:center;gap:6px 1em;padding:.66em .1em;display:flex}.-\\30 M9JG_fileRow .-\\30 M9JG_tile{width:2.65em;height:2.65em;font-size:1em}.-\\30 M9JG_tile .-\\30 M9JG_icon{stroke-width:1.7px;width:1.35em;height:1.35em}.-\\30 M9JG_fileLabel{flex:1;gap:1px}.-\\30 M9JG_fileName{font-size:1em;font-weight:500}.-\\30 M9JG_fileNote{color:var(--era-sub);flex-basis:100%;font-size:.9em}.-\\30 M9JG_fileRow .-\\30 M9JG_row{gap:1.4em}.-\\30 M9JG_download{width:2.55em;height:2.55em;min-height:36px;padding:0}.-\\30 M9JG_artifactKind{min-width:76px;color:var(--era-sub);font-size:12px;display:inline-block}.-\\30 M9JG_kv{grid-template-columns:fit-content(180px) minmax(0,1fr);gap:12px 14px;font-size:.94em;display:grid}.-\\30 M9JG_kv>div{display:contents}.-\\30 M9JG_kv dt{color:var(--era-sub)}.-\\30 M9JG_kv dd{min-width:0}.-\\30 M9JG_pre{border:1px solid var(--era-rule);background:var(--era-quiet);font-family:var(--dsh-code-font-family,ui-monospace, monospace);white-space:pre-wrap;word-break:break-word;border-radius:8px;padding:16px;font-size:12px}.-\\30 M9JG_preScroll{white-space:pre;max-height:320px;overflow:auto}.-\\30 M9JG_logWrap{flex-direction:column;gap:6px;min-width:0;display:flex}.-\\30 M9JG_logBar{flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;font-size:12px;display:flex}.-\\30 M9JG_log{tab-size:4;min-height:96px;max-height:360px;margin:0;overflow:auto}.-\\30 M9JG_details{font-size:13px}.-\\30 M9JG_details summary{color:var(--era-sub)}.-\\30 M9JG_details[open] summary{margin-bottom:8px}.-\\30 M9JG_details>:not(summary){margin-top:6px}.-\\30 M9JG_changes{flex-direction:column;gap:2px;padding-left:18px;font-size:13px;display:flex}.-\\30 M9JG_kpis{grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;display:grid}.-\\30 M9JG_card{border:1px solid var(--era-rule);border-radius:var(--era-radius);background:var(--era-paper);min-width:0;padding:12px 14px}.-\\30 M9JG_card h3{margin:0 0 8px}.-\\30 M9JG_cardLabel{color:var(--era-sub);font-size:12px}.-\\30 M9JG_cardValue{font-variant-numeric:tabular-nums;margin-top:2px;font-size:20px;font-weight:600}.-\\30 M9JG_cardUnit{color:var(--era-sub);margin-left:6px;font-size:12px;font-weight:400}.-\\30 M9JG_cardNote{color:var(--era-sub);margin-top:4px;font-size:12px}.-\\30 M9JG_cardHeader{justify-content:space-between;align-items:center;gap:12px;margin-bottom:6px;display:flex}.-\\30 M9JG_cardHeader h3{margin:0}.-\\30 M9JG_analysis{grid-template-columns:minmax(0,1fr);align-items:start;gap:12px;display:grid;position:relative}.-\\30 M9JG_main{flex-direction:column;gap:12px;min-width:0;display:flex}.-\\30 M9JG_candidateLayer{z-index:5;border:1px solid var(--era-rule);border-radius:var(--era-radius);background:var(--era-paper);width:min(440px,48%);max-height:100%;padding:12px 14px 14px;position:absolute;top:0;right:0;overflow-y:auto;box-shadow:0 12px 32px #00000038}.-\\30 M9JG_candidateLayer:focus,.-\\30 M9JG_candidateLayer:focus-visible{outline:none}.-\\30 M9JG_candidateBar{justify-content:space-between;align-items:center;gap:10px;margin-bottom:8px;font-size:13px;display:flex}.-\\30 M9JG_candidateBack{text-decoration:none;display:none}.-\\30 M9JG_candidateClose{text-decoration:none}.-\\30 M9JG_segmented{border:1px solid var(--era-rule);border-radius:8px;gap:2px;margin-bottom:6px;padding:2px;display:inline-flex}.-\\30 M9JG_segmented button{min-height:0;color:var(--era-sub);background:0 0;border:0;border-radius:6px;padding:4px 10px;font-size:13px}.-\\30 M9JG_detail{flex-direction:column;gap:10px;display:flex}.-\\30 M9JG_detailHeader{justify-content:space-between;align-items:flex-start;gap:12px;display:flex}.-\\30 M9JG_detailProgress{min-width:120px;color:var(--era-sub);text-align:right;flex-direction:column;gap:4px;font-size:12px;display:flex}.-\\30 M9JG_progressBar{width:100%;height:6px}.-\\30 M9JG_section h4{color:var(--era-sub);margin:0 0 6px;font-size:12px;font-weight:600}.-\\30 M9JG_hypothesis{white-space:pre-wrap}.-\\30 M9JG_table{border-collapse:collapse;font-variant-numeric:tabular-nums;width:100%;font-size:13px}.-\\30 M9JG_table th,.-\\30 M9JG_table td{border-bottom:1px solid var(--era-rule);text-align:left;vertical-align:top;padding:5px 6px}.-\\30 M9JG_table th{color:var(--era-sub);font-size:12px;font-weight:500}.-\\30 M9JG_tableWrap,.-\\30 M9JG_rowsTable{max-width:100%;overflow-x:auto}.-\\30 M9JG_queue{flex-direction:column;gap:2px;max-height:320px;display:flex;overflow:auto}.-\\30 M9JG_queueRow{font-variant-numeric:tabular-nums;border-radius:6px;grid-template-columns:56px 52px minmax(110px,1.2fr) minmax(64px,.8fr) minmax(64px,.8fr);align-items:center;gap:8px;padding:5px 8px;font-size:13px;display:grid}.-\\30 M9JG_queueRow:not(.-\\30 M9JG_queueHead):hover{background:var(--era-quiet)}.-\\30 M9JG_queueRowSelected{outline:1px solid var(--era-action)}.-\\30 M9JG_queueRowFailed{color:var(--era-sub)}.-\\30 M9JG_queueRowHover{background:color-mix(in srgb, var(--era-action) 8%, var(--era-paper));box-shadow:inset 0 0 0 1px color-mix(in srgb, var(--era-action) 50%, transparent)}.-\\30 M9JG_queueProgress{flex-direction:column;min-width:0;display:flex}.-\\30 M9JG_rowReason{text-overflow:ellipsis;white-space:nowrap;overflow:hidden}.-\\30 M9JG_rowPlotted{background:color-mix(in srgb, var(--era-action) 7%, transparent)}.-\\30 M9JG_queueHead{color:var(--era-sub);font-size:12px}.-\\30 M9JG_queueId{font-weight:600}.-\\30 M9JG_scatterWrap{flex-direction:column;gap:4px;min-width:0;display:flex}.-\\30 M9JG_scatter{width:100%;height:auto;overflow:visible}.-\\30 M9JG_gridLine{stroke:var(--era-rule);stroke-width:1px;stroke-opacity:.6}.-\\30 M9JG_axisLine{stroke:var(--era-rule)}.-\\30 M9JG_axisText,.-\\30 M9JG_axisTitle{fill:var(--era-sub);font-variant-numeric:tabular-nums;font-size:11px}.-\\30 M9JG_refLine{stroke:var(--era-sub);stroke-dasharray:5 4;stroke-width:1px}.-\\30 M9JG_refLineFaint{stroke:var(--dsw-alias-label-tertiary,var(--era-sub));stroke-dasharray:2 4;stroke-width:1px}.-\\30 M9JG_refText{fill:var(--era-sub);font-size:11px}.-\\30 M9JG_pointGroup{cursor:pointer}.-\\30 M9JG_pointHit{fill:#0000}.-\\30 M9JG_point{fill:var(--era-sub);stroke-width:2px}.-\\30 M9JG_pointOk{fill:var(--era-good);stroke:none}.-\\30 M9JG_pointViolated{fill:var(--era-bad);stroke:none}.-\\30 M9JG_pointFailed{fill:none;stroke:var(--era-bad);stroke-width:2px}.-\\30 M9JG_pointPending{fill:var(--era-paper);stroke:var(--era-action);stroke-dasharray:3 2}.-\\30 M9JG_pointBaseline{fill:var(--era-sub);stroke:none}.-\\30 M9JG_pointStopped{fill:var(--era-paper);stroke:var(--era-sub);stroke-dasharray:2 2}.-\\30 M9JG_pointSelected{stroke:var(--era-action);stroke-width:2.5px}.-\\30 M9JG_pointRing{fill:none;stroke:var(--era-action);stroke-width:1.5px}.-\\30 M9JG_pointRingHover{fill:none;stroke:var(--era-action);stroke-width:1.5px;stroke-dasharray:3 3}.-\\30 M9JG_pointLabel{fill:var(--era-sub);font-size:10px}.-\\30 M9JG_tooltip rect{fill:var(--era-quiet);stroke:var(--era-rule)}.-\\30 M9JG_tooltipText{fill:var(--era-ink);font-size:11px}.-\\30 M9JG_legend{color:var(--era-sub);flex-wrap:wrap;align-items:center;gap:6px 12px;font-size:12px;display:flex}.-\\30 M9JG_legend>span{align-items:center;gap:5px;display:inline-flex}.-\\30 M9JG_swatch{background:var(--era-sub);border-radius:50%;width:9px;height:9px;display:inline-block}.-\\30 M9JG_swatch.-\\30 M9JG_pointOk{background:var(--era-good)}.-\\30 M9JG_swatch.-\\30 M9JG_pointViolated,.-\\30 M9JG_swatch.-\\30 M9JG_pointFailed{background:var(--era-bad)}.-\\30 M9JG_swatch.-\\30 M9JG_pointPending{background:var(--era-paper);border:2px dashed var(--era-action)}.-\\30 M9JG_swatch.-\\30 M9JG_pointBaseline{border-radius:1px;transform:rotate(45deg)}.-\\30 M9JG_legendNote{margin-left:auto}.-\\30 M9JG_diff{border:1px solid var(--era-rule);background:var(--era-quiet);max-height:360px;font-family:var(--dsh-code-font-family,ui-monospace, monospace);border-radius:8px;margin:0;padding:6px 0;font-size:12px;line-height:1.5;overflow:auto}.-\\30 M9JG_diffLine{white-space:pre;padding:0 10px}.-\\30 M9JG_diff_add{background:color-mix(in srgb, var(--era-good) 16%, transparent)}.-\\30 M9JG_diff_del{background:color-mix(in srgb, var(--era-bad) 16%, transparent)}.-\\30 M9JG_diff_hunk{color:var(--era-accent)}.-\\30 M9JG_diff_meta{color:var(--dsw-alias-label-tertiary,var(--era-sub))}.-\\30 M9JG_diff_ctx{color:var(--era-sub)}.-\\30 M9JG_projectTools{border:1px solid var(--era-rule);border-radius:var(--era-radius);background:var(--era-quiet);flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;padding:1em 1.12em;display:flex}.-\\30 M9JG_projectTools .-\\30 M9JG_inline{color:var(--era-ink);flex-wrap:wrap;gap:12px;font-size:1em}.-\\30 M9JG_projectTools select{width:160px}.-\\30 M9JG_page>.-\\30 M9JG_group>.-\\30 M9JG_box{border:0;border-radius:0;padding:0}.-\\30 M9JG_project{border-top:1px solid var(--era-rule);flex-wrap:wrap;align-items:center;gap:.8em 1em;padding:1.13em 2px;display:flex}.-\\30 M9JG_project:last-child{border-bottom:1px solid var(--era-rule)}.-\\30 M9JG_project .-\\30 M9JG_button{min-height:36px;font-size:.9em}.-\\30 M9JG_project>.-\\30 M9JG_grow{flex-basis:210px}.-\\30 M9JG_project>.-\\30 M9JG_tiny{align-items:start}.-\\30 M9JG_project>.-\\30 M9JG_badge{max-width:100%}.-\\30 M9JG_project .-\\30 M9JG_mono{color:var(--era-sub)}.-\\30 M9JG_pageArea>.-\\30 M9JG_settings,.-\\30 M9JG_pageArea>.-\\30 M9JG_page:has(.-\\30 M9JG_compose){max-width:920px}.-\\30 M9JG_settings>.-\\30 M9JG_box{box-shadow:var(--era-shadow);flex-direction:column;gap:1.15em;padding:1.2em;display:flex}.-\\30 M9JG_settings>.-\\30 M9JG_box>*+*{padding-top:1em}.-\\30 M9JG_settings>.-\\30 M9JG_box>.-\\30 M9JG_settingRows{padding-top:0}.-\\30 M9JG_settings .-\\30 M9JG_actions{justify-content:flex-end}.-\\30 M9JG_settingRows .-\\30 M9JG_field{grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:3px 14px;padding-block:1em;font-size:1em;display:grid}.-\\30 M9JG_settingRows .-\\30 M9JG_field:last-child{padding-bottom:0}.-\\30 M9JG_settingRows .-\\30 M9JG_field+.-\\30 M9JG_field{border-top:1px solid var(--era-rule)}.-\\30 M9JG_settingRows .-\\30 M9JG_hint{grid-column:1;font-size:.9em}.-\\30 M9JG_settingRows input{grid-area:1/2/3}.-\\30 M9JG_settingRows input[type=number]{width:100px}.-\\30 M9JG_settingRows input[role=switch]{appearance:none;cursor:pointer;background:var(--era-edge);border:none;border-radius:13px;width:40px;height:23px;padding:3px}.-\\30 M9JG_settingRows input[role=switch]:before{content:\"\";background:#fff;border-radius:50%;width:17px;height:17px;transition:transform .15s;display:block;box-shadow:0 1px 3px #0002}.-\\30 M9JG_settingRows input[role=switch]:checked{background:var(--era-action)}.-\\30 M9JG_settingRows input[role=switch]:checked:before{transform:translate(17px)}.-\\30 M9JG_menu{position:relative}.-\\30 M9JG_menu summary{border:1px solid var(--era-rule);border-radius:8px;width:30px;height:30px;font-size:16px;line-height:1;list-style:none}.-\\30 M9JG_menu summary::-webkit-details-marker{display:none}.-\\30 M9JG_menuItems{z-index:3;background:var(--era-paper);border:1px solid var(--era-rule);border-radius:10px;flex-direction:column;align-items:flex-start;gap:8px;min-width:220px;padding:10px 12px;display:flex;position:absolute;top:calc(100% + 4px);right:0;box-shadow:0 8px 24px #0000002e}.-\\30 M9JG_compose{border:1px solid var(--era-edge);border-radius:var(--era-radius);box-shadow:var(--era-shadow);flex-direction:column;gap:18px;margin-top:24px;padding:1.25em;display:flex}.-\\30 M9JG_composeFoot{justify-content:flex-end}.-\\30 M9JG_readyNote{border:1px solid var(--era-rule);background:var(--era-quiet);color:var(--era-good);border-radius:12px;align-items:center;gap:10px;padding:14px;display:flex}.-\\30 M9JG_intro{color:var(--era-sub);font-size:13px}.-\\30 M9JG_toolbar{border:1px solid var(--era-rule);background:var(--era-paper);border-radius:10px;flex-wrap:wrap;align-items:flex-end;gap:10px;padding:12px;display:flex}.-\\30 M9JG_editorTitle{margin:0;font-size:18px;font-weight:600}.-\\30 M9JG_pageHead{justify-content:space-between;align-items:flex-start;gap:var(--era-gap);flex-wrap:wrap;margin-bottom:12px;display:flex}.-\\30 M9JG_pageHead>div{min-width:0}.-\\30 M9JG_pageHead h1{margin-bottom:4px}.-\\30 M9JG_servers{gap:1.25em;padding:0;list-style:none;display:grid}.-\\30 M9JG_serverRow{border:1px solid var(--era-edge);border-radius:var(--era-radius);background:var(--era-paper);min-width:0;box-shadow:var(--era-shadow);gap:1.13em;padding:1.2em;display:grid}.-\\30 M9JG_serverRow>*{min-width:0}.-\\30 M9JG_serverHead,.-\\30 M9JG_cellStatus,.-\\30 M9JG_serverSource,.-\\30 M9JG_serverSource>span{flex-wrap:wrap;align-items:center;gap:.65em;display:flex}.-\\30 M9JG_serverHead{gap:1em}.-\\30 M9JG_serverHead strong{font-size:1.22em}.-\\30 M9JG_serverFacts{border-block:1px solid var(--era-rule);grid-template-columns:minmax(0,1fr) minmax(0,1.4fr) minmax(0,1fr);gap:1.2em;padding-block:1.1em;display:grid}.-\\30 M9JG_serverFacts strong{overflow-wrap:anywhere;font-size:.96em}.-\\30 M9JG_gauge{background:var(--era-rule);border-radius:6px;height:5px;margin-top:6px;overflow:hidden}.-\\30 M9JG_gauge>span{background:var(--era-accent);border-radius:inherit;height:100%;display:block}.-\\30 M9JG_serverSource .-\\30 M9JG_icon{width:1.1em;height:1.1em}.-\\30 M9JG_root .-\\30 M9JG_servers{margin-top:16px}.-\\30 M9JG_serverHead>.-\\30 M9JG_cellStatus{color:var(--era-sub);font-size:.91em}.-\\30 M9JG_serverRow>.-\\30 M9JG_apart>.-\\30 M9JG_row{margin-left:auto}.-\\30 M9JG_choice{border:0;min-width:0;margin:0 0 4px;padding:0}.-\\30 M9JG_choiceRow{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:6px;display:grid}.-\\30 M9JG_choiceOption{border:1px solid var(--era-rule);border-radius:var(--era-radius);cursor:pointer;flex:none;align-items:flex-start;gap:10px;min-width:0;padding:10px 12px;display:flex}.-\\30 M9JG_choiceOption input{flex:none;margin-top:3px}.-\\30 M9JG_choiceOption span{gap:2px;min-width:0;display:grid}.-\\30 M9JG_choiceOption small{color:var(--era-sub);font-size:12px}.-\\30 M9JG_choiceOn{border-color:var(--era-action);background:color-mix(in srgb, var(--era-action) 10%, transparent)}.-\\30 M9JG_choiceOn strong{color:var(--era-action)}.-\\30 M9JG_fingerprint{border:1px solid var(--era-warn);border-radius:var(--era-radius);justify-items:start;gap:6px;margin-top:8px;padding:10px 12px;display:grid}.-\\30 M9JG_fingerprint code{overflow-wrap:anywhere;user-select:all}.-\\30 M9JG_warnText{color:var(--era-warn)}.-\\30 M9JG_report{white-space:pre-wrap;word-break:break-word;border-radius:8px;padding:8px 10px;font-size:13px}.-\\30 M9JG_reportTitle{margin-bottom:4px;font-weight:600}.-\\30 M9JG_reportOk{background:color-mix(in srgb, var(--era-good) 12%, transparent)}.-\\30 M9JG_reportWarn{background:color-mix(in srgb, var(--era-warn) 16%, transparent)}.-\\30 M9JG_reportError{background:color-mix(in srgb, var(--era-bad) 12%, transparent);color:var(--era-bad)}.-\\30 M9JG_deployBox{border-radius:var(--era-radius);background:var(--era-quiet);border:1px solid #0000;gap:4px;padding:10px 12px;display:grid}.-\\30 M9JG_deployBox>*{min-width:0}.-\\30 M9JG_deployGoing{border-color:var(--era-action)}.-\\30 M9JG_deployLog{max-height:260px;margin-top:6px}.-\\30 M9JG_deployLast{text-overflow:ellipsis;white-space:nowrap;display:block;overflow:hidden}.-\\30 M9JG_advancedParams{margin-top:4px}.-\\30 M9JG_syncList{gap:2px;margin:4px 0 0;padding:0;list-style:none;display:grid}.-\\30 M9JG_syncList .-\\30 M9JG_details{margin:0 0 0 6px;display:inline-block}.-\\30 M9JG_wizard{margin-bottom:12px}.-\\30 M9JG_stepper{flex-wrap:wrap;gap:4px;margin:0 0 12px;padding:0;list-style:none;display:flex}.-\\30 M9JG_step{border:1px solid var(--era-rule);min-height:0;color:var(--era-sub);background:0 0;border-radius:999px;align-items:center;gap:6px;padding:5px 10px;font-size:13px;display:inline-flex}.-\\30 M9JG_stepNumber{background:var(--era-quiet);border-radius:50%;justify-content:center;align-items:center;width:18px;height:18px;font-size:11px;display:inline-flex}.-\\30 M9JG_stepActive{border-color:var(--era-action);color:var(--era-ink)}.-\\30 M9JG_stepActive .-\\30 M9JG_stepNumber{background:var(--era-action);color:var(--era-on-action)}.-\\30 M9JG_stepBroken:not(.-\\30 M9JG_stepActive){border-color:var(--era-bad)}.-\\30 M9JG_codeArea{font-family:var(--dsh-code-font-family,ui-monospace, monospace);font-size:12px;line-height:1.5}.-\\30 M9JG_sectionTitle{color:var(--era-sub);font-size:13px;font-weight:600}.-\\30 M9JG_inlineRows{grid-template-columns:1fr 1fr 1fr 1fr 110px auto;align-items:end;gap:8px;display:grid}.-\\30 M9JG_growInput{min-width:90px}.-\\30 M9JG_fileChips{flex-wrap:wrap;gap:6px;display:flex}.-\\30 M9JG_chip{border:1px solid var(--era-rule);border-radius:999px;align-items:center;gap:6px;padding:2px 8px;font-size:12px;display:inline-flex}.-\\30 M9JG_modalOverlay{z-index:50;backdrop-filter:blur(4px);background:#11192f5c;justify-content:center;align-items:center;padding:16px;display:flex;position:fixed;inset:0}.-\\30 M9JG_dialog{border:1px solid var(--era-rule);background:var(--era-paper);border-radius:12px;flex-direction:column;gap:10px;width:min(760px,100%);max-height:100%;padding:14px 16px;display:flex;box-shadow:0 18px 48px #00000073}.-\\30 M9JG_dialogHeader{justify-content:space-between;align-items:center;gap:12px;display:flex}.-\\30 M9JG_dialogHeader h3{font-size:15px}.-\\30 M9JG_dialogBody{min-width:0;overflow:auto}.-\\30 M9JG_dialogFooter{flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:8px;display:flex}.-\\30 M9JG_confirmWhat{font-size:14px}.-\\30 M9JG_crumbs{overflow-wrap:anywhere;font-size:12px}.-\\30 M9JG_filter{padding:5px 8px;font-size:12px}.-\\30 M9JG_dialogList{border:1px solid var(--era-rule);background:var(--era-quiet);border-radius:8px;min-height:160px;max-height:320px;overflow-y:auto}.-\\30 M9JG_pickerRow{cursor:pointer;align-items:center;gap:8px;padding:4px 10px;display:flex}.-\\30 M9JG_pickerRow:hover,.-\\30 M9JG_pickerRowSelected{background:color-mix(in srgb, var(--era-action) 16%, transparent)}.-\\30 M9JG_pickerFile{color:var(--era-sub)}.-\\30 M9JG_pickerRowSelected,.-\\30 M9JG_pickerRowSelected .-\\30 M9JG_muted,.-\\30 M9JG_pickerRowSelected.-\\30 M9JG_pickerFile{color:var(--era-ink)}.-\\30 M9JG_pickerName{text-overflow:ellipsis;white-space:nowrap;flex:auto;overflow:hidden}.-\\30 M9JG_pickerCurrent{text-overflow:ellipsis;white-space:nowrap;min-width:0;color:var(--era-sub);flex:auto;overflow:hidden}@container -\\30 M9JG_era (width>=1081px){.-\\30 M9JG_header,.-\\30 M9JG_split{font-size:clamp(14.5px,min(1.33cqw,2.1vh),20.5px)}.-\\30 M9JG_header{gap:0 2em;min-height:clamp(68px,5.1cqw,78px);padding-inline:2.25cqw 1.2em}.-\\30 M9JG_tabs{gap:0 2.1em}.-\\30 M9JG_tab{gap:.65em;font-size:1.07em}.-\\30 M9JG_push{gap:1.2em}.-\\30 M9JG_push .-\\30 M9JG_iconButton{font-size:1.2em}.-\\30 M9JG_split{grid-template-columns:clamp(288px,26.25%,416px) minmax(0,1fr)}.-\\30 M9JG_runList{gap:.9em;padding-top:1.5em}.-\\30 M9JG_listHead{font-size:1.35em}.-\\30 M9JG_runItem{gap:.2em .5em;padding:.71em .8em}.-\\30 M9JG_rowTitle{font-size:1.09em}.-\\30 M9JG_runDetail{gap:1.1em;padding:1.75em 1.02em .9em 1.4em}.-\\30 M9JG_detailHead,.-\\30 M9JG_runMeta,.-\\30 M9JG_segments{padding-left:.4em}.-\\30 M9JG_results{gap:1.24em}.-\\30 M9JG_plot{height:clamp(175px,min(17.1cqw,25.8vh),265px)}.-\\30 M9JG_root .-\\30 M9JG_detailTitle{font-size:2.02em}.-\\30 M9JG_runMeta>span+span{margin-left:1.2em;padding-left:1.2em}.-\\30 M9JG_segments{gap:2.4em;margin-bottom:.2em}.-\\30 M9JG_metricCard{padding:.8em 1.08em 1.02em}.-\\30 M9JG_metricCard h3,.-\\30 M9JG_detailBody h3{font-size:1.35em}.-\\30 M9JG_figure{gap:1.16em}.-\\30 M9JG_fileRow{padding:.45em .32em}.-\\30 M9JG_pageArea>.-\\30 M9JG_page{font-size:clamp(14.5px,1.17cqw,17px)}}@container -\\30 M9JG_era (width<=930px){.-\\30 M9JG_header,.-\\30 M9JG_runDetail{--era-pad:18px}.-\\30 M9JG_header,.-\\30 M9JG_tabs{gap:0 12px}.-\\30 M9JG_brand{font-size:23px}.-\\30 M9JG_tab .-\\30 M9JG_icon{display:none}.-\\30 M9JG_push .-\\30 M9JG_button{padding-inline:12px}.-\\30 M9JG_split{grid-template-columns:242px minmax(0,1fr)}.-\\30 M9JG_runList{padding-inline:8px;font-size:13.5px}.-\\30 M9JG_root .-\\30 M9JG_runItems{margin-inline:-8px;padding-inline:8px}.-\\30 M9JG_runFilters select{padding-inline:5px;font-size:12px}.-\\30 M9JG_runDetail{gap:13px}.-\\30 M9JG_runMeta{row-gap:7px;font-size:12px}.-\\30 M9JG_runMeta>span+span{margin-left:8px;padding-left:8px}.-\\30 M9JG_figure{grid-template-columns:1fr;gap:10px}.-\\30 M9JG_figure .-\\30 M9JG_metricNumber{border-right:0;flex-flow:wrap;justify-content:flex-start;align-items:baseline;gap:15px;padding:0}.-\\30 M9JG_metricValue{font-size:34px}.-\\30 M9JG_plot{height:160px}.-\\30 M9JG_plot text{font-size:11px}.-\\30 M9JG_fileRow,.-\\30 M9JG_fileRow .-\\30 M9JG_row{gap:9px}}@container -\\30 M9JG_era (width<=680px){.-\\30 M9JG_pinned,.-\\30 M9JG_pageArea{--era-pad:16px}.-\\30 M9JG_header{gap:0;padding-top:8px}.-\\30 M9JG_brand:after{display:none}.-\\30 M9JG_tabs{flex:1 0 100%;order:3;justify-content:space-between;gap:4px}.-\\30 M9JG_tab{min-height:48px}.-\\30 M9JG_split{contain:none;min-height:0;display:block}.-\\30 M9JG_runList{border:none;min-height:calc(100vh - 104px);padding-inline:14px;font-size:14.5px}.-\\30 M9JG_runFilters select{font-size:14px}.-\\30 M9JG_runList,.-\\30 M9JG_runItems,.-\\30 M9JG_detailPane{overflow:visible}.-\\30 M9JG_runItem{padding:15px}.-\\30 M9JG_showList .-\\30 M9JG_detailPane,.-\\30 M9JG_showDetail .-\\30 M9JG_runList{display:none}.-\\30 M9JG_runDetail{padding:13px var(--era-pad)}.-\\30 M9JG_back{min-height:28px;display:inline-flex}.-\\30 M9JG_detailHead{gap:9px}.-\\30 M9JG_root .-\\30 M9JG_detailTitle{font-size:22px}.-\\30 M9JG_runMeta{gap:7px 12px}.-\\30 M9JG_runMeta>span+span{border:none;margin:0;padding:0}.-\\30 M9JG_segments{gap:24px}.-\\30 M9JG_fileRow .-\\30 M9JG_fileName{font-size:13px}.-\\30 M9JG_fileRow .-\\30 M9JG_tile{width:35px;height:35px}.-\\30 M9JG_metricCard{padding:14px}.-\\30 M9JG_metricCard .-\\30 M9JG_row{gap:4px}.-\\30 M9JG_metricCard .-\\30 M9JG_muted{font-size:12px}.-\\30 M9JG_fields,.-\\30 M9JG_welcome,.-\\30 M9JG_kpis,.-\\30 M9JG_choiceRow,.-\\30 M9JG_serverFacts{grid-template-columns:minmax(0,1fr)}.-\\30 M9JG_inlineRows{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.-\\30 M9JG_serverHead .-\\30 M9JG_grow{flex-basis:160px}.-\\30 M9JG_serverRow>.-\\30 M9JG_apart>.-\\30 M9JG_row{margin-left:0}.-\\30 M9JG_project>.-\\30 M9JG_grow{flex-basis:170px}.-\\30 M9JG_projectTools select{width:130px}.-\\30 M9JG_pageArea>:not(.-\\30 M9JG_split){padding-block:20px 32px}}@container -\\30 M9JG_era (width<=480px){.-\\30 M9JG_header .-\\30 M9JG_push{gap:5px;font-size:13px}.-\\30 M9JG_tab{font-size:13px}.-\\30 M9JG_kv{grid-template-columns:minmax(0,1fr)}.-\\30 M9JG_metricCard>.-\\30 M9JG_apart{flex-wrap:nowrap}.-\\30 M9JG_metricCard>.-\\30 M9JG_apart>.-\\30 M9JG_row{flex-direction:column;align-items:flex-start}.-\\30 M9JG_metricCard>.-\\30 M9JG_apart>.-\\30 M9JG_link{flex:none;max-width:48%;font-size:12px}.-\\30 M9JG_runDetail>.-\\30 M9JG_apart>.-\\30 M9JG_button{width:100%}.-\\30 M9JG_queueRow{grid-template-columns:56px minmax(90px,1.5fr) minmax(64px,1fr)}.-\\30 M9JG_queueRow>:nth-child(2),.-\\30 M9JG_queueRow>:nth-child(5){display:none}}@container -\\30 M9JG_era (width<=365px){.-\\30 M9JG_fileRow .-\\30 M9JG_tile{display:none}.-\\30 M9JG_tab{font-size:12px}.-\\30 M9JG_header .-\\30 M9JG_push .-\\30 M9JG_button{padding-inline:9px}}@media (height<=820px){.-\\30 M9JG_runDetail{gap:15px;padding-block:20px}.-\\30 M9JG_figure .-\\30 M9JG_plot{height:clamp(150px,22vh,180px)}}@media (forced-colors:active){.-\\30 M9JG_settingRows input[role=switch]{appearance:auto}.-\\30 M9JG_settingRows input[role=switch]:before{display:none}.-\\30 M9JG_runItemPicked{outline:2px solid highlight}}@container -\\30 M9JG_era (width<=959px){.-\\30 M9JG_analysis{grid-template-columns:minmax(0,1fr)}.-\\30 M9JG_candidateLayer{width:auto;max-height:none;box-shadow:none;position:static;overflow:visible}.-\\30 M9JG_candidatesOpen .-\\30 M9JG_main{display:none}.-\\30 M9JG_candidateBack{display:inline-flex}.-\\30 M9JG_candidateClose{display:none}}@media (pointer:coarse){.-\\30 M9JG_root :is(button,select,input:not([type=checkbox]):not([type=radio]),textarea,summary){min-height:44px}.-\\30 M9JG_root :is(input:not([type=checkbox]):not([type=radio]),textarea,select){font-size:16px}.-\\30 M9JG_buttonSmall,.-\\30 M9JG_tab,.-\\30 M9JG_segment,.-\\30 M9JG_segmented button{min-height:44px}.-\\30 M9JG_runItem{padding:14px 12px}}@media (prefers-reduced-motion:reduce){.-\\30 M9JG_spinner,.-\\30 M9JG_badgeBusy .-\\30 M9JG_icon{animation:none}.-\\30 M9JG_settingRows input[role=switch]:before,.-\\30 M9JG_root button,.-\\30 M9JG_runItem{transition:none}}@media (prefers-contrast:more){.-\\30 M9JG_root{--era-rule:var(--era-sub)}.-\\30 M9JG_box,.-\\30 M9JG_split,.-\\30 M9JG_card,.-\\30 M9JG_metricCard{border-width:2px}}";
		const tagId = "dsh-era/EraPanel.module.css";
		if (typeof document !== "undefined") {
			const existing = document.querySelector("style[data-plugin-css=" + JSON.stringify(tagId) + "]");
			const tag = existing ?? document.createElement("style");
			if (tag.textContent !== css) tag.textContent = css;
			if (!existing) {
				tag.dataset.plugin = "dsh-era";
				tag.dataset.pluginCss = tagId;
				document.head.appendChild(tag);
			}
		}
		var EraPanel_module_css_default = {
			"tableWrap": "-0M9JG_tableWrap",
			"stepper": "-0M9JG_stepper",
			"tabActive": "-0M9JG_tabActive",
			"runDetail": "-0M9JG_runDetail",
			"menuItems": "-0M9JG_menuItems",
			"rowReason": "-0M9JG_rowReason",
			"buttonDanger": "-0M9JG_buttonDanger",
			"tile": "-0M9JG_tile",
			"pickerRow": "-0M9JG_pickerRow",
			"box": "-0M9JG_box",
			"fieldLabel": "-0M9JG_fieldLabel",
			"pointFailed": "-0M9JG_pointFailed",
			"errorText": "-0M9JG_errorText",
			"queueId": "-0M9JG_queueId",
			"searchField": "-0M9JG_searchField",
			"metricValue": "-0M9JG_metricValue",
			"wrap": "-0M9JG_wrap",
			"buttonSmall": "-0M9JG_buttonSmall",
			"toolbar": "-0M9JG_toolbar",
			"tiny": "-0M9JG_tiny",
			"growInput": "-0M9JG_growInput",
			"statusOk": "-0M9JG_statusOk",
			"dialog": "-0M9JG_dialog",
			"badgeBad": "-0M9JG_badgeBad",
			"axisTitle": "-0M9JG_axisTitle",
			"metricCard": "-0M9JG_metricCard",
			"pathField": "-0M9JG_pathField",
			"rowTitle": "-0M9JG_rowTitle",
			"confirmWhat": "-0M9JG_confirmWhat",
			"pinned": "-0M9JG_pinned",
			"buttonDangerSolid": "-0M9JG_buttonDangerSolid",
			"checkText": "-0M9JG_checkText",
			"fieldError": "-0M9JG_fieldError",
			"listEmpty": "-0M9JG_listEmpty",
			"detailFoot": "-0M9JG_detailFoot",
			"badge": "-0M9JG_badge",
			"pre": "-0M9JG_pre",
			"statusBad": "-0M9JG_statusBad",
			"scatter": "-0M9JG_scatter",
			"artifacts": "-0M9JG_artifacts",
			"tab": "-0M9JG_tab",
			"analysis": "-0M9JG_analysis",
			"stepActive": "-0M9JG_stepActive",
			"reportOk": "-0M9JG_reportOk",
			"groupTitle": "-0M9JG_groupTitle",
			"pointHit": "-0M9JG_pointHit",
			"dialogBody": "-0M9JG_dialogBody",
			"editorTitle": "-0M9JG_editorTitle",
			"inline": "-0M9JG_inline",
			"dotError": "-0M9JG_dotError",
			"diffLine": "-0M9JG_diffLine",
			"pointLabel": "-0M9JG_pointLabel",
			"fileChips": "-0M9JG_fileChips",
			"settingRows": "-0M9JG_settingRows",
			"pointPending": "-0M9JG_pointPending",
			"sun": "-0M9JG_sun",
			"okText": "-0M9JG_okText",
			"runItem": "-0M9JG_runItem",
			"kv": "-0M9JG_kv",
			"candidateClose": "-0M9JG_candidateClose",
			"swatch": "-0M9JG_swatch",
			"settings": "-0M9JG_settings",
			"chip": "-0M9JG_chip",
			"candidateBack": "-0M9JG_candidateBack",
			"detailPane": "-0M9JG_detailPane",
			"hypothesis": "-0M9JG_hypothesis",
			"loadMore": "-0M9JG_loadMore",
			"welcomeLead": "-0M9JG_welcomeLead",
			"progressBar": "-0M9JG_progressBar",
			"servers": "-0M9JG_servers",
			"pageCrash": "-0M9JG_pageCrash",
			"badgeWarn": "-0M9JG_badgeWarn",
			"split": "-0M9JG_split",
			"fileNote": "-0M9JG_fileNote",
			"divider": "-0M9JG_divider",
			"runIdLine": "-0M9JG_runIdLine",
			"metricRow": "-0M9JG_metricRow",
			"log": "-0M9JG_log",
			"main": "-0M9JG_main",
			"pickerCurrent": "-0M9JG_pickerCurrent",
			"results": "-0M9JG_results",
			"runItemPicked": "-0M9JG_runItemPicked",
			"form": "-0M9JG_form",
			"push": "-0M9JG_push",
			"detailProgress": "-0M9JG_detailProgress",
			"reportTitle": "-0M9JG_reportTitle",
			"rowPlotted": "-0M9JG_rowPlotted",
			"filter": "-0M9JG_filter",
			"figure": "-0M9JG_figure",
			"axisText": "-0M9JG_axisText",
			"frame": "-0M9JG_frame",
			"diff_ctx": "-0M9JG_diff_ctx",
			"detail": "-0M9JG_detail",
			"advancedToggle": "-0M9JG_advancedToggle",
			"segment": "-0M9JG_segment",
			"dotQuiet": "-0M9JG_dotQuiet",
			"welcome": "-0M9JG_welcome",
			"row": "-0M9JG_row",
			"candidateBar": "-0M9JG_candidateBar",
			"eraTurn": "-0M9JG_eraTurn",
			"status": "-0M9JG_status",
			"point": "-0M9JG_point",
			"menu": "-0M9JG_menu",
			"sectionTitle": "-0M9JG_sectionTitle",
			"selfTestDone": "-0M9JG_selfTestDone",
			"download": "-0M9JG_download",
			"modalOverlay": "-0M9JG_modalOverlay",
			"changes": "-0M9JG_changes",
			"doneIcon": "-0M9JG_doneIcon",
			"metricUnit": "-0M9JG_metricUnit",
			"diff_hunk": "-0M9JG_diff_hunk",
			"gauge": "-0M9JG_gauge",
			"choice": "-0M9JG_choice",
			"deployLog": "-0M9JG_deployLog",
			"choiceOption": "-0M9JG_choiceOption",
			"runFilters": "-0M9JG_runFilters",
			"cardNote": "-0M9JG_cardNote",
			"brand": "-0M9JG_brand",
			"bannerError": "-0M9JG_bannerError",
			"hint": "-0M9JG_hint",
			"stepNumber": "-0M9JG_stepNumber",
			"page": "-0M9JG_page",
			"table": "-0M9JG_table",
			"mono": "-0M9JG_mono",
			"button": "-0M9JG_button",
			"header": "-0M9JG_header",
			"apart": "-0M9JG_apart",
			"hiddenInput": "-0M9JG_hiddenInput",
			"section": "-0M9JG_section",
			"queueRowFailed": "-0M9JG_queueRowFailed",
			"gridLine": "-0M9JG_gridLine",
			"cardLabel": "-0M9JG_cardLabel",
			"refLineFaint": "-0M9JG_refLineFaint",
			"syncList": "-0M9JG_syncList",
			"details": "-0M9JG_details",
			"stack": "-0M9JG_stack",
			"projectTools": "-0M9JG_projectTools",
			"detailBody": "-0M9JG_detailBody",
			"cardUnit": "-0M9JG_cardUnit",
			"pointRingHover": "-0M9JG_pointRingHover",
			"dialogHeader": "-0M9JG_dialogHeader",
			"card": "-0M9JG_card",
			"offlineNote": "-0M9JG_offlineNote",
			"plotTip": "-0M9JG_plotTip",
			"cellStatus": "-0M9JG_cellStatus",
			"choiceRow": "-0M9JG_choiceRow",
			"fields": "-0M9JG_fields",
			"step": "-0M9JG_step",
			"queueRowSelected": "-0M9JG_queueRowSelected",
			"inlineRows": "-0M9JG_inlineRows",
			"rowTop": "-0M9JG_rowTop",
			"era": "-0M9JG_era",
			"statusAlert": "-0M9JG_statusAlert",
			"intro": "-0M9JG_intro",
			"statusQuiet": "-0M9JG_statusQuiet",
			"pointViolated": "-0M9JG_pointViolated",
			"diff_meta": "-0M9JG_diff_meta",
			"stepBroken": "-0M9JG_stepBroken",
			"queueRow": "-0M9JG_queueRow",
			"refText": "-0M9JG_refText",
			"tooltipText": "-0M9JG_tooltipText",
			"report": "-0M9JG_report",
			"showList": "-0M9JG_showList",
			"pickerRowSelected": "-0M9JG_pickerRowSelected",
			"wizard": "-0M9JG_wizard",
			"icon": "-0M9JG_icon",
			"queueRowHover": "-0M9JG_queueRowHover",
			"detailHead": "-0M9JG_detailHead",
			"pointRing": "-0M9JG_pointRing",
			"field": "-0M9JG_field",
			"diff": "-0M9JG_diff",
			"badgeError": "-0M9JG_badgeError",
			"plot": "-0M9JG_plot",
			"scatterWrap": "-0M9JG_scatterWrap",
			"link": "-0M9JG_link",
			"pickerFile": "-0M9JG_pickerFile",
			"pointGroup": "-0M9JG_pointGroup",
			"tooltip": "-0M9JG_tooltip",
			"serverFacts": "-0M9JG_serverFacts",
			"cardHeader": "-0M9JG_cardHeader",
			"deployBox": "-0M9JG_deployBox",
			"tabs": "-0M9JG_tabs",
			"pointOk": "-0M9JG_pointOk",
			"badgeBusy": "-0M9JG_badgeBusy",
			"composeFoot": "-0M9JG_composeFoot",
			"logWrap": "-0M9JG_logWrap",
			"dot": "-0M9JG_dot",
			"msg": "-0M9JG_msg",
			"listHead": "-0M9JG_listHead",
			"search": "-0M9JG_search",
			"preScroll": "-0M9JG_preScroll",
			"logBar": "-0M9JG_logBar",
			"fileLabel": "-0M9JG_fileLabel",
			"grow": "-0M9JG_grow",
			"iconButton": "-0M9JG_iconButton",
			"queue": "-0M9JG_queue",
			"candidateLayer": "-0M9JG_candidateLayer",
			"serverSource": "-0M9JG_serverSource",
			"serverHead": "-0M9JG_serverHead",
			"fileRow": "-0M9JG_fileRow",
			"kpis": "-0M9JG_kpis",
			"badgeOk": "-0M9JG_badgeOk",
			"check": "-0M9JG_check",
			"reportError": "-0M9JG_reportError",
			"axisLine": "-0M9JG_axisLine",
			"dialogList": "-0M9JG_dialogList",
			"diff_add": "-0M9JG_diff_add",
			"runItems": "-0M9JG_runItems",
			"segmented": "-0M9JG_segmented",
			"badgeQuiet": "-0M9JG_badgeQuiet",
			"diff_del": "-0M9JG_diff_del",
			"notice": "-0M9JG_notice",
			"actions": "-0M9JG_actions",
			"legend": "-0M9JG_legend",
			"mark": "-0M9JG_mark",
			"runMeta": "-0M9JG_runMeta",
			"compose": "-0M9JG_compose",
			"dotOk": "-0M9JG_dotOk",
			"pickerName": "-0M9JG_pickerName",
			"detailTitle": "-0M9JG_detailTitle",
			"pointStopped": "-0M9JG_pointStopped",
			"bannerInfo": "-0M9JG_bannerInfo",
			"reportWarn": "-0M9JG_reportWarn",
			"crumbs": "-0M9JG_crumbs",
			"back": "-0M9JG_back",
			"buttonPrimary": "-0M9JG_buttonPrimary",
			"bannerWarn": "-0M9JG_bannerWarn",
			"advancedParams": "-0M9JG_advancedParams",
			"welcomeSupport": "-0M9JG_welcomeSupport",
			"muted": "-0M9JG_muted",
			"metricNumber": "-0M9JG_metricNumber",
			"refLine": "-0M9JG_refLine",
			"serverRow": "-0M9JG_serverRow",
			"tagline": "-0M9JG_tagline",
			"runList": "-0M9JG_runList",
			"hiddenBar": "-0M9JG_hiddenBar",
			"rowMeta": "-0M9JG_rowMeta",
			"rowsTable": "-0M9JG_rowsTable",
			"cardValue": "-0M9JG_cardValue",
			"group": "-0M9JG_group",
			"banner": "-0M9JG_banner",
			"project": "-0M9JG_project",
			"fileName": "-0M9JG_fileName",
			"badgeInfo": "-0M9JG_badgeInfo",
			"buttonLarge": "-0M9JG_buttonLarge",
			"warnText": "-0M9JG_warnText",
			"artifactKind": "-0M9JG_artifactKind",
			"deployGoing": "-0M9JG_deployGoing",
			"showDetail": "-0M9JG_showDetail",
			"statusBusy": "-0M9JG_statusBusy",
			"root": "-0M9JG_root",
			"detailHeader": "-0M9JG_detailHeader",
			"pageArea": "-0M9JG_pageArea",
			"pointBaseline": "-0M9JG_pointBaseline",
			"legendNote": "-0M9JG_legendNote",
			"candidatesOpen": "-0M9JG_candidatesOpen",
			"fieldGrow": "-0M9JG_fieldGrow",
			"moon": "-0M9JG_moon",
			"queueProgress": "-0M9JG_queueProgress",
			"fieldWide": "-0M9JG_fieldWide",
			"queueHead": "-0M9JG_queueHead",
			"pointSelected": "-0M9JG_pointSelected",
			"segments": "-0M9JG_segments",
			"pageHead": "-0M9JG_pageHead",
			"deployLast": "-0M9JG_deployLast",
			"choiceOn": "-0M9JG_choiceOn",
			"spinner": "-0M9JG_spinner",
			"fingerprint": "-0M9JG_fingerprint",
			"dialogFooter": "-0M9JG_dialogFooter",
			"detailEmpty": "-0M9JG_detailEmpty",
			"readyNote": "-0M9JG_readyNote",
			"codeArea": "-0M9JG_codeArea"
		};
		// src/client/components/Icon.tsx
		const outlines = {
			FlaskConical: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M6.453 15h11.094" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M8.5 2h7" })
			] }),
			Layers: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" })
			] }),
			Server: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
					width: "20",
					height: "8",
					x: "2",
					y: "2",
					rx: "2",
					ry: "2"
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
					width: "20",
					height: "8",
					x: "2",
					y: "14",
					rx: "2",
					ry: "2"
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("line", {
					x1: "6",
					x2: "6.01",
					y1: "6",
					y2: "6"
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("line", {
					x1: "6",
					x2: "6.01",
					y1: "18",
					y2: "18"
				})
			] }),
			Settings: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
				cx: "12",
				cy: "12",
				r: "3"
			})] }),
			Moon: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(react_jsx_runtime.Fragment, { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401" }) }),
			Sun: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
					cx: "12",
					cy: "12",
					r: "4"
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M12 2v2" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M12 20v2" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m4.93 4.93 1.41 1.41" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m17.66 17.66 1.41 1.41" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M2 12h2" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M20 12h2" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m6.34 17.66-1.41 1.41" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m19.07 4.93-1.41 1.41" })
			] }),
			Plus: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M5 12h14" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M12 5v14" })] }),
			Search: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m21 21-4.34-4.34" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
				cx: "11",
				cy: "11",
				r: "8"
			})] }),
			ChevronLeft: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(react_jsx_runtime.Fragment, { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m15 18-6-6 6-6" }) }),
			CircleCheck: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
				cx: "12",
				cy: "12",
				r: "10"
			}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m9 12 2 2 4-4" })] }),
			CircleX: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
					cx: "12",
					cy: "12",
					r: "10"
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m15 9-6 6" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m9 9 6 6" })
			] }),
			LoaderCircle: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(react_jsx_runtime.Fragment, { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M21 12a9 9 0 1 1-6.219-8.56" }) }),
			Clock3: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
				cx: "12",
				cy: "12",
				r: "10"
			}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M12 6v6h4" })] }),
			CircleStop: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
				cx: "12",
				cy: "12",
				r: "10"
			}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
				x: "9",
				y: "9",
				width: "6",
				height: "6",
				rx: "1"
			})] }),
			Monitor: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
					width: "20",
					height: "14",
					x: "2",
					y: "3",
					rx: "2"
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("line", {
					x1: "8",
					x2: "16",
					y1: "21",
					y2: "21"
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("line", {
					x1: "12",
					x2: "12",
					y1: "17",
					y2: "21"
				})
			] }),
			Timer: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("line", {
					x1: "10",
					x2: "14",
					y1: "2",
					y2: "2"
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("line", {
					x1: "12",
					x2: "15",
					y1: "14",
					y2: "11"
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
					cx: "12",
					cy: "14",
					r: "8"
				})
			] }),
			ExternalLink: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M15 3h6v6" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M10 14 21 3" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" })
			] }),
			Download: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M12 15V3" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m7 10 5 5 5-5" })
			] }),
			FileJson: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M14 2v5a1 1 0 0 0 1 1h5" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M10 12a1 1 0 0 0-1 1v1a1 1 0 0 1-1 1 1 1 0 0 1 1 1v1a1 1 0 0 0 1 1" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M14 18a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1 1 1 0 0 1-1-1v-1a1 1 0 0 0-1-1" })
			] }),
			FileCode2: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M4 12.15V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.706.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2h-3.35" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M14 2v5a1 1 0 0 0 1 1h5" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m5 16-3 3 3 3" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m9 22 3-3-3-3" })
			] }),
			Copy: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
				width: "14",
				height: "14",
				x: "8",
				y: "8",
				rx: "2",
				ry: "2"
			}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" })] }),
			ClipboardCopy: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
					width: "8",
					height: "4",
					x: "8",
					y: "2",
					rx: "1",
					ry: "1"
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M16 4h2a2 2 0 0 1 2 2v4" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M21 14H11" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m15 10-4 4 4 4" })
			] }),
			RefreshCw: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M21 3v5h-5" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M8 16H3v5" })
			] }),
			FileText: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M14 2v5a1 1 0 0 0 1 1h5" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M10 9H8" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M16 13H8" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M16 17H8" })
			] }),
			Folder: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(react_jsx_runtime.Fragment, { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" }) }),
			BookOpen: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M12 7v14" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" })] }),
			FolderPlus: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M12 10v6" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M9 13h6" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" })
			] }),
			Cable: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M17 19a1 1 0 0 1-1-1v-2a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2a1 1 0 0 1-1 1z" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M17 21v-2" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M19 14V6.5a1 1 0 0 0-7 0v11a1 1 0 0 1-7 0V10" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M21 21v-2" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M3 5V3" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M4 10a2 2 0 0 1-2-2V6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2a2 2 0 0 1-2 2z" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M7 5V3" })
			] }),
			CloudUpload: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M12 13v8" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m8 17 4-4 4 4" })
			] }),
			Check: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(react_jsx_runtime.Fragment, { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M20 6 9 17l-5-5" }) }),
			X: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M18 6 6 18" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m6 6 12 12" })] }),
			Play: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(react_jsx_runtime.Fragment, { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" }) }),
			ArrowLeft: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m12 19-7-7 7-7" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M19 12H5" })] }),
			Pencil: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m15 5 4 4" })] }),
			CircleHelp: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
					cx: "12",
					cy: "12",
					r: "10"
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M12 17h.01" })
			] }),
			TriangleAlert: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M12 9v4" }),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M12 17h.01" })
			] }),
			ShieldCheck: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m9 12 2 2 4-4" })] })
		};
		function Icon({ name }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
				className: EraPanel_module_css_default.icon,
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				strokeLinecap: "round",
				strokeLinejoin: "round",
				strokeWidth: 1.8,
				"aria-hidden": "true",
				children: outlines[name]
			});
		}
		// src/client/preference.ts
		const TAB_KEY = "dsh-era:tab";
		const LAST_RUN_KEY = "dsh-era:last-run";
		const ONBOARDING_KEY = "dsh-era:onboarding";
		const APPEARANCE_KEY = "dsh-era:appearance";
		const FOLLOW_LOG_KEY = "dsh-era:follow-log";
		function read(key) {
			try {
				return globalThis.localStorage?.getItem(key) ?? null;
			} catch {
				return null;
			}
		}
		function write(key, value) {
			try {
				if (value === null) globalThis.localStorage?.removeItem(key);
				else globalThis.localStorage?.setItem(key, value);
			} catch {}
		}
		const TABS$1 = /* @__PURE__ */ new Set([
			"experiments",
			"projects",
			"servers",
			"settings"
		]);
		const preference = {
			appearance() {
				const saved = read(APPEARANCE_KEY);
				return saved === "dark" || saved === "light" ? saved : void 0;
			},
			saveAppearance(value) {
				write(APPEARANCE_KEY, value);
			},
			tab() {
				const saved = read(TAB_KEY);
				if (saved === "tasks") return "projects";
				if (saved === "model") return "settings";
				return saved !== null && TABS$1.has(saved) ? saved : "experiments";
			},
			saveTab(tab) {
				write(TAB_KEY, tab);
			},
			/** The run the user last looked at, as its key (machine and run id); null when none was chosen. */
			lastRun() {
				return read(LAST_RUN_KEY);
			},
			saveLastRun(key) {
				write(LAST_RUN_KEY, key);
			},
			onboarding() {
				const saved = read(ONBOARDING_KEY);
				return saved === "skipped" || saved === "done" ? saved : null;
			},
			saveOnboarding(value) {
				write(ONBOARDING_KEY, value);
			},
			followLog() {
				return read(FOLLOW_LOG_KEY) !== "0";
			},
			saveFollowLog(value) {
				write(FOLLOW_LOG_KEY, value ? "1" : "0");
			}
		};
		// src/client/serverform.ts
		const FIRST_SERVICE_PORT = 18765;
		const FIRST_TUNNEL_PORT = 18766;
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
		/**
		* What a connection test says something about: the kind of place, its host, its login and — for
		* a place reached by address — the address. Two forms with the same key are reached the same way,
		* so a report of one holds for the other; a different key means the report is about a machine
		* that is no longer being configured.
		*/
		function connectionKey(draft, args, typedPassword) {
			return JSON.stringify([
				draft.kind,
				draft.sshHost.trim(),
				splitArgs(args).join(" "),
				draft.auth ?? "key",
				draft.auth === "password" ? typedPassword : "",
				draft.pythonBin.trim(),
				draft.kind === "ssh" ? "" : draft.serviceUrl.trim()
			]);
		}
		/** Where a server's service is installed: the folder its reported folders lie in (`~/era`). */
		function installRoot(defaults) {
			const runs = defaults.runsDir.replace(/[\\/]+$/, "");
			const cut = Math.max(runs.lastIndexOf("/"), runs.lastIndexOf("\\"));
			return cut > 0 ? runs.slice(0, cut) : null;
		}
		/** What the test of a machine is doing while nothing has answered yet. */
		function checkingNow(kind, draft) {
			if (kind === "local") return "checkingLocal";
			if (kind === "url") return "checkingUrl";
			return draft.auth === "password" ? "checkingSshPassword" : "checkingSshKey";
		}
		/**
		* What a failed deploy says about the service that was running before. The installer writes
		* `Previous ERA service restored` when it put the old service back; a failed deploy of a server
		* that had a service and no such line leaves its state to be checked, not assumed.
		*/
		function deployRecovery(lines, failed, hadService) {
			if (!failed) return null;
			if (!hadService) return "nothing-to-restore";
			return lines.some((line) => line.includes("Previous ERA service restored")) ? "restored" : "unknown";
		}
		/**
		* What the installed service can do that the one answering cannot. Nothing when their version
		* numbers differ: then that alone tells them apart, and the version is what the page shows.
		*/
		function missingOf(health, local) {
			if (health.version !== local.version) return [];
			return (local.capabilities ?? []).filter((name) => !health.capabilities?.includes(name));
		}
		/** Whether the service that answers is the one a deploy installs: the local version, and nothing the local one can do is missing there. */
		function isInstalled(health, local) {
			return health.version === local.version && missingOf(health, local).length === 0;
		}
		/**
		* What became of a deploy that a restart of the host cut short. Nothing is assumed: the deploy's
		* own log says when the new service had come up, and otherwise the server's service is asked what
		* is running now (`report`: the connection test, with its health report). A server that cannot be
		* asked leaves the question open — "待确认", never a guess that it is fine.
		*/
		function deployVerdict(deploy, report, local) {
			if (deploy.lines.some((line) => line.startsWith("ERA ready on"))) return {
				kind: "deployed",
				version: report?.health?.version ?? ""
			};
			if (report === null) return {
				kind: "unknown",
				detail: ""
			};
			if (!report.sshOk) return {
				kind: "unknown",
				detail: report.messages.join("；")
			};
			const health = report.health;
			if (!report.serviceOk || health === null) return { kind: "absent" };
			const restored = deploy.lines.some((line) => line.includes("Previous ERA service restored"));
			if (local === null) return deploy.hadService ? {
				kind: "previous",
				version: health.version,
				restored,
				missing: []
			} : {
				kind: "deployed",
				version: health.version
			};
			return isInstalled(health, local) ? {
				kind: "deployed",
				version: health.version
			} : {
				kind: "previous",
				version: health.version,
				restored,
				missing: missingOf(health, local)
			};
		}
		/**
		* The phase a deploy is in, by the last line of its log that names one. The installer reports no
		* stages of its own: these are read off what it prints, and anything it does not name is "still
		* going" with its latest output shown.
		*/
		function deployStage(lines) {
			let stage = null;
			for (const line of lines) if (line.startsWith("packing era-runner")) stage = "packing";
			else if (line.startsWith("uploading ")) stage = "uploading";
			else if (line.startsWith("installing on the server")) stage = "installing";
			else if (line.startsWith("Checking official archive")) stage = "starting";
			else if (line.startsWith("ERA ready on")) return null;
			return stage;
		}
		// src/client/deployread.ts
		/** The installer's last line, once the service it installs was up and looked over. */
		const READY = "ERA ready on";
		/**
		* Whether a reading is still waited for: the machine's deploy is still this one, nothing was said
		* of it since, and no newer asking superseded it (asking again clears what was said, and is told
		* apart by `checks`).
		*/
		function waitingFor(read, now) {
			return now !== void 0 && now.jobId === read.jobId && now.checks === read.checks && now.verdict === null;
		}
		/**
		* Reads one deploy that is over. Its log is read when it came from the host's record; its server
		* is asked when a restart cut it short and nothing was said of it yet. Nothing is assumed from the
		* record alone: a server that cannot be asked leaves the question open.
		*
		* Returns what went wrong in the reading itself, for the page to report, or null.
		*/
		async function readSettled(job, reader, options) {
			try {
				let lines = job.lines;
				if (job.fromRecord) {
					const log = await reader.log(job.jobId);
					if (!reader.current()) return null;
					lines = log.lines;
					reader.keepLines(job.name, log.lines);
				}
				if (!job.interrupted || job.verdict !== null) return null;
				const asked = async (config) => {
					try {
						return deployVerdict({
							lines,
							hadService: job.hadService
						}, await reader.test(config), options.local);
					} catch (error) {
						return {
							kind: "unknown",
							detail: describeError(error)
						};
					}
				};
				const verdict = lines.some((line) => line.startsWith(READY)) ? {
					kind: "deployed",
					version: ""
				} : options.config === void 0 ? {
					kind: "unknown",
					detail: ""
				} : await asked(options.config);
				if (reader.current()) reader.say(job.name, verdict);
				return null;
			} catch (error) {
				return error;
			}
		}
		// src/client/hooks.ts
		/** The current snapshot of a store (the panel's memory, the runs), re-rendered whenever it changes. */
		function useStore(store) {
			return (0, react.useSyncExternalStore)(store.subscribe, store.get, store.get);
		}
		/**
		* Keys of a `role="tablist"`: the arrow keys and Home / End move between the tabs, and Enter or
		* Space activates the tab that has the focus. A tab that has to load something is thus never
		* opened by merely moving past it.
		*/
		function tabListKeys(event, activate) {
			const tabs = [...event.currentTarget.querySelectorAll("[role=\"tab\"]")];
			const current = tabs.findIndex((tab) => tab === event.target);
			if (current < 0 || tabs.length === 0) return;
			const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : event.key === "Home" ? -current : event.key === "End" ? tabs.length - 1 - current : 0;
			if (step !== 0) {
				event.preventDefault();
				tabs[(current + step) % tabs.length]?.focus();
				return;
			}
			if (event.key === "Enter" || event.key === " ") {
				event.preventDefault();
				activate(current);
			}
		}
		/**
		* Keys of a menu of further actions (a `<details>` with button items): Escape closes it and
		* puts the focus back on what opened it.
		*/
		function menuKeys(event) {
			if (event.key !== "Escape") return;
			event.stopPropagation();
			event.currentTarget.open = false;
			event.currentTarget.querySelector("summary")?.focus();
		}
		/**
		* Where the left edge of a menu of further actions goes, in pixels from the left edge of its ⋯:
		* under the ⋯'s right edge, as far as that keeps the menu inside the panel, and never closer to
		* either edge of the panel than `margin`. A menu hung from the ⋯ alone would hang past the panel
		* wherever the ⋯ does not sit at the far right of its row (a row of few buttons, a narrow panel).
		*/
		function menuOffset(button, panel, menuWidth, margin = 12) {
			const least = panel.left + margin;
			const most = Math.max(least, panel.right - margin - menuWidth);
			return Math.min(Math.max(button.right - menuWidth, least), most) - button.left;
		}
		/** Places a menu of further actions (`<details>` with its items marked `data-menu-items`) once it is open: see `menuOffset`. */
		function placeMenu(details) {
			const items = details.querySelector("[data-menu-items]");
			const panel = details.closest("[data-testid=\"era-panel\"]");
			if (!details.open || items === null || panel === null) return;
			items.style.left = `${menuOffset(details.getBoundingClientRect(), panel.getBoundingClientRect(), items.offsetWidth)}px`;
			items.style.right = "auto";
		}
		/**
		* What scrolls when the page is scrolled past `of`: the nearest ancestor that scrolls (the host's
		* panel, the window), to be put back where it was.
		*/
		function scrollingParent(of) {
			for (let node = of?.parentElement ?? null; node !== null; node = node.parentElement) if (node.scrollHeight > node.clientHeight && /auto|scroll/.test(getComputedStyle(node).overflowY)) return node;
			return globalThis.document?.scrollingElement instanceof HTMLElement ? globalThis.document.scrollingElement : null;
		}
		/** Calls `poll` at once and then every `everyMs`, while `active`. */
		function usePolling(poll, everyMs, active) {
			(0, react.useEffect)(() => {
				if (!active) return;
				poll();
				const timer = setInterval(() => void poll(), everyMs);
				return () => clearInterval(timer);
			}, [
				poll,
				everyMs,
				active
			]);
		}
		/** Writes `text` to the clipboard; false when the browser would not let it. */
		async function copyText(text) {
			try {
				await globalThis.navigator?.clipboard?.writeText(text);
				return true;
			} catch {
				return false;
			}
		}
		// src/client/components/DeployWatcher.tsx
		/**
		* Reads the log of every deploy the panel knows to be going, whichever page is shown. The job
		* itself lives in the host; this keeps what was read of it in the panel's memory, so leaving the
		* servers page and coming back finds the deploy still going (and nobody starts a second one).
		*
		* A deploy the host remembers from before a restart of its own is not going any more: the process
		* that ran it is gone. Its log is read once; and when the record says it was cut short, the server
		* is asked what is true there now — which service answers, if any. Nothing is assumed from the
		* record alone: a server that cannot be asked leaves the question open. Each is read on its own
		* (deployread.ts): what was asked for is kept only while it is still waited for.
		*/
		function DeployWatcher({ api, memory, reload, report, settings, targets }) {
			const { deploys } = useStore(memory);
			const active = Object.values(deploys).filter((job) => !job.done);
			const signature = active.map((job) => `${job.name}\n${job.jobId}`).join("|");
			const cursors = (0, react.useRef)(/* @__PURE__ */ new Map());
			(0, react.useEffect)(() => {
				if (signature === "") return;
				let stopped = false;
				const timer = setInterval(() => {
					for (const job of active) {
						const since = cursors.current.get(job.jobId) ?? 0;
						api.jobLog(job.jobId, since).then((log) => {
							if (stopped) return;
							cursors.current.set(job.jobId, log.until);
							const lines = memory.get().deploys[job.name]?.lines ?? [];
							memory.patchDeploy(job.name, {
								lines: [...lines, ...log.lines],
								done: log.done,
								ok: log.ok
							});
							if (log.done) reload().catch(() => void 0);
						}).catch((error) => {
							if (stopped) return;
							stopped = true;
							clearInterval(timer);
							report(error);
						});
					}
				}, 1e3);
				return () => {
					stopped = true;
					clearInterval(timer);
				};
			}, [
				signature,
				api,
				memory,
				reload,
				report
			]);
			const settled = Object.values(deploys).filter((job) => job.done && (job.fromRecord || job.interrupted && job.verdict === null));
			const keyOf = (job) => `${job.jobId}\n${job.verdict === null ? job.checks : "said"}`;
			const settledSignature = `${settings === null ? "no-settings" : "settings"}|${settled.map(keyOf).join("|")}`;
			const read = (0, react.useRef)(/* @__PURE__ */ new Set());
			(0, react.useEffect)(() => {
				if (settings === null) return;
				const own = targets.find((target) => target.kind === "local" && target.health)?.health ?? null;
				const local = own === null ? null : {
					version: own.version,
					capabilities: own.capabilities
				};
				for (const job of settled) {
					const key = keyOf(job);
					if (read.current.has(key)) continue;
					read.current.add(key);
					readSettled(job, {
						log: (jobId) => api.jobLog(jobId, 0),
						test: (config) => api.testTarget(config),
						keepLines: (name, lines) => {
							memory.patchDeploy(name, {
								lines: [...lines],
								fromRecord: false
							});
						},
						say: (name, verdict) => memory.setDeployVerdict(name, verdict),
						current: () => waitingFor(job, memory.get().deploys[job.name])
					}, {
						config: settings.targets.find((item) => item.name === job.name),
						local
					}).then((error) => {
						if (error !== null) report(error);
					});
				}
			}, [
				settledSignature,
				api,
				memory,
				report,
				settings,
				targets
			]);
			return null;
		}
		// src/client/components/PageBoundary.tsx
		/**
		* Keeps a page's own failure to that page. The panel is one of several slots in the host's main
		* area: an error nobody catches there is allowed to unmount the whole area, chat included. Here
		* the navigation stays, the other pages stay, and this one says what went wrong and offers to
		* open again.
		*/
		var PageBoundary = class extends react.Component {
			state = { failed: null };
			static getDerivedStateFromError(error) {
				return { failed: describeError(error) };
			}
			componentDidCatch(error, info) {
				console.error("[era] a page failed to render", error, info.componentStack);
			}
			componentDidUpdate(previous) {
				if (previous.resetKey !== this.props.resetKey && this.state.failed !== null) this.setState({ failed: null });
			}
			render() {
				const failed = this.state.failed;
				if (failed === null) return this.props.children;
				const { t } = this.props;
				return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: EraPanel_module_css_default.pageCrash,
					role: "alert",
					"data-testid": "era-page-crashed",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h1", { children: t("crashedTitle") }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: EraPanel_module_css_default.muted,
							children: t("crashedBody")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
							className: EraPanel_module_css_default.pre,
							children: failed
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.row,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
								onClick: () => {
									this.props.onLeave();
									this.setState({ failed: null });
								},
								children: t("crashedBack")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: EraPanel_module_css_default.button,
								onClick: () => this.setState({ failed: null }),
								children: t("crashedRetry")
							})]
						})
					]
				});
			}
		};
		// src/client/filecheck.ts
		/** Whether the picker may hand an entry back in a mode: a file in file mode, a folder in folder mode. */
		const canChoose = (mode, entry) => mode === "file" ? entry.kind === "file" : entry.kind === "dir";
		/** The file a selection names, when it names a listed file: the only thing file mode may confirm. */
		function chosenFile(listing, selected) {
			if (listing === null || selected === null) return null;
			return listing.entries.find((entry) => entry.path === selected && entry.kind === "file") ?? null;
		}
		/** The folder a path is in, and the name it has there; null for a root or a bare name. */
		function splitPath(path) {
			const trimmed = path.trim().replace(/[\\/]+$/, "");
			const cut = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
			if (cut <= 0 || cut === trimmed.length - 1) return null;
			const folder = trimmed.slice(0, cut);
			return {
				parent: /^[A-Za-z]:$/.test(folder) ? `${folder}\\` : folder,
				name: trimmed.slice(cut + 1)
			};
		}
		/** Whether two spellings name the same place: separators and a trailing slash are style, and on
		* Windows so is case. */
		function samePlace(a, b, windows) {
			const fold = (path) => path.trim().replace(/[\\/]+$/, "").replace(/\\/g, "/");
			const left = fold(a);
			const right = fold(b);
			return windows ? left.toLowerCase() === right.toLowerCase() : left === right;
		}
		/** The entry of a listing that one of `paths` names, compared the way the listing's machine spells paths. */
		function findEntry(listing, paths) {
			const windows = /^[A-Za-z]:[\\/]/.test(listing.path);
			return listing.entries.find((entry) => paths.some((path) => samePlace(path, entry.path, windows)));
		}
		/**
		* Asks the machine for each typed file path, listing each folder once. Inputs that hold nothing
		* are not checked (the entry's own rule about a missing value applies to them).
		*/
		async function checkFiles(inputs, values, list) {
			const typed = inputs.filter((input) => {
				const value = values[input.id];
				return input.type === "file" && typeof value === "string" && value.trim() !== "";
			});
			const listeds = /* @__PURE__ */ new Map();
			const listed = (folder) => {
				const asked = listeds.get(folder);
				if (asked !== void 0) return asked;
				const fresh = list(folder);
				listeds.set(folder, fresh);
				return fresh;
			};
			return Promise.all(typed.map(async (input) => {
				const value = values[input.id];
				const check = {
					id: input.id,
					value,
					problem: null,
					detail: null
				};
				const parts = splitPath(value);
				if (parts === null) return check;
				try {
					const listing = await listed(parts.parent);
					const found = findEntry(listing, [value, `${listing.path.replace(/[\\/]+$/, "")}/${parts.name}`]);
					if (found === void 0) check.problem = listing.truncated ? "too-many" : "missing";
					else if (found.kind !== "file") check.problem = "not-a-file";
				} catch (error) {
					check.problem = "unreadable";
					check.detail = error instanceof Error ? error.message : String(error);
				}
				return check;
			}));
		}
		/** What a failed check says under the field, naming the machine the file has to be on. */
		function fileProblemText(check, t, machine) {
			switch (check.problem) {
				case "missing": return t("fileNotOnMachine", { name: machine });
				case "not-a-file": return t("fileIsFolder");
				case "unreadable": return t("filePlaceUnreadable", {
					name: machine,
					detail: check.detail ?? ""
				});
				case "too-many": return t("fileTooMany", { name: machine });
				default: return null;
			}
		}
		// src/client/components/Dialog.tsx
		const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex=\"-1\"])";
		/**
		* A modal dialog: focus moves into it and stays there, Escape and the backdrop close it, and
		* when it closes focus goes back to whatever opened it.
		*/
		function Dialog({ title, onClose, children, footer, testId }) {
			const titleId = (0, react.useId)();
			const body = (0, react.useRef)(null);
			(0, react.useEffect)(() => {
				const opener = globalThis.document?.activeElement instanceof HTMLElement ? globalThis.document.activeElement : null;
				const first = body.current?.querySelector(FOCUSABLE);
				(body.current?.querySelector("[data-autofocus]") ?? first)?.focus();
				return () => {
					if (opener !== null && opener.isConnected) opener.focus();
				};
			}, []);
			const onKeyDown = (event) => {
				if (event.key === "Escape") {
					event.stopPropagation();
					onClose();
					return;
				}
				if (event.key !== "Tab" || body.current === null) return;
				const focusable = [...body.current.querySelectorAll(FOCUSABLE)].filter((element) => element.offsetParent !== null);
				if (focusable.length === 0) return;
				const first = focusable[0];
				const last = focusable[focusable.length - 1];
				if (event.shiftKey && globalThis.document.activeElement === first) {
					event.preventDefault();
					last.focus();
				} else if (!event.shiftKey && globalThis.document.activeElement === last) {
					event.preventDefault();
					first.focus();
				}
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: EraPanel_module_css_default.modalOverlay,
				role: "presentation",
				onMouseDown: (event) => {
					if (event.target === event.currentTarget) onClose();
				},
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					ref: body,
					className: EraPanel_module_css_default.dialog,
					role: "dialog",
					"aria-modal": "true",
					"aria-labelledby": titleId,
					onKeyDown,
					"data-testid": testId,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: EraPanel_module_css_default.dialogHeader,
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
								id: titleId,
								children: title
							})
						}),
						children !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: EraPanel_module_css_default.dialogBody,
							children
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: EraPanel_module_css_default.dialogFooter,
							children: footer
						})
					]
				})
			});
		}
		/**
		* Asks before something that cannot be taken back. It says what will happen, to what and where;
		* the button that changes nothing is focused first, so Escape and Enter both leave things as
		* they are.
		*/
		function ConfirmDialog({ title, what, confirmLabel, cancelLabel, onConfirm, onCancel, testId }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Dialog, {
				title,
				onClose: onCancel,
				testId,
				footer: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
					type: "button",
					className: EraPanel_module_css_default.button,
					"data-autofocus": true,
					onClick: onCancel,
					children: cancelLabel
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
					type: "button",
					className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonDangerSolid}`,
					onClick: onConfirm,
					"data-testid": testId === void 0 ? void 0 : `${testId}-confirm`,
					children: confirmLabel
				})] }),
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					className: EraPanel_module_css_default.confirmWhat,
					children: what
				})
			});
		}
		// src/client/components/PathPicker.tsx
		/**
		* The file and folder picker: one dialog for every path field of the dashboard.
		*
		* A field asks `pickPath({ title, mode, target, start })` and receives the chosen path or null.
		* The dialog is bound to one machine — the one the path will be used on — and says so in its
		* title. The folders come from the host route `fs.list`: through the ERA service of an online
		* server, over ssh for a server without the service yet, or from this machine when no server is
		* named.
		*
		* File mode lets a file be chosen and nothing else: a folder can be entered, never confirmed.
		* A path picked here belongs to the machine it was picked on by construction; a path typed by
		* hand is checked where it is used (see filecheck.ts).
		*/
		const PathPickerContext = (0, react.createContext)(() => Promise.resolve(null));
		/** The dialog opener every page uses. */
		function usePathPicker() {
			return (0, react.useContext)(PathPickerContext);
		}
		/** Renders the dialog; put it once around the pages (the shell does). */
		function PathPickerProvider({ api, t, children }) {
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
					onClose: close
				})]
			});
		}
		/** What a path field calls the machine a path belongs to. */
		function ownerName(target, t) {
			if (target === void 0 || target.draft?.kind === "local") return t("pickerThisMachine");
			return target.draft !== void 0 ? t("pickerDraftServer") : target.name ?? t("pickerThisMachine");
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
		function PathPickerDialog({ api, t, request, onClose }) {
			const draft = request.target?.draft;
			const targetName = request.target?.name;
			const owner = ownerName(request.target, t);
			const fileMode = request.mode === "file";
			const [listing, setListing] = (0, react.useState)(null);
			const [pathInput, setPathInput] = (0, react.useState)(request.start ?? "~");
			const [selected, setSelected] = (0, react.useState)(null);
			const [filter, setFilter] = (0, react.useState)("");
			const [error, setError] = (0, react.useState)(null);
			const [loading, setLoading] = (0, react.useState)(false);
			const [newName, setNewName] = (0, react.useState)("");
			const rows = (0, react.useRef)(null);
			/** Lists a folder on the machine; what it answered, or null when it could not be read. */
			const load = (0, react.useCallback)(async (path) => {
				setLoading(true);
				setError(null);
				try {
					const result = await api.fsList({
						...draft !== void 0 ? { draft } : { target: targetName },
						path,
						files: fileMode
					});
					setListing(result);
					setPathInput(result.path);
					setSelected(null);
					return result;
				} catch (err) {
					setError(describeError(err));
					return null;
				} finally {
					setLoading(false);
				}
			}, [
				api,
				draft,
				targetName,
				fileMode
			]);
			(0, react.useEffect)(() => {
				const wanted = request.select;
				load(request.start ?? "~").then((stood) => {
					const hit = stood === null || wanted === void 0 ? void 0 : findEntry(stood, [wanted]);
					if (hit !== void 0 && hit.kind === "file") setSelected(hit.path);
				});
			}, []);
			const enter = (entry) => {
				if (entry === null || entry.kind !== "dir") return;
				load(entry.path);
			};
			const confirm = () => {
				if (fileMode) {
					const file = chosenFile(listing, selected);
					if (file !== null) onClose(file.path);
					return;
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
					const made = await api.fsMkdir({
						...draft !== void 0 ? { draft } : { target: targetName },
						path: joinPath(listing.path, name)
					});
					setNewName("");
					await load(made.path);
				} catch (err) {
					setError(describeError(err));
				}
			};
			const walk = (event, index) => {
				const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : event.key === "Home" ? -index : event.key === "End" ? shown.length - 1 - index : 0;
				if (step === 0) return;
				event.preventDefault();
				(rows.current?.querySelectorAll("[role=\"option\"]:not([tabindex=\"-1\"])")[(index + step + shown.length) % shown.length])?.focus();
			};
			const crumbs = crumbsOf(listing?.path ?? pathInput);
			const sep = crumbs.separator;
			const current = selected ?? listing?.path ?? pathInput;
			const canConfirm = fileMode ? chosenFile(listing, selected) !== null : listing !== null;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Dialog, {
				title: `${request.title} · ${owner}`,
				onClose: () => onClose(null),
				testId: "era-path-picker",
				footer: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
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
						onClick: confirm,
						disabled: !canConfirm,
						"data-testid": "era-picker-choose",
						children: t("pickerChoose")
					})
				] }),
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: `${EraPanel_module_css_default.muted} ${EraPanel_module_css_default.tiny}`,
						children: fileMode ? t("pickerFileOn", { name: owner }) : t("pickerFolderOn", { name: owner })
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.toolbar,
						children: [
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
						type: "search",
						value: filter,
						onChange: (event) => setFilter(event.target.value),
						placeholder: t("pickerFilter"),
						"aria-label": t("pickerFilter")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.dialogList,
						ref: rows,
						role: "listbox",
						"aria-label": request.title,
						children: [
							loading && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: EraPanel_module_css_default.muted,
								role: "status",
								children: t("loading")
							}),
							!loading && error !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: EraPanel_module_css_default.errorText,
								role: "alert",
								children: error
							}),
							!loading && error === null && shown.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: EraPanel_module_css_default.muted,
								children: fileMode ? t("pickerNoFiles") : t("pickerEmpty")
							}),
							shown.map((entry, index) => {
								const pickable = canChoose(request.mode, entry);
								return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									role: "option",
									"aria-selected": selected === entry.path,
									className: `${EraPanel_module_css_default.pickerRow} ${selected === entry.path ? EraPanel_module_css_default.pickerRowSelected : ""} ${entry.kind === "dir" ? "" : EraPanel_module_css_default.pickerFile}`,
									onClick: () => {
										if (fileMode && entry.kind === "dir") enter(entry);
										else if (pickable) setSelected(entry.path);
									},
									onDoubleClick: () => fileMode && entry.kind === "file" ? onClose(entry.path) : enter(entry),
									onKeyDown: (event) => {
										if (event.key === "Enter" || event.key === " ") {
											event.preventDefault();
											if (fileMode && entry.kind === "dir") enter(entry);
											else if (pickable) setSelected(entry.path);
										} else walk(event, index);
									},
									tabIndex: pickable ? 0 : -1,
									title: fileMode && entry.kind === "dir" ? t("pickerEnterFolder") : entry.path,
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
					!fileMode && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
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
					})
				]
			});
		}
		// src/client/draft.ts
		function draftKey(target, project, version) {
			return JSON.stringify([
				target,
				project,
				version
			]);
		}
		function newDraft(target, project, version, now = Date.now()) {
			return {
				target,
				project,
				version,
				values: {},
				label: "",
				iterations: "",
				origin: null,
				updatedAt: now
			};
		}
		/** The inputs that name a place on the machine: a path picked on one machine means nothing on another. */
		function machineBoundInputs(entry) {
			return new Set(entry.inputs.filter((input) => input.type === "file").map((input) => input.id));
		}
		/**
		* The draft for the same project on another machine: what the user typed is kept (a question is
		* the same question everywhere), a file is not — it has to be picked again there. An input the
		* project does not have on that machine is dropped.
		*/
		function carryToTarget(draft, entry) {
			if (entry === null) return {};
			const bound = machineBoundInputs(entry);
			const values = {};
			for (const input of entry.inputs) {
				if (bound.has(input.id) || input.origin === "service") continue;
				const value = draft.values[input.id];
				if (value !== void 0) values[input.id] = value;
			}
			return values;
		}
		// src/client/registration.ts
		const emptyInput = () => ({
			id: "",
			label: "",
			help: "",
			type: "text",
			channel: "argv",
			flag: "",
			target: "",
			required: false,
			default: "",
			choices: ""
		});
		const emptyMetric = () => ({
			id: "",
			label: "",
			direction: "max",
			unit: "",
			file: "",
			pointer: "",
			aggregate: ""
		});
		function emptyRegistration(target) {
			return {
				target,
				entryId: "",
				title: "",
				summary: "",
				sourceLabel: "",
				root: "",
				startFile: "",
				runner: "service-python",
				runnerPath: "",
				args: "",
				cwd: ".",
				versionFiles: "",
				prompt: "none",
				promptInput: "",
				inputs: [],
				outputs: "run",
				outFlag: "--out",
				outputsRoot: "run://results",
				successCode: "0",
				successFiles: "",
				metrics: [],
				credential: "none",
				credentialName: "",
				credentialLabel: "",
				modules: "",
				envs: ""
			};
		}
		/** The paths of a draft that belong to the machine it is on: another machine means other paths. */
		function withTarget(draft, target) {
			if (draft.target === target) return draft;
			return {
				...draft,
				target,
				root: "",
				startFile: "",
				runnerPath: draft.runner === "own-python" ? "" : draft.runnerPath
			};
		}
		const ENTRY_ID = /^[a-z0-9][a-z0-9.-]{0,79}$/;
		const INPUT_ID = /^[a-z][a-z0-9_]{0,39}$/;
		const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/;
		const lines = (text) => text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== "");
		/** Names separated by commas (Chinese or ASCII), semicolons or spaces. */
		const names = (text) => text.split(/[,，;；\s]+/).map((name) => name.trim()).filter((name) => name !== "");
		/**
		* `path` written relative to `root`, with `/` between its folders; null when it is not inside
		* `root`. On a Windows machine two spellings of one folder differ in case and separators.
		*/
		function relativeInside(root, path) {
			const windows = /[\\/]/.test(root.trim()) && !root.trim().startsWith("/");
			const parts = (value) => {
				const found = value.trim().split(/[\\/]/).filter((part) => part !== "" && part !== ".");
				return found.includes("..") ? null : found;
			};
			const base = parts(root);
			const inner = parts(path);
			if (base === null || inner === null) return null;
			const same = (a, b) => windows ? a.toLowerCase() === b.toLowerCase() : a === b;
			if (base.length === 0 || inner.length <= base.length || !base.every((part, index) => same(part, inner[index] ?? ""))) return null;
			return inner.slice(base.length).join("/");
		}
		/** Why a name is not a clean relative path (the folders of a project, as the service takes them), or undefined. */
		function cleanProblem(value) {
			if (value === "") return "empty";
			const slash = value.replace(/\\/g, "/");
			if (slash.startsWith("/") || /^[A-Za-z]:/.test(slash) || slash.includes(":")) return "outside";
			if (slash.split("/").some((part) => part === "" || part === "." || part === "..")) return "outside";
		}
		/** The folder an entry runs in, as the machine spells it: the project folder and the working folder inside it. */
		function workingFolder(root, cwd) {
			const here = cwd.trim();
			if (here === "" || here === ".") return root;
			if (/^(\$\{|\/|[A-Za-z]:[\\/])/.test(here)) return here;
			const separator = root.includes("\\") && !root.includes("/") ? "\\" : "/";
			return `${root.replace(/[\\/]+$/, "")}${separator}${here.replace(/[\\/]+$/, "")}`;
		}
		/** The files whose digests make up the entry's version: the start file and the ones named. */
		function versionFiles(draft) {
			const start = relativeInside(draft.root, draft.startFile);
			return [.../* @__PURE__ */ new Set([...start === null ? [] : [start], ...lines(draft.versionFiles).map((line) => line.replace(/\\/g, "/"))])];
		}
		const runnerOf = (draft) => {
			if (draft.runner === "service-python") return "${python}";
			return draft.runner === "command" ? draft.runnerPath.trim() : draft.runnerPath.trim().replace(/\\/g, "/");
		};
		/** The descriptor the form builds, as the service will judge and save it. */
		function toDescriptor(draft) {
			const start = relativeInside(draft.root, draft.startFile);
			const inputs = draft.inputs.map((input) => {
				const spec = {
					id: input.id.trim(),
					type: input.type,
					label: input.label.trim(),
					help: input.help.trim(),
					channel: input.channel
				};
				const flag = input.flag.trim();
				if (flag !== "" && input.channel !== "stdin") spec.flag = flag;
				if (input.channel === "file") spec.target = input.target.trim();
				if (input.required) spec.required = true;
				const fallback = input.default.trim();
				if (fallback !== "") spec.default = input.type === "flag" ? true : (input.type === "int" || input.type === "number") && Number.isFinite(Number(fallback)) ? Number(fallback) : fallback;
				if (input.type === "choice") spec.choices = lines(input.choices);
				return spec;
			});
			if (draft.outputs === "run" && draft.outFlag.trim() !== "") inputs.push({
				id: "out",
				type: "text",
				flag: draft.outFlag.trim(),
				origin: "service",
				service_value: "output_dir"
			});
			const carrier = draft.prompt === "input" ? draft.inputs.find((input) => input.id.trim() === draft.promptInput.trim()) : void 0;
			const descriptor = {
				schema_version: 1,
				entry_id: draft.entryId.trim(),
				title: draft.title.trim(),
				summary: draft.summary.trim(),
				kind: "script",
				source: {
					kind: "project",
					label: draft.sourceLabel.trim()
				},
				root: draft.root.trim(),
				launch: {
					command: [
						runnerOf(draft),
						...start === null ? [] : [start],
						...lines(draft.args)
					],
					cwd: draft.cwd.trim() === "" ? "." : draft.cwd.trim(),
					workspace: "inplace"
				},
				inputs,
				prompt: carrier === void 0 ? { channel: draft.prompt === "input" ? "none" : draft.prompt } : {
					channel: carrier.channel,
					input: carrier.id.trim()
				},
				outputs: { root: draft.outputs === "run" ? "run://results" : draft.outputsRoot.trim() },
				success: {
					exit_code: Number(draft.successCode.trim() || 0),
					files: lines(draft.successFiles)
				},
				artifacts: []
			};
			const dependencies = names(draft.modules).map((name) => ({
				kind: "python_module",
				label: name,
				name
			}));
			const envs = names(draft.envs);
			for (const name of envs) dependencies.push({
				kind: "env",
				label: name,
				name
			});
			const secret = draft.credentialName.trim();
			if (draft.credential === "env" && secret !== "" && !envs.includes(secret)) dependencies.push({
				kind: "env",
				label: draft.credentialLabel.trim() || secret,
				name: secret
			});
			if (dependencies.length > 0) descriptor.dependencies = dependencies;
			if (draft.credential !== "none" && secret !== "") descriptor.credential = {
				kind: draft.credential,
				label: draft.credentialLabel.trim(),
				...draft.credential === "env" ? { name: secret } : { path: secret }
			};
			const metrics = draft.metrics.filter((metric) => metric.id.trim() !== "" || metric.file.trim() !== "");
			if (metrics.length > 0) descriptor.metrics = metrics.map((metric) => ({
				id: metric.id.trim(),
				label: metric.label.trim(),
				direction: metric.direction,
				unit: metric.unit.trim(),
				source: {
					file: metric.file.trim(),
					pointer: metric.pointer.trim(),
					...metric.aggregate === "" ? {} : { aggregate: metric.aggregate }
				}
			}));
			return descriptor;
		}
		/** What is sent for a check or a save: the descriptor and the files whose digests become its version. */
		function registrationBody(draft, replace = false) {
			return {
				descriptor: toDescriptor(draft),
				files: versionFiles(draft),
				...replace ? { replace: true } : {}
			};
		}
		/** What the form filled in, as one text: changed when anything the machine is asked about changed. */
		const draftStamp = (draft) => JSON.stringify(registrationBody(draft));
		/** What keeps the form from going on, as `step:key` (an input's as `3:inputs.2.flag`), in the order the user meets it. */
		function problems$1(draft) {
			const found = [];
			const root = draft.root.trim();
			const absolute = /^(\/|[A-Za-z]:[\\/])/.test(root);
			if (draft.title.trim() === "") found.push("2:title");
			if (!ENTRY_ID.test(draft.entryId.trim())) found.push("2:entryId");
			if (root === "") found.push("2:root");
			else if (!absolute) found.push("2:rootAbsolute");
			if (draft.startFile.trim() === "") found.push("2:startFile");
			else if (absolute && relativeInside(root, draft.startFile) === null) found.push("2:startFileInside");
			if (draft.runner !== "service-python" && draft.runnerPath.trim() === "") found.push("2:runner");
			if (draft.runner === "command" && /\s/.test(draft.runnerPath.trim())) found.push("2:commandName");
			const cwd = draft.cwd.trim();
			if (cwd !== "" && cwd !== "." && cleanProblem(cwd.replace(/\\/g, "/")) !== void 0) found.push("2:cwd");
			if (lines(draft.versionFiles).some((line) => cleanProblem(line.replace(/\\/g, "/")) !== void 0)) found.push("2:versionFiles");
			const ids = /* @__PURE__ */ new Set();
			let stdin = 0;
			draft.inputs.forEach((input, index) => {
				const at = `3:inputs.${index}`;
				const id = input.id.trim();
				if (!INPUT_ID.test(id) || ids.has(id)) found.push(`${at}.id`);
				ids.add(id);
				if ((input.type === "file" || input.type === "flag") && input.channel !== "argv") found.push(`${at}.channel`);
				const flag = input.flag.trim();
				if ((input.channel === "argv" || input.type === "flag") && flag === "") found.push(`${at}.flag`);
				if (flag !== "" && /\s/.test(flag)) found.push(`${at}.flag`);
				if (input.type === "choice" && lines(input.choices).length === 0) found.push(`${at}.choices`);
				if (input.channel === "file" && cleanProblem(input.target.trim().replace(/\\/g, "/")) !== void 0) found.push(`${at}.target`);
				stdin += input.channel === "stdin" ? 1 : 0;
			});
			if (stdin > 1) found.push("3:inputs");
			if (draft.outputs === "run" && draft.outFlag.trim() !== "" && ids.has("out")) found.push("3:outFlag");
			if (draft.outputs === "run" && /\s/.test(draft.outFlag.trim())) found.push("3:outFlag");
			const carrier = draft.promptInput.trim();
			if (draft.prompt === "input" && (carrier === "" || !draft.inputs.some((input) => input.id.trim() === carrier))) found.push("3:promptInput");
			if (draft.outputs === "own" && !/^(\$\{|\/|[A-Za-z]:[\\/])/.test(draft.outputsRoot.trim())) found.push("3:outputsRoot");
			if (!/^-?\d+$/.test(draft.successCode.trim())) found.push("3:successCode");
			if (lines(draft.successFiles).some((line) => cleanProblem(line.replace(/\\/g, "/")) !== void 0)) found.push("3:successFiles");
			const metricIds = /* @__PURE__ */ new Set();
			draft.metrics.forEach((metric, index) => {
				if (!INPUT_ID.test(metric.id.trim()) || metricIds.has(metric.id.trim()) || metric.file.trim() === "") found.push(`3:metrics.${index}`);
				metricIds.add(metric.id.trim());
			});
			if (draft.credential === "env" && !ENV_NAME.test(secretName(draft))) found.push("3:credentialName");
			if (draft.credential === "file" && !/^(\$\{|\/|[A-Za-z]:[\\/]|~)/.test(secretName(draft))) found.push("3:credentialName");
			if (names(draft.envs).some((name) => !ENV_NAME.test(name))) found.push("3:envs");
			return found;
		}
		const secretName = (draft) => draft.credentialName.trim();
		/** The id of the field a problem is about, so that it is focused and fixed where it is. */
		const fieldId$1 = (problem) => `era-reg-${problem.replace(/:/g, "-")}`;
		/**
		* The step a field of the service's word leads back to. The service names a field of the
		* descriptor (`inputs.2.flag`, `launch.cwd`, `root`); the form opens on the step that asks for it.
		*/
		function stepOfField(field) {
			const head = field.split(/[.[\]]/)[0] ?? "";
			if ([
				"entry",
				"entry_id",
				"title",
				"summary",
				"kind",
				"schema_version",
				"root",
				"launch",
				"source",
				"files",
				"env",
				"manual"
			].includes(head)) return 2;
			return 3;
		}
		/** What a machine's service says of registering a project from the dashboard. */
		function registrationSupport(machine, needsUpgrade) {
			if (machine === null || machine === void 0) return "unknown";
			const capabilities = machine.health?.capabilities;
			if (capabilities === void 0) return needsUpgrade ? "no" : "unknown";
			return capabilities.includes("entry-registration") ? "yes" : "no";
		}
		/** Whether a check said the draft can be saved as it is: nothing wrong, and nothing in its place that was not agreed to. */
		function canSave(view, replace) {
			if (view === null || view.problems.length > 0 || view.descriptor === null) return false;
			return view.existing === null || replace;
		}
		/** The service's word about a preview, in the order the form shows it: what stops it first, then what it would be. */
		function previewProblems(view) {
			if (view === null) return [];
			return view.problems.map((problem) => ({
				step: stepOfField(problem.field),
				field: problem.field,
				message: problem.message
			}));
		}
		// src/client/memory.ts
		var PanelMemory = class {
			state;
			listeners = /* @__PURE__ */ new Set();
			constructor() {
				this.state = {
					tab: preference.tab(),
					compose: null,
					drafts: {},
					filter: {
						status: "all",
						target: "all",
						query: ""
					},
					pane: "list",
					onboarding: preference.onboarding(),
					followLog: preference.followLog(),
					deploys: {},
					serverIntent: null,
					useAfterSave: false,
					composerUi: {
						focus: null,
						expanded: {}
					},
					composerLast: null,
					projectsMachine: null,
					focusProject: null,
					registration: null,
					syncReports: {}
				};
			}
			/** The machines whose deploys the panel knows first-hand: the host's record is not asked about them again. */
			adopted = /* @__PURE__ */ new Set();
			get = () => this.state;
			subscribe = (listener) => {
				this.listeners.add(listener);
				return () => {
					this.listeners.delete(listener);
				};
			};
			set(patch) {
				this.state = {
					...this.state,
					...patch
				};
				for (const listener of [...this.listeners]) listener();
			}
			openTab(tab) {
				preference.saveTab(tab);
				this.set({
					tab,
					serverIntent: tab === "servers" ? this.state.serverIntent : null
				});
			}
			openCompose(request = {}) {
				this.openTab("experiments");
				this.set({
					compose: request,
					pane: "list"
				});
			}
			/** Changes how the open new-experiment page starts (the machine or the project picked on it). */
			patchCompose(patch) {
				if (this.state.compose !== null) this.set({ compose: {
					...this.state.compose,
					...patch
				} });
			}
			setComposerLast(last) {
				this.set({ composerLast: last });
			}
			setProjectsMachine(name) {
				this.set({ projectsMachine: name });
			}
			/** Asks the projects page to open with one project's conditions shown. */
			setFocusProject(entryId) {
				this.set({ focusProject: entryId });
			}
			/** The project to open on, once. */
			takeFocusProject() {
				const id = this.state.focusProject;
				if (id !== null) this.set({ focusProject: null });
				return id;
			}
			closeCompose() {
				this.set({ compose: null });
			}
			/** Asks the servers page for a new machine; once it is saved, the user goes back to what asked for it. */
			addMachine(kind) {
				this.openTab("servers");
				this.set({
					serverIntent: kind,
					useAfterSave: true
				});
			}
			machineSaved(name) {
				const { useAfterSave } = this.state;
				this.set({
					serverIntent: null,
					useAfterSave: false
				});
				if (!useAfterSave || name === null) return;
				this.openTab("experiments");
				if (this.state.compose !== null) this.set({ compose: {
					...this.state.compose,
					target: name
				} });
				else this.set({ projectsMachine: name });
			}
			putDraft(draft) {
				this.set({ drafts: {
					...this.state.drafts,
					[draftKey(draft.target, draft.project, draft.version)]: draft
				} });
			}
			/** The draft for a machine, a project and its version; null when nothing was filled in. */
			draft(target, project, version) {
				return this.state.drafts[draftKey(target, project, version)] ?? null;
			}
			dropDraft(target, project, version) {
				const key = draftKey(target, project, version);
				const { [key]: _dropped, ...drafts } = this.state.drafts;
				this.set({ drafts });
			}
			setFilter(filter) {
				this.set({ filter });
			}
			showPane(pane) {
				if (this.state.pane !== pane) this.set({ pane });
			}
			finishOnboarding(done) {
				preference.saveOnboarding(done ? "done" : "skipped");
				this.set({ onboarding: done ? "done" : "skipped" });
			}
			setFollowLog(value) {
				preference.saveFollowLog(value);
				this.set({ followLog: value });
			}
			setDeploy(name, deploy) {
				this.adopted.add(name);
				const { [name]: _old, ...rest } = this.state.deploys;
				this.set({ deploys: deploy === null ? rest : {
					...rest,
					[name]: {
						...deploy,
						name
					}
				} });
			}
			/**
			* Takes what the host remembers of its deploys, once for each machine. A deploy that a restart
			* of the host cut short, or that did not succeed, is shown until the user closes it — a deploy
			* that went well is not news the next day. A machine the panel deploys to itself, or whose
			* deploy the user closed, is not told of again: not of the same one, nor of an older one.
			*/
			adoptDeploys(jobs, targets) {
				const known = this.state.deploys;
				const names = new Set(targets.map((target) => target.name));
				const patch = {};
				for (const job of jobs) {
					if (!names.has(job.target) || this.adopted.has(job.target) || patch[job.target] !== void 0) continue;
					this.adopted.add(job.target);
					if (!job.interrupted && job.ok === true) continue;
					patch[job.target] = {
						name: job.target,
						jobId: job.jobId,
						lines: [],
						done: job.done,
						ok: job.ok,
						startedAt: job.startedAt,
						hadService: job.hadService,
						interrupted: job.interrupted,
						verdict: null,
						fromRecord: true,
						checks: 0
					};
				}
				for (const name of Object.keys(patch)) if (known[name] !== void 0) delete patch[name];
				if (Object.keys(patch).length > 0) this.set({ deploys: {
					...known,
					...patch
				} });
			}
			/** Asks the server what became of an interrupted deploy; said once, then kept. */
			setDeployVerdict(name, verdict) {
				this.patchDeploy(name, { verdict });
			}
			/** Asks the server again what became of a deploy that was cut short (it could not be asked before). */
			recheckDeploy(name) {
				const current = this.state.deploys[name];
				if (current === void 0) return;
				this.set({ deploys: {
					...this.state.deploys,
					[name]: {
						...current,
						verdict: null,
						checks: current.checks + 1
					}
				} });
			}
			patchDeploy(name, patch) {
				const current = this.state.deploys[name];
				if (current === void 0) return;
				this.set({ deploys: {
					...this.state.deploys,
					[name]: {
						...current,
						...patch
					}
				} });
			}
			setComposerUi(ui) {
				this.set({ composerUi: {
					...this.state.composerUi,
					...ui
				} });
			}
			/** The kind of new machine the servers page should open with, once. */
			takeServerIntent() {
				const intent = this.state.serverIntent;
				if (intent !== null) this.set({ serverIntent: null });
				return intent;
			}
			/** Opens the registration form on a machine (kept as it was left when it is open already). */
			openRegistration(target) {
				if (this.state.registration !== null) return;
				this.set({ registration: {
					draft: emptyRegistration(target),
					step: 1,
					preview: null,
					replace: false,
					saved: null
				} });
			}
			patchRegistrationForm(patch) {
				if (this.state.registration === null) return;
				this.set({ registration: {
					...this.state.registration,
					...patch
				} });
			}
			patchRegistration(draft) {
				if (this.state.registration === null) return;
				this.set({ registration: {
					draft,
					step: this.state.registration.step,
					preview: null,
					replace: false,
					saved: null
				} });
			}
			setRegistrationStep(step) {
				this.patchRegistrationForm({ step });
			}
			setRegistrationPreview(preview) {
				this.patchRegistrationForm({ preview });
			}
			setRegistrationReplace(replace) {
				this.patchRegistrationForm({ replace });
			}
			setRegistrationSaved(saved) {
				this.patchRegistrationForm({ saved });
			}
			closeRegistration() {
				this.set({ registration: null });
			}
			/** What a save of a task became on each machine, so that a failed sync stays findable. */
			setSyncReport(taskId, report) {
				const { [taskId]: _old, ...rest } = this.state.syncReports;
				this.set({ syncReports: report === null ? rest : {
					...rest,
					[taskId]: report
				} });
			}
		};
		// src/client/selection.ts
		/** The entry the first-run guide runs: the official unit tests of the search core. No model, no data. */
		const SELF_TEST = "official-futs-test";
		/** Run IDs are local to one service. Keep the pair in both the menu and saved selection. */
		function runKey(target, runId) {
			return JSON.stringify([target, runId]);
		}
		/** The two parts of a run key, or null for anything else. */
		function splitKey(key) {
			return key ? resolveRun(key, []) : null;
		}
		function resolveRun(key, runs) {
			if (!key) return null;
			if (key.startsWith("[")) {
				try {
					const pair = JSON.parse(key);
					if (Array.isArray(pair) && pair.length === 2 && pair.every((item) => typeof item === "string" && item)) return {
						target: pair[0],
						runId: pair[1]
					};
				} catch {
					return null;
				}
				return null;
			}
			const matches = runs.filter((run) => run.run_id === key);
			return matches.length === 1 ? {
				target: matches[0].target,
				runId: key
			} : null;
		}
		const ofEntry = (entry) => `entry:${entry.entry_id}`;
		const ofTask = (task) => `task:${task.id}`;
		function parseChoice(choice) {
			if (choice.startsWith("entry:")) return {
				kind: "entry",
				id: choice.slice(6)
			};
			if (choice.startsWith("task:")) return {
				kind: "task",
				id: choice.slice(5)
			};
			return null;
		}
		function defaultEntry(entries) {
			const ready = entries.filter((entry) => entry.launchable && entry.ready);
			const entry = ready.find((item) => item.entry_id !== "official-futs-test") ?? ready[0];
			return entry ? "entry:" + entry.entry_id : "";
		}
		// src/client/onboarding.ts
		/** What the host half says when the local service cannot be started for want of its launcher. */
		const NO_LAUNCHER = /找不到启动服务的程序/;
		/** How long a local service may take to come up before the user is offered a look at it. */
		const STARTUP_WINDOW_MS = 3e4;
		function selfTestState(args) {
			const { machine, catalog } = args;
			if (machine === null) return { kind: "no-machine" };
			if (NO_LAUNCHER.test(machine.detail ?? "")) return {
				kind: "no-launcher",
				detail: machine.detail ?? ""
			};
			if (!machine.online) return machine.kind === "local" && machine.detail === null ? {
				kind: "connecting",
				slow: args.waitedMs >= STARTUP_WINDOW_MS
			} : {
				kind: "offline",
				detail: machine.detail
			};
			const capabilities = machine.health?.capabilities;
			if (catalog?.needsUpgrade || capabilities !== void 0 && !capabilities.includes("entries")) return { kind: "upgrade" };
			const tree = machine.health?.upstream;
			if (tree !== void 0 && (tree.state === "missing" || tree.state === "mismatch")) return {
				kind: "source",
				state: tree.state,
				problems: tree.problems
			};
			if (tree?.state === "verifying") return {
				kind: "source",
				state: "verifying",
				problems: []
			};
			if (catalog === void 0 || catalog.entries === null) return {
				kind: "reading",
				problem: catalog?.problem ?? null
			};
			const entry = catalog.entries.find((item) => item.entry_id === SELF_TEST);
			if (entry === void 0) return { kind: "unlisted" };
			if (entry.ready) return {
				kind: "ready",
				entry
			};
			return {
				kind: "dependency",
				entry,
				missing: entry.dependencies.filter((item) => !item.ok)
			};
		}
		/** What a user can supply themselves, as opposed to what this machine simply does not have. */
		const SUPPLIABLE = /* @__PURE__ */ new Set([
			"env",
			"python_module",
			"file",
			"program"
		]);
		/** What to offer once the self-test is done, going by what this machine's projects are. */
		function afterSelfTest(entries) {
			const others = (entries ?? []).filter((entry) => entry.entry_id !== SELF_TEST);
			const ready = others.filter((entry) => entry.launchable && entry.ready);
			if (ready.length > 0) return {
				kind: "projects",
				ready
			};
			const blocked = others.filter((entry) => entry.launchable && !entry.ready);
			if (blocked.length > 0) {
				const suppliable = (entry) => entry.dependencies.find((item) => !item.ok && SUPPLIABLE.has(item.kind)) ?? null;
				const first = blocked.find((entry) => suppliable(entry) !== null) ?? blocked[0];
				return {
					kind: "conditions",
					entry: first,
					first: suppliable(first),
					count: blocked.length
				};
			}
			return {
				kind: "manual",
				manual: others.filter((entry) => !entry.launchable)
			};
		}
		/** Whether an entry is the official self-test. */
		const isSelfTestEntry = (entry) => entry.entry_id === SELF_TEST;
		/**
		* Whether the experiments page shows the first-run guide rather than the runs. Only once every
		* reachable machine was asked and there turned out to be no run at all: a machine that cannot be
		* asked is not an empty history, and someone who has runs is shown them.
		*/
		function showGuide(args) {
			return args.onboarding === null && args.historyLoaded && args.runCount === 0 && args.anyOnline && args.hasMachine;
		}
		// src/client/filesave.ts
		function fileBytes(file) {
			if (file.encoding === "utf-8") return new TextEncoder().encode(file.content);
			const binary = atob(file.content);
			const bytes = new Uint8Array(binary.length);
			for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
			return bytes;
		}
		/** A streamed body read as it arrives, held until it is whole. */
		async function collectStream(body) {
			const parts = [];
			const reader = body.getReader();
			for (;;) {
				const { done, value } = await reader.read();
				if (done) break;
				if (value !== void 0) parts.push(value);
			}
			return new Blob(parts.map((part) => part));
		}
		/** How long a download offered as a blob keeps its address: the browser needs it to start. */
		const OFFERED_FOR_MS = 6e4;
		/** Offers bytes as a file to save: a link the browser turns into a download, under the name given. */
		function offerBlob(blob, name, scope = globalThis.document, urls = URL, delay = (call, ms) => setTimeout(call, ms)) {
			const url = urls.createObjectURL(blob);
			const anchor = scope.createElement("a");
			anchor.href = url;
			anchor.download = name;
			scope.body.appendChild(anchor);
			anchor.click();
			anchor.remove();
			delay(() => urls.revokeObjectURL(url), OFFERED_FOR_MS);
			return url;
		}
		/**
		* Brings a file back whole as a stream. Where it goes is asked first, while the click that asked
		* for it still counts for something; then the file is fetched and read as it arrives. Without a
		* place to ask for (null, or a browser without the dialog) the bytes are offered as one file once
		* they are all there. False when the user changed their mind, and nothing was fetched.
		*/
		async function saveStream(name, fetchFile, open = null, offer = offerBlob) {
			const into = open === null ? null : await open(name);
			if (open !== null && into === null) return false;
			const body = (await fetchFile()).body;
			if (body === null) throw new Error("the answer holds no file");
			if (into !== null) {
				await body.pipeTo(into);
				return true;
			}
			offer(await collectStream(body), name);
			return true;
		}
		// src/client/sample.ts
		/** The official example the sample is a run of (`entries/official-california-housing.json`). */
		const SAMPLE_ENTRY_ID = "official-california-housing";
		const SAMPLE_RUN_ID = "example-california-housing";
		/** The public commit the official entries are pinned to. */
		const COMMIT = "012c2d3957a3a6a249af2bbeeae53bbbd2182558";
		/** Where the sample pretends its run folder was: `/example` is on nobody's machine. */
		const RUN_DIR = "/example/runs/example-california-housing";
		const PYTHON = "<python>";
		const WHEN = {
			created: "2026-01-15T09:30:00+00:00",
			started: "2026-01-15T09:30:02+00:00",
			finished: "2026-01-15T09:41:37+00:00"
		};
		/** The best score so far after each round of the example. Round 0 is the first program, before the search began. */
		const ROUNDS = [
			-.72136,
			-.61022,
			-.61022,
			-.55471,
			-.55471,
			-.53014,
			-.51983,
			-.51983,
			-.49627,
			-.49627,
			-.49381
		];
		const CREDENTIAL = {
			kind: "env",
			label: "Gemini API 密钥",
			name: "GEMINI_API_KEY",
			path: "",
			present: true
		};
		/** The progress file, as the official script writes it: one line, one object per round. */
		const SAMPLE_PROGRESS = `[${ROUNDS.map((score, iteration) => `{"iteration": ${iteration}, "best_score": ${score}}`).join(", ")}]`;
		const SAMPLE_LOG = "Preparing local validation split...\nEvaluating initial solution...\nInitial Score (Neg RMSE): -0.72136\nStarting Search...\n\nProgress saved to futs_progress.json\n\nBest Score: -0.49381\n";
		/** The digest of `SAMPLE_PROGRESS` (sample.test.ts checks that it is). */
		const PROGRESS_SHA = "d83c525e34dc347129848b9340655f38c13504b9f5a61a350d17a47239a49c69";
		const bytes = (text) => new TextEncoder().encode(text).length;
		/** The files of the sample whose content can be looked at, by the path the page names them by. */
		const SAMPLE_FILES = {
			"results/futs_progress.json": SAMPLE_PROGRESS,
			"upstream.log": SAMPLE_LOG
		};
		/** Whether the sample carries a file's content. */
		const hasSampleFile = (path) => Object.hasOwn(SAMPLE_FILES, path);
		/** One of the sample's files as `files.get` would answer it; null for a file the sample does not carry. */
		function sampleFile(path) {
			const content = hasSampleFile(path) ? SAMPLE_FILES[path] : void 0;
			if (content === void 0) return null;
			return {
				run_id: SAMPLE_RUN_ID,
				path,
				encoding: "utf-8",
				content,
				size_bytes: bytes(content),
				truncated: false
			};
		}
		/** The sample as "用此配置新建" takes a run: made on no machine, so the page opens on the one it would use anyway. */
		function sampleSource() {
			return {
				title: SAMPLE_ENTRY.title,
				target: "",
				at: WHEN.created,
				sample: true,
				run: SAMPLE_DETAIL
			};
		}
		/** The project as a machine lists it that has everything the example needs. */
		const SAMPLE_ENTRY = {
			entry_id: SAMPLE_ENTRY_ID,
			title: "官方回归示例 playground_s3e1.py（加州房价）",
			summary: "",
			kind: "script",
			launchable: true,
			ready: true,
			blockers: [],
			origin: "builtin",
			file: "/example/entries/official-california-housing.json",
			source: {
				kind: "official",
				commit: COMMIT,
				label: "google-research/era",
				version: COMMIT.slice(0, 12)
			},
			root: "/example/google-research/era",
			launch: {
				cwd: ".",
				command: [PYTHON, "implementation/playground_s3e1.py"],
				platforms: [
					"linux",
					"darwin",
					"windows"
				]
			},
			interpreter: PYTHON,
			inputs: [],
			prompt: {
				channel: "builtin",
				input: "",
				note: ""
			},
			credential: CREDENTIAL,
			dependencies: [],
			outputs: { root: "run://work/results" },
			artifacts: [{
				id: "progress",
				label: "逐轮进度",
				paths: ["futs_progress.json"]
			}],
			metrics: [{
				id: "best_neg_rmse",
				label: "最佳得分（负 RMSE，越大越好）",
				direction: "max",
				unit: ""
			}],
			success: {
				exit_code: 0,
				files: ["futs_progress.json"]
			},
			manual: ""
		};
		const SAMPLE_RUN = {
			run_id: SAMPLE_RUN_ID,
			task_id: SAMPLE_ENTRY_ID,
			label: "",
			state: "completed",
			created_at: WHEN.created,
			updated_at: WHEN.finished,
			iterations: null,
			candidates: null,
			best: null,
			current: null,
			baseline_value: null,
			highest: null,
			generator: "",
			error: null,
			source: "upstream",
			entry_id: SAMPLE_ENTRY_ID,
			exit_code: 0
		};
		const COMMAND = [PYTHON, "implementation/playground_s3e1.py"];
		const PROCESS = {
			pid: 0,
			create_time: 0,
			command: COMMAND,
			cwd: `${RUN_DIR}/work`,
			interpreter: PYTHON,
			started_at: WHEN.started,
			finished_at: WHEN.finished,
			exit_code: 0
		};
		const SAMPLE_DETAIL = {
			run_id: SAMPLE_RUN_ID,
			entry_id: SAMPLE_ENTRY_ID,
			entry_title: SAMPLE_ENTRY.title,
			source: SAMPLE_ENTRY.source,
			origin: "builtin",
			label: "",
			state: "completed",
			created_at: WHEN.created,
			updated_at: WHEN.finished,
			started_at: WHEN.started,
			finished_at: WHEN.finished,
			exit_code: 0,
			error: null,
			failure: "",
			request_id: "",
			inputs: [],
			command: COMMAND,
			cwd: `${RUN_DIR}/work`,
			work_dir: `${RUN_DIR}/work`,
			output_dir: `${RUN_DIR}/results`,
			interpreter: PYTHON,
			credential: CREDENTIAL,
			source_check: {
				ok: true,
				commit: COMMIT,
				root_tree: "",
				entries: 5,
				mode_check: "example data",
				problems: 0,
				report_path: "source_check.json"
			},
			process: PROCESS,
			supervisor: {
				...PROCESS,
				command: [
					PYTHON,
					"-m",
					"era_runner.upstream_worker",
					"--run-dir",
					RUN_DIR
				],
				cwd: "",
				interpreter: ""
			},
			log_path: "upstream.log",
			log_tail: SAMPLE_LOG,
			supervisor_log_tail: "",
			artifacts: [
				{
					path: "upstream.log",
					size_bytes: bytes(SAMPLE_LOG)
				},
				{
					path: "request.json",
					size_bytes: 520
				},
				{
					path: "plan.json",
					size_bytes: 1610
				},
				{
					path: "entry.json",
					size_bytes: 1875
				},
				{
					path: "source_check.json",
					size_bytes: 640
				},
				{
					path: "upstream.json",
					size_bytes: 189
				},
				{
					path: "supervisor.json",
					size_bytes: 207
				},
				{
					path: "launch.json",
					size_bytes: 430
				},
				{
					path: "process.json",
					size_bytes: 790
				},
				{
					path: "results/futs_progress.json",
					size_bytes: bytes(SAMPLE_PROGRESS)
				}
			],
			artifacts_truncated: false,
			artifact_groups: { progress: ["results/futs_progress.json"] },
			metrics: [{
				id: "best_neg_rmse",
				label: "最佳得分（负 RMSE，越大越好）",
				direction: "max",
				unit: "",
				value: ROUNDS[ROUNDS.length - 1] ?? null,
				values: ROUNDS.map((value, iteration) => ({
					value,
					file: "futs_progress.json",
					pointer: `/${iteration}/best_score`,
					sha256: PROGRESS_SHA,
					path: "results/futs_progress.json"
				})),
				problem: ""
			}]
		};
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
		* The artifacts of a run in the order worth reading: what the entry declared (each group under
		* its own label), then the rest of its output, and last the service's own records — the
		* technical detail of how the run was made, not what it produced.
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
			const declared = new Map((entry?.artifacts ?? []).map((group) => [group.id, group.label]));
			for (const [id, paths] of Object.entries(detail.artifact_groups)) {
				const files = paths.flatMap(take);
				if (files.length > 0) groups.push({
					id,
					label: declared.get(id) ?? id,
					files
				});
			}
			const records = detail.artifacts.filter((artifact) => RECORD_FILES.has(artifact.path));
			for (const artifact of records) listed.delete(artifact.path);
			if (listed.size > 0) groups.push({
				id: "other",
				label: labels.other,
				files: [...listed.values()]
			});
			if (records.length > 0) groups.push({
				id: "records",
				label: labels.records,
				files: records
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
		/**
		* The RMSE that a metric named as a negated RMSE stands for, for a reader who thinks in RMSE.
		* Null when the metric is not named so. It is an explanation beside the number, never in place
		* of it: the entry's own label, sign and value are what is shown and recorded.
		*/
		function negatedRmse(line) {
			if (line.value === null || !/neg(ated)?[ _-]?rmse|负\s*RMSE/i.test(line.title)) return null;
			return -line.value;
		}
		// src/client/runlist.ts
		const isActive = (run) => run.state === "running" || run.state === "queued";
		const isSelfTest = (run) => isUpstream(run) && run.entry_id === "official-futs-test";
		const byNewest = (a, b) => {
			if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1;
			if (a.run_id !== b.run_id) return a.run_id < b.run_id ? 1 : -1;
			return a.target < b.target ? -1 : a.target > b.target ? 1 : 0;
		};
		/** Whether a machine answered with a page of its history rather than all of it. */
		const paged = (read) => read.ok && read.next !== void 0;
		/**
		* What was read before and still stands after a machine answered. Run ids start with their time,
		* so "older" is "smaller".
		*
		*   - a page asked for a search or a status says what matched: what was known of the machine's
		*     other runs stays, and the page's runs stand for those of the same id;
		*   - a machine whose whole history was on the page it answered (it said there is no page before)
		*     leaves nothing of what was known;
		*   - else the pages older than this one, read before, stay as last seen.
		*/
		function before(previous, read) {
			if (!paged(read)) return [];
			const known = previous.filter((run) => run.target === read.target);
			if (read.filtered === true) {
				const ids = new Set(read.runs.map((run) => run.run_id));
				return known.filter((run) => !ids.has(run.run_id));
			}
			const edge = read.runs.at(-1)?.run_id;
			if (read.next === null || edge === void 0) return [];
			return known.filter((run) => run.run_id < edge);
		}
		/**
		* The list after a refresh. A machine that answered replaces what was known of it; one that did
		* not keeps its runs, marked as last seen; a machine that is gone takes its runs along. Of a
		* machine that pages its history, what was read of the pages older than the one it answered
		* stays, as last seen.
		*/
		function mergeRuns(previous, reads, known, now) {
			const next = previous.filter((run) => known.includes(run.target) && !reads.some((read) => read.target === run.target));
			for (const read of reads) if (read.ok) {
				next.push(...before(previous, read).map((run) => ({ ...run })));
				next.push(...read.runs.map((run) => ({
					...run,
					target: read.target,
					syncedAt: now,
					stale: false
				})));
			} else next.push(...previous.filter((run) => run.target === read.target).map((run) => ({
				...run,
				stale: true
			})));
			return next.sort(byNewest);
		}
		/** The list with one page more of a machine's history: the page's runs as they are now, each once. */
		function appendPage(runs, read, now) {
			const fresh = read.runs.map((run) => ({
				...run,
				target: read.target,
				syncedAt: now,
				stale: false
			}));
			const ids = new Set(fresh.map((run) => run.run_id));
			return [...runs.filter((run) => run.target !== read.target || !ids.has(run.run_id)), ...fresh].sort(byNewest);
		}
		/**
		* Whether the machines the list shows may have runs older than what was read: one of them pages
		* its history and said the page it answered was not its last.
		*/
		const moreOf = (cursors, target) => Object.entries(cursors).some(([name, cursor]) => cursor !== null && (target === "all" || name === target));
		/** The run to open when the user has not chosen one: what is still going, else the newest. */
		function pickInitial(runs) {
			return runs.find((run) => isActive(run) && !run.stale) ?? runs[0] ?? null;
		}
		/** Where a run's project comes from. */
		function runKind(run, entry) {
			if (!isUpstream(run)) return "legacy";
			if (run.entry_id === "official-futs-test") return "selftest";
			return entry?.origin === "user" ? "mine" : "official";
		}
		/**
		* What a run is called: the name the user gave it, else its entry's or its task's title, else
		* its id.
		*/
		function runTitle(run, entry, task) {
			if (run.label.trim() !== "") return run.label;
			if (isUpstream(run)) return entry?.title ?? run.entry_id ?? "";
			return task?.title ?? run.task_id;
		}
		const needles = (run, title, project) => [
			title,
			project,
			run.run_id,
			run.label,
			run.entry_id ?? "",
			run.task_id
		].map((text) => text.toLowerCase());
		/** The runs a filter lets through. `names` gives what a run is called and what its project is called. */
		function filterRuns(runs, filter, names) {
			const query = filter.query.trim().toLowerCase();
			return runs.filter((run) => {
				if (filter.status !== "all" && run.state !== filter.status) return false;
				if (filter.target !== "all" && run.target !== filter.target) return false;
				if (query === "") return true;
				const { title, project } = names(run);
				return needles(run, title, project).some((text) => text.includes(query));
			});
		}
		/** The machines that could not be asked at the last refresh, with when their runs were last seen. */
		function unreachable(runs, targets) {
			return targets.filter((target) => !target.online).map((target) => ({
				name: target.name,
				syncedAt: runs.filter((run) => run.target === target.name).reduce((latest, run) => Math.max(latest, run.syncedAt), 0) || null
			}));
		}
		/** What the status filter is called when it names what is still going. */
		const STATUS_ORDER = [
			"running",
			"queued",
			"completed",
			"failed",
			"stopped"
		];
		// src/client/runstate.ts
		const ACTIVE$2 = /* @__PURE__ */ new Set(["queued", "running"]);
		/**
		* The screen a run opens on. What the service says comes first: a stop the user asked for is
		* only "stopping" until the service confirms it, and a run that finished on its own in the
		* meantime is shown as finished.
		*/
		function phaseOf(args) {
			const { run, upstream, reachable, stopRequested } = args;
			if (run === null) {
				if (args.notFound) return "not-found";
				return reachable ? "loading" : "offline";
			}
			if (!reachable) return "offline";
			if (stopRequested && ACTIVE$2.has(run.state)) return "stopping";
			if (run.state === "queued") return "queued";
			if (run.state === "running") return "running";
			if (run.state === "completed" && upstream !== null) {
				if (upstream.metrics.length === 0 && upstream.artifacts.every((file) => RECORD_FILES.has(file.path))) return "log-only";
			}
			return run.state === "completed" ? "done" : run.state;
		}
		/** How many tests the official self-test ran, when its log says so in so many words. */
		function selfTestCount(log) {
			const match = /\bRan (\d+) tests? in [\d.]+s/.exec(log);
			return match?.[1] === void 0 ? null : Number(match[1]);
		}
		/** Read narrowly on purpose: a wrong guess would send the user to fix the wrong thing. */
		const ERROR_PATTERNS = [
			["quota", /quota|insufficient[ _-]?balance|out of credits|额度|余额|exceeded your (current )?(quota|credit)/i],
			["rate-limit", /HTTP(?:\/\d(?:\.\d)?)?\s*429\b|status(?:\s+code)?\s*[:=]?\s*429\b|too many requests|rate[ _-]?limit/i],
			["auth", /HTTP(?:\/\d(?:\.\d)?)?\s*40[13]\b|status(?:\s+code)?\s*[:=]?\s*40[13]\b|unauthori[sz]ed|forbidden|invalid[ _-]?(api[ _-]?)?key|api[ _-]?key[^\n]{0,40}(invalid|expired|revoked|not valid)|authentication[ _-]?error|permission[ _-]?error/i],
			["module", /ModuleNotFoundError|No module named|ImportError/i],
			["file", /FileNotFoundError|No such file or directory/i]
		];
		/** What `text` is definitely about, or null when it does not say. */
		function classifyError(text) {
			for (const [kind, pattern] of ERROR_PATTERNS) if (pattern.test(text)) return kind;
			return null;
		}
		/** The first line of a log that says something definite, with what it is about. */
		function firstCause(log) {
			for (const line of log.split("\n")) {
				const kind = classifyError(line);
				if (kind !== null) return {
					kind,
					line: line.trim().slice(0, 400)
				};
			}
			return null;
		}
		/** Whether a failed original run never got as far as running the project (so nothing of it was executed). */
		function neverRan(detail) {
			return detail.failure === "launch" || detail.failure === "source-check";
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
		/** When something happened, shortly: the time if it was today, else the date. */
		function fmtWhen(iso, now = Date.now()) {
			if (!iso) return "–";
			const date = new Date(iso);
			if (Number.isNaN(date.getTime())) return iso;
			return new Date(now).toDateString() === date.toDateString() ? date.toLocaleTimeString([], {
				hour: "2-digit",
				minute: "2-digit"
			}) : date.toLocaleDateString([], {
				month: "numeric",
				day: "numeric"
			});
		}
		/** A duration in whole hours, minutes and seconds, for a caller that names the units in the user's language. */
		function durationParts(seconds) {
			if (seconds === null || seconds === void 0 || !Number.isFinite(seconds)) return null;
			const whole = Math.max(0, Math.floor(seconds));
			return {
				h: Math.floor(whole / 3600),
				m: Math.floor(whole % 3600 / 60),
				s: whole % 60
			};
		}
		/** A duration in words: the two largest units that are not zero ("8 分 12 秒", "1 小时 5 分"). */
		function fmtDurationIn(seconds, units) {
			const parts = durationParts(seconds);
			if (parts === null) return "–";
			if (parts.h > 0) return `${parts.h} ${units.h} ${parts.m} ${units.m}`;
			if (parts.m > 0) return `${parts.m} ${units.m} ${parts.s} ${units.s}`;
			return `${parts.s} ${units.s}`;
		}
		function fmtBytes(bytes) {
			if (bytes === null || bytes === void 0) return "";
			if (bytes < 1024) return `${bytes} B`;
			if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
			return `${(bytes / 1048576).toFixed(1)} MB`;
		}
		const round1 = (value) => Math.round(value * 10) / 10;
		/** One line for a server's GPUs; null when the server reports none. */
		/** `separator` joins the names the way the user's language lists things. */
		function gpuSummary(gpus, separator = "、") {
			if (gpus.length === 0) return null;
			const counts = /* @__PURE__ */ new Map();
			for (const gpu of gpus) {
				const name = gpu.name.replace(/^NVIDIA\s+/i, "");
				counts.set(name, (counts.get(name) ?? 0) + 1);
			}
			const names = [...counts].map(([name, count]) => count > 1 ? `${name} ×${count}` : name).join(separator);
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
		// src/client/components/CandidatePanel.tsx
		const ACTIVE$1 = /* @__PURE__ */ new Set([
			"queued",
			"generating",
			"executing",
			"evaluating"
		]);
		/** One candidate: hypothesis, metrics with guard verdicts, code diff, config, log, artifacts. */
		function CandidatePanel(props) {
			const { detail, loading, error, parentMetrics, baselineMetrics, loadFile, onSelect, plottedMetric = null, t } = props;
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
			const active = ACTIVE$1.has(detail.state);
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
									const plotted = name === plottedMetric;
									return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", {
										className: plotted ? EraPanel_module_css_default.rowPlotted : "",
										children: [
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("td", { children: [name === detail.primary_metric ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("b", { children: name }) : name, plotted && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
												className: EraPanel_module_css_default.muted,
												children: [" · ", t("plottedMetric")]
											})] }),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: fmtValue(value) }),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
												className: EraPanel_module_css_default.muted,
												children: parentValue === void 0 ? "–" : fmtDelta(value - parentValue)
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
												className: guard ? guard.passed ? EraPanel_module_css_default.okText : EraPanel_module_css_default.errorText : EraPanel_module_css_default.muted,
												children: guard ? `${guard.op} ${fmtValue(guard.value, 3)} · ${guard.passed ? t("passed") : t("violated")}` : ""
											})
										]
									}, name);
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
		// src/client/components/LogView.tsx
		/**
		* The newest output of a running or finished entry. While `follow` is on the log scrolls to
		* what just arrived; the moment the user scrolls up, it stops moving and keeps the reading
		* position, and a button offers to go back to the newest output.
		*/
		function LogView({ text, follow, onFollow, live, t, testId }) {
			const box = (0, react.useRef)(null);
			const newer = (0, react.useRef)(false);
			const atBottom = (element) => element.scrollTop + element.clientHeight >= element.scrollHeight - 8;
			(0, react.useEffect)(() => {
				const element = box.current;
				if (element === null) return;
				if (follow) element.scrollTop = element.scrollHeight;
				else if (element.scrollHeight > element.clientHeight) newer.current = true;
			}, [text, follow]);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.logWrap,
				children: [live && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: EraPanel_module_css_default.logBar,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						className: EraPanel_module_css_default.inline,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							type: "checkbox",
							checked: follow,
							onChange: (event) => onFollow(event.target.checked)
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("followLog") })]
					}), !follow && newer.current && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: EraPanel_module_css_default.link,
						onClick: () => {
							newer.current = false;
							onFollow(true);
						},
						children: t("backToLatest")
					})]
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
					ref: box,
					className: `${EraPanel_module_css_default.pre} ${EraPanel_module_css_default.preScroll} ${EraPanel_module_css_default.log}`,
					"data-testid": testId,
					onScroll: (event) => {
						if (!live) return;
						const bottom = atBottom(event.currentTarget);
						if (bottom === follow) return;
						if (!bottom) newer.current = false;
						onFollow(bottom);
					},
					children: text
				})]
			});
		}
		// src/client/candidates.ts
		/**
		* A candidate's value in the metric being plotted. The engine records the primary metric's value
		* as the candidate's own value; another metric is read by its name, and a candidate without it
		* shows nothing there.
		*/
		function metricOf(row, metric, primaryMetric) {
			const named = row.metrics[metric];
			if (named !== void 0) return named;
			return primaryMetric === void 0 || metric === primaryMetric ? row.value : null;
		}
		/** The first line of why a candidate failed, short enough to sit in its row; '' when there is none. */
		function failureLine(reason, max = 90) {
			if (reason === null || reason === void 0) return "";
			const line = reason.split(/\r?\n/).find((text) => text.trim() !== "")?.trim() ?? "";
			return line.length > max ? `${line.slice(0, max - 1)}…` : line;
		}
		/** The candidate one step of the arrow keys reaches from `id` in `order`; null at either end, and for an id that is not there. */
		function neighbour(order, id, step) {
			const index = order.indexOf(id);
			return index === -1 ? null : order[index + step] ?? null;
		}
		/** How much room a character takes beside an Latin one: a Chinese character, full-width punctuation and an emoji are twice as wide. */
		const wide = (char) => char.charCodeAt(0) >= 11904 || char.charCodeAt(0) === 8216 || char.charCodeAt(0) === 8217;
		/**
		* `text` cut to `units` character widths, with an ellipsis when something was cut. For one line
		* that must fit a box of a known width (a tooltip): cutting by characters lets a line of Chinese
		* run past it.
		*/
		function fitLine(text, units) {
			let used = 0;
			for (let index = 0; index < text.length; index++) {
				used += wide(text[index] ?? " ") ? 2 : 1;
				if (used > units) return `${text.slice(0, index)}…`;
			}
			return text;
		}
		/**
		* Where the Tab key enters the candidates (a roving tab stop: one of them is in the page's tab
		* order, and the arrows move within them): the chosen one, else the one under the pointer, else
		* the first.
		*/
		const tabStopOf = (order, selectedId, hoveredId) => order.find((id) => id === selectedId) ?? order.find((id) => id === hoveredId) ?? order[0] ?? null;
		// src/client/components/ProgressList.tsx
		/**
		* One row per candidate, newest first; the baseline sits at the end. Hovering or focusing a row
		* points its candidate out — here and in the chart — and changes nothing; clicking it, or Enter
		* on it, chooses the candidate. A candidate chosen in the chart is found here.
		*/
		function ProgressList({ rows, baseline, metric, primaryMetric, selectedId, hoveredId, locate, listRef, onSelect, onHover, onFocusRow, t }) {
			const own = (0, react.useRef)(null);
			/** The list goes to whoever asked for it (to put it back where it was) and is here to find a row in. */
			const take = (node) => {
				own.current = node;
				if (typeof listRef === "function") listRef(node);
				else if (listRef !== null && listRef !== void 0) listRef.current = node;
			};
			(0, react.useEffect)(() => {
				if (locate === null || locate === void 0) return;
				(own.current === null ? void 0 : [...own.current.querySelectorAll("[data-id]")].find((item) => item.dataset.id === locate.id))?.scrollIntoView({ block: "nearest" });
			}, [locate]);
			const ordered = [...rows].reverse();
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				ref: take,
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
						primaryMetric,
						selected: selectedId === baseline.candidateId,
						hovered: hoveredId === baseline.candidateId,
						onSelect,
						onHover,
						onFocus: onFocusRow,
						t
					}),
					ordered.map((row) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Row, {
						row,
						metric,
						primaryMetric,
						selected: selectedId === row.candidateId,
						hovered: hoveredId === row.candidateId,
						onSelect,
						onHover,
						onFocus: onFocusRow,
						t
					}, row.candidateId)),
					rows.length === 0 && !baseline && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: EraPanel_module_css_default.muted,
						children: t("loading")
					})
				]
			});
		}
		function Row({ row, metric, primaryMetric, selected, hovered, onSelect, onHover, onFocus, t }) {
			const progress = row.state === "executing" && row.epoch !== null && row.epochs ? t("epoch", {
				done: row.epoch,
				total: row.epochs
			}) : row.state === "failed" && row.failure ? `${t("cstate_failed")} · ${row.failure.stage}` : t(`cstate_${row.state}`);
			const guards = row.guardsPassed === null ? "" : row.guardsPassed ? t("passed") : t("violated");
			const reason = row.state === "failed" ? failureLine(row.failure?.reason) : "";
			const marked = [
				EraPanel_module_css_default.queueRow,
				selected ? EraPanel_module_css_default.queueRowSelected : "",
				hovered && !selected ? EraPanel_module_css_default.queueRowHover : "",
				row.state === "failed" ? EraPanel_module_css_default.queueRowFailed : ""
			].filter(Boolean).join(" ");
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: marked,
				role: "button",
				tabIndex: 0,
				"aria-pressed": selected,
				"data-id": row.candidateId,
				onMouseEnter: () => onHover(row.candidateId),
				onMouseLeave: () => onHover(null),
				onFocus: () => onFocus(row.candidateId),
				onBlur: () => onHover(null),
				onClick: () => onSelect(row.candidateId),
				onKeyDown: (event) => {
					if (event.key === "Enter" || event.key === " ") {
						event.preventDefault();
						onSelect(row.candidateId);
					}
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
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						className: `${EraPanel_module_css_default.queueProgress} ${row.state === "failed" ? EraPanel_module_css_default.errorText : ""}`,
						children: [progress, reason !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("small", {
							className: EraPanel_module_css_default.rowReason,
							title: row.failure?.reason,
							children: reason
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: fmtValue(metricOf(row, metric, primaryMetric)) }),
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
		/** One point per candidate in the metric being plotted. `primaryMetric` says what a candidate's own value is (candidates.ts). */
		function toPoints(view, metric, primaryMetric) {
			const map = (row, isBaseline) => ({
				id: row.candidateId,
				iteration: row.iteration,
				parentId: row.parentId,
				value: isBaseline || row.state === "completed" ? metricOf(row, metric, primaryMetric) : null,
				state: row.state,
				guardsPassed: row.guardsPassed,
				hypothesis: row.hypothesis,
				reason: row.state === "failed" ? failureLine(row.failure?.reason) : "",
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
		/**
		* One point per round on the y axis of the task's metric. Hovering or focusing a point points it
		* out — here and in the table — and changes nothing; clicking it, or Enter on it, chooses the
		* candidate. The Tab key stops on one point, and the arrows move between them.
		*/
		function Scatter(props) {
			const { points, metricLabel, direction, totalRounds, baselineValue, taskBaseline, selectedId, hoveredId, onSelect, onHover, onFocusPoint, t } = props;
			const nodes = (0, react.useRef)(/* @__PURE__ */ new Map());
			const order = (0, react.useMemo)(() => points.map((point) => point.id), [points]);
			const tabStop = tabStopOf(order, selectedId, hoveredId);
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
			const crowded = points.length > 40;
			const keys = (event, id) => {
				if (event.key === "Enter" || event.key === " ") {
					event.preventDefault();
					onSelect(id);
					return;
				}
				const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
				const next = step !== 0 ? neighbour(order, id, step) : event.key === "Home" ? order[0] ?? null : event.key === "End" ? order.at(-1) ?? null : null;
				if (next !== null) {
					event.preventDefault();
					nodes.current.get(next)?.focus();
				}
			};
			/** What a candidate is, as its point says it: the candidate, its round and where it came from, and its number or why it has none. */
			const said = (p) => ({
				head: `${p.id} · ${t("round", { n: p.iteration })}${p.parentId === null ? "" : ` · ${t("fromParent", { id: p.parentId })}`}`,
				score: p.value !== null ? `${metricLabel} ${fmtValue(p.value)}${p.guardsPassed === false ? ` · ${t("violated")}` : ""}` : `${t(`cstate_${p.state}`)}${p.reason === "" ? "" : `: ${p.reason}`}`
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.scatterWrap,
				"data-testid": "era-scatter",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
					viewBox: `0 0 ${WIDTH} ${HEIGHT}`,
					className: EraPanel_module_css_default.scatter,
					role: "group",
					"aria-label": `${metricLabel} · ${t("chartKeys")}`,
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
							const hovered = p.id === hoveredId;
							const isPending = PENDING.has(p.state);
							const cx = geometry.x(p.iteration);
							const cy = p.value === null ? p.state === "failed" ? geometry.failedY : geometry.pendingY : geometry.y(p.value);
							const cls = [
								EraPanel_module_css_default.point,
								p.guardsPassed === true && EraPanel_module_css_default.pointOk,
								p.isBaseline && EraPanel_module_css_default.pointBaseline,
								isPending && EraPanel_module_css_default.pointPending,
								p.state === "failed" && EraPanel_module_css_default.pointFailed,
								p.state === "stopped" && EraPanel_module_css_default.pointStopped,
								p.guardsPassed === false && EraPanel_module_css_default.pointViolated,
								selected && EraPanel_module_css_default.pointSelected
							].filter(Boolean).join(" ");
							const { head, score } = said(p);
							return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("g", {
								ref: (node) => {
									if (node === null) nodes.current.delete(p.id);
									else nodes.current.set(p.id, node);
								},
								className: EraPanel_module_css_default.pointGroup,
								tabIndex: p.id === tabStop ? 0 : -1,
								role: "button",
								"aria-pressed": selected,
								"aria-label": `${head} · ${score}`,
								onMouseEnter: () => onHover(p.id),
								onMouseLeave: () => onHover(null),
								onFocus: () => onFocusPoint(p.id),
								onBlur: () => onHover(null),
								onClick: () => onSelect(p.id),
								onKeyDown: (event) => keys(event, p.id),
								"data-id": p.id,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("title", { children: `${head} · ${score}\n${p.hypothesis}` }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
										cx,
										cy,
										r: 17,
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
									hovered && !selected && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
										cx,
										cy,
										r: 10,
										className: EraPanel_module_css_default.pointRingHover
									}),
									selected && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
										cx,
										cy,
										r: 10,
										className: EraPanel_module_css_default.pointRing
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("text", {
										x: cx,
										y: cy - (selected || hovered ? 15 : 10),
										className: EraPanel_module_css_default.pointLabel,
										textAnchor: "middle",
										visibility: crowded && !selected && !hovered && !p.isBaseline ? "hidden" : "visible",
										children: p.id
									})
								]
							}, p.id);
						}),
						hoveredId !== null && (() => {
							const p = points.find((q) => q.id === hoveredId);
							if (!p) return null;
							const { head, score } = said(p);
							const lines = [
								head,
								score,
								p.hypothesis
							];
							const width = 340;
							const height = 20 + lines.length * 16;
							const x = Math.min(Math.max(MARGIN.left, geometry.x(p.iteration) - width / 2), WIDTH - MARGIN.right - width);
							const y = Math.min(Math.max(MARGIN.top, (p.value === null ? geometry.pendingY : geometry.y(p.value)) + 16), HEIGHT - MARGIN.bottom - height);
							return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("g", {
								className: EraPanel_module_css_default.tooltip,
								pointerEvents: "none",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
									x,
									y,
									width,
									height,
									rx: 6
								}), lines.map((line, i) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("text", {
									x: x + 10,
									y: y + 20 + i * 16,
									className: EraPanel_module_css_default.tooltipText,
									children: fitLine(line, 50)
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
		// src/client/components/PluginRunView.tsx
		/**
		* A run of a task of the plugin's own (what versions before original entries started): its
		* rounds, the candidate scatter, the guard lines, and any candidate down to its diff, config,
		* log and artifacts. It is the plugin's search that is shown here, never an original entry's.
		*
		* The chart and the table find the same candidate: hovering or focusing points one out in both
		* and changes nothing, and choosing it — a click, or Enter — is what both and the detail then
		* show. The detail is opened on demand: a drawer over the analysis on a wide panel, a page of
		* its own on a narrow one. Closing it leaves the chart and the table exactly as they were.
		*/
		function PluginRunView({ detail, run, task, candidate, tab, onSelect, onMetric, loadFile, t }) {
			const view = (0, react.useMemo)(() => foldEvents(emptyView(), detail.events), [detail.events]);
			const direction = task?.direction ?? "max";
			const plottedMetric = candidate.metric ?? task?.primary_metric ?? "value";
			const points = (0, react.useMemo)(() => toPoints(view, plottedMetric, task?.primary_metric), [
				view,
				plottedMetric,
				task?.primary_metric
			]);
			const metricChoices = (0, react.useMemo)(() => {
				const names = /* @__PURE__ */ new Set();
				if (task?.primary_metric) names.add(task.primary_metric);
				for (const row of view.rows) for (const name of Object.keys(row.metrics)) names.add(name);
				if (view.baseline) for (const name of Object.keys(view.baseline.metrics)) names.add(name);
				return [...names];
			}, [task, view]);
			const active = run.state === "running" || run.state === "queued";
			const shown = candidate.detail !== null && candidate.detail.candidate_id === candidate.id ? candidate.detail : null;
			const selectedRow = candidate.id === null ? void 0 : rowById(view, candidate.id);
			const parentRow = selectedRow?.parentId ? rowById(view, selectedRow.parentId) : void 0;
			const [hovered, setHovered] = (0, react.useState)(null);
			const [locate, setLocate] = (0, react.useState)(null);
			const [detailOpen, setDetailOpen] = (0, react.useState)(false);
			const layer = (0, react.useRef)(null);
			const table = (0, react.useRef)(null);
			const before = (0, react.useRef)(null);
			/** Opened a moment ago: the focus goes into it and the page is turned to it, once what it shows is there. */
			const fresh = (0, react.useRef)(false);
			const openDetail = () => {
				if (detailOpen) return;
				const focused = globalThis.document?.activeElement;
				const scroller = scrollingParent(table.current);
				before.current = {
					opener: focused !== null && focused !== void 0 && "focus" in focused ? focused : null,
					scroller,
					scrollTop: scroller?.scrollTop ?? 0,
					tableTop: table.current?.scrollTop ?? 0
				};
				fresh.current = true;
				setDetailOpen(true);
			};
			const closeDetail = () => setDetailOpen(false);
			const loading = candidate.id !== null && shown === null && candidate.error === null;
			(0, react.useEffect)(() => {
				if (!detailOpen) {
					const was = before.current;
					before.current = null;
					if (was === null) return;
					if (table.current !== null) table.current.scrollTop = was.tableTop;
					was.opener?.focus({ preventScroll: true });
					if (was.scroller !== null) was.scroller.scrollTop = was.scrollTop;
					return;
				}
				if (!fresh.current || loading) return;
				fresh.current = false;
				const node = layer.current;
				if (node === null) return;
				node.focus({ preventScroll: true });
				node.scrollIntoView({ block: "start" });
				const panel = node.closest("[data-testid=\"era-panel\"]");
				const header = panel?.querySelector("[data-testid=\"era-pinned\"]") ?? null;
				if (panel !== null && panel !== void 0 && header !== null) {
					const covered = header.getBoundingClientRect().bottom + 8 - node.getBoundingClientRect().top;
					if (covered > 0) panel.scrollTop -= covered;
				}
			}, [detailOpen, loading]);
			/** Choosing a candidate: the chart, the table and the detail all show it from here on. */
			const choose = (id) => {
				onSelect(id);
				setLocate((current) => ({
					id,
					n: (current?.n ?? 0) + 1
				}));
				openDetail();
			};
			/** The keyboard arrived at a point: the table finds its row, as a click would. */
			const reachPoint = (id) => {
				setHovered(id);
				setLocate((current) => ({
					id,
					n: (current?.n ?? 0) + 1
				}));
			};
			if (tab === "info") {
				const units = {
					h: t("unit_hour"),
					m: t("unit_min"),
					s: t("unit_sec")
				};
				const seconds = secondsBetween(run.created_at, run.updated_at);
				return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: EraPanel_module_css_default.stack,
					"data-testid": "era-run-info",
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dl", {
						className: EraPanel_module_css_default.kv,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("origin") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: t("originPlugin") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("task") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dd", { children: [task?.title ?? run.task_id, /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: EraPanel_module_css_default.muted,
								children: [" · ", run.task_id]
							})] }),
							run.label && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("experimentName") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: run.label })] }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("generator") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: run.generator || "–" }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("rounds") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: run.iterations ? `${run.iterations.completed}/${run.iterations.total}` : t("notProvided") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("createdAt") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: fmtTime(run.created_at) }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("duration") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: fmtDurationIn(seconds, units) }),
							run.error && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("failure") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
								className: EraPanel_module_css_default.wrap,
								children: run.error
							})] })
						]
					})
				});
			}
			if (tab === "log") {
				const text = shown?.log_tail || detail.events.slice(-400).map((event) => `${fmtTime(event.time)}  ${event.type}${"candidate_id" in event.data ? `  ${event.data.candidate_id}` : ""}`).join("\n");
				return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: EraPanel_module_css_default.stack,
					"data-testid": "era-run-log",
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: EraPanel_module_css_default.muted,
						children: shown ? t("candidateLogOf", { id: shown.candidate_id }) : t("runEventsSoFar")
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(LogView, {
						text,
						follow: false,
						onFollow: () => void 0,
						live: active,
						t,
						testId: "era-run-log-text"
					})]
				});
			}
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.stack,
				"data-testid": "era-plugin-run",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Kpis, {
					run,
					view,
					direction,
					t
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: `${EraPanel_module_css_default.analysis} ${detailOpen ? EraPanel_module_css_default.candidatesOpen : ""}`,
					"data-open": detailOpen ? "true" : "false",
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
										onChange: (event) => onMetric(event.target.value),
										children: metricChoices.map((name) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: name,
											children: name
										}, name))
									})]
								})]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Scatter, {
								points,
								metricLabel: plottedMetric === task?.primary_metric ? `${task?.primary_label ?? plottedMetric}${task?.unit ? ` (${task.unit})` : ""}` : plottedMetric,
								direction,
								totalRounds: run.iterations?.total ?? 0,
								baselineValue: run.baseline_value,
								taskBaseline: task?.baseline,
								selectedId: candidate.id,
								hoveredId: hovered,
								onSelect: choose,
								onHover: setHovered,
								onFocusPoint: reachPoint,
								t
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
							className: EraPanel_module_css_default.card,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: EraPanel_module_css_default.cardHeader,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: t("progress") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: EraPanel_module_css_default.row,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										className: EraPanel_module_css_default.muted,
										children: [
											run.iterations ? `${run.iterations.completed}/${run.iterations.total}` : t("notProvided"),
											" · ",
											t(`state_${run.state}`)
										]
									}), candidate.id !== null && !detailOpen && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: EraPanel_module_css_default.link,
										onClick: openDetail,
										"data-testid": "era-open-candidate",
										children: t("openCandidate", { id: candidate.id })
									})]
								})]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ProgressList, {
								rows: view.rows,
								baseline: view.baseline,
								metric: plottedMetric,
								primaryMetric: task?.primary_metric,
								selectedId: candidate.id,
								hoveredId: hovered,
								locate,
								listRef: table,
								onSelect: choose,
								onHover: setHovered,
								onFocusRow: setHovered,
								t
							})]
						})]
					}), detailOpen && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("aside", {
						ref: layer,
						className: EraPanel_module_css_default.candidateLayer,
						tabIndex: -1,
						"aria-label": t("detail"),
						onKeyDown: (event) => {
							if (event.key === "Escape") {
								event.stopPropagation();
								closeDetail();
							}
						},
						"data-testid": "era-candidate-layer",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.candidateBar,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "button",
								className: `${EraPanel_module_css_default.link} ${EraPanel_module_css_default.candidateBack}`,
								onClick: closeDetail,
								"data-testid": "era-back-to-chart",
								children: ["‹ ", t("backToChart")]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: `${EraPanel_module_css_default.link} ${EraPanel_module_css_default.candidateClose}`,
								onClick: closeDetail,
								"data-testid": "era-close-candidate",
								children: t("closeDetail")
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CandidatePanel, {
							detail: shown,
							loading: candidate.id !== null && shown === null && candidate.error === null,
							error: candidate.error,
							parentMetrics: parentRow?.metrics ?? null,
							baselineMetrics: view.baseline?.metrics ?? null,
							plottedMetric,
							loadFile: (path) => loadFile(path),
							onSelect: choose,
							t
						})]
					})]
				})]
			});
		}
		// src/client/components/StateBadge.tsx
		const LABEL = {
			loading: "loading",
			"not-found": "state_missing",
			offline: "state_offline",
			queued: "state_queued",
			stopping: "state_stopping",
			running: "state_running",
			done: "state_completed",
			"log-only": "state_completed",
			failed: "state_failed",
			stopped: "state_stopped"
		};
		const SYMBOL = {
			loading: "LoaderCircle",
			"not-found": "CircleHelp",
			offline: "TriangleAlert",
			queued: "Clock3",
			stopping: "CircleStop",
			running: "LoaderCircle",
			done: "CircleCheck",
			"log-only": "CircleCheck",
			failed: "CircleX",
			stopped: "CircleStop"
		};
		const TONE = {
			loading: "badgeQuiet",
			"not-found": "badgeQuiet",
			offline: "badgeWarn",
			queued: "badgeWarn",
			stopping: "badgeWarn",
			running: "badgeBusy",
			done: "badgeOk",
			"log-only": "badgeOk",
			failed: "badgeBad",
			stopped: "badgeQuiet"
		};
		/** How a run is doing, in a word and a colour. Never only a colour: the word says the same. */
		function StateBadge({ phase, t, compact }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
				className: `${EraPanel_module_css_default.badge} ${EraPanel_module_css_default[TONE[phase] ?? ""]}`,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: !compact && SYMBOL[phase] === "CircleCheck" ? "Check" : SYMBOL[phase] }), t(LABEL[phase])]
			});
		}
		// src/client/components/RunList.tsx
		const KIND_LABEL$1 = {
			mine: "kind_mine",
			official: "kind_official",
			selftest: "kind_selftest",
			legacy: "kind_legacy"
		};
		const isCurrent = (selected, run) => selected !== null && selected.target === run.target && selected.runId === run.run_id;
		/**
		* The runs of every machine in one list: newest first, by status, machine or name. Choosing a
		* row is looking at that run; where a new experiment would run is decided elsewhere.
		*/
		function RunList({ runs, total, selected, names, filter, onFilter, onSelect, onOpen, machines, offline, selectedHidden, onShowSelected, loaded, more, loadingMore, onLoadMore, t }) {
			const list = (0, react.useRef)(null);
			const options = () => [...list.current?.querySelectorAll("[role=\"option\"]") ?? []];
			const moveTo = (index) => {
				const option = options()[index];
				if (option === void 0) return;
				option.focus();
				const run = runs[index];
				if (run !== void 0) onSelect(run);
			};
			const onKeyDown = (event) => {
				const focused = options().findIndex((option) => option === globalThis.document?.activeElement);
				const last = runs.length - 1;
				if (event.key === "Enter" || event.key === " ") {
					const run = runs[focused < 0 ? 0 : focused];
					if (run !== void 0) {
						event.preventDefault();
						onOpen(run);
					}
					return;
				}
				const next = event.key === "ArrowDown" ? Math.min(last, (focused < 0 ? -1 : focused) + 1) : event.key === "ArrowUp" ? Math.max(0, (focused < 0 ? runs.length : focused) - 1) : event.key === "Home" ? 0 : event.key === "End" ? last : null;
				if (next === null) return;
				event.preventDefault();
				moveTo(next);
			};
			const focusedIndex = Math.max(0, runs.findIndex((run) => isCurrent(selected, run)));
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("aside", {
				className: EraPanel_module_css_default.runList,
				"data-testid": "era-run-list",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: EraPanel_module_css_default.listHead,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", { children: [t("recentRuns"), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: EraPanel_module_css_default.muted,
							children: [" ", total]
						})] })
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
						className: EraPanel_module_css_default.searchField,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: "Search" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							type: "search",
							className: EraPanel_module_css_default.search,
							"aria-label": t("searchRuns"),
							placeholder: t("searchRuns"),
							value: filter.query,
							onChange: (event) => onFilter({ query: event.target.value })
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.runFilters,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
							"aria-label": t("filterByStatus"),
							value: filter.status,
							onChange: (event) => onFilter({ status: event.target.value }),
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
								value: "all",
								children: t("status_all")
							}), STATUS_ORDER.map((state) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
								value: state,
								children: t(`state_${state}`)
							}, state))]
						}), machines.length > 1 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
							"aria-label": t("filterByMachine"),
							value: filter.target,
							onChange: (event) => onFilter({ target: event.target.value }),
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
								value: "all",
								children: t("allMachines")
							}), machines.map((machine) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("option", {
								value: machine.name,
								children: [machine.name, machine.online ? "" : ` (${t("targetOffline")})`]
							}, machine.name))]
						})]
					}),
					offline.map((machine) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: EraPanel_module_css_default.offlineNote,
						role: "status",
						children: machine.syncedAt === null ? t("machineOfflineNoSync", { name: machine.name }) : t("machineOfflineStale", {
							name: machine.name,
							time: fmtTime(new Date(machine.syncedAt).toISOString())
						})
					}, machine.name)),
					selectedHidden && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
						className: EraPanel_module_css_default.hiddenBar,
						children: [
							t("selectedOutsideFilter"),
							" ",
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: EraPanel_module_css_default.link,
								onClick: onShowSelected,
								children: t("showSelected")
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
						ref: list,
						className: EraPanel_module_css_default.runItems,
						role: "listbox",
						"aria-label": t("recentRuns"),
						onKeyDown,
						children: runs.map((run, index) => {
							const current = isCurrent(selected, run);
							const { title, kind } = names(run);
							const phase = phaseOf({
								run,
								upstream: null,
								reachable: !run.stale,
								stopRequested: false
							});
							return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", {
								role: "option",
								"aria-selected": current,
								tabIndex: index === focusedIndex ? 0 : -1,
								className: `${EraPanel_module_css_default.runItem} ${current ? EraPanel_module_css_default.runItemPicked : ""}`,
								onClick: () => onOpen(run),
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: EraPanel_module_css_default.rowTitle,
										title,
										children: title
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: EraPanel_module_css_default.rowTop,
										title: fmtTime(run.created_at),
										children: fmtWhen(run.created_at)
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										className: EraPanel_module_css_default.rowMeta,
										title: `${run.target} · ${t(KIND_LABEL$1[kind])}`,
										children: [
											run.target,
											" · ",
											t(KIND_LABEL$1[kind])
										]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(StateBadge, {
										phase,
										t,
										compact: true
									})
								]
							}, `${run.target}\n${run.run_id}`);
						})
					}),
					loaded && more && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.loadMore}`,
						onClick: onLoadMore,
						disabled: loadingMore,
						"data-testid": "era-load-more",
						children: loadingMore ? t("readingOlder") : t("loadMore")
					}),
					runs.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: EraPanel_module_css_default.listEmpty,
						children: !loaded ? t("readingHistory") : total === 0 ? t("emptyRuns") : t("noRunsInFilter")
					}),
					loaded && total > 0 && runs.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: EraPanel_module_css_default.link,
						onClick: () => onFilter({
							status: "all",
							target: "all",
							query: ""
						}),
						children: t("showAllRuns")
					})
				]
			});
		}
		// src/client/components/MetricChart.tsx
		/** Keep the axes in screen pixels even when DSH resizes the panel independently of the window. */
		function MetricChart({ trend, title, t }) {
			const id = (0, react.useId)();
			const box = (0, react.useRef)(null);
			const [size, setSize] = (0, react.useState)({
				width: 0,
				height: 0
			});
			const [hover, setHover] = (0, react.useState)(null);
			(0, react.useEffect)(() => {
				const node = box.current;
				if (!node) return;
				const update = () => setSize({
					width: node.clientWidth,
					height: node.clientHeight
				});
				update();
				if (typeof ResizeObserver === "undefined") return;
				const observer = new ResizeObserver(update);
				observer.observe(node);
				return () => observer.disconnect();
			}, []);
			const { width, height } = size;
			const { start, values, min, max, ticks, tickLabels, rounds } = trend;
			const last = values.length - 1;
			const axis = t(rounds ? "iterations" : "sampleIndex");
			const active = hover === null ? null : Math.min(last, Math.max(0, hover));
			const label = (i) => (rounds ? t("round", { n: start + i }) : `${axis} ${start + i}`) + " · " + values[i];
			const compact = width < 390;
			const labelSpace = Math.max(...tickLabels.map((tick) => tick.length)) * (width > 580 ? 9 : 7) + 12;
			const left = Math.max(compact ? 46 : width > 580 ? 92 : 73, labelSpace + (compact ? 0 : 26));
			const bottom = height - (compact ? 32 : width > 580 ? 52 : 45);
			const span = Math.max(1, width - left - 13);
			const x = (i) => left + span * i / last;
			const y = (v) => bottom - (bottom - 12) * ((v - min) / (max - min));
			const line = (0, react.useMemo)(() => "M" + values.map((v, i) => {
				const px = left + span * i / (values.length - 1);
				const py = bottom - (bottom - 12) * ((v - min) / (max - min));
				return `${px.toFixed(2)} ${py.toFixed(2)}`;
			}).join(" L"), [
				values,
				left,
				span,
				bottom,
				min,
				max
			]);
			const step = Math.max(1, Math.ceil(last * Math.max(24, String(start + last).length * 9) / span));
			const xTicks = Array.from({ length: Math.floor(last / step) + 1 }, (_, i) => i * step);
			const position = (clientX) => {
				if (box.current) setHover(Math.round((clientX - box.current.getBoundingClientRect().left - left) * last / span));
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.plot,
				ref: box,
				tabIndex: 0,
				role: "group",
				"aria-label": `${title} · ${axis}`,
				onPointerMove: (e) => position(e.clientX),
				onPointerDown: (e) => position(e.clientX),
				onPointerLeave: () => setHover(null),
				onFocus: () => setHover(last),
				onBlur: () => setHover(null),
				onKeyDown: (event) => {
					if (event.key === "Escape") setHover(null);
					if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
					event.preventDefault();
					setHover((active ?? last) + (event.key === "ArrowLeft" ? -1 : 1));
				},
				children: [width > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
					viewBox: `0 0 ${width} ${height}`,
					width: "100%",
					height: "100%",
					"aria-hidden": "true",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("defs", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("linearGradient", {
							id,
							x1: "0",
							x2: "0",
							y1: "0",
							y2: "1",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("stop", {
								stopColor: "currentColor",
								stopOpacity: ".25"
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("stop", {
								offset: "1",
								stopColor: "currentColor",
								stopOpacity: ".025"
							})]
						}) }),
						ticks.map((v, i) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("g", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("line", {
							x1: left,
							y1: y(v),
							x2: x(last),
							y2: y(v)
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("text", {
							x: left - 8,
							y: y(v) + 4,
							textAnchor: "end",
							children: tickLabels[i]
						})] }, i)),
						xTicks.map((i) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("g", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("line", {
							x1: x(i),
							y1: 12,
							x2: x(i),
							y2: bottom
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("text", {
							x: x(i),
							y: bottom + (width > 580 ? 26 : 20),
							textAnchor: "middle",
							children: start + i
						})] }, i)),
						!compact && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("text", {
							textAnchor: "middle",
							x: left + span / 2,
							y: height - 4,
							children: axis
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("text", {
							textAnchor: "middle",
							transform: `translate(13 ${(12 + bottom) / 2}) rotate(-90)`,
							children: title.length <= 16 ? title : title.slice(0, 14) + "…"
						})] }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
							d: `${line} V${bottom} H${left} Z`,
							fill: `url(#${id})`
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
							d: `M${left} 12 V${bottom} H${x(last)}`,
							stroke: "var(--era-sub)",
							opacity: ".5",
							fill: "none"
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
							d: line,
							stroke: "currentColor",
							strokeWidth: compact ? 2 : 2.5,
							strokeLinejoin: "round",
							fill: "none"
						}),
						values.map((v, i) => span / last < 10 && active !== i ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
							cx: x(i),
							cy: y(v),
							r: active === i ? 6 : compact ? 3.3 : 4.4,
							strokeWidth: 2,
							stroke: "currentColor",
							fill: active === i ? "currentColor" : "var(--era-paper)"
						}, i))
					]
				}), active !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: EraPanel_module_css_default.plotTip,
					role: "status",
					style: {
						left: Math.max(0, Math.min(width - 150, x(active) - 75)),
						top: y(values[active] ?? min) < 40 ? y(values[active] ?? min) + 12 : y(values[active] ?? min) - 40
					},
					children: label(active)
				})]
			});
		}
		// src/client/trend.ts
		/** Only connect neighbouring readings of the same quantity in one ordered JSON array.
		* Never infer rounds from a collection of files, a scalar, or the value being displayed. */
		function trendOf(samples) {
			const first = samples[0];
			if (!first || samples.length < 2) return null;
			const file = first.path ?? first.file;
			const pointer = /^\/(\d+)(\/.*)?$/;
			const firstMatch = first.pointer.match(pointer);
			const field = firstMatch?.[2];
			const start = Number(firstMatch?.[1]);
			if (!Number.isSafeInteger(start) || !Number.isSafeInteger(start + samples.length - 1)) return null;
			const values = [];
			let low = Infinity;
			let high = -Infinity;
			for (const sample of samples) {
				const match = sample.pointer.match(pointer);
				if (!match || match[2] !== field || Number(match[1]) !== start + values.length) return null;
				if ((sample.path ?? sample.file) !== file || sample.sha256 !== first.sha256 || !Number.isFinite(sample.value)) return null;
				values.push(sample.value);
				low = Math.min(low, sample.value);
				high = Math.max(high, sample.value);
			}
			if (low === high) {
				const padding = Math.abs(low) * .05 || .05;
				low -= padding;
				high += padding;
			}
			const raw = (high - low) / 5;
			const unit = 10 ** Math.floor(Math.log10(raw));
			const multiple = [
				1,
				2,
				2.5,
				5,
				10
			].find((k) => k * unit >= raw) ?? 10;
			const step = multiple * unit;
			if (!Number.isFinite(step) || step <= 0) return null;
			const min = Math.floor(low / step) * step;
			const max = Math.ceil(high / step) * step;
			if (!(max > min) || !Number.isFinite(max - min)) return null;
			const count = Math.max(1, Math.min(8, Math.round((max - min) / step)));
			const ticks = Array.from({ length: count + 1 }, (_, i) => min + (max - min) * (i / count));
			const decimals = Math.max(0, (multiple === 2.5 ? 1 : 0) - Math.floor(Math.log10(unit)));
			const tickLabels = ticks.map((tick) => {
				const v = Math.abs(tick) < step * 1e-8 ? 0 : tick;
				if (decimals > 5 || Math.abs(v) >= 1e5) return v.toExponential(2);
				return v.toFixed(decimals);
			});
			if (new Set(tickLabels).size !== ticks.length) return null;
			return {
				start,
				values,
				min,
				max,
				ticks,
				tickLabels,
				rounds: /(^|[/\\])futs_progress\.json$/.test(file) && field === "/best_score"
			};
		}
		// src/client/components/UpstreamRunView.tsx
		/** The most a file may be to be brought back whole: the limit of `files.get`. */
		const WHOLE_FILE_BYTES = 8388608;
		/** A submitted value as shown in the table: a long text by its first 80 characters, whole in the log. */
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
		/** One metric of the entry, with the files and places its numbers were read from. */
		function MetricCard({ metric, onOpen, t }) {
			const [source, setSource] = (0, react.useState)(false);
			const way = metric.direction === "max" ? t("higherIsBetter") : t("lowerIsBetter");
			const name = /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				metric.title,
				metric.unit ? ` (${metric.unit})` : "",
				" · ",
				way
			] });
			const files = [...new Set(metric.samples.map((sample) => sample.path ?? sample.file))];
			const converted = negatedRmse(metric);
			if (metric.problem) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.metricCard,
				"data-testid": "era-upstream-metric",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: EraPanel_module_css_default.muted,
					children: name
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: EraPanel_module_css_default.errorText,
					children: metric.problem
				})]
			});
			const official = metric.id === "best_neg_rmse" && converted !== null && metric.title.startsWith("最佳得分（负 RMSE");
			const title = official ? t("bestScoreTitle") : metric.title;
			const trend = metric.value === null ? null : trendOf(metric.samples);
			const from = t("metricFrom", {
				n: metric.samples.length,
				file: files.join(t("sep"))
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.metricCard,
				"data-testid": "era-upstream-metric",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.apart,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.row,
							title: metric.title,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: title }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: EraPanel_module_css_default.muted,
								children: [official && `${t("negRmse")} · `, way]
							})]
						}), files.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
							type: "button",
							className: EraPanel_module_css_default.link,
							title: from,
							onClick: () => setSource((open) => !open),
							"aria-expanded": source,
							children: [
								source ? t("hideMetricSource") : t("viewMetricSource"),
								" ",
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: "ExternalLink" })
							]
						})]
					}),
					metric.value !== null ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: trend ? EraPanel_module_css_default.figure : void 0,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.metricNumber,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: EraPanel_module_css_default.metricRow,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: EraPanel_module_css_default.metricValue,
									title: String(metric.value),
									children: fmtValue(metric.value, 6)
								}), metric.unit && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("small", {
									className: EraPanel_module_css_default.metricUnit,
									children: metric.unit
								})]
							}), converted !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								title: t("rmseEquals", { rmse: converted }),
								children: ["RMSE\xA0 ", fmtValue(converted, 6)]
							})]
						}), trend && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MetricChart, {
							trend,
							title: official ? `${title}（${t("negRmse")}）` : title,
							t
						})]
					}) : metric.samples.map((sample, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.metricRow,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: EraPanel_module_css_default.metricValue,
								children: fmtValue(sample.value)
							}),
							metric.unit && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("small", {
								className: EraPanel_module_css_default.metricUnit,
								children: metric.unit
							}),
							sample.pointer !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("small", {
								className: EraPanel_module_css_default.metricUnit,
								children: sample.pointer
							})
						]
					}, index)),
					source && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.tableWrap,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: EraPanel_module_css_default.muted,
							children: from
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("table", {
							className: EraPanel_module_css_default.table,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("value") }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("metricFile") }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("metricPointer") }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("fileDigest") })
							] }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("tbody", { children: metric.samples.map((sample, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: sample.value }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: `${EraPanel_module_css_default.link} ${EraPanel_module_css_default.mono}`,
									onClick: () => onOpen(sample.path ?? sample.file),
									title: sample.pointer,
									children: sample.path ?? sample.file
								}) }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
									className: EraPanel_module_css_default.mono,
									children: sample.pointer
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
									className: EraPanel_module_css_default.mono,
									title: sample.sha256,
									children: digestOf(sample.sha256, null)
								})
							] }, index)) })]
						})]
					})
				]
			});
		}
		const CAUSE = {
			quota: "cause_quota",
			"rate-limit": "cause_rate_limit",
			auth: "cause_auth",
			module: "cause_module",
			file: "cause_file"
		};
		const CAUSE_NEXT = {
			quota: "next_credential",
			"rate-limit": "next_log",
			auth: "next_credential",
			module: "next_environment",
			file: "next_environment"
		};
		/** How the service said a run failed, in a word. */
		const FAILURE = {
			cancelled: "failure_cancelled",
			stopped: "failure_stopped",
			experiment: "failure_experiment",
			"no-result": "failure_no-result",
			launch: "failure_launch",
			"source-check": "failure_source-check",
			interrupted: "failure_interrupted"
		};
		/**
		* An original-entry run as the entry left it, in the order its state asks for: a finished run
		* opens on its results, a failed one on why, a running one on its newest output; the raw log
		* and how it was started sit behind their own tabs. There are no rounds, candidates or guard
		* verdicts on this page: the entry reports none, and nothing here is counted or judged.
		*/
		function UpstreamRunView({ run, detail, phase, tab, entry, machine, loadFile, saveWhole, notice, follow, onFollow, onTab, next, onNextProjects, onNextConditions, sample = false, onReuse, onSample, onServers, t }) {
			const [preview, setPreview] = (0, react.useState)(null);
			const [fileError, setFileError] = (0, react.useState)(null);
			(0, react.useEffect)(() => {
				setPreview(null);
				setFileError(null);
			}, [run.run_id]);
			const open = async (path) => {
				setFileError(null);
				try {
					const file = await loadFile(path);
					if (file.encoding !== "utf-8") {
						setFileError(t("binaryFile", { size: fmtBytes(file.size_bytes) }));
						return;
					}
					setPreview({
						title: file.path,
						text: file.content,
						truncated: file.truncated
					});
				} catch (err) {
					setFileError(err instanceof Error ? err.message : String(err));
				}
			};
			/**
			* Brings a file back whole. Where the machine's service streams, it is read as it arrives,
			* whatever its size; elsewhere it comes in one answer up to a limit, and a file over it says
			* where the whole one is instead of saving a part as if it were all.
			*/
			const save = async (path) => {
				setFileError(null);
				try {
					if (saveWhole !== null) {
						await saveWhole(path);
						return;
					}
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
			const copy = async (text) => {
				notice(await copyText(text) ? t("copied") : t("copyFailed"));
			};
			const duration = secondsBetween(detail.started_at, detail.finished_at ?? (/* @__PURE__ */ new Date()).toISOString());
			const units = {
				h: t("unit_hour"),
				m: t("unit_min"),
				s: t("unit_sec")
			};
			const groups = artifactGroups(detail, entry, {
				records: t("records"),
				other: t("otherFiles")
			});
			const metrics = metricLines(detail.metrics);
			const selfTest = isSelfTestEntry(detail);
			const live = phase === "running" || phase === "stopping";
			const fileRow = (file) => {
				const tooLarge = saveWhole === null && file.size_bytes > WHOLE_FILE_BYTES;
				const where = `${machine.name} · ${detail.output_dir || "–"} · ${file.path}`;
				return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", {
					className: EraPanel_module_css_default.fileRow,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: EraPanel_module_css_default.tile,
							"data-code": file.path.endsWith(".py"),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: file.path.endsWith(".json") ? "FileJson" : file.path.endsWith(".py") ? "FileCode2" : "FileText" })
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: `${EraPanel_module_css_default.tiny} ${EraPanel_module_css_default.fileLabel}`,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: `${EraPanel_module_css_default.mono} ${EraPanel_module_css_default.fileName}`,
								title: file.path,
								children: downloadName(file.path)
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: EraPanel_module_css_default.muted,
								children: fmtBytes(file.size_bytes)
							})]
						}),
						sample ? hasSampleFile(file.path) && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: EraPanel_module_css_default.link,
							onClick: () => void open(file.path),
							children: t("view")
						}) : tooLarge ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: EraPanel_module_css_default.fileNote,
							children: [
								t("tooLargeToDownload", {
									limit: fmtBytes(WHOLE_FILE_BYTES),
									folder: `${machine.name} · ${detail.output_dir || "–"}`
								}),
								" ",
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: EraPanel_module_css_default.link,
									onClick: () => void copy(where),
									children: t("copyPath")
								})
							]
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: EraPanel_module_css_default.row,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: EraPanel_module_css_default.link,
								onClick: () => void open(file.path),
								children: t("view")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.download}`,
								title: t("download"),
								"aria-label": `${t("download")} ${downloadName(file.path)}`,
								onClick: () => void save(file.path),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: "Download" })
							})]
						})
					]
				}, file.path);
			};
			const files = (title) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: EraPanel_module_css_default.stack,
				"data-testid": "era-upstream-artifacts",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: title }),
					sample && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: EraPanel_module_css_default.muted,
						children: t("sampleFilesNote")
					}),
					groups.filter((group) => group.id !== "records").length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: EraPanel_module_css_default.muted,
						children: t("noOutputFiles")
					}) : groups.filter((group) => group.id !== "records").map((group) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.tiny,
						children: [group.id !== "other" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: EraPanel_module_css_default.muted,
							children: group.label
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
							className: EraPanel_module_css_default.artifacts,
							children: group.files.map(fileRow)
						})]
					}, group.id)),
					groups.filter((group) => group.id === "records").map((group) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
						className: EraPanel_module_css_default.details,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("summary", { children: group.label }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
							className: EraPanel_module_css_default.artifacts,
							children: group.files.map(fileRow)
						})]
					}, group.id)),
					detail.artifacts_truncated && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: EraPanel_module_css_default.muted,
						children: t("moreFiles", { folder: detail.output_dir })
					})
				]
			});
			if (preview !== null) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.tiny,
				"data-testid": "era-file-preview",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.apart,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", {
							className: EraPanel_module_css_default.mono,
							children: preview.title
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: EraPanel_module_css_default.link,
							onClick: () => setPreview(null),
							children: t("backToLog")
						})]
					}),
					preview.truncated && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: EraPanel_module_css_default.muted,
						children: t("truncated")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
						className: `${EraPanel_module_css_default.pre} ${EraPanel_module_css_default.preScroll}`,
						children: preview.text
					})
				]
			});
			if (tab === "log") return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.stack,
				"data-testid": "era-upstream-log",
				children: [
					fileError && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: `${EraPanel_module_css_default.banner} ${EraPanel_module_css_default.bannerError}`,
						children: fileError
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(LogView, {
						text: detail.log_tail || (live ? "" : t("noLog")),
						follow,
						onFollow,
						live,
						t,
						testId: "era-upstream-log-text"
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.row,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: EraPanel_module_css_default.button,
							onClick: () => void open(detail.log_path),
							children: t("loadFullLog")
						}), !sample && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: EraPanel_module_css_default.button,
							onClick: () => void save(detail.log_path),
							children: t("download")
						})]
					}),
					detail.supervisor_log_tail && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
						className: EraPanel_module_css_default.details,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("summary", { children: t("supervisorLog") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
							className: `${EraPanel_module_css_default.pre} ${EraPanel_module_css_default.preScroll}`,
							children: detail.supervisor_log_tail
						})]
					})
				]
			});
			if (tab === "info") return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.stack,
				"data-testid": "era-upstream-info",
				children: [fileError && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: `${EraPanel_module_css_default.banner} ${EraPanel_module_css_default.bannerError}`,
					children: fileError
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dl", {
					className: EraPanel_module_css_default.kv,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("runId") }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dd", {
							className: EraPanel_module_css_default.mono,
							children: [
								detail.run_id,
								" ",
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: EraPanel_module_css_default.link,
									onClick: () => void copy(detail.run_id),
									children: t("copy")
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("outputDir") }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dd", {
							className: `${EraPanel_module_css_default.mono} ${EraPanel_module_css_default.wrap}`,
							children: [
								detail.output_dir || "–",
								" ",
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: EraPanel_module_css_default.link,
									onClick: () => void copy(detail.output_dir),
									children: t("copyPath")
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("source") }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dd", { children: [
							detail.source.label,
							" · ",
							t("version"),
							" ",
							detail.source.version,
							detail.source.commit ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: EraPanel_module_css_default.mono,
								children: [" · ", detail.source.commit]
							}) : ""
						] }),
						detail.interpreter && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("interpreter") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
							className: `${EraPanel_module_css_default.mono} ${EraPanel_module_css_default.wrap}`,
							children: detail.interpreter
						})] }),
						detail.credential && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("credential") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dd", { children: [detail.credential.label, /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: EraPanel_module_css_default.muted,
							children: [
								" ",
								"· ",
								detail.credential.kind === "env" ? detail.credential.name : detail.credential.path,
								" ·",
								" ",
								detail.credential.present === null ? t("notProvided") : detail.credential.present ? t("credentialPresent") : t("credentialAbsent")
							]
						})] })] }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("submission") }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dd", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("table", {
							className: EraPanel_module_css_default.table,
							"data-testid": "era-upstream-inputs",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("input") }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("inputState") }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", { children: t("value") })
							] }) }), detail.inputs.length === 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("tbody", { children: detail.inputs.map((record) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
									className: EraPanel_module_css_default.mono,
									children: record.id
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
									className: EraPanel_module_css_default.muted,
									children: t(`istate_${record.state}`)
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("td", {
									className: EraPanel_module_css_default.mono,
									children: [record.state === "service" ? "" : shown(record.value), record.sha256 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										className: EraPanel_module_css_default.muted,
										title: record.sha256,
										children: [" ", digestOf(record.sha256, record.size_bytes)]
									}) : null]
								})
							] }, record.id)) })]
						}), detail.inputs.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: EraPanel_module_css_default.muted,
							children: t("noInputs")
						})] }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("command") }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
							className: `${EraPanel_module_css_default.mono} ${EraPanel_module_css_default.wrap}`,
							children: detail.command.join(" ")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("workingDir") }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
							className: `${EraPanel_module_css_default.mono} ${EraPanel_module_css_default.wrap}`,
							children: detail.cwd || "–"
						}),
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
			});
			if (selfTest && phase === "log-only") {
				const count = selfTestCount(detail.log_tail);
				return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: `${EraPanel_module_css_default.stack} ${EraPanel_module_css_default.selfTestDone}`,
					"data-testid": "era-self-test-done",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.row,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: EraPanel_module_css_default.doneIcon,
								"aria-hidden": "true",
								children: "✓"
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: EraPanel_module_css_default.tiny,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", { children: t("selfTestPassedOn", { name: machine.name }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: EraPanel_module_css_default.muted,
									children: count === null ? t("selfTestPassedLog") : t("checksPassed", { n: count })
								})]
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: EraPanel_module_css_default.hint,
							children: t("selfTestMeans")
						}),
						next?.kind === "projects" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.tiny,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
								onClick: onNextProjects,
								"data-testid": "era-choose-project",
								children: t("chooseExperimentProject")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
								className: EraPanel_module_css_default.changes,
								children: next.ready.slice(0, 5).map((ready) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", { children: ready.title }, ready.entry_id))
							})]
						}),
						next?.kind === "conditions" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.tiny,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: EraPanel_module_css_default.hint,
									children: t("afterSelfTestConditions", { n: next.count })
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
									onClick: () => onNextConditions(next.entry.entry_id),
									"data-testid": "era-choose-project",
									children: t("checkProjectConditions", { title: next.entry.title })
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: EraPanel_module_css_default.link,
									onClick: onNextProjects,
									children: t("viewOtherMachines")
								})
							]
						}),
						next?.kind === "manual" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.tiny,
							"data-testid": "era-after-self-test-manual",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: EraPanel_module_css_default.hint,
									children: t("afterSelfTestManual")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
									onClick: onSample,
									"data-testid": "era-view-sample",
									children: t("viewSample")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: EraPanel_module_css_default.row,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: EraPanel_module_css_default.link,
										onClick: onNextProjects,
										children: t("howToAddProject")
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: EraPanel_module_css_default.link,
										onClick: onServers,
										children: t("connectServer")
									})]
								})
							]
						}),
						next === null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
							onClick: onNextProjects,
							"data-testid": "era-choose-project",
							children: t("chooseExperimentProject")
						})
					]
				});
			}
			if (phase === "queued") return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: `${EraPanel_module_css_default.box} ${EraPanel_module_css_default.tiny}`,
				"data-testid": "era-run-queued",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: t("queuedOn", { name: machine.name }) }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: EraPanel_module_css_default.hint,
						children: t("queuedText")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: EraPanel_module_css_default.muted,
						children: t("submittedAt", { time: fmtTime(detail.created_at) })
					})
				]
			});
			if (live) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.stack,
				"data-testid": "era-run-running",
				role: "status",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.row,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: EraPanel_module_css_default.spinner,
							"aria-hidden": "true"
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: phase === "stopping" ? t("stoppingText") : t("runningOn", { name: machine.name }) })]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.muted,
						children: [
							t("elapsed"),
							" ",
							fmtDurationIn(duration, units),
							detail.started_at ? ` · ${t("startedAt", { time: fmtTime(detail.started_at) })}` : ""
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: t("latestOutput") }),
					detail.log_tail ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(LogView, {
						text: detail.log_tail,
						follow,
						onFollow,
						live: true,
						t,
						testId: "era-upstream-tail"
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: EraPanel_module_css_default.muted,
						children: t("noOutputYet")
					})
				]
			});
			if (phase === "failed") {
				const failure = detail.failure;
				const cause = firstCause(`${detail.error ?? ""}\n${detail.log_tail}`);
				const title = failure === "" ? t("failure_unknown") : failure === "source-check" && entry?.origin === "user" ? t("failure_files_changed") : t(FAILURE[failure] ?? "failure_unknown");
				const nextStep = cause === null ? null : CAUSE_NEXT[cause.kind];
				const credential = detail.credential;
				return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: EraPanel_module_css_default.stack,
					"data-testid": "era-run-failed",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: `${EraPanel_module_css_default.msg} ${EraPanel_module_css_default.tiny}`,
							role: "alert",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: title }),
								failure === "experiment" && detail.exit_code !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: EraPanel_module_css_default.hint,
									children: t("exitedWith", { code: detail.exit_code })
								}),
								neverRan(detail) && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: EraPanel_module_css_default.hint,
									children: t("neverRan")
								}),
								cause !== null ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: EraPanel_module_css_default.hint,
									children: t(CAUSE[cause.kind])
								}) : null
							]
						}),
						nextStep !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.tiny,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: t("howToContinue") }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: EraPanel_module_css_default.hint,
									children: t(nextStep)
								}),
								nextStep === "next_credential" && credential && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
									className: EraPanel_module_css_default.muted,
									children: [
										credential.label,
										" · ",
										credential.kind === "env" ? credential.name : credential.path,
										" ·",
										" ",
										credential.present === null ? t("notProvided") : credential.present ? t("credentialPresent") : t("credentialAbsent")
									]
								}),
								nextStep === "next_environment" && entry !== null && entry.dependencies.some((item) => !item.ok) && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
									className: EraPanel_module_css_default.changes,
									children: entry.dependencies.filter((item) => !item.ok).map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", { children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: EraPanel_module_css_default.errorText,
											children: "✗"
										}),
										" ",
										item.label,
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
											className: EraPanel_module_css_default.muted,
											children: [" · ", item.detail]
										})
									] }, `${item.kind}:${item.label}`))
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.row,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: EraPanel_module_css_default.button,
									onClick: () => onTab("log"),
									"data-testid": "era-view-error-log",
									children: t("viewErrorLog")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: EraPanel_module_css_default.button,
									onClick: () => onTab("info"),
									"data-testid": "era-view-settings",
									children: t("checkSettings")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: EraPanel_module_css_default.button,
									onClick: onReuse,
									"data-testid": "era-reuse",
									children: t("reuseConfig")
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
							className: EraPanel_module_css_default.details,
							open: cause === null,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("summary", { children: t("serviceWords") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
								className: EraPanel_module_css_default.pre,
								children: detail.error || t("noErrorText")
							})]
						}),
						groups.some((group) => group.id !== "records") && files(t("keptFiles"))
					]
				});
			}
			if (phase === "stopped") return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.stack,
				"data-testid": "era-run-stopped",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", { children: detail.failure === "cancelled" ? t("cancelledTitle") : t("stoppedTitle") }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: EraPanel_module_css_default.hint,
						children: detail.failure === "cancelled" ? t("cancelledText") : t("stoppedText")
					}),
					detail.finished_at && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: EraPanel_module_css_default.muted,
						children: t("endedAt", { time: fmtTime(detail.finished_at) })
					}),
					groups.some((group) => group.id !== "records") && files(t("keptFiles")),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: EraPanel_module_css_default.row,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: EraPanel_module_css_default.button,
							onClick: onReuse,
							"data-testid": "era-reuse",
							children: t("reuseConfig")
						})
					})
				]
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: `${EraPanel_module_css_default.stack} ${EraPanel_module_css_default.results}`,
				"data-testid": "era-upstream-results",
				children: [
					fileError && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: `${EraPanel_module_css_default.banner} ${EraPanel_module_css_default.bannerError}`,
						children: fileError
					}),
					metrics.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: EraPanel_module_css_default.muted,
						children: t("noMetricsExported")
					}) : metrics.map((metric) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MetricCard, {
						metric,
						onOpen: (path) => void open(path),
						t
					}, metric.id)),
					files(t("resultFiles"))
				]
			});
		}
		// src/client/components/RunDetail.tsx
		/** What the first tab is called, by how the run is doing. */
		const MAIN_TAB = {
			loading: "tab_result",
			"not-found": "tab_result",
			offline: "tab_result",
			queued: "tab_waiting",
			stopping: "tab_progress",
			running: "tab_progress",
			done: "tab_result",
			"log-only": "tab_result",
			failed: "tab_cause",
			stopped: "tab_overview"
		};
		const ACTIVE = /* @__PURE__ */ new Set(["queued", "running"]);
		/**
		* One run, as its state asks to be seen: the title says what and where, the tabs say result /
		* log / how it was run, and the one action that changes something (stop, or leave the queue)
		* lives here and nowhere else. A run is looked at on the machine it lives on, whatever machine
		* a new experiment would go to.
		*/
		function RunDetail(props) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(RunDetailOf, { ...props }, `${props.detail.target}\n${props.detail.runId}`);
		}
		function RunDetailOf({ detail, phase, entry, entryRead, task, names, machine, runs, memory, loadFile, saveWhole, onBack, onProjects, onConditions, onReconnect, notice, t }) {
			const [tab, setTab] = (0, react.useState)("main");
			const [confirm, setConfirm] = (0, react.useState)(null);
			const snapshot = useStore(runs);
			const { followLog } = useStore(memory);
			const run = detail.run;
			const name = detail.sample ? "" : machine?.name ?? detail.target;
			const units = {
				h: t("unit_hour"),
				m: t("unit_min"),
				s: t("unit_sec")
			};
			const own = run !== null && isUpstream(run);
			const live = phase === "queued" || phase === "running" || phase === "stopping";
			const copyId = async () => {
				notice(await copyText(detail.runId) ? t("copied") : t("copyFailed"));
			};
			/** "用此配置新建": the new-experiment page, filled from this run (reuse.ts says what it may be given). */
			const reuse = () => {
				const record = detail.upstream;
				if (record === null) return;
				const source = detail.sample ? sampleSource() : {
					title: names.title,
					target: detail.target,
					at: record.created_at,
					sample: false,
					run: record
				};
				memory.openCompose({
					target: detail.sample ? void 0 : detail.target,
					project: ofEntry({ entry_id: record.entry_id }),
					fromRun: source
				});
			};
			const seconds = own ? secondsBetween(detail.upstream?.started_at ?? null, detail.upstream?.finished_at ?? (live ? (/* @__PURE__ */ new Date()).toISOString() : null)) : run !== null && ACTIVE.has(run.state) ? secondsBetween(run.created_at, (/* @__PURE__ */ new Date()).toISOString()) : secondsBetween(run?.created_at, detail.upstream?.finished_at ?? null);
			const duration = seconds !== null && seconds > 0 ? seconds < 1 ? `< 1 ${units.s}` : fmtDurationIn(seconds, units) : "";
			const next = own && run !== null && isSelfTest(run) && phase === "log-only" ? afterSelfTest(runs.entries(detail.target)) : null;
			const when = fmtWhen(run?.created_at);
			const today = run && new Date(run.created_at).toDateString() === (/* @__PURE__ */ new Date()).toDateString();
			const showReuse = own && detail.upstream !== null && tab === "main" && (phase === "done" || phase === "log-only" && !isSelfTestEntry(detail.upstream));
			const tabs = [
				{
					id: "main",
					label: t(phase === "offline" && run !== null ? run.state === "queued" ? "tab_waiting" : ACTIVE.has(run.state) ? "tab_progress" : MAIN_TAB[phase] : MAIN_TAB[phase])
				},
				{
					id: "log",
					label: t("tab_log")
				},
				{
					id: "info",
					label: t("tab_info")
				}
			];
			const body = (() => {
				if (phase === "not-found") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: `${EraPanel_module_css_default.detailEmpty} ${EraPanel_module_css_default.muted}`,
					"data-testid": "era-run-missing",
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: t("runNotFound", { name }) })
				});
				if (phase === "offline") return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: `${EraPanel_module_css_default.msg} ${EraPanel_module_css_default.tiny}`,
					role: "status",
					"data-testid": "era-run-offline",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: machine?.online === false ? t("machineOfflineDetail", { name }) : t("connectionLost", { name }) }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: EraPanel_module_css_default.hint,
							children: run === null ? t("nothingConfirmedYet", { name }) : t("lastConfirmed", {
								state: t(`state_${run.state}`),
								time: detail.syncedAt === null ? "–" : fmtTime(new Date(detail.syncedAt).toISOString())
							})
						}),
						detail.error && run !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: EraPanel_module_css_default.muted,
							children: detail.error
						})
					]
				});
				if (run === null) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: EraPanel_module_css_default.muted,
					children: t("loading")
				});
				if (own) {
					if (detail.upstream === null) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: EraPanel_module_css_default.muted,
						children: t("loading")
					});
					return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(UpstreamRunView, {
						run,
						detail: detail.upstream,
						phase,
						tab,
						entry,
						machine: { name },
						loadFile,
						saveWhole,
						notice,
						follow: followLog,
						onFollow: (value) => memory.setFollowLog(value),
						onTab: setTab,
						next,
						onNextProjects: onProjects,
						onNextConditions: onConditions,
						sample: detail.sample,
						onReuse: reuse,
						onSample: () => runs.openSample(),
						onServers: () => memory.addMachine("ssh"),
						t
					});
				}
				return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PluginRunView, {
					detail,
					run,
					task,
					candidate: snapshot.candidate,
					tab,
					onSelect: (id) => runs.selectCandidate(id),
					onMetric: (metric) => runs.setMetric(metric),
					loadFile,
					t
				});
			})();
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: EraPanel_module_css_default.runDetail,
				"aria-label": t("runDetailLabel"),
				"data-testid": "era-run-detail",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
						type: "button",
						className: `${EraPanel_module_css_default.link} ${EraPanel_module_css_default.back}`,
						onClick: onBack,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: "ChevronLeft" }),
							" ",
							t("backToList")
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("header", {
						className: EraPanel_module_css_default.detailHead,
						children: [names.title && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("h1", {
							className: EraPanel_module_css_default.detailTitle,
							title: names.title,
							children: names.title
						}), detail.sample ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: `${EraPanel_module_css_default.badge} ${EraPanel_module_css_default.badgeQuiet}`,
							children: t("sampleBadge")
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(StateBadge, {
							phase,
							t
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.runMeta,
						children: [
							!detail.sample && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: machine?.kind === "local" ? "Monitor" : "Server" }), name] }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: "Layers" }), detail.sample ? names.project : t(KIND_LABEL$1[names.kind])] }),
							!detail.sample && run && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								title: fmtTime(run.created_at),
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: "Clock3" }), today ? t("todayTime", { time: when }) : when]
							}),
							duration && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								title: detail.upstream?.finished_at ? t("endedAt", { time: fmtTime(detail.upstream.finished_at) }) : void 0,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: "Timer" }), duration]
							})
						]
					}),
					detail.sample && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: `${EraPanel_module_css_default.banner} ${EraPanel_module_css_default.bannerInfo}`,
						"data-testid": "era-sample-note",
						children: t("sampleBanner")
					}),
					phase === "offline" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: EraPanel_module_css_default.row,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: EraPanel_module_css_default.button,
							onClick: onReconnect,
							"data-testid": "era-reconnect",
							children: t("reconnect")
						})
					}),
					detail.error && phase !== "offline" && run !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: `${EraPanel_module_css_default.banner} ${EraPanel_module_css_default.bannerError}`,
						children: detail.error
					}),
					entryRead && entry === null && own && tab === "info" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: EraPanel_module_css_default.muted,
						children: t("entryNoLongerListed")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: EraPanel_module_css_default.segments,
						role: "tablist",
						"aria-label": t("runDetailTabs"),
						onKeyDown: (event) => tabListKeys(event, (index) => setTab(tabs[index]?.id ?? "main")),
						children: tabs.map((item, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							role: "tab",
							id: `era-tab-${item.id}`,
							"aria-selected": tab === item.id,
							tabIndex: tab === item.id ? 0 : -1,
							"aria-controls": "era-tabpanel",
							className: EraPanel_module_css_default.segment,
							onClick: () => setTab(item.id),
							children: item.label
						}, item.id))
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						role: "tabpanel",
						id: "era-tabpanel",
						"aria-labelledby": `era-tab-${tab}`,
						className: EraPanel_module_css_default.detailBody,
						children: body
					}),
					(!detail.sample || showReuse) && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: `${EraPanel_module_css_default.apart} ${EraPanel_module_css_default.divider}`,
						children: [!detail.sample && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
							className: EraPanel_module_css_default.runIdLine,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: t("runId") }),
								" ",
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: EraPanel_module_css_default.mono,
									children: detail.runId
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: EraPanel_module_css_default.iconButton,
									title: t("copy"),
									"aria-label": t("copy"),
									onClick: () => void copyId(),
									"data-testid": "era-copy-run-id",
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: "Copy" })
								})
							]
						}), showReuse && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
							type: "button",
							className: EraPanel_module_css_default.button,
							title: t("reuseHint"),
							onClick: reuse,
							"data-testid": "era-reuse",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: "ClipboardCopy" }),
								" ",
								t("reuseConfig")
							]
						})]
					}),
					live && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: `${EraPanel_module_css_default.divider} ${EraPanel_module_css_default.detailFoot}`,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonDanger}`,
							disabled: phase === "stopping",
							onClick: () => setConfirm(phase === "queued" ? "cancel" : "stop"),
							"data-testid": "era-stop",
							children: phase === "stopping" ? t("state_stopping") : phase === "queued" ? t("cancelQueue") : t("stopRun")
						})
					}),
					confirm !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ConfirmDialog, {
						title: confirm === "cancel" ? t("cancelQueueTitle") : t("stopTitle"),
						what: confirm === "cancel" ? t("cancelWhat", {
							title: names.title,
							name
						}) : t("stopWhat", {
							title: names.title,
							name
						}),
						confirmLabel: confirm === "cancel" ? t("cancelQueue") : t("confirmStopRun"),
						cancelLabel: confirm === "cancel" ? t("keepQueued") : t("keepRunning"),
						onConfirm: () => {
							setConfirm(null);
							runs.stop(detail.target, detail.runId);
						},
						onCancel: () => setConfirm(null),
						testId: "era-confirm-stop"
					})
				]
			});
		}
		// src/client/components/Welcome.tsx
		const toneOf = {
			ok: EraPanel_module_css_default.statusOk,
			busy: EraPanel_module_css_default.statusBusy,
			alert: EraPanel_module_css_default.statusAlert,
			bad: EraPanel_module_css_default.statusBad,
			quiet: EraPanel_module_css_default.statusQuiet
		};
		function Status({ tone, children }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: `${EraPanel_module_css_default.status} ${toneOf[tone]}`,
				children
			});
		}
		function Check({ name, status, tone, caption }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.check,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: EraPanel_module_css_default.checkText,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: name }), caption ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("small", { children: caption }) : null]
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Status, {
					tone,
					children: status
				})]
			});
		}
		/**
		* What a first-time user sees: one thing to do (run the official self-test), what the three
		* checks behind its button found, and where to go instead. The button follows the checks: it
		* is only "run the self-test" when that can succeed, and names the first thing to fix otherwise.
		*/
		function Welcome({ state, machine, launcher, checkedAt, busy, onStart, onProjects, onServers, onRecheck, t }) {
			const [steps, setSteps] = (0, react.useState)(false);
			const name = machine?.name ?? "";
			const kind = machine?.kind ?? null;
			const tree = machine?.health?.upstream;
			const isLocal = kind === "local";
			const service = machine === null ? {
				status: t("status_none"),
				tone: "quiet",
				caption: ""
			} : state.kind === "connecting" ? {
				status: t("status_connecting"),
				tone: "busy",
				caption: t(kind === "local" ? "kind_local" : "kind_ssh")
			} : machine.online ? {
				status: t("online"),
				tone: "ok",
				caption: t(kind === "local" ? "managedByDsh" : kind === "ssh" ? "kind_ssh" : "kind_url")
			} : {
				status: t("offline"),
				tone: "bad",
				caption: t(kind === "local" ? "kind_local" : kind === "ssh" ? "kind_ssh" : "kind_url")
			};
			const source = !machine?.online ? {
				status: t("status_pending"),
				tone: "quiet",
				caption: ""
			} : state.kind === "upgrade" ? {
				status: t("status_notReported"),
				tone: "quiet",
				caption: t("serviceTooOld")
			} : tree === void 0 ? {
				status: t("status_notReported"),
				tone: "quiet",
				caption: t("tree_unknown")
			} : tree.state === "verified" ? {
				status: t("status_verified"),
				tone: "ok",
				caption: t("tree_verified", { commit: tree.commit.slice(0, 12) })
			} : tree.state === "verifying" ? {
				status: t("status_verifying"),
				tone: "busy",
				caption: t("lastChecked", { time: fmtTime(new Date(checkedAt).toISOString()) })
			} : tree.state === "missing" ? {
				status: t("status_missing"),
				tone: "alert",
				caption: t("tree_missing")
			} : tree.state === "mismatch" ? {
				status: t("status_mismatch"),
				tone: "bad",
				caption: t("tree_mismatch")
			} : {
				status: t("status_notReported"),
				tone: "quiet",
				caption: t("tree_unknown")
			};
			const missing = state.kind === "dependency" ? state.missing.map((item) => item.label).join(t("sep")) : "";
			const selfTest = state.kind === "ready" ? {
				status: t("status_runnable"),
				tone: "ok",
				caption: t("selfTestWhat")
			} : state.kind === "dependency" ? {
				status: t("status_missingNamed", { names: missing }),
				tone: "alert",
				caption: t("selfTestWhat")
			} : state.kind === "upgrade" ? {
				status: t("status_needsUpgrade"),
				tone: "alert",
				caption: t("selfTestWhat")
			} : state.kind === "unlisted" ? {
				status: t("status_notProvided"),
				tone: "alert",
				caption: t("selfTestWhat")
			} : state.kind === "source" || state.kind === "reading" || state.kind === "connecting" ? {
				status: t("status_checking"),
				tone: "busy",
				caption: t("selfTestWhat")
			} : {
				status: t("status_pending"),
				tone: "quiet",
				caption: t("selfTestWhat")
			};
			const lead = (() => {
				switch (state.kind) {
					case "ready": return {
						title: t("welcomeTitle"),
						text: t("welcomeText")
					};
					case "connecting": return {
						title: t("connectingTitle", { name }),
						text: state.slow ? t("connectingSlow") : t("connectingText")
					};
					case "no-launcher": return {
						title: t("noLauncherTitle", { name }),
						text: t("noLauncherText")
					};
					case "no-machine": return {
						title: t("noMachineTitle"),
						text: t("noMachineText")
					};
					case "offline": return {
						title: t("offlineTitle", { name }),
						text: state.detail ?? t("offlineText")
					};
					case "upgrade": return {
						title: t("upgradeTitle", { name }),
						text: t("upgradeText")
					};
					case "source": return state.state === "verifying" ? {
						title: t("verifyingTitle", { name }),
						text: t("verifyingText")
					} : {
						title: t(state.state === "missing" ? "sourceMissingTitle" : "sourceMismatchTitle", { name }),
						text: t("sourceText")
					};
					case "reading": return {
						title: t("readingTitle", { name }),
						text: state.problem ?? t("readingText")
					};
					case "unlisted": return {
						title: t("unlistedTitle", { name }),
						text: t("unlistedText")
					};
					case "dependency": return {
						title: t("dependencyTitle", { names: missing }),
						text: t("dependencyText", { python: state.entry.interpreter || t("thisService") })
					};
				}
			})();
			const runLabel = machine === null ? "" : isLocal ? t("runSelfTestLocal") : t("runSelfTestOn", { name });
			const action = (() => {
				switch (state.kind) {
					case "ready":
					case "connecting":
					case "reading": return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary} ${EraPanel_module_css_default.buttonLarge}`,
						onClick: onStart,
						disabled: state.kind !== "ready" || busy,
						"data-testid": "era-self-test",
						children: busy ? t("starting") : state.kind === "ready" ? runLabel : t("status_checking")
					});
					case "no-launcher": return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary} ${EraPanel_module_css_default.buttonLarge}`,
						onClick: () => onServers("local"),
						children: t("chooseLauncher")
					});
					case "no-machine":
					case "offline": return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary} ${EraPanel_module_css_default.buttonLarge}`,
						onClick: () => onServers(state.kind === "no-machine" ? "local" : machine?.kind === "local" ? "local" : "ssh"),
						children: state.kind === "no-machine" ? t("setUpLocal") : t("reconnect")
					});
					case "upgrade": return kind === "url" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: EraPanel_module_css_default.muted,
						children: t("askMaintainer")
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary} ${EraPanel_module_css_default.buttonLarge}`,
						onClick: () => onServers(kind === "local" ? "local" : "ssh"),
						children: kind === "ssh" ? t("viewDeploy") : t("howToUpgrade")
					});
					case "source": return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary} ${EraPanel_module_css_default.buttonLarge}`,
						onClick: () => state.state === "verifying" ? onRecheck() : setSteps(true),
						disabled: state.state === "verifying",
						children: state.state === "verifying" ? t("status_verifying") : t("viewFixSteps")
					});
					case "unlisted":
					case "dependency": return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary} ${EraPanel_module_css_default.buttonLarge}`,
						onClick: onRecheck,
						children: t("recheck")
					});
				}
			})();
			const detail = (() => {
				if (state.kind === "dependency") {
					const python = state.entry.interpreter;
					return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.notice,
						"data-testid": "era-self-test-fix",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: t("dependencySteps", { command: python === "" ? "python -m pip install absl-py" : `"${python}" -m pip install absl-py` }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: EraPanel_module_css_default.muted,
							children: t("dependencyThenRecheck")
						})]
					});
				}
				if (state.kind === "source" && steps) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: EraPanel_module_css_default.notice,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: t("fixOnMachine", { name }) }),
						state.problems.length > 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
							className: EraPanel_module_css_default.changes,
							children: state.problems.slice(0, 20).map((problem) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", {
								className: EraPanel_module_css_default.mono,
								children: problem
							}, problem))
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: EraPanel_module_css_default.muted,
							children: t("noProblemsListed")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: EraPanel_module_css_default.muted,
							children: t("sourceFixHint")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: EraPanel_module_css_default.button,
							onClick: onRecheck,
							children: t("recheck")
						})
					]
				});
				if (state.kind === "upgrade" && (isLocal || kind === "ssh")) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: EraPanel_module_css_default.notice,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: isLocal ? t("localLauncher", { path: launcher || t("autoDetected") }) : t("sshUpgradeHint", { name }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: EraPanel_module_css_default.muted,
						children: isLocal ? t("localUpgradeHint") : t("sshUpgradeHow")
					})]
				});
				if (state.kind === "connecting" && state.slow) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: EraPanel_module_css_default.notice,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: t("localLauncher", { path: launcher || t("autoDetected") }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: EraPanel_module_css_default.link,
						onClick: onRecheck,
						children: t("reconnect")
					})]
				});
				return null;
			})();
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.welcome,
				"data-testid": "era-welcome",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.welcomeLead,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: `${EraPanel_module_css_default.tagline} ${state.kind === "ready" ? EraPanel_module_css_default.okText : EraPanel_module_css_default.muted}`,
								children: state.kind === "ready" ? t("machineReady", { name }) : state.kind === "connecting" ? t("machineConnecting", { name }) : ""
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h1", { children: lead.title }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: lead.text }),
							action,
							detail
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.box,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Check, {
								name: t("checkService", { name: name || t("target") }),
								status: service.status,
								tone: service.tone,
								caption: service.caption
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Check, {
								name: t("checkSource"),
								status: source.status,
								tone: source.tone,
								caption: source.caption
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Check, {
								name: t("checkSelfTest"),
								status: selfTest.status,
								tone: selfTest.tone,
								caption: selfTest.caption
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: `${EraPanel_module_css_default.welcomeSupport} ${EraPanel_module_css_default.divider}`,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: t("haveProject") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: EraPanel_module_css_default.muted,
							children: t("haveProjectText")
						})] }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.row,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: EraPanel_module_css_default.button,
								onClick: onProjects,
								children: t("chooseProject")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: EraPanel_module_css_default.button,
								onClick: () => onServers("ssh"),
								children: t("connectServer")
							})]
						})]
					})
				]
			});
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
		// src/client/reuse.ts
		/** What a run was given, as the form holds it; undefined when the input no longer takes that kind of value. */
		function carried(input, given) {
			if (input.type === "flag") return typeof given === "boolean" ? given : void 0;
			if (given === null || given === void 0 || typeof given === "boolean") return void 0;
			if (input.type === "choice") return input.choices.includes(String(given)) ? String(given) : void 0;
			return String(given);
		}
		/**
		* What a new experiment is given of a run. Only inputs the user gave explicitly are carried, and
		* only into the input of the same name; a file among them is carried as a path that is checked
		* again. The project's version is compared with the one the run was made with.
		*/
		function reuseOf(run, entry) {
			if (entry === null) return {
				values: {},
				notes: [{ kind: "gone" }]
			};
			const notes = [];
			if (entry.source.version !== run.source.version) notes.push({
				kind: "version",
				from: run.source.version,
				to: entry.source.version
			});
			const values = {};
			for (const record of run.inputs) {
				if (record.state !== "explicit" && record.state !== "empty") continue;
				const input = entry.inputs.find((item) => item.id === record.id && item.origin !== "service");
				if (input === void 0) {
					notes.push({
						kind: "dropped",
						id: record.id
					});
					continue;
				}
				const value = record.state === "empty" && input.type !== "flag" ? "" : carried(input, record.value);
				if (value === void 0) {
					notes.push({
						kind: "changed",
						id: input.id
					});
					continue;
				}
				values[input.id] = value;
				if (input.type === "file" && value !== "") notes.push({
					kind: "file",
					id: input.id,
					label: input.label || input.id
				});
			}
			return {
				values,
				notes
			};
		}
		/** What has to be looked at again, as the page shows it now that the machine may have been changed on it. */
		function reuseNotes(notes, origin, target) {
			return [...origin === "" || origin === target ? [] : [{
				kind: "machine",
				name: origin
			}], ...notes.filter((note) => note.kind !== "machine")];
		}
		/** The first input the user has to fill again, if any: the page puts the focus there. */
		const refillFirst = (notes) => notes.find((note) => note.kind === "changed")?.id ?? null;
		function reuseNoteText(note, t, sample = false) {
			switch (note.kind) {
				case "machine": return t("reuse_note_machine", { name: note.name });
				case "unread": return t("reuse_note_unread");
				case "gone": return sample ? t("reuse_note_gone_sample") : t("reuse_note_gone");
				case "version": return t("reuse_note_version", {
					from: note.from,
					to: note.to
				});
				case "dropped": return t("reuse_note_dropped", { id: note.id });
				case "changed": return t("reuse_note_changed", { id: note.id });
				case "file": return t("reuse_note_file", { label: note.label });
			}
		}
		// src/client/components/Field.tsx
		const FieldCtx = (0, react.createContext)(null);
		/**
		* Props a control spreads to be named and described by the field around it, so that a screen
		* reader announces the label, the hint and the problem of the field with the control.
		*/
		function fieldProps() {
			const field = (0, react.useContext)(FieldCtx);
			return {
				id: field?.id ?? "",
				"aria-describedby": field?.describedBy,
				"aria-invalid": field?.invalid === true ? true : void 0
			};
		}
		/**
		* A labelled form control. The label wraps its control, so clicking the text focuses it. A
		* `hint` says what to put in; an `error` (shown under the control) says what is wrong with it.
		*/
		function Field({ label, hint, error, wide, grow, id, children }) {
			const generated = (0, react.useId)();
			const fieldId = id ?? generated;
			const hintId = hint ? `${fieldId}-hint` : void 0;
			const errorId = error ? `${fieldId}-error` : void 0;
			const describedBy = [hintId, errorId].filter(Boolean).join(" ") || void 0;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(FieldCtx.Provider, {
				value: {
					id: fieldId,
					invalid: error !== void 0 && error !== null && error !== "",
					describedBy
				},
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
					className: `${EraPanel_module_css_default.field} ${wide ? EraPanel_module_css_default.fieldWide : ""} ${grow ? EraPanel_module_css_default.fieldGrow : ""}`,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: EraPanel_module_css_default.fieldLabel,
							children: label
						}),
						children,
						hint ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: EraPanel_module_css_default.hint,
							id: hintId,
							children: hint
						}) : null,
						error ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: EraPanel_module_css_default.fieldError,
							id: errorId,
							children: error
						}) : null
					]
				})
			});
		}
		// src/client/components/PathField.tsx
		/** The box and the browse button; it lives inside its field, so it can be named by it. */
		function PathInput({ value, placeholder, onChange, onBlur, browse, buttonLabel }) {
			const { id, "aria-describedby": describedBy, "aria-invalid": invalid } = fieldProps();
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
				className: EraPanel_module_css_default.pathField,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
					id,
					"aria-describedby": describedBy,
					"aria-invalid": invalid,
					value,
					placeholder,
					onChange: (event) => onChange(event.target.value),
					onBlur,
					spellCheck: false
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
					type: "button",
					className: EraPanel_module_css_default.button,
					onClick: browse,
					children: buttonLabel
				})]
			});
		}
		/**
		* A path field with a browse button: the dialog fills the box, typing still works. A path means
		* something on one machine, so the field always says which one — and its picker looks there only.
		*/
		function PathField({ t, label, hint, error, value, onChange, onBlur, mode = "dir", target, placeholder, wide, id, buttonLabel }) {
			const pick = usePathPicker();
			const owner = ownerName(target, t);
			const note = t("pathOnMachine", { name: owner });
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
				label,
				hint: hint ? `${hint} · ${note}` : note,
				error,
				wide,
				id,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PathInput, {
					value,
					placeholder,
					onChange,
					onBlur,
					buttonLabel: buttonLabel ?? (mode === "file" ? t("pickFileOn", { name: owner }) : t("pickFolderOn", { name: owner })),
					browse: () => void pick({
						title: label,
						mode,
						target,
						start: value === "" ? void 0 : mode === "file" ? splitPath(value)?.parent ?? value : value,
						select: mode === "file" && value !== "" ? value : void 0
					}).then((chosen) => chosen !== null && onChange(chosen))
				})
			});
		}
		// src/client/components/controls.tsx
		/**
		* Controls to use inside a `Field`: each takes the field's id and description, so the label, the
		* hint and the problem belong to the control for assistive technology as well as on screen.
		*/
		function TextInput(props) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
				...fieldProps(),
				...props
			});
		}
		function NumberInput(props) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
				type: "number",
				...fieldProps(),
				...props
			});
		}
		function TextArea(props) {
			const { id, "aria-describedby": describedBy, "aria-invalid": invalid } = fieldProps();
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
				id,
				"aria-describedby": describedBy,
				"aria-invalid": invalid,
				...props
			});
		}
		function SelectInput(props) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
				...fieldProps(),
				...props
			});
		}
		function CheckInput(props) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
				type: "checkbox",
				...fieldProps(),
				...props
			});
		}
		// src/client/components/EntryStartForm.tsx
		/** The id of a field of an entry's input, wherever the page asks for it to be focused. */
		const fieldId = (inputId) => `era-field-${inputId}`;
		/**
		* What an original project takes as input, and nothing else. The inputs come first; what the
		* project is technically (its source, its command, its dependencies) sits folded below. No model
		* setting, round budget or guard line has a place on this form: those are the project's own.
		*/
		function EntryStartForm({ entry, values, problems, showProblem, onChange, onBlur, target, focusId, onFocused, fileFault, t }) {
			(0, react.useEffect)(() => {
				if (focusId === null) return;
				const element = globalThis.document?.getElementById(fieldId(focusId));
				if (element !== void 0 && element !== null) element.focus();
				onFocused();
			}, [focusId]);
			const inputs = formInputs(entry);
			const question = entry.prompt.channel === "builtin" ? t("builtinTask") : entry.prompt.channel === "none" ? t("promptNone") : "";
			const questionNote = entry.prompt.channel === "builtin" || entry.prompt.channel === "none" ? entry.prompt.note : "";
			/** What will be sent for an input as it stands, and whether that can be undone. */
			const stateOf = (input, raw) => {
				const emptyIsAValue = input.type === "text" || input.type === "file";
				if (raw === void 0) return {
					text: input.required ? t("willProvide") : t("usesDefault"),
					undo: false
				};
				if (raw === "" && emptyIsAValue) return {
					text: t("willSendEmpty"),
					undo: true
				};
				if (input.type !== "flag" && String(raw).trim() === "") return {
					text: input.required ? t("willProvide") : t("usesDefault"),
					undo: false
				};
				return {
					text: input.type === "flag" && raw === false ? t("usesDefault") : t("willSend"),
					undo: input.type !== "flag"
				};
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.detail,
				"data-testid": "era-entry-form",
				children: [
					question !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
						className: EraPanel_module_css_default.muted,
						children: [question, questionNote !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [" ", questionNote] })]
					}),
					!entry.launchable && entry.manual && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: `${EraPanel_module_css_default.msg} ${EraPanel_module_css_default.tiny}`,
						"data-testid": "era-entry-manual",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: t("entryManualTitle") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: EraPanel_module_css_default.hint,
							children: t("entryManual", { manual: entry.manual })
						})]
					}),
					entry.blockers.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: `${EraPanel_module_css_default.msg} ${EraPanel_module_css_default.tiny}`,
						role: "alert",
						"data-testid": "era-entry-blockers",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: t("entryNotReady") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
							className: EraPanel_module_css_default.changes,
							children: entry.blockers.map((blocker) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", { children: blocker }, blocker))
						})]
					}),
					inputs.length === 0 ? entry.prompt.channel !== "builtin" && entry.prompt.channel !== "none" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: EraPanel_module_css_default.muted,
						children: t("noInputs")
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: EraPanel_module_css_default.form,
						children: inputs.map((input) => {
							const raw = values[input.id];
							const problem = problems.find((item) => item.id === input.id);
							const problemText = problem !== void 0 && showProblem(input.id) ? t(`f_${problem.code}`, {
								min: problem.min,
								max: problem.max
							}) : null;
							const label = `${input.label || input.id}${input.required ? " *" : ""}`;
							const id = fieldId(input.id);
							const state = stateOf(input, raw);
							const hintParts = [input.channel === "argv" && input.type !== "file" ? t("channel_argv") : "", input.help].filter(Boolean);
							if (input.type === "int" || input.type === "number") {
								if (input.min !== null || input.max !== null) hintParts.push(t("rangeHint", {
									min: input.min ?? "−∞",
									max: input.max ?? "+∞"
								}));
							}
							if (input.default !== null && input.default !== void 0) hintParts.push(t("defaultHint", { value: String(input.default) }));
							const undo = state.undo ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: EraPanel_module_css_default.link,
								onClick: () => onChange(input.id, void 0),
								children: t("omitAgain")
							}) : null;
							const sent = /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: EraPanel_module_css_default.hint,
								children: [state.text, undo && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [" · ", undo] })]
							});
							if (input.type === "flag") return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: EraPanel_module_css_default.field,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										className: EraPanel_module_css_default.inline,
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(CheckInput, {
											checked: raw === true,
											onChange: (event) => onChange(input.id, event.target.checked),
											onBlur: () => onBlur(input.id)
										}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											id,
											className: EraPanel_module_css_default.fieldLabel,
											children: label
										})]
									}),
									input.help && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: EraPanel_module_css_default.hint,
										children: input.help
									}),
									problemText && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: EraPanel_module_css_default.fieldError,
										children: problemText
									})
								]
							}, input.id);
							if (input.type === "file") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PathField, {
								t,
								id,
								label,
								hint: hintParts.join(" · "),
								error: problemText ?? fileFault(input.id),
								value: typeof raw === "string" ? raw : "",
								onChange: (path) => onChange(input.id, path),
								onBlur: () => onBlur(input.id),
								mode: "file",
								target: { name: target.name },
								wide: true,
								buttonLabel: t("pickFileOn", { name: target.name })
							}, input.id);
							return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Field, {
								id,
								label,
								hint: hintParts.join(" · "),
								error: problemText,
								wide: input.type === "text",
								children: [input.type === "text" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextArea, {
									rows: 4,
									value: typeof raw === "string" ? raw : "",
									placeholder: input.required ? "" : t("usesDefault"),
									onChange: (event) => onChange(input.id, event.target.value),
									onBlur: () => onBlur(input.id)
								}) : input.type === "choice" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(SelectInput, {
									value: typeof raw === "string" ? raw : "",
									onChange: (event) => onChange(input.id, event.target.value),
									onBlur: () => onBlur(input.id),
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
										value: "",
										children: t("usesDefault")
									}), input.choices.map((choice) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
										value: choice,
										children: choice
									}, choice))]
								}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(NumberInput, {
									value: typeof raw === "string" || typeof raw === "number" ? String(raw) : "",
									min: input.min ?? void 0,
									max: input.max ?? void 0,
									step: input.type === "int" ? 1 : "any",
									placeholder: input.default === null || input.default === void 0 ? "" : String(input.default),
									onChange: (event) => onChange(input.id, event.target.value),
									onBlur: () => onBlur(input.id)
								}), sent]
							}, input.id);
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
						className: EraPanel_module_css_default.details,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("summary", { children: t("launchInfo") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dl", {
								className: EraPanel_module_css_default.kv,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("source") }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dd", { children: [
										entry.source.label,
										" · ",
										t("version"),
										" ",
										entry.source.version,
										entry.source.commit ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
											className: EraPanel_module_css_default.mono,
											children: [" · ", entry.source.commit]
										}) : ""
									] }),
									entry.interpreter && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("interpreter") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
										className: `${EraPanel_module_css_default.mono} ${EraPanel_module_css_default.wrap}`,
										children: entry.interpreter
									})] }),
									entry.launch && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("command") }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
											className: `${EraPanel_module_css_default.mono} ${EraPanel_module_css_default.wrap}`,
											children: entry.launch.command.join(" ")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("workingDir") }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
											className: EraPanel_module_css_default.mono,
											children: entry.launch.cwd
										})
									] }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("outputDir") }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
										className: EraPanel_module_css_default.mono,
										children: entry.outputs.root
									}),
									entry.credential && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("credential") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dd", { children: [entry.credential.label, /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										className: EraPanel_module_css_default.muted,
										children: [
											" ",
											"· ",
											entry.credential.kind === "env" ? entry.credential.name : entry.credential.path,
											" ·",
											" ",
											entry.credential.present === null ? t("notProvided") : entry.credential.present ? t("credentialPresent") : t("credentialAbsent")
										]
									})] })] }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("entryId") }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
										className: EraPanel_module_css_default.mono,
										children: entry.entry_id
									})
								]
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
							}),
							entry.manual && entry.launchable && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: EraPanel_module_css_default.muted,
								children: t("byHand", { manual: entry.manual })
							})
						]
					})
				]
			});
		}
		// src/client/pages/NewExperimentPage.tsx
		const MAX_ROUNDS = 999;
		/**
		* The new-experiment page: one machine, one project, what that project asks for, and the button
		* that starts it — always saying where. It is independent of the run being looked at: a run may
		* be going on machine A while this page prepares one for machine B.
		*
		* The form is a draft that belongs to (machine, project, version). It survives leaving the page
		* — to fix a server, to look something up — and comes back with what was typed, what was open
		* and where the focus was.
		*/
		function NewExperimentPage({ api, t, targets, settings, memory, runs, openTab }) {
			const snapshot = useStore(runs);
			const panel = useStore(memory);
			const request = panel.compose ?? {};
			const exists = (name) => name !== void 0 && name !== null && targets.some((target) => target.name === name);
			const targetName = [
				request.target,
				panel.composerLast?.target,
				settings?.defaultTarget
			].find(exists) ?? targets[0]?.name ?? null;
			const target = targets.find((item) => item.name === targetName) ?? null;
			const catalog = targetName === null ? void 0 : snapshot.catalog[targetName];
			const choice = request.project ?? panel.composerLast?.project ?? (catalog?.entries ? defaultEntry(catalog.entries) : "");
			const project = (0, react.useMemo)(() => {
				const parsed = parseChoice(choice);
				if (parsed === null) return {
					choice,
					entry: null,
					task: void 0,
					waiting: null,
					version: ""
				};
				if (parsed.kind === "task") {
					const task = targetName === null ? void 0 : runs.taskOf(targetName, parsed.id);
					return {
						choice,
						entry: null,
						task,
						waiting: null,
						version: task?.version ?? ""
					};
				}
				const entry = targetName === null ? void 0 : runs.entryOf(targetName, parsed.id);
				if (entry === void 0 && (catalog === void 0 || catalog.entries === null)) return {
					choice,
					entry: null,
					task: void 0,
					waiting: catalog?.needsUpgrade ? t("upgradeNotice") : t("readingProjects", { name: targetName ?? "" }),
					version: ""
				};
				return {
					choice,
					entry: entry ?? null,
					task: void 0,
					waiting: null,
					version: entry?.source.version ?? ""
				};
			}, [
				choice,
				targetName,
				catalog,
				runs,
				t
			]);
			(0, react.useEffect)(() => {
				if (targetName !== null && choice !== "") memory.setComposerLast({
					target: targetName,
					project: choice
				});
			}, [
				memory,
				targetName,
				choice
			]);
			(0, react.useEffect)(() => {
				if (targetName !== null && target?.online) runs.ensureCatalog(targetName);
			}, [
				runs,
				targetName,
				target?.online
			]);
			const draft = memory.draft(targetName ?? "", choice, project.version) ?? newDraft(targetName ?? "", choice, project.version);
			const put = (patch) => memory.putDraft({
				...draft,
				...patch,
				updatedAt: Date.now()
			});
			const [blurred, setBlurred] = (0, react.useState)(/* @__PURE__ */ new Set());
			const [attempted, setAttempted] = (0, react.useState)(false);
			const [sending, setSending] = (0, react.useState)(false);
			const [fileChecks, setFileChecks] = (0, react.useState)({});
			const [checking, setChecking] = (0, react.useState)(false);
			const focusId = panel.composerUi.focus;
			const machine = target?.name ?? "";
			const problems = project.entry ? formProblems(project.entry, draft.values) : [];
			const showProblem = (inputId) => attempted || blurred.has(inputId);
			const roundsProblem = (() => {
				if (!project.task) return null;
				const text = draft.iterations.trim();
				if (text === "") return null;
				const parsed = Number.parseInt(text, 10);
				return Number.isFinite(parsed) && parsed > 0 && parsed <= MAX_ROUNDS ? null : t("v_rounds");
			})();
			/** Asks the machine about the typed file paths (`ids`: some of them; `values`: where to read them, the draft's by default); the first that is not usable there, or null. */
			const checkPaths = async (ids, values = draft.values) => {
				const wanted = (project.entry?.inputs ?? []).filter((input) => input.type === "file" && input.origin !== "service" && (ids === void 0 || ids.includes(input.id)));
				if (targetName === null || wanted.length === 0) return null;
				const checks = await checkFiles(wanted, values, (folder) => api.fsList({
					target: targetName,
					path: folder,
					files: true
				}));
				setFileChecks((current) => {
					const next = { ...current };
					for (const check of checks) next[check.id] = check;
					return next;
				});
				const first = checks.find((check) => check.problem !== null);
				return first === void 0 ? null : first.id;
			};
			/** What is wrong with a typed file path, while the field still holds the path that was checked. */
			const fileFault = (inputId) => {
				const check = fileChecks[inputId];
				return check !== void 0 && check.value === draft.values[inputId] ? fileProblemText(check, t, machine) : null;
			};
			const changeTarget = (name) => {
				const entry = runs.entryOf(name, project.entry?.entry_id ?? "") ?? null;
				const carried = carryToTarget(draft, entry);
				if (draft.label !== "" || draft.iterations !== "" || Object.keys(carried).length > 0 || draft.origin !== null) memory.putDraft({
					...newDraft(name, choice, entry?.source.version ?? project.version),
					values: carried,
					label: draft.label,
					iterations: draft.iterations,
					origin: draft.origin
				});
				memory.patchCompose({ target: name });
				memory.setComposerLast({
					target: name,
					project: choice
				});
				setBlurred(/* @__PURE__ */ new Set());
				setAttempted(false);
			};
			const changeChoice = (next) => {
				memory.patchCompose({
					project: next,
					fromRun: void 0
				});
				memory.setComposerLast({
					target: targetName ?? "",
					project: next
				});
				setBlurred(/* @__PURE__ */ new Set());
				setAttempted(false);
			};
			const source = request.fromRun ?? null;
			(0, react.useEffect)(() => {
				if (source === null) return;
				const origin = {
					title: source.title,
					target: source.target,
					runId: source.run.run_id,
					sample: source.sample,
					at: source.at
				};
				if (draft.origin === null) put({ origin: {
					...origin,
					notes: project.waiting === null ? [] : [{ kind: "unread" }]
				} });
				if (project.waiting !== null) return;
				const plan = reuseOf(source.run, project.entry);
				put({
					values: plan.values,
					origin: {
						...origin,
						notes: plan.notes
					}
				});
				memory.patchCompose({ fromRun: void 0 });
				const carriedFiles = (project.entry?.inputs ?? []).filter((input) => input.type === "file" && input.origin !== "service").map((input) => input.id);
				const mustFill = refillFirst(plan.notes) ?? (project.entry === null ? null : formProblems(project.entry, plan.values)[0]?.id ?? null);
				if (mustFill !== null) memory.setComposerUi({ focus: fieldId(mustFill) });
				checkPaths(carriedFiles, plan.values).then((elsewhere) => {
					const active = globalThis.document?.activeElement;
					const typing = active !== null && active !== void 0 && "closest" in active && active.closest("[data-testid=\"era-compose\"] input, [data-testid=\"era-compose\"] textarea") !== null;
					if (mustFill === null && elsewhere !== null && !typing) memory.setComposerUi({ focus: fieldId(elsewhere) });
				});
			}, [
				source,
				project.waiting,
				project.entry
			]);
			const submit = async () => {
				if (sending || targetName === null) return;
				setAttempted(true);
				setBlurred(new Set(project.entry?.inputs.map((input) => input.id) ?? []));
				if (problems.length > 0) {
					memory.setComposerUi({ focus: problems[0] === void 0 ? null : fieldId(problems[0].id) });
					return;
				}
				if (roundsProblem !== null) {
					memory.setComposerUi({ focus: "era-field-rounds" });
					return;
				}
				setChecking(true);
				const elsewhere = await checkPaths();
				setChecking(false);
				if (elsewhere !== null) {
					memory.setComposerUi({ focus: fieldId(elsewhere) });
					return;
				}
				const label = draft.label.trim();
				setSending(true);
				memory.closeCompose();
				try {
					if (project.entry !== null) {
						if (await runs.startEntry(project.entry, draft.values, {
							target: targetName,
							label: label === "" ? void 0 : label
						}) !== null) memory.dropDraft(targetName, choice, project.version);
						else if (runs.get().submitting === null) memory.openCompose({
							target: targetName,
							project: choice
						});
					} else if (project.task !== void 0) {
						const parsed = Number.parseInt(draft.iterations.trim(), 10);
						if (await runs.createRun({
							task_id: project.task.id,
							...Number.isFinite(parsed) && parsed > 0 ? { iterations: parsed } : {},
							...label === "" ? {} : { label }
						}, targetName, project.task.title) !== null) memory.dropDraft(targetName, choice, project.version);
						else memory.openCompose({
							target: targetName,
							project: choice
						});
					}
				} finally {
					setSending(false);
				}
			};
			const entry = project.entry;
			const startLabel = t("startOn", { name: machine });
			const blocked = entry !== null && (!entry.ready || entry.blockers.length > 0 || !entry.launchable);
			const online = target?.online === true;
			const roundsId = "era-field-rounds";
			const listed = catalog?.entries ?? [];
			const mine = listed.filter((item) => item.origin === "user");
			const official = listed.filter((item) => item.origin !== "user");
			const tasks = (catalog?.tasks ?? []).filter((item) => item.archived !== true);
			const origin = draft.origin;
			const notes = origin === null ? [] : reuseNotes(origin.notes, origin.target, targetName);
			const sourceMachine = origin !== null && targets.some((item) => item.name === origin.target);
			const backToSource = () => {
				if (origin === null) return;
				memory.closeCompose();
				memory.showPane("detail");
				if (origin.sample) runs.openSample();
				else runs.openRun(origin.target, origin.runId);
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.page,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: EraPanel_module_css_default.apart,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h1", { children: t("newExperiment") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
						type: "button",
						className: EraPanel_module_css_default.link,
						onClick: () => openTab("projects"),
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: "Layers" }),
							" ",
							t("backToProjects")
						]
					})]
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("form", {
					className: EraPanel_module_css_default.compose,
					onSubmit: (event) => {
						event.preventDefault();
						submit();
					},
					"data-testid": "era-compose",
					noValidate: true,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.fields,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("runLocation"),
								id: "era-field-target",
								hint: online ? void 0 : target === null ? void 0 : t("targetOffline"),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SelectInput, {
									value: machine,
									onChange: (event) => changeTarget(event.target.value),
									children: targets.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("option", {
										value: item.name,
										children: [item.name, item.online ? "" : ` (${t("targetOffline")})`]
									}, item.name))
								})
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("project"),
								id: "era-field-project",
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(SelectInput, {
									value: choice,
									onChange: (event) => changeChoice(event.target.value),
									children: [
										choice === "" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: "",
											disabled: true,
											children: listed.length > 0 || tasks.length > 0 ? t("pickEntry") : t("noEntries")
										}),
										mine.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("optgroup", {
											label: t("groupMine"),
											children: mine.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("option", {
												value: ofEntry(item),
												title: item.blockers.join("\n") || item.summary,
												children: [item.title, item.ready ? "" : ` (${t("taskNotReady")})`]
											}, item.entry_id))
										}),
										official.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("optgroup", {
											label: t("groupOfficial"),
											children: official.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("option", {
												value: ofEntry(item),
												title: item.blockers.join("\n") || item.summary,
												children: [item.title, item.ready ? "" : ` (${t("taskNotReady")})`]
											}, item.entry_id))
										}),
										tasks.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("optgroup", {
											label: t("legacyTasks"),
											children: tasks.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("option", {
												value: ofTask(item),
												disabled: !item.ready,
												title: item.blockers.join("\n"),
												children: [item.title, item.ready ? "" : ` (${t("taskNotReady")})`]
											}, item.id))
										})
									]
								})
							})]
						}),
						project.waiting !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: EraPanel_module_css_default.muted,
							"data-testid": "era-compose-waiting",
							children: project.waiting
						}),
						origin !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: `${EraPanel_module_css_default.box} ${EraPanel_module_css_default.tiny}`,
							"data-testid": "era-compose-origin",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: EraPanel_module_css_default.apart,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: origin.sample ? t("reuseFromSample") : t("reuseFromRun", { title: origin.title }) }), (origin.sample || sourceMachine) && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: EraPanel_module_css_default.link,
										onClick: backToSource,
										"data-testid": "era-open-source",
										children: origin.sample ? t("viewSample") : t("viewSourceRun")
									})]
								}),
								!origin.sample && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: EraPanel_module_css_default.muted,
									children: t("reuseWhere", {
										name: origin.target,
										time: fmtWhen(origin.at)
									})
								}),
								notes.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
									className: EraPanel_module_css_default.changes,
									"data-testid": "era-reuse-notes",
									children: notes.map((note, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", { children: reuseNoteText(note, t, origin.sample) }, index))
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: EraPanel_module_css_default.hint,
									children: t("reuseIsNew")
								})
							]
						}),
						entry === null && project.task === void 0 && project.waiting === null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: EraPanel_module_css_default.muted,
							"data-testid": "era-compose-missing",
							children: t("composeProjectMissing")
						}),
						entry !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [entry.summary && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: EraPanel_module_css_default.muted,
							children: entry.summary
						}), blocked ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: `${EraPanel_module_css_default.msg} ${EraPanel_module_css_default.tiny}`,
							role: "alert",
							"data-testid": "era-compose-blocked",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: t("projectNotReady") }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
									className: EraPanel_module_css_default.changes,
									children: entry.blockers.map((blocker) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", { children: blocker }, blocker))
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: EraPanel_module_css_default.row,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: EraPanel_module_css_default.button,
										onClick: () => openTab("projects"),
										children: entry.launchable ? t("viewMissing") : t("viewSteps")
									}), !online && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: EraPanel_module_css_default.button,
										onClick: () => memory.addMachine(target?.kind === "local" ? "local" : "ssh"),
										children: t("connectServer")
									})]
								})
							]
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.readyNote,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: "CircleCheck" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: EraPanel_module_css_default.okText,
								children: entry.credential ? t("projectReadyModel") : t("projectReady")
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(EntryStartForm, {
							entry,
							values: draft.values,
							problems,
							showProblem,
							onChange: (id, value) => put({ values: {
								...draft.values,
								[id]: value
							} }),
							onBlur: (id) => {
								setBlurred((current) => new Set(current).add(id));
								checkPaths([id]);
							},
							target: { name: machine },
							focusId,
							onFocused: () => memory.setComposerUi({ focus: null }),
							fileFault,
							t
						})] })] }),
						project.task !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.form,
							"data-testid": "era-legacy-run-form",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
								className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.muted}`,
								children: [
									t("originPlugin"),
									" · ",
									t("legacyRunsNote")
								]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("iterations"),
								id: roundsId,
								hint: project.task.default_iterations === null ? void 0 : t("defaultHint", { value: String(project.task.default_iterations) }),
								error: attempted ? roundsProblem : null,
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(NumberInput, {
									min: 1,
									max: MAX_ROUNDS,
									value: draft.iterations,
									onChange: (event) => put({ iterations: event.target.value })
								})
							})]
						}),
						(entry !== null || project.task !== void 0) && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("experimentName"),
							id: "era-field-label",
							hint: t("experimentNameHint"),
							wide: true,
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
								value: draft.label,
								maxLength: 200,
								placeholder: entry?.title ?? project.task?.title ?? "",
								onChange: (event) => put({ label: event.target.value }),
								onBlur: () => memory.setComposerUi({ focus: "era-field-label" })
							})
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: `${EraPanel_module_css_default.apart} ${EraPanel_module_css_default.divider} ${EraPanel_module_css_default.composeFoot}`,
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "submit",
								className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary} ${EraPanel_module_css_default.buttonLarge}`,
								disabled: sending || checking || !online || (entry !== null ? blocked : project.task === void 0 || !project.task.ready),
								"data-testid": "era-start",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: "Play" }),
									" ",
									sending ? t("starting") : startLabel
								]
							})
						})
					]
				})]
			});
		}
		// src/client/pages/ExperimentsPage.tsx
		/**
		* Brings a file of a run back whole as a stream, whatever its size. Where it goes is asked
		* first, while the click that asked for it still counts; a browser without that dialog gets the
		* file offered once it is all there. A user who changes their mind in the dialog fetches nothing.
		*/
		async function saveWholeFile(api, runId, path, target) {
			const scope = globalThis.window;
			const picker = typeof scope?.showSaveFilePicker === "function" ? scope.showSaveFilePicker.bind(scope) : null;
			await saveStream(downloadName(path), () => api.streamFile(runId, path, target), picker === null ? null : async (suggested) => {
				try {
					return await picker({ suggestedName: suggested });
				} catch (error) {
					if (error instanceof DOMException && error.name === "AbortError") return null;
					throw error;
				}
			});
		}
		/** `now`, refreshed while `active`, for something that is waited on. */
		function useNow(active, everyMs = 5e3) {
			const [now, setNow] = (0, react.useState)(() => Date.now());
			(0, react.useEffect)(() => {
				if (!active) return;
				const timer = setInterval(() => setNow(Date.now()), everyMs);
				return () => clearInterval(timer);
			}, [active, everyMs]);
			return now;
		}
		/** A start that was sent: what was sent, and — once its answer was lost — how it is asked about. */
		function Submitting({ submit, onConfirm, onAbandon, t }) {
			const entries = Object.entries(submit.inputs ?? {});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: EraPanel_module_css_default.runDetail,
				"data-testid": "era-submitting",
				"aria-live": "polite",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("header", {
						className: EraPanel_module_css_default.detailHead,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.tiny,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h1", {
								className: EraPanel_module_css_default.detailTitle,
								children: submit.entryTitle
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: EraPanel_module_css_default.muted,
								children: submit.target
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(StateBadge, {
							phase: "running",
							t
						})]
					}),
					submit.unconfirmed ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: `${EraPanel_module_css_default.msg} ${EraPanel_module_css_default.tiny}`,
						role: "status",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: t("submitUnconfirmed") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: EraPanel_module_css_default.hint,
								children: t("submitUnconfirmedText", { name: submit.target })
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: EraPanel_module_css_default.row,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
									onClick: onConfirm,
									"data-testid": "era-confirm-submit",
									children: t("askAgainSameRequest")
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: EraPanel_module_css_default.button,
									onClick: onAbandon,
									children: t("giveUpAndRefresh")
								})]
							})
						]
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.tiny,
						role: "status",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.row,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: EraPanel_module_css_default.spinner,
								"aria-hidden": "true"
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: t("submitting") })]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: EraPanel_module_css_default.hint,
							children: submit.attempts > 1 ? t("submittingAgain", { n: submit.attempts }) : t("submittingText", { name: submit.target })
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
						className: EraPanel_module_css_default.details,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("summary", { children: t("viewSubmission") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dl", {
							className: EraPanel_module_css_default.kv,
							children: [
								submit.label !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("experimentName") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: submit.label })] }),
								entries.map(([id, value]) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: id }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
									className: EraPanel_module_css_default.mono,
									children: typeof value === "string" ? value.length > 120 ? `${value.slice(0, 120)}…` : value : String(value)
								})] }, id)),
								submit.requestId !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("requestId") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
									className: EraPanel_module_css_default.mono,
									children: submit.requestId
								})] })
							]
						})]
					})
				]
			});
		}
		/**
		* The "实验" place: the new-experiment page while one is being prepared, else the desk. Which
		* of the two is chosen here, before any other hook runs: opening or closing the page must not
		* change how many hooks a component calls (React stops rendering the whole slot on that).
		*/
		function ExperimentsPage(props) {
			const panel = useStore(props.memory);
			return panel.compose !== null ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(NewExperimentPage, { ...props }) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ExperimentDesk, {
				...props,
				panel
			});
		}
		/**
		* The runs of every machine beside the one being looked at. The first time this is anything to a
		* user, it offers one action (run the official self-test). What is looked at and where a new
		* experiment would run are two things: stopping, opening and downloading always name the machine
		* the run lives on.
		*/
		function ExperimentDesk(props) {
			const { t, targets, settings, memory, runs: store, openTab, reload, api, notice, panel } = props;
			const snapshot = useStore(store);
			const signature = targets.map((target) => `${target.name}:${target.online}:${target.health?.upstream?.state ?? ""}`).join("|");
			const seen = (0, react.useRef)(null);
			(0, react.useEffect)(() => {
				const changed = seen.current !== null && seen.current !== signature;
				seen.current = signature;
				if (changed) {
					for (const target of targets) if (target.online) store.ensureCatalog(target.name, true);
				}
			}, [
				signature,
				store,
				targets
			]);
			const { onboarding } = panel;
			const { historyLoaded } = snapshot;
			const hasRuns = snapshot.runs.length > 0;
			(0, react.useEffect)(() => {
				if (onboarding === null && historyLoaded && hasRuns) memory.finishOnboarding(true);
			}, [
				onboarding,
				historyLoaded,
				hasRuns,
				memory
			]);
			const namesOf = (0, react.useCallback)((run) => store.namesOf(run), [store]);
			const shown = (0, react.useMemo)(() => filterRuns(snapshot.runs, panel.filter, namesOf), [
				snapshot.runs,
				panel.filter,
				namesOf
			]);
			const selected = snapshot.selected;
			const detailPane = (0, react.useRef)(null);
			(0, react.useEffect)(() => {
				detailPane.current?.scrollTo({ top: 0 });
			}, [
				selected?.target,
				selected?.runId,
				snapshot.detail?.sample
			]);
			const among = (runs) => selected !== null && runs.some((run) => run.target === selected.target && run.run_id === selected.runId);
			const selectedHidden = among(snapshot.runs) && !among(shown);
			const open = (run) => {
				store.select(run.target, run.run_id);
				memory.showPane("detail");
			};
			const look = (run) => store.select(run.target, run.run_id);
			const reconnect = () => {
				store.resync();
				reload();
			};
			const anyOnline = targets.some((target) => target.online);
			const selfTestMachine = targets.find((target) => target.kind === "local") ?? targets.find((target) => target.name === settings?.defaultTarget) ?? targets.find((target) => target.online) ?? targets[0] ?? null;
			const waiting = (0, react.useRef)(null);
			const now = useNow(selfTestMachine !== null && !selfTestMachine.online && selfTestMachine.detail === null);
			if (selfTestMachine === null || selfTestMachine.online || selfTestMachine.detail !== null) waiting.current = null;
			else if (waiting.current === null || waiting.current.name !== selfTestMachine.name) waiting.current = {
				name: selfTestMachine.name,
				since: now
			};
			if (onboarding === null && historyLoaded && !hasRuns && anyOnline && selfTestMachine !== null && snapshot.detail?.sample !== true) {
				const state = selfTestState({
					machine: selfTestMachine,
					catalog: store.catalogOf(selfTestMachine.name),
					waitedMs: now - (waiting.current?.since ?? now)
				});
				const start = () => {
					store.startSelfTest(selfTestMachine.name).then((created) => {
						if (created === null) return;
						memory.finishOnboarding(true);
						memory.showPane("detail");
					});
				};
				return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Welcome, {
					state,
					machine: selfTestMachine,
					launcher: settings?.targets.find((target) => target.name === selfTestMachine.name)?.pythonBin ?? "",
					checkedAt: snapshot.statusAt,
					busy: snapshot.submitting !== null,
					onStart: start,
					onProjects: () => {
						memory.showPane("list");
						openTab("projects");
					},
					onServers: (kind) => memory.addMachine(kind),
					onRecheck: () => {
						store.ensureCatalog(selfTestMachine.name, true);
						reload();
					},
					t
				});
			}
			if (targets.length === 0) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: `${EraPanel_module_css_default.detailEmpty} ${EraPanel_module_css_default.muted}`,
				"data-testid": "era-no-targets",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: t("noTargets") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: EraPanel_module_css_default.row,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
						onClick: () => memory.addMachine("local"),
						"data-testid": "era-setup-local",
						children: t("setUpLocal")
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: EraPanel_module_css_default.button,
						onClick: () => memory.addMachine("ssh"),
						children: t("connectServer")
					})]
				})]
			});
			const detail = snapshot.detail;
			const machine = detail === null ? void 0 : targets.find((target) => target.name === detail.target);
			const reachable = detail?.sample === true || machine?.online === true && detail?.lost !== true;
			const phase = phaseOf({
				run: detail?.run ?? null,
				upstream: detail?.upstream ?? null,
				reachable,
				stopRequested: detail === null ? false : store.isStopRequested(detail.target, detail.runId),
				notFound: detail?.notFound ?? false
			});
			const own = detail?.run !== null && detail?.run !== void 0 && isUpstream(detail.run);
			const saveWhole = detail !== null && detail.sample !== true && own && machine?.health?.capabilities?.includes("file-stream") === true && detail.run !== null ? (path) => saveWholeFile(api, detail.runId, path, detail.target) : null;
			const pane = (() => {
				if (snapshot.submitting !== null && (detail === null || detail.run === null)) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Submitting, {
					submit: snapshot.submitting,
					onConfirm: () => void store.confirmSubmit(),
					onAbandon: () => void store.abandonSubmit(),
					t
				});
				if (detail !== null) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(RunDetail, {
					detail,
					phase,
					entry: detail.sample ? SAMPLE_ENTRY : own && detail.run !== null ? store.entryOf(detail.target, detail.run.entry_id) ?? null : null,
					entryRead: detail.sample || store.entries(detail.target) !== null,
					task: detail.run !== null && !own ? store.taskOf(detail.target, detail.run.task_id) : void 0,
					names: detail.sample ? {
						title: t("sampleTitle"),
						project: SAMPLE_ENTRY.title,
						kind: "official"
					} : detail.run === null ? {
						title: "",
						project: "",
						kind: "legacy"
					} : namesOf({
						...detail.run,
						target: detail.target,
						syncedAt: 0,
						stale: false
					}),
					machine,
					runs: store,
					memory,
					saveWhole,
					loadFile: (path, maxBytes) => {
						if (detail.sample) {
							const file = sampleFile(path);
							return file === null ? Promise.reject(new Error(t("sampleFileNotIncluded"))) : Promise.resolve(file);
						}
						return api.file(detail.runId, path, detail.target, void 0, maxBytes);
					},
					onBack: () => memory.showPane("list"),
					onProjects: () => {
						memory.showPane("list");
						openTab("projects");
					},
					onConditions: (entryId) => {
						memory.showPane("list");
						memory.setFocusProject(entryId);
						openTab("projects");
					},
					onReconnect: reconnect,
					notice,
					t
				});
				if (hasRuns || snapshot.historyLoading) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: `${EraPanel_module_css_default.detailEmpty} ${EraPanel_module_css_default.muted}`,
					"data-testid": "era-no-run",
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: snapshot.historyLoading ? t("readingHistory") : t("noRun") })
				});
				return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: `${EraPanel_module_css_default.detailEmpty} ${EraPanel_module_css_default.tiny}`,
					"data-testid": "era-empty-history",
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: t("emptyRuns") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.row,
						children: [selfTestMachine !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
							"data-testid": "era-self-test-again",
							onClick: () => {
								if (selfTestMachine === null) return;
								store.ensureCatalog(selfTestMachine.name, true).then(() => store.startSelfTest(selfTestMachine.name)).then((created) => {
									if (created !== null) memory.showPane("detail");
								});
							},
							children: selfTestMachine.kind === "local" ? t("runSelfTestLocal") : t("runSelfTestOn", { name: selfTestMachine.name })
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: EraPanel_module_css_default.button,
							onClick: () => openTab("projects"),
							children: t("chooseProject")
						})]
					})]
				});
			})();
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: `${EraPanel_module_css_default.split} ${panel.pane === "detail" ? EraPanel_module_css_default.showDetail : EraPanel_module_css_default.showList}`,
				"data-testid": "era-desk",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(RunList, {
					runs: shown,
					total: snapshot.runs.length,
					selected,
					names: namesOf,
					filter: panel.filter,
					onFilter: (patch) => {
						const next = {
							...panel.filter,
							...patch
						};
						memory.setFilter(next);
						store.setFilter(next);
					},
					onSelect: look,
					onOpen: open,
					machines: targets,
					offline: unreachable(snapshot.runs, targets),
					selectedHidden,
					onShowSelected: () => {
						memory.setFilter({
							status: "all",
							target: "all",
							query: ""
						});
						store.setFilter({
							status: "all",
							target: "all",
							query: ""
						});
					},
					loaded: snapshot.historyLoaded,
					more: moreOf(snapshot.more, panel.filter.target),
					loadingMore: snapshot.loadingMore,
					onLoadMore: () => void store.loadMore(),
					t
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					ref: detailPane,
					className: EraPanel_module_css_default.detailPane,
					children: pane
				})]
			});
		}
		// src/client/components/RegistrationWizard.tsx
		/**
		* "登记我的项目": a project of the user's own, registered on a machine in five steps — choose the
		* machine, find the project and what starts it, say which inputs and outputs it takes, look at
		* the source fingerprint, save and verify.
		*
		* Registering a project and starting an experiment are two different things: nothing here runs
		* the project. The machine it lives on reads its files, computes their digests (the entry's
		* version) and says whether the entry would be ready there. What is written is one descriptor,
		* in the folder of that machine's own descriptors, and only when the user asks for it.
		*
		* Like the task form, a step is looked over before the form leaves it and the first field with
		* something to fix gets the focus. What the machine says of a draft leads back to the step that
		* asks for the field it names. The form itself — draft, step, the machine's word — lives in the
		* panel's memory, so leaving the tab and coming back finds it as it was.
		*/
		const STEPS = [
			"regStep1",
			"regStep2",
			"regStep3",
			"regStep4",
			"regStep5"
		];
		const LAST = STEPS.length;
		const INPUT_TYPES = [
			"text",
			"int",
			"number",
			"choice",
			"flag",
			"file"
		];
		const CHANNELS = [
			"argv",
			"stdin",
			"file"
		];
		const AGGREGATES = [
			"",
			"max",
			"min",
			"mean",
			"each"
		];
		/** The keys of step 3 that lie folded away: a problem in them opens the fold. */
		const FOLDED = [
			"credential",
			"credentialName",
			"envs",
			"metrics"
		];
		const folded = (problem) => FOLDED.some((key) => problem.startsWith(`3:${key}`));
		/** One explicit input as a line: how it is handed over, its name, its kind, whether it must be given. */
		function inputLine(input, t) {
			return [
				input.channel === "argv" ? input.flag : t(`regChannel_${input.channel}`),
				input.label || input.id,
				`(${t(`regType_${input.type}`)})`,
				input.required ? t("regInputRequired") : "",
				input.origin === "service" ? t("regFromService") : ""
			].filter((part) => part !== "").join(" ");
		}
		/** What stands between the entry and a start on this machine: nothing, or the conditions to see to. */
		function MachineState({ summary, t }) {
			const missing = summary.dependencies.filter((item) => !item.ok);
			if (summary.ready) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				className: EraPanel_module_css_default.okText,
				"data-testid": "era-reg-ready",
				children: t("regReadyHere")
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: t("regNotReadyHere", { n: summary.blockers.length + missing.length }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("ul", {
				className: EraPanel_module_css_default.changes,
				children: [summary.blockers.map((blocker) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", { children: blocker }, blocker)), missing.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", { children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: EraPanel_module_css_default.errorText,
						children: "✗"
					}),
					" ",
					item.label,
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						className: EraPanel_module_css_default.muted,
						children: [" · ", item.detail]
					})
				] }, `${item.kind}:${item.label}`))]
			})] });
		}
		/** The files whose digests are the entry's version, as the machine read them. */
		function Fingerprints({ view, t }) {
			if (view.fingerprints.length === 0) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
				className: EraPanel_module_css_default.muted,
				children: t("regNoFiles")
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: EraPanel_module_css_default.tableWrap,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("table", {
					className: `${EraPanel_module_css_default.table} ${EraPanel_module_css_default.tiny}`,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", {
							scope: "col",
							children: t("regFileName")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", {
							scope: "col",
							children: "sha256"
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("th", {
							scope: "col",
							children: t("regFileSize")
						})
					] }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("tbody", { children: view.fingerprints.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("tr", { children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
							className: EraPanel_module_css_default.mono,
							children: item.path
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", {
							className: `${EraPanel_module_css_default.mono} ${EraPanel_module_css_default.fingerprint}`,
							children: item.sha256
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("td", { children: fmtBytes(item.size_bytes) })
					] }, item.path)) })]
				})
			});
		}
		/** What the form would register, as the machine says it comes to: the entry, its folder, its command, its inputs. */
		function EntryFacts({ view, t }) {
			const summary = view.summary;
			if (summary === null) return null;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dl", {
				className: EraPanel_module_css_default.kv,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("regWillRun") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dd", { children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: summary.title }),
						" ",
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: EraPanel_module_css_default.muted,
							children: summary.entry_id
						})
					] })] }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("regProjectFolder") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
						className: EraPanel_module_css_default.mono,
						children: summary.root
					})] }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("regWorkingFolder") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
						className: EraPanel_module_css_default.mono,
						children: summary.launch === null ? t("needsJupyter") : workingFolder(summary.root, summary.launch.cwd)
					})] }),
					summary.launch !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("regCommand") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: summary.launch.command.map((part, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [index > 0 && " ", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", {
						className: EraPanel_module_css_default.mono,
						children: part
					})] }, index)) })] }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("regExplicitInputs") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: summary.inputs.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: EraPanel_module_css_default.muted,
						children: t("regNothingToRun")
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
						className: EraPanel_module_css_default.changes,
						children: summary.inputs.map((input) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", { children: inputLine(input, t) }, input.id))
					}) })] }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("regResultsFolder") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
						className: EraPanel_module_css_default.mono,
						children: summary.outputs.root
					})] }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("fileVersion") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
						className: EraPanel_module_css_default.mono,
						children: view.version === "" ? t("regNoVersion") : view.version
					})] })
				]
			});
		}
		function RegistrationWizard({ api, t, memory, targets, settings, needsUpgrade, onSaved, onConfigure }) {
			const form = useStore(memory).registration;
			const draft = form?.draft ?? {
				...emptyRegistration(""),
				target: ""
			};
			const step = form?.step ?? 1;
			const preview = form?.preview ?? null;
			const replace = form?.replace ?? false;
			const saved = form?.saved ?? null;
			const [tried, setTried] = (0, react.useState)(null);
			const [focus, setFocus] = (0, react.useState)(null);
			const [fold, setFold] = (0, react.useState)(false);
			const [checking, setChecking] = (0, react.useState)(false);
			const [problem, setProblem] = (0, react.useState)(null);
			/** What the machine said of a field, shown on the step that asks for it. */
			const [said, setSaid] = (0, react.useState)(null);
			const [saving, setSaving] = (0, react.useState)(false);
			const [folder, setFolder] = (0, react.useState)(null);
			/** The draft the machine was last asked about: a step is not asked twice for the same form. */
			const asked = (0, react.useRef)(null);
			const set = (patch) => memory.patchRegistration({
				...draft,
				...patch
			});
			const online = targets.filter((target) => target.online);
			const machine = targets.find((target) => target.name === draft.target) ?? null;
			const support = registrationSupport(machine, draft.target === "" ? false : needsUpgrade(draft.target));
			const offline = draft.target === "" || machine === null || !machine.online;
			const machineTarget = draft.target === "" ? void 0 : { name: draft.target };
			const all = problems$1(draft);
			const here = all.filter((problem) => problem.startsWith(`${step}:`));
			const stamp = draftStamp(draft);
			const stale = preview === null || preview.of !== stamp;
			const checked = stale || preview === null ? null : preview.view;
			const versioned = versionFiles(draft);
			(0, react.useEffect)(() => {
				if (focus === null) return;
				globalThis.document?.getElementById(focus)?.focus();
				setFocus(null);
			}, [focus]);
			(0, react.useEffect)(() => {
				const config = settings?.targets.find((item) => item.name === draft.target);
				if (config === void 0) {
					setFolder(null);
					return;
				}
				let current = true;
				api.targetDefaults(config).then((defaults) => {
					if (current) setFolder(defaults.entriesDir ?? null);
				}, () => {
					if (current) setFolder(null);
				});
				return () => {
					current = false;
				};
			}, [
				api,
				settings,
				draft.target
			]);
			const check = async () => {
				const of = stamp;
				asked.current = of;
				setChecking(true);
				setProblem(null);
				try {
					const view = await api.previewEntry(registrationBody(draft), draft.target);
					if (asked.current === of) memory.setRegistrationPreview({
						of,
						view
					});
				} catch (error) {
					if (asked.current === of) {
						memory.setRegistrationPreview(null);
						setProblem(describeError(error));
					}
				} finally {
					if (asked.current === of) setChecking(false);
				}
			};
			(0, react.useEffect)(() => {
				if (step !== 4 || offline || support === "no" || preview?.of === stamp || asked.current === stamp) return;
				check();
			}, [step, stamp]);
			const go = (to) => {
				memory.setRegistrationStep(to);
				setTried(null);
				setFocus(null);
			};
			/** "下一步": only the step it is on may refuse it, and it says where. */
			const next = () => {
				if (step === 1 && offline) {
					setTried(1);
					setFocus(fieldId$1("1:target"));
					return;
				}
				const first = here[0];
				if (first !== void 0) {
					if (folded(first)) setFold(true);
					setTried(step);
					setFocus(fieldId$1(first));
					return;
				}
				if (step === LAST || step === 4 && !canSave(checked, replace)) return;
				go(step + 1);
			};
			/** A step of the stepper: back is always allowed; forward only past steps that have nothing to fix. */
			const jump = (to) => {
				if (to <= step) {
					go(to);
					return;
				}
				const first = all.find((problem) => Number(problem.split(":")[0]) < to);
				if (first === void 0) {
					go(to);
					return;
				}
				const where = Number(first.split(":")[0]);
				if (folded(first)) setFold(true);
				memory.setRegistrationStep(where);
				setTried(where);
				setFocus(fieldId$1(first));
			};
			const save = async () => {
				setSaving(true);
				setProblem(null);
				try {
					const view = await api.registerEntry(registrationBody(draft, replace), draft.target);
					memory.setRegistrationSaved(view);
					onSaved(draft.target);
				} catch (error) {
					if (error instanceof EraApiError && error.status === 409 && error.code === "conflict") {
						memory.setRegistrationReplace(false);
						asked.current = null;
						memory.setRegistrationStep(4);
						check();
						return;
					}
					setProblem(describeError(error));
				} finally {
					setSaving(false);
				}
			};
			const finish = (configure) => {
				const target = draft.target;
				const entryId = saved?.summary?.entry_id ?? "";
				memory.closeRegistration();
				if (configure) onConfigure(target, entryId);
			};
			/** Why a field of this step is not acceptable, once the form was tried; nothing before that. */
			const fault = (key) => tried === step && all.includes(`${step}:${key}`) ? t(`regv_${key}`) : void 0;
			const inputFault = (index, key) => tried === 3 && all.includes(`3:inputs.${index}.${key}`) ? t(`regv_${key}`) : void 0;
			const metricFault = (index) => tried === 3 && all.includes(`3:metrics.${index}`) ? t("regv_metrics") : void 0;
			const brokenAt = (number) => (number === 1 ? tried === 1 && offline : all.some((problem) => problem.startsWith(`${number}:`))) && (number < step || number === step && tried === step);
			const saidHere = said !== null && said.step === step ? said : null;
			const setInputs = (inputs) => set({ inputs });
			const body = (() => {
				if (step === 1) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
						label: t("regMachine"),
						hint: folder === null ? t("regMachineWhy") : t("regMachineWhyDir", { dir: folder }),
						error: tried === 1 && offline ? t("regv_machine") : void 0,
						id: fieldId$1("1:target"),
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(SelectInput, {
							value: draft.target,
							onChange: (event) => {
								set(withTarget(draft, event.target.value));
								setTried(null);
							},
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: "",
									children: t("regPickMachine")
								}),
								online.map((target) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: target.name,
									children: target.name
								}, target.name)),
								draft.target !== "" && !online.some((target) => target.name === draft.target) && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: draft.target,
									children: draft.target
								})
							]
						})
					}),
					offline ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: EraPanel_module_css_default.muted,
						"data-testid": "era-reg-offline",
						children: machine === null || machine.online ? t("regPickMachine") : t("regOffline")
					}) : support === "no" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: `${EraPanel_module_css_default.msg} ${EraPanel_module_css_default.tiny}`,
						"data-testid": "era-reg-unsupported",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: t("regSupportNo") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: EraPanel_module_css_default.button,
							onClick: () => memory.openTab("servers"),
							children: t("goToServers")
						})]
					}) : support === "unknown" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: EraPanel_module_css_default.muted,
						children: t("regSupportUnknown")
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: EraPanel_module_css_default.okText,
						children: t("regSupportYes")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: `${EraPanel_module_css_default.muted} ${EraPanel_module_css_default.fieldWide}`,
						children: t("regIntro")
					})
				] });
				if (step === 2) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
						label: t("regName"),
						error: fault("title"),
						id: fieldId$1("2:title"),
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
							value: draft.title,
							onChange: (event) => set({ title: event.target.value })
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
						label: t("regEntryId"),
						hint: t("regEntryIdHint"),
						error: fault("entryId"),
						id: fieldId$1("2:entryId"),
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
							value: draft.entryId,
							onChange: (event) => set({ entryId: event.target.value.trim() }),
							spellCheck: false
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
						label: t("regSummary"),
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
							value: draft.summary,
							onChange: (event) => set({ summary: event.target.value })
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
						label: t("regSourceLabel"),
						hint: t("regSourceLabelHint"),
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
							value: draft.sourceLabel,
							onChange: (event) => set({ sourceLabel: event.target.value })
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(PathField, {
						t,
						label: t("regProjectFolder"),
						error: fault("root") ?? fault("rootAbsolute"),
						id: fieldId$1("2:root"),
						value: draft.root,
						onChange: (root) => set({ root }),
						target: machineTarget,
						wide: true
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(PathField, {
						t,
						label: t("regStartFile"),
						hint: t("regStartFileHint"),
						error: fault("startFile") ?? fault("startFileInside"),
						id: fieldId$1("2:startFile"),
						value: draft.startFile,
						onChange: (startFile) => set({ startFile }),
						mode: "file",
						target: machineTarget,
						wide: true
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
						label: t("regRunner"),
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(SelectInput, {
							value: draft.runner,
							onChange: (event) => set({ runner: event.target.value }),
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: "service-python",
									children: t("regRunnerService")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: "own-python",
									children: t("regRunnerOwn")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: "command",
									children: t("regRunnerCommand")
								})
							]
						})
					}),
					draft.runner === "own-python" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PathField, {
						t,
						label: t("regInterpreter"),
						error: fault("runner"),
						id: fieldId$1("2:runner"),
						value: draft.runnerPath,
						onChange: (runnerPath) => set({ runnerPath }),
						mode: "file",
						target: machineTarget
					}),
					draft.runner === "command" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
						label: t("regCommandName"),
						hint: t("regCommandNameHint"),
						error: fault("commandName"),
						id: fieldId$1("2:commandName"),
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
							value: draft.runnerPath,
							onChange: (event) => set({ runnerPath: event.target.value }),
							spellCheck: false
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
						label: t("regCwd"),
						hint: t("regCwdHint"),
						error: fault("cwd"),
						id: fieldId$1("2:cwd"),
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
							value: draft.cwd,
							onChange: (event) => set({ cwd: event.target.value }),
							spellCheck: false
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
						label: t("regVersionFiles"),
						hint: t("regVersionFilesHint"),
						error: fault("versionFiles"),
						id: fieldId$1("2:versionFiles"),
						wide: true,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextArea, {
							rows: 3,
							value: draft.versionFiles,
							onChange: (event) => set({ versionFiles: event.target.value }),
							spellCheck: false
						})
					}),
					versioned.length > 0 && here.every((problem) => !problem.startsWith("2:versionFiles")) && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: `${EraPanel_module_css_default.hint} ${EraPanel_module_css_default.fieldWide}`,
						"data-testid": "era-reg-versioned",
						children: t("regVersioned", {
							n: versioned.length,
							files: versioned.join(t("sep"))
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
						label: t("regArgs"),
						hint: t("regArgsHint"),
						wide: true,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextArea, {
							rows: 2,
							value: draft.args,
							onChange: (event) => set({ args: event.target.value }),
							spellCheck: false
						})
					})
				] });
				if (step === 3) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
						label: t("regPrompt"),
						error: fault("promptInput"),
						id: fieldId$1("3:promptInput"),
						wide: true,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(SelectInput, {
							value: draft.prompt === "input" ? `input:${draft.promptInput}` : draft.prompt,
							onChange: (event) => {
								const value = event.target.value;
								if (value.startsWith("input:")) set({
									prompt: "input",
									promptInput: value.slice(6)
								});
								else set({ prompt: value });
							},
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: "none",
									children: t("regPromptNone")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: "builtin",
									children: t("regPromptBuiltin")
								}),
								draft.inputs.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("optgroup", {
									label: t("regPromptInput"),
									children: draft.inputs.map((input, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
										value: `input:${input.id.trim()}`,
										children: input.label.trim() || input.id.trim() || `#${index + 1}`
									}, index))
								})
							]
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.fieldWide,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: EraPanel_module_css_default.apart,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
									className: EraPanel_module_css_default.sectionTitle,
									children: t("regInputs")
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall}`,
									onClick: () => setInputs([...draft.inputs, emptyInput()]),
									"data-testid": "era-reg-add-input",
									children: t("regAddInput")
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: EraPanel_module_css_default.hint,
								children: t("regInputsHint")
							}),
							draft.inputs.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: EraPanel_module_css_default.muted,
								children: t("regNoInputs")
							})
						]
					}),
					all.includes("3:inputs") && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: `${EraPanel_module_css_default.fieldError} ${EraPanel_module_css_default.fieldWide}`,
						role: "alert",
						children: t("regv_inputs")
					}),
					draft.inputs.map((input, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: `${EraPanel_module_css_default.box} ${EraPanel_module_css_default.fieldWide}`,
						"data-testid": "era-reg-input",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.apart,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", {
								className: EraPanel_module_css_default.sectionTitle,
								children: t("regInputN", { n: index + 1 })
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall} ${EraPanel_module_css_default.buttonDanger}`,
								onClick: () => setInputs(draft.inputs.filter((_, position) => position !== index)),
								children: t("regRemoveInput")
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.form,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
									label: t("regInputId"),
									hint: t("regInputIdHint"),
									error: inputFault(index, "id"),
									id: fieldId$1(`3:inputs.${index}.id`),
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
										value: input.id,
										onChange: (event) => setInputs(draft.inputs.map((item, position) => position === index ? {
											...item,
											id: event.target.value.trim()
										} : item)),
										spellCheck: false
									})
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
									label: t("regInputLabel"),
									id: fieldId$1(`3:inputs.${index}.label`),
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
										value: input.label,
										onChange: (event) => setInputs(draft.inputs.map((item, position) => position === index ? {
											...item,
											label: event.target.value
										} : item))
									})
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
									label: t("regInputHelp"),
									id: fieldId$1(`3:inputs.${index}.help`),
									grow: true,
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
										value: input.help,
										onChange: (event) => setInputs(draft.inputs.map((item, position) => position === index ? {
											...item,
											help: event.target.value
										} : item))
									})
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
									label: t("regInputType"),
									id: fieldId$1(`3:inputs.${index}.type`),
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SelectInput, {
										value: input.type,
										onChange: (event) => {
											const type = event.target.value;
											setInputs(draft.inputs.map((item, position) => position === index ? {
												...item,
												type,
												...type === "file" || type === "flag" ? { channel: "argv" } : {}
											} : item));
										},
										children: INPUT_TYPES.map((type) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: type,
											children: t(`regType_${type}`)
										}, type))
									})
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
									label: t("regInputChannel"),
									id: fieldId$1(`3:inputs.${index}.channel`),
									error: inputFault(index, "channel"),
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SelectInput, {
										value: input.channel,
										onChange: (event) => setInputs(draft.inputs.map((item, position) => position === index ? {
											...item,
											channel: event.target.value
										} : item)),
										children: CHANNELS.map((channel) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: channel,
											children: t(`regChannel_${channel}`)
										}, channel))
									})
								}),
								input.channel === "argv" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
									label: t("regInputFlag"),
									hint: input.type === "flag" ? t("regFlagHint") : void 0,
									error: inputFault(index, "flag"),
									id: fieldId$1(`3:inputs.${index}.flag`),
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
										value: input.flag,
										onChange: (event) => setInputs(draft.inputs.map((item, position) => position === index ? {
											...item,
											flag: event.target.value
										} : item)),
										spellCheck: false
									})
								}),
								input.channel === "file" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
									label: t("regInputTarget"),
									hint: t("regInputTargetHint"),
									error: inputFault(index, "target"),
									id: fieldId$1(`3:inputs.${index}.target`),
									grow: true,
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
										value: input.target,
										onChange: (event) => setInputs(draft.inputs.map((item, position) => position === index ? {
											...item,
											target: event.target.value
										} : item)),
										spellCheck: false
									})
								}),
								input.type === "choice" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
									label: t("regInputChoices"),
									error: inputFault(index, "choices"),
									id: fieldId$1(`3:inputs.${index}.choices`),
									wide: true,
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextArea, {
										rows: 3,
										value: input.choices,
										onChange: (event) => setInputs(draft.inputs.map((item, position) => position === index ? {
											...item,
											choices: event.target.value
										} : item))
									})
								}),
								input.type !== "flag" && input.type !== "file" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
									label: t("regInputDefault"),
									hint: t("regInputDefaultHint"),
									id: fieldId$1(`3:inputs.${index}.default`),
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
										value: input.default,
										onChange: (event) => setInputs(draft.inputs.map((item, position) => position === index ? {
											...item,
											default: event.target.value
										} : item))
									})
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
									label: t("regInputRequired"),
									id: fieldId$1(`3:inputs.${index}.required`),
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CheckInput, {
										checked: input.required,
										onChange: (event) => setInputs(draft.inputs.map((item, position) => position === index ? {
											...item,
											required: event.target.checked
										} : item))
									})
								})
							]
						})]
					}, index)),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
						className: `${EraPanel_module_css_default.sectionTitle} ${EraPanel_module_css_default.fieldWide}`,
						children: t("regOutputs")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
						label: t("regOutputsWhere"),
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(SelectInput, {
							value: draft.outputs,
							onChange: (event) => set({ outputs: event.target.value }),
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
								value: "run",
								children: t("regOutputsRun")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
								value: "own",
								children: t("regOutputsOwn")
							})]
						})
					}),
					draft.outputs === "run" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
						label: t("regOutFlag"),
						hint: t("regOutFlagHint"),
						error: fault("outFlag"),
						id: fieldId$1("3:outFlag"),
						grow: true,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
							value: draft.outFlag,
							onChange: (event) => set({ outFlag: event.target.value.trim() }),
							spellCheck: false
						})
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
						label: t("regOutputsRoot"),
						hint: t("regOutputsRootHint"),
						error: fault("outputsRoot"),
						id: fieldId$1("3:outputsRoot"),
						grow: true,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
							value: draft.outputsRoot,
							onChange: (event) => set({ outputsRoot: event.target.value }),
							spellCheck: false
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
						className: `${EraPanel_module_css_default.sectionTitle} ${EraPanel_module_css_default.fieldWide}`,
						children: t("regSuccess")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
						label: t("regSuccessCode"),
						error: fault("successCode"),
						id: fieldId$1("3:successCode"),
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
							value: draft.successCode,
							onChange: (event) => set({ successCode: event.target.value }),
							spellCheck: false
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
						label: t("regSuccessFiles"),
						hint: t("regSuccessHint"),
						error: fault("successFiles"),
						id: fieldId$1("3:successFiles"),
						grow: true,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextArea, {
							rows: 2,
							value: draft.successFiles,
							onChange: (event) => set({ successFiles: event.target.value }),
							spellCheck: false
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
						className: `${EraPanel_module_css_default.details} ${EraPanel_module_css_default.fieldWide}`,
						open: fold,
						onToggle: (event) => setFold(event.currentTarget.open),
						"data-testid": "era-reg-advanced",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("summary", { children: t("regAdvanced") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: EraPanel_module_css_default.form,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
										label: t("regCredential"),
										id: fieldId$1("3:credential"),
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(SelectInput, {
											value: draft.credential,
											onChange: (event) => set({ credential: event.target.value }),
											children: [
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
													value: "none",
													children: t("regCredentialNone")
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
													value: "env",
													children: t("regCredentialEnv")
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
													value: "file",
													children: t("regCredentialFile")
												})
											]
										})
									}),
									draft.credential !== "none" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
										label: t("regCredentialLabel"),
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
											value: draft.credentialLabel,
											onChange: (event) => set({ credentialLabel: event.target.value })
										})
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
										label: draft.credential === "env" ? t("regCredentialNameEnv") : t("regCredentialNameFile"),
										hint: t("regCredentialHint"),
										error: fault("credentialName"),
										id: fieldId$1("3:credentialName"),
										grow: true,
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
											value: draft.credentialName,
											onChange: (event) => set({ credentialName: event.target.value }),
											spellCheck: false,
											autoComplete: "off"
										})
									})] }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
										label: t("regModules"),
										hint: t("regModulesHint"),
										id: fieldId$1("3:dependencies"),
										grow: true,
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
											value: draft.modules,
											onChange: (event) => set({ modules: event.target.value }),
											spellCheck: false
										})
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
										label: t("regEnvs"),
										error: fault("envs"),
										id: fieldId$1("3:envs"),
										grow: true,
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
											value: draft.envs,
											onChange: (event) => set({ envs: event.target.value }),
											spellCheck: false
										})
									})
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: EraPanel_module_css_default.apart,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
									className: EraPanel_module_css_default.sectionTitle,
									children: t("regMetrics")
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall}`,
									onClick: () => set({ metrics: [...draft.metrics, emptyMetric()] }),
									"data-testid": "era-reg-add-metric",
									children: t("regAddMetric")
								})]
							}),
							draft.metrics.map((metric, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: EraPanel_module_css_default.box,
								"data-testid": "era-reg-metric",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: EraPanel_module_css_default.apart,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", {
										className: EraPanel_module_css_default.sectionTitle,
										children: t("regMetricN", { n: index + 1 })
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall} ${EraPanel_module_css_default.buttonDanger}`,
										onClick: () => set({ metrics: draft.metrics.filter((_, position) => position !== index) }),
										children: t("regRemoveMetric")
									})]
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: EraPanel_module_css_default.form,
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
											label: t("regMetricId"),
											error: metricFault(index),
											id: fieldId$1(`3:metrics.${index}`),
											children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
												value: metric.id,
												onChange: (event) => set({ metrics: draft.metrics.map((item, position) => position === index ? {
													...item,
													id: event.target.value.trim()
												} : item) }),
												spellCheck: false
											})
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
											label: t("regMetricLabel"),
											children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
												value: metric.label,
												onChange: (event) => set({ metrics: draft.metrics.map((item, position) => position === index ? {
													...item,
													label: event.target.value
												} : item) })
											})
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
											label: t("regMetricDirection"),
											children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(SelectInput, {
												value: metric.direction,
												onChange: (event) => set({ metrics: draft.metrics.map((item, position) => position === index ? {
													...item,
													direction: event.target.value
												} : item) }),
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
													value: "max",
													children: t("regDirectionMax")
												}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
													value: "min",
													children: t("regDirectionMin")
												})]
											})
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
											label: t("regMetricUnit"),
											children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
												value: metric.unit,
												onChange: (event) => set({ metrics: draft.metrics.map((item, position) => position === index ? {
													...item,
													unit: event.target.value
												} : item) })
											})
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
											label: t("regMetricFile"),
											children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
												value: metric.file,
												onChange: (event) => set({ metrics: draft.metrics.map((item, position) => position === index ? {
													...item,
													file: event.target.value
												} : item) }),
												spellCheck: false
											})
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
											label: t("regMetricPointer"),
											hint: t("regMetricPointerHint"),
											grow: true,
											children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
												value: metric.pointer,
												onChange: (event) => set({ metrics: draft.metrics.map((item, position) => position === index ? {
													...item,
													pointer: event.target.value
												} : item) }),
												spellCheck: false
											})
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
											label: t("regMetricAggregate"),
											grow: true,
											children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SelectInput, {
												value: metric.aggregate,
												onChange: (event) => set({ metrics: draft.metrics.map((item, position) => position === index ? {
													...item,
													aggregate: event.target.value
												} : item) }),
												children: AGGREGATES.map((aggregate) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
													value: aggregate,
													children: aggregate === "" ? t("regAggNone") : t(`regAgg_${aggregate}`)
												}, aggregate))
											})
										})
									]
								})]
							}, index))
						]
					})
				] });
				if (step === 4) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: EraPanel_module_css_default.actions,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
							onClick: () => void check(),
							disabled: checking || support === "no" || offline,
							"data-testid": "era-reg-check",
							children: checking ? t("regChecking", { name: draft.target }) : preview === null ? t("regCheck") : t("regRecheck")
						})
					}),
					support === "no" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: `${EraPanel_module_css_default.msg} ${EraPanel_module_css_default.tiny}`,
						"data-testid": "era-reg-unsupported",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: t("regSupportNo") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: EraPanel_module_css_default.button,
							onClick: () => memory.openTab("servers"),
							children: t("goToServers")
						})]
					}),
					checked !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
						checked.problems.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: `${EraPanel_module_css_default.msg} ${EraPanel_module_css_default.tiny}`,
							"data-testid": "era-reg-problems",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: t("regServiceProblems", { n: checked.problems.length }) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
								className: EraPanel_module_css_default.changes,
								children: previewProblems(checked).map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", { children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: EraPanel_module_css_default.mono,
										children: item.field
									}),
									" · ",
									item.message,
									" ",
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall}`,
										onClick: () => {
											setSaid(item);
											if (folded(`3:${item.field}`)) setFold(true);
											memory.setRegistrationStep(item.step);
											setTried(null);
										},
										children: t("regGoToStep", { n: item.step })
									})
								] }, `${item.field}:${item.message}`))
							})]
						}),
						checked.existing !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
							className: EraPanel_module_css_default.inline,
							"data-testid": "era-reg-existing",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								type: "checkbox",
								checked: replace,
								onChange: (event) => memory.setRegistrationReplace(event.target.checked)
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("regExisting", {
								origin: t(`regOrigin_${checked.existing.origin === "builtin" ? "builtin" : "user"}`),
								title: checked.existing.title,
								file: checked.existing.file
							}) })]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(EntryFacts, {
							view: checked,
							t
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
							className: EraPanel_module_css_default.sectionTitle,
							children: t("regSourceFingerprint")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Fingerprints, {
							view: checked,
							t
						}),
						checked.summary !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
								className: EraPanel_module_css_default.sectionTitle,
								children: t("regStateOnMachine")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: EraPanel_module_css_default.hint,
								children: t("regStateNote")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(MachineState, {
								summary: checked.summary,
								t
							})
						] })
					] }),
					preview !== null && stale && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: EraPanel_module_css_default.hint,
						"data-testid": "era-reg-stale",
						children: t("regStale")
					}),
					!checking && checked !== null && !canSave(checked, replace) && checked.problems.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: EraPanel_module_css_default.hint,
						children: t("regAgreeToReplace")
					})
				] });
				return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [saved === null ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(react_jsx_runtime.Fragment, { children: checked === null ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					className: EraPanel_module_css_default.muted,
					children: t("regCheckFirst")
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
					type: "button",
					className: EraPanel_module_css_default.button,
					onClick: () => go(4),
					children: t("regGoToStep", { n: 4 })
				})] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: t("regSaveIntro", {
						file: checked.file,
						title: checked.summary?.title ?? draft.title
					}) }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dl", {
						className: EraPanel_module_css_default.kv,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("regWillRun") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dd", { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: checked.summary?.title ?? draft.title }),
							" ",
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: EraPanel_module_css_default.muted,
								children: draft.entryId
							})
						] })] }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("fileVersion") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
							className: EraPanel_module_css_default.mono,
							children: checked.version === "" ? t("regNoVersion") : checked.version
						})] })]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: EraPanel_module_css_default.actions,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
							onClick: () => void save(),
							disabled: saving || !canSave(checked, replace),
							"data-testid": "era-reg-save",
							children: saving ? t("regSaving") : t("regSave")
						})
					})
				] }) }) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: `${EraPanel_module_css_default.msg} ${EraPanel_module_css_default.tiny}`,
					"data-testid": "era-reg-saved",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: t("regSaved", { title: saved.summary?.title ?? draft.title }) }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
							className: EraPanel_module_css_default.hint,
							children: [
								t("regSavedTo", { file: saved.file }),
								" · ",
								t("fileVersion"),
								" ",
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: EraPanel_module_css_default.mono,
									children: saved.summary?.source.version || saved.version || t("regNoVersion")
								})
							]
						}),
						saved.summary !== null ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: EraPanel_module_css_default.hint,
							children: t("regRecognized")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MachineState, {
							summary: saved.summary,
							t
						})] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: EraPanel_module_css_default.errorText,
							children: t("regNotRecognized")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
							className: EraPanel_module_css_default.changes,
							children: saved.problems.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", { children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: EraPanel_module_css_default.mono,
									children: item.file
								}),
								" · ",
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: EraPanel_module_css_default.mono,
									children: item.field
								}),
								" · ",
								item.message
							] }, `${item.file}:${item.field}:${item.message}`))
						})] })
					]
				}), saved !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: EraPanel_module_css_default.actions,
					children: [saved.summary !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
						onClick: () => finish(true),
						"data-testid": "era-reg-configure",
						children: t("configureExperiment")
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: EraPanel_module_css_default.button,
						onClick: () => finish(false),
						"data-testid": "era-reg-finish",
						children: t("regFinish")
					})]
				})] });
			})();
			const problemsHere = step === 1 ? tried === 1 && offline : here.length > 0 && tried === step;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.wizard,
				"data-testid": "era-registration",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("ol", {
						className: EraPanel_module_css_default.stepper,
						children: STEPS.map((label, index) => {
							const number = index + 1;
							return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "button",
								className: `${EraPanel_module_css_default.step} ${step === number ? EraPanel_module_css_default.stepActive : ""} ${brokenAt(number) ? EraPanel_module_css_default.stepBroken : ""}`,
								onClick: () => jump(number),
								"aria-current": step === number ? "step" : void 0,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: EraPanel_module_css_default.stepNumber,
									children: number
								}), t(label)]
							}) }, label);
						})
					}),
					saidHere !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: `${EraPanel_module_css_default.notice} ${EraPanel_module_css_default.tiny}`,
						role: "status",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", {
								className: EraPanel_module_css_default.mono,
								children: saidHere.field
							}),
							" · ",
							saidHere.message
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: EraPanel_module_css_default.form,
						children: body
					}),
					problemsHere && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: `${EraPanel_module_css_default.muted} ${EraPanel_module_css_default.tiny}`,
						role: "alert",
						children: t("stepHasProblems", { n: step === 1 ? 1 : here.length })
					}),
					problem !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: `${EraPanel_module_css_default.msg} ${EraPanel_module_css_default.tiny}`,
						role: "alert",
						children: problem
					}),
					saved === null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.actions,
						children: [
							step > 1 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: EraPanel_module_css_default.button,
								onClick: () => go(step - 1),
								children: t("prevStep")
							}),
							step < LAST && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
								onClick: next,
								disabled: step === 1 && (offline || support === "no") || step === 4 && !canSave(checked, replace),
								"data-testid": "era-reg-next",
								children: t("nextStep")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: EraPanel_module_css_default.button,
								onClick: () => memory.closeRegistration(),
								children: t("cancel")
							})
						]
					})
				]
			});
		}
		// src/client/taskspec.ts
		/** How a candidate runs. What each is called is the panel's to say (`tpl_<id>` in its texts). */
		const TEMPLATES = [
			{ id: "python_function" },
			{ id: "script" },
			{ id: "trainer" },
			{ id: "notebook" }
		];
		/** How a candidate is scored. What each is called is the panel's to say (`ev_<id>`). */
		const EVALUATORS = [
			{ id: "metrics_json" },
			{ id: "stdout_json" },
			{ id: "script" }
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
				if (wizard.launcher.trim() === "" || !filesOf(wizard)[wizard.launcher.trim()]) found.push("4:launcher");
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
		/**
		* What a save is about to store, in a few lines, for the user to look over before it does. Only
		* what was filled in is listed; a field that is empty is left out rather than shown empty.
		*/
		function reviewOf(wizard, primaryMark) {
			const rows = [];
			const add = (field, text) => {
				if (text.trim() !== "") rows.push({
					field,
					text
				});
			};
			add("taskId", wizard.id.trim());
			add("taskTitle", wizard.title.trim());
			add("template", wizard.template);
			add("editableFile", wizard.editable.trim());
			add("inputs", wizard.inputs.map((row) => row.name.trim()).filter((name) => name !== "").join(", "));
			if (wizard.template === "script") add("command", wizard.command.trim());
			add("metricRows", wizard.metrics.filter((row) => row.name.trim() !== "").map((row) => `${row.name.trim()}${row.primary ? primaryMark : ""} (${row.direction})`).join(", "));
			add("guards2", wizard.guards.filter((row) => row.metric.trim() !== "").map((row) => `${row.metric.trim()} ${row.op} ${row.value}`).join(" · "));
			add("evaluatorKind", wizard.evaluatorKind);
			add("iterations2", wizard.iterations);
			return rows;
		}
		// src/client/components/TaskWizard.tsx
		const STEP_LABELS = [
			"step1",
			"step2",
			"step3",
			"step4",
			"step5"
		];
		/** The id of the field a problem is about, so that it is focused and fixed where it is. */
		const problemField = (step, key) => `era-wizard-${step}-${key}`;
		/** A multi-line text control that keeps its content exactly as typed (code and markdown). */
		function CodeArea({ value, onChange, rows = 10, label, hint, id, error }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
				label,
				hint,
				error,
				wide: true,
				id,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
					id,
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
						label: t("fileContent"),
						id: "era-wizard-typed-file"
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
		/**
		* What a step's own problem says under the field it is about, once the step was tried. Before
		* that nothing is said: an empty form is not yet wrong.
		*/
		function faultsOf(step, problems, shown, t) {
			return (key) => shown && problems.includes(`${step}:${key}`) ? t(`v_${key}`) : void 0;
		}
		/**
		* The five steps of the task form. Everything it shows lives in the `wizard` object. Each step
		* asks first for what every task needs; what only some tasks do (environment variables, seeds,
		* the evaluator's own settings) waits folded under "高级参数".
		*/
		function TaskWizard({ t, wizard: w, onChange, step, onStep, problems, showProblems, focusKey, onFocused, isNew, server }) {
			const browse = server === void 0 ? void 0 : { name: server };
			const set = (patch) => onChange({
				...w,
				...patch
			});
			const fault = faultsOf(step, problems, showProblems, t);
			(0, react.useEffect)(() => {
				if (focusKey === null) return;
				const element = globalThis.document?.getElementById(focusKey);
				if (element !== void 0 && element !== null) element.focus();
				onFocused();
			}, [focusKey]);
			const advanced = (children) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
				className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.details} ${EraPanel_module_css_default.advancedParams}`,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("summary", { children: t("advancedParams") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: EraPanel_module_css_default.form,
					children
				})]
			});
			const stepBody = (() => {
				switch (step) {
					case 1: return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("taskId"),
							hint: t("taskIdHint"),
							error: fault("id"),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								id: problemField(1, "id"),
								value: w.id,
								onChange: (event) => set({ id: event.target.value }),
								disabled: !isNew,
								placeholder: "my_task"
							})
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("taskTitle"),
							error: fault("title"),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								id: problemField(1, "title"),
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
					case 2: return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(CodeArea, {
						value: w.description,
						onChange: (description) => set({ description }),
						rows: 14,
						label: t("taskDescription"),
						hint: t("taskDescriptionHint"),
						id: problemField(2, "description"),
						error: fault("description")
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: `${EraPanel_module_css_default.muted} ${EraPanel_module_css_default.hint} ${EraPanel_module_css_default.fieldWide}`,
						children: t("constraintsHere")
					})] });
					case 3: return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Field, {
							label: t("template"),
							wide: true,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
								value: w.template,
								onChange: (event) => onChange(withTemplate(w, event.target.value)),
								children: TEMPLATES.map((template) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: template.id,
									children: t(`tpl_${template.id}`)
								}, template.id))
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: EraPanel_module_css_default.hint,
								children: t(`tplHelp_${w.template}`)
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("editableFile"),
							hint: t("editableFileHint"),
							error: fault("editable"),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								id: problemField(3, "editable"),
								value: w.editable,
								onChange: (event) => set({ editable: event.target.value })
							})
						}),
						w.template === "python_function" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("entryPoint"),
							error: fault("entryPoint"),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								id: problemField(3, "entryPoint"),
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
							error: fault("className"),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								id: problemField(3, "className"),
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
							error: fault("notebookFile"),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								id: problemField(3, "notebookFile"),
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
							label: `${t("baselineProgram")} · ${w.editable}`,
							id: problemField(3, "initial"),
							error: fault("initial")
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
						const sources = [
							"task",
							"data",
							"server"
						];
						const inputsFault = fault("inputs");
						return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.sectionTitle}`,
								id: problemField(4, "inputs"),
								tabIndex: -1,
								children: t("inputs")
							}),
							inputsFault && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.fieldError}`,
								role: "alert",
								children: inputsFault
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
											placeholder: "/data/dataset",
											buttonLabel: t("browse")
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
								error: fault("command"),
								wide: true,
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									id: problemField(4, "command"),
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
								error: fault("launcher"),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									id: problemField(4, "launcher"),
									value: w.launcher,
									onChange: (event) => set({ launcher: event.target.value })
								})
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CodeArea, {
								value: w.launcherCode,
								onChange: (launcherCode) => set({ launcherCode }),
								rows: 12,
								label: t("launcherCode"),
								id: problemField(4, "launcherCode")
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
							advanced(/* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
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
												onChange: (value) => set({ env: w.env.map((item, position) => position === index ? {
													...item,
													key: value
												} : item) }),
												placeholder: "CUDA_VISIBLE_DEVICES"
											})
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
											label: t("envValue"),
											children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextRow, {
												value: row.value,
												onChange: (value) => set({ env: w.env.map((item, position) => position === index ? {
													...item,
													value
												} : item) }),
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
									error: fault("timeout"),
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										id: problemField(4, "timeout"),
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
							] }))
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
						const metricsFault = fault("metrics") ?? fault("primary");
						return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.sectionTitle}`,
								id: problemField(5, "metrics"),
								tabIndex: -1,
								children: t("metricRows")
							}),
							metricsFault && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.fieldError}`,
								role: "alert",
								children: metricsFault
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
										children: t(`ev_${kind.id}`)
									}, kind.id))
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: EraPanel_module_css_default.hint,
									children: t(`evHelp_${w.evaluatorKind}`)
								})]
							}),
							w.evaluatorKind === "script" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
									label: t("evaluatorScript"),
									error: fault("evaluatorScript"),
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										id: problemField(5, "evaluatorScript"),
										value: w.evaluatorScript,
										onChange: (event) => set({ evaluatorScript: event.target.value })
									})
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(CodeArea, {
									value: w.evaluatorCode,
									onChange: (evaluatorCode) => set({ evaluatorCode }),
									rows: 10,
									label: t("evaluatorCode"),
									id: problemField(5, "evaluatorCode")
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
							advanced(/* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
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
									label: t("evaluatorConfig"),
									id: problemField(5, "evaluatorConfig"),
									error: fault("evaluatorConfig")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
									label: t("iterations2"),
									error: fault("iterations"),
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										id: problemField(5, "iterations"),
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
							] }))
						] });
					}
				}
			})();
			const brokenAt = (number) => problems.some((problem) => problem.startsWith(`${number}:`)) && (number < step || number === step && showProblems);
			const here = problems.filter((problem) => problem.startsWith(`${step}:`));
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.wizard,
				"data-testid": "era-task-wizard",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("ol", {
						className: EraPanel_module_css_default.stepper,
						children: STEP_LABELS.map((label, index) => {
							const number = index + 1;
							return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
								type: "button",
								className: `${EraPanel_module_css_default.step} ${step === number ? EraPanel_module_css_default.stepActive : ""} ${brokenAt(number) ? EraPanel_module_css_default.stepBroken : ""}`,
								onClick: () => onStep(number),
								"aria-current": step === number ? "step" : void 0,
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
					showProblems && here.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: `${EraPanel_module_css_default.muted} ${EraPanel_module_css_default.tiny}`,
						role: "alert",
						children: t("stepHasProblems", { n: here.length })
					})
				]
			});
		}
		// src/client/tasksync.ts
		/** The machines the task still has to reach: those that did not take it, and those that were offline. */
		const owedTo = (report) => report === null || report === void 0 ? [] : [.../* @__PURE__ */ new Set([...report.synced.filter((row) => !row.ok).map((row) => row.target), ...report.later])];
		/**
		* The report after one machine was asked for the task again. Its row says what this attempt
		* did — a machine that took the task now is one that took it; one that did not says why — and
		* nothing else of the report changes.
		*/
		function retried(report, attempt) {
			const synced = report.synced.some((row) => row.target === attempt.target) ? report.synced.map((row) => row.target === attempt.target ? attempt : row) : [...report.synced, attempt];
			return {
				source: report.source,
				synced,
				later: report.later.filter((name) => name !== attempt.target),
				ok: synced.filter((row) => row.ok).length,
				failed: synced.filter((row) => !row.ok).length
			};
		}
		/** The machine a task is saved through: the local one if there is one, else the first (as the host chooses). */
		function sourceTarget(targets) {
			return (targets.find((target) => target.kind === "local") ?? targets[0])?.name ?? null;
		}
		/** The report of one save, by what the host answered and which machines exist. */
		function syncReport(saved, targets) {
			const source = sourceTarget(targets);
			const pushed = new Set(saved.synced.map((row) => row.target));
			return {
				source,
				synced: saved.synced,
				later: targets.map((target) => target.name).filter((name) => name !== source && !pushed.has(name)),
				ok: saved.synced.filter((row) => row.ok).length,
				failed: saved.synced.filter((row) => !row.ok).length
			};
		}
		// src/client/pages/TasksPage.tsx
		const SOURCE = {
			builtin: "source_builtin",
			user: "source_user",
			synced: "source_synced"
		};
		/** The first problem of a step (of any step when `step` is null), or null. */
		const firstProblem = (wizard, step) => problems(wizard).find((problem) => step === null || problem.startsWith(`${step}:`)) ?? null;
		/** Where a problem is: its step, and the field in it. */
		function whereOf(problem) {
			const cut = problem.indexOf(":");
			return {
				step: Number(problem.slice(0, cut)),
				key: problem.slice(cut + 1)
			};
		}
		/**
		* What became of a saved task on each machine: where it was saved, who took it, who did not —
		* and, for each machine that has to be asked again, the button that asks it.
		*/
		function SyncReportView({ report, onClose, onRetry, syncing, t }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: `${EraPanel_module_css_default.msg} ${EraPanel_module_css_default.tiny}`,
				"data-testid": "era-sync-report",
				role: "status",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.apart,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: report.source === null ? t("saved") : report.failed > 0 ? t("savedWithFailures", {
							name: report.source,
							ok: report.ok,
							failed: report.failed
						}) : report.ok === 0 ? t("savedOnly", { name: report.source }) : t("savedAndSynced", {
							name: report.source,
							ok: report.ok
						}) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: EraPanel_module_css_default.link,
							onClick: onClose,
							"aria-label": t("dismiss"),
							children: "✕"
						})]
					}),
					report.synced.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
						className: EraPanel_module_css_default.syncList,
						children: report.synced.map((row) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", {
							className: row.ok ? void 0 : EraPanel_module_css_default.errorText,
							"data-testid": "era-sync-row",
							"data-target": row.target,
							"data-ok": row.ok ? "true" : "false",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									"aria-hidden": "true",
									children: row.ok ? "✓" : "✗"
								}),
								" ",
								row.target,
								!row.ok && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
									className: EraPanel_module_css_default.details,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("summary", { children: t("syncWhy") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: EraPanel_module_css_default.wrap,
										children: row.error ?? ""
									})]
								}),
								!row.ok && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall}`,
									onClick: () => onRetry(row.target),
									disabled: syncing !== null,
									"data-testid": "era-retry-sync",
									"data-target": row.target,
									children: syncing === row.target ? t("syncingOne", { name: row.target }) : t("retrySync")
								})
							]
						}, row.target))
					}),
					report.later.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: EraPanel_module_css_default.muted,
						children: t("syncLater", { names: report.later.join(t("sep")) })
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: EraPanel_module_css_default.actions,
						children: report.later.map((name) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall}`,
							onClick: () => onRetry(name),
							disabled: syncing !== null,
							"data-testid": "era-retry-sync",
							"data-target": name,
							children: syncing === name ? t("syncingOne", { name }) : t("syncNowOn", { name })
						}, name))
					})] })
				]
			});
		}
		/**
		* The tasks of the plugin's own protocol (what versions before original entries ran): each with
		* whether it is ready on this machine, a baseline validation (the initial solution only, no
		* model), and the five-step form that creates and changes them without touching files. They
		* are shown for one machine, which the projects page picks.
		*
		* The form checks one step at a time — "下一步" is refused only by the step it is on, and says
		* so under the field concerned — and what a save became on each machine is reported per machine:
		* "saved" on its own is how a task is later not found on another server.
		*/
		function TasksPage({ api, t, targets, report, notice, memory, runs, targetName }) {
			const [tasks, setTasks] = (0, react.useState)(null);
			const [busyId, setBusyId] = (0, react.useState)(null);
			const [showArchived, setShowArchived] = (0, react.useState)(false);
			const [editor, setEditor] = (0, react.useState)(null);
			const [saving, setSaving] = (0, react.useState)(false);
			/** The report of the last save, while the page is not left. */
			const [saved, setSaved] = (0, react.useState)(null);
			const [confirmDelete, setConfirmDelete] = (0, react.useState)(null);
			/** The task whose report is shown under its row, and the machine being pushed to. */
			const [shownSync, setShownSync] = (0, react.useState)(null);
			const [syncing, setSyncing] = (0, react.useState)(null);
			const panel = useStore(memory);
			const load = (0, react.useCallback)(async () => {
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
				setTasks(null);
				load();
			}, [load]);
			/** Evaluates only the initial solution, with no model: it says whether the task runs on this machine. */
			const validate = async (taskId) => {
				setBusyId(taskId);
				try {
					const run = await api.validateTask(taskId, targetName);
					runs.openRun(targetName, run.run_id);
					memory.openTab("experiments");
					memory.showPane("detail");
				} catch (error) {
					report(error);
				} finally {
					setBusyId(null);
				}
			};
			/** Sends the task as the host stores it; what each machine made of it is reported by the caller. */
			const persist = async (wizard) => {
				try {
					return await api.saveTask(wizard.id.trim(), filesOf(wizard), toSpec(wizard));
				} catch (error) {
					report(error);
					return null;
				}
			};
			const remove = async (task) => {
				setConfirmDelete(null);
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
						isNew: false,
						tried: null,
						focus: null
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
						isNew: true,
						tried: null,
						focus: null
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
					const result = await api.saveTask(task.id, files, {
						...loaded.spec,
						archived
					});
					await load();
					remember(task.id, syncReport(result, targets));
				} catch (error) {
					report(error);
				} finally {
					setBusyId(null);
				}
			};
			/** What a save became on each machine: shown now, and kept with the task until the user closes it. */
			const remember = (taskId, report) => {
				setSaved({
					taskId,
					report
				});
				memory.setSyncReport(taskId, report);
			};
			/**
			* Pushes the task to one machine by hand: the import a save makes, for that machine alone —
			* no run comes of it, however often it is asked. What this attempt did is said in that
			* machine's row; a machine that still will not take it keeps its reason.
			*/
			const retrySync = async (taskId, target) => {
				const last = memory.get().syncReports[taskId] ?? {
					source: null,
					synced: [],
					later: [],
					ok: 0,
					failed: 0
				};
				setSyncing(target);
				try {
					const attempt = await api.syncTask(taskId, target);
					remember(taskId, retried(last, {
						target,
						ok: attempt.ok,
						error: attempt.error
					}));
					if (attempt.ok && target === targetName) await load();
				} catch (error) {
					remember(taskId, retried(last, {
						target,
						ok: false,
						error: describeError(error)
					}));
				} finally {
					setSyncing(null);
				}
			};
			/** "下一步": only the step it is on may refuse it, and it says where. */
			const next = () => {
				if (editor === null) return;
				const problem = firstProblem(editor.wizard, editor.step);
				if (problem !== null) {
					const where = whereOf(problem);
					setEditor({
						...editor,
						tried: editor.step,
						focus: problemField(where.step, where.key)
					});
					return;
				}
				setEditor({
					...editor,
					step: Math.min(editor.step + 1, STEP_LABELS.length),
					tried: null,
					focus: null
				});
			};
			const back = () => {
				if (editor === null) return;
				setEditor({
					...editor,
					step: Math.max(editor.step - 1, 1),
					tried: null,
					focus: null
				});
			};
			/** Saves; before it does, every step is looked over once, and the first step with something to fix is opened on its field. */
			const save = async (thenValidate) => {
				if (editor === null) return;
				const wizard = editor.wizard;
				const problem = firstProblem(wizard, null);
				if (problem !== null) {
					const where = whereOf(problem);
					setEditor({
						...editor,
						step: where.step,
						tried: where.step,
						focus: problemField(where.step, where.key)
					});
					return;
				}
				setSaving(true);
				try {
					const result = await persist(wizard);
					if (result === null) return;
					setEditor(null);
					await load();
					remember(wizard.id.trim(), syncReport(result, targets));
					if (!result.result.ready) notice(t("savedNotReady", { blockers: result.result.blockers.join("；") }));
					if (thenValidate && result.result.ready) await validate(wizard.id.trim());
				} catch (error) {
					report(error);
				} finally {
					setSaving(false);
				}
			};
			const visible = (tasks ?? []).filter((task) => showArchived || task.archived !== true);
			const archivedCount = (tasks ?? []).length - visible.length;
			const last = STEP_LABELS.length;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				"data-testid": "era-tasks",
				children: [editor !== null ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: `${EraPanel_module_css_default.muted} ${EraPanel_module_css_default.intro}`,
						children: t("stepOf", { n: editor.step })
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(TaskWizard, {
						t,
						server: targetName,
						wizard: editor.wizard,
						isNew: editor.isNew,
						step: editor.step,
						problems: problems(editor.wizard),
						showProblems: editor.tried === editor.step,
						focusKey: editor.focus,
						onFocused: () => setEditor({
							...editor,
							focus: null
						}),
						onStep: (step) => setEditor({
							...editor,
							step,
							tried: null,
							focus: null
						}),
						onChange: (wizard) => setEditor({
							...editor,
							wizard
						})
					}),
					editor.step === last && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
						className: EraPanel_module_css_default.details,
						open: true,
						"data-testid": "era-task-review",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("summary", { children: t("reviewBeforeSave") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dl", {
							className: EraPanel_module_css_default.kv,
							children: reviewOf(editor.wizard, t("primaryMark")).map((row) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t(row.field) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: row.text })] }, row.field))
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.actions,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: EraPanel_module_css_default.button,
								disabled: editor.step === 1 || saving,
								onClick: back,
								children: t("prevStep")
							}),
							editor.step < last ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
								onClick: next,
								"data-testid": "era-wizard-next",
								children: t("nextStep")
							}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
								disabled: saving,
								onClick: () => void save(false),
								"data-testid": "era-save-task",
								children: t("saveTask")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: EraPanel_module_css_default.button,
								disabled: saving,
								onClick: () => void save(true),
								"data-testid": "era-save-and-validate",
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
				] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.apart,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: EraPanel_module_css_default.muted,
							children: tasks === null ? t("loading") : t("tasksCount", { n: visible.length })
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.row,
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
									isNew: true,
									tried: null,
									focus: null
								}),
								"data-testid": "era-new-task",
								children: t("newTask")
							})]
						})]
					}),
					saved !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SyncReportView, {
						report: saved.report,
						onClose: () => setSaved(null),
						onRetry: (target) => void retrySync(saved.taskId, target),
						syncing,
						t
					}),
					tasks !== null && visible.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: EraPanel_module_css_default.muted,
						children: t("noTasks")
					}),
					visible.map((task) => {
						const user = task.source === "user";
						const kept = panel.syncReports[task.id];
						const owed = owedTo(kept);
						const editable = user && task.schema_version === 2;
						const source = t(SOURCE[task.source ?? "builtin"] ?? "source_builtin");
						return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.project,
							"data-testid": "era-task-row",
							"data-task": task.id,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: `${EraPanel_module_css_default.grow} ${EraPanel_module_css_default.tiny}`,
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", { children: [task.title, task.archived && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
											className: `${EraPanel_module_css_default.badge} ${EraPanel_module_css_default.badgeQuiet}`,
											children: [" ", t("archivedBadge")]
										})] }),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("small", {
											className: EraPanel_module_css_default.mono,
											children: [
												task.id,
												" · ",
												task.template || "v1",
												" · ",
												task.primary_label || task.primary_metric,
												task.unit ? ` (${task.unit})` : "",
												" · ",
												t(task.direction === "min" ? "lowerIsBetter" : "higherIsBetter")
											]
										}),
										task.summary && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("small", { children: task.summary }),
										task.ready ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("small", {
											className: EraPanel_module_css_default.okText,
											children: t("status_runnable")
										}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("small", {
											className: EraPanel_module_css_default.errorText,
											children: [t("taskNotReady"), task.blockers.length > 0 && ` · ${task.blockers.join("；")}`]
										})
									]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
									disabled: !task.ready,
									onClick: () => memory.openCompose({
										target: targetName,
										project: ofTask(task)
									}),
									"data-testid": "era-configure-legacy",
									children: t("configureRun")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: EraPanel_module_css_default.button,
									onClick: () => void validate(task.id),
									disabled: !task.ready || busyId !== null,
									"data-testid": "era-validate",
									children: busyId === task.id ? t("validating") : t("validateBaseline")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
									className: EraPanel_module_css_default.menu,
									onKeyDown: menuKeys,
									onToggle: (event) => placeMenu(event.currentTarget),
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("summary", {
										className: EraPanel_module_css_default.button,
										"aria-label": t("moreActions"),
										children: "⋯"
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: EraPanel_module_css_default.menuItems,
										"data-menu-items": "",
										children: [
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
												className: EraPanel_module_css_default.muted,
												children: [source, task.version ? ` · ${t("taskVersion", { version: task.version })}` : ""]
											}),
											editable && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
													type: "button",
													className: EraPanel_module_css_default.link,
													onClick: () => void openEdit(task),
													disabled: busyId !== null,
													children: t("editTask")
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
													type: "button",
													className: EraPanel_module_css_default.link,
													onClick: () => void openCopy(task),
													disabled: busyId !== null,
													children: t("copyTask")
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
													type: "button",
													className: EraPanel_module_css_default.link,
													onClick: () => void setArchived(task, task.archived !== true),
													disabled: busyId !== null,
													children: task.archived ? t("unarchiveTask") : t("archiveTask")
												})
											] }),
											user && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
												type: "button",
												className: `${EraPanel_module_css_default.link} ${EraPanel_module_css_default.errorText}`,
												onClick: () => setConfirmDelete(task),
												disabled: busyId !== null,
												"data-testid": "era-delete-task",
												children: t("deleteTask")
											})
										]
									})]
								}),
								owed.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("small", {
									className: `${EraPanel_module_css_default.warnText} ${EraPanel_module_css_default.fieldWide}`,
									"data-testid": "era-task-sync-owed",
									children: [
										t("taskSyncOwed", {
											n: owed.length,
											names: owed.join(t("sep"))
										}),
										" ",
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
											type: "button",
											className: EraPanel_module_css_default.link,
											onClick: () => setShownSync(shownSync === task.id ? null : task.id),
											"aria-expanded": shownSync === task.id,
											"data-testid": "era-show-sync",
											children: t("showSyncResult")
										})
									]
								}),
								shownSync === task.id && kept !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: EraPanel_module_css_default.fieldWide,
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SyncReportView, {
										report: kept,
										onClose: () => {
											setShownSync(null);
											memory.setSyncReport(task.id, null);
										},
										onRetry: (target) => void retrySync(task.id, target),
										syncing,
										t
									})
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("small", {
									className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.muted}`,
									"data-testid": "era-validate-on",
									children: t("validateOnShort", {
										name: targetName,
										source
									})
								})
							]
						}, task.id);
					})
				] }), confirmDelete !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ConfirmDialog, {
					title: t("deleteTask"),
					what: t("confirmDeleteTask", { id: confirmDelete.id }),
					confirmLabel: t("deleteTask"),
					cancelLabel: t("cancel"),
					onConfirm: () => void remove(confirmDelete),
					onCancel: () => setConfirmDelete(null),
					testId: "era-confirm-delete-task"
				})]
			});
		}
		// src/client/pages/ProjectsPage.tsx
		/** The example descriptor the "add my own project" note shows, as the entries README gives it. */
		const EXAMPLE = `{
  "schema_version": 1,
  "entry_id": "my-search",
  "title": "我的搜索",
  "summary": "一句话说明它做什么。",
  "source": { "kind": "project", "label": "my project",
              "files": { "search.py": "<sha256>" } },
  "root": "\${entries_dir}",
  "launch": { "command": ["\${python}", "search.py"], "cwd": "." },
  "inputs": [
    { "id": "prompt", "type": "text", "flag": "--prompt",
      "required": true, "label": "提示词" }
  ],
  "prompt": { "channel": "argv", "input": "prompt" },
  "outputs": { "root": "run://results" },
  "success": { "exit_code": 0, "files": [] }
}`;
		/**
		* One project of the machine: what it is, the version of its own files, whether it can start,
		* and the one thing to do with it.
		*/
		function ProjectRow({ entry, open, onToggle, onCompose, onRefresh, t }) {
			const missing = entry.dependencies.filter((item) => !item.ok);
			const ready = entry.launchable && entry.ready;
			const mine = entry.origin === "user";
			const changed = entry.source.changed ?? [];
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.project,
				"data-testid": "era-project",
				"data-entry": entry.entry_id,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: EraPanel_module_css_default.tile,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: mine ? "Folder" : "BookOpen" })
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: `${EraPanel_module_css_default.grow} ${EraPanel_module_css_default.tiny}`,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: entry.title }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("small", { children: entry.summary }),
							mine && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("small", {
								className: EraPanel_module_css_default.mono,
								"data-testid": "era-project-version",
								children: [
									t("fileVersion"),
									" ",
									entry.source.version === "" ? t("notReported") : entry.source.version
								]
							})
						]
					}),
					ready ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: `${EraPanel_module_css_default.badge} ${EraPanel_module_css_default.badgeOk}`,
						children: t("status_runnable")
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
						type: "button",
						className: EraPanel_module_css_default.button,
						onClick: onCompose,
						"data-testid": "era-configure",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: "Plus" }),
							" ",
							t("configureExperiment")
						]
					})] }) : entry.launchable ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						className: `${EraPanel_module_css_default.badge} ${EraPanel_module_css_default.badgeWarn}`,
						children: [t("missingConditions", { n: entry.blockers.length + missing.length }), missing[0] ? ` · ${missing[0].label}` : ""]
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: EraPanel_module_css_default.button,
						onClick: onToggle,
						"aria-expanded": open,
						children: t("viewMissing")
					})] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: `${EraPanel_module_css_default.badge} ${EraPanel_module_css_default.badgeQuiet}`,
						children: t("needsJupyter")
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: EraPanel_module_css_default.button,
						onClick: onToggle,
						"aria-expanded": open,
						children: t("viewSteps")
					})] }),
					open && !ready && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: `${EraPanel_module_css_default.fieldWide} ${EraPanel_module_css_default.tiny}`,
						children: [
							changed.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
									className: EraPanel_module_css_default.hint,
									children: [
										t("changedFiles"),
										" (",
										changed.length,
										")"
									]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
									className: EraPanel_module_css_default.changes,
									children: changed.map((file) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", {
										className: EraPanel_module_css_default.mono,
										children: file
									}, file))
								}),
								onRefresh !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: EraPanel_module_css_default.actions,
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: EraPanel_module_css_default.button,
										onClick: onRefresh,
										"data-testid": "era-refresh-version",
										children: t("refreshVersion")
									})
								})
							] }),
							entry.blockers.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
								className: EraPanel_module_css_default.changes,
								children: entry.blockers.map((blocker) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", { children: blocker }, blocker))
							}),
							missing.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
								className: EraPanel_module_css_default.changes,
								children: missing.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", { children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: EraPanel_module_css_default.errorText,
										children: "✗"
									}),
									" ",
									item.label,
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										className: EraPanel_module_css_default.muted,
										children: [" · ", item.detail]
									})
								] }, `${item.kind}:${item.label}`))
							}),
							entry.dependencies.length > missing.length && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
								className: EraPanel_module_css_default.details,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("summary", { children: t("viewAllDependencies") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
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
									] }, `${item.kind}:${item.label}`))
								})]
							}),
							!entry.launchable && entry.manual && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: EraPanel_module_css_default.muted,
								children: t("entryManual", { manual: entry.manual })
							})
						]
					})
				]
			});
		}
		/**
		* "项目与示例": what there is to run on one machine, each with whether it can start and the one
		* thing to do with it — my projects (with the version of their own files, and registering one
		* from the dashboard), the official examples, the self-test and the notebooks that run by hand,
		* how to add a project of one's own, and (folded away) the tasks of the plugin's own from before
		* original entries existed. A group with nothing in it takes no space.
		*
		* While the registration form is open it stands in place of the page: registering a project is
		* one thing with a beginning and an end, not a column beside the list.
		*/
		function ProjectsPage(props) {
			const { t, targets, settings, memory, runs: store } = props;
			const snapshot = useStore(store);
			const panel = useStore(memory);
			const [openId, setOpenId] = (0, react.useState)(null);
			const [entriesDir, setEntriesDir] = (0, react.useState)(null);
			const [checking, setChecking] = (0, react.useState)(false);
			const [helpOpen, setHelpOpen] = (0, react.useState)(false);
			/** The descriptor files of the machine that did not load (null: not read, or an older service). */
			const [broken, setBroken] = (0, react.useState)(null);
			/** The project whose version the user asked to record again, until the answer. */
			const [refreshing, setRefreshing] = (0, react.useState)(null);
			const online = targets.filter((target) => target.online);
			const wanted = panel.projectsMachine ?? settings?.defaultTarget ?? null;
			const machine = online.find((target) => target.name === wanted) ?? online[0] ?? null;
			const name = machine?.name ?? null;
			const registers = registrationSupport(machine, store.get().catalog[name ?? ""]?.needsUpgrade === true) === "yes";
			(0, react.useEffect)(() => {
				const id = memory.takeFocusProject();
				if (id !== null) setOpenId(id);
			}, [memory]);
			/** Which descriptor files of the machine did not load; an older service is not asked. */
			const readProblems = () => {
				if (name === null || !registers) {
					setBroken(null);
					return;
				}
				props.api.entryProblems(name).then((answer) => setBroken(answer.problems), () => setBroken(null));
			};
			(0, react.useEffect)(() => {
				if (name === null) return;
				store.ensureCatalog(name);
				setEntriesDir(null);
				setBroken(null);
				readProblems();
				const target = settings?.targets.find((item) => item.name === name);
				if (target === void 0) return;
				props.api.targetDefaults(target).then((defaults) => setEntriesDir(defaults.entriesDir ?? null), () => setEntriesDir(null));
			}, [
				name,
				props.api,
				registers
			]);
			/** Reads the machine's projects again: after a save, a refresh, or because the user asked. */
			const recheck = () => {
				if (name === null) return;
				setChecking(true);
				readProblems();
				store.ensureCatalog(name, true).finally(() => setChecking(false));
			};
			/** "查看登记说明": the folded note on how a project is added, opened where it stands. */
			const showHelp = () => setHelpOpen(true);
			(0, react.useEffect)(() => {
				if (helpOpen) globalThis.document?.querySelector("[data-testid=\"era-add-project\"]")?.scrollIntoView?.({ block: "nearest" });
			}, [helpOpen]);
			/** Records the version of a project as its files are now: the machine answers, the list is read again. */
			const refreshVersion = async () => {
				const entry = refreshing;
				if (entry === null || name === null) return;
				setRefreshing(null);
				try {
					const view = await props.api.refreshEntry(entry.entry_id, name);
					props.notice(t("refreshVersionDone", {
						title: view.summary?.title ?? entry.title,
						version: view.summary?.source.version || view.version
					}));
					await store.ensureCatalog(name, true);
					readProblems();
				} catch (error) {
					props.report(error);
				}
			};
			/** The read-only sample result (sample.ts), where a run would be looked at. */
			const openSample = () => {
				store.openSample();
				memory.openTab("experiments");
				memory.showPane("detail");
			};
			if (targets.length === 0) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: `${EraPanel_module_css_default.page} ${EraPanel_module_css_default.detailEmpty} ${EraPanel_module_css_default.muted}`,
				"data-testid": "era-projects-no-targets",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: t("noTargets") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: EraPanel_module_css_default.row,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
						onClick: () => memory.addMachine("local"),
						children: t("setUpLocal")
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: EraPanel_module_css_default.button,
						onClick: () => memory.addMachine("ssh"),
						children: t("connectServer")
					})]
				})]
			});
			if (panel.registration !== null) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: `${EraPanel_module_css_default.page} ${EraPanel_module_css_default.stack}`,
				"data-testid": "era-projects",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(RegistrationWizard, {
					api: props.api,
					t,
					memory,
					targets,
					settings,
					needsUpgrade: (target) => store.get().catalog[target]?.needsUpgrade === true,
					onSaved: (target) => {
						store.ensureCatalog(target, true);
						if (target === name) readProblems();
					},
					onConfigure: (target, entryId) => {
						memory.setProjectsMachine(target);
						memory.openCompose({
							target,
							project: `entry:${entryId}`
						});
					}
				})
			});
			const catalog = name === null ? void 0 : snapshot.catalog[name];
			const entries = catalog?.entries ?? null;
			const mine = (entries ?? []).filter((entry) => entry.origin === "user" && entry.entry_id !== "official-futs-test");
			const official = (entries ?? []).filter((entry) => entry.origin !== "user" && entry.entry_id !== "official-futs-test");
			const selfTest = (entries ?? []).find((entry) => entry.entry_id === "official-futs-test") ?? null;
			const selfState = machine === null ? null : selfTestState({
				machine,
				catalog,
				waitedMs: 0
			});
			const next = afterSelfTest(entries);
			/** A project row on this machine, with what the page can do for it. */
			const row = (entry) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ProjectRow, {
				entry,
				open: openId === entry.entry_id,
				onToggle: () => setOpenId(openId === entry.entry_id ? null : entry.entry_id),
				onCompose: () => name !== null && memory.openCompose({
					target: name,
					project: ofEntry(entry)
				}),
				onRefresh: name !== null && registers ? () => setRefreshing(entry) : void 0,
				t
			}, entry.entry_id);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: `${EraPanel_module_css_default.page} ${EraPanel_module_css_default.stack}`,
				"data-testid": "era-projects",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.apart,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h1", { children: t("tab_projects") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
							type: "button",
							className: EraPanel_module_css_default.button,
							onClick: () => {
								if (name !== null) {
									memory.setProjectsMachine(name);
									memory.openRegistration(name);
								}
							},
							"data-testid": "era-register-project",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: "FolderPlus" }),
								" ",
								t("registerProject")
							]
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.projectTools,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
							className: EraPanel_module_css_default.inline,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("runLocation") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
								value: name ?? "",
								onChange: (event) => memory.setProjectsMachine(event.target.value),
								"aria-label": t("runLocation"),
								children: online.map((target) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
									value: target.name,
									children: target.name
								}, target.name))
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
							type: "button",
							className: EraPanel_module_css_default.link,
							onClick: recheck,
							disabled: checking || name === null,
							"data-testid": "era-recheck-projects",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: "RefreshCw" }),
								" ",
								checking ? t("status_checking") : t("recheck")
							]
						})]
					}),
					machine === null ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: EraPanel_module_css_default.muted,
						children: t("allMachinesOffline", { names: targets.filter((target) => !target.online).map((target) => target.name).join(t("sep")) })
					}) : catalog?.needsUpgrade ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: `${EraPanel_module_css_default.msg} ${EraPanel_module_css_default.tiny}`,
						"data-testid": "era-projects-upgrade",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: t("upgradeTitle", { name: name ?? "" }) }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: EraPanel_module_css_default.hint,
								children: t("upgradeText")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: EraPanel_module_css_default.button,
								onClick: () => memory.openTab("servers"),
								children: machine.kind === "ssh" ? t("viewDeploy") : t("goToServers")
							})
						]
					}) : entries === null ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: EraPanel_module_css_default.muted,
						children: catalog?.problem ?? t("readingProjects", { name: name ?? "" })
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
							className: EraPanel_module_css_default.group,
							"data-testid": "era-projects-mine",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
									className: EraPanel_module_css_default.groupTitle,
									children: t("groupMine")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: EraPanel_module_css_default.box,
									children: [
										mine.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: `${EraPanel_module_css_default.muted} ${EraPanel_module_css_default.tiny}`,
											children: t("noOwnProjects")
										}),
										mine.map(row),
										broken !== null && broken.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: `${EraPanel_module_css_default.project} ${EraPanel_module_css_default.tiny}`,
											"data-testid": "era-descriptor-problems",
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: `${EraPanel_module_css_default.grow} ${EraPanel_module_css_default.tiny}`,
												children: [
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: t("descriptorProblemsTitle", { n: broken.length }) }),
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
														className: EraPanel_module_css_default.changes,
														children: broken.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", { children: [
															/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
																className: EraPanel_module_css_default.mono,
																children: item.file
															}),
															item.field !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [" · ", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
																className: EraPanel_module_css_default.mono,
																children: item.field
															})] }),
															" · ",
															item.message
														] }, `${item.file}:${item.field}:${item.message}`))
													}),
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
														className: EraPanel_module_css_default.hint,
														children: t("descriptorProblemsHint")
													})
												]
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: EraPanel_module_css_default.actions,
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
													type: "button",
													className: EraPanel_module_css_default.button,
													onClick: showHelp,
													children: t("descriptorProblemsHelp")
												}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
													type: "button",
													className: EraPanel_module_css_default.button,
													onClick: recheck,
													disabled: checking,
													children: checking ? t("status_checking") : t("recheck")
												})]
											})]
										})
									]
								}),
								(mine.length > 0 || entriesDir) && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: EraPanel_module_css_default.muted,
									children: entriesDir === null ? t("myProjectsHint") : t("myProjectsHintDir", { dir: entriesDir })
								})
							]
						}),
						official.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
							className: EraPanel_module_css_default.group,
							"data-testid": "era-projects-official",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
								className: EraPanel_module_css_default.groupTitle,
								children: t("groupOfficial")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: EraPanel_module_css_default.box,
								children: official.map(row)
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
							className: EraPanel_module_css_default.group,
							"data-testid": "era-projects-selftest",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
								className: EraPanel_module_css_default.groupTitle,
								children: t("groupSamples")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: EraPanel_module_css_default.box,
								children: [selfTest !== null && selfState !== null && name !== null ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: EraPanel_module_css_default.project,
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: `${EraPanel_module_css_default.grow} ${EraPanel_module_css_default.tiny}`,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: t("selfTestTitle") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("small", { children: t("selfTestWhat") })]
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: `${EraPanel_module_css_default.badge} ${selfState.kind === "ready" ? EraPanel_module_css_default.badgeOk : EraPanel_module_css_default.badgeWarn}`,
											children: selfState.kind === "ready" ? t("status_runnable") : selfState.kind === "dependency" ? t("status_missingNamed", { names: selfState.missing.map((item) => item.label).join(t("sep")) }) : selfState.kind === "upgrade" ? t("status_needsUpgrade") : selfState.kind === "source" ? t(`tree_${selfState.state === "verifying" ? "verifying" : selfState.state}`) : t("status_checking")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
											type: "button",
											className: `${EraPanel_module_css_default.button} ${selfState.kind === "ready" ? EraPanel_module_css_default.buttonPrimary : ""}`,
											disabled: selfState.kind !== "ready",
											"data-testid": "era-run-self-test",
											onClick: () => void store.startSelfTest(name).then((created) => {
												if (created !== null) {
													memory.finishOnboarding(true);
													memory.showPane("detail");
												}
											}),
											children: t("runSelfTestOn", { name })
										})
									]
								}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: EraPanel_module_css_default.muted,
									children: t("selfTestNotListed")
								}), next.kind === "manual" && next.manual.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { className: EraPanel_module_css_default.divider }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
										className: EraPanel_module_css_default.hint,
										children: t("manualNotebooksNote")
									}),
									next.manual.map((entry) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ProjectRow, {
										entry,
										open: openId === entry.entry_id,
										onToggle: () => setOpenId(openId === entry.entry_id ? null : entry.entry_id),
										onCompose: () => void 0,
										t
									}, entry.entry_id))
								] })]
							})]
						})
					] }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("section", {
						className: EraPanel_module_css_default.group,
						"data-testid": "era-projects-sample",
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: EraPanel_module_css_default.box,
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: EraPanel_module_css_default.project,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: `${EraPanel_module_css_default.grow} ${EraPanel_module_css_default.tiny}`,
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: t("sampleTitle") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("small", { children: t("sampleWhat") })]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: `${EraPanel_module_css_default.badge} ${EraPanel_module_css_default.badgeQuiet}`,
										children: t("sampleBadge")
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: EraPanel_module_css_default.button,
										onClick: openSample,
										"data-testid": "era-view-sample",
										children: t("viewSample")
									})
								]
							})
						})
					}),
					machine !== null && catalog?.needsUpgrade !== true && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
						className: EraPanel_module_css_default.details,
						open: helpOpen,
						onToggle: (event) => setHelpOpen(event.currentTarget.open),
						"data-testid": "era-add-project",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("summary", { children: t("howToAddProject") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.tiny,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: t("addProjectText", { dir: entriesDir ?? (machine.kind === "local" ? t("entriesDirLocal") : "~/era/entries") }) }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: EraPanel_module_css_default.muted,
									children: t("projectNotListed", { command: "era entries" })
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
									className: `${EraPanel_module_css_default.pre} ${EraPanel_module_css_default.preScroll}`,
									children: EXAMPLE
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: EraPanel_module_css_default.muted,
									children: t("addProjectRules")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: EraPanel_module_css_default.row,
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: EraPanel_module_css_default.button,
										onClick: recheck,
										disabled: checking,
										children: checking ? t("status_checking") : t("recheck")
									})
								})
							]
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
						className: EraPanel_module_css_default.details,
						"data-testid": "era-legacy-tasks",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("summary", { children: t("legacyTasksGroup") }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: EraPanel_module_css_default.muted,
								children: t("legacyTasksNote")
							}),
							name === null ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: EraPanel_module_css_default.muted,
								children: t("allMachinesOffline", { names: targets.filter((target) => !target.online).map((target) => target.name).join(t("sep")) })
							}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TasksPage, {
								...props,
								targetName: name
							})
						]
					}),
					refreshing !== null && name !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ConfirmDialog, {
						title: t("refreshVersionTitle"),
						what: t("refreshVersionWhat", {
							title: refreshing.title,
							name,
							files: (refreshing.source.changed ?? []).join(t("sep"))
						}),
						confirmLabel: t("refreshVersion"),
						cancelLabel: t("cancel"),
						onCancel: () => setRefreshing(null),
						onConfirm: () => void refreshVersion(),
						testId: "era-refresh-version-dialog"
					})
				]
			});
		}
		// src/client/components/DeployPreview.tsx
		/**
		* "查看部署内容": what a deploy would do to one server, read from the server itself — where it
		* installs, which official source it installs, what service runs there now and what is going on
		* there. Nothing here is guessed: each line comes from the server's defaults, its health report
		* or the local service's report of the official tree, and says so when it has none.
		*/
		function DeployPreview({ api, t, target, officialCommit, busy, onDeploy, onClose }) {
			const [defaults, setDefaults] = (0, react.useState)(null);
			const [report, setReport] = (0, react.useState)(null);
			const [problem, setProblem] = (0, react.useState)(null);
			(0, react.useEffect)(() => {
				const controller = new AbortController();
				api.targetDefaults(target, controller.signal).then((value) => {
					if (!controller.signal.aborted) setDefaults(value);
				}, () => void 0);
				api.testTarget(target, controller.signal).then((value) => {
					if (!controller.signal.aborted) setReport(value);
				}, (error) => {
					if (!controller.signal.aborted) setProblem(describeError(error));
				});
				return () => controller.abort();
			}, [api, target]);
			const health = report?.health ?? null;
			const gpu = gpuSummary(health?.gpus ?? [], t("sep"));
			(health?.active_runs ?? 0) + (health?.queued_runs ?? 0);
			const rows = [
				[t("deployTarget"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: target.sshHost }, "host")],
				[t("deployInstallsTo"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: EraPanel_module_css_default.mono,
					children: defaults === null ? t("loading") : installRoot(defaults) ?? t("notReported")
				}, "root")],
				[t("deployOfficialVersion"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: EraPanel_module_css_default.mono,
					children: officialCommit === null ? t("notReported") : officialCommit.slice(0, 12)
				}, "commit")]
			];
			if (report === null && problem === null) rows.push([t("deployExisting"), t("loading")]);
			else if (problem !== null) rows.push([t("deployExisting"), problem]);
			else if (health === null) rows.push([t("deployExisting"), t("deployNoServiceYet")]);
			else rows.push([t("deployExisting"), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
				t("versionLine", { version: health.version }),
				health.hostname ? ` · ${health.hostname}` : "",
				gpu ? ` · ${gpu.names}` : "",
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
					className: EraPanel_module_css_default.muted,
					children: [" · ", t("queueSummary", {
						active: health.active_runs,
						queued: health.queued_runs
					})]
				})
			] }, "service")]);
			const note = (health?.queued_runs ?? 0) > 0 ? t("deployWaitsQueued", { n: health?.queued_runs }) : health !== null && health.active_runs > 0 ? t("deployWaitsActive", { n: health.active_runs }) : null;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Dialog, {
				title: t("viewDeploy"),
				onClose,
				testId: "era-deploy-preview",
				footer: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
					type: "button",
					className: EraPanel_module_css_default.button,
					"data-autofocus": true,
					onClick: onClose,
					children: t("cancel")
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
					type: "button",
					className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
					onClick: onDeploy,
					disabled: busy || report === null,
					"data-testid": "era-deploy-confirm",
					children: t("deploy")
				})] }),
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dl", {
						className: EraPanel_module_css_default.kv,
						children: rows.map(([name, value]) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: name }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: value })] }, name))
					}),
					note !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: `${EraPanel_module_css_default.msg} ${EraPanel_module_css_default.tiny}`,
						children: note
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: `${EraPanel_module_css_default.muted} ${EraPanel_module_css_default.tiny}`,
						children: t("deployWhatItDoes")
					})
				]
			});
		}
		// src/client/components/ServerEditor.tsx
		/**
		* The form that adds or changes a machine. It opens on one question — where — and each kind of
		* place asks only for what applies to it: a first SSH server for a name, a host and a login; its
		* ports, extra arguments and folders wait under "高级设置".
		*
		* A connection test says something about exactly what was tested. Change the host or the login
		* and the report is no longer shown as if it were about the form as it stands. The first time a
		* server is met its fingerprint is shown whole, with one action — to trust it and test again.
		* There is no box to tick, so there is no ticked box whose result can differ from the button's.
		*/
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
		function ServerEditor({ api, t, configs, saved, hasPassword, kind, useAfterSave, onSaved, onCancel, onPreview, report }) {
			const others = saved === null ? configs : configs.filter((target) => target !== saved);
			const [draft, setDraft] = (0, react.useState)(() => saved === null ? newTarget(kind, others) : {
				...saved,
				password: void 0
			});
			const [args, setArgs] = (0, react.useState)(saved?.sshArgs.join(" ") ?? "");
			const foldersSet = [
				draft.tasksDir,
				draft.userTasksDir,
				draft.runsDir,
				draft.logDir
			].some((folder) => folder !== "");
			const [advanced, setAdvanced] = (0, react.useState)(foldersSet);
			const [password, setPassword] = (0, react.useState)("");
			const [forget, setForget] = (0, react.useState)(false);
			const [testing, setTesting] = (0, react.useState)(false);
			const [trusting, setTrusting] = (0, react.useState)(false);
			const [test, setTest] = (0, react.useState)(null);
			const [faults, setFaults] = (0, react.useState)({});
			const [saving, setSaving] = (0, react.useState)(false);
			const [defaults, setDefaults] = (0, react.useState)(null);
			const trustButton = (0, react.useRef)(null);
			const foldersKey = `${draft.kind}\n${draft.tasksDir}\n${draft.userTasksDir}\n${draft.runsDir}\n${draft.logDir}`;
			(0, react.useEffect)(() => {
				const controller = new AbortController();
				api.targetDefaults({
					...draft,
					password: void 0
				}, controller.signal).then((value) => setDefaults(value)).catch(() => setDefaults(null));
				return () => controller.abort();
			}, [api, foldersKey]);
			/** The draft as it would be saved (the argument list is edited as text); never the password. */
			const finished = () => ({
				...draft,
				name: draft.name.trim(),
				sshHost: draft.sshHost.trim(),
				serviceUrl: draft.serviceUrl.trim(),
				sshArgs: splitArgs(args),
				password: void 0
			});
			/** The draft with the password typed in the form, for the host to log in with (tests, browsing). */
			const withPassword = () => {
				const plain = finished();
				return password === "" ? plain : {
					...plain,
					password
				};
			};
			const browse = { draft: withPassword() };
			const patch = (change) => {
				setDraft((current) => ({
					...current,
					...change
				}));
				setFaults({});
			};
			const changeKind = (next) => {
				if (next === draft.kind) return;
				const fresh = newTarget(next, others);
				setDraft({
					...fresh,
					name: draft.name,
					sshHost: draft.sshHost,
					pythonBin: draft.pythonBin
				});
				setFaults({});
			};
			const problemsOf = (candidate) => {
				const found = {};
				const problem = draftProblem(candidate, others);
				if (problem === "nameRequired") found.name = t("nameRequired");
				else if (problem === "nameDuplicate") found.name = t("nameDuplicate", { name: candidate.name });
				else if (problem === "sshHostRequired") found.host = t("sshHostRequired");
				else if (problem === "addressInvalid") found.address = t("addressInvalid");
				else if (candidate.auth === "password" && password === "" && !hasPassword) found.password = t("v_password");
				return found;
			};
			/** Says what is wrong where, and puts the focus on the first field that is. */
			const showFaults = (found) => {
				setFaults(found);
				const first = [
					"name",
					"host",
					"address",
					"password"
				].find((field) => found[field] !== void 0);
				if (first === void 0) return false;
				globalThis.document?.getElementById(`era-server-${first}`)?.focus();
				return true;
			};
			const runTest = async () => {
				const candidate = withPassword();
				if (addressProblem(candidate) === "sshHostRequired" || candidate.auth === "password" && password === "" && !hasPassword) {
					showFaults(problemsOf(finished()));
					return;
				}
				setTesting(true);
				setTest(null);
				try {
					const answer = await api.testTarget(candidate);
					setTest({
						key: connectionKey(candidate, args, password),
						report: answer
					});
				} catch (error) {
					report(error);
				} finally {
					setTesting(false);
				}
			};
			/** First contact with a server: one action, after the user compared the fingerprint. */
			const trust = async () => {
				const line = shown?.hostKey?.line;
				if (line === void 0) return;
				setTrusting(true);
				try {
					await api.trustHostKey(draft.sshHost.trim(), line);
					await runTest();
				} catch (error) {
					report(error);
				} finally {
					setTrusting(false);
				}
			};
			const save = async () => {
				const candidate = finished();
				if (showFaults(problemsOf(candidate))) return;
				setSaving(true);
				try {
					const passwords = {};
					if (forget) passwords[candidate.name] = "";
					else if (candidate.auth === "password" && password !== "") passwords[candidate.name] = password;
					await api.saveSettings({ targets: saved === null ? [...configs, candidate] : configs.map((target) => target === saved ? candidate : target) }, void 0, passwords);
					await onSaved(candidate.name);
				} catch (error) {
					report(error);
				} finally {
					setSaving(false);
				}
			};
			const key = connectionKey(draft, args, password);
			const shown = test !== null && test.key === key ? test.report : null;
			const needsTrust = shown !== null && shown.hostKey !== void 0 && shown.hostKey !== null && !shown.serviceOk;
			(0, react.useEffect)(() => {
				if (needsTrust) trustButton.current?.focus();
			}, [needsTrust]);
			const emptyHint = (field) => defaults === null ? t("optionalHint") : t("defaultIs", { path: defaults[field] });
			const faultId = (field) => `era-server-${field}`;
			const ssh = draft.kind === "ssh";
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("form", {
				className: EraPanel_module_css_default.compose,
				"data-testid": "era-server-editor",
				noValidate: true,
				onSubmit: (event) => event.preventDefault(),
				"aria-busy": testing || saving || trusting,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
						className: EraPanel_module_css_default.editorTitle,
						children: saved === null ? t("addServer") : `${t("editServer")} · ${saved.name}`
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("fieldset", {
						className: EraPanel_module_css_default.choice,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("legend", {
							className: EraPanel_module_css_default.fieldLabel,
							children: t("chooseLocation")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: EraPanel_module_css_default.choiceRow,
							children: KINDS.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: `${EraPanel_module_css_default.choiceOption} ${draft.kind === item.id ? EraPanel_module_css_default.choiceOn : ""}`,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									type: "radio",
									name: "era-server-kind",
									value: item.id,
									checked: draft.kind === item.id,
									onChange: () => changeKind(item.id)
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: t(item.label) }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("small", { children: t(item.help) })] })]
							}, item.id))
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.form,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("serverName"),
							hint: t("serverNameHint"),
							error: faults.name,
							id: faultId("name"),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
								value: draft.name,
								onChange: (event) => patch({ name: event.target.value }),
								placeholder: t("serverNameExample"),
								autoComplete: "off",
								maxLength: 80
							})
						}), ssh ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("sshHost"),
								hint: t("sshHostHint"),
								error: faults.host,
								id: faultId("host"),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
									value: draft.sshHost,
									onChange: (event) => patch({ sshHost: event.target.value }),
									placeholder: "user@192.168.1.10",
									autoComplete: "off"
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("authMethod"),
								hint: draft.auth === "password" ? t("authPasswordHint") : t("authKeyHint"),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(SelectInput, {
									value: draft.auth ?? "key",
									onChange: (event) => patch({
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
								})
							}),
							draft.auth === "password" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("sshPassword"),
								hint: hasPassword && password === "" ? t("passwordStored") : draft.savePassword === false ? t("passwordSessionHint") : t("passwordFileHint"),
								error: faults.password,
								id: faultId("password"),
								wide: true,
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: EraPanel_module_css_default.pathField,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
										type: "password",
										value: password,
										onChange: (event) => {
											setPassword(event.target.value);
											setForget(false);
										},
										placeholder: hasPassword ? "••••••••" : "",
										autoComplete: "new-password"
									}), hasPassword && password === "" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: EraPanel_module_css_default.button,
										onClick: () => setForget(true),
										disabled: forget,
										children: forget ? t("passwordForgotten") : t("forgetPassword")
									})]
								})
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("savePassword"),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(SelectInput, {
									value: draft.savePassword === false ? "0" : "1",
									onChange: (event) => patch({ savePassword: event.target.value === "1" }),
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
										value: "1",
										children: t("passwordSaveFile")
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
										value: "0",
										children: t("passwordSaveSession")
									})]
								})
							})] })
						] }) : draft.kind === "local" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PathField, {
							t,
							label: t("pythonBin"),
							hint: t("pythonBinHint"),
							mode: "file",
							value: draft.pythonBin,
							onChange: (pythonBin) => patch({ pythonBin }),
							target: browse,
							placeholder: "era",
							buttonLabel: t("pickFileOn", { name: t("kind_local") })
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("serverAddress"),
							error: faults.address,
							id: faultId("address"),
							wide: true,
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
								value: draft.serviceUrl,
								onChange: (event) => patch({ serviceUrl: event.target.value }),
								placeholder: "http://10.0.0.8:18765"
							})
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: `${EraPanel_module_css_default.muted} ${EraPanel_module_css_default.fieldWide}`,
							children: t("urlOnlyConnect")
						})] })]
					}),
					draft.kind !== "url" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: EraPanel_module_css_default.advancedToggle,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
							type: "button",
							className: EraPanel_module_css_default.link,
							onClick: () => setAdvanced((current) => !current),
							"aria-expanded": advanced,
							children: [
								advanced ? "▾" : "▸",
								" ",
								t("advanced")
							]
						})
					}),
					draft.kind !== "url" && advanced && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.form,
						children: [
							ssh ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
									label: t("remotePort"),
									hint: t("remotePortHint"),
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(NumberInput, {
										min: 1,
										max: 65535,
										value: draft.remotePort,
										onChange: (event) => patch({ remotePort: Number(event.target.value) })
									})
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
									label: t("localPort"),
									hint: t("localPortHint"),
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(NumberInput, {
										min: 1024,
										max: 65535,
										value: draft.localPort,
										onChange: (event) => patch({ localPort: Number(event.target.value) })
									})
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
									label: t("sshArgs"),
									hint: t("sshArgsHint"),
									wide: true,
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
										value: args,
										onChange: (event) => setArgs(event.target.value),
										placeholder: "-i ~/.ssh/id_ed25519 -p 22"
									})
								})
							] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("serverAddress"),
								hint: t("serverAddressHint_local"),
								error: faults.address,
								id: faultId("address"),
								wide: true,
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
									value: draft.serviceUrl,
									onChange: (event) => patch({ serviceUrl: event.target.value }),
									placeholder: "http://127.0.0.1:18765"
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(PathField, {
								t,
								label: t("tasksDir"),
								hint: emptyHint("tasksDir"),
								value: draft.tasksDir,
								onChange: (tasksDir) => patch({ tasksDir }),
								target: browse
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(PathField, {
								t,
								label: t("userTasksDir"),
								hint: emptyHint("userTasksDir"),
								value: draft.userTasksDir,
								onChange: (userTasksDir) => patch({ userTasksDir }),
								target: browse
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(PathField, {
								t,
								label: t("runsDir"),
								hint: emptyHint("runsDir"),
								value: draft.runsDir,
								onChange: (runsDir) => patch({ runsDir }),
								target: browse
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(PathField, {
								t,
								label: t("logDir"),
								hint: emptyHint("logDir"),
								value: draft.logDir,
								onChange: (logDir) => patch({ logDir }),
								target: browse
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: EraPanel_module_css_default.actions,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: EraPanel_module_css_default.button,
							onClick: () => void runTest(),
							disabled: testing || saving || trusting,
							"data-testid": "era-test-server",
							children: testing ? t("testing") : t("testConnection")
						})
					}),
					testing && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: `${EraPanel_module_css_default.muted} ${EraPanel_module_css_default.tiny}`,
						role: "status",
						children: t(checkingNow(draft.kind, draft), {
							host: draft.sshHost || t("thisServer"),
							url: draft.serviceUrl
						})
					}),
					shown !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: `${EraPanel_module_css_default.report} ${shown.serviceOk ? EraPanel_module_css_default.reportOk : needsTrust || shown.sshOk ? EraPanel_module_css_default.reportWarn : EraPanel_module_css_default.reportError}`,
						"data-testid": "era-test-report",
						"aria-live": "polite",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: EraPanel_module_css_default.reportTitle,
								children: t("testingReport")
							}),
							shown.messages.map((line, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: line }, index)),
							needsTrust && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: EraPanel_module_css_default.fingerprint,
								"data-testid": "era-trust-host",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: t("trustHost") }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", {
										className: EraPanel_module_css_default.mono,
										children: shown.hostKey?.fingerprint
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										ref: trustButton,
										type: "button",
										className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
										onClick: () => void trust(),
										disabled: trusting,
										"data-testid": "era-trust-and-retest",
										children: trusting ? t("trusting") : t("trustAndRetest")
									})
								]
							}),
							!needsTrust && saved?.kind === "ssh" && (!shown.serviceOk || shown.versionMatches === false) && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: EraPanel_module_css_default.row,
								"data-testid": "era-deploy-offer",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: shown.serviceOk ? t("serverHasOlder") : saved === null ? t("saveBeforeDeploy") : t("serviceNotDeployed") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: EraPanel_module_css_default.button,
									onClick: () => onPreview({
										...saved,
										kind: "ssh"
									}),
									"data-testid": "era-view-deploy",
									children: t("viewDeploy")
								})]
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: `${EraPanel_module_css_default.apart} ${EraPanel_module_css_default.divider}`,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: EraPanel_module_css_default.link,
							onClick: onCancel,
							children: saved === null ? t("backToServers") : t("cancel")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary} ${EraPanel_module_css_default.buttonLarge}`,
							onClick: () => void save(),
							disabled: saving || testing,
							"data-testid": "era-save-server",
							children: saving ? t("saving") : saved === null && useAfterSave ? t("saveAndUse") : t("save")
						})]
					})
				]
			});
		}
		// src/client/pages/ServersPage.tsx
		/**
		* The "服务器" place: every machine ERA can run on, each with what is true of it right now and
		* the actions that change any of it — all through the settings store of the host half, so nothing
		* here needs a restart.
		*
		* Three things are told apart, each shown where it bears on a decision:
		*   - the list says whether the machine's service answers, and when that was last learned;
		*   - the source line says whether the official tree on that machine is the one it must be;
		*   - whether a project can start there is the project's own row, on the projects page.
		* A service that answers is not a machine where everything is ready.
		*
		* A deploy is followed here whichever page is shown (the panel remembers it), so leaving and
		* coming back finds it still going — and nobody starts a second one by clicking again.
		*/
		const KIND_LABEL = {
			local: "kind_local",
			ssh: "kind_ssh",
			url: "kind_url"
		};
		const STATUS_EVERY_SECONDS = 15;
		/** The address line of a server: where its service is reached from this machine. */
		function addressOf(target) {
			if (target.kind === "ssh") return `${target.sshHost}:${target.remotePort} → 127.0.0.1:${target.localPort}`;
			return target.serviceUrl;
		}
		/** What the server said became of a deploy that was cut short, in so many words. */
		function VerdictLine({ verdict, t }) {
			const version = (value) => value === "" ? "" : t("deployVersionIs", { version: value });
			switch (verdict.kind) {
				case "deployed": return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(react_jsx_runtime.Fragment, { children: t("deployVerdictDeployed", { version: version(verdict.version) }) });
				case "previous": {
					const said = verdict.missing.length === 0 ? version(verdict.version) : t("deployVersionIsMissing", {
						version: verdict.version,
						missing: verdict.missing.join("、")
					});
					return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(react_jsx_runtime.Fragment, { children: verdict.restored ? t("deployVerdictRestored", { version: said }) : t("deployVerdictPrevious", { version: said }) });
				}
				case "absent": return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(react_jsx_runtime.Fragment, { children: t("deployVerdictAbsent") });
				default: return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(react_jsx_runtime.Fragment, { children: t("deployVerdictUnknown", { detail: verdict.detail }) });
			}
		}
		/**
		* What a deploy looks like now, by its log: its phase, its latest output, and — once it failed —
		* what became of the old service. One that a restart of the host cut short has no result of its
		* own: what the server said became of it stands in place of one, and the log stays open.
		*/
		function DeployStatus({ deploy, onClear, onRecheck, t }) {
			const log = (0, react.useRef)(null);
			const last = deploy.lines.at(-1) ?? "";
			const stage = deployStage(deploy.lines);
			const failed = deploy.done && !deploy.interrupted && deploy.ok !== true;
			const recovery = deployRecovery(deploy.lines, failed, deploy.hadService);
			const verdict = deploy.interrupted ? deploy.verdict : null;
			(0, react.useEffect)(() => {
				const element = log.current;
				if (!deploy.done && element !== null) element.scrollTop = element.scrollHeight;
			}, [deploy.lines.length, deploy.done]);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: `${EraPanel_module_css_default.deployBox} ${deploy.done ? "" : EraPanel_module_css_default.deployGoing}`,
				"data-testid": "era-deploy-status",
				"aria-live": "polite",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.apart,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", {
							className: deploy.done ? deploy.interrupted ? EraPanel_module_css_default.warnText : deploy.ok === true ? EraPanel_module_css_default.okText : EraPanel_module_css_default.errorText : void 0,
							children: deploy.interrupted ? t("deployInterruptedOn", { name: deploy.name }) : deploy.done ? deploy.ok === true ? t("deployDoneOn", { name: deploy.name }) : t("deployFailedOn", { name: deploy.name }) : t("deploying", { name: deploy.name })
						}), deploy.done && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: EraPanel_module_css_default.link,
							onClick: onClear,
							children: t("closeLog")
						})]
					}),
					!deploy.done && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: `${EraPanel_module_css_default.muted} ${EraPanel_module_css_default.tiny}`,
						role: "status",
						children: [stage === null ? t("deployWaiting") : t(`deployStage_${stage}`), last !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: EraPanel_module_css_default.deployLast,
							children: [" · ", last]
						})]
					}),
					deploy.interrupted && (verdict === null ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: `${EraPanel_module_css_default.muted} ${EraPanel_module_css_default.tiny}`,
						role: "status",
						"data-testid": "era-deploy-verdict",
						"data-verdict": "asking",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: EraPanel_module_css_default.row,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: EraPanel_module_css_default.spinner,
								"aria-hidden": "true"
							}), t("deployVerdictAsking", { name: deploy.name })]
						}), !deploy.fromRecord && deploy.lines.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("deployLogMissing") })]
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: `${EraPanel_module_css_default.tiny} ${verdict.kind === "deployed" ? EraPanel_module_css_default.okText : verdict.kind === "previous" && verdict.restored ? EraPanel_module_css_default.okText : verdict.kind === "absent" ? EraPanel_module_css_default.errorText : EraPanel_module_css_default.warnText}`,
						"data-testid": "era-deploy-verdict",
						"data-verdict": verdict.kind,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(VerdictLine, {
							verdict,
							t
						}), verdict.kind === "unknown" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonSmall}`,
							onClick: onRecheck,
							"data-testid": "era-deploy-recheck",
							children: t("deployVerdictAgain")
						})]
					})),
					recovery === "restored" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: EraPanel_module_css_default.tiny,
						children: t("deployRestored")
					}),
					recovery === "unknown" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: `${EraPanel_module_css_default.tiny} ${EraPanel_module_css_default.warnText}`,
						children: t("deployRecoveryUnknown")
					}),
					recovery === "nothing-to-restore" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: `${EraPanel_module_css_default.tiny} ${EraPanel_module_css_default.muted}`,
						children: t("deployNothingToRestore")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
						className: EraPanel_module_css_default.details,
						open: !deploy.done || deploy.interrupted,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("summary", { children: t("deployLog") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
							ref: log,
							className: `${EraPanel_module_css_default.pre} ${EraPanel_module_css_default.preScroll} ${EraPanel_module_css_default.deployLog}`,
							children: deploy.lines.join("\n") || (deploy.fromRecord ? t("loading") : t("deployLogEmpty"))
						})]
					})
				]
			});
		}
		function ServersPage({ api, t, targets, settings, report, notice, reload, memory, runs }) {
			const panel = useStore(memory);
			const { statusAt } = useStore(runs);
			const configs = settings?.targets ?? [];
			const defaultTarget = settings?.defaultTarget ?? "";
			const localVersion = targets.find((target) => target.kind === "local" && target.health)?.health?.version ?? null;
			const officialCommit = targets.find((target) => target.health?.upstream?.commit)?.health?.upstream?.commit ?? null;
			const deploying = Object.values(panel.deploys).some((job) => !job.done);
			const [editor, setEditor] = (0, react.useState)(null);
			const [testingName, setTestingName] = (0, react.useState)(null);
			const [listTest, setListTest] = (0, react.useState)(null);
			const [preview, setPreview] = (0, react.useState)(null);
			const [confirmDelete, setConfirmDelete] = (0, react.useState)(null);
			const statusOf = (name) => targets.find((target) => target.name === name);
			const sshOf = (target) => target.kind === "ssh" ? {
				...target,
				kind: "ssh"
			} : null;
			const savedHasPassword = (target) => target.hasPassword === true;
			const openNew = (kind = "ssh") => {
				setListTest(null);
				setEditor({
					saved: null,
					hasPassword: false,
					kind,
					useAfterSave: memory.get().useAfterSave
				});
			};
			const openEdit = (saved, hasPassword) => {
				setListTest(null);
				setEditor({
					saved,
					hasPassword,
					kind: saved.kind,
					useAfterSave: false
				});
			};
			const consumed = (0, react.useRef)(false);
			(0, react.useEffect)(() => {
				if (consumed.current) return;
				consumed.current = true;
				const kind = memory.takeServerIntent();
				if (kind !== null) openNew(kind);
			}, []);
			const onSaved = async (name) => {
				const isNew = editor?.saved === null;
				setEditor(null);
				await reload();
				notice(t("saved"));
				if (isNew) memory.machineSaved(name);
			};
			const testExisting = async (target) => {
				setTestingName(target.name);
				setListTest(null);
				try {
					setListTest({
						name: target.name,
						report: await api.testTarget(target)
					});
				} catch (error) {
					report(error);
				} finally {
					setTestingName(null);
				}
			};
			/** A saved server met again with a key that is not trusted: one action, then the test again. */
			const trustExisting = async (target, line) => {
				setTestingName(target.name);
				try {
					await api.trustHostKey(target.sshHost, line);
					setListTest({
						name: target.name,
						report: await api.testTarget(target)
					});
				} catch (error) {
					report(error);
				} finally {
					setTestingName(null);
				}
			};
			const startDeploy = (target) => {
				setPreview(null);
				const hadService = statusOf(target.name)?.online === true;
				api.deploy(target).then(({ jobId }) => memory.setDeploy(target.name, {
					name: target.name,
					jobId,
					lines: [],
					done: false,
					ok: null,
					startedAt: Date.now(),
					hadService,
					interrupted: false,
					verdict: null,
					fromRecord: false,
					checks: 0
				})).catch(report);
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
				setConfirmDelete(null);
				try {
					await api.saveSettings({ targets: configs.filter((item) => item !== target) });
					await reload();
				} catch (error) {
					report(error);
				}
			};
			const header = /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.pageHead,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h1", { children: t("tab_servers") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					className: `${EraPanel_module_css_default.muted} ${EraPanel_module_css_default.intro}`,
					children: t("serversIntro")
				})] }), editor === null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
					type: "button",
					className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
					onClick: () => openNew(),
					"data-testid": "era-add-server",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: "Plus" }),
						" ",
						t("addServer")
					]
				})]
			});
			if (settings === null) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.page,
				children: [header, /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					className: EraPanel_module_css_default.muted,
					children: t("loading")
				})]
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: EraPanel_module_css_default.page,
				"data-testid": "era-servers",
				children: [
					header,
					editor !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ServerEditor, {
						api,
						t,
						configs,
						saved: editor.saved,
						hasPassword: editor.hasPassword,
						kind: editor.kind,
						useAfterSave: editor.useAfterSave,
						onSaved,
						onCancel: () => setEditor(null),
						onPreview: (target) => setPreview(target),
						report
					}),
					editor === null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: `${EraPanel_module_css_default.muted} ${EraPanel_module_css_default.tiny}`,
							children: t("serversThreeLayers")
						}),
						configs.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: `${EraPanel_module_css_default.detailEmpty} ${EraPanel_module_css_default.muted}`,
							"data-testid": "era-no-servers",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: t("noServers") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: EraPanel_module_css_default.row,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
									onClick: () => openNew("local"),
									"data-testid": "era-setup-local",
									children: t("setUpLocal")
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: EraPanel_module_css_default.button,
									onClick: () => openNew("ssh"),
									children: t("connectServer")
								})]
							})]
						}),
						configs.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
							className: EraPanel_module_css_default.servers,
							children: configs.map((target) => {
								const status = statusOf(target.name);
								const health = status?.health ?? null;
								const tree = health?.upstream;
								const online = status?.online === true;
								const gpu = gpuSummary(health?.gpus ?? [], t("sep"));
								const deploy = panel.deploys[target.name];
								const ssh = sshOf(target);
								const versionDiffers = health !== null && localVersion !== null && target.kind !== "local" && health.version !== localVersion;
								const busy = testingName !== null;
								return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", {
									className: EraPanel_module_css_default.serverRow,
									"data-testid": "era-server-row",
									"data-server": target.name,
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: EraPanel_module_css_default.serverHead,
											children: [
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: EraPanel_module_css_default.tile,
													children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: target.kind === "local" ? "Monitor" : "Server" })
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
													className: `${EraPanel_module_css_default.tiny} ${EraPanel_module_css_default.grow}`,
													children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
														className: EraPanel_module_css_default.cellStatus,
														children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: target.name }), target.name === defaultTarget && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
															className: `${EraPanel_module_css_default.badge} ${EraPanel_module_css_default.badgeInfo}`,
															children: t("isDefault")
														})]
													}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
														className: EraPanel_module_css_default.muted,
														children: [
															t(KIND_LABEL[target.kind]),
															" · ",
															/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
																className: EraPanel_module_css_default.mono,
																children: addressOf(target)
															})
														]
													})]
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
													"data-testid": "era-server-service",
													className: EraPanel_module_css_default.cellStatus,
													children: [
														/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
															className: `${EraPanel_module_css_default.dot} ${online ? EraPanel_module_css_default.dotOk : status === void 0 ? EraPanel_module_css_default.dotQuiet : EraPanel_module_css_default.dotError}`,
															"aria-hidden": "true"
														}),
														online ? t("online") : t("offline"),
														" · ",
														health ? t("versionLine", { version: health.version }) : t("notReported")
													]
												})
											]
										}),
										health && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: EraPanel_module_css_default.serverFacts,
											children: [gpu ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: EraPanel_module_css_default.tiny,
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("small", { children: t("gpuUsage") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", { children: [
													gpu.names,
													" · ",
													gpu.util,
													"%"
												] })]
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: EraPanel_module_css_default.tiny,
												title: t("gpuLine", {
													name: gpu.names,
													used: gpu.usedGb,
													total: gpu.totalGb,
													util: gpu.util
												}),
												children: [
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)("small", { children: t("memoryUsage") }),
													/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", { children: [
														gpu.usedGb,
														" / ",
														gpu.totalGb,
														" GB"
													] }),
													gpu.totalGb > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
														className: EraPanel_module_css_default.gauge,
														"aria-hidden": "true",
														children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { style: { width: `${Math.min(100, Math.max(0, gpu.usedGb / gpu.totalGb * 100))}%` } })
													})
												]
											})] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: EraPanel_module_css_default.muted,
												children: t("noGpu")
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: EraPanel_module_css_default.tiny,
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("small", { children: t("runQueue") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: t("queueSummary", {
													active: health.active_runs,
													queued: health.queued_runs
												}) })]
											})]
										}),
										status?.detail && !online && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
											className: `${EraPanel_module_css_default.tiny} ${EraPanel_module_css_default.errorText} ${EraPanel_module_css_default.wrap}`,
											children: status.detail
										}),
										deploy !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(DeployStatus, {
											deploy,
											onClear: () => memory.setDeploy(target.name, null),
											onRecheck: () => memory.recheckDeploy(target.name),
											t
										}),
										listTest !== null && listTest.name === target.name && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: `${EraPanel_module_css_default.report} ${listTest.report.serviceOk ? EraPanel_module_css_default.reportOk : EraPanel_module_css_default.reportWarn}`,
											"data-testid": "era-test-report",
											"aria-live": "polite",
											children: [
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
													className: EraPanel_module_css_default.reportTitle,
													children: t("testingReport")
												}),
												listTest.report.messages.map((line, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: line }, index)),
												listTest.report.hostKey !== void 0 && listTest.report.hostKey !== null && !listTest.report.serviceOk && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
													className: EraPanel_module_css_default.fingerprint,
													"data-testid": "era-trust-host",
													children: [
														/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { children: t("trustHost") }),
														/* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", {
															className: EraPanel_module_css_default.mono,
															children: listTest.report.hostKey.fingerprint
														}),
														/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
															type: "button",
															className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
															onClick: () => void trustExisting(target, listTest.report.hostKey?.line ?? ""),
															disabled: busy,
															"data-testid": "era-trust-and-retest",
															children: t("trustAndRetest")
														})
													]
												}),
												ssh !== null && !listTest.report.serviceOk && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
													className: EraPanel_module_css_default.row,
													children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("serviceNotDeployed") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
														type: "button",
														className: EraPanel_module_css_default.button,
														onClick: () => setPreview(ssh),
														children: t("viewDeploy")
													})]
												})
											]
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: EraPanel_module_css_default.apart,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: EraPanel_module_css_default.serverSource,
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
													className: tree?.state === "missing" || tree?.state === "mismatch" ? EraPanel_module_css_default.errorText : EraPanel_module_css_default.muted,
													title: tree?.problems.join("\n") || tree?.commit,
													"data-testid": "era-server-source",
													children: [
														/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: tree?.state === "verified" ? "ShieldCheck" : "Folder" }),
														t("officialSource"),
														" · ",
														t(`tree_${tree?.state ?? "unknown"}`, { commit: tree?.commit.slice(0, 12) ?? "" })
													]
												}), versionDiffers && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: EraPanel_module_css_default.warnText,
													children: t("versionStale")
												})]
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: EraPanel_module_css_default.row,
												children: [
													/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
														type: "button",
														className: EraPanel_module_css_default.button,
														onClick: () => void testExisting(target),
														disabled: busy || deploying,
														"data-testid": "era-test-server",
														children: [
															/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: "Cable" }),
															" ",
															testingName === target.name ? t("testing") : t("testConnection")
														]
													}),
													ssh !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
														type: "button",
														className: `${EraPanel_module_css_default.button} ${health && (versionDiffers || tree?.state === "mismatch" || tree?.state === "missing") ? EraPanel_module_css_default.buttonPrimary : ""}`,
														onClick: () => setPreview(ssh),
														disabled: deploying || busy,
														title: deploying ? t("deployInProgress") : void 0,
														"data-testid": "era-deploy",
														children: [
															/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: "CloudUpload" }),
															" ",
															t("deploy")
														]
													}),
													/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
														type: "button",
														className: EraPanel_module_css_default.button,
														onClick: () => openEdit(target, savedHasPassword(target)),
														"data-testid": "era-edit-server",
														children: [
															/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: "Pencil" }),
															" ",
															t("editServer")
														]
													}),
													/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
														className: EraPanel_module_css_default.menu,
														onKeyDown: menuKeys,
														onToggle: (event) => placeMenu(event.currentTarget),
														children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("summary", {
															className: EraPanel_module_css_default.button,
															"aria-label": t("moreActions"),
															children: "⋯"
														}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
															className: EraPanel_module_css_default.menuItems,
															"data-menu-items": "",
															children: [target.name !== defaultTarget && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
																type: "button",
																className: EraPanel_module_css_default.link,
																onClick: () => void makeDefault(target.name),
																children: t("setDefault")
															}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
																type: "button",
																className: `${EraPanel_module_css_default.link} ${EraPanel_module_css_default.errorText}`,
																onClick: () => {
																	const load = loadOf(target);
																	if (load > 0) report(new Error(t("serverBusy", {
																		name: target.name,
																		n: load
																	})));
																	else setConfirmDelete(target);
																},
																disabled: deploying,
																"data-testid": "era-delete-server",
																children: t("deleteServer")
															})]
														})]
													})
												]
											})]
										})
									]
								}, target.name);
							})
						}),
						configs.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: `${EraPanel_module_css_default.muted} ${EraPanel_module_css_default.tiny}`,
							"data-testid": "era-status-time",
							children: t("statusRefreshed", {
								time: fmtWhen(new Date(statusAt).toISOString(), Date.now()),
								every: STATUS_EVERY_SECONDS
							})
						})
					] }),
					preview !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(DeployPreview, {
						api,
						t,
						target: preview,
						officialCommit,
						busy: deploying,
						onDeploy: () => startDeploy(preview),
						onClose: () => setPreview(null)
					}),
					confirmDelete !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ConfirmDialog, {
						title: t("deleteServer"),
						what: t("confirmDeleteServer", { name: confirmDelete.name }),
						confirmLabel: t("deleteServer"),
						cancelLabel: t("cancel"),
						onConfirm: () => void remove(confirmDelete),
						onCancel: () => setConfirmDelete(null),
						testId: "era-confirm-delete-server"
					})
				]
			});
		}
		// src/client/pages/ModelPage.tsx
		function fromSettings(generator) {
			return {
				kind: generator.kind,
				model: generator.model,
				baseUrl: generator.baseUrl,
				apiKeyEnv: generator.apiKeyEnv,
				apiKey: "",
				temperature: String(generator.temperature),
				scriptedPrograms: generator.scriptedPrograms
			};
		}
		/**
		* How the tasks of the plugin's own protocol get their candidates: a model that rewrites the
		* program, or a fixed sequence of scripts. This is for those tasks only — an original project
		* reads its own model configuration from its own environment, so this is not where a project's
		* credential problem is fixed. Saved on its own: nothing of the general settings is sent with it,
		* and the stored key itself is never sent to the browser.
		*/
		function ModelPage({ api, t, settings, report, notice, reload }) {
			const [form, setForm] = (0, react.useState)(null);
			const [dirty, setDirty] = (0, react.useState)(false);
			const [saving, setSaving] = (0, react.useState)(false);
			const [testing, setTesting] = (0, react.useState)(false);
			const [testResult, setResult] = (0, react.useState)(null);
			(0, react.useEffect)(() => {
				if (settings !== null && !dirty) setForm(fromSettings(settings.generator));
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
					await api.saveSettings({ generator }, form.apiKey.trim() === "" ? void 0 : form.apiKey.trim());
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
				setSaving(true);
				try {
					await api.saveSettings({}, "");
					setDirty(false);
					await reload();
					notice(t("saved"));
				} catch (error) {
					report(error);
				} finally {
					setSaving(false);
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
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: EraPanel_module_css_default.box,
				"data-testid": "era-legacy-generator",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
						className: EraPanel_module_css_default.groupTitle,
						children: t("legacyGeneratorTitle")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: `${EraPanel_module_css_default.muted} ${EraPanel_module_css_default.intro}`,
						children: t("legacyGeneratorScope")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.form,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
							label: t("generatorKind"),
							wide: true,
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(SelectInput, {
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
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
									value: form.model,
									onChange: (event) => patch({ model: event.target.value }),
									placeholder: "deepseek-chat"
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("baseUrl"),
								hint: t("baseUrlHint"),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
									value: form.baseUrl,
									onChange: (event) => patch({ baseUrl: event.target.value })
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("apiKeyEnv"),
								hint: t("apiKeyEnvHint"),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
									value: form.apiKeyEnv,
									onChange: (event) => patch({ apiKeyEnv: event.target.value })
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
								label: t("temperature"),
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(NumberInput, {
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
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TextInput, {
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
								"data-testid": "era-save-generator",
								children: t("saveGenerator")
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
								disabled: saving,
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
			});
		}
		// src/client/pages/SettingsPage.tsx
		/** The refresh interval as the form holds it: in seconds, as text, so the user can type through a partial value. */
		const secondsOf = (pollMs) => String(Math.round(pollMs / 100) / 10);
		const POLL_MIN_SECONDS = .5;
		const POLL_MAX_SECONDS = 60;
		const POLL_FIELD = "era-field-poll";
		/**
		* "设置": the general settings of the panel, and — under a heading that says what it is for —
		* how the tasks of the plugin's own generate their candidates. The two are saved separately, so
		* saving one never sends what was typed into the other, and neither is the place to fix the
		* credentials of an original project (those are the project's own).
		*/
		function SettingsPage(props) {
			const { api, t, settings, report, notice, reload, memory } = props;
			const [pollSeconds, setPollSeconds] = (0, react.useState)("");
			const [pollTouched, setPollTouched] = (0, react.useState)(false);
			const [toolsEnabled, setToolsEnabled] = (0, react.useState)(true);
			const [toolsTouched, setToolsTouched] = (0, react.useState)(false);
			const [follow, setFollow] = (0, react.useState)(true);
			const [problem, setProblem] = (0, react.useState)(null);
			const [saving, setSaving] = (0, react.useState)(false);
			(0, react.useEffect)(() => {
				if (settings === null) return;
				if (!pollTouched) setPollSeconds(secondsOf(settings.pollMs));
				if (!toolsTouched) setToolsEnabled(settings.toolsEnabled);
				setFollow(memory.get().followLog);
			}, [
				settings,
				pollTouched,
				toolsTouched,
				memory
			]);
			if (settings === null) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: EraPanel_module_css_default.muted,
				children: t("loading")
			});
			const save = async () => {
				const patch = {};
				if (pollTouched) {
					const ms = Math.round(Number(pollSeconds) * 1e3);
					if (pollSeconds.trim() === "" || !Number.isFinite(ms) || ms < POLL_MIN_SECONDS * 1e3 || ms > POLL_MAX_SECONDS * 1e3) {
						setProblem(t("pollRange", {
							min: POLL_MIN_SECONDS,
							max: POLL_MAX_SECONDS
						}));
						globalThis.document?.getElementById(POLL_FIELD)?.focus();
						return;
					}
					patch.pollMs = ms;
				}
				if (toolsTouched) patch.toolsEnabled = toolsEnabled;
				if (Object.keys(patch).length === 0) {
					notice(t("nothingToSave"));
					return;
				}
				setProblem(null);
				setSaving(true);
				try {
					await api.saveSettings(patch);
					setPollTouched(false);
					setToolsTouched(false);
					await reload();
					notice(t("saved"));
				} catch (error) {
					report(error);
				} finally {
					setSaving(false);
				}
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: `${EraPanel_module_css_default.page} ${EraPanel_module_css_default.stack} ${EraPanel_module_css_default.settings}`,
				"data-testid": "era-settings",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h1", { children: t("tab_settings") }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: EraPanel_module_css_default.box,
						"data-testid": "era-settings-general",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
								className: EraPanel_module_css_default.groupTitle,
								children: t("generalSettings")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: EraPanel_module_css_default.settingRows,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
										label: t("pollSeconds"),
										id: POLL_FIELD,
										hint: t("pollSecondsHint"),
										error: pollTouched && problem !== null ? problem : null,
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(NumberInput, {
											min: POLL_MIN_SECONDS,
											max: POLL_MAX_SECONDS,
											step: .5,
											value: pollSeconds,
											onChange: (event) => {
												setPollSeconds(event.target.value);
												setPollTouched(true);
												setProblem(null);
											}
										})
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
										label: t("toolsEnabled"),
										hint: t("toolsEnabledHint"),
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CheckInput, {
											role: "switch",
											checked: toolsEnabled,
											onChange: (event) => {
												setToolsEnabled(event.target.checked);
												setToolsTouched(true);
											}
										})
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Field, {
										label: t("followLogSetting"),
										hint: t("followLogSettingHint"),
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CheckInput, {
											role: "switch",
											checked: follow,
											onChange: (event) => {
												setFollow(event.target.checked);
												memory.setFollowLog(event.target.checked);
											}
										})
									})
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: EraPanel_module_css_default.apart,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: EraPanel_module_css_default.muted,
									children: t("takesEffectNow")
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
									onClick: () => void save(),
									disabled: saving,
									"data-testid": "era-save-general",
									children: t("saveGeneral")
								})]
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ModelPage, { ...props })
				]
			});
		}
		// src/client/runstore.ts
		/** How often the list is read again, in polls of the selected run. */
		const LIST_EVERY_N_TICKS = 5;
		/** A finished run is asked about again only this often, in the same polls. */
		const SETTLED_EVERY_N_TICKS = 5;
		/** How long what is known of a machine's projects stands. */
		const CATALOG_EVERY_MS = 6e4;
		/** How long after the last keystroke in the search box the machines are asked again. */
		const SEARCH_PAUSE_MS = 250;
		const NO_CANDIDATE = {
			id: null,
			metric: null,
			detail: null,
			error: null
		};
		/** The service refused because it predates original entries (it said so with a 409). */
		function needsUpgrade(error) {
			return error instanceof EraApiError && error.code === "service-unavailable" && error.status === 409;
		}
		const isNotFound = (error) => error instanceof EraApiError && error.code === "not-found";
		/** Reads the whole event log of a run from the start. */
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
		var RunStore = class {
			api;
			state;
			listeners = /* @__PURE__ */ new Set();
			report;
			now;
			start;
			onCreated;
			/** Bumped whenever another run is looked at: an answer for the one before is dropped. */
			generation = 0;
			catalogGenerations = /* @__PURE__ */ new Map();
			catalogReads = /* @__PURE__ */ new Map();
			ticks = 0;
			ticking = false;
			listing = false;
			/** A refresh was asked for while one was going: it runs once more when that one is done. */
			listingAgain = false;
			loadingMore = false;
			creating = false;
			/** How the list is being looked at: a search or a status is the machines' own to answer. */
			filter = {
				status: "all",
				target: "all",
				query: ""
			};
			searchTimer;
			/**
			* For each machine that pages its history: the cursor after the last page read without a
			* search (null: its history was read to the end at the time).
			*/
			oldest = /* @__PURE__ */ new Map();
			searchPauseMs;
			/** Set once a run was chosen (or the list was known and had none): new data never steals it. */
			settled = false;
			/** The sample result is what is being looked at. */
			sampleOpen = false;
			constructor(api, options = {}) {
				this.api = api;
				this.report = options.report ?? (() => void 0);
				this.now = options.now ?? (() => Date.now());
				this.start = {
					attempts: options.start?.attempts ?? 20,
					pauseMs: options.start?.pauseMs ?? 3e3
				};
				this.searchPauseMs = options.searchPauseMs ?? SEARCH_PAUSE_MS;
				this.onCreated = options.onCreated;
				this.state = {
					targets: [],
					statusAt: this.now(),
					runs: [],
					historyLoading: false,
					historyLoaded: false,
					more: {},
					loadingMore: false,
					catalog: {},
					selected: null,
					detail: null,
					stopRequested: [],
					submitting: null,
					candidate: NO_CANDIDATE
				};
			}
			get = () => this.state;
			subscribe = (listener) => {
				this.listeners.add(listener);
				return () => {
					this.listeners.delete(listener);
				};
			};
			set(patch) {
				this.state = {
					...this.state,
					...typeof patch === "function" ? patch(this.state) : patch
				};
				for (const listener of [...this.listeners]) listener();
			}
			patchDetail(patch) {
				if (this.state.detail === null) return;
				this.set({ detail: {
					...this.state.detail,
					...patch
				} });
			}
			/** The machines as the shell last learned of them. */
			setTargets(targets) {
				const selected = this.state.selected;
				if (selected !== null && !this.sampleOpen && !targets.some((target) => target.name === selected.target)) {
					this.generation += 1;
					this.set({
						targets,
						statusAt: this.now(),
						selected: null,
						detail: null
					});
					return;
				}
				this.set({
					targets,
					statusAt: this.now()
				});
			}
			target(name) {
				return this.state.targets.find((target) => target.name === name);
			}
			isReachable(name) {
				return this.target(name)?.online === true;
			}
			catalogOf(target) {
				return this.state.catalog[target];
			}
			entryOf(target, entryId) {
				return this.state.catalog[target]?.entries?.find((entry) => entry.entry_id === entryId);
			}
			taskOf(target, taskId) {
				return this.state.catalog[target]?.tasks?.find((task) => task.id === taskId);
			}
			/** The entries of a machine as last read; null while they were never read. */
			entries(target) {
				return this.state.catalog[target]?.entries ?? null;
			}
			/** What a run is called, what its project is called, and where that project comes from. */
			namesOf(run) {
				const entry = isUpstream(run) ? this.entryOf(run.target, run.entry_id) : void 0;
				const task = isUpstream(run) ? void 0 : this.taskOf(run.target, run.task_id);
				return {
					title: runTitle(run, entry, task),
					project: entry?.title ?? task?.title ?? "",
					kind: runKind(run, entry)
				};
			}
			/** Reads what a machine's projects are unless it was read a moment ago. */
			async ensureCatalog(target, force = false) {
				const read = this.catalogReads.get(target);
				if (!force && read !== void 0 && this.now() - read < CATALOG_EVERY_MS) return;
				this.catalogReads.set(target, this.now());
				const mine = (this.catalogGenerations.get(target) ?? 0) + 1;
				this.catalogGenerations.set(target, mine);
				const [entryList, taskList] = await Promise.all([this.api.listEntries(target).then((list) => ({
					list,
					problem: null,
					needsUpgrade: false
				}), (error) => ({
					list: null,
					problem: describeError(error),
					needsUpgrade: needsUpgrade(error)
				})), this.api.listTasks(target).catch(() => null)]);
				if (mine !== this.catalogGenerations.get(target)) return;
				this.set((state) => ({ catalog: {
					...state.catalog,
					[target]: {
						entries: entryList.list,
						tasks: taskList,
						problem: entryList.problem,
						needsUpgrade: entryList.needsUpgrade,
						readAt: this.now()
					}
				} }));
			}
			/** Whether the machine's service pages its history (an older one gives all of it at once). */
			pages(target) {
				return target.health?.capabilities?.includes("runs-page") === true;
			}
			/** What of the filter the machines are told: a search and a status are theirs to answer, a machine is not. */
			askedFor() {
				return {
					...this.filter.query.trim() === "" ? {} : { query: this.filter.query.trim() },
					...this.filter.status === "all" ? {} : { state: this.filter.status }
				};
			}
			/**
			* Remembers how the list is being looked at. A search or a status is answered by the machines
			* that page their history (the rest is filtered here), so they are asked again once the user
			* stops typing; what was read of their older pages stays.
			*/
			setFilter(filter) {
				const same = this.filter.query === filter.query && this.filter.status === filter.status;
				this.filter = filter;
				if (same || !this.state.targets.some((target) => this.pages(target))) return;
				if (this.searchTimer !== void 0) clearTimeout(this.searchTimer);
				this.searchTimer = setTimeout(() => {
					this.searchTimer = void 0;
					this.refreshAll();
				}, this.searchPauseMs);
			}
			/**
			* Whether a machine's first page, as just answered, joins on to what was read of its history
			* before: the newest run known of it is on the page, and the page reaches down to (or past)
			* the oldest run known of it. Then the pages read before still follow the page without a
			* gap. Otherwise — the history grew at its old end, or grew at its new end past what was
			* read — there may be pages in between that were never read, so the reading starts again from
			* the page before this one (pages read already are not added twice).
			*/
			joinsOn(target, page) {
				const known = this.state.runs.filter((run) => run.target === target).map((run) => run.run_id).sort();
				const oldest = known[0];
				const newest = known.at(-1);
				const bottom = page.at(-1)?.run_id;
				if (oldest === void 0 || newest === void 0 || bottom === void 0) return false;
				return page.some((run) => run.run_id === newest) && bottom >= oldest;
			}
			/** Asks every machine for its runs (and, now and then, for its projects). */
			async refreshAll() {
				if (this.listing) {
					this.listingAgain = true;
					return;
				}
				this.listing = true;
				this.set((state) => ({ historyLoading: state.historyLoaded ? false : true }));
				try {
					const targets = this.state.targets;
					const asked = this.askedFor();
					const filtered = asked.query !== void 0 || asked.state !== void 0;
					const reads = await Promise.all(targets.map(async (target) => {
						try {
							if (this.pages(target) && this.api.pageRuns !== void 0) {
								const page = await this.api.pageRuns(asked, target.name);
								return {
									target: target.name,
									ok: true,
									runs: page.runs,
									next: page.next,
									filtered
								};
							}
							return {
								target: target.name,
								ok: true,
								runs: await this.api.listRuns(target.name)
							};
						} catch {
							return {
								target: target.name,
								ok: false
							};
						}
					}));
					for (const name of this.oldest.keys()) if (!targets.some((target) => target.name === name)) this.oldest.delete(name);
					const more = {};
					for (const read of reads) {
						if (!read.ok || read.next === void 0) continue;
						if (read.filtered === true) more[read.target] = read.next;
						else {
							if (read.next === null) this.oldest.set(read.target, null);
							else if (this.oldest.get(read.target) === void 0 || !this.joinsOn(read.target, read.runs)) this.oldest.set(read.target, read.next);
							more[read.target] = this.oldest.get(read.target) ?? null;
						}
					}
					this.set((state) => ({
						runs: mergeRuns(state.runs, reads, targets.map((target) => target.name), this.now()),
						more,
						historyLoading: false,
						historyLoaded: true
					}));
					this.settle();
					await Promise.all(targets.filter((target) => target.online).map((target) => this.ensureCatalog(target.name)));
				} finally {
					this.listing = false;
					if (this.listingAgain) {
						this.listingAgain = false;
						this.refreshAll();
					}
				}
			}
			/**
			* Reads the page before the last one read, of every machine the list shows that has one. A
			* machine that does not answer keeps its page to be asked for again.
			*/
			async loadMore() {
				const pageRuns = this.api.pageRuns?.bind(this.api);
				if (this.loadingMore || pageRuns === void 0) return;
				const asked = this.askedFor();
				const filtered = asked.query !== void 0 || asked.state !== void 0;
				const waits = Object.entries(this.state.more).flatMap(([name, cursor]) => cursor !== null && (this.filter.target === "all" || name === this.filter.target) && this.isReachable(name) ? [[name, cursor]] : []);
				if (waits.length === 0) return;
				this.loadingMore = true;
				this.set({ loadingMore: true });
				try {
					const pages = await Promise.all(waits.map(async ([target, before]) => {
						try {
							const page = await pageRuns({
								...asked,
								before
							}, target);
							return {
								target,
								ok: true,
								runs: page.runs,
								next: page.next
							};
						} catch {
							return {
								target,
								ok: false
							};
						}
					}));
					this.set((state) => ({
						runs: pages.reduce((runs, page) => page.ok ? appendPage(runs, page, this.now()) : runs, state.runs),
						more: {
							...state.more,
							...Object.fromEntries(pages.flatMap((page) => page.ok ? [[page.target, page.next]] : []))
						}
					}));
					for (const page of pages) if (page.ok && !filtered) this.oldest.set(page.target, page.next);
				} finally {
					this.loadingMore = false;
					this.set({ loadingMore: false });
				}
			}
			/** Whether a machine's runs are known as of now (it answered, or it has none to hide). */
			asked(name) {
				return this.state.runs.some((run) => run.target === name && !run.stale) || this.isReachable(name);
			}
			/**
			* Chooses the run to show when the user has not chosen one: the one they looked at last time
			* if it is still there, else what is still going, else the newest. A machine that could not be
			* asked yet leaves the question open rather than settling on something else.
			*/
			settle() {
				if (this.settled) return;
				const saved = splitKey(preference.lastRun());
				if ((saved === null ? void 0 : this.state.runs.find((run) => run.target === saved.target && run.run_id === saved.runId)) !== void 0 && saved !== null) {
					this.settled = true;
					this.lookAt(saved, false);
					return;
				}
				if (saved !== null && this.state.more[saved.target] !== void 0 && this.isReachable(saved.target)) {
					this.settled = true;
					this.lookAt(saved, false);
					return;
				}
				if (saved !== null && !this.asked(saved.target)) return;
				this.settled = true;
				const run = pickInitial(this.state.runs);
				if (run !== null) this.lookAt({
					target: run.target,
					runId: run.run_id
				}, false);
			}
			select(target, runId) {
				this.settled = true;
				this.lookAt({
					target,
					runId
				}, true);
			}
			lookAt(ref, remember) {
				const current = this.state.selected;
				if (current !== null && current.target === ref.target && current.runId === ref.runId) return;
				if (remember) preference.saveLastRun(runKey(ref.target, ref.runId));
				this.sampleOpen = false;
				this.generation += 1;
				this.set({
					selected: ref,
					detail: null,
					candidate: NO_CANDIDATE
				});
				this.loadDetail();
			}
			/**
			* Opens the read-only sample result (sample.ts) in place of a run. It is in no list and on no
			* machine: nothing is asked for it, it is not remembered as the run looked at last, and a
			* refresh of the machines does not close it.
			*/
			openSample() {
				this.settled = true;
				this.sampleOpen = true;
				this.generation += 1;
				this.set({
					selected: {
						target: "",
						runId: SAMPLE_RUN_ID
					},
					detail: null,
					candidate: NO_CANDIDATE
				});
				this.loadDetail();
			}
			/** A run another page started or asks to open (a baseline validation, a run just created). */
			adopt(run, target) {
				this.created(run, target);
			}
			/** Opens a run by its id on its machine, and reads the list again so the row is there too. */
			openRun(target, runId) {
				this.settled = true;
				this.lookAt({
					target,
					runId
				}, true);
				this.refreshAll();
			}
			/** Reads the selected run's whole record again (after an interruption). */
			async resync() {
				await this.refreshAll();
				this.generation += 1;
				this.set({ detail: null });
				await this.loadDetail();
			}
			/** One poll: the selected run, and now and then the list. */
			async tick() {
				if (this.ticking) return;
				if (typeof document !== "undefined" && document.hidden) return;
				this.ticking = true;
				try {
					this.ticks += 1;
					await this.pollDetail();
					if (this.ticks % LIST_EVERY_N_TICKS === 0) await this.refreshAll();
				} finally {
					this.ticking = false;
				}
			}
			async loadDetail() {
				const ref = this.state.selected;
				if (ref === null) return;
				if (this.sampleOpen) {
					this.set({
						detail: {
							...ref,
							run: SAMPLE_RUN,
							upstream: SAMPLE_DETAIL,
							events: [],
							error: null,
							syncedAt: null,
							lost: false,
							notFound: false,
							sample: true
						},
						candidate: NO_CANDIDATE
					});
					return;
				}
				const mine = this.generation;
				const reachable = this.isReachable(ref.target);
				this.set({
					detail: {
						...ref,
						run: null,
						upstream: null,
						events: [],
						error: null,
						syncedAt: null,
						lost: !reachable,
						notFound: false,
						sample: false
					},
					candidate: NO_CANDIDATE
				});
				if (reachable) await this.readDetail(mine, ref);
			}
			async readDetail(mine, ref) {
				try {
					const summary = await this.api.getRun(ref.runId, ref.target);
					if (mine !== this.generation) return;
					const confirmed = {
						run: summary,
						error: null,
						lost: false,
						notFound: false,
						syncedAt: this.now()
					};
					if (isUpstream(summary)) {
						this.patchDetail(confirmed);
						try {
							const own = await this.api.upstreamRun(ref.runId, ref.target);
							if (mine === this.generation) this.patchDetail({ upstream: own });
						} catch (error) {
							if (mine === this.generation) this.patchDetail({ error: describeError(error) });
						}
						return;
					}
					const events = await readAllEvents(this.api, ref.runId, ref.target);
					if (mine !== this.generation) return;
					this.patchDetail({
						...confirmed,
						events
					});
					this.openLeader(summary, events);
				} catch (error) {
					if (mine !== this.generation) return;
					this.patchDetail({
						error: describeError(error),
						lost: !isNotFound(error),
						notFound: isNotFound(error),
						syncedAt: this.now()
					});
				}
			}
			/** A run that just produced its first evaluated candidate: open the leader, so the page is never empty for long. */
			openLeader(run, events) {
				if (this.state.candidate.id !== null) return;
				const leader = run.best?.candidate_id ?? events.find((event) => event.type === "candidate.evaluated")?.data.candidate_id ?? null;
				if (leader !== null) this.selectCandidate(leader);
			}
			async pollDetail() {
				const detail = this.state.detail;
				if (detail === null || detail.sample) return;
				if (detail.run === null || detail.lost || detail.notFound) {
					if (detail.run === null && !this.isReachable(detail.target)) return;
					await this.readDetail(this.generation, detail);
					return;
				}
				const { target, runId, run } = detail;
				if (!isActive(run) && this.ticks % SETTLED_EVERY_N_TICKS !== 0) return;
				const mine = this.generation;
				try {
					const own = isUpstream(run);
					const since = detail.events.at(-1)?.seq ?? 0;
					const [summary, page, record] = await Promise.all([
						this.api.getRun(runId, target),
						own ? Promise.resolve(null) : this.api.events(runId, since, target),
						own ? this.api.upstreamRun(runId, target) : Promise.resolve(null)
					]);
					if (mine !== this.generation) return;
					const patch = {
						run: summary,
						syncedAt: this.now(),
						lost: false,
						error: null
					};
					if (record !== null) patch.upstream = record;
					if (page !== null && page.events.length > 0) patch.events = [...detail.events, ...page.events];
					this.patchDetail(patch);
					if (!isActive(summary)) this.set((state) => ({ stopRequested: state.stopRequested.filter((key) => key !== runKey(target, runId)) }));
					this.set((state) => ({ runs: state.runs.map((listed) => listed.target === target && listed.run_id === summary.run_id ? {
						...summary,
						target,
						syncedAt: listed.syncedAt,
						stale: false
					} : listed) }));
					if (page !== null && page.events.length > 0 && this.state.candidate.id !== null) this.readCandidate();
					if (page !== null && page.events.length > 0) this.openLeader(summary, this.state.detail?.events ?? detail.events);
				} catch (error) {
					if (mine !== this.generation) return;
					this.patchDetail({
						lost: true,
						error: describeError(error)
					});
				}
			}
			selectCandidate(id) {
				if (this.state.candidate.id === id) return;
				this.set({ candidate: {
					...this.state.candidate,
					id,
					detail: null,
					error: null
				} });
				this.readCandidate();
			}
			setMetric(metric) {
				this.set({ candidate: {
					...this.state.candidate,
					metric
				} });
			}
			/** Reads the selected candidate again (its record changes while it runs). */
			async readCandidate() {
				const { detail, candidate } = this.state;
				if (detail === null || candidate.id === null) return;
				const mine = this.generation;
				try {
					const result = await this.api.candidate(detail.runId, candidate.id, detail.target);
					if (mine !== this.generation || this.state.candidate.id !== candidate.id) return;
					this.set({ candidate: {
						...this.state.candidate,
						detail: result,
						error: null
					} });
				} catch (error) {
					if (mine !== this.generation || this.state.candidate.id !== candidate.id) return;
					this.set({ candidate: {
						...this.state.candidate,
						error: describeError(error)
					} });
				}
			}
			/** Starts the official self-test on a machine. */
			startSelfTest(target) {
				const entry = this.entryOf(target, SELF_TEST);
				if (entry === void 0) return Promise.resolve(null);
				return this.startEntry(entry, {}, { target });
			}
			/**
			* Starts an original project with only what its descriptor declares. The request goes under
			* the id of this one click; an answer that has to be asked for again is the same run.
			*/
			async startEntry(entry, values, extra) {
				if (this.state.submitting !== null) return null;
				const body = entryStartBody(entry, values, {
					label: extra.label,
					requestId: newRequestId()
				});
				const submit = {
					kind: "entry",
					requestId: body.request_id,
					entryId: entry.entry_id,
					entryTitle: entry.title,
					target: extra.target,
					label: extra.label ?? "",
					inputs: body.inputs ?? {},
					startedAt: this.now(),
					attempts: 0,
					unconfirmed: false
				};
				this.set({ submitting: submit });
				return this.sendEntry(submit, body);
			}
			async sendEntry(submit, body) {
				try {
					const created = await startEntrySurely(async (toSend) => {
						this.set((state) => ({ submitting: state.submitting === null ? null : {
							...state.submitting,
							attempts: state.submitting.attempts + 1
						} }));
						return this.api.startEntry(submit.entryId, toSend, submit.target);
					}, body, this.start);
					this.created(created, submit.target);
					return created;
				} catch (error) {
					if (answerWasLost(error)) {
						this.set((state) => ({ submitting: state.submitting === null ? null : {
							...state.submitting,
							unconfirmed: true
						} }));
						return null;
					}
					this.set({ submitting: null });
					this.report(error);
					return null;
				}
			}
			/** Asks again whether a start that got no answer did start (the same request, so never a second run). */
			confirmSubmit() {
				const submit = this.state.submitting;
				if (submit === null) return Promise.resolve(null);
				return this.sendEntry({
					...submit,
					unconfirmed: false
				}, {
					inputs: submit.inputs,
					...submit.label === "" ? {} : { label: submit.label },
					request_id: submit.requestId
				});
			}
			/** Stops asking about a start that got no answer. The run may exist: the list says so. */
			async abandonSubmit() {
				this.set({ submitting: null });
				await this.refreshAll();
			}
			/** Starts a task of the plugin's own. Nothing here makes a repeated send the same run, so it is sent once. */
			async createRun(body, target, title = body.task_id) {
				if (this.creating || this.state.submitting !== null) return null;
				this.creating = true;
				this.set({ submitting: {
					kind: "task",
					requestId: "",
					entryId: body.task_id,
					entryTitle: title,
					target,
					label: body.label ?? "",
					inputs: {},
					startedAt: this.now(),
					attempts: 1,
					unconfirmed: false
				} });
				try {
					const created = await this.api.createRun(body, target);
					this.created(created, target);
					return created;
				} catch (error) {
					this.set({ submitting: null });
					this.report(error);
					return null;
				} finally {
					this.creating = false;
				}
			}
			created(run, target) {
				const listed = {
					...run,
					target,
					syncedAt: this.now(),
					stale: false
				};
				this.set((state) => ({
					submitting: null,
					runs: [listed, ...state.runs.filter((other) => !(other.target === target && other.run_id === run.run_id))]
				}));
				this.select(target, run.run_id);
				this.onCreated?.(listed);
			}
			/** Lets a page say what happens when a run is created from here. */
			onRunCreated(listener) {
				this.onCreated = listener;
			}
			/**
			* Asks the service to stop a run (or to drop it from the queue). Until the service reports
			* how the run ended, the page shows it as stopping; if it finished on its own in the meantime,
			* that is what is shown.
			*/
			async stop(target, runId) {
				const key = runKey(target, runId);
				this.set((state) => ({ stopRequested: [...state.stopRequested, key] }));
				try {
					if (!(await this.api.stopRun(runId, target)).accepted) this.set((state) => ({ stopRequested: state.stopRequested.filter((other) => other !== key) }));
					await this.pollDetail();
				} catch (error) {
					this.set((state) => ({ stopRequested: state.stopRequested.filter((other) => other !== key) }));
					this.report(error);
				}
			}
			isStopRequested(target, runId) {
				return this.state.stopRequested.includes(runKey(target, runId));
			}
		};
		// src/client/EraPanel.tsx
		/** How often the target statuses (online, GPUs, queue) are re-read while the panel is visible. */
		const STATUS_EVERY_MS = 15e3;
		const DEFAULT_POLL_MS = 3e3;
		const TABS = [
			{
				id: "experiments",
				label: "tab_experiments",
				icon: "FlaskConical"
			},
			{
				id: "projects",
				label: "tab_projects",
				icon: "Layers"
			},
			{
				id: "servers",
				label: "tab_servers",
				icon: "Server"
			},
			{
				id: "settings",
				label: "tab_settings",
				icon: "Settings"
			}
		];
		/**
		* The ERA panel: one row of navigation (实验 · 项目与示例 · 服务器 · 设置) above one page.
		* The shell holds what the pages share — the settings, the machines, the runs — and what must
		* outlive a page: what the user was doing, where "back" goes, a deploy in progress. How the
		* machines are doing is a question for the servers page, so the header says nothing about it;
		* it offers the current page's main action and a theme switch scoped to this panel.
		*/
		function EraPanel({ t }) {
			const root = (0, react.useRef)(null);
			const [appearance, setAppearance] = (0, react.useState)(preference.appearance);
			const toggleTheme = () => {
				if (!root.current) return;
				const next = getComputedStyle(root.current).colorScheme === "dark" ? "light" : "dark";
				preference.saveAppearance(next);
				setAppearance(next);
			};
			const api = (0, react.useMemo)(() => new EraApi(), []);
			const memory = (0, react.useMemo)(() => new PanelMemory(), []);
			const [targets, setTargets] = (0, react.useState)([]);
			const [settings, setSettings] = (0, react.useState)(null);
			const [banner, setBanner] = (0, react.useState)(null);
			const [booting, setBooting] = (0, react.useState)(true);
			const report = (0, react.useCallback)((error) => setBanner({
				kind: "error",
				text: describeError(error)
			}), []);
			const notice = (0, react.useCallback)((text) => setBanner({
				kind: "info",
				text
			}), []);
			const runs = (0, react.useMemo)(() => new RunStore(api, { report }), [api, report]);
			const panel = useStore(memory);
			const snapshot = useStore(runs);
			const { tab } = panel;
			(0, react.useEffect)(() => runs.onRunCreated(() => memory.showPane("detail")), [runs, memory]);
			const reload = (0, react.useCallback)(async (signal) => {
				const [config, view] = await Promise.all([api.config(signal), api.settings(signal)]);
				setTargets(config.targets);
				setSettings(view);
				setBooting(false);
				memory.adoptDeploys(config.deploys ?? [], config.targets);
				runs.setTargets(config.targets);
			}, [
				api,
				runs,
				memory
			]);
			const known = (0, react.useRef)(null);
			(0, react.useEffect)(() => {
				const controller = new AbortController();
				const refreshRuns = () => {
					const names = runs.get().targets.map((target) => target.name).join("\n");
					if (names === known.current) return;
					known.current = names;
					runs.refreshAll().catch((error) => {
						if (!(error instanceof DOMException && error.name === "AbortError")) report(error);
					});
				};
				reload(controller.signal).then(refreshRuns).catch((error) => {
					if (!(error instanceof DOMException && error.name === "AbortError")) report(error);
				});
				const timer = setInterval(() => {
					if (globalThis.document?.hidden) return;
					api.config().then((config) => {
						if (controller.signal.aborted) return;
						setTargets(config.targets);
						memory.adoptDeploys(config.deploys ?? [], config.targets);
						runs.setTargets(config.targets);
						refreshRuns();
					}).catch(() => void 0);
				}, STATUS_EVERY_MS);
				return () => {
					controller.abort();
					clearInterval(timer);
				};
			}, [
				api,
				reload,
				report,
				runs,
				memory
			]);
			usePolling((0, react.useCallback)(() => runs.tick(), [runs]), settings?.pollMs ?? DEFAULT_POLL_MS, tab === "experiments");
			const listScroll = (0, react.useRef)(0);
			const { pane } = panel;
			(0, react.useLayoutEffect)(() => {
				if (tab !== "experiments" || panel.compose !== null) return;
				root.current?.scrollTo({ top: pane === "detail" ? 0 : listScroll.current });
				if (pane === "list") return memory.subscribe(() => {
					if (memory.get().pane === "detail") listScroll.current = root.current?.scrollTop ?? 0;
				});
			}, [
				memory,
				pane,
				tab,
				panel.compose === null
			]);
			(0, react.useEffect)(() => {
				if (tab !== "experiments" || panel.compose !== null) root.current?.scrollTo({ top: 0 });
			}, [tab, panel.compose === null]);
			const openTab = (0, react.useCallback)((next) => {
				setBanner(null);
				memory.openTab(next);
			}, [memory]);
			const composing = tab === "experiments" && panel.compose !== null;
			const guide = tab === "experiments" && panel.compose === null && showGuide({
				onboarding: panel.onboarding,
				historyLoaded: snapshot.historyLoaded,
				runCount: snapshot.runs.length,
				anyOnline: targets.some((target) => target.online),
				hasMachine: targets.length > 0
			});
			const action = (() => {
				if (composing) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
					type: "button",
					className: EraPanel_module_css_default.button,
					onClick: () => memory.closeCompose(),
					"data-testid": "era-compose-later",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: "ArrowLeft" }),
						" ",
						t("later")
					]
				});
				if (guide) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
					type: "button",
					className: EraPanel_module_css_default.link,
					onClick: () => {
						memory.finishOnboarding(false);
						openTab("projects");
					},
					"data-testid": "era-skip",
					children: t("skipSelfTest")
				});
				if (tab === "experiments" || tab === "projects") return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
					type: "button",
					className: `${EraPanel_module_css_default.button} ${EraPanel_module_css_default.buttonPrimary}`,
					onClick: () => memory.openCompose(),
					"data-testid": "era-new-experiment",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: "Plus" }),
						" ",
						t("newExperiment")
					]
				});
				return null;
			})();
			const page = {
				api,
				t,
				targets,
				settings,
				report,
				notice,
				reload,
				openTab,
				memory,
				runs
			};
			const pageArea = (0, react.useRef)(null);
			const opened = (0, react.useRef)(false);
			(0, react.useEffect)(() => {
				if (!opened.current) {
					opened.current = true;
					return;
				}
				const active = globalThis.document?.activeElement;
				if (active !== null && active !== void 0 && pageArea.current?.contains(active)) return;
				pageArea.current?.focus({ preventScroll: true });
			}, [tab, composing]);
			const pinned = (0, react.useRef)(null);
			(0, react.useEffect)(() => {
				const header = pinned.current;
				const scroller = root.current;
				if (header === null || scroller === null || typeof ResizeObserver === "undefined") return;
				const apply = () => {
					scroller.style.scrollPaddingTop = `${Math.ceil(header.getBoundingClientRect().height) + 8}px`;
				};
				apply();
				const observer = new ResizeObserver(apply);
				observer.observe(header);
				globalThis.addEventListener?.("resize", apply);
				return () => {
					observer.disconnect();
					globalThis.removeEventListener?.("resize", apply);
				};
			}, []);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				ref: root,
				className: EraPanel_module_css_default.root,
				"data-appearance": appearance,
				"data-testid": "era-panel",
				role: "region",
				"aria-label": t("panel"),
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(PathPickerProvider, {
					api,
					t,
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: EraPanel_module_css_default.frame,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: EraPanel_module_css_default.pinned,
							ref: pinned,
							"data-testid": "era-pinned",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("header", {
								className: EraPanel_module_css_default.header,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: EraPanel_module_css_default.brand,
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
											className: EraPanel_module_css_default.mark,
											"aria-hidden": "true",
											children: [
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", {}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", {}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("i", {})
											]
										}), "ERA"]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("nav", {
										className: EraPanel_module_css_default.tabs,
										role: "tablist",
										"aria-label": t("navigation"),
										onKeyDown: (event) => tabListKeys(event, (index) => openTab(TABS[index]?.id ?? "experiments")),
										children: TABS.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
											type: "button",
											role: "tab",
											id: `era-nav-${item.id}`,
											"aria-selected": tab === item.id,
											tabIndex: tab === item.id ? 0 : -1,
											"aria-controls": "era-page",
											className: `${EraPanel_module_css_default.tab} ${tab === item.id ? EraPanel_module_css_default.tabActive : ""}`,
											onClick: () => openTab(item.id),
											"data-testid": `era-tab-${item.id}`,
											children: [
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: item.icon }),
												" ",
												t(item.label)
											]
										}, item.id))
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: EraPanel_module_css_default.push,
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
											type: "button",
											className: EraPanel_module_css_default.iconButton,
											"aria-label": t("toggleTheme"),
											title: t("toggleTheme"),
											onClick: toggleTheme,
											"data-testid": "era-theme",
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: EraPanel_module_css_default.moon,
												children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: "Moon" })
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: EraPanel_module_css_default.sun,
												children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: "Sun" })
											})]
										}), action]
									})
								]
							}), banner && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: `${EraPanel_module_css_default.banner} ${banner.kind === "error" ? EraPanel_module_css_default.bannerError : EraPanel_module_css_default.bannerInfo}`,
								role: banner.kind === "error" ? "alert" : "status",
								"data-testid": "era-banner",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: banner.text }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: EraPanel_module_css_default.link,
									onClick: () => setBanner(null),
									"aria-label": t("dismiss"),
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Icon, { name: "X" })
								})]
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("main", {
							id: "era-page",
							ref: pageArea,
							tabIndex: -1,
							role: "tabpanel",
							"aria-labelledby": `era-nav-${tab}`,
							className: EraPanel_module_css_default.pageArea,
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(PageBoundary, {
								resetKey: `${tab}:${panel.compose === null}`,
								onLeave: () => {
									memory.closeCompose();
									memory.showPane("list");
									openTab("experiments");
								},
								t,
								children: [
									booting && settings === null && !banner && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: EraPanel_module_css_default.muted,
										children: t("loading")
									}),
									settings !== null && tab === "experiments" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ExperimentsPage, { ...page }),
									settings !== null && tab === "projects" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ProjectsPage, { ...page }),
									settings !== null && tab === "servers" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ServersPage, { ...page }),
									settings !== null && tab === "settings" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsPage, { ...page })
								]
							})
						})]
					})
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(DeployWatcher, {
					api,
					memory,
					reload: () => reload(),
					report,
					settings,
					targets
				})]
			});
		}
		// src/client/locales.ts
		/** Dictionaries of the `dsh-era` namespace. `EraLocaleKey` is the key set every locale must cover. */
		const zh = {
			panel: "ERA",
			navigation: "ERA 功能",
			loading: "加载中…",
			dismiss: "关闭提示",
			sep: "、",
			sampleTitle: "示例结果",
			sampleBadge: "示例数据",
			sampleBanner: "这是随产品提供的固定样例，用来看一次完成的实验长什么样。数字和文件都是示例数据：不是你的运行，也不在运行记录里。",
			sampleWhat: "只读样例：官方回归示例的一次完成运行，含指标读自哪个文件、以及结果文件。",
			viewSample: "查看示例结果",
			sampleFileNotIncluded: "示例不提供这个文件的内容",
			sampleFilesNote: "示例只附带少数几个文件的内容（有「查看」的那几个）；其余文件只列出名字和大小。",
			reuseConfig: "用此配置新建",
			reuseHint: "带着这次的项目、机器和参数打开一张新的配置页，提交前可以修改。",
			reuseFromRun: "已按运行「{title}」填好",
			reuseFromSample: "已按示例结果填好",
			reuseWhere: "{name} · {time}",
			viewSourceRun: "查看来源运行",
			reuseIsNew: "这是一次新的运行：凭据和输出目录由服务重新给出，随机结果不保证与原来相同。",
			reuse_note_machine: "原来的运行在 {name} 上；这张配置页现在在另一台机器上，文件需要在这里重新选取。",
			reuse_note_gone: "这个项目已不在当前机器的列表里，没有可以照着新建的配置。",
			reuse_note_gone_sample: "示例用的项目不在这台机器上。",
			reuse_note_unread: "这台机器的项目列表还没有读到：项目、参数定义和依赖等读到以后再核对。",
			reuse_note_version: "项目版本已变（{from} → {to}）：参数的含义可能跟着变了，请逐项核对。",
			reuse_note_dropped: "运行时给出的「{id}」项目里已经没有，没有回填。",
			reuse_note_changed: "「{id}」的定义变了，需要重新填写。",
			reuse_note_file: "文件「{label}」还在不在原来的位置，会在启动前重新核对。",
			composeProjectMissing: "这个项目不在这台机器上。",
			checkSettings: "查看本次的设置",
			chartKeys: "方向键在候选之间移动，Enter 选中",
			fromParent: "来自 {id}",
			openCandidate: "查看 {id} 的详情",
			backToChart: "返回图表与列表",
			closeDetail: "收起详情",
			crashedTitle: "这一页没能显示出来",
			crashedBody: "其它页面不受影响。可以重新打开这一页；如果还是这样，下面是原因。",
			crashedBack: "回到实验",
			crashedRetry: "重新打开这一页",
			saved: "已保存，立即生效",
			nothingToSave: "没有改动需要保存",
			copy: "复制",
			copyPath: "复制路径",
			copied: "已复制",
			copyFailed: "复制失败，请手动选择文本",
			toggleTheme: "切换 ERA 浅色或深色主题",
			bestScoreTitle: "最佳得分",
			negRmse: "负 RMSE",
			sampleIndex: "样本序号",
			memoryUsage: "显存占用",
			gpuUsage: "GPU 利用率",
			runQueue: "运行队列",
			todayTime: "今天 {time}",
			tab_experiments: "实验",
			tab_projects: "项目与示例",
			tab_servers: "服务器",
			tab_settings: "设置",
			newExperiment: "新建实验",
			later: "稍后再填",
			skipSelfTest: "跳过自测",
			target: "运行位置",
			runLocation: "运行位置",
			project: "项目",
			task: "任务",
			targetOffline: "离线",
			online: "在线",
			offline: "离线",
			allMachines: "全部机器",
			allMachinesOffline: "这些机器暂时离线：{names}",
			status: "状态",
			status_all: "全部状态",
			notProvided: "未提供",
			running: "运行中",
			load: "负载",
			deleteTask: "删除",
			version: "版本",
			source: "来源",
			origin: "来源类型",
			originPlugin: "旧版插件任务",
			originUpstream: "原版入口",
			value: "值",
			unit: "单位",
			unit_hour: "小时",
			unit_min: "分",
			unit_sec: "秒",
			duration: "耗时",
			elapsed: "已用时",
			startedAt: "开始于 {time}",
			endedAt: "结束于 {time}",
			submittedAt: "提交于 {time}",
			createdAt: "创建时间",
			lastChecked: "最近检查 {time}",
			experimentName: "实验名称（选填）",
			experimentNameHint: "只用于在列表里辨认这次运行，不会传给项目。",
			runId: "运行 ID",
			requestId: "请求 ID",
			entryId: "入口 ID",
			credential: "项目读取的凭据",
			credentialPresent: "已具备（值不显示）",
			credentialAbsent: "未具备",
			interpreter: "解释器",
			workingDir: "工作目录",
			outputDir: "结果文件夹",
			command: "启动命令",
			sourceCheck: "源码树",
			sourceOk: "符合固定提交 {commit}",
			sourceBad: "不是固定提交的那棵树（{problems} 处问题）",
			process: "入口进程",
			exitCode: "退出码",
			submission: "提交内容",
			input: "输入",
			inputState: "状态",
			istate_omitted: "省略（用项目默认）",
			istate_explicit: "显式传值",
			istate_empty: "空文本",
			istate_service: "由服务填写",
			fileDigest: "文件摘要",
			noInputs: "没有提交任何输入：项目使用自己的默认值。",
			records: "运行记录（服务端的技术文件）",
			otherFiles: "其他输出",
			view: "查看",
			download: "下载",
			tooLargeToDownload: "文件超过 {limit}，无法整份取回。完整文件在：{folder}",
			moreFiles: "还有未列出的文件；完整列表在结果文件夹：{folder}",
			binaryFile: "二进制文件（{size}），无法预览",
			truncated: "仅显示末尾",
			backToLog: "收起预览",
			loadFullLog: "加载完整日志",
			noLog: "没有日志",
			supervisorLog: "服务端这一侧的记录（监督进程日志末尾）",
			viewSubmission: "查看提交内容",
			serviceWords: "服务返回的原文",
			noErrorText: "服务没有给出错误原文。",
			byHand: "手工运行：{manual}",
			state_queued: "排队中",
			state_running: "运行中",
			state_completed: "已完成",
			state_failed: "失败",
			state_stopped: "已停止",
			state_stopping: "正在停止…",
			state_offline: "连接中断",
			state_missing: "不存在",
			cstate_queued: "排队",
			cstate_generating: "生成方案",
			cstate_executing: "执行",
			cstate_evaluating: "评估",
			cstate_completed: "完成",
			cstate_failed: "失败",
			cstate_stopped: "停止",
			kind_mine: "我的项目",
			kind_official: "官方示例",
			kind_selftest: "官方自测",
			kind_legacy: "旧版插件任务",
			runDetailLabel: "运行详情",
			runDetailTabs: "查看内容",
			tab_result: "结果",
			tab_cause: "失败原因",
			tab_progress: "当前进展",
			tab_waiting: "等待中",
			tab_overview: "概览",
			tab_log: "日志",
			tab_info: "运行信息",
			backToList: "返回运行列表",
			runNotFound: "{name} 的服务上没有这次运行，它可能已被删除。",
			entryNoLongerListed: "这次运行所用的项目已不在 {name} 的项目列表里。",
			machineOfflineDetail: "{name} 暂时离线。以下是最近一次确认的状态，失联期间不推测它的进展。",
			connectionLost: "与 {name} 的通信中断，这次实验的状态暂时未知。网络问题不算实验失败。",
			lastConfirmed: "最近确认：{state} · {time}",
			nothingConfirmedYet: "{name} 暂时无法应答，还没有取得这次运行的状态。",
			reconnect: "重新连接",
			stopRun: "停止运行",
			cancelQueue: "取消排队",
			stopTitle: "停止运行",
			cancelQueueTitle: "取消排队",
			stopWhat: "停止 {name} 上的“{title}”？正在执行的进程会结束，已写出的文件仍可查看。",
			cancelWhat: "从 {name} 的队列移除“{title}”？本次尚未开始执行。",
			confirmStopRun: "停止运行",
			keepRunning: "继续运行",
			keepQueued: "保留排队",
			followLog: "跟随最新",
			backToLatest: "回到最新",
			latestOutput: "最近输出",
			noOutputYet: "程序启动后会在这里显示输出。",
			queuedOn: "已提交到 {name}",
			queuedText: "正在等待可用的运行名额。可以离开此页，开始执行后会在这里更新。",
			runningOn: "正在 {name} 上运行",
			stoppingText: "正在停止",
			resultFiles: "结果文件",
			noOutputFiles: "这次运行没有写出结果文件。",
			noMetricsExported: "项目没有导出指标。",
			viewMetricSource: "查看指标来源",
			hideMetricSource: "收起指标来源",
			metricFrom: "由 {file} 中的 {n} 处读数得出。",
			metricFile: "文件",
			metricPointer: "位置",
			rmseEquals: "换算：相当于 RMSE {rmse}（上面保留项目给出的原值）。",
			selfTestPassedOn: "{name} 自测通过",
			selfTestPassedLog: "已读回运行日志",
			checksPassed: "{n} 项检查通过 · 已读回运行日志",
			selfTestMeans: "ERA 可以在这台机器上启动并读回结果。真实实验的模型、数据和执行环境，会在选项目时单独检查。",
			afterSelfTestConditions: "这台机器上的 {n} 个项目还缺少条件，先处理第一项。",
			afterSelfTestManual: "这台机器上目前只有自测和需要手工打开的说明，没有能从这里启动的项目。",
			checkProjectConditions: "检查条件：{title}",
			chooseExperimentProject: "选择实验项目",
			howToAddProject: "如何接入我的项目",
			viewOtherMachines: "查看其他机器",
			candidateLogOf: "候选 {id} 的日志",
			runEventsSoFar: "这次运行的进展记录",
			generator: "生成方式",
			rounds: "轮次",
			failure: "失败",
			failure_cancelled: "排队时取消",
			failure_stopped: "已停止（用户操作）",
			failure_experiment: "实验报错",
			"failure_no-result": "程序已退出，缺少约定的结果文件",
			failure_launch: "入口进程没有启动",
			"failure_source-check": "源码树校验未通过",
			failure_interrupted: "进程意外结束",
			failure_files_changed: "项目文件与登记时的版本不一致",
			failure_unknown: "运行失败",
			neverRan: "这次运行已中止，没有执行项目。",
			exitedWith: "项目进程以退出码 {code} 结束。",
			cause_quota: "项目的模型额度已用完。已有日志可以查看。",
			cause_rate_limit: "模型服务暂时拒绝请求。请查看服务返回的限制说明。",
			cause_auth: "项目使用的模型凭据无效或没有权限。",
			cause_module: "运行环境缺少项目需要的模块。",
			cause_file: "项目找不到需要的文件。",
			howToContinue: "怎样继续",
			next_log: "稍后用同样的配置再试一次；如果持续出现，把日志交给服务的维护者。",
			next_credential: "检查这个项目使用的模型账户或密钥来源。恢复后用原配置新建一次实验。",
			next_environment: "在项目的运行环境里补齐缺少的条件，再重新检查项目。",
			viewErrorLog: "查看错误日志",
			keptFiles: "保留的文件",
			cancelledTitle: "已取消排队",
			cancelledText: "这次运行已从队列移除，没有开始执行。",
			stoppedTitle: "已停止运行",
			stoppedText: "可在日志中查看停止前的输出。",
			submitting: "正在提交…",
			submittingText: "正在向 {name} 提交。服务可能需要先核验源码，请稍候。",
			submittingAgain: "上一次提交没有得到应答，正在用同一个请求向 {name} 再问一次（第 {n} 次），不会重复创建。",
			submitUnconfirmed: "正在确认这次实验是否已经启动",
			submitUnconfirmedText: "{name} 一直没有应答。用原来的请求再问一次即可确认，不会创建第二次运行。",
			askAgainSameRequest: "查询原请求，避免重复创建",
			giveUpAndRefresh: "不再等待，刷新运行列表",
			starting: "启动中…",
			recentRuns: "最近运行",
			filterByStatus: "按状态筛选",
			filterByMachine: "按机器筛选",
			searchRuns: "搜索名称、项目或 ID",
			machineOfflineNoSync: "{name} 暂时离线，还没有读到它的运行记录。",
			machineOfflineStale: "{name} 暂时离线，以下是上次同步的记录（{time}）。",
			selectedOutsideFilter: "正在查看的记录不在当前筛选范围内。",
			showSelected: "显示所选记录",
			showAllRuns: "查看全部记录",
			noRunsInFilter: "此条件下还没有运行。",
			emptyRuns: "还没有运行",
			readingHistory: "正在读取运行记录…",
			noRun: "选择左侧的一个运行，或新建实验",
			noTargets: "还没有配置运行位置。设置本机，或连接一台已有 ERA 服务的服务器。",
			welcomeTitle: "先试跑一次 ERA",
			welcomeText: "运行官方自测，检查这台机器能否启动 ERA 并读回结果。无需模型密钥，也不用准备数据。",
			machineReady: "{name}已就绪",
			machineConnecting: "正在连接 {name}",
			runSelfTestLocal: "运行本机自测",
			runSelfTestOn: "在 {name} 自测",
			selfTestTitle: "ERA 运行自测",
			selfTestWhat: "官方 FUTS 单元测试 · 不调用模型",
			connectingTitle: "正在连接 {name} ERA",
			connectingText: "本机服务由插件启动，通常几秒内就绪。",
			connectingSlow: "服务启动的时间比平时长。可以查看它的启动程序，或重新连接。",
			noLauncherTitle: "找不到 {name} ERA 启动程序",
			noLauncherText: "请选择已安装的 Python 环境里的启动程序。",
			noMachineTitle: "先选择运行位置",
			noMachineText: "还没有配置任何机器。设置本机，或连接一台已有 ERA 服务的服务器。",
			offlineTitle: "暂时连不上 {name}",
			offlineText: "检查这台机器上的 ERA 服务是否在运行。",
			upgradeTitle: "{name} 的服务需要升级",
			upgradeText: "此服务需要升级才能运行原版项目。升级后回到这里，自测就可以运行。",
			sourceMissingTitle: "{name} 缺少官方源码",
			sourceMismatchTitle: "{name} 上的官方源码与固定版本不符",
			sourceText: "自测和官方示例都从固定版本的官方源码树运行。把源码恢复到固定提交后再检查。",
			verifyingTitle: "正在核验 {name} 上的官方源码",
			verifyingText: "官方源码树逐文件核对中，大仓库需要一点时间。核验完成前不视为缺文件。",
			readingTitle: "正在读取 {name} 上的项目",
			readingText: "正在向这台机器的服务询问它能运行什么。",
			unlistedTitle: "{name} 的服务没有列出官方自测",
			unlistedText: "这台机器的服务里没有 official-futs-test 这个入口。更新服务后重新检查。",
			dependencyTitle: "本机自测需要 {names}",
			dependencyText: "自测脚本依赖的包不在这台机器的服务环境里。当前解释器：{python}",
			dependencySteps: "在服务使用的环境里安装：{command}",
			dependencyThenRecheck: "如果本机服务用的是本工程的虚拟环境，在 python/ 目录运行 uv sync --extra upstream。安装完成后重新检查。",
			chooseLauncher: "选择启动程序",
			setUpLocal: "设置本机",
			askMaintainer: "已有地址的服务由维护者升级，请联系维护者。",
			viewDeploy: "查看部署内容",
			howToUpgrade: "查看启动信息与升级说明",
			viewFixSteps: "查看修复步骤",
			recheck: "重新检查",
			fixOnMachine: "在 {name} 上需要处理：",
			noProblemsListed: "服务没有列出具体问题。",
			sourceFixHint: "更新源码需要你显式操作，插件不会改动官方源码目录。",
			localLauncher: "本机启动程序：{path}",
			autoDetected: "自动查找（PATH 上的 era，或本工程 python/.venv）",
			localUpgradeHint: "本机服务用的是本工程的代码：更新本工程后在 python/ 目录运行 uv sync --all-extras，再重新连接。",
			sshUpgradeHint: "{name} 上的服务版本较旧。",
			sshUpgradeHow: "到「服务器」页对这台机器执行「部署 / 更新」，完成后回到这里重新检查。",
			thisService: "服务自己的解释器",
			checkService: "{name}服务",
			checkSource: "官方源码",
			checkSelfTest: "搜索引擎自测",
			managedByDsh: "由 DSH 启动并守护",
			status_none: "未配置",
			status_connecting: "连接中",
			status_pending: "待检查",
			status_notReported: "未报告",
			status_verified: "已核验",
			status_verifying: "核验中",
			status_missing: "缺失",
			status_mismatch: "与固定版本不符",
			status_missingNamed: "缺少 {names}",
			status_runnable: "可运行",
			status_needsUpgrade: "需要升级服务",
			status_notProvided: "未提供",
			status_checking: "检查中",
			serviceTooOld: "这台机器的服务版本较旧，不报告源码状态",
			tree_verified: "已核验（{commit}）",
			tree_verifying: "正在核验",
			tree_mismatch: "源码与固定版本不符",
			tree_missing: "源码或校验文件缺失",
			tree_unknown: "尚无核验结果",
			haveProject: "已有自己的项目？",
			haveProjectText: "可以直接选择已登记的项目，或先连接其他机器。",
			chooseProject: "选择项目",
			connectServer: "连接服务器",
			goToServers: "前往服务器",
			groupMine: "我的项目",
			groupOfficial: "官方示例",
			groupSamples: "自测与手动说明",
			configureExperiment: "配置实验",
			missingConditions: "缺少 {n} 项条件",
			viewMissing: "查看缺失条件",
			needsJupyter: "需在 Jupyter 打开",
			viewSteps: "查看步骤",
			viewAllDependencies: "查看完整依赖",
			entryManualTitle: "只能手工运行",
			entryManual: "在 Jupyter 里打开：{manual}",
			entryNotReady: "这个项目在这里还不能启动",
			myProjectsHint: "自己的项目可以用「登记我的项目」一步步登记；入口描述文件放在这台机器的入口目录里。",
			myProjectsHintDir: "自己的项目可以用「登记我的项目」一步步登记；入口描述文件放在 {dir}。",
			readingProjects: "正在读取 {name} 上的项目…",
			upgradeNotice: "这台机器的服务需要升级才能运行原版项目。",
			selfTestNotListed: "这台机器的服务没有列出官方自测。",
			manualNotebooksNote: "这些是任务说明或需要交互的 notebook，不能从这里启动：",
			addProjectText: "把项目的入口描述（一个 JSON 文件）放进 {dir}，再重新检查。",
			projectNotListed: "项目没有出现？描述文件读不出来时它不会被悄悄丢掉：在 {command} 的输出里能看到是哪个文件、错在哪。",
			addProjectRules: "要点：source.files 写文件的实际摘要，文件变了版本就变；command 是不经 shell 的参数数组；模型、预算和保护线由项目自己决定，凭据只写变量名或文件路径。完整说明见工程 entries/README.md。",
			entriesDirLocal: "DSH 数据目录下的 era/entries",
			legacyTasksGroup: "旧版插件任务",
			legacyTasksNote: "使用插件自己的任务协议（候选生成、执行模板、评分与保护线），与原版项目分开。配置运行时使用的生成方式在「设置」里。",
			tasksCount: "{n} 个任务",
			noTasks: "这台机器上没有旧版任务",
			configureRun: "配置运行",
			validateBaseline: "试跑基线",
			validateOn: "在 {name} 上只评估初始方案（不调用模型）：{source}",
			moreActions: "更多操作",
			saveTask: "保存任务（不运行）",
			projectReady: "项目就绪",
			projectReadyModel: "项目就绪 · 使用项目自己的模型，调用量由项目配置决定",
			projectNotReady: "先处理缺少的条件，项目就绪后才能开始",
			backToProjects: "返回项目库",
			startOn: "在 {name} 开始",
			iterations: "轮次",
			v_rounds: "轮次必须是 1 到 999 的整数，留空则用任务的默认值",
			legacyRunsNote: "旧版任务使用插件的搜索与「设置」里的生成方式，不是原版项目。",
			usesDefault: "使用项目默认值（不传入）",
			defaultHint: "项目默认 {value}",
			rangeHint: "范围 {min} 到 {max}",
			pickFileOn: "在 {name} 上选择…",
			pickFolderOn: "在 {name} 上选择文件夹…",
			pathOnMachine: "路径属于 {name}",
			pickerFileOn: "在 {name} 上选文件。这里的路径只对这台机器有效。",
			pickerFolderOn: "在 {name} 上选文件夹。",
			pickerNoFiles: "这个文件夹里没有文件",
			pickerEnterFolder: "打开这个文件夹",
			fileNotOnMachine: "在 {name} 上找不到这个文件。如果它是另一台机器上的路径，请在 {name} 上重新选择。",
			fileIsFolder: "这是一个文件夹，这里需要的是文件。",
			filePlaceUnreadable: "没法在 {name} 上查看这个位置：{detail}",
			fileTooMany: "这个文件夹里的文件太多，没法在这里确认。请用「选择」按钮选中它。",
			willProvide: "必填，尚未填写",
			willSend: "将按原样提交",
			willSendEmpty: "将传入空文本",
			omitAgain: "恢复默认",
			builtinTask: "项目使用内置任务，不接收任务说明。",
			promptNone: "此入口不接收问题文本。",
			launchInfo: "查看启动信息",
			f_required: "必填",
			f_integer: "需要整数",
			f_number: "需要数字",
			f_min: "不能小于 {min}",
			f_max: "不能大于 {max}",
			channel_argv: "作为命令行参数原样传入",
			pickEntry: "请选择项目",
			noEntries: "这台机器上还没有可运行的项目",
			taskNotReady: "未就绪",
			legacyTasks: "旧版插件任务",
			generalSettings: "通用设置",
			pollSeconds: "刷新间隔（秒）",
			pollSecondsHint: "看板多久读取一次运行状态。立即生效。",
			pollRange: "刷新间隔须在 {min} 到 {max} 秒之间",
			toolsEnabled: "允许对话里的 ERA 工具（列出运行、查看候选、对比）",
			toolsEnabledHint: "重启 DSH 后生效",
			followLogSetting: "自动跟随最新日志",
			followLogSettingHint: "查看历史内容时暂停跟随，可随时点「回到最新」",
			on: "开启",
			off: "关闭",
			takesEffectNow: "刷新间隔保存后立即生效；对话工具需重启 DSH。",
			saveGeneral: "保存通用设置",
			legacyGeneratorTitle: "旧版插件任务 → 生成方式",
			legacyGeneratorScope: "这里仅影响旧版插件任务。原版项目和我的项目从自己的运行环境读取模型配置，不在这里设置。",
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
			unsavedKeyHint: "输入框里的密钥会先用于测试，点「保存」才会写入本机设置文件（仅本人可读）。",
			temperature: "温度",
			scriptedPrograms: "脚本目录",
			scriptedProgramsHint: "留空默认使用仓库自带的 examples/scripted；服务器使用部署时自带的示例脚本",
			testModel: "测试模型",
			modelTestOk: "可用，{ms} 毫秒",
			modelTestFail: "不可用",
			testing: "测试中…",
			forgetKey: "清除已保存的密钥",
			saveGenerator: "保存生成方式",
			serversTitle: "执行服务器",
			serversIntro: "每台机器上运行一个 ERA 服务。添加、修改、删除都立即生效，不用改配置文件，也不用重启 DSH。",
			noServers: "还没有服务器。添加一台本机或 SSH 服务器后，就可以选择项目并运行。",
			addServer: "添加服务器",
			editServer: "编辑",
			deleteServer: "删除",
			serverBusy: "「{name}」上还有 {n} 个运行在进行或排队，结束后才能删除它（现在可以把它设为非默认，或先停止那些运行）",
			confirmDeleteServer: "删除服务器「{name}」？只断开本机的连接，服务器上的服务、任务和运行都保留。",
			setDefault: "设为默认",
			isDefault: "默认",
			serverKind: "类型",
			kind_local: "本机",
			kind_ssh: "SSH 服务器",
			kind_url: "已有服务地址",
			kindHelp_local: "插件在本机启动并守护 ERA 服务（CPU 实验或本机 GPU）。",
			kindHelp_ssh: "通过 SSH 登录（密钥或密码）建隧道连接；可以从这里部署或更新服务。",
			kindHelp_url: "服务已经在别处运行并能直接访问，插件只连接。",
			serverName: "名称",
			serverNameHint: "显示为运行位置，例如 GPU 工作站",
			serverNameExample: "GPU 工作站",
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
			advanced: "高级设置",
			testConnection: "测试连接",
			save: "保存",
			cancel: "取消",
			gpus: "GPU",
			gpuLine: "{name}：显存已用 {used} / {total} GB，利用率 {util}%",
			noGpu: "没有检测到 GPU",
			versionLine: "版本 {version}",
			versionStale: "与本机版本不同，可以更新",
			deploy: "部署 / 更新",
			confirmDeploy: "把 ERA 服务部署到「{name}」？服务器上的旧服务会重启，进行中的搜索不受影响。首次部署需要几分钟（安装 uv 与依赖）。",
			serversThreeLayers: "服务在线只说明连得上。官方源码是否正确写在每一台的“官方源码”里；某个项目能否启动，在「项目与示例」里逐个查看。",
			statusRefreshed: "连接状态更新于 {time}，每 {every} 秒自动刷新一次。",
			officialSource: "官方源码",
			notReported: "未报告",
			deployInProgress: "另一台服务器正在部署，结束后才能部署下一台。",
			deployDoneOn: "部署完成：{name} 上的服务已更新并启动",
			deployFailedOn: "部署没有成功：{name}",
			deployWaiting: "正在准备…",
			deployStage_packing: "正在打包 ERA 服务",
			deployStage_uploading: "正在上传到服务器",
			deployStage_installing: "正在服务器上安装（uv、Python 3.12、依赖）",
			deployStage_starting: "正在校验官方源码并启动新服务",
			deployRestored: "新服务没有通过检查，旧服务已恢复，服务器仍按原来的版本运行。",
			deployRecoveryUnknown: "新服务没有通过检查，旧服务是否已恢复待确认。请到服务器上检查服务是否在运行；完整日志在下面。",
			deployNothingToRestore: "这台服务器上原本没有服务在运行，没有需要恢复的内容。",
			deployInterruptedOn: "部署「{name}」时 DSH 被关闭，部署没有走完；下面的结果来自服务器。",
			deployVerdictAsking: "正在向 {name} 核实现在的服务状态…",
			deployLogMissing: "宿主重启前的部署日志没有留下来。",
			deployVersionIs: "（版本 {version}）",
			deployVersionIsMissing: "（版本 {version}，与本机相同，但缺少 {missing}）",
			deployVerdictDeployed: "新服务已在运行{version}。",
			deployVerdictRestored: "旧服务已恢复，服务器仍按原来的版本运行{version}。部署没有完成，可以重新部署。",
			deployVerdictPrevious: "原来的服务仍在运行{version}：部署没有切换到新服务。可以重新部署。",
			deployVerdictAbsent: "服务器可以连接，但端口上没有服务在响应：部署中断在切换处。重新部署即可。",
			deployVerdictUnknown: "恢复状态待确认：没有问到服务器现在的情况（{detail}）。可以重新确认，或到服务器上检查服务是否在运行；完整日志在下面。",
			deployVerdictAgain: "重新确认",
			deployLogEmpty: "（这次部署没有留下日志）",
			deployTarget: "部署到",
			deployInstallsTo: "安装目录",
			deployOfficialVersion: "安装的官方源码",
			deployExisting: "服务器上的现状",
			deployNoServiceYet: "还没有 ERA 服务在运行（这是首次部署）",
			deployWaitsQueued: "服务器上有 {n} 个运行在排队：部署会等它们结束。",
			deployWaitsActive: "服务器上有 {n} 个运行在进行：原版项目的运行不受影响；旧版任务的运行结束前不会更新。",
			deployWhatItDoes: "部署会上传并安装这一版的 ERA 服务和官方源码，再重启服务。服务器上的任务、运行和日志都保留。",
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
			queueSummary: "进行中 {active} · 排队 {queued}",
			browse: "浏览…",
			pickerThisMachine: "本机",
			pickerDraftServer: "当前表单里的服务器",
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
			trustHost: "第一次连接这台服务器。请与服务器管理员核对下面的指纹，核对无误再信任。",
			trustAndRetest: "已核对，信任并重测",
			chooseLocation: "选择位置",
			urlOnlyConnect: "只连接，不部署：这台机器上的 ERA 服务由别处安装和维护。",
			remotePortHint: "ERA 服务在这台服务器上监听的端口。",
			localPortHint: "插件在本机转发到服务器的端口，一般不用改。",
			checkingLocal: "正在检查本机的启动程序…",
			checkingUrl: "正在连接 {url} 上的 ERA 服务…",
			checkingSshKey: "正在登录 {host}，再连接它上面的 ERA 服务…",
			checkingSshPassword: "正在用密码登录 {host}，再连接它上面的 ERA 服务…",
			thisServer: "这台服务器",
			trusting: "已信任，正在重测…",
			saveBeforeDeploy: "还没有部署 ERA 服务。先保存这台服务器，再部署。",
			serviceNotDeployed: "已经连上这台服务器，但 ERA 服务没有响应。",
			serverHasOlder: "服务器上的 ERA 与本机版本不同，可以更新。",
			backToServers: "返回服务器列表",
			saveAndUse: "保存并使用",
			saving: "正在保存…",
			newTask: "新建任务",
			editTask: "编辑",
			copyTask: "复制",
			archiveTask: "归档",
			unarchiveTask: "取消归档",
			showArchived: "显示已归档",
			hideArchived: "隐藏已归档",
			archivedBadge: "已归档",
			step1: "基本信息",
			step2: "问题与约束",
			step3: "起始程序",
			step4: "运行环境",
			step5: "评分与检查",
			stepOf: "第 {n} 步，共 5 步",
			validating: "正在试跑…",
			reviewBeforeSave: "保存前复核",
			primaryMark: "（主指标）",
			stepHasProblems: "这一步还有 {n} 处需要修改，已定位到第一处。",
			advancedParams: "高级参数",
			constraintsHere: "任务要解决什么、必须满足什么，写在这里。评分时的保护线在第 5 步「评分与检查」里设置。",
			savedWithFailures: "已保存到「{name}」：{ok} 台同步成功，{failed} 台失败。",
			savedAndSynced: "已保存到「{name}」，另外 {ok} 台机器已同步。",
			savedOnly: "已保存到「{name}」。没有其他在线的机器需要同步。",
			syncLater: "离线的机器（{names}）会在下次运行前同步这个任务。",
			syncWhy: "原因",
			retrySync: "重试",
			syncNowOn: "现在推送到 {name}",
			syncingOne: "正在推送到 {name}…",
			taskSyncOwed: "{n} 台机器还没有这个任务：{names}。",
			showSyncResult: "查看同步结果",
			validateOnShort: "试跑基线在「{name}」上运行，不调用模型。任务来源：{source}。",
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
			tpl_python_function: "Python 函数",
			tpl_script: "脚本 / 命令",
			tpl_trainer: "训练器（Trainer 类）",
			tpl_notebook: "Notebook 单元格",
			tplHelp_python_function: "候选是一个函数：引擎按你声明的参数（输入的路径）调用它，保存返回的预测或指标。",
			tplHelp_script: "候选是一个文件，按你写的命令运行（可以是脚本，也可以是配置文件）。",
			tplHelp_trainer: "候选是一个类；任务自带固定的启动脚本去训练它，逐 epoch 上报进度。nnU-Net 这类训练用这个。",
			tplHelp_notebook: "候选是 notebook 里带标记的一个 cell 的内容；整个 notebook 被执行。",
			ev_metrics_json: "从指标文件读 JSON",
			ev_stdout_json: "从标准输出读 JSON",
			ev_script: "运行任务自带的评估脚本",
			evHelp_metrics_json: "候选把 {\"指标\": 数值} 写到输出目录的 metrics.json。",
			evHelp_stdout_json: "候选打印的最后一行 JSON 对象就是指标。",
			evHelp_script: "任务里的评估脚本读取候选的输出，打印一行 JSON 指标。评估逻辑永远在候选之外。",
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
			saveAndValidate: "保存并试跑基线（不调用模型）",
			fixStep: "第 {n} 步还有没填好的地方",
			legacyTask: "旧协议（v1）任务：可以运行，不能在这里编辑",
			savedNotReady: "已保存，但还不能运行：{blockers}",
			confirmDeleteTask: "删除任务「{id}」？它的历史运行会保留。",
			source_builtin: "内置",
			source_user: "我的",
			source_synced: "同步",
			taskVersion: "版本 {version}",
			v_id: "任务 ID 只能是小写字母、数字、- 或 _",
			v_title: "请填写标题",
			v_description: "请填写问题描述",
			v_editable: "候选文件名不能为空，也不能含路径分隔符或空格",
			v_initial: "请填写初始方案",
			v_entryPoint: "请填写函数名",
			v_className: "请填写类名",
			v_launcher: "请填写启动脚本文件名",
			v_notebookFile: "notebook 文件不在任务文件里：在第 4 步的「高级参数」里上传",
			v_command: "请填写运行命令",
			v_inputs: "输入名称需是标识符且不重复，路径不能为空；服务器路径必须是绝对路径",
			v_timeout: "超时必须是正数（秒）",
			v_metrics: "至少一个指标；指标名以小写字母开头，只含小写字母、数字和 _",
			v_primary: "恰好一个主指标",
			v_evaluatorScript: "请填写评估脚本文件名",
			v_evaluatorConfig: "评估配置必须是 JSON 对象",
			v_iterations: "搜索轮数至少为 1",
			finished: "已完成候选",
			failed: "失败",
			current: "当前",
			best: "保护线内最佳",
			bestNone: "暂无通过保护线的候选",
			highestViolates: "最优原始值 {id} = {value} 违反保护线",
			stoppedByUser: "已停止（用户操作）",
			idle: "空闲",
			waitingForWorker: "等待工作进程",
			round: "第 {n} 轮",
			candidate: "候选",
			parent: "父方案",
			hypothesis: "研究假设",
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
			higherIsBetter: "越高越好",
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
			tab_artifacts: "产物",
			config: "执行配置",
			logs: "日志",
			artifacts: "产物",
			noArtifacts: "没有产物",
			diff: "代码差异（相对 {id}）",
			diffBaseline: "代码差异（相对基线）",
			registerProject: "登记我的项目",
			noOwnProjects: "还没有登记自己的项目。用「登记我的项目」一步步登记，或把一份入口描述（JSON）放进下面的目录。",
			fileVersion: "文件版本",
			changedFiles: "与登记时不同的文件",
			refreshVersion: "重新记录版本",
			refreshVersionTitle: "重新记录版本",
			refreshVersionWhat: "把「{title}」在 {name} 上的版本记为这些文件现在的内容：{files}。之后以这一版为准；不会运行项目。",
			refreshVersionDone: "已记录「{title}」的版本：{version}",
			descriptorProblemsTitle: "{n} 个入口描述文件读不出来",
			descriptorProblemsHint: "这些文件不会被悄悄丢掉。按列出的文件名、字段和原因改好后再「重新检查」，或用「登记我的项目」重新登记。",
			descriptorProblemsHelp: "查看登记说明",
			regStep1: "选择机器",
			regStep2: "定位项目与启动文件",
			regStep3: "指定输入和输出",
			regStep4: "查看来源指纹",
			regStep5: "保存并验证",
			regIntro: "登记只在这台机器上写一份入口描述，不会运行项目。登记后它出现在「我的项目」里；配置并启动实验是另一步。",
			regMachine: "登记到哪台机器",
			regMachineWhy: "路径是这台机器上的，文件指纹由它计算，入口描述保存在它的入口目录里。",
			regMachineWhyDir: "路径是这台机器上的，文件指纹由它计算，入口描述保存在 {dir}。",
			regPickMachine: "选择一台机器",
			regOffline: "这台机器现在不在线。先在「服务器」页确认它能连上。",
			regSupportYes: "这台机器的服务支持图形化登记。",
			regSupportNo: "这台机器上的 ERA 服务版本较旧，不支持图形化登记，只支持手写入口描述。请先在「服务器」页部署或更新它的服务。",
			regSupportUnknown: "这台机器的服务还没有报告它的能力。检查时由它回答；不支持的话会在这里说明。",
			regv_machine: "先选择一台在线的机器。",
			regName: "项目名称",
			regEntryId: "入口 ID",
			regEntryIdHint: "小写字母、数字、- 和 .，以字母或数字开头；也是描述文件的文件名。",
			regSummary: "一句话说明",
			regSourceLabel: "来源名称",
			regSourceLabelHint: "清单里显示它来自哪里，如仓库或课题组。",
			regProjectFolder: "项目文件夹",
			regStartFile: "启动文件",
			regStartFileHint: "启动项目的那个文件，在项目文件夹里。",
			regRunner: "用什么运行它",
			regRunnerService: "ERA 服务自己的 Python",
			regRunnerOwn: "项目自己的 Python（选一个解释器文件）",
			regRunnerCommand: "PATH 上的命令（填命令名）",
			regInterpreter: "解释器",
			regCommandName: "命令名",
			regCommandNameHint: "一个词，如 bash、python3、node；参数写在「固定参数」里。",
			regCwd: "工作目录",
			regCwdHint: "相对项目文件夹，如 . 或 src。",
			regVersionFiles: "参与版本核验的其他文件",
			regVersionFilesHint: "相对项目文件夹，每行一个。启动文件总在其中；这些文件变了，入口的版本就变，清单会提示与登记的不符。",
			regVersioned: "将参与版本核验的文件（{n}）：{files}",
			regArgs: "固定参数",
			regArgsHint: "每行一个参数，写在启动文件之后，不经 shell。",
			regv_entryId: "入口 ID 用小写字母、数字、- 和 .，以字母或数字开头。",
			regv_title: "给这个项目起一个名字。",
			regv_root: "选择项目所在的文件夹。",
			regv_rootAbsolute: "填这台机器上的完整路径（以 / 或盘符开头），或用「选择」选取。",
			regv_startFile: "选择启动项目的文件。",
			regv_startFileInside: "启动文件要在项目文件夹里。",
			regv_runner: "填这台机器上解释器的路径，或改用「ERA 服务自己的 Python」。",
			regv_commandName: "命令名是一个词（如 bash、python3）；参数写在「固定参数」里。",
			regv_cwd: "工作目录是项目文件夹里的相对路径（如 . 或 src）。",
			regv_versionFiles: "每个文件写成项目文件夹里的相对路径，不含 ..。",
			regPrompt: "问题文本从哪来",
			regPromptNone: "没有问题文本（固定任务）",
			regPromptBuiltin: "项目自带固定任务",
			regPromptInput: "由一个输入携带",
			regInputs: "项目原本接受的输入",
			regInputsHint: "只登记项目自己就支持的参数。没有在这里声明的，启动时发不过去。",
			regNoInputs: "还没有输入。项目不接受任何参数时可以留空。",
			regAddInput: "＋ 添加输入",
			regRemoveInput: "移除这个输入",
			regInputN: "输入 {n}",
			regInputId: "输入 ID",
			regInputIdHint: "小写字母开头，可用数字和 _；启动时按它填写。",
			regInputLabel: "显示名称",
			regInputHelp: "说明",
			regInputType: "类型",
			regInputChannel: "怎么交给它",
			regInputFlag: "参数（如 --prompt）",
			regFlagHint: "开关不带值：出现即为真。",
			regInputTarget: "写到的文件",
			regInputTargetHint: "相对工作目录，如 notes/problem.md。",
			regInputChoices: "可选的值",
			regInputDefault: "默认值",
			regInputDefaultHint: "仅作提示：项目自己的默认值，不填就不发送。",
			regInputRequired: "必填",
			regType_text: "文本",
			regType_int: "整数",
			regType_number: "小数",
			regType_choice: "单选",
			regType_flag: "开关",
			regType_file: "这台机器上的文件",
			regChannel_argv: "命令行参数",
			regChannel_stdin: "标准输入",
			regChannel_file: "写成文件",
			regOutputs: "结果写在哪里",
			regOutputsWhere: "结果位置",
			regOutputsRun: "每次运行的结果文件夹（服务准备）",
			regOutputsOwn: "项目自己决定",
			regOutFlag: "把结果文件夹交给入口的参数",
			regOutFlagHint: "留空则不告诉入口。",
			regOutputsRoot: "结果位置",
			regOutputsRootHint: "完整路径，或以 ${root}、${run_id} 这类占位符开头。",
			regSuccess: "怎样算成功",
			regSuccessCode: "退出码",
			regSuccessFiles: "必须出现的结果文件",
			regSuccessHint: "相对结果文件夹，每行一个，可用通配符。只有退出码为 0 不算一次成功的实验。",
			regAdvanced: "依赖、凭据和指标（可选）",
			regCredential: "入口自己读取的凭据",
			regCredentialNone: "没有",
			regCredentialEnv: "环境变量",
			regCredentialFile: "文件",
			regCredentialLabel: "凭据的显示名称",
			regCredentialNameEnv: "变量名",
			regCredentialNameFile: "文件路径",
			regCredentialHint: "只写名字或路径，永不填写内容。",
			regModules: "必须能导入的 Python 模块",
			regModulesHint: "逗号分隔。",
			regEnvs: "必须设置的环境变量",
			regMetrics: "从结果文件里读的指标",
			regAddMetric: "＋ 添加指标",
			regRemoveMetric: "移除这个指标",
			regMetricN: "指标 {n}",
			regMetricId: "指标 ID",
			regMetricLabel: "显示名称",
			regMetricDirection: "方向",
			regDirectionMax: "越大越好",
			regDirectionMin: "越小越好",
			regMetricUnit: "单位",
			regMetricFile: "结果文件",
			regMetricPointer: "JSON Pointer",
			regMetricPointerHint: "相对结果文件夹；段可用 * 匹配多个。",
			regMetricAggregate: "多个值的取法",
			regAggNone: "取平均",
			regAgg_max: "取最大",
			regAgg_min: "取最小",
			regAgg_mean: "取平均",
			regAgg_each: "每个值各算一个",
			regv_inputs: "只能有一个输入作为标准输入。",
			regv_outFlag: "结果文件夹的参数不能含空格，也不能与某个输入的 ID（out）相同：给那个输入换个 ID。",
			regv_promptInput: "选择携带问题文本的那个输入。",
			regv_outputsRoot: "结果位置写完整路径，或以 ${root}、${run_id} 这类占位符开头。",
			regv_successCode: "退出码是一个整数。",
			regv_successFiles: "结果文件写成相对结果文件夹的路径或通配符，不含 ..。",
			regv_metrics: "每个指标要有合法且不重复的 ID（小写字母开头），并写明它所在的结果文件。",
			regv_credentialName: "环境变量名只含字母、数字和 _；文件凭据写完整路径。",
			regv_envs: "环境变量名只含字母、数字和 _，用逗号分隔。",
			regv_id: "输入 ID 用小写字母、数字和 _，以字母开头，且不能重复。",
			regv_channel: "文件路径和开关只能作为命令行参数。",
			regv_flag: "写上值前面的那个参数（如 --prompt），一个参数里不能有空格。",
			regv_choices: "列出可选的值，每行一个。",
			regv_target: "写上要写到的文件（相对工作目录，如 notes/problem.md）。",
			regCheck: "在这台机器上检查",
			regRecheck: "重新检查",
			regChecking: "正在读取 {name} 上的文件并计算指纹…",
			regServiceProblems: "这台机器上的检查发现 {n} 处需要修改：",
			regGoToStep: "回到第 {n} 步",
			regExisting: "{origin}里已有同名的登记：{title}（{file}）。保存会覆盖它。",
			regOrigin_builtin: "内置入口",
			regOrigin_user: "这台机器自己的登记",
			regAgreeToReplace: "要覆盖已有的登记，请先勾选上面的确认。",
			regWillRun: "将运行的入口",
			regWorkingFolder: "工作目录",
			regCommand: "启动命令",
			regExplicitInputs: "显式输入",
			regNothingToRun: "（没有显式输入：入口自己决定一切）",
			regFromService: "（服务提供）",
			regResultsFolder: "结果文件夹",
			regNoVersion: "没有自己的版本",
			regSourceFingerprint: "来源指纹",
			regFileName: "文件",
			regFileSize: "大小",
			regNoFiles: "没有参与版本核验的文件：这个入口没有自己的版本。",
			regStateOnMachine: "这台机器上的状态",
			regStateNote: "登记不受下面条件影响；它们是启动前要补齐的。",
			regReadyHere: "这台机器上可以直接启动。",
			regNotReadyHere: "启动前还缺 {n} 项条件：",
			regStale: "表单在上次检查之后改过。保存前需要重新检查。",
			regCheckFirst: "保存前先让这台机器检查这份登记。",
			regSaveIntro: "保存只把「{title}」的入口描述写到 {file}，不会运行项目。保存后会立刻按清单重新读取它，确认这台机器识别了它。",
			regSave: "保存登记（不运行）",
			regSaving: "正在保存…",
			regSaved: "已登记：{title}",
			regSavedTo: "保存到 {file}",
			regRecognized: "这台机器的清单已重新读取，结果如下。",
			regNotRecognized: "这台机器的清单没有认出这份登记。它读到的文件和原因：",
			regFinish: "完成",
			loadMore: "加载更早",
			readingOlder: "正在读取更早的运行…",
			epoch: "epoch {done}/{total}"
		};
		/** English covers every key of the Chinese source dictionary. */
		const en = {
			panel: "ERA",
			navigation: "ERA sections",
			loading: "Loading…",
			dismiss: "Dismiss",
			sep: ", ",
			sampleTitle: "Sample result",
			sampleBadge: "Example data",
			sampleBanner: "A fixed sample that ships with the plugin, to show what a finished experiment looks like. Its numbers and files are example data: not one of your runs, and not in the run list.",
			sampleWhat: "A read-only sample: one finished run of the official regression example, with the file its metric was read from and its result files.",
			viewSample: "View the sample result",
			sampleFileNotIncluded: "The sample does not include this file’s content",
			sampleFilesNote: "The sample carries the content of only a few files (the ones with “View”); the others are listed by name and size.",
			reuseConfig: "New with this configuration",
			reuseHint: "Opens a new configuration page with this run’s project, machine and inputs. Change what you like before you start it.",
			reuseFromRun: "Filled in from the run “{title}”",
			reuseFromSample: "Filled in from the sample result",
			reuseWhere: "{name} · {time}",
			viewSourceRun: "Open the run it came from",
			reuseIsNew: "This is a new run. The service resolves the credential and the output folder again, and a result that depends on randomness is not promised to be the same.",
			reuse_note_machine: "The run was made on {name}, and this page is on another machine now: files have to be picked again here.",
			reuse_note_gone: "This project is no longer listed on this machine, so there is nothing here to start from.",
			reuse_note_gone_sample: "The project of the sample is not listed on this machine.",
			reuse_note_unread: "The project list of this machine has not been read yet: the project, its inputs and its dependencies are checked once it has been.",
			reuse_note_version: "The project is another version now ({from} → {to}). What its inputs mean may have changed with it: check each one.",
			reuse_note_dropped: "“{id}”, which the run was given, is not an input of the project any more. It was not carried over.",
			reuse_note_changed: "“{id}” is defined differently now and has to be filled in again.",
			reuse_note_file: "Whether the file “{label}” is still where it was is checked again before anything starts.",
			composeProjectMissing: "This project is not on this machine.",
			checkSettings: "What this run was given",
			chartKeys: "Arrow keys move between candidates; Enter chooses one",
			fromParent: "from {id}",
			openCandidate: "Open {id}",
			backToChart: "Back to the chart and the list",
			closeDetail: "Close",
			crashedTitle: "This page could not be shown",
			crashedBody: "The other pages are not affected. You can open this one again; if it stays like this, the reason is below.",
			crashedBack: "Back to experiments",
			crashedRetry: "Open this page again",
			saved: "Saved — effective immediately",
			nothingToSave: "Nothing changed to save",
			copy: "Copy",
			copyPath: "Copy path",
			copied: "Copied",
			copyFailed: "Could not copy — select the text yourself",
			toggleTheme: "Switch ERA between light and dark themes",
			bestScoreTitle: "Best score",
			negRmse: "Negative RMSE",
			sampleIndex: "Sample index",
			memoryUsage: "GPU memory",
			gpuUsage: "GPU utilization",
			runQueue: "Run queue",
			todayTime: "Today {time}",
			tab_experiments: "Experiments",
			tab_projects: "Projects & samples",
			tab_servers: "Servers",
			tab_settings: "Settings",
			newExperiment: "New experiment",
			later: "Finish later",
			skipSelfTest: "Skip the self-test",
			target: "Where it runs",
			runLocation: "Where it runs",
			project: "Project",
			task: "Task",
			targetOffline: "offline",
			online: "online",
			offline: "offline",
			allMachines: "All machines",
			allMachinesOffline: "These machines are offline right now: {names}",
			status: "Status",
			status_all: "All statuses",
			notProvided: "not provided",
			running: "running",
			load: "Load",
			deleteTask: "Delete",
			version: "version",
			source: "Source",
			origin: "Kind of source",
			originPlugin: "plugin task (legacy)",
			originUpstream: "original entry",
			value: "Value",
			unit: "Unit",
			unit_hour: "h",
			unit_min: "m",
			unit_sec: "s",
			duration: "Duration",
			elapsed: "elapsed",
			startedAt: "started {time}",
			endedAt: "ended {time}",
			submittedAt: "submitted {time}",
			createdAt: "Created",
			lastChecked: "last checked {time}",
			experimentName: "Experiment name (optional)",
			experimentNameHint: "Only to tell this run apart in the list; it is not passed to the project.",
			runId: "Run ID",
			requestId: "Request ID",
			entryId: "Entry ID",
			credential: "Credential the project reads",
			credentialPresent: "present (value never shown)",
			credentialAbsent: "absent",
			interpreter: "Interpreter",
			workingDir: "Working folder",
			outputDir: "Results folder",
			command: "Command",
			sourceCheck: "Source tree",
			sourceOk: "matches the pinned commit {commit}",
			sourceBad: "is not the pinned tree ({problems} problems)",
			process: "Entry process",
			exitCode: "exit code",
			submission: "What was submitted",
			input: "Input",
			inputState: "State",
			istate_omitted: "omitted (the project default)",
			istate_explicit: "given",
			istate_empty: "empty text",
			istate_service: "filled in by the service",
			fileDigest: "File digest",
			noInputs: "No input was submitted: the project uses its own defaults.",
			records: "Run records (the service technical files)",
			otherFiles: "Other output",
			view: "View",
			download: "Download",
			tooLargeToDownload: "The file is over {limit} and cannot be fetched whole. The whole file is at: {folder}",
			moreFiles: "Some files are not listed; the full list is in the results folder: {folder}",
			binaryFile: "Binary file ({size}), not previewable",
			truncated: "tail only",
			backToLog: "Close preview",
			loadFullLog: "Load the full log",
			noLog: "No log",
			supervisorLog: "What went wrong on the service side (end of the supervisor log)",
			viewSubmission: "See what was submitted",
			serviceWords: "What the service returned",
			noErrorText: "The service gave no error text.",
			byHand: "Run by hand: {manual}",
			state_queued: "queued",
			state_running: "running",
			state_completed: "completed",
			state_failed: "failed",
			state_stopped: "stopped",
			state_stopping: "stopping…",
			state_offline: "connection lost",
			state_missing: "gone",
			cstate_queued: "queued",
			cstate_generating: "generating",
			cstate_executing: "executing",
			cstate_evaluating: "evaluating",
			cstate_completed: "completed",
			cstate_failed: "failed",
			cstate_stopped: "stopped",
			kind_mine: "my project",
			kind_official: "official example",
			kind_selftest: "official self-test",
			kind_legacy: "plugin task (legacy)",
			runDetailLabel: "Run",
			runDetailTabs: "What to look at",
			tab_result: "Results",
			tab_cause: "Why it failed",
			tab_progress: "Progress",
			tab_waiting: "Waiting",
			tab_overview: "Overview",
			tab_log: "Log",
			tab_info: "Run info",
			backToList: "Back to the runs",
			runNotFound: "The service on {name} has no such run; it may have been deleted.",
			entryNoLongerListed: "The project this run used is no longer listed on {name}.",
			machineOfflineDetail: "{name} is offline. This is the state last confirmed; nothing is assumed about it meanwhile.",
			connectionLost: "Contact with {name} was lost, so how this experiment is doing is not known for the moment. A network problem is not a failed experiment.",
			lastConfirmed: "Last confirmed: {state} · {time}",
			nothingConfirmedYet: "{name} is not answering, so nothing has been confirmed of this run yet.",
			reconnect: "Reconnect",
			stopRun: "Stop run",
			cancelQueue: "Leave queue",
			stopTitle: "Stop the run",
			cancelQueueTitle: "Leave the queue",
			stopWhat: "Stop “{title}” on {name}? The process that is running will end; files already written stay readable.",
			cancelWhat: "Remove “{title}” from the queue on {name}? It has not started.",
			confirmStopRun: "Stop run",
			keepRunning: "Keep running",
			keepQueued: "Stay in queue",
			followLog: "Follow newest output",
			backToLatest: "Back to newest",
			latestOutput: "Latest output",
			noOutputYet: "Output will appear here once the program has started.",
			queuedOn: "Submitted to {name}",
			queuedText: "Waiting for a free run slot. You can leave this page; it updates once the run starts.",
			runningOn: "Running on {name}",
			stoppingText: "Stopping",
			resultFiles: "Result files",
			noOutputFiles: "This run wrote no result files.",
			noMetricsExported: "The project exported no metrics.",
			viewMetricSource: "Where the numbers come from",
			hideMetricSource: "Hide the sources",
			metricFrom: "From {n} reading(s) in {file}.",
			metricFile: "File",
			metricPointer: "Place",
			rmseEquals: "For comparison: that is RMSE {rmse} (the value above is the one the project gave).",
			selfTestPassedOn: "The self-test passed on {name}",
			selfTestPassedLog: "the run log was read back",
			checksPassed: "{n} checks passed · run log read back",
			selfTestMeans: "ERA can be started on this machine and read back. The model, data and environment a real experiment needs are checked when you pick a project.",
			afterSelfTestConditions: "{n} project(s) on this machine still lack something; deal with the first one.",
			afterSelfTestManual: "This machine has only the self-test and notes that open by hand — nothing that can start from here yet.",
			checkProjectConditions: "Check conditions: {title}",
			chooseExperimentProject: "Choose a project",
			howToAddProject: "How to add my own project",
			viewOtherMachines: "See other machines",
			candidateLogOf: "Log of candidate {id}",
			runEventsSoFar: "What has happened in this run so far",
			generator: "Generator",
			rounds: "Rounds",
			failure: "Failure",
			failure_cancelled: "Cancelled while queued",
			failure_stopped: "Stopped (by the user)",
			failure_experiment: "The experiment failed",
			"failure_no-result": "The program exited without the results it must write",
			failure_launch: "The entry process could not be started",
			"failure_source-check": "The source tree did not verify",
			failure_interrupted: "The processes ended unexpectedly",
			failure_files_changed: "The project files differ from the version that was registered",
			failure_unknown: "The run failed",
			neverRan: "The run was abandoned; the project was not executed.",
			exitedWith: "The project process ended with exit code {code}.",
			cause_quota: "The project model account has run out of quota. The log so far can be read.",
			cause_rate_limit: "The model service is refusing requests for the moment. See the limit it returned in the log.",
			cause_auth: "The model credential the project uses is not valid, or has no permission.",
			cause_module: "The environment lacks a module the project needs.",
			cause_file: "The project cannot find a file it needs.",
			howToContinue: "How to continue",
			next_log: "Try once more with the same settings; if it keeps happening, give the log to whoever maintains the service.",
			next_credential: "Check the model account or key source this project uses. Once it is restored, start a new experiment with the same settings.",
			next_environment: "Supply what is missing in the project environment, then check the project again.",
			viewErrorLog: "View the error log",
			keptFiles: "Files kept",
			cancelledTitle: "Removed from the queue",
			cancelledText: "This run was taken out of the queue and never started.",
			stoppedTitle: "Run stopped",
			stoppedText: "What it wrote before it stopped is in the log.",
			submitting: "Submitting…",
			submittingText: "Submitting to {name}. The service may verify the source tree first; this can take a moment.",
			submittingAgain: "The last send got no answer; asking {name} again with the same request (time {n}) — it will not create a second run.",
			submitUnconfirmed: "Checking whether this experiment has started",
			submitUnconfirmedText: "{name} has not answered. Asking once more with the original request settles it, and never creates a second run.",
			askAgainSameRequest: "Ask about the original request (no duplicate)",
			giveUpAndRefresh: "Stop waiting and refresh the list",
			starting: "Starting…",
			recentRuns: "Recent runs",
			filterByStatus: "Filter by status",
			filterByMachine: "Filter by machine",
			searchRuns: "Search name, project or ID",
			machineOfflineNoSync: "{name} is offline; its runs have not been read yet.",
			machineOfflineStale: "{name} is offline; these were last synced at {time}.",
			selectedOutsideFilter: "The run being viewed is outside the current filter.",
			showSelected: "Show it",
			showAllRuns: "Show every run",
			noRunsInFilter: "No runs match this filter.",
			emptyRuns: "No runs yet",
			readingHistory: "Reading the runs…",
			noRun: "Pick a run on the left, or start a new experiment",
			noTargets: "No place to run yet. Set up this machine, or connect a server that already runs the ERA service.",
			welcomeTitle: "Try ERA once first",
			welcomeText: "Run the official self-test to check that this machine can start ERA and read the result back. No model key, no data.",
			machineReady: "{name} is ready",
			machineConnecting: "Connecting to {name}",
			runSelfTestLocal: "Run the self-test here",
			runSelfTestOn: "Run the self-test on {name}",
			selfTestTitle: "ERA self-test",
			selfTestWhat: "official FUTS unit tests · no model",
			connectingTitle: "Connecting to ERA on {name}",
			connectingText: "The plugin starts the local service itself; it is usually up within seconds.",
			connectingSlow: "The service is taking longer than usual to start. You can look at its launcher, or reconnect.",
			noLauncherTitle: "The ERA launcher was not found on {name}",
			noLauncherText: "Choose the launcher of an installed Python environment.",
			noMachineTitle: "First, choose where to run",
			noMachineText: "No machine is configured yet. Set up this one, or connect a server that already runs the ERA service.",
			offlineTitle: "{name} cannot be reached right now",
			offlineText: "Check that the ERA service on this machine is running.",
			upgradeTitle: "The service on {name} needs an upgrade",
			upgradeText: "This service has to be upgraded before it can run original projects. Once it is, the self-test can run.",
			sourceMissingTitle: "{name} has no official source tree",
			sourceMismatchTitle: "The official source on {name} is not the pinned version",
			sourceText: "The self-test and the official examples run from the pinned official source tree. Restore the tree to the pinned commit, then check again.",
			verifyingTitle: "Verifying the official source on {name}",
			verifyingText: "The source tree is being checked file by file; a large tree takes a moment. Until it is done nothing counts as missing.",
			readingTitle: "Reading the projects on {name}",
			readingText: "Asking this machine service what it can run.",
			unlistedTitle: "The service on {name} does not list the official self-test",
			unlistedText: "This machine service has no entry called official-futs-test. Update the service and check again.",
			dependencyTitle: "The self-test here needs {names}",
			dependencyText: "A package the self-test script needs is not in this machine service environment. Current interpreter: {python}",
			dependencySteps: "Install it into the environment the service uses: {command}",
			dependencyThenRecheck: "If the local service uses this repository virtual environment, run uv sync --extra upstream in python/. Check again once it is installed.",
			chooseLauncher: "Choose the launcher",
			setUpLocal: "Set up this machine",
			askMaintainer: "A service reached by its address is upgraded by whoever maintains it — ask them.",
			viewDeploy: "See what deploying does",
			howToUpgrade: "Startup info and how to upgrade",
			viewFixSteps: "See how to fix it",
			recheck: "Check again",
			fixOnMachine: "To deal with on {name}:",
			noProblemsListed: "The service listed no specific problem.",
			sourceFixHint: "Updating the source is something you do on purpose; the plugin never changes the official source folder.",
			localLauncher: "Local launcher: {path}",
			autoDetected: "found automatically (era on PATH, or this repository python/.venv)",
			localUpgradeHint: "The local service runs this repository code: update the repository, run uv sync --all-extras in python/, then reconnect.",
			sshUpgradeHint: "The service on {name} is an older version.",
			sshUpgradeHow: "Use “Deploy / update” for this machine on the Servers page, then come back and check again.",
			thisService: "the service own interpreter",
			checkService: "{name} service",
			checkSource: "Official source",
			checkSelfTest: "Search-engine self-test",
			managedByDsh: "started and supervised by DSH",
			status_none: "not configured",
			status_connecting: "connecting",
			status_pending: "not checked yet",
			status_notReported: "not reported",
			status_verified: "verified",
			status_verifying: "verifying",
			status_missing: "missing",
			status_mismatch: "not the pinned version",
			status_missingNamed: "missing {names}",
			status_runnable: "ready to run",
			status_needsUpgrade: "service needs an upgrade",
			status_notProvided: "not provided",
			status_checking: "checking",
			serviceTooOld: "this machine service is older and reports no source state",
			tree_verified: "verified ({commit})",
			tree_verifying: "verifying",
			tree_mismatch: "Source version mismatch",
			tree_missing: "Missing source or verification files",
			tree_unknown: "no verification result yet",
			haveProject: "Already have a project?",
			haveProjectText: "Pick a registered project, or connect another machine first.",
			chooseProject: "Choose a project",
			connectServer: "Connect a server",
			goToServers: "Go to Servers",
			groupMine: "My projects",
			groupOfficial: "Official examples",
			groupSamples: "Self-test and notes to open by hand",
			configureExperiment: "Set up experiment",
			missingConditions: "{n} condition(s) missing",
			viewMissing: "See what is missing",
			needsJupyter: "Opens in Jupyter",
			viewSteps: "See the steps",
			viewAllDependencies: "See every dependency",
			entryManualTitle: "Runs by hand only",
			entryManual: "Open in Jupyter: {manual}",
			entryNotReady: "This project cannot start here yet",
			myProjectsHint: "Register a project of your own step by step with “Register my project”; its descriptor file lives in this machine entries folder.",
			myProjectsHintDir: "Register a project of your own step by step with “Register my project”; its descriptor file lives in {dir}.",
			readingProjects: "Reading the projects on {name}…",
			upgradeNotice: "This machine service needs an upgrade before it can run original projects.",
			selfTestNotListed: "This machine service does not list the official self-test.",
			manualNotebooksNote: "These are task notes or notebooks that need interaction; none can start from here:",
			addProjectText: "Put the project entry descriptor (one JSON file) into {dir}, then check again.",
			projectNotListed: "A project is missing? A descriptor that cannot be read is never dropped silently: the output of {command} says which file and what is wrong.",
			addProjectRules: "The essentials: source.files holds the real digest of each file (a changed file is a new version); command is an argument array, not a shell line; the model, the budget and the guard lines are the project own; a credential is named by variable or file path only. Full notes: entries/README.md in the repository.",
			entriesDirLocal: "era/entries under the DSH data folder",
			legacyTasksGroup: "Plugin tasks (legacy)",
			legacyTasksNote: "These use the plugin own task protocol (candidate generation, execution templates, scoring and guard lines), apart from original projects. The generator they run with is under “Settings”.",
			tasksCount: "{n} task(s)",
			noTasks: "No plugin task on this machine",
			configureRun: "Set up run",
			validateBaseline: "Validate baseline",
			validateOn: "On {name}, evaluates only the initial solution (no model): {source}",
			moreActions: "More actions",
			saveTask: "Save task (nothing runs)",
			projectReady: "Project ready",
			projectReadyModel: "Project ready · it uses its own model; usage follows the project configuration",
			projectNotReady: "Deal with what is missing first; the project can start once it is ready",
			backToProjects: "Back to projects",
			startOn: "Start on {name}",
			iterations: "Rounds",
			v_rounds: "Rounds must be a whole number from 1 to 999; leave empty for the task default",
			legacyRunsNote: "A legacy task runs the plugin own search with the generator under “Settings” — it is not an original project.",
			usesDefault: "Use the project default (not sent)",
			defaultHint: "project default {value}",
			rangeHint: "from {min} to {max}",
			pickFileOn: "Pick on {name}…",
			pickFolderOn: "Choose a folder on {name}…",
			pathOnMachine: "The path is on {name}",
			pickerFileOn: "Choosing a file on {name}. A path here is valid on that machine only.",
			pickerFolderOn: "Choosing a folder on {name}.",
			pickerNoFiles: "No files in this folder",
			pickerEnterFolder: "Open this folder",
			fileNotOnMachine: "This file is not on {name}. If it is a path of another machine, pick the file on {name} again.",
			fileIsFolder: "This is a folder; a file is needed here.",
			filePlaceUnreadable: "This place could not be looked at on {name}: {detail}",
			fileTooMany: "Too many files in this folder to tell from here. Pick the file with the choose button.",
			willProvide: "required, not filled in yet",
			willSend: "will be sent exactly as typed",
			willSendEmpty: "the empty text will be sent",
			omitAgain: "Use default",
			builtinTask: "The project uses its own built-in task and takes no instructions.",
			promptNone: "This entry takes no question text.",
			launchInfo: "How it starts",
			f_required: "required",
			f_integer: "needs a whole number",
			f_number: "needs a number",
			f_min: "cannot be below {min}",
			f_max: "cannot be above {max}",
			channel_argv: "passed as command-line arguments, exactly as typed",
			pickEntry: "Choose a project",
			noEntries: "This machine has no project to run yet",
			taskNotReady: "not ready",
			legacyTasks: "Plugin tasks (legacy)",
			generalSettings: "General",
			pollSeconds: "Refresh interval (seconds)",
			pollSecondsHint: "How often the dashboard reads a run state. Takes effect at once.",
			pollRange: "The refresh interval must be between {min} and {max} seconds",
			toolsEnabled: "ERA conversation tools (list runs, read a candidate, compare)",
			toolsEnabledHint: "Takes effect after a restart of DSH",
			followLogSetting: "Follow the newest log output",
			followLogSettingHint: "Following pauses while you read older output; “Back to newest” resumes it",
			on: "On",
			off: "Off",
			takesEffectNow: "The refresh interval applies once saved; the conversation tools need a restart of DSH.",
			saveGeneral: "Save general settings",
			legacyGeneratorTitle: "Plugin tasks (legacy) → generator",
			legacyGeneratorScope: "This affects plugin tasks (legacy) only. Original projects and my projects read their model configuration from their own environment — it is not set here.",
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
			unsavedKeyHint: "A key typed here is used for the test first; “Save” writes it to this machine settings file (readable by you only).",
			temperature: "Temperature",
			scriptedPrograms: "Scripts folder",
			scriptedProgramsHint: "Leave empty to use examples/scripted in this repository; servers use the examples shipped at deploy",
			testModel: "Test the model",
			modelTestOk: "Works, {ms} ms",
			modelTestFail: "Not working",
			testing: "Testing…",
			forgetKey: "Forget the stored key",
			saveGenerator: "Save generator",
			serversTitle: "Execution servers",
			serversIntro: "Each machine runs one ERA service. Adding, editing and removing take effect at once — no config file, no restart of DSH.",
			noServers: "No server yet. Add a local machine or an SSH server, then pick a project and run.",
			addServer: "Add a server",
			editServer: "Edit",
			deleteServer: "Delete",
			serverBusy: "\"{name}\" still has {n} run(s) going or queued; it can be removed once they end (stop them, or make another server the default for now)",
			confirmDeleteServer: "Remove the server \"{name}\"? Only the connection from this machine is closed; the service, tasks and runs on the server stay.",
			setDefault: "Set as default",
			isDefault: "default",
			serverKind: "Kind",
			kind_local: "This machine",
			kind_ssh: "SSH server",
			kind_url: "An existing service address",
			kindHelp_local: "The plugin starts and supervises the ERA service here (CPU experiments or a local GPU).",
			kindHelp_ssh: "Connected through an SSH tunnel (key or password login); the service can be deployed or updated from here.",
			kindHelp_url: "The service already runs somewhere reachable; the plugin only connects.",
			serverName: "Name",
			serverNameHint: "Shown as where things run, e.g. GPU workstation",
			serverNameExample: "GPU workstation",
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
			advanced: "Advanced",
			testConnection: "Test connection",
			save: "Save",
			cancel: "Cancel",
			gpus: "GPUs",
			gpuLine: "{name}: memory {used} / {total} GB, utilization {util}%",
			noGpu: "No GPU detected",
			versionLine: "version {version}",
			versionStale: "Differs from this machine’s version; can be updated",
			deploy: "Deploy / update",
			confirmDeploy: "Deploy the ERA service to \"{name}\"? The old service on the server restarts; running searches are not affected. The first deploy takes a few minutes (uv and dependencies).",
			serversThreeLayers: "A service that is online can be reached, that is all. Whether its official source is right is written on each row; whether a project can start there is on the project’s row, under Projects and samples.",
			statusRefreshed: "Connection status last read {time}; refreshed every {every} s.",
			officialSource: "Official source",
			notReported: "not reported",
			deployInProgress: "A deploy is going; the next one can start once it is over.",
			deployDoneOn: "Deployed: the service on {name} is updated and running",
			deployFailedOn: "The deploy did not succeed: {name}",
			deployWaiting: "Getting ready…",
			deployStage_packing: "Packing the ERA service",
			deployStage_uploading: "Uploading to the server",
			deployStage_installing: "Installing on the server (uv, Python 3.12, dependencies)",
			deployStage_starting: "Checking the official source and starting the new service",
			deployRestored: "The new service did not pass its checks. The previous service is back and the server runs as before.",
			deployRecoveryUnknown: "The new service did not pass its checks, and whether the previous service is back is not confirmed. Check on the server whether the service is running; the full log is below.",
			deployNothingToRestore: "No service was running there before, so there is nothing to restore.",
			deployInterruptedOn: "DSH was closed while deploying to {name}, so the deploy did not run to its end; what is said below comes from the server.",
			deployVerdictAsking: "Asking {name} what is running now…",
			deployLogMissing: "The log from before the restart of the host was not kept.",
			deployVersionIs: " (version {version})",
			deployVersionIsMissing: " (version {version}, the same as this machine, but without {missing})",
			deployVerdictDeployed: "The new service is running{version}.",
			deployVerdictRestored: "The previous service was put back, and the server runs as before{version}. The deploy did not complete; it can be started again.",
			deployVerdictPrevious: "The service that ran before is still what answers{version}: the deploy never switched to the new one. It can be started again.",
			deployVerdictAbsent: "The server can be reached, but no service answers on the port: the deploy was cut short at the switch. Deploying again is all it takes.",
			deployVerdictUnknown: "Whether the server was put back is not confirmed: it could not be asked what is running now ({detail}). Check again, or look at the service on the server; the full log is below.",
			deployVerdictAgain: "Check again",
			deployLogEmpty: "(this deploy left no log)",
			deployTarget: "Deploy to",
			deployInstallsTo: "Installed in",
			deployOfficialVersion: "Official source installed",
			deployExisting: "On the server now",
			deployNoServiceYet: "No ERA service running yet (this is the first deploy)",
			deployWaitsQueued: "{n} run(s) are queued there: the deploy waits for them to finish.",
			deployWaitsActive: "{n} run(s) are going there. Runs of original projects are not touched; the update waits for runs of the plugin’s own tasks.",
			deployWhatItDoes: "The deploy uploads and installs this version of the ERA service and the official source, then restarts the service. Tasks, runs and logs on the server are kept.",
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
			queueSummary: "{active} active · {queued} queued",
			browse: "Browse…",
			pickerThisMachine: "This machine",
			pickerDraftServer: "The server in the form",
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
			auth_key: "Key (this machine ssh setup)",
			auth_password: "Password",
			authKeyHint: "Uses ~/.ssh/config aliases, keys or ssh-agent; this machine public key must be on the server.",
			authPasswordHint: "Log in with a password. It is handed to the ssh process only, never written into a script; keep it in the settings file or only for this session.",
			sshPassword: "Password",
			passwordStored: "A password is stored (never shown again). Leave empty to keep it; type a new one to replace it.",
			passwordSessionHint: "When not saved, it lasts for this DSH session only; type it again after a restart.",
			passwordFileHint: "Kept in this machine settings file (readable by you only) and never shown again.",
			savePassword: "Keep the password",
			passwordSaveFile: "In this machine settings file (readable by you only)",
			passwordSaveSession: "Only for this session",
			forgetPassword: "Forget the stored password",
			passwordForgotten: "It will be forgotten on save",
			v_password: "Password login is selected: type the password",
			trustHost: "This is the first connection to this server. Compare the fingerprint below with the server’s administrator before trusting it.",
			trustAndRetest: "Checked: trust and test again",
			chooseLocation: "Where",
			urlOnlyConnect: "Only connected to, never deployed to: the ERA service there is installed and kept by someone else.",
			remotePortHint: "The port the ERA service listens on, on that server.",
			localPortHint: "The local port the plugin forwards to the server; usually left alone.",
			checkingLocal: "Checking the launcher on this machine…",
			checkingUrl: "Connecting to the ERA service at {url}…",
			checkingSshKey: "Logging in to {host}, then connecting to the ERA service there…",
			checkingSshPassword: "Logging in to {host} with the password, then connecting to the ERA service there…",
			thisServer: "this server",
			trusting: "Trusted. Testing again…",
			saveBeforeDeploy: "The ERA service is not deployed yet. Save this server first, then deploy.",
			serviceNotDeployed: "The server is reached, but its ERA service does not answer.",
			serverHasOlder: "The ERA on the server differs from this machine’s. It can be updated.",
			backToServers: "Back to the servers",
			saveAndUse: "Save and use",
			saving: "Saving…",
			newTask: "New task",
			editTask: "Edit",
			copyTask: "Copy",
			archiveTask: "Archive",
			unarchiveTask: "Unarchive",
			showArchived: "Show archived",
			hideArchived: "Hide archived",
			archivedBadge: "archived",
			step1: "Basics",
			step2: "Problem and constraints",
			step3: "Starting program",
			step4: "Run environment",
			step5: "Scoring and checks",
			stepOf: "Step {n} of 5",
			validating: "Validating…",
			reviewBeforeSave: "Look it over before saving",
			primaryMark: " (primary)",
			stepHasProblems: "{n} thing(s) in this step need a change; the first one has the focus.",
			advancedParams: "Advanced settings",
			constraintsHere: "Write here what the task is to solve and what it must respect. The guard lines it is checked against are set in step 5, Scoring and checks.",
			savedWithFailures: "Saved on \"{name}\": {ok} synced, {failed} failed.",
			savedAndSynced: "Saved on \"{name}\"; {ok} other machine(s) are synced.",
			savedOnly: "Saved on \"{name}\". No other machine is online to sync to.",
			syncLater: "Machines that are offline ({names}) get this task before their next run.",
			syncWhy: "Why",
			retrySync: "Retry",
			syncNowOn: "Push to {name} now",
			syncingOne: "Pushing to {name}…",
			taskSyncOwed: "{n} machine(s) do not have this task yet: {names}.",
			showSyncResult: "See the sync result",
			validateOnShort: "The baseline is validated on \"{name}\", with no model call. The task comes from: {source}.",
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
			tpl_python_function: "Python function",
			tpl_script: "Script / command",
			tpl_trainer: "Trainer (a Trainer class)",
			tpl_notebook: "Notebook cell",
			tplHelp_python_function: "The candidate is a function: the engine calls it with the arguments you declare (the input paths) and keeps the predictions or metrics it returns.",
			tplHelp_script: "The candidate is a file, run by the command you write (a script, or a config file).",
			tplHelp_trainer: "The candidate is a class; the task brings its own launcher script to train it and reports progress epoch by epoch. For trainings such as nnU-Net.",
			tplHelp_notebook: "The candidate is the content of one tagged cell of a notebook; the whole notebook is run.",
			ev_metrics_json: "Read JSON from the metrics file",
			ev_stdout_json: "Read JSON from standard output",
			ev_script: "Run the task’s own evaluator script",
			evHelp_metrics_json: "The candidate writes {\"metric\": value} to metrics.json in the output folder.",
			evHelp_stdout_json: "The last JSON object the candidate prints is the metrics.",
			evHelp_script: "The task’s evaluator script reads the candidate’s output and prints one line of JSON metrics. The scoring is never inside the candidate.",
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
			saveAndValidate: "Save and validate baseline (no model call)",
			fixStep: "Step {n} still has something to fill in",
			legacyTask: "Schema v1 task: it runs, but cannot be edited here",
			savedNotReady: "Saved, but not runnable yet: {blockers}",
			confirmDeleteTask: "Delete the task \"{id}\"? Its past runs are kept.",
			source_builtin: "built-in",
			source_user: "mine",
			source_synced: "synced",
			taskVersion: "version {version}",
			v_id: "the task ID takes lowercase letters, digits, - or _ only",
			v_title: "fill in the title",
			v_description: "fill in the problem statement",
			v_editable: "the candidate file name cannot be empty or contain separators or spaces",
			v_initial: "fill in the initial solution",
			v_entryPoint: "fill in the function name",
			v_className: "fill in the class name",
			v_launcher: "fill in the launcher file name",
			v_notebookFile: "the notebook is not among the task files: upload it under Advanced settings in step 4",
			v_command: "fill in the command",
			v_inputs: "input names must be unique identifiers, paths cannot be empty, server paths must be absolute",
			v_timeout: "the time limit must be a positive number of seconds",
			v_metrics: "at least one metric; names start with a lowercase letter and take lowercase letters, digits and _ only",
			v_primary: "exactly one primary metric",
			v_evaluatorScript: "fill in the evaluator script file name",
			v_evaluatorConfig: "the evaluator config must be a JSON object",
			v_iterations: "at least one search round",
			finished: "Finished candidates",
			failed: "failed",
			current: "Current",
			best: "Best within guard lines",
			bestNone: "No candidate passes every guard line yet",
			highestViolates: "Best raw value {id} = {value} violates a guard line",
			stoppedByUser: "Stopped by user",
			idle: "idle",
			waitingForWorker: "waiting for the worker process",
			round: "Round {n}",
			candidate: "Candidate",
			parent: "Parent",
			hypothesis: "Hypothesis",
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
			tab_artifacts: "Artifacts",
			config: "Execution config",
			logs: "Logs",
			artifacts: "Artifacts",
			noArtifacts: "No artifacts",
			diff: "Code diff (against {id})",
			diffBaseline: "Code diff (against baseline)",
			registerProject: "Register my project",
			noOwnProjects: "No project of your own is registered yet. Register one step by step with “Register my project”, or put an entry descriptor (JSON) into the folder below.",
			fileVersion: "File version",
			changedFiles: "Files that differ from the registered version",
			refreshVersion: "Record the version again",
			refreshVersionTitle: "Record the version again",
			refreshVersionWhat: "Record the version of “{title}” on {name} as these files are now: {files}. That version counts from then on; nothing is run.",
			refreshVersionDone: "The version of “{title}” is recorded: {version}",
			descriptorProblemsTitle: "{n} entry descriptor file(s) cannot be read",
			descriptorProblemsHint: "None of them is dropped silently. Fix what is wrong — the file, the field and the reason are listed — then check again, or register the project again with “Register my project”.",
			descriptorProblemsHelp: "See how to register a project",
			regStep1: "Choose the machine",
			regStep2: "Find the project and its start file",
			regStep3: "Say what it takes and writes",
			regStep4: "Look at the source fingerprint",
			regStep5: "Save and verify",
			regIntro: "Registering writes one entry descriptor on this machine and nothing else; the project is not run. It then appears under “My projects”. Configuring and starting an experiment is a separate thing.",
			regMachine: "The machine to register it on",
			regMachineWhy: "The paths are this machine own, it computes the file digests, and the descriptor is kept in its entries folder.",
			regMachineWhyDir: "The paths are this machine own, it computes the file digests, and the descriptor is kept in {dir}.",
			regPickMachine: "Choose a machine",
			regOffline: "This machine is offline right now. Make sure it can be reached on the Servers page first.",
			regSupportYes: "The service on this machine supports registering from the dashboard.",
			regSupportNo: "The ERA service on this machine is older and cannot register from the dashboard; only a hand-written descriptor works there. Deploy or update its service on the Servers page first.",
			regSupportUnknown: "The service on this machine has not said what it can do. It answers when asked to check; if it cannot, that is said here.",
			regv_machine: "Choose a machine that is online first.",
			regName: "Project name",
			regEntryId: "Entry id",
			regEntryIdHint: "Lower-case letters, digits, - and ., starting with a letter or digit; also the name of the descriptor file.",
			regSummary: "One line about it",
			regSourceLabel: "Source",
			regSourceLabelHint: "Where it comes from in the list: a repository, a group.",
			regProjectFolder: "Project folder",
			regStartFile: "Start file",
			regStartFileHint: "The file that starts the project, inside the project folder.",
			regRunner: "What runs it",
			regRunnerService: "The ERA service own Python",
			regRunnerOwn: "The project own Python (choose an interpreter file)",
			regRunnerCommand: "A command on the PATH (its name)",
			regInterpreter: "Interpreter",
			regCommandName: "Command",
			regCommandNameHint: "One word, such as bash, python3 or node; arguments go under “Fixed arguments”.",
			regCwd: "Working folder",
			regCwdHint: "Relative to the project folder, such as . or src.",
			regVersionFiles: "Other files that make up the version",
			regVersionFilesHint: "Relative to the project folder, one per line. The start file always is one; when one of them changes the entry has a new version, and the list says it differs from the registered one.",
			regVersioned: "Files that make up the version ({n}): {files}",
			regArgs: "Fixed arguments",
			regArgsHint: "One argument per line, after the start file; no shell is involved.",
			regv_entryId: "The entry id uses lower-case letters, digits, - and ., and starts with a letter or digit.",
			regv_title: "Give the project a name.",
			regv_root: "Choose the folder the project is in.",
			regv_rootAbsolute: "Give the full path on this machine (starting with / or a drive letter), or choose it.",
			regv_startFile: "Choose the file that starts the project.",
			regv_startFileInside: "The start file has to be inside the project folder.",
			regv_runner: "Give the path of an interpreter on this machine, or use “The ERA service own Python”.",
			regv_commandName: "The command is one word (such as bash or python3); arguments go under “Fixed arguments”.",
			regv_cwd: "The working folder is relative to the project folder (such as . or src).",
			regv_versionFiles: "Write each file relative to the project folder, without ...",
			regPrompt: "Where the problem text comes from",
			regPromptNone: "No problem text (a fixed task)",
			regPromptBuiltin: "The project brings its own fixed task",
			regPromptInput: "Carried by one of the inputs",
			regInputs: "What the project takes as it is",
			regInputsHint: "Only what the project supports by itself is registered. What is not declared here cannot be sent at a start.",
			regNoInputs: "No inputs yet. Leave it empty if the project takes no arguments.",
			regAddInput: "+ Add an input",
			regRemoveInput: "Remove this input",
			regInputN: "Input {n}",
			regInputId: "Input id",
			regInputIdHint: "Starts with a lower-case letter; digits and _ allowed. A start names it by this.",
			regInputLabel: "Name shown",
			regInputHelp: "Help",
			regInputType: "Kind",
			regInputChannel: "How it is handed over",
			regInputFlag: "Flag (such as --prompt)",
			regFlagHint: "A switch takes no value: present means true.",
			regInputTarget: "The file it is written to",
			regInputTargetHint: "Relative to the working folder, such as notes/problem.md.",
			regInputChoices: "The values to choose from",
			regInputDefault: "Default",
			regInputDefaultHint: "A hint only: the project own default; nothing is sent when left empty.",
			regInputRequired: "Required",
			regType_text: "text",
			regType_int: "integer",
			regType_number: "number",
			regType_choice: "one of a list",
			regType_flag: "switch",
			regType_file: "a file on this machine",
			regChannel_argv: "command line",
			regChannel_stdin: "standard input",
			regChannel_file: "written to a file",
			regOutputs: "Where it writes",
			regOutputsWhere: "Where the results go",
			regOutputsRun: "The folder the service prepares for each run",
			regOutputsOwn: "The project decides",
			regOutFlag: "The flag that hands over the results folder",
			regOutFlagHint: "Leave it empty and the entry is not told.",
			regOutputsRoot: "Where the results go",
			regOutputsRootHint: "A full path, or one that starts with a placeholder such as ${root} or ${run_id}.",
			regSuccess: "What counts as a success",
			regSuccessCode: "Exit code",
			regSuccessFiles: "Result files that must exist",
			regSuccessHint: "Relative to the results folder, one per line, wildcards allowed. Exit code 0 alone is not a successful experiment.",
			regAdvanced: "Dependencies, the credential and the metrics (optional)",
			regCredential: "The credential the entry reads itself",
			regCredentialNone: "None",
			regCredentialEnv: "Environment variable",
			regCredentialFile: "File",
			regCredentialLabel: "Name shown for it",
			regCredentialNameEnv: "Variable",
			regCredentialNameFile: "File path",
			regCredentialHint: "Only the name or the path, never what it holds.",
			regModules: "Python modules that must import",
			regModulesHint: "Separated by commas.",
			regEnvs: "Environment variables that must be set",
			regMetrics: "Metrics read from the result files",
			regAddMetric: "+ Add a metric",
			regRemoveMetric: "Remove this metric",
			regMetricN: "Metric {n}",
			regMetricId: "Metric id",
			regMetricLabel: "Name shown",
			regMetricDirection: "Direction",
			regDirectionMax: "higher is better",
			regDirectionMin: "lower is better",
			regMetricUnit: "Unit",
			regMetricFile: "Result file",
			regMetricPointer: "JSON pointer",
			regMetricPointerHint: "Relative to the results folder; a segment may be * to match many.",
			regMetricAggregate: "What is taken of several values",
			regAggNone: "the mean",
			regAgg_max: "the largest",
			regAgg_min: "the smallest",
			regAgg_mean: "the mean",
			regAgg_each: "each value on its own",
			regv_inputs: "Only one input may be the standard input.",
			regv_outFlag: "The flag for the results folder has no spaces and is not the id of an input (out): give that input another id.",
			regv_promptInput: "Choose the input that carries the problem text.",
			regv_outputsRoot: "The results go to a full path, or to one that starts with a placeholder such as ${root} or ${run_id}.",
			regv_successCode: "The exit code is a whole number.",
			regv_successFiles: "Write each result file relative to the results folder, or as a wildcard, without ...",
			regv_metrics: "Each metric needs an id that is valid and used once (a lower-case letter first), and the result file it is read from.",
			regv_credentialName: "An environment variable has letters, digits and _ only; a file credential is a full path.",
			regv_envs: "Environment variables have letters, digits and _ only, separated by commas.",
			regv_id: "An input id starts with a lower-case letter, may hold digits and _, and is used once.",
			regv_channel: "A file path and a switch can only go on the command line.",
			regv_flag: "Write the flag that comes before the value (such as --prompt); one item has no spaces.",
			regv_choices: "List the values to choose from, one per line.",
			regv_target: "Write the file it goes to (relative to the working folder, such as notes/problem.md).",
			regCheck: "Check on this machine",
			regRecheck: "Check again",
			regChecking: "Reading the files on {name} and computing their digests…",
			regServiceProblems: "The check on this machine found {n} thing(s) to change:",
			regGoToStep: "Back to step {n}",
			regExisting: "{origin} already has an entry of this id: {title} ({file}). Saving writes over it.",
			regOrigin_builtin: "The built-in entries",
			regOrigin_user: "The entries of this machine",
			regAgreeToReplace: "To write over the entry that is there, tick the confirmation above first.",
			regWillRun: "The entry that would run",
			regWorkingFolder: "Working folder",
			regCommand: "Command",
			regExplicitInputs: "Explicit inputs",
			regNothingToRun: "(no explicit input: the entry decides everything itself)",
			regFromService: "(provided by the service)",
			regResultsFolder: "Results folder",
			regNoVersion: "no version of its own",
			regSourceFingerprint: "Source fingerprint",
			regFileName: "File",
			regFileSize: "Size",
			regNoFiles: "No file takes part in the version: this entry has no version of its own.",
			regStateOnMachine: "How it stands on this machine",
			regStateNote: "Registering is not held up by what is below; these are seen to before a start.",
			regReadyHere: "It can be started on this machine as it is.",
			regNotReadyHere: "Before a start, {n} thing(s) are still missing:",
			regStale: "The form changed after the last check. It has to be checked again before saving.",
			regCheckFirst: "Let this machine check the registration before it is saved.",
			regSaveIntro: "Saving writes the entry descriptor of “{title}” to {file} and nothing else; the project is not run. The machine then lists its entries again, to see that it knows this one.",
			regSave: "Save the registration (nothing is run)",
			regSaving: "Saving…",
			regSaved: "Registered: {title}",
			regSavedTo: "Saved to {file}",
			regRecognized: "The list of this machine was read again; this is what it says.",
			regNotRecognized: "The list of this machine does not know the entry. The files and reasons it read:",
			regFinish: "Done",
			loadMore: "Load earlier runs",
			readingOlder: "Reading earlier runs…",
			epoch: "epoch {done}/{total}"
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
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives_client.IconGaugeOutlineRegular, { size });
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