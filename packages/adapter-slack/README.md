# @repo/adapter-slack

Slack adapter（`@slack/bolt` v5，Socket Mode）：把 Slack 的訊息、slash command、Block Kit 按鈕轉成 core 的 `IncomingMessage` / `CommandInvocation` / `TurnAction`，並實作 `PlatformAdapter` 與 `ResponseRenderer`。只依賴 `@repo/core`。

## 職責

- Socket Mode 連線（不需要公開的 HTTP endpoint）
- 訊息 → `IncomingMessage`：計算 `ConversationRef` 與 `addressedToBot`（私訊、@bot、`app_mention`、在 bot 訊息底下的討論串回覆），移除 bot 自己的 mention，並把 Slack 的跳脫字元還原給 Claude
- 串流回覆的 renderer（節流 `chat.update`、切段、完成通知、卡住／可重試錯誤時的按鈕）
- 權限確認按鈕（`ask`）
- slash command：依 zod schema 解析 `command.text`，並產生 app manifest 用的指令清單
- 附件下載（帶 bot token）、檔案上傳（`files.uploadV2`）

所有使用者看得到的文字集中在 `src/messages.ts`（繁體中文）。

## 對外公開的 API

```ts
createSlackAdapter(options: SlackAdapterOptions): PlatformAdapter
```

| 選項 | 說明 |
|---|---|
| `botToken` | Bot User OAuth Token（`xoxb-…`） |
| `appToken` | App-Level Token（`xapp-…`，scope：`connections:write`），Socket Mode 用 |
| `logger` / `clock` / `ids` | 注入的 `Logger`、`Clock`、`IdGenerator` |
| `doneMentionThresholdMs` | 回合超過這個長度才另發 @ 通知（spec F-2.6） |

另外匯出可重複使用的純函式：

- `slackManifestCommands(specs)`：`CommandSpec[]` → app manifest 的 `features.slash_commands` 項目（見下方）
- `usageHint(spec)`：指令的用法提示，和解析器的規則一致
- `parseCommandText(text, shape)` / `describeCommandArgs(name, schema)`：slash command 文字 → `rawArgs`
- `toSlackMrkdwn(markdown)` / `escapeSlackText(text)` / `decodeSlackText(text)`：Markdown → 安全的 mrkdwn；Slack 文字 → 純文字
- `toConversationRef(location)`
- `SLACK_CAPABILITIES`

`start()` 會先呼叫 `auth.test` 取得 bot user ID 與 team ID，再建立 bolt `App` 並等 Socket Mode 連上；整個過程以注入的 `Clock` 限制在 30 秒內，失敗時丟出 `AppError('PLATFORM_API')`。`connectionStatus()` 反映 socket client 的狀態（重連中為 `connecting`）。bolt 與 Web API 的 log 會轉到注入的 `Logger`，並遮蔽所有長得像 token 的字串。

## 對應規則

- 使用者 ID 一律是 `slack:<U…>`（`IncomingMessage.author.id`、`CommandInvocation.user.id`、`AskAnswer.userId`）。`mentionUserIdOnDone` 和 `allowedUserIds` 也使用這個格式
- 私訊（IM，頻道 ID 以 `D` 開頭）：`spaceId` = `'dm'`、`channelId` = IM 頻道 ID
- 頻道（公開、私人、群組私訊）：`spaceId` = bot 所在 workspace 的 team ID（取自 `auth.test`，不是事件裡的 `team`，避免 Slack Connect 的外部使用者產生不同的 session key）
- 討論串中的訊息：`threadId` = 父訊息的 `thread_ts`。Session 以頻道為單位（`threadId` 不影響 session key），但回覆會發到那個討論串
- 頻道的頂層訊息得到頂層回覆，不會自動開討論串
- 使用者名稱來自 `users.info`（快取一小時，最多 1000 人）；查詢失敗時使用 user ID

### 何時算是對 bot 說話（`addressedToBot`）

- 私訊
- 文字中有 `<@BOT>`（會從文字中移除）
- `app_mention` 事件。同一則訊息的 `message` 與 `app_mention` 兩個事件只會送出一次
- 討論串的父訊息是 bot 發的（事件的 `parent_user_id`，或最近 500 則 bot 訊息的 `ts`）

忽略：bot 訊息、編輯（`message_changed`）、刪除、加入頻道等所有 subtype；只接受一般訊息與 `file_share`。

## Renderer 版面

每個回合是一則「即時訊息」，以 Block Kit section 送出（每段最多 3000 字，按鈕在最後的 actions block）：

```
⏳ 思考中…                 ← 狀態列
✅ 📖 src/index.ts
⏳ 🔧 $ pnpm test          ← 最近 5 個工具

串流文字……
```

