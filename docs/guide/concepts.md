# 運作方式

這頁用五分鐘說明 bot 怎麼運作、會用到哪些名詞。先看過，後面的設定會比較好懂。

## 整體架構

```
Discord ──┐
Telegram ─┼─> bot（一個 Node.js 程式）──> Claude Code（每個頻道一個）
Slack ────┘        │
                   └── SQLite：頻道設定、對話紀錄、費用、排程
```

bot 跑在**你自己的機器**上：連線到聊天平台，把頻道裡的訊息交給 Claude Code，再把回覆即時寫回聊天室。Claude Code 也在你的機器上執行，讀寫的是你機器上的檔案。

## 名詞

| 名詞 | 意思 |
|---|---|
| **頻道** | Discord 的文字頻道、Telegram 的群組或私訊、Slack 的 channel。討論串屬於它的上層頻道 |
| **session（對話）** | 一段有上下文的 Claude Code 對話。每個頻道同時有一段，`/coffee new` 換一段新的 |
| **工作目錄** | 允許 Claude 讀寫的專案目錄。沒設定的頻道是純聊天 |
| **回答（回合）** | 從你送出訊息到 Claude 回覆完成的一次往返 |
| **Owner / Admin / User** | 三種身分，決定誰能做什麼（見下方） |
| **`/coffee`** | 所有 bot 指令的開頭，名字可以在 `config.yaml` 改 |

## 一個頻道一段對話

- 在頻道裡 @bot 提問，bot 在原地回覆，邊產生邊更新同一則訊息
- 同一個頻道的對話會延續上下文；同時送出的多則訊息會排隊，依序處理
- Claude 只收到對它說的話；回覆某則訊息時，那則訊息會一起給它，需要時它也能自己讀聊天室前面的訊息（[說明](./usage#讓-claude-看聊天室裡的其他訊息)）
- `/coffee new` 開始新的對話，舊的留在清單裡，可以[再接回來](./sessions)
- bot 重新啟動、或對話閒置太久被釋放後，下一則訊息會自動接續

## 兩種模式：純聊天與工作目錄

| | 純聊天（預設） | 有工作目錄 |
|---|---|---|
| 怎麼進入 | 頻道開放後就是這個模式 | Owner 執行 `/coffee cwd set` |
| Claude 能做的事 | 搜尋網路、讀網頁 | 讀寫檔案、搜尋程式碼、執行指令 |
| 適合 | 問答、討論、整理資料 | 寫程式、除錯、看 log |

工作目錄只能設定在 `config.yaml` 的 `workspaceRoots` 底下，Claude 碰不到其他地方。詳見[工作目錄與權限](./workspace)。

## 有風險的動作會先問你

讀檔、搜尋不需要確認。編輯檔案、執行指令前，bot 會在聊天室送出「允許」、「這個 session 都允許」、「拒絕」按鈕，5 分鐘沒人回應就自動拒絕。`/coffee mode` 可以調整確認的程度，例如 `plan` 只讓 Claude 提計畫、不動手。

## 誰可以用：三種身分

| 身分 | 怎麼成為 | 能做什麼 |
|---|---|---|
| **Owner** | 寫在 `config.yaml` 的 `owners` | 全部：開放頻道、設定工作目錄、管理名單、查看費用、暫停整個 bot |
| **Admin** | Owner 用 `/coffee member admin` 指定，每個頻道各自設定 | 一般使用，加上固定指示、`acceptEdits` / `auto` 模式、排程、接回這個頻道的舊對話 |
| **User** | 頻道開放後，在使用者名單內（名單空白時就是頻道裡所有人） | 對話、`new`、`stop`、`model`、提醒等 |

**所有頻道預設都是關閉的**，bot 不會回應。Owner 要到每個想用的頻道執行 `/coffee channel on`。私訊有另外的規則，見[存取控制](./access)。

## 和電腦上的 claude 共用

bot 用的就是你機器上的 Claude Code，所以：

- 聊天室的對話可以在電腦上用 `claude --resume` 繼續，電腦上的對話也能接到聊天室
- Claude Code 的記憶（`~/.claude/projects/<目錄>/memory/`）兩邊共用

詳見[舊對話與電腦上的 claude](./sessions)。

## 費用

每個回答的費用都會記錄。Owner 用 `/coffee usage` 查看今天、本週、本月的總額；費用上限是 `limits.maxBudgetUsdPerTurn`（預設 5 美元，`-1` 表示不限制），它算的是同一個 Claude Code 程序啟動以來的累計，詳見[設定](./configuration#limits-上限與逾時)。

怎麼計費取決於 Claude Code 的登入方式：用 API key 依用量計費；用 Claude 訂閱帳號登入時，計入訂閱的使用額度。

## 下一步

[快速開始](./getting-started)：用 Discord 把 bot 跑起來。
