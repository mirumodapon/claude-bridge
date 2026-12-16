# @repo/core

跟平台無關的核心：對話與 adapter 的介面、渲染事件、指令定義、Agent 介面，以及共用工具。之後的 SessionManager、AgentRunner、CommandRegistry、AccessControl 也放在這裡。

不得 import 任何平台 SDK（`discord.js`、`@slack/bolt`、`grammy`…）或 adapter 套件。

## 對外公開的 API

| 分類 | 匯出 |
|---|---|
| 對話與平台 | `ConversationRef`、`sessionKey`、`scopeKey`、`UserRef`、`IncomingMessage`、`AttachmentRef`、`PlatformAdapter`、`PlatformCapabilities`、`AdapterHandlers`、`AskPrompt`、`AskChoice`、`AskAnswer` |
| 渲染 | `RenderEvent`、`ErrorKind`、`ResponseRenderer`、`RendererOptions` |
| 指令 | `CommandSpec`、`CommandInvocation`、`CommandContext`、`PermissionLevel`、`ReplyOptions` |
| Agent | `AgentFactory`、`AgentQuery`、`AgentStartParams` |
| 共用工具 | `Result`、`ok`、`err`、`AppError`、`ErrorCode`、`Clock`、`systemClock`、`withTimeout`、`assertNever` |
| 測試用 | `FakeClock`、`FakeAdapter`、`FakeRenderer`、`FakeAgent`、`FakeAgentQuery` |

測試用的 fake 只給測試使用，正式程式碼引用不到時會被打包工具移除。