- 狀態列：`⏳ 思考中…`、`⏳ 排隊中（第 N 位）`、`🔐 等待確認：<工具>`、`⚠️ 似乎卡住了（N 秒沒有進展）`、`✅ 完成 · 42 秒 · $0.12`、`❌ <錯誤>`
- Slack 的 bot 沒有 typing 指示，所以 `ack` 會立刻送出狀態訊息，進度都顯示在狀態列
- 每則訊息最快每 1.5 秒編輯一次（`minEditIntervalMs`），期間的變動合併成一次 `chat.update`
- 每則訊息約 3500 字，超過時接著發新訊息
- 超過 `doneMentionThresholdMs` 的回合完成時，另發一則 `<@U…> 完成了（…）`，只 @ 該使用者
- 帶 `turnId` 時：卡住時出現「中斷」按鈕，可重試的錯誤出現「重試」按鈕（`action_id`：`turn:stop:<turnId>` / `turn:retry:<turnId>`）。`TurnAction.reply` 以 `chat.postEphemeral` 只給按的人看

### 文字安全

Claude 的 Markdown 以 mrkdwn 送出（section 設定 `verbatim: true`，Slack 不會自行解析）：

- 一律跳脫 `&`、`<`、`>`，所以模型輸出的 `<!channel>`、`<!here>`、`<@U…>` 不會變成通知
- 純文字的 `@channel`、`@here`、`@everyone` 會插入零寬空白
- 只轉換簡單的語法：`**粗體**` → `*粗體*`、`~~刪除~~` → `~刪除~`、`[文字](https://…)` → `<https://…|文字>`、`# 標題` → 粗體行、裸露的 URL → `<https://…>`；code 內只做跳脫

## 權限確認（`ask`）

- 一則訊息加上每個選項的按鈕（`ask:<requestId>:<choiceId>`），有 `detail` 時多一個「看更多」（`askdetail:<requestId>`），以 ephemeral 訊息顯示
- 有 `allowedUserIds` 時，其他人按下會收到 ephemeral 的「你沒有權限回答這個確認。」
- 回答後訊息改成 `✅ <名稱> 選擇了「<選項>」` 並移除按鈕；`signal` 中止或超過內部上限（1 小時）時改成 `⌛ 已逾時或已取消`
- 所有 `action_id` 都經過嚴格的格式驗證，格式不符的按鈕會被拒絕

## Slash command

Slack 只會送出在 app 設定中宣告過的 slash command，所以 `registerCommands(specs)` 只在本地記錄指令與參數 schema；指令本身要由 owner 寫進 app manifest（見下方）。所有指令都由同一個 listener 接收，收到後立刻 `ack()`（Slack 要求 3 秒內），回覆一律透過 `response_url`：`respond({ response_type: ephemeral ? 'ephemeral' : 'in_channel', text })`。每個 `response_url` 最多回覆 5 次，超過的會記 log 並丟棄。

### 參數寫法

| 寫法 | 例子 |
|---|---|
| `key:value`、`key:"含空白的值"` | `/access allow user:@小明`、`/new title:"週報 bot"` |
| 布林值：`true/false/yes/no/1/0/on/off`，或直接寫欄位名稱代表 `true` | `/cwd clear`、`/cwd path:/srv/app project_settings:no` |
| 數字、enum（不分大小寫） | `/mode plan` |
| 只有一個必填字串欄位（或沒有必填、只有一個字串欄位）時，沒有已知的 `key:` 就把整段文字當成那個欄位 | `/chat 幫我看 foo:bar 的意思`、`/cwd /srv/app` |
| 唯一的必填欄位是 enum／數字時，第一個字填入它 | `/access allow user:@小明` |

未知的 `key:` 會原樣交給 core 驗證。沒有欄位能接收的多餘文字會回覆 ephemeral 的用法說明，不會執行指令。manifest 設定 `should_escape: true`，所以 `@某人` 會以 user ID 送達，`/access user:@某人` 可以直接使用。

### App manifest 的指令清單

`slackManifestCommands(specs)` 產生的內容（內建指令）：

