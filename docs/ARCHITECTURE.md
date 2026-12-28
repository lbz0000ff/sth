# Telemono 架构决策 001 · 插件与多端

## 决策 002 · 以 Core 为基础的运行模式

以本节为当前目标，后面的旧版本记录用于追溯。桌面端和服务端使用同一 Core。GUI 是可选交互层，服务器可仅用 CLI 运营。移动端先使用轻量客户端，待测量资源后再决定是否嵌入 Core。Desktop 0.8.1 仍为过渡版本，其本机模式尚未切换到新 Core。

| 边界 | DSH 原有能力与 Telemono 接入点 | 下一步验收 |
| --- | --- | --- |
| 会话 | apps/cli profile 装配，sessionController 负责主会话，driver 只投影事件 | 主 Agent 路由与工作区选择互相独立 |
| 工作区 | workspaceRegistry 管本机真实目录，experimental/environment-ssh 管执行环境 | 验证授权、目标选择、远程执行和双端审计 |
| 插件 | PluginManager 管包，Web 组件沿用原生插槽 | 安装事务、版本冲突回退和缺少客户端时降级 |
| 身份与模型 | DSH credentials 保存授权，模型选择独立 | 配置状态与服务商实际可用性分开验证 |
| 终端持久化 | 当前 IPC 提供 sessionId、事件游标和请求 ID | 以稳定 Core 身份、会话、序号去重。发出、收到及主动补读的历史均落地，写入与游标推进同一事务 |
| 设备 | 当前 SSH 连接和移动配对仅负责传输 | 每个设备按工作区授权、可撤销、双端记录。连接不等于执行授权 |

桌面和未来服务器首次启动选择本机或远端，设置中可切换。切换不删除历史，不把另一台主机的数据自动注入模型。离线先允许查阅和保存草稿，临时 Agent 必须显式启动，恢复后单独决定汇报策略。

上游升级先用独立 checkout 构建 DSH，设置 TELEMONO_DSH 后执行 npm --prefix core run compat。检查版本、构建和提交漂移，再串行测试纯 CLI、协议桥、工作台与移动端。版本不匹配时先审查接口并更新个人插件的兼容声明。通过测试后再调整子模块指针和 testedRevision。不得在活动 profile 上试升级。0.9.0 不改 DSH 内核。

## 决策 003 · 连接、执行与设备身份

0.10 仅在显式指定 SSH 环境后挂载官方工具路由。复用 environment、environment-ssh、tool-environment 及可选 client-ui-environment 的插件入口，不启用扫描全部 SSH 别名的预设。主会话通过本机 CLI 切换，工作台使用原生新会话入口。个人助手不开放模型自行 change_host。已验证独立本地 daemon 中的真实 read、目标缺席后拒绝读取和显式切回。未验证真实 SSH daemon 部署。

### 登录与设备授权

1. DSH Remote Connection 用于可信所有者的浏览器登录。测试覆盖拒绝、审批、重启后恢复、客户端清 Cookie、HTTPS 反向代理下的二维码凭据单次兑换。测试使用独立根目录和回环端口，不开放公网。清 Cookie 不代表服务端吊销。
2. 登录后拥有 owner 权限，包括审批其他浏览器。生产移动端继续使用现有网关，不在其共享上游 Cookie 上叠加原生身份。迁移前需独立透传每个浏览器的身份、隔离所有者功能，验证撤销后 HTTP 与已有 WebSocket 同时失效。未启用真正 Tailscale 入口。
3. 普通设备授权不能直接运行 DSH 远程函数。core/device.mjs 当前只在测试进程间执行固定目录名单查询。受信通道分配对端身份，用户在执行设备本地授予特定操作。设备 ID 只是索引。下一步将认证密钥与设备记录绑定，重连需证明身份。撤销要关闭通道、取消在途操作并作废授权。两端按请求 ID 关联结果，不能把秘密或结果原文写入审计。
4. 真实设备通道尚未实现。允许通用远程执行前需隔离运行环境、限定目录及进程权限，并单独确认高权限操作。桌面 0.8.1 仍使用原连接层。

### 回归入口

从源码仓库运行 npm --prefix core run compat，需要已构建的 DSH、Node、Edge 和 OpenSSL。core/pairing.test.mjs 只使用隔离浏览器上下文，core/qr.test.mjs 使用临时 TLS 代理及测试域名，core/environment.test.mjs 使用上游本地进程提供方。以上用例不向真实设备或模型发消息。

## 早期记录

0.7 更新：同一 Core 已可选择挂载 DSH 客户端运行时。完整桌面与移动端复用其编辑器、授权界面和插件槽，精简桌面保留原协议。参见 [部署边界](PI-UPGRADE.md)。下文为 0.6 时的设计记录。

