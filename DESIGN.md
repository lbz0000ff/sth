# Telemono · DESIGN.md

这份文档记录 2026-12-25 界面精修后的设计语言。可执行来源是
`personal-agent-bundle/personal.css` 顶部的 token 块，不在组件内另起一套值。

## 方向

「留声」是一张安静的信笺，而不是一块聊天仪表盘。

- 纸面：暖纸默认，晴空可选；明暗由系统或手动切换。
- 字：界面用系统无衬线；章节、标题用 Noto Serif SC / 宋体，保留手账的书卷气。
- 形：主对话是左右错落的信笺气泡；侧栏、抽屉是轻薄的纸页；不用重阴影和发光。
- 动：只让状态变化被看见。展开用标准缓动，减弱动态时直接切换。

## Token

所有值位于 `personal.css` 顶部的 `html[data-personal-view]` 与主题块；
`--pa-*` 是组件级语义 token，正文和组件只引用它们。

| 类别 | Token | 说明 |
| --- | --- | --- |
| 版面 | `--pa-width: 740px`, `--pa-top: 56px` | 阅读列宽与顶栏高度 |
| 字体 | `--pa-font-ui`, `--pa-font-reading`, `--pa-font-serif`, `--pa-font-mono` | 界面 / 阅读 / 标题 / 代码 |
| 圆角 | `--pa-r-xs` 8 / `--pa-r-sm` 12 / `--pa-r-md` 18 / `--pa-r-lg` 22 / `--pa-r-pill` 999 | 只允许这五档；插图轮廓例外 |
| 动效 | `--pa-motion-fast` 120ms / `state` 180ms / `overlay` 260ms / `nav` 320ms | 见 `motion.md` 的 80–400ms 档位 |
| 缓动 | `--pa-ease-standard`, `--pa-ease-out` | 不使用 linear 做位移 |
| 层级 | `--pa-z-nav` 26 / `drawer` 29 / `mask` 36 / `rail` 37 / `toast` 100 | 新的浮层必须引用，不再写字面量 |
| 气泡 | `--pa-reply-bg`, `--pa-reply-edge`, `--pa-reply-shadow` | 由主题混合得到，四套配色自动跟随 |
| 焦点 | `--pa-focus-ring` | 输入框聚焦：柔和 accent 光晕 + 清晰的 1px 边 |

旧规则里仍有少量直接写的数字、颜色和时长，属于待迁移的历史样式；
新增样式一律使用 token。

## 对话阅读面

- 助手回复：`--pa-reply-bg` 信笺气泡，`8px 22px 22px 22px` 圆角，宽随文（`fit-content`）。手机和四栏布局减少内边距并取消投影，优先保留正文宽度。
- 用户消息：`--pa-bubble` 气泡，右下小圆角；1px 边缘与极轻阴影，不加渐变。
- 正文：15.5px / 1.82；段落间距 0.68em；列表标记用 accent 与 quiet 的混合色。
- Markdown 标题：Noto Serif SC；h1 23 / h2 19 / h3 17 / h4 15.5px。
- 代码、引用、链接、表格：沿用现有主题色，边框与圆角收敛到 token。
- 章节分隔：去掉胶囊底，改为衬线小字与淡渐隐细线。
- 折叠长文：240px 高度上限，仍保留渐隐遮罩和「展开全文」。

## 状态与无障碍

- 输入框聚焦不再用饱和 accent 实线：边为 accent 48% 与边线混合，外环 `--pa-focus-ring`。
- 键盘 focus-visible 保留 2px accent outline（侧栏、弹窗、按钮）。
- 正文对比：暖纸/晴空与深色下 `--pa-ink` / `--pa-quiet` 对纸面对比均 ≥ 4.5:1
  （用 interface-craft 的 `check_contrast.py` 验证）。
- `prefers-reduced-motion: reduce` 下关闭位移和过渡；装饰性终端动画保留但不阻塞。
- 所有可点击入口继续使用真实 `button`，并保留 `aria-label` 与 `title`。

## 审计的保留项

`interface-craft-skill` 的 `audit_ui.py` 仍会报告：

- 空会话的 `DeskScene` 插画与终端有自带的 24 色艺术色板（不属于语义色，不强行收进 UI token）。
- 侧栏展开时对宽度/`padding-inline` 的过渡、顶栏 `left` 过渡——它们是
  此前验证过的空间连续性行为，改为 transform 会牵动 DSH 主滚动容器，暂保留并要求
  `prefers-reduced-motion` 降级。
- 少量 DSH 宿主注入的变量（如 `--dsw-radius-md`）带 fallback，审计会误报。

下次改动先跑 `audit_ui.py`，再看真实截图；数值、对比度、a11y 清单见
`C:\Users\19526\.dsh\skills\interface-craft-skill\references\audit.md`。
