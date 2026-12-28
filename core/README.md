# Telemono Core 0.11.0

## 运行边界

telemono serve --ui 4383 可在同一进程启用回环 Web 服务，供桌面 SSH 和移动配对网关使用。纯 CLI 模式仍是默认值。它通过 DSH CLI 的自定义 telemono profile（升级时沿用已有 project8443 profile） 启动，默认不挂载 dsh-web-app、网页静态资源、浏览器连接插件或 HTTP 服务。依赖已经构建的 DSH 0.2.3-alpha.4 checkout、Node 24.22.3 和该 checkout 的工作区依赖。发布包不是内含整个 DSH 的单文件可执行程序。

当前树莓派路径为 ~/pa/.runtime/project8443-core，数据在 ~/.project8443，用户单元为 project8443-core.service。原有 project8443 status / mobile / desktop 管理的是旧 Web 服务。现役独立主机仍用 project8443-core 命令。下列命令供新版安装，脚本 core/telemono 需赋予执行权限并放入 ~/.local/bin。新部署解压到 ~/pa/.runtime/telemono-core，安装 core/telemono.service 前先阅读迁移说明。绝对不要让两个进程共同写入一个 DSH_HOME。

    ~/.local/bin/telemono status
    ~/.local/bin/telemono chat
    ~/.local/bin/telemono history
    ~/.local/bin/telemono tasks
    ~/.local/bin/telemono search 关键词
    ~/.local/bin/telemono model PROVIDER MODEL
    systemctl --user status telemono.service

chat 每行一条，/exit 退出客户端；prompt TEXT 只等接收回执。敏感内容优先通过 chat 输入，避免 shell 历史。Core 没有内置密钥，使用 DSH 的独立数据根下的 home 目录 或其支持的服务环境。模型选择不会自动授权。模型请求可能向外部服务发送上下文。未配置模型时只使用 status、history、tasks 等本地操作。

## 无界面问答与授权

在运行 serve 的同一用户下使用 telemono run "问题" 等待主会话完成，失败或超时退出码非零。run 的参数可能出现在进程列表和 shell 历史中，私密问题请使用 chat。两种方式都使用现有主会话，可能共享同一轮回复。超时不重发。

telemono key status 只返回 DSH 识别的 DEEPSEEK_API_KEY 配置状态，不能证明额度、有效性或其他账号登录状态。telemono key set 仅从非交互标准输入接收一行，覆盖当前 Core 的 DSH 托管 DeepSeek API Key。请用本机密码管理器的安全输出管道，不要把密钥写进参数或脚本。托管存储沿用 DSH 的本地文件权限，未增加加密。命令仅开放给本地 IPC，不在远程会话桥暴露。

## 工作区和上游适配

- telemono doctor [--ui] 在不启动服务的情况下检查构建、版本、Git 提交和已跟踪文件变更。完整仓库运行 npm --prefix core run compat 可执行串行兼容测试，发行压缩包使用 node core/test.mjs。requiresRegression 表示需要重跑兼容测试，不能仅靠版本字符串判断。
- telemono workspace list 列出 DSH 工作区和主会话归属。telemono workspace add DIRECTORY 注册已存在的目录，不改变主会话工作路径或授予写权限。
- telemono workspace environments 读取 DSH environments 服务的公开元数据。未装配时 available 为 false。telemono serve --ssh build-box --ssh lab-box 可按次挂载上游实验性 environment 和 environment-ssh，别名来自本机 OpenSSH 配置。只注册，不自动执行。目标首次实际执行可能由 DSH 安装 daemon 和 ripgrep。未装配 change_host 的个人预设不会自动切换执行位置，注册不等于远程命令已验证。
- telemono target 查看主会话的执行位置。telemono target ssh-build-box /absolute/path 通过 DSH 检查目标目录后切换，telemono target local 显式返回本机。只允许本地管理命令选择，不向模型开放 change_host。切换时先等任务结束。首次启用 --ssh 后保留路由组件，即使重启未传原别名也不会把上次选择的目标静默改成本机。
- --ui 与 --ssh 一起启动时，工作台的新会话提供 DSH 原生环境选择器。只有支持执行环境的工具会随目标变化，文件树、交互终端和 diff 仍指向原工作区。不要把 SSH 环境当作受限文件共享，首次调用可能在目标机器安装 DSH daemon，只有可信主机和可信 owner 可以使用。
- telemono plugin list 读取 DSH PluginManager 的已启用或已安装包，不输出安装源、私有配置及原始错误。telemono plugin enable NAME 或 telemono plugin disable NAME 切换已安装的第三方 bundle。返回 restart-required 时改动已持久化，需安排重启。CLI 不允许关闭基础包、个人助手或 Web 模式包。

