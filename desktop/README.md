# Telemono Windows 桌面端 0.10.0

首次使用可选这台电脑的完整工作台或填写远程 SSH 用户名与主机。未安装本机配置的便携版只支持远程。Ctrl+, 或托盘“连接设置”随时可用，精简会话和连接等待页也有入口。远程检测只读 Core status，工作台关闭时无法选择完整模式。模型标识不代表凭据有效。主机需要相同的 Telemono CLI 与部署布局，SSH 使用系统已知主机及密钥。不同 SSH 目标隔离浏览器存储。切换前保存草稿。

[安装与主机选择](../README.md) · [客户端协议](../protocol/README.md)

托盘 → 切换主机 → 树莓派 · 完整界面需要 Core 0.7 以 --ui 启动，安装 ~/.local/bin/telemono，并保留本机回环端口 14381。复用 DSH 工作台、输入框与插件。SSH 中断时保留页面，重新连接同一主机。树莓派精简模式兼容旧版独立 Core，支持主会话文本、历史分页、搜索、任务和提醒摘要、后台通知与断线补齐。尚无附件、工具授权、逐字流式输出或完整工作台。Windows 本机模式保留原 Web 界面。下方为旧版本记录。
## Windows 桌面端 0.2.0

[安装包](out/LiuSheng-0.2.0-win-x64.zip) 面向已配好个人实例和 Node 的 Windows x64 电脑。完整解压后双击 Install.cmd，安装到当前用户目录，然后从开始菜单打开 LiuSheng。未签名。默认读取 E:\something\.personal-agent.local.json，其他位置可运行 `./install.ps1 -ConfigPath <配置路径>`。安装器只记录配置文件和 Node 的路径，不搬迁 DSH、工作区或凭据。

关闭窗口保留托盘。单击托盘或 Ctrl+Alt+L 唤起，快捷键被占用时使用托盘。右键可选登录时后台启动。退出桌面端会停止监控并保留 DSH。卸载前先取消自启并退出桌面端，再移除 %LOCALAPPDATA%\Programs\LiuSheng 和开始菜单 LiuSheng 快捷方式。

仅支持 127.0.0.1 且未配置 publicUrl。接入时核对监听 PID 与个人目录记录，复用 restart.ps1 启动的实例。端口占用且 PID 不匹配时拒绝接入。服务退出后尝试重新启动，进程仍在但无响应时不会强杀。此版本使用登录用户的托盘进程监控，未注册 Windows 系统服务。后台任务通知依赖聊天页出现任务更新提示，停留在功能页、提示已收起或界面尚未加载时可能漏报。通知不包含任务正文。

### 开发

在 desktop 下 npm install，运行 ./build.ps1，或传入 -Electron 指定同版本的干净 Electron dist 目录。每次构建保留独立暂存目录，同名 zip 存在时另存到 out 下唯一文件名。构建只复制 Electron 运行时、桌面端白名单文件和配置解析器。开发时运行 node --test service.test.mjs。在项目根目录运行 node personal-agent-bundle/tests/isolated.mjs desktop，环境变量 LIUSHENG_ELECTRON 可指定解压后的 LiuSheng.exe。测试使用临时个人目录和隐藏窗口，禁用托盘、快捷键和通知。

### 0.2.0 桌面操作

- Ctrl+Shift+T 或托盘菜单切换置顶。Ctrl 加号、减号调整缩放（70% 到 160%），Ctrl+0 恢复。正常退出会记住窗口大小和缩放。
- 折叠侧栏时悬停或键盘聚焦可查看入口名称。右键选中文本可复制，编辑区可撤销、重做、剪切和粘贴。
- 仅桌面端加载 window.css。启动页随系统明暗变化，加载失败保留 DSH 报告。关闭后启用 Chromium 后台节流，通知监听范围限制在导航区域。
- 已连接时每 5 秒检查进程存活，每 60 秒复核端口所有者和启动记录。首次连接、进程退出和渲染进程崩溃时重新验证。服务完全停止后仍由桌面端拉起，不会强杀卡住的进程。
- 升级时请先关掉自启并从托盘退出旧桌面端，再将原安装目录改名备份后安装。安装脚本不会覆盖已有目录。个人 DSH 服务可继续运行。

