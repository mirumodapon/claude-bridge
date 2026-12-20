# 舊對話與電腦上的 claude

bot 背後跑的就是 Claude Code。聊天室裡的每段對話（session）都可以找回來、接到別的頻道，也能在你電腦上的 `claude` 裡繼續；記憶也是共用的。

## 找回舊的對話

每次 `/coffee new`（或改變工作目錄）都會開始一段新的對話。舊的不會消失，留在清單裡：

```
/coffee session list
```

```
**Session**（3 個）
`bbbb2222` 寫測試 · 📁 my-app · 剛剛 · ▶ 這個頻道
`aaaa1111` 幫我看登入的錯誤 · 📁 my-app · 2 小時前
`cccc3333` 週報 · 💬 聊天 · 3 天前 · ▶ #general
```

- **ID**：前面的 8 碼。輸入時打前 4 碼以上、不會跟別的混淆就好
- **標題**：`/coffee new` 時取的名字；沒取名時用第一則訊息
- **📁 / 💬**：有工作目錄 / 純聊天
- **▶**：目前在哪個頻道使用

| 指令 | 誰能用 | 效果 |
|---|---|---|
| `/coffee session list` | User | 這個伺服器最近的對話（私訊中只列出自己的） |
| `/coffee session list all` | Owner | 所有伺服器與私訊的對話 |
| `/coffee session show <id>` | User | 完整的 session ID，和在電腦上接續的指令 |
| `/coffee session assign <id>` | Admin | 把那段對話接回這個頻道，下一則訊息延續當時的內容 |
| `/coffee session delete <id>` | Admin | 從清單刪除 |

### 接回對話的規則

- **這個頻道自己的**、工作目錄相同的舊對話：Admin 就能接回
- **其他頻道的**、**工作目錄不同的**、或**電腦上 `claude` 開的**：只有 Owner 能接回
- 這個頻道目前的對話會放回清單，之後還能再接回
- 那段對話如果正在別的頻道使用，會**移**過來；原本的頻道會收到通知，下一則訊息開始新的對話
- 工作目錄不同時，這個頻道會暫時使用那段對話的工作目錄，直到 `/coffee new` 為止
- 純聊天的對話不能接到有工作目錄的頻道（先 `/coffee cwd clear`）
- 任何一邊還有回答在進行或排隊時會拒絕，等它結束或先 `/coffee stop`

### 自動清理

閒置超過 3 天（`limits.sessionRetentionDays`，`0` 或 `-1` 表示不清理）的對話會從清單刪除，佔用它的頻道下一則訊息會開始新的對話。刪除只影響清單；Claude Code 存在 `~/.claude/projects/` 的紀錄檔不會被刪除，用完整 ID 仍然可以在電腦上打開。

## 在電腦上繼續聊天室的對話

Claude Code 依**執行的目錄**存放對話：

- 有工作目錄的頻道 → 那個工作目錄
- 純聊天的頻道 → `config.yaml` 的 `chatSandboxDir`（沙盒）

所以在電腦上要先 `cd` 到同一個目錄，`claude --resume` 才找得到。最簡單的方式是在頻道裡執行 `/coffee session show <id>`，它會給你一行可以直接複製的指令：

```sh
cd '/home/you/projects/app' && claude --resume aaaa1111-2222-3333-4444-555555555555
```

`/coffee status` 也會顯示目前對話的完整 ID。

::: info 為什麼 claude --resume 的清單看得到 bot 的對話
Claude Code 的清單原本只列出 CLI 開的對話。`config.yaml` 的 `defaults.showInClaudeResume`（預設開啟）會在 bot 每次回答後，把那段對話的紀錄標記成 CLI 開的，所以 bot 回答過至少一次的對話就會出現在清單裡。
:::

## 把電腦上的對話接到聊天室

Owner 可以把電腦上用 `claude` 開的對話接到頻道：

```
/coffee session assign 1a2b3c4d
```

ID 打前幾碼就好；`claude --resume` 的清單、或 `~/.claude/projects/` 裡的檔名就是 ID。那段對話的目錄必須在 `workspaceRoots` 底下；在沙盒開的會當成純聊天。

## 兩邊輪流使用同一段對話

聊天室和電腦上的 `claude` 是兩個獨立的程式，各自把對話放在記憶體裡，**不會即時同步**：

| 方向 | 怎麼同步 |
|---|---|
| 電腦 → 聊天室 | **自動**。bot 每次回答前會檢查紀錄檔，發現電腦上有新的對話，就重新載入再回答，聊天室會顯示「🔄 這個 session 在別處有新的對話，已重新載入後再回答」 |
| 聊天室 → 電腦 | **手動**。開著的 `claude` 看不到聊天室後來的對話，要先離開 `claude`，再 `claude --resume <ID>` 重新打開（或在 `claude` 裡用 `/resume`） |

::: warning 輪流，不要同時
兩邊都要從對方最新的一則接下去。開著舊的 `claude` 直接打字，它會從舊的地方接下去，對話就會分岔；之後 bot 載入的是最新寫入的那一支，另一支的內容它看不到。
:::

## 記憶

Claude Code 會把值得記住的事寫進記憶（`~/.claude/projects/<目錄>/memory/`），之後的對話會自動讀取。bot 預設也讀寫同一份記憶：

- 有工作目錄的頻道，和你在那個目錄用 `claude` 共用記憶
- 純聊天的頻道共用沙盒的記憶；這時 Claude **只能**讀寫記憶檔，碰不到其他檔案
- 讀寫記憶不會跳出確認按鈕
- 想讓它記住什麼可以直接說，例如「記住：這個專案用 pnpm」

用 `/coffee channel memory off` 關閉這個頻道的記憶，`default` 回到 `config.yaml` 的 `defaults.memory`。切換後會從新的對話開始。

::: warning 只在信任的頻道開啟記憶
頻道裡任何人說的話都可能被寫進記憶，之後也會影響你在電腦上使用的 `claude`。
:::
