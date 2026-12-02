# 版本核对表：DSH 0.2.2-rc.5

M0 的产出。每一项都是从 DeepSeek Harness 桌面版（`app.asar` 内 328 个 `@deepseek-ai/dsh-*` 包全为 0.2.2-rc.5）读出来或实测得到的。升级 DSH 后重跑本表。

读取工具：`node tools/dsh-asar.mjs packages | find | ls | read | grep`。

## 捆绑版本

| 项 | 值 |
|---|---|
| `@deepseek-ai/dsh` 与全部 `dsh-*` | 0.2.2-rc.5 |
| `@deepseek-ai/cordis` | 4.1.0（客户端包的 peer 范围 `~4.1.0`） |
| `@deepseek-ai/schemastery` | 3.19.0 |
| `@deepseek-ai/cordis-plugin-loader` | 1.1.0 |
| `zod` | 4.6.6 |
| React | `^18.2.0`（0.2.3-alpha.2 起才是 19） |
| Node / pnpm | 24.21.0 / 11.28.5（`resources\runtime`） |

## 浏览器模块表（external id）

官方客户端 bundle 里出现的 `require(...)`：

```
react, react/jsx-runtime, react-dom,
@deepseek-ai/cordis,
@deepseek-ai/dsh-client-store,
@deepseek-ai/dsh-client-ui-primitives,
@deepseek-ai/dsh-client-ui-slots
```

是**包根名**，不是 0.2.3 里的 `<package>/client` 子路径。`dsh-client-ui-layout`、`dsh-client-locale`、`dsh-client-ui-sidebar` 不在模块表里，只能通过 cordis 服务（`ctx.layout`、`ctx.locale`、`ctx.slots`）使用。rc.5 没有 `dsh-client-ui-slots` 独立包，但它作为模块存在于 Web 外壳；类型从 npm 的 `@deepseek-ai/dsh-client-ui-slots@0.2.2-rc.5` 获取。

## bundle 格式

```js
window.__ModuleLoader__.load({id:`<包名>`,factory:require=>{var module={exports:{}};var exports=module.exports; ... });
```

启动页的 `__DSH_BOOT__.entries` 为每个插件给出一项，例如 `{"id":"dsh-era","url":"plugins/??dsh-era/client.js&rev=…","inject":[…]}`；单独请求 bundle 必须带页面给出的 `rev`。

## 插槽与服务

| 事实 | 来源 | 实测 |
|---|---|---|
| 全局面板占 root 作用域的 `main` keyed slot；`ctx.layout.selectPanel(id)` | `dsh-client-ui-layout` README 与类型 | 是，`era` 面板可打开 |
| 侧栏入口注册进 `sidebar.panellist`（list，root），选项 `id` / `order` / `label` / `locale` | `dsh-client-ui-sidebar` 的 `contract/slots.d.ts` | 是，入口出现 |
| 客户端服务名：`slots`、`locale`、`layout` | `dsh-client-ui-plugin-manager/src/client/index.ts` | 是 |
| 插槽注册的 `locale` 必须先通过声明合并登记到 `LocaleNamespaceMap` | `tsc` 报错 | 是 |
| `ctx.locale.register(ns, locale, dict)`、`ctx.locale.bind(ns)` | `dsh-client-locale` 类型 | 是 |
| `ctx.webServer.register({ kind, path, handler })` 返回 disposer；重复路径会让整棵插件树启动失败 | `dsh-host-webserver` 类型、参考插件 | 是 |
| `ctx.tools.register(defineTool({...}))`；`presentResult` 在工具定义顶层，`presentationMeta` 在 `output` 里；呈现函数拿不到规范值 | `dsh-tools` 类型 | 编译通过，对话内待验证 |
| 输出 DSL 的必填用属性上的 `required: true` 标记 | `dsh-tools` `schema.d.ts` | 是 |
| 侧栏图标可用 `IconGaugeOutlineRegular` 等（无 `IconGaugeOutline`） | `dsh-client-ui-primitives` 类型 | 是 |

## 本机环境

- 插件通过 `dsh plugin --profile <name> add <目录>` 以 `link:` 方式安装，`lib/` 重新构建后重启 DSH 即生效。
- 本机 `npm` / `pnpm` 被 nvm 拦截（`NVM4305`）；构建统一走 `node tools/dsh-toolchain.mjs <pnpm 参数>`，使用 DSH 自带的 Node 与 pnpm。
- 8765 端口被本机其他程序占用，era-runner 默认端口定为 18765。
- 测试 home：`~/.dsh-era-test`（`DSH_HOME`），与正式环境隔离。

## 遗留

- 插件注册的工具在 agent preset 下是否对模型可见：需要在配置了模型的 profile 里实测。
- `ctx.remote.$mount` 对第三方插件的可用性：v1 不需要（走 webServer 路由）。
