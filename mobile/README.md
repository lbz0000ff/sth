# Telemono · 移动端预览版

使用树莓派独立 Core 0.7 时先看[切换指南](../docs/PI-UPGRADE.md)，启用完整界面后选择 Connect-LAN.cmd（Android 局域网专用包）或 Connect-Core.cmd（Tailscale HTTPS）。两种 Android 包沿用同一应用 ID，安装其一即可。

## 旧 Windows Web Host 接入

Windows 保持个人 DSH 服务运行。手机和 iPad 都要登录与这台电脑相同的 Tailscale 账户。设备配对后具备当前助手的工具权限，只在自己的设备上使用。电脑休眠、断网或停止服务时无法执行新请求。

1. 在电脑上双击 Connect.cmd。它只监听 127.0.0.1:4382，通过前台 Tailscale Serve 使用私网 HTTPS 8443。不启用 Funnel，不修改现有 4381 实例。首次使用可能需要管理员在浏览器授权 HTTPS，签发证书会公开设备完整域名到证书透明度日志。不要公开分享地址或配对码。
2. 安卓将 out/Telemono-debug.apk 传到手机安装，打开后输入窗口显示的完整 HTTPS 地址，包含 :8443。也可直接用浏览器访问。不需要 Google 服务。若安装受限制，先用浏览器，不必关闭系统防护。
3. iPad 用 Safari 访问同一地址，共享 → 添加到主屏幕，从新图标打开，再配对。没有 Mac 也可以。
4. 手机页面输入电脑窗口显示的 12 位配对码。每台设备单独配对，回车换码，5 分钟有效，最多 8 次尝试。配对授权用于 7 天内的新请求，重启网关需要重新配对。关闭该命令窗口即可断开所有移动连接，原 Windows 助手继续运行。
5. 暂时离线时保留打开的页面。应用不会自动重发消息，重新连上后先核对历史。默认离线重开只提供重试入口。配对时可选择在 IndexedDB 明文保留本站已加载的对话文字，包括其他终端发出的消息与手动翻看的旧页。默认关闭，旧版 24 小时授权不会自动升级。断网重开可切换会话、按最新优先翻页或删除并关闭。切换地址不会主动删除旧站点记录，各站点不能互读。同一地址更换 Core 时，新版按主机标识分组，升级前无标识的副本单列。页面检测到主机变化后停止归档，请保留草稿并刷新。分组只防止记录混写，同一站点仍能访问该站点的全部副本，删除操作也会清除该站点所有分组。无自动过期，系统清理、空间不足或清除站点数据可能导致丢失，远端撤销无法删除已有副本。Android 返回键优先请求关闭面板，否则退到后台。未承诺系统杀进程后恢复未发送草稿。

## 开发

本机使用 D:\Code\LiuShengAndroid 下的微软 JDK 17、SDK Platform 35、Build Tools 35.0.0 与 platform-tools。未修改全局环境。运行 ./mobile/build.ps1，其他机可传 -Tools 指向同布局目录。安装包为个人测试签名，密钥保存在 mobile/.tools/local.jks，勿分发。源码不依赖 Android Studio 或 Gradle。仅声明联网权限，文件通过系统选择器提供。原生 WebView 依赖手机系统 WebView 版本，未在鸿蒙真机验收。

运行 node personal-agent-bundle/tests/isolated.mjs mobile-gateway 验证隔离的 DSH、浏览器、注入的模拟 Serve 身份、配对和离线回退。生产身份来自 Tailscale Serve，不能将网关改为监听局域网或公网。测试不包含真机和真实 Tailscale 证书。


### 多设备与恢复

主机控制台输入 list 可查看本次运行的设备编号、类别、有效期和活动连接数。输入 revoke 加空格和编号可立即关闭该设备的代理连接，其他设备继续工作。返回前台、恢复网络或定期检查时会检测到失效。网关重启仍需重新配对。离线副本仅供阅读，不会参与提交、模型上下文或主机同步。近期消息采样发生在页面加载后、切到后台和离开时，可能缺少最后几条消息。不能依赖它备份完整历史。

详见 [多端架构与 Linux 主机说明](ARCHITECTURE.md)。客户端名称变更需升级 APK，Web 资源由网关提供。运行中的网关需重新启动才会加载新资源。

## 单 Core 模式

部署新版 Core 后启用 telemono serve --ui 4383，在同一用户、同一 TELEMONO_HOME 下运行 telemono mobile（Windows 端也可用 Connect-Core.cmd）。保留 Connect-Pi.cmd 连接旧 Web Host。二者使用同一个私网端口，不能并行启动。网关从本机 IPC 获取短期入口，仅代理到指定回环地址，不需要复制登录日志。运行 node core/mobile.test.mjs 进行隔离验证。

## Android 0.3.1 局域网专用包

mobile/build-lan.ps1 经已验证的 SSH 在树莓派 ~/.config/telemono/lan-mdns 首次生成有效期一年的 TLS 证书和私钥。仅取回公开证书，编译进 Telemono-LAN-debug.apk 的 Android Network Security Config，仅对 lbzpi.local 生效。普通包只支持受信任的 Tailscale HTTPS。两包共用签名与应用 ID，选一个安装。LAN 包也支持原 Tailscale 入口，切换地址需重新配对。不要分发私钥或把证书安装成系统根。网络和手机需支持 mDNS。DHCP 换址后重开配对终端即可，无需重签。证书到期或主机名变更需重新配置并构建。无法解析时使用 Tailscale HTTPS。手机和系统 WebView 的证书兼容性仍需真机验收。

在信任的家庭网络中，运行新版 Core --ui 后打开 Connect-LAN.cmd，或在树莓派交互终端执行 telemono lan。启动时选择 wlan 或 eth 的唯一私网 IPv4，多网卡时在树莓派执行 TELEMONO_LAN_INTERFACE=wlan0 telemono lan 指定网卡。通过 https://lbzpi.local:8444 访问，保留配对码、单设备撤销与主机检查。配对页面对同一局域网其他设备可见，不做公网端口映射。关闭终端后重新配对。手机打开 LAN 包选“通过家庭局域网连接”。只读测试用 node --test mobile/lan.test.mjs，要求 OpenSSL，不读取实际私钥。
