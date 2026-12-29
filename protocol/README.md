# Telemono 客户端协议 v1

Windows 0.6 通过已验证的 SSH 会话在树莓派启动一个 bridge.mjs，通过标准输入输出双向收发 UTF-8 JSON，每行一个对象。桥在本机通过 core/local.mjs 访问独立 Core。客户端不读取 local.key，不监听 HTTP 端口。SSH 本身有用户账户权限，方法白名单仅约束应用协议。手机接入须另配受认证的传输，不应分发主机 SSH 私钥。

## 共用客户端

精简客户端对临时传输故障采用带随机抖动的指数退避，首次等待 250–500 毫秒，最长 30 秒，收到 ping 后清零。握手发现身份变化、无效身份或协议不兼容时停止自动重连。新版桥用 -32001 表示身份不符，旧桥的通用拒绝仍按暂时不可用处理，不能据此判断具体原因。

client.mjs 无 Node 或 Electron 依赖。sessionLink(emit, open) 返回 call(method, params) 与 close()。open(receive, lost) 同步返回含 send(frame) 和 close() 的对象，异步调用 receive(解析后的对象) 或 lost()。传输层负责认证、分帧和连接期间发送缓冲。桌面示例在 desktop/core-link.mjs。移动端可实现相同接口，未接入现有 WebView。

emit 依次处理 page、tasks、online、offline 等事件。online 携带心跳往返毫秒数。page.reset 为真时替换历史，否则追加。断线按 750 ms 开始退避，最长 15 秒，内存保留游标，进程重启重新取最近一页。未确认的写入不会自动重发。每次调用超时 15 秒。下层 client(send,onEvent) 允许自行管理生命周期。

## 帧与方法

采用 JSON-RPC 2.0 的单请求子集，安全整数 id，每条请求对应 result 或 error。通知没有 id。禁止批量请求。桥拒绝超过 262144 个 JS 字符或排队超过 32 条的输入并断开。首条请求如下。

    {"jsonrpc":"2.0","id":1,"method":"hello","params":{"version":1}}

新客户端附加 product="telemono"，新桥返回 telemono-core。旧请求保留 project8443-core 响应，新客户端同时接受两个名称。后端名称用于兼容判断，身份由传输层核验。重连附加 sessionId 和 cursor。结果含 version、backend、capabilities、sessionId、reset、page。会话变化或游标越界时重置。其余方法 params 都必须携带协商的 sessionId，共用客户端会自动添加。

| 方法 | 额外参数 | 结果 |
| --- | --- | --- |
| ping | 无 | ok，仅度量到桥的往返 |
| history | after 非负整数 | 从该偏移开始的一页，不影响推送游标 |
| prompt | text 最长 32000 字符，requestId 为 UUID | accepted 和 requestId，仅表示接收情况 |
| search | query 非空，最长 100 字符 | items 消息摘要 |
| tasks | 无 | tasks 与 schedules 快照 |

session.delta 通知带 sessionId 及一页事件。每页含 start、seq、more、items、turns。范围为 [start, seq)，最多 512 个 DSH 事件。items 含 seq、role、text 和可选 requestId，turns 含 seq 和 reason。即使投影为空也必须推进到 seq。初次取最近一页。重连从上次 seq 开始补齐。tasks.changed 推送初始快照及变化后的全量快照。

桥空闲约 1.7 秒检查一次 Core，提交立即唤醒，随后约 300 ms 检查一次，至回合结束或一分钟。任务约 5 秒检查一次。传送已写入事件的文本，不提供逐 token 输出。仅对同一次提交复用 requestId，超时先核对历史。模型、工具授权、附件及任务写操作不在 v1 范围内。

在仓库根目录执行 node protocol/test.mjs 和 node desktop/test-core.mjs。后者可用 TELEMONO_ELECTRON 指定解压后的 Telemono.exe。二者都使用临时目录、本地模型和真实 DSH 进程。

## 稳定的 Core 身份

v1 hello 新增可选 coreId，取自 Core 的 device/id，复用 device id 命令的随机 UUID。首次握手后，同一 sessionLink 在重连请求携带该值，桥在读取历史前核对它，后续本机 IPC 请求也核对。新客户端接受最初就没有 ID 的旧主机。重连期间 ID 更改、消失或从旧版变成新版时，须重新建立客户端连接。桌面完整模式从通过认证的 /ls/status 获取同一 ID，检查通过后才允许页面使用隧道。移动网关不返回 Core ID。新版在配对后的 HTML 和状态接口中提供随站点变化的 archiveScope，供移动端在同一站点区分不同 Core。

ID 用于归档分组，不承担身份认证，不代替 SSH 主机校验和设备授权。旧归档没有可核验的 ID，继续保留原分组。不要把含同一个 device/id 的两份数据作为独立主机同时运行。
