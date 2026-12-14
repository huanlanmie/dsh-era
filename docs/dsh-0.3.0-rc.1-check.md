# 版本核对表：DSH 0.3.0-rc.1

每一项都是从 DeepSeek Harness 桌面版 0.3.0-rc.1（`app.asar` 内 382 个 `@deepseek-ai/dsh*` 包全为 0.3.0-rc.1）读出来、在类型检查与测试里跑过，或在桌面版里实测得到的。升级 DSH 后重跑本表。

插件只声明支持 `>=0.3.0-rc.1 <0.4.0-0`。上一版（0.2.2-rc.5）的核对表已随本次适配替换：0.2.x 不再受支持。

读取工具：`node tools/dsh-asar.mjs packages | find | ls | read | grep`。官方升级指南在包内：`dsh/node_modules/@deepseek-ai/dsh/docs/upgrade-guide/<版本>/<条目>/guide.md`。

## 捆绑版本

| 项 | 值 |
|---|---|
| `@deepseek-ai/dsh` 与全部 `dsh-*` | 0.3.0-rc.1（382 个） |
| `@deepseek-ai/cordis` | 4.2.0（peer 范围 `~4.2.0`） |
| `@deepseek-ai/schemastery` | 3.20.0 |
| `@deepseek-ai/cordis-plugin-loader` | 1.2.0 |
| React | 19.3：Web 与 Desktop 外壳经模块表提供（0.2.3-alpha.2 之前是 18.3）；peer `^19.3.1`，类型 `~19.3` |
| Node / pnpm | 24.22.3 / 11.28.5（安装目录下的 `resources\runtime\versions.json`） |

## 相对 0.2.2-rc.5，影响到本插件的变更

| 变更 | 官方指南（`upgrade-guide/` 下） | 本插件的处理 |
|---|---|---|
| 客户端包改经 `<package>/client` 子路径引用（推荐写法；旧的包根写法目前仍返回同一份导出） | `v0.2.3-alpha.2/client-packages-dynamic-plugins` | 源码改为 `@deepseek-ai/dsh-client-ui-primitives/client`、`@deepseek-ai/dsh-client-ui-slots/client`；`CLIENT_EXTERNALS` 同步 |
| 外壳改用 React 19（`ReactDOM.render`、字符串 ref、函数组件的 `defaultProps`/`propTypes`、无参 `useRef()`、全局 `JSX` 已移除） | `v0.2.3-alpha.2/react-19-client-runtime` | peer 与类型升到 19；本插件没有用到已移除的 API，四个页签在桌面版里渲染正常 |
| 工具执行器改为「根注册表」：`register(tool, { when })`、`resolve()`、`definitions()`、`schemas()` 已移除；`ctx.tools.get()/getAll()` 读的是所选根的条目，作用域里的注册经 `setRoot(registry)` 交给根 | `v0.2.3-alpha.2/tool-registry-roots` | `ctx.tools.register(tool)` 的写法不变。集成测试改为先挂一个最小的根注册表再 `getAll()`。每个工具声明 `host: 'independent'` |
| 工具声明自己在哪台机器上运行：省略表示只在本地主机可用，指向别的执行主机的调用以 `HOST_UNSUPPORTED` 失败 | `@deepseek-ai/dsh-tools` 的 `ToolDefinition.host` 注释 | 五个工具都读插件选定的 ERA 目标（自己决定读哪台机器），所以声明 `'independent'`：任何执行主机选择下都可调用 |
| 插件兼容性只按插件自己的 `engines.dsh` 与当前运行版本比较 | `dsh-app-boot` 的 `plugin-compatibility` | 范围改为 `>=0.3.0-rc.1 <0.4.0-0`。范围外的插件显示「已安装，与当前 dsh 不兼容」；改好范围后卡片显示「已安装，重启后生效」，要用应用自己的「重启后生效」按钮，卡片上的启用开关对这类插件不起作用 |

