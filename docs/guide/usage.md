# 使用方式

## 對話

- 在開放的頻道裡 **@bot**，或**回覆** bot 的訊息，就是在對 Claude 說話。設定 `no_mention` 的頻道不用 @
- 也可以用 `/coffee chat 內容`，效果和 @bot 一樣
- bot 會在原地回覆，邊產生邊更新同一則訊息。上方的狀態列顯示目前在做什麼，以及最近用了哪些工具
- 回覆太長時會自動分成多則訊息
- 完成後狀態列顯示「✅ 完成 · 5 秒 · $0.04」。不想看到可以用 `/coffee channel footer off` 關掉（預設值在 `config.yaml` 的 `defaults.footer`）
- 回合花超過 30 秒時，完成後 bot 會另外 @ 你，讓你收到通知
- Claude 還在回覆時送出的新訊息會排隊，狀態列顯示排在第幾位

同一個頻道的對話會延續上下文。想換話題時用 `/coffee new` 重新開始。

## 指令

所有指令都在 `/coffee` 底下（名字可以用 `commands.name` 改），例如 `/coffee new`、`/coffee stop`。`/coffee help` 會列出你能用的指令，完整說明見[指令一覽](./commands)。

最常用的幾個：

| 指令 | 用途 |
|---|---|
| `/coffee new` | 開始新的對話 |
| `/coffee stop` | 中斷 Claude 目前的回覆 |
| `/coffee status` | 目前的模型、模式、工作目錄與費用 |
| `/coffee model claude-opus-5-5` | 切換模型 |
| `/coffee session list` | 找回之前的對話 |

## 管理 session

每次 `/coffee new`（或改變工作目錄）都會開始一段新的對話，舊的對話不會消失，可以隨時接回來。

| 指令 | 誰能用 | 效果 |
|---|---|---|
| `/coffee session list` | User | 列出這個伺服器最近的 session（私訊中只列出自己的） |
| `/coffee session list all` | Owner | 列出所有伺服器與私訊的 session |
| `/coffee session assign aaaa1111` | Admin／Owner | 把那個 session 接回到這個頻道，下一則訊息延續當時的對話 |
| `/coffee session delete aaaa1111` | Admin／Owner | 從清單中刪除那個 session |

清單長這樣：

```
**Session**（3 個）
`bbbb2222` 寫測試 · 📁 my-app · 剛剛 · ▶ 這個頻道
`aaaa1111` 幫我看登入的錯誤 · 📁 my-app · 2 小時前
`cccc3333` 週報 · 💬 聊天 · 3 天前 · ▶ #general
```

- **ID**：前面的 8 碼。輸入時只要前 4 碼以上、不會跟別的 session 混淆即可
- **標題**：`/coffee new` 時取的標題；沒有設定時，取這段對話的第一則訊息
- **▶**：這個 session 目前在哪個頻道

### 權限

- 接回**這個頻道自己的**舊 session，而且工作目錄相同：Admin 就可以
- 接回**其他頻道**的 session，或**工作目錄不同**的 session：只有 Owner 可以
- 刪除這個頻道的 session：Admin；刪除其他頻道的：Owner

### 接回時會發生什麼

- 這個頻道目前的對話會被放回清單，之後也能再接回
- session 如果正在另一個頻道使用，會**移**到這個頻道，原本的頻道會收到通知，下一則訊息開始新的對話
- 工作目錄不同時，這個頻道會暫時使用那個 session 的工作目錄，直到 `/coffee new` 為止
- 純聊天的 session 不能接回到有設定工作目錄的頻道（先 `/coffee cwd clear`）
- 任何一邊還有回合在進行或排隊時，會拒絕執行，請等它結束或先 `/coffee stop`

刪除只會把 session 從清單移除；Claude Code 存在 `~/.claude/projects/` 的對話紀錄檔不會刪除。

## 和電腦上的 claude 互通

bot 背後跑的就是 Claude Code，所以聊天室的對話和你在電腦上用 `claude` 開的對話是同一種東西，可以互相接續，也共用記憶。

### 對話（session）

Claude Code 依**執行的目錄**存放對話：純聊天的頻道在 `chatSandboxDir`（沙盒），設了工作目錄的頻道在那個目錄。在電腦上要先 `cd` 到同一個目錄，`claude --resume` 的清單才會列出聊天室的對話（Claude Code 的清單本來只列出 CLI 開的 session，`config.yaml` 的 `defaults.showInClaudeResume` 讓 bot 的 session 也列進去，在 bot 回答過至少一次之後出現；之前建立、之後沒再用過的 session 可以用完整 ID 直接開）。

- **聊天室 → 電腦**：`/coffee session show <id>` 會給你完整的 ID 和可以直接複製的指令：
  ```
  cd '/home/you/projects/app' && claude --resume aaaa1111-…
  ```
  `/coffee status` 也會顯示目前對話的完整 ID
