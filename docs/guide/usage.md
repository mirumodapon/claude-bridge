# 使用方式

## 對話

- 在開放的頻道裡 **@bot**，或**回覆** bot 的訊息，就是在對 Claude 說話。設定 `no_mention` 的頻道不用 @
- 也可以用 `/chat 內容`，效果和 @bot 一樣
- bot 會在原地回覆，邊產生邊更新同一則訊息。上方的狀態列顯示目前在做什麼，以及最近用了哪些工具
- 回覆太長時會自動分成多則訊息
- 回合花超過 30 秒時，完成後 bot 會另外 @ 你，讓你收到通知
- Claude 還在回覆時送出的新訊息會排隊，狀態列顯示排在第幾位

同一個頻道的對話會延續上下文。想換話題時用 `/new` 重新開始。

## 指令一覽

指令寫法以 Discord 為例；Telegram、Slack 把參數直接寫在後面，例如 `/model claude-opus-5-5`、`/stop all`。

| 指令 | 誰能用 | 用途 |
|---|---|---|
| `/chat content:...` | User | 把內容交給 Claude，不需要 @bot |
| `/new` | User | 清除上下文，開始新的 session。可加 `title:` 取名 |
| `/stop` | User | 中斷目前的回合；`all:true` 一併清空排隊中的訊息 |
| `/status` | User | 這個頻道的 session 狀態：模型、模式、工作目錄、費用 |
| `/model name:...` | User | 切換模型，例如 `claude-opus-5-5` |
| `/session` | User（接回、刪除需要 Admin 或 Owner） | 列出、接回、刪除 session，見下方 |
| `/mode mode:...` | User（部分模式需要更高身分） | 切換權限模式，見下方 |
| `/system content:...` | Admin | 設定這個頻道給 Claude 的自訂指示；`clear:true` 清除；不帶參數時顯示目前內容 |
| `/cwd path:...` | Owner | 設定工作目錄，見下方 |
| `/access action:...` | Owner | 管理頻道與私訊的權限，見[存取控制](./access) |
| `/usage` | Owner | 今天、本週（週一起算）、本月的費用 |

## 管理 session

每次 `/new`（或改變工作目錄）都會開始一段新的對話，舊的對話不會消失，可以隨時接回來。

| 指令 | 誰能用 | 效果 |
|---|---|---|
| `/session` 或 `/session action:list` | User | 列出這個伺服器最近的 session（私訊中只列出自己的） |
| `/session action:list all:true` | Owner | 列出所有伺服器與私訊的 session |
| `/session action:assign id:aaaa1111` | Admin／Owner | 把那個 session 接回到這個頻道，下一則訊息延續當時的對話 |
| `/session action:delete id:aaaa1111` | Admin／Owner | 從清單中刪除那個 session |

清單長這樣：

```
**Session**（3 個）
`bbbb2222` 寫測試 · 📁 my-app · 剛剛 · ▶ 這個頻道
`aaaa1111` 幫我看登入的錯誤 · 📁 my-app · 2 小時前
`cccc3333` 週報 · 💬 聊天 · 3 天前 · ▶ #general
```

- **ID**：前面的 8 碼。輸入時只要前 4 碼以上、不會跟別的 session 混淆即可
- **標題**：`/new title:...` 設定的標題；沒有設定時，取這段對話的第一則訊息
- **▶**：這個 session 目前在哪個頻道

Telegram、Slack 也可以寫成 `/session assign aaaa1111`、`/session list all`。

### 權限

- 接回**這個頻道自己的**舊 session，而且工作目錄相同：Admin 就可以
- 接回**其他頻道**的 session，或**工作目錄不同**的 session：只有 Owner 可以
- 刪除這個頻道的 session：Admin；刪除其他頻道的：Owner

### 接回時會發生什麼