## 浏览器模块表（external id）

官方客户端 bundle 里出现的 `require(...)`：

```
react, react/jsx-runtime, react-dom, react-dom/client,
@deepseek-ai/cordis,
@deepseek-ai/dsh-client-store,
@deepseek-ai/dsh-client-ui-primitives/client,
@deepseek-ai/dsh-client-ui-slots/client
```

自 0.2.3 起是 `<package>/client` 子路径，不再是包根名。`dsh-client-ui-layout`、`dsh-client-locale`、`dsh-client-ui-sidebar` 不在模块表里，只能通过 cordis 服务（`ctx.layout`、`ctx.locale`、`ctx.slots`）使用。

## bundle 格式

```js
window.__ModuleLoader__.load({id:`<包名>`,factory:require=>{var module={exports:{}};var exports=module.exports; ... });
```

与 0.2.2-rc.5 相同，按这个格式构建的 `plugin/lib/client.js` 在 0.3.0-rc.1 的桌面版里照常加载。

## 插槽与服务

| 事实 | 来源 | 实测（0.3.0-rc.1） |
|---|---|---|
| 全局面板占 root 作用域的 `main` keyed slot；`ctx.layout.selectPanel(id)` | `dsh-client-ui-layout` README 与类型 | 是，`era` 面板可打开 |
| 侧栏入口注册进 `sidebar.panellist`（list，root），选项 `id` / `order` / `label` / `locale` | `dsh-client-ui-sidebar` 的 `contract/slots.d.ts` | 是，入口出现 |
| 客户端服务名：`slots`、`locale`、`layout` | `dsh-client-ui-plugin-manager` 的客户端入口 | 是 |
| 插槽注册的 `locale` 必须先通过声明合并登记到 `LocaleNamespaceMap` | `tsc` 报错 | 是 |
| `ctx.locale.register(ns, locale, dict)`、`ctx.locale.bind(ns)` | `dsh-client-locale` 类型 | 是 |
| `ctx.webServer.register({ kind, path, handler })` 返回 disposer；重复路径会让整棵插件树启动失败 | `dsh-host-webserver` 类型、参考插件 | 是，看板的 `/era/api/<方法>` 都有应答 |
| `ctx.tools.register(defineTool({...}))`；`presentResult` 在工具定义顶层，`presentationMeta` 在 `output` 里；呈现函数拿不到规范值 | `dsh-tools` 类型 | 注册、参数校验、输出校验与渲染经真实的 `ToolsService` 通过（`test/tools.integration.test.ts`） |
| 输出 DSL 的必填用属性上的 `required: true` 标记 | `dsh-tools` `schema.d.ts` | 是 |
| 侧栏图标可用 `IconGaugeOutlineRegular` 等（无 `IconGaugeOutline`） | `dsh-client-ui-primitives` 类型 | 是 |

## 本机环境

- 插件通过 `dsh plugin --profile <name> add <目录>` 以 `link:` 方式安装，`lib/` 重新构建后重启 DSH 即生效。
- 本机 `npm` / `pnpm` 被 nvm 拦截（`NVM4305`）；构建统一走 `node tools/dsh-toolchain.mjs <pnpm 参数>`，使用 DSH 自带的 Node 与 pnpm。
- pnpm 11 默认不安装发布未满一定时间的包；`plugin/pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude` 列出本插件锁定的 `@deepseek-ai/*` 包，否则刚发布的 DSH 版本装不上。
- 8765 端口被本机其他程序占用，era-runner 默认端口定为 18765。
- 测试 home：`~/.dsh-era-test`（`DSH_HOME`），与正式环境隔离。

## 遗留

- 插件注册的工具在 agent preset 下是否对模型可见：需要在配置了模型的 profile 里实测。
- `ctx.remote.$mount` 对第三方插件的可用性：v1 不需要（走 webServer 路由）。