两种树莓派模式均默认连接 lbzpi。仅在单次测试进程中显式设置 TELEMONO_TEST_LAN_IP 才会先试指定 IPv4，失败后回到主机名。两个入口强制比对 lbzpi 原有主机密钥，不自动接受新密钥。已连接时不为切换路由打断任务。托盘区分局域网与主机名；后者实际路径由操作系统解析。小型路由回归用 node --test desktop/routes.test.mjs。

Telemono 同名版本可退出托盘后运行 Install.cmd 更新。安装器在同一父目录暂存文件，确认目标身份与关键文件后将旧版改名为 Telemono-previous-随机编号，保留原 config 路径，再切换新目录。需回退时先退出程序，将当前目录改名保存，把备份目录改回 Telemono。旧的 LiuSheng 和 project8443 目录不自动处理。解压包内 ./install.ps1 -IsolatedTest 只会在新临时目录模拟升级。

## 一次性共享目录清单

连接支持设备标识与共享的远程 Core 0.12 后，在 Ctrl+, 连接设置中点「共享目录清单…」。选择一个文件夹，确认接收主机和隐私提示后，在主对话中让助手列出共享清单。只允许一次，最多 20 秒，最多 100 个文件或子目录名称。路径和文件内容留在本机，文件名可能交给模型服务。任何有权访问同一主会话的用户都可在授权窗口内触发这次读取。点击「撤销共享」或关闭设置可停止等待，已传送的名称无法撤回。

成功后设置页显示请求号，本机用户数据的 terminal/device/audit.jsonl 和 Core 的 device/audit.jsonl 可按请求号核对。接收端须已安装 ~/.local/bin/telemono，复用 SSH 主机密钥校验，实际目标必须匹配当前连接的 Core ID。运行 node desktop/test-core.mjs --share 可用临时目录和隐藏窗口验证授权、撤销、再次授权及回执，不弹出系统选择框。

## 本机历史

按 Ctrl+, 打开设置，选择「本机历史」。按主机与会话选取记录，可搜索文字、翻看更早消息。切换主机或断网不删除旧记录，也不把旧内容传给新主机。沿用同一 Windows 用户和应用数据目录。SQLite 文件 history.sqlite 默认持续保留，消息正文使用 AES-256-GCM，数据密钥由 Electron safeStorage 保护。主机、会话、序号、角色和时间等元数据未加密。

完整工作台需要主机加载 Core 0.11 随附的个人插件客户端（本机模式也须更新插件）。精简模式直接记录协议历史页。旧版未经过新版客户端的消息需要重新加载，搜索结果摘要不等于加载原消息。新版 Core 以数据目录中的设备 ID 区分主机，同一 Core 的不同 SSH 别名共享会话分组，显示最近的地址和 ID 前缀。旧版无 ID 的记录继续按地址独立保留，不猜测合并。克隆数据目录会复制 ID，请勿让两个克隆同时运行。重连发现身份变化时请核对服务器后重开客户端。

### 三端接续回归

Windows 在仓库根目录运行 node core/mobile.test.mjs --handoff，或 npm --prefix core run compat -- --handoff。默认用 desktop 内安装的 Electron。外部开发运行时用 TELEMONO_ELECTRON_DEV 指定 electron.exe，已打包版本用 TELEMONO_ELECTRON 指定当前代码构建出的 Telemono.exe。TELEMONO_DSH 可指定独立上游目录。

隔离的手机浏览器发送首条消息并断网，隐藏的 Windows 精简窗口读取上文并回复，再打开本机历史检查这两轮的顺序。独立平板浏览器接收回复，手机恢复后检查两端主会话、去重、离线重开和撤销配对。使用本机协议桥和模拟模型，不经过真实 SSH、蜂窝网络或 iPadOS。