- 這個頻道目前的對話會被放回清單，之後也能再接回
- session 如果正在另一個頻道使用，會**移**到這個頻道，原本的頻道會收到通知，下一則訊息開始新的對話
- 工作目錄不同時，這個頻道會暫時使用那個 session 的工作目錄，直到 `/new` 為止
- 純聊天的 session 不能接回到有設定工作目錄的頻道（先 `/cwd clear:true`）
- 任何一邊還有回合在進行或排隊時，會拒絕執行，請等它結束或先 `/stop`

刪除只會把 session 從清單移除；Claude Code 存在 `~/.claude/projects/` 的對話紀錄檔不會刪除。

## 工作目錄

沒有設定工作目錄的頻道是**純聊天模式**：Claude 只能搜尋網路、讀網頁，不會碰到你的檔案。

Owner 設定工作目錄後，Claude 就能在那個目錄裡讀寫檔案、執行指令：

| 指令 | 效果 |
|---|---|
| `/cwd path:/home/you/projects/app` | 設定工作目錄 |
| `/cwd clear:true` | 清除，回到純聊天模式 |
| `/cwd path:... project_settings:true` | 同時讀取專案裡的 `CLAUDE.md` 和 `.claude/` 設定 |

- 路徑必須是絕對路徑，而且在 `config.yaml` 的 `workspaceRoots` 底下（symlink 會先解析再檢查）
- 設定或清除工作目錄後，這個頻道會從新的 session 開始
- 專案設定可以定義 hook（會自動執行的指令），**只對你信任的專案開啟 `project_settings`**

## 權限確認

讀檔、搜尋、讀網頁不需要確認。編輯檔案、執行指令等動作，bot 會先送出確認訊息：

| 按鈕 | 效果 |
|---|---|
| **允許** | 只允許這一次 |
| **這個 session 都允許** | 之後同類動作不再詢問。指令以第一個字為單位（允許 `npm test` 等於允許所有 `npm` 開頭的指令），其他工具以工具為單位。`/new` 後重新計算 |
| **拒絕** | 拒絕，Claude 會收到被拒絕的訊息並改變做法 |
| **看更多** | 顯示完整的指令或修改內容 |

- 只有發起這個回合的人、這個頻道的 Admin 和 Owner 能按
- 5 分鐘沒人回應就自動拒絕（`limits.permissionTimeoutMs`）

### 權限模式（`/mode`）

| 模式 | 誰能設定 | 行為 |
|---|---|---|
| `default` | User | 照上面的方式逐一確認 |
| `plan` | User | Claude 只提出計畫，不動手 |
| `acceptEdits` | Admin | 修改檔案自動允許，執行指令仍要確認 |
| `bypassPermissions` | Owner | 全部自動允許。設定時要再按一次確認，之後每則回覆都會顯示 ⚠️ 提醒 |

`bypassPermissions` 等於讓 Claude 在工作目錄裡做任何事，只在你清楚風險時使用。

## Claude Code 的指令

以 `!` 開頭的訊息會當成 Claude Code 的 slash command，例如：

- `!compact`：壓縮對話，釋放上下文空間
- `!review`：請 Claude 審查目前的修改
- 專案自訂的指令（`.claude/commands/` 裡的）

`config.yaml` 的 `passthrough` 可以關閉這個功能、改前綴，或限制只能用哪些指令。

## 附件

直接在訊息裡附上檔案：

- 圖片（PNG、JPEG、GIF、WebP）：Claude 直接看
- 其他檔案：存到 bot 的資料目錄，Claude 需要時自己讀取
- 單一檔案上限 25 MB（`limits.attachmentMaxBytes`；Telegram 另有 20 MB 的限制）

Claude 也能把工作目錄裡的檔案傳回聊天室，例如「把產生的報表傳給我」。bot 的設定檔、資料庫、`.env` 和金鑰檔一律不會傳送。

## 卡住或出錯時

- 90 秒完全沒有進展時，回覆會顯示「似乎卡住了」和 **中斷** 按鈕（等待你確認的時間不算）
- 單一回合超過 30 分鐘會自動中斷（`limits.turnTimeoutMs`）
- 可以重試的錯誤會附上 **重試** 按鈕，按下後重新送出同一則訊息
- 隨時可以用 `/stop` 中斷
