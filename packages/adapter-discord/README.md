# @repo/adapter-discord

Discord adapter（discord.js v14）：把 Discord 的訊息、slash command、按鈕事件轉成 core 的 `IncomingMessage` / `CommandInvocation`，並實作 `PlatformAdapter` 與 `ResponseRenderer`。只依賴 `@repo/core`。

## 職責

- Gateway 連線（intents：Guilds、GuildMessages、MessageContent、DirectMessages；partial：Channel）
- 訊息 → `IncomingMessage`：計算 `ConversationRef` 與 `addressedToBot`（@bot、回覆 bot 的訊息、私訊），移除訊息中 bot 自己的 mention
- 串流回覆的 renderer（節流編輯、切段、typing、完成通知）
- 權限確認按鈕（`ask`）
- zod schema → Discord application command options，並註冊 slash command
- slash command 的回覆（2.5 秒內沒回覆時自動 defer）

所有使用者看得到的文字集中在 `src/messages.ts`（繁體中文）。

## 對外公開的 API

```ts
createDiscordAdapter(options: DiscordAdapterOptions): PlatformAdapter
```

| 選項 | 說明 |
|---|---|
| `token` | Bot token |
| `appId` | Application ID（註冊 slash command 用） |
| `devGuildId` | 有設定時，指令註冊到這個伺服器（立即生效）；否則註冊為全域指令 |
| `logger` / `clock` / `ids` | 注入的 `Logger`、`Clock`、`IdGenerator` |
| `doneMentionThresholdMs` | 回合超過這個長度才另發 @ 通知（spec F-2.6） |

另外匯出可重複使用的純函式：

- `chunkMarkdown(text, { maxLength, firstMaxLength? })`：依段落 → 換行 → 空白 → 硬切的順序切段；切在 code block 中間時，前段補上結尾的 fence，下段用相同的語言標記重新開啟
- `toCommandData` / `toCommandOptions`：`CommandSpec` / zod object → Discord 指令定義
- `parseAskCustomId` / `formatChoiceCustomId` / `formatDetailCustomId`：按鈕 `customId`
- `toConversationRef`：頻道位置 → `ConversationRef`
- `createLiveRenderer`：以 `MessageSink` 介面為基礎的 renderer，可以在其他地方重複使用或測試
- `DISCORD_CAPABILITIES`

## 對應規則

- 使用者 ID 一律是 `discord:<snowflake>`（`IncomingMessage.author.id`、`CommandInvocation.user.id`、`AskAnswer.userId`）。`mentionUserIdOnDone` 和 `allowedUserIds` 也使用這個格式
- 伺服器訊息：`spaceId` = guild ID；在 thread 中時 `channelId` = 父頻道、`threadId` = thread ID
- 私訊：`spaceId` = `'dm'`、`channelId` = 私訊頻道 ID
- Renderer、`ask`、`notify` 都發到 `threadId ?? channelId`
- `openThread` 目前直接回傳 `from.ref`（bot 不再開對話串，等 core 移除這個方法後一併刪除）

## Renderer 版面

每個回合是一則「即時訊息」：

```
⏳ 思考中…                 ← 狀態列
✅ 📖 src/index.ts
⏳ 🔧 $ pnpm test          ← 最近 5 個工具

串流文字……
```

- 狀態列：`⏳ 思考中…`、`⏳ 排隊中（第 N 位）`、`🔐 等待確認：<工具>`、`⚠️ 似乎卡住了（N 秒沒有進展）`、`✅ 完成 · 42 秒 · $0.12`、`❌ <錯誤>`
- `ack` 會立刻送出第一則訊息（回覆使用者的訊息，但不 @ 對方），並開始 typing，每 8 秒重送一次，直到完成、錯誤或 `close()`
- 每則訊息最快每 1 秒編輯一次，期間的變動合併成一次編輯；計時都透過注入的 `Clock`
- **狀態列和工具列固定在第一則訊息**。第一則訊息預留固定的 600 字給標頭，所以標頭長度變化不會移動切段位置
- 文字超過 1900 字（2000 減 100 緩衝）時切段：前一則定稿，接著發新的一則
- 完成：最後一次編輯；回合長度 ≥ `doneMentionThresholdMs` 且有 `mentionUserIdOnDone` 時，另發一則 `<@id> 完成了（N 秒）`（編輯不會觸發推播）
- 錯誤：狀態列顯示錯誤，並另發一則錯誤訊息
- 所有訊息都關閉 mention 解析（避免模型輸出 `@everyone`），只有完成通知允許 @ 指定的使用者
- `push` 同步、不會拋錯；`close()` 一定 resolve（最多等 10 秒），會送出尚未編輯的內容並清掉所有計時器；Discord API 錯誤只記 log

## 權限確認（`ask`）

- 每個選項一顆按鈕（primary / danger / neutral → Primary / Danger / Secondary），有 `detail` 時多一顆「看更多」，只給按的人看
- `customId`：選項 `ask:<requestId>:<choiceId>`、看更多 `askdetail:<requestId>`；`requestId` 來自 `ids.next()`
- 只有 `allowedUserIds` 中的人能回答（未設定則任何人），其他人收到只有自己看得到的拒絕訊息
- 回答後訊息改為 `✅ <名稱> 選擇了「<選項>」` 並移除按鈕；`signal` 取消時改為 `⌛ 已逾時或已取消` 並以 `AppError('ABORTED')` reject
- 內部另有 1 小時的上限，避免呼叫端忘記取消時永遠等待

## Bot 權限

View Channels、Send Messages、Send Messages in Threads、Read Message History、Attach Files、Add Reactions、Use Application Commands；並需要在 Developer Portal 開啟 Message Content Intent。
