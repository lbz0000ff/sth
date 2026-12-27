# Telemono 0.7 · 树莓派切换指南

适用于现有 ~/pa 布局。这里的切换会停止旧独立 Core，必须另选无任务的维护窗口。旧 liusheng-host.service 与原 Web 会话不参与切换。0.7 不复制模型密钥。确认处于可信设备，完整工作台权限高于精简接口。

## 先检查

1. 确认当前主机仍有原 DSH checkout、Node 24 和 apps/web/dist/index.html。确认 4383、Windows 14381 及选用的 8444 或 8443 无冲突。
2. 在私有终端核对旧 project8443-core status、tasks 及当前主会话。不要复制输出到工单。确认没有生成中对话、进行中的任务、待决授权和临近提醒。若已有 telemono-core 目录或 telemono 单元，先检查版本，不覆盖。
3. 上传 core/out/telemono-core-0.11.0.tgz 到仅本人可读的临时目录，校验 SHA-256。压缩包依赖原 checkout。停旧 Core 后离线备份 ~/.project8443，保留符号链接和权限。先验证备份，再继续。

## 切换独立 Core

在私有 SSH 终端操作。下列步骤假设 ~/.project8443 为原独立数据目录，当前目录有已校验压缩包。不要将指向其他运行实例的目录传给 TELEMONO_HOME。模板仍默认纯 IPC，单独的 drop-in 启用完整 UI。用启动命令测试通过前不要启用开机自启。

    set -eu
    umask 077
    dir="$HOME/pa/.runtime/telemono-core"
    test -d "$HOME/.project8443"
    test ! -e "$dir"
    test ! -e "$HOME/.local/bin/telemono"
    test ! -e "$HOME/.config/systemd/user/telemono.service"
    test ! -e "$HOME/.config/systemd/user/telemono.service.d"
    if systemctl --user is-active --quiet project8443-core.service; then echo '旧 Core 仍活跃，未切换'; exit 1; fi
    mkdir "$dir"
    tar -xzf telemono-core-0.11.0.tgz -C "$dir"
    install -Dm755 "$dir/core/telemono" "$HOME/.local/bin/telemono"
    install -Dm644 "$dir/core/telemono.service" "$HOME/.config/systemd/user/telemono.service"
    mkdir "$HOME/.config/systemd/user/telemono.service.d"
    printf '%s\n' '[Service]' 'Environment=TELEMONO_HOME=%h/.project8443' 'ExecStart=' 'ExecStart=%h/pa/.runtime/node/bin/node core/index.mjs serve --ui 4383' > "$HOME/.config/systemd/user/telemono.service.d/ui.conf"
    systemctl --user daemon-reload
    systemctl --user start telemono.service

等待初始化完成，用 ~/.local/bin/telemono status 核对 web 为 true、主会话 ID 未变。确认当前账号没有覆盖 TELEMONO_HOME 的环境变量。测试桌面托盘切换到树莓派完整界面，核对已有对话和工作区。手机通过 Connect-LAN.cmd 和 LAN 包配对，或通过 Connect-Core.cmd 使用 Tailscale。请勿把回环端口直接暴露到网络。

## 回退

先关闭移动配对终端与客户端，核对新任务，停止 telemono.service。若已启用自启先禁用。保留新数据副本，确认切换后产生的数据已单独留存，再按备份恢复旧目录。将新二进制目录移到其他版本名以免精简客户端优先选择新桥。确认没有其他写进程，再启动 project8443-core.service，并将桌面切回精简模式。旧版会重建自身 profile，不能直接覆盖新配置。
