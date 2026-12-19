# 和 Claude 對話

這頁說明在聊天室裡跟 Claude 對話的日常操作。還沒架好 bot 的話，先看[快速開始](./getting-started)。

## 怎麼對 Claude 說話

在**已開放**的頻道裡，下面三種方式都算是對 Claude 說話：

- **@bot**：`@Claude 幫我解釋這段錯誤訊息`
- **回覆** bot 的訊息
- **指令**：`/coffee chat 幫我解釋這段錯誤訊息`

頻道設了 `/coffee channel mention off` 的話，不用 @，每則訊息都會交給 Claude。

同一個頻道裡的對話會延續上下文，Claude 記得前面聊過什麼；討論串裡的對話也屬於上層頻道。想換話題時用 `/coffee new` 重新開始，舊的對話可以[再接回來](./sessions)。

## 回覆的樣子

bot 會在原地回覆，邊產生邊更新同一則訊息：

1. 一開始顯示「⏳ 思考中…」
2. 回覆上方的狀態列顯示 Claude 正在做什麼、最近用了哪些工具
3. 完成後狀態列變成「✅ 完成 · 5 秒 · $0.04」（花了多久、多少錢）

另外：

- 回覆太長時會自動分成多則訊息
- 回覆裡的網址會照平台的方式展開成預覽卡片。覺得洗版的話，可以在 `config.yaml` 設 `defaults.linkPreviews: false` 全部關掉
- 一個回答花超過 30 秒時，完成後 bot 會另外 @ 你，讓你收到通知
- Claude 還在回覆時送出的新訊息會**排隊**，狀態列顯示排在第幾位，前一個完成後依序處理
- 不想看到完成列：`/coffee channel footer off`

### 換一種顯示方式

不想看訊息一直被編輯的話，Owner 可以用 `/coffee channel reply` 換掉這個頻道的顯示方式：

| 方式 | 指令 | 樣子 |
|---|---|---|
| 邊寫邊顯示（預設） | `/coffee channel reply live` | 上面說的方式：先回「思考中」，再一路編輯 |
| 完成時才放文字 | `/coffee channel reply final` | 一樣先回「思考中」，狀態和工具照常更新，但回答文字等完成時才一次放上去 |
| 只顯示正在輸入 | `/coffee channel reply quiet` | 跑的過程中不送任何訊息，只顯示「正在輸入」，完成後才送出整則回答 |

- `/coffee channel reply default` 回到 `config.yaml` 的 `defaults.replyStyle`
- `quiet` 的回答卡住太久時，仍然會先送出訊息，好放「中斷」按鈕
- 需要確認權限時，確認按鈕照常會跳出來，不受顯示方式影響
- Slack 沒有「正在輸入」的提示，所以 Slack 上的 `quiet` 在完成前完全看不到動靜

## 常用指令

| 指令 | 用途 |
|---|---|
| `/coffee new [標題]` | 開始新的對話（可以順便取名） |
| `/coffee stop` | 中斷 Claude 目前的回覆；`/coffee stop all` 連排隊的訊息一起清掉 |
| `/coffee status` | 目前的模型、權限模式、工作目錄、費用，以及 session ID |
| `/coffee model [名稱]` | 切換模型，例如 `opus` 或 `claude-opus-5-5`；打錯名稱時會列出可用的模型。不帶參數時顯示目前的模型 |
| `/coffee help` | 列出你在這裡能用的指令 |

所有指令見[指令一覽](./commands)。

## 讓 Claude 看聊天室裡的其他訊息

Claude 平常只收到對它說的話。想讓它參考聊天室裡的其他訊息，有兩種方式：

- **回覆那則訊息再 @bot**：被回覆的訊息（作者、時間、內容、附件檔名）會一起交給 Claude。例如回覆同事貼的錯誤訊息，再打 `@Claude 這是什麼問題？`。Discord 和 Telegram 支援；Slack 沒有「回覆某則訊息」的功能，改用下面的方式。
- **直接請它看前面的對話**：例如 `@Claude 總結一下上面的討論`、`@Claude 剛剛 Alice 說的部署步驟再整理一次`。Claude 會自己讀取聊天室最近的訊息（一次最多 50 則，可以再往前翻），只讀它需要的部分。

讀取聊天記錄的注意事項：

- Discord 和 Slack 支援；**Telegram 不開放 bot 讀取聊天記錄**，只能用回覆的方式
- 在討論串裡就讀討論串，在頻道裡就讀頻道
- 會讀到沒有 @bot 的人說的話；被 [ban](./access#ban-完全無視某人) 的人的訊息不會交給 Claude
- 不想讓 Claude 讀聊天記錄：`/coffee channel history off`（回覆訊息的方式仍然有效）；全部頻道的預設值是 `config.yaml` 的 `defaults.chatHistory`

## 讓 Claude 自己決定要不要回

預設每則交給 Claude 的訊息都會有回覆。在不用 @bot 的頻道（`/coffee channel mention off`），大家聊天時 bot 每句都插話會很吵，這時可以讓 Claude 自己判斷：

```
/coffee channel skip on
```

開啟後，Claude 覺得回覆沒有幫助時（例如只是道謝、在跟別人說話、跟它無關的閒聊）可以選擇不回：

- 已經送出的「思考中」和進度會被刪掉，也不會有完成列和完成通知
- 搭配 `/coffee channel reply quiet` 最安靜：完成前只顯示「正在輸入」，決定不回時什麼都不會留下
- 有人問它問題、交代事情，或它不確定時，照常回覆
- 不回的那一回合仍然會算費用，log 會記錄 `reply skipped by Claude` 和原因
- 關閉：`/coffee channel skip off`；全部頻道的預設值是 `config.yaml` 的 `defaults.skipReply`（預設關）

## 傳檔案給 Claude

直接在訊息裡附上檔案：

- **圖片**（PNG、JPEG、GIF、WebP）：Claude 直接看圖
- **其他檔案**：存到 bot 的資料目錄，Claude 需要時自己讀取
- 單一檔案上限 25 MB（`limits.attachmentMaxBytes`）；Telegram 本身限制 20 MB

反過來，Claude 也能把工作目錄裡的檔案傳回聊天室，例如「把產生的報表傳給我」。bot 的設定檔、資料庫、`.env` 和金鑰檔一律不會被傳出去。

## Claude Code 自己的指令

以 `!` 開頭的訊息會當成 Claude Code 的 slash command 執行，例如：

- `!compact`：壓縮對話，釋放上下文空間
- `!review`：請 Claude 審查目前的修改
- 專案自訂的指令（`.claude/commands/` 裡的）

`config.yaml` 的 [`passthrough`](./configuration#passthrough-claude-code-指令) 可以關閉這個功能、改前綴，或限制能用哪些指令。

## 卡住或出錯時

- **90 秒沒有進展**：回覆會顯示「似乎卡住了」和 **中斷** 按鈕（等你按權限確認的時間不算）
- **超過 30 分鐘**：這個回答會自動中斷（`limits.turnTimeoutMs`）
- **可以重試的錯誤**：會附上 **重試** 按鈕，按下後重新送出同一則訊息
- **隨時**都可以用 `/coffee stop` 中斷

還是不行的話，看[疑難排解](./troubleshooting)。

## 下一步

- [工作目錄與權限](./workspace)：讓 Claude 在你的專案裡讀寫檔案、執行指令
- [舊對話與電腦上的 claude](./sessions)：找回以前的對話、和電腦上的 `claude` 接續、共用記憶
- [排程與提醒](./scheduler)：讓 Claude 定時自動做事
