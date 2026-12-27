# Telemono Windows 桌面端 0.8.1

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