- **電腦 → 聊天室**：Owner 可以用 `/coffee session assign <id>` 把電腦上開的 session 接到這個頻道（ID 打前幾碼就好，`claude --resume` 的清單或 `~/.claude/projects/` 裡的檔名就是 ID）。那個 session 的目錄必須在 `workspaceRoots` 底下；在沙盒開的會當成純聊天

閒置超過 3 天（`limits.sessionRetentionDays`）的 session 會自動從清單刪除，佔用它的頻道會從新的對話開始。Claude Code 的紀錄檔不會刪除，用完整 ID 仍可以在電腦上開啟。

### 兩邊輪流用同一個 session

聊天室和電腦上的 `claude` 是兩個獨立的程式，各自把對話放在記憶體裡，不會即時同步：

- **電腦 → 聊天室**：會自動同步。bot 每次回答前會檢查紀錄檔，發現電腦上有新的對話，就重新載入再回答，聊天室會顯示「🔄 這個 session 在別處有新的對話，已重新載入後再回答」。
- **聊天室 → 電腦**：開著的 `claude` 看不到聊天室後來的對話。要接著用時，先離開 `claude`，再 `claude --resume <ID>` 重新打開（或在 `claude` 裡用 `/resume` 選同一個 session）。

::: warning 輪流，不要同時
兩邊都要從對方最新的一則接下去。如果開著舊的 `claude` 直接打字，它會從舊的地方接下去，對話會分岔；之後 bot 載入的是最新寫入的那一支，另一支的內容它就看不到了。
:::

### 記憶

Claude Code 會把值得記住的事寫進記憶（`~/.claude/projects/<目錄>/memory/`），之後的對話會自動讀取。bot 預設也會讀寫同一份記憶：

- 設了工作目錄的頻道，和你在那個目錄用 `claude` 共用記憶
- 純聊天的頻道共用沙盒的記憶，但**只能**讀寫記憶，碰不到其他檔案
- 讀寫記憶不會跳出確認按鈕
- 想記住什麼可以直接說，例如「記住：這個專案用 pnpm」

用 `/coffee channel memory off` 關閉這個頻道的記憶（`default` 回到 `config.yaml` 的設定），會從新的 session 開始。頻道裡的人說的話都可能被寫進記憶，之後也會影響你在電腦上的 `claude`，只在信任的頻道開啟。

## 工作目錄

沒有設定工作目錄的頻道是**純聊天模式**：Claude 只能搜尋網路、讀網頁，不會碰到你的檔案。

Owner 設定工作目錄後，Claude 就能在那個目錄裡讀寫檔案、執行指令：

| 指令 | 效果 |
|---|---|
| `/coffee cwd set /home/you/projects/app` | 設定工作目錄 |
| `/coffee cwd clear` | 清除，回到純聊天模式 |
| `/coffee cwd project on` | 讀取專案裡的 `CLAUDE.md` 和 `.claude/` 設定 |
| `/coffee cwd show` | 查看目前的設定 |

- 路徑必須是絕對路徑，而且在 `config.yaml` 的 `workspaceRoots` 底下（symlink 會先解析再檢查）
- 設定或清除工作目錄後，這個頻道會從新的 session 開始
- 專案設定可以定義 hook（會自動執行的指令），**只對你信任的專案開啟 `cwd project`**

## 權限確認

讀檔、搜尋、讀網頁不需要確認。編輯檔案、執行指令等動作，bot 會先送出確認訊息：

| 按鈕 | 效果 |
|---|---|
| **允許** | 只允許這一次 |
| **這個 session 都允許** | 之後同類動作不再詢問。指令以第一個字為單位（允許 `npm test` 等於允許所有 `npm` 開頭的指令），其他工具以工具為單位。`/coffee new` 後重新計算 |
| **拒絕** | 拒絕，Claude 會收到被拒絕的訊息並改變做法 |
| **看更多** | 顯示完整的指令或修改內容 |

- 只有發起這個回合的人、這個頻道的 Admin 和 Owner 能按
- 5 分鐘沒人回應就自動拒絕（`limits.permissionTimeoutMs`）

### 權限模式（`/coffee mode`）

| 模式 | 誰能設定 | 行為 |
|---|---|---|
| `default` | User | 照上面的方式逐一確認（預設） |
| `plan` | User | Claude 只提出計畫，不動手 |
| `acceptEdits` | Admin | 修改檔案自動允許，執行指令仍要確認 |
| `auto` | Admin | Claude Code 的自動模式：Claude 判斷安全的動作直接執行，有風險的才跳出確認 |
| `bypassPermissions` | Owner | 全部自動允許。設定時要再按一次確認，之後每則回覆都會顯示 ⚠️ 提醒 |

用 `/coffee mode plan` 這樣切換，`/coffee mode` 不帶參數會顯示目前的模式。`bypassPermissions` 等於讓 Claude 在工作目錄裡做任何事，只在你清楚風險時使用。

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
- 隨時可以用 `/coffee stop` 中斷
