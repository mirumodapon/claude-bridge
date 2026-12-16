# @repo/adapter-telegram

Telegram adapter（grammY，long polling）：把 Telegram 的訊息、指令、inline keyboard 按鈕轉成 core 的 `IncomingMessage` / `CommandInvocation` / `TurnAction`，並實作 `PlatformAdapter` 與 `ResponseRenderer`。只依賴 `@repo/core`。

## 職責

- Long polling 連線（`allowed_updates`：`message`、`callback_query`）
- 訊息 → `IncomingMessage`：計算 `ConversationRef` 與 `addressedToBot`（私訊、@bot、回覆 bot 的訊息），移除訊息中 bot 自己的 mention
- 指令：`setMyCommands` 只註冊根指令（`/<commands.name>`）；收到 `/claude[@bot] 子指令 參數` 時拆出子指令路徑，再依 zod schema 解析參數
- 串流回覆的 renderer（節流編輯、切段、typing、完成通知、中斷 / 重試按鈕）
- 權限確認按鈕（`ask`）
- 附件（照片、檔案、音訊、影片、語音）的延遲下載

所有使用者看得到的文字集中在 `src/messages.ts`（繁體中文）。

## 對外公開的 API

```ts
createTelegramAdapter(options: TelegramAdapterOptions): PlatformAdapter
```

| 選項 | 說明 |
|---|---|
| `token` | BotFather 給的 bot token |
| `logger` / `clock` / `ids` | 注入的 `Logger`、`Clock`、`IdGenerator` |
| `doneMentionThresholdMs` | 回合超過這個長度才另發提及通知（spec F-2.6） |

- `start(handlers)`：先呼叫 `getMe`，再開始 long polling；polling 開始後才 resolve。30 秒內沒完成、或 token 錯誤時丟出 `AppError('PLATFORM_API')`
- `stop()`：停止 polling
- `connectionStatus()`：`start()` 進行中是 `connecting`，polling 中是 `connected`，其他（未啟動、已停止、polling 意外結束）是 `disconnected`

另外匯出可重複使用的純函式：

- `parseCommandText` / `parseCommandArgs` / `describeArgs` / `toBotCommands`：指令文字解析與 `setMyCommands` 資料
- `parseCallbackData` / `formatTurnData` / `formatChoiceData` / `formatDetailData` / `CallbackIds`：按鈕的 `callback_data`
- `markdownToTelegramHtml`：Markdown → Telegram HTML
- `chunkMarkdown`、`toConversationRef`、`createLiveRenderer`、`TELEGRAM_CAPABILITIES`

## BotFather 設定