## 设备提供方原型

telemono device id 创建或读取当前数据目录的稳定标识。它随数据目录保留，不依赖 IP，不能用于认证。复制数据目录也会复制标识。目录共享仅允许一次列出指定目录的前 100 个名字。审计仅记录设备、操作、关联 ID、时间和结果。调用方必须从已认证的通道取得对端身份。设备通过已知主机密钥的 SSH 主动连接，不开放入站端口或通用代码执行，目录检查不能替代系统沙箱。

在电脑上执行 node core/index.mjs device share USER@HOST DIRECTORY。两端均需新版 Core 代码。电脑需要可用的 SSH 客户端和已验证的非交互登录，远端需安装 ~/.local/bin/telemono 并已启动 Core。授权窗口最长 20 秒，传送前 Ctrl+C 可撤销。主对话中可以说“列一下刚刚共享的文件夹”，有多个设备时明确指定设备 ID。授权期间能访问主会话的用户都能触发一次读取。文件名也可能涉及隐私，会进入模型上下文，可能由配置的外部服务处理。不会传送目录绝对路径、子目录内容或文件正文。传送后无法撤回。两端 device/audit.jsonl 的 requestId 可用于核对。隔离验证使用 node core/device-share.test.mjs，通过本地子进程替代 SSH，未连接真实设备。

## 开发与测试

在仓库根目录运行 node core/index.mjs serve，在第二个终端运行 node core/index.mjs status。可用 TELEMONO_DSH 指定已构建的 checkout，用 TELEMONO_HOME 指定独立私有目录。旧 PROJECT8443_DSH 和 PROJECT8443_HOME 仍可用，优先新变量。默认沿用已有 ~/.project8443，否则使用 ~/.telemono。telemono inspect PATH [host] [device] 在不启动服务的情况下检查插件清单。运行 node core/test.mjs 测试两次启动、去重、游标、查询、CLI 聊天、三个并行 worker 和重复启动拒绝。测试使用临时目录与本地模型适配器。执行 ./core/build.ps1 生成白名单压缩包。包内 tests/fixture.mjs 仅供隔离测试使用。Linux 用户服务模板及启动脚本按当前树莓派目录布局编写。

## 复用决策

| DSH 入口 | 适用范围 | 本次处理 |
| --- | --- | --- |
| apps/cli、dsh-base | profile 装配、Agent、存储、Typert Gateway、子任务 | 直接复用 |
| dsh-headless | 单任务运行后退出 | 不作为常驻宿主 |
| dsh-acp-app | IDE 或其他代理通过 ACP 接入 | 保留既有 personal-agent-acp.mjs，不占用本 Core 会话 |
| dsh-sdk-app | SDK 自有 JSON-RPC 服务和会话生命周期 | 未同时挂载第二个会话入口 |
| dsh-api-session-controller | 创建、恢复、模型选择、消息入队、请求回执 | 直接调用原生方法，使用 requestId 去重 |
| dsh-workspace、dsh-schedule | 工作区、定时器 | 只加载服务端包 |
| personal-agent-bundle | 固定主会话、预设、任务、历史、工具 | 启动时仅装配后端白名单，过滤前端导出 |