已交付品牌迁移、清单检查、profile 保留和 v1 双向版本兼容。下面的兼容运行时、设备执行器、离线库、临时 Agent 和创造模式接入均待开发。

## 为什么不能只移植页面

0.6 Core 在 [boot.mjs](../core/boot.mjs) 中生成独立 profile，打包个人插件时去掉客户端导出，禁用 HMR。Windows 树莓派模式只加载本地 HTML。连接目标只有文本和有限的主会话方法。加载一个 client.js 无法补齐注入服务、模块依赖、远程方法和父槽。原 Windows 本机与移动 Web 模式仍有原生 DSH 页面。

选择保留两条客户端路径。常用对话、历史、任务、设备状态通过 Telemono 公共 SDK 提供。依赖 DSH 宿主的工作台、编辑器、插件页面先通过受信任的 DSH 客户端运行时承载，复用原插件源码和插槽。两条路径必须从同一 Core 读写同一个 sessionId。不得以另起一个 Web Host、复制会话或共享可写 DSH_HOME 实现兼容。

下一步先在隔离 profile 中尝试通过官方 bundle 补齐 clientModules、必要的 Typert 服务和浏览器连接，静态资源只开放在受认证的本机通道。核心运行时仍无桌面依赖，兼容功能按需启用。若依赖整套 Web profile 或引入第二个 SessionController，则暂停集成并记录缺失的服务，保留旧模式。兼容页不得拿到 Electron preload、SSH、设备令牌或任意本机执行权限。DSH 同一 JS realm 内的第三方代码属于受信任代码，独立窗口不能消除它对宿主 API 的权限。

## 源码核对

DSH 固定在 da0d984253，版本 0.2.3-alpha.4。路径相对 deepseek-harness/packages。

| 代码 | 观察与决策 |
| --- | --- |
| boot/app-boot/src/profile-plugins.ts 67–110 | dependencies 反映安装，dsh.profile.bundles 反映启用与顺序。Core 仅在首次启动创建清单，之后交给 DSH 管理。保留禁用状态。 |
| boot/app-boot/src/bundle-platform.ts 27–36、boot/plugin-manager/src/index.ts 589、633、1353 | platforms 限制运行 DSH 的主机。直接调用 assertBundlePlatform。树莓派接入 Windows 不会让 Windows 专用包获得 Linux 兼容性。 |
| client/modules/src/index.ts 1–18、src/client/manifest.ts 1–34 | Host 按 Loader 条目构造 __DSH_BOOT__，提供脚本、资源和增量协调。客户端按需实例化工厂，Cordis 管理依赖和释放。不得手工 eval 社区入口。 |
| client/ui-slots/src/client/index.ts、client/connection/src/client/connection.ts | 父槽定义、上下文与组件注册必须一起保留。原生连接负责恢复自己的订阅，Telemono 游标只用于 v1 投影，两个连接不能同时提交同一动作。 |
| extensions/creation-recommendations/src/skill.ts、generated-bundle.ts 10–90、index.ts 331–370 | 先查已装目录，生成包校验包名、纯 YAML、仅 insert、自有唯一行、导出产物和链接边界。安装由 pluginManager.installBundle 持有，重载后根据 listBundles 对账。结构校验不能证明代码无害。 |