1. 對 [@BotFather](https://t.me/BotFather) 傳 `/newbot`，取得 token
2. **關閉 privacy mode**：`/setprivacy` → 選 bot → `Disable`
   - Privacy mode 開啟時（預設），bot 在群組裡只收得到指令、回覆 bot 的訊息等少數訊息，看不到一般對話。若群組的 scope 設定 `requireMention: false`（不用 @ 也回應），bot 必須看得到所有訊息
   - 另一個做法是把 bot 設成群組管理員：管理員 bot 不受 privacy mode 限制
   - 修改 privacy mode 後，要把 bot **移出群組再加回來**才會生效
3. （選用）`/setjoingroups` 決定能不能把 bot 加進群組
4. 不需要另外用 `/setcommands`：`registerCommands` 會用 `setMyCommands` 把指令清單覆寫成只有根指令

## 對應規則

- 使用者 ID 一律是 `telegram:<數字 ID>`（`IncomingMessage.author.id`、`CommandInvocation.user.id`、`AskAnswer.userId`）。`mentionUserIdOnDone` 和 `allowedUserIds` 也使用這個格式
- 私訊：`spaceId` = `'dm'`、`channelId` = chat ID
- 群組 / 超級群組：`spaceId` = `channelId` = chat ID（例如 `-1001234567890`）
- 論壇主題（forum topic）：`threadId` = `message_thread_id`。**同一個群組的所有主題共用一個 session**（spec：每個 chat 是一個 session），主題只決定回覆送到哪裡。Adapter 不會建立主題
- 頻道（channel）貼文、bot 自己的訊息、匿名管理員的訊息都會被忽略；其他 bot 的訊息標上 `fromBot`（Telegram 實際上不會把其他 bot 的群組訊息送給 bot）
- 被編輯的訊息不會重新處理

## Renderer 版面

和 Discord 相同：每個回合是一則「即時訊息」，狀態列與最近 5 個工具在上，下面是串流文字。

- 最快每 1.5 秒編輯一次（Telegram 的編輯頻率限制比 Discord 嚴格）
- 每則訊息最多 4000 字（4096 減緩衝）；超過時切段，前一則定稿，接著發新的一則
- 即時訊息以「靜音」送出（`disable_notification`），錯誤訊息和完成通知則正常通知
- Typing（`sendChatAction('typing')`）每 4 秒重送一次（Telegram 只顯示 5 秒）
- 回合太久時，完成後另發一則 `[名字](tg://user?id=…) 完成了（N 秒）`：這是 text mention，只會通知那位使用者，不會通知整個群組
- `stalled` 時第一則訊息附「中斷」按鈕；可重試的錯誤附「重試」按鈕

### 格式

Claude 輸出的 Markdown 會轉成 Telegram 支援的 HTML 子集（粗體、斜體、刪除線、行內程式碼、程式碼區塊、http(s) 連結；標題變粗體、清單項目變 `•`）。其他語法照原樣顯示。**如果 Telegram 拒絕這段 HTML，會自動改用純文字重送**，所以格式問題不會讓訊息送不出去。連結預覽一律關閉。

遇到 Telegram 的 flood control（429）且 `retry_after` 不超過 10 秒時，會透過注入的 `Clock` 等待後重試一次。

## 指令參數語法

Telegram 的指令沒有型別化的選項，參數從指令後面的文字解析，依該指令的 zod schema 決定型別：

| 寫法 | 說明 | 例子 |
|---|---|---|
| 整段文字 | 指令有「主要欄位」（唯一的必填字串欄位；沒有必填字串欄位時，唯一的字串欄位）且沒有 `key:` 時，整段文字（含換行）就是它的值 | `/coffee chat 幫我看這個錯誤`、`/coffee model claude-opus-5-5`、`/coffee mode plan` |
| `key:value` | 設定欄位 | `/coffee cwd set path:/srv/app` |
| `key:"含空白的值"` | 引號內可用 `\"`、`\\` | `/coffee new title:"週報 bot"` |
| 布林值 | `true/false/yes/no/1/0/on/off` | `/coffee stop all:yes` |
| 布林旗標 | 單獨寫布林欄位的名字等於 `true` | `/coffee stop all`、`/coffee session list all` |
| 混用 | 有 `key:` 時，其餘的字填進主要欄位 | `/coffee session list all:yes` |

- 列舉值不分大小寫（`/coffee mode PLAN` → `plan`）；數字欄位會轉成數字
- 無法轉換的值原樣傳給 core，由 zod 驗證並回報錯誤
- 指令有主要欄位時，不認得的 `key:` 會當成一般文字（`/coffee chat 看 http://x.dev` 不會被拆開）；沒有主要欄位時，不認得的 key 原樣傳給 core
- 群組裡的 `/指令@別的bot` 會被忽略；沒有 `@` 的指令只有在是根指令時才處理（避免搶答其他 bot 的指令）。私訊中一律處理，不認得的指令回覆指令清單
- 子指令名稱在 core 統一，不分大小寫（`/coffee Session List` 也可以）

## 與 Discord 的行為差異

| 項目 | Discord | Telegram |
|---|---|---|
| Ephemeral 回覆 | 只有本人看得到 | 沒有 ephemeral 訊息。群組中的 ephemeral 回覆**改用私訊**送給該使用者；使用者沒和 bot 開過私訊（bot 無法主動私訊）時，退回在群組中回覆該指令。私訊中照常回覆 |
| 指令參數 | Slash command 選項 | 從文字解析（見上方語法） |
| 指令回覆期限 | 2.5 秒內沒回覆自動 defer | 沒有期限，不需要 defer；回覆以「回覆指令訊息」的方式送出 |
| 對話串 | 有 thread（`threads: true`） | `threads: false`；論壇主題共用群組的 session |
| 按鈕回應 | Ephemeral follow-up | 每個按鈕點擊都會 `answerCallbackQuery`（讓按鈕停止轉圈）。core 在 2 秒內給出 200 字以內的回覆時，以彈出視窗顯示；否則先靜默回應，之後的回覆照 ephemeral 規則送出（私訊，失敗則回覆在群組） |
| 「看更多」 | Ephemeral 訊息 | 200 字以內用彈出視窗；更長的內容回覆在確認訊息下方（同一個 chat 的人本來就看得到確認內容） |
| 無權限按下確認按鈕 | Ephemeral 訊息 | 彈出視窗 |
| 完成提及 | `<@id>` | `tg://user?id=` text mention |
| 離線期間的訊息 | 收不到 | 啟動時捨棄累積的更新（`drop_pending_updates`），行為一致 |
| 附件大小 | 依 Discord | Bot API 只能下載 20 MB 以內的檔案；超過時 `fetch()` 失敗，core 會標示下載失敗 |

## 按鈕的 callback data

`callback_data` 最多 64 bytes，因此使用精簡格式並嚴格驗證：

- `t:s:<ref>` / `t:r:<ref>`：中斷 / 重試回合
- `a:<ref>:<序號>`：選擇確認的第 N 個選項（用序號而不是選項 ID，長度固定）
- `a:<ref>:d`：看更多

`<ref>` 是 40 字以內、只含 `[A-Za-z0-9_-]` 的 ID 本身；其他 ID 換成 `~<token>`，對應表保存在記憶體中（最近 1000 個）。Bot 重新啟動後舊按鈕會顯示「這個按鈕已經失效了」。

## 安全

- 檔案下載網址含有 bot token，只在下載當下組出來，**不會寫進 log 或錯誤訊息**
- 所有送出的文字都經過 HTML escape；連結只接受 `http(s)://` 與 `tg://user?id=`