dsh-base 默认包含进程级工具。boot.mjs 禁用全局工具，交给 personal 和 personal-worker 预设选择。driver.mjs 提供仅支持空附件集合的 fileUploads 接口，拒绝附件收据，文本内容仍经过 DSH 原生准入。不能处理文件上传、需要图形界面的授权和移动推送。滚动实验默认不开启。

## 协议

本机命令使用 local.mjs 的 request(root, method, params)。Linux 抽象 Unix socket、Windows 命名管道，按数据目录隔离，每次启动生成本机访问密钥。不要把 local.key 或套接字暴露给远程客户端。内部 client.mjs 与 driver.mjs 使用自定义 JSON-RPC 2.0 风格的逐行请求和响应，不是 ACP 或完整 DSH SDK 协议。只向主会话开放有限方法，不提供任意工具调用接口。

- status 返回主会话 ID、事件游标、模型和 Web 状态。
- prompt 接受 text 和可选 UUID requestId。重试相同请求要沿用 ID，不得把同一 ID 用于不同文本。接收回执不表示模型已完成，不能保证外部工具副作用只发生一次。
- history 的 after 是下一次读取的事件偏移，返回 seq 供下次传回。默认最近 512 个事件，有 more 时继续翻页。只投影用户及助手文本与结束状态。
- tasks 返回任务摘要和提醒。search 仅检索普通消息。model 调用 DSH selectModel。
- chat 使用原生请求 ID 匹配用户事件，按回合读取已提交文本。没有 token 级流式渲染。超时不自动重发。

桌面精简模式通过[客户端协议 v1](../protocol/README.md)和 SSH 标准流接入。构建包内 protocol/ 与 core/ 同级，需一并解压。移动网关可接入开启 --ui 的 Core。

## 可选完整界面

telemono serve --ui 4383 在同一个 Core profile 装配 DSH 官方 Web App。仅监听 127.0.0.1，无浏览器自动启动。省略 --ui 继续纯 IPC。切换模式需正常停服后重启，保留主会话与第三方 bundle 顺序。安装前需提供已构建的 DSH Web dist。完整模式引入 DSH Web 的工作台权限，仅用于受信任设备。登录入口只在受本机密钥保护的 IPC 内提供，禁止记录或转发至渲染器。运行 node core/ui.test.mjs 验证双向收发、插件、附件选择器及切回无界面模式。

## 桌面网关

telemono desktop 是受信任 SSH 子进程内部命令。临时授权通过子进程管道交付，禁止手动运行、保存或打印输出。网关随 SSH 标准输入关闭而退出，桌面仅使用本机回环 14381。core/pi-fixture.mjs 只用于 /tmp 中隔离验收，不包含在发行包内。

## P2 终端历史

Core 仍持有权威会话。更新主机工作台客户端后，桌面和已授权的移动网页可以保存 DSH 实际载入的对话文字。精简协议 history 附带事件时间，旧版缺少时间时仍可读取。终端副本不回写主机会话。部署后刷新已打开的客户端页面。

升级前运行 `node core/index.mjs doctor --ui --execution`。它只读检查执行主机包及策略，不连接 SSH。0.4.0-rc.1 已改用按会话授权的 execHostPolicy，旧 allowHostSwitch 配置不再有效。适配完成前保留版本检查，勿直接切换生产目录。

### DSH 0.4.0-rc.1 隔离验证

将 TELEMONO_DSH 指向另行构建的候选源码目录，再运行 npm --prefix core run compat。测试通过 doctor --ui --execution --fixture 检查候选依赖。fixtureOnly 为 true 时仅覆盖临时配置与测试模型，生产启动仍拒绝版本不匹配。请勿手工创建 .telemono-candidate 或复制真实 profile 到测试目录。

候选版使用 exec-host-policy，每个会话只允许一台执行主机。切换前检查目标注册、目录与会话空闲状态。切换失败不会自动回到本机。旧版环境事件无法直接作为新版授权，两个版本的 profile 禁止混用。图形端通过「添加其他机器上的文件夹」选择远程工作区。测试仅在本地替身中验证文件操作，SSH 别名只验证登记和展示。