DSH-Go 固定在 [f3875f2](https://github.com/xian-Prototype/DSH-Go/tree/f3875f2dc8dfacd9af4ef0c994fdc42562cf9d57)，仅静态阅读。

- [本地安装器](https://github.com/xian-Prototype/DSH-Go/blob/f3875f2dc8dfacd9af4ef0c994fdc42562cf9d57/app/android/app/src/main/kotlin/io/github/ccch1mneyyy/dsh_app/runtime/RuntimeInstaller.kt#L160-L190) 把 rootfs 解到 staging，切换时保住用户 home。Telemono 手机默认只装远程客户端。未来的本地运行时由用户选装，预检下载、解压和回退所需峰值空间，空间不足仍可远程使用。
- [SSH](https://github.com/xian-Prototype/DSH-Go/blob/f3875f2dc8dfacd9af4ef0c994fdc42562cf9d57/app/lib/remote/ssh/ssh_transport.dart#L283) 使用转发通道，[中继后端](https://github.com/xian-Prototype/DSH-Go/blob/f3875f2dc8dfacd9af4ef0c994fdc42562cf9d57/app/lib/remote/relay/dsh_remote_backend.dart#L172-L196) 按客户端合并并发探测。移动端应复用 sessionLink，前台恢复时先校验授权、重新协商、再补齐游标。心跳不能证明模型可用。
- [Flutter 插槽规划器](https://github.com/xian-Prototype/DSH-Go/blob/f3875f2dc8dfacd9af4ef0c994fdc42562cf9d57/app/lib/plugins/seams/seat_planner.dart#L106-L162) 按包与 cell 去重，保留顺序，按覆盖设置、原生适配、局部 Web、完整 Web、隐藏选择展示。Cordis 列表只覆盖部分交互。Telemono 同一贡献只展示一次，缺少 Web 宿主时在扩展管理中显示原因，不给用户一个空白入口。
- [文件示例](https://github.com/xian-Prototype/DSH-Go/blob/f3875f2dc8dfacd9af4ef0c994fdc42562cf9d57/examples/plugins/dsh-go-example-files/package.json) 用 dshGo 声明面板和 files 能力。原生功能受组件生命周期约束。识别声明不会自动授予文件访问，也不能直接渲染 Flutter 组件。

## 兼容性检查

运行 node plugins/inventory.mjs [DSH-Go仓库目录]。在上述提交下按 packages/*/*/package.json 读取 435 份清单。290 份未直接声明 bundle 或 Web 入口，106 份仅有 Web 入口，31 份直接声明 bundle 且没有 Web 入口，7 份两者都有，1 份 dsh-cua-bundle 被 Linux 平台检查拒绝。8 份 DSH-Go examples/plugins 清单中有 7 份声明 dshGo。这些是包声明数，不能推算社区插件兼容率。一个 bundle 可以加载其他包的客户端。

    telemono inspect /path/to/package.json linux win32

前一个平台是主机，后一个是设备。只读 JSON，运行受信 DSH 检查函数，不导入目标包。review 只表示通过平台初筛，no-bundle 可能是依赖包。仍须通过版本、原生架构、Cordis 注入、安装与真实渲染测试。ui=none 只表示未声明 DSH client。设备输出只描述声明，无法执行。示例为 package.json 可选字段。

    "telemono": {
      "version": 1,
      "devices": ["win32"],
      "capabilities": ["files.read"]
    }

已有 dsh.bundle、dsh.client、engines.dsh、dshGo 保持原意。缺少扩展字段时设备权限为空。未知字段、版本和空列表拒绝推断。混合插件分离主机 bundle 与设备适配器，设备端只接受已安装并明确授权的处理器。绝不从清单下载执行任意脚本。

## 下一阶段接口与验收

1. **先验证兼容运行时**。在同一空白 Core 中从 CLI 和桌面互发两轮，断开后重连核对主会话与顺序。用个人插件的 personal-agent.space.item 和 personal-agent.space.page 挂载、卸载、重载外部测试页面，验证正文、三种布局、阅读位置与监听器清理。再接入 Markdown、附件、审批和工作台。无交互审批通道时保持拒绝，禁止自动同意。
2. **插件安装与创造**。用户确认来源和版本，检查平台与依赖，临时 profile 构建并跑冒烟测试，展示主机与设备权限差异。确认后由 DSH 管理安装和启用，记录版本、摘要、profile 快照及结果。重载先查安装事实，失败恢复旧版本和顺序。第三方包和模型生成包遵守同一信任规则。不得把宿主插件当成沙箱。
3. **设备协议**。在版本协商后增加独立的设备能力通道。现有 v1 只处理客户端请求和服务端通知，不接收执行指令。新请求必须绑定已配对设备、主会话、插件版本、操作 ID、参数摘要及期限。设备按本地策略确认，先写审计再执行。重复 ID 返回已有结果，参数冲突拒绝，执行中失联标为结果未知，禁止盲重试。撤销授权即阻断新调用，设备离线不得转投其他机器。
4. **双端记录**。Core 保留主会话和操作回执。设备 SQLite 按主机身份、会话、事件 seq 去重，事件落盘与游标推进同事务。操作表独立记录请求、审批、开始、结束、失败、同步状态。凭据放系统密钥库，日志不收集密钥或默认保存完整工具输出。历史同步与操作审计使用不同游标。
5. **临时 Agent**。断线先只读缓存、保留草稿。用户主动选择后从快照创建本地独立 profile 和分支，记录父会话与分叉游标。禁止自动接管主任务、继承远程执行授权或自动回放。恢复连接后标记待处理，本阶段不定义合并及汇报。

## P2 现状

同一 Core 的多端更新复用 DSH 的订阅、重连和历史分页。完整端按实际加载的消息落地，精简桌面端同时记录已确认的半开事件区间，重连后补齐区间之间的缺口。两者都不以最大序号推断更早页面已经保存。新版远程桌面使用 Core 数据目录的设备 ID、会话 ID 和事件序号去重。旧版与本地个人 Web 服务保留原有标签，移动端按站点分库，库内按 Core 派生标识与会话 ID 分组。未读会话全量下载、附件原件、离线分支合并与操作审计同步不在此次实现中。
