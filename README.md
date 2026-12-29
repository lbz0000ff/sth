# Telemono

一条长期主会话，多台设备。助手名称由用户配置，产品标识和协议与个人设置分离。

| 入口 | 本版已实现 | 使用说明 |
| --- | --- | --- |
| telemono-core 0.12.0 | 纯 CLI 与可选工作台，显式 SSH 执行环境和工具目标选择 | [Core](core/README.md) |
| telemono-desktop 0.10.1 | 本机历史与多关键词检索、首次选择工作空间、Ctrl+, 连接设置、SSH 主机诊断、Windows 本机工作台 | [桌面端](desktop/README.md) |
| Telemono Android 0.3.1 / iPad PWA | Core 完整界面或旧 Web Host，Android 可用专用局域网包 | [移动端](mobile/README.md) |

[架构与插件兼容决策](docs/ARCHITECTURE.md) · [端到端协议 v1](protocol/README.md)

[树莓派切换与回退指南](docs/PI-UPGRADE.md)

## 升级边界

- Windows 解压 desktop/out/telemono-desktop-0.10.0-win-x64.zip，退出旧托盘后运行 runtime/Telemono.exe。Install.cmd 可另装到当前用户 Programs/Telemono，不覆盖旧安装。先取消旧版自启。旧版有 host.json 或 window.json 时沿用其用户目录，否则使用 Telemono。设置主机为 Windows 本机需安装版、Node 和个人配置。切换主机前保存草稿。
- Android 用同一测试签名和 local.liusheng.mobile 应用 ID 升级，保留原应用数据。PWA 保留 /ls/ 路径、站点存储键和配对逻辑。正式商店发行前另行确定签名及可控域名下的 ID。不要把测试签名当成发布签名。
- 现有树莓派仍运行 project8443-core.service 和独立的 liusheng-host.service。原命令 ~/.local/bin/project8443-core status 查询独立 Core。新版默认通过 lbzpi@lbzpi 连接，以 lbzpi 校验 SSH 主机密钥，优先检查 ~/pa/.runtime/telemono-core 的桥文件，缺文件时使用旧路径。SSH 失败不会切换主机。不要在现役主机提前放置半套新文件。
- 新部署用 telemono.service 和 telemono CLI。迁移前先确认无任务、停止原独立 Core、私下备份数据并验证恢复，随后完整解压到新目录，显式设置相同 TELEMONO_HOME，核对主会话及插件清单后再启用。旧 Web Host 单独维护。回退前先停新服务，恢复兼容的备份和旧命令。禁止两个进程同时写同一目录。
- 不自动迁移模型授权、历史、插件或系统服务。产品更名不更改既有 IPC 地址、个人插件包名、slot 名、任务 ID 或会话 ID。

## 开发

从仓库根目录运行，依赖已构建的 deepseek-harness 子模块和 Node 24。构建输出均在各自 out 下，不含个人配置。

    node core/index.mjs inspect personal-agent-bundle/package.json linux win32
    node --test plugins/inspect.test.mjs
    node core/test.mjs
    node protocol/test.mjs
    node desktop/test-core.mjs
    node personal-agent-bundle/tests/isolated.mjs desktop
    node personal-agent-bundle/tests/isolated.mjs mobile-gateway

TELEMONO_ELECTRON 指向解压后的 Telemono.exe。隔离用例依次执行，测试模型只在临时目录运行。真实主会话仅做只读核验。