```yaml
features:
  slash_commands:
    - command: /chat
      description: 把內容送進這個頻道的 session（不需要 @bot）
      usage_hint: "<content>"
      should_escape: true
    - command: /new
      description: 清除上下文，在這個頻道開始新的 session
      usage_hint: "[<title>]"
      should_escape: true
    - command: /stop
      description: 中斷目前的回合
      usage_hint: "[all]"
      should_escape: true
    - command: /status
      description: 顯示這個頻道 session 的狀態
      should_escape: true
    - command: /model
      description: 切換這個頻道 session 使用的模型
      usage_hint: "<name>"
      should_escape: true
    - command: /session
      description: 列出、接回或刪除 Claude Code 的 session
      usage_hint: "[action:<list|assign|delete>] [all] [<id>]"
      should_escape: true
    - command: /mode
      description: 切換這個頻道 session 的權限模式
      usage_hint: "<default|acceptEdits|plan|bypassPermissions>"
      should_escape: true
    - command: /system
      description: 設定或查看這個頻道的自訂指示
      usage_hint: "[clear] [<content>]"
      should_escape: true
    - command: /cwd
      description: 設定這個頻道的工作目錄
      usage_hint: "[clear] [project_settings] [<path>]"
      should_escape: true
    - command: /access
      description: 管理這個頻道的開放設定、使用者與私訊政策
      usage_hint: "<action> [user:<user>] [policy:<pairing|allowlist|disabled>] [code:<code>]"
      should_escape: true
    - command: /usage
      description: 查看今天、本週、本月的費用
      should_escape: true
```

指令有增減時，以 `slackManifestCommands` 的輸出為準（Socket Mode 不需要 `url`）。

## 建立 Slack App

1. 到 <https://api.slack.com/apps> →「Create New App」→「From an app manifest」，選擇 workspace，貼上下方的 manifest（把上一節的 `slash_commands` 合併進 `features`）
2. 「Basic Information」→「App-Level Tokens」→ 建立一個 scope 為 `connections:write` 的 token，這就是 `appToken`（`xapp-…`）
3. 「Install App」安裝到 workspace，取得 Bot User OAuth Token，這就是 `botToken`（`xoxb-…`）
4. 把 bot 邀請到要使用的頻道（`/invite @bot`）

```yaml
display_information:
  name: Claude
features:
  bot_user:
    display_name: Claude
    always_online: true
  app_home:
    messages_tab_enabled: true
    messages_tab_read_only_enabled: false
  slash_commands: [] # 換成上一節的清單
oauth_config:
  scopes:
    bot:
      - app_mentions:read
      - channels:history
      - groups:history
      - im:history
      - mpim:history
      - chat:write
      - files:read
      - files:write
      - commands
      - users:read
settings:
  event_subscriptions:
    bot_events:
      - app_mention
      - message.channels
      - message.groups
      - message.im
      - message.mpim
  interactivity:
    is_enabled: true
  socket_mode_enabled: true
  token_rotation_enabled: false
```

| Scope | 用途 |
|---|---|
| `app_mentions:read` | `app_mention` 事件 |
| `channels:history` / `groups:history` / `im:history` / `mpim:history` | 公開頻道、私人頻道、私訊、群組私訊的 `message` 事件 |
| `chat:write` | 發送、編輯訊息與 ephemeral 訊息 |
| `files:read` | 下載使用者上傳的附件（沒有這個 scope 時 Slack 會回傳登入頁，adapter 會回報錯誤） |
| `files:write` | `sendFile`（`files.uploadV2`） |
| `commands` | slash command |
| `users:read` | 以 `users.info` 取得顯示名稱 |

「Interactivity」必須開啟（Socket Mode 下不需要 Request URL），否則按鈕沒有反應。「App Home」的 Messages Tab 要允許使用者傳訊息，私訊才能使用。

## 和 Discord adapter 的差異

| 項目 | Discord | Slack |
|---|---|---|
| 指令註冊 | `registerCommands` 呼叫 API 註冊 | 只在本地記錄；指令寫在 app manifest |
| 指令參數 | Discord 原生 options | 從 `command.text` 依 zod schema 解析 |
| 指令回覆 | interaction reply，2.5 秒自動 defer | 立刻 `ack()`，之後用 `response_url`（最多 5 則） |
| 回覆位置 | 回覆（reply）使用者的訊息 | 沒有 reply-to：頂層訊息得到頂層回覆，討論串內則回到該討論串（`replyToMessageId` 不使用） |
| typing | 每 8 秒送 typing | 沒有，只靠狀態列 |
| 編輯間隔 | 1 秒 | 1.5 秒 |
| 每則長度 | 2000（內容約 1900） | 3600（內容約 3500），每個 section 最多 3000 |
| 防止大量通知 | `allowedMentions: { parse: [] }` | 跳脫 `& < >`、破壞 `@channel` 等字樣、`verbatim: true` |
| 「看更多」／turn 按鈕的回覆 | interaction 的 ephemeral 回覆 | `chat.postEphemeral` |
| 回覆 bot 的判斷 | 回覆（reply）bot 的訊息 | 在 bot 訊息底下的討論串中發言 |
| `spaceId` | guild ID | bot 安裝的 team ID |
| 使用者名稱 | 訊息內含 | `users.info` 查詢並快取 |
| 指令在討論串中 | 有 thread 資訊 | Slack 不提供 `thread_ts`，一律視為頻道層級 |
