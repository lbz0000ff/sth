# Telemono多端架构与验证

## 谁负责状态

同一用户只有一台可写 Host。主机持有 DSH_HOME、个人插件、mainSessionId、子任务、审批和提醒。Client 保留自己的连接、阅读位置、输入和用户主动选择的离线副本。连接断开不会自动取消任务。此文描述原 Web Host 路径，可部署在 Windows 或树莓派。独立 Core 路线见 [架构决策](../docs/ARCHITECTURE.md)。尚未接入跨机执行，不能同时在两台机器上启动同一份个人目录。

手机和 iPad 使用 Tailscale Serve 访问同源 HTTP 与 WebSocket 网关。网关只接受本机回环请求，要求 Serve 注入的同账户身份、匹配的域名和一次性配对。禁止把 4382 通过普通端口转发暴露出去。只有 DSH 代理持有上游启动认证信息。客户端已有的工具权限很大，授权前应确认设备可信。

## 连接决策

- [DSH Go 连接层](https://github.com/xian-Prototype/DSH-Go/blob/f3875f2dc8dfacd9af4ef0c994fdc42562cf9d57/app/lib/remote/relay/dsh_remote_backend.dart#L172-L196) 合并并发探测，在路由变化时重新协商。其 [ReadListCache](https://github.com/xian-Prototype/DSH-Go/blob/f3875f2dc8dfacd9af4ef0c994fdc42562cf9d57/app/lib/state/read_list_cache.dart#L50) 是内存读缓存。Telemono切回前台时重新核对设备授权，后台暂停探测。这个请求只检测网关，不代表模型或 DSH 已恢复。
- [DSHarness Remote](https://github.com/liguobao/ds-harness-remote/blob/fc3f5339ba412f84be81169a43dfbf7f6358fb79/packages/client-core/src/transport-upgrader.ts#L134-L153) 为中继切换直连设置等待窗口。[ClientReconnect](https://github.com/liguobao/ds-harness-remote/blob/fc3f5339ba412f84be81169a43dfbf7f6358fb79/packages/plugin/src/client-reconnect.ts#L3) 明确只恢复传输。尚未确认该项目能完整承载个人插件页面、自定义 RPC、附件与审批，本轮没有安装其插件或上传数据。
- DSH 原有 ConnectionController 负责重建事件订阅。使用 api.follow 的最新状态和原生会话历史恢复，不另起第二个消息队列。原生输入有 requestId 与接受回执，个人任务有 requestKey 去重。对已经发出但结果不明的操作不自动重发。没有实现跨主机重启的通用 exactly-once 投递。
- 可在本人两端均上线后用 tailscale ping 和 tailscale status 比较家庭 Wi-Fi、蜂窝、受限网络，分别记录直连或中继、网络 RTT、断网恢复耗时。不得用本地模拟数据推断公网体验。

## Linux 主机候选

目标使用独立非 root 账号，仓库位于 ~/liu-sheng，Node 符合 DSH 的 ^24.22.3 或 >=26.13.1，先在目标 Linux 架构构建 DSH 和插件依赖。使用独立空白测试 profile 和工作区，先测试持久化、重启、定时器和 ARM64 原生扩展。运行 node mobile/linux-host.mjs --check 检查配置和目录。此命令不验证 ARM 兼容性。

将 mobile/liusheng-host.service 以 0644 权限放入 ~/.config/systemd/user，确保用户服务的 PATH 中有目标 Node。此模板只管理本地 DSH，启动日志留在私有目录。用户登出后仍需常驻时需配置 systemd 用户 linger。私网入口另行在交互终端运行 node mobile/start.mjs，配对码只在该终端显示。不要把配对命令接到公共日志。真实迁移前必须停止旧主机写入、备份并校验恢复，核对主会话后再切换。此版本尚未执行迁移。
