# 運作方式

這頁用五分鐘說明 bot 的運作方式。架設前先看過，後面的設定會比較好懂。

## 整體架構

```
Discord ─┐
Telegram ─┼─> bot（一個 Node.js 程序）──> Claude Code（每個頻道一個）
Slack ───┘          │
                    └── SQLite：頻道設定、session 紀錄、費用
```

bot 跑在你自己的機器上，連線到各聊天平台，把頻道裡的訊息交給 Claude Code，再把回覆即時寫回聊天室。Claude Code 在你的機器上執行，讀寫的也是你機器上的檔案。

## 一個頻道就是一個 session

- 在頻道裡 @bot 提問，bot 會在原地回覆，邊產生邊更新同一則訊息
- 同一個頻道裡的對話會延續上下文；討論串裡 @bot 也屬於上層頻道的 session
- `/claude new` 清除上下文，重新開始（指令名稱可以改，見[指令一覽](./commands)）
- bot 重新啟動、或 session 閒置太久被釋放後，下次發言會自動接續之前的對話
- 同一個頻道同時送出多則訊息時會排隊，依序處理

## 兩種模式：聊天與工作目錄

| | 純聊天（預設） | 有工作目錄 |
|---|---|---|
| 怎麼進入 | 頻道開放後就是這個模式 | Owner 執行 `/claude cwd set` 指定目錄 |
| 能用的工具 | 網路搜尋、讀網頁 | 讀寫檔案、執行指令、搜尋程式碼等 |
| 適合 | 問答、討論 | 在專案裡寫程式、除錯、看 log |

工作目錄只能設定在 `config.yaml` 的 `workspaceRoots` 底下，避免 Claude 碰到其他地方。

## 有風險的動作會先問你

讀檔、搜尋不需要確認。編輯檔案、執行指令這類動作，bot 會在聊天室送出確認訊息，附上「允許」、「這個 session 都允許」、「拒絕」按鈕。沒人回應時，5 分鐘後自動拒絕。

`/claude mode` 可以調整確認的程度，例如 `plan` 只讓 Claude 提計畫、不動手。詳見[使用方式](./usage#權限確認)。

## 誰可以用：三種身分

| 身分 | 怎麼成為 | 能做什麼 |
|---|---|---|
| **Owner** | 寫在 `config.yaml` 的 `owners` | 全部：開放頻道、設定工作目錄、管理名單、查看費用 |
| **Admin** | Owner 用 `/claude member admin` 指定（每個頻道各自設定） | 一般使用，加上 `system` 固定指示、`acceptEdits` 模式、接回這個頻道的舊對話 |
| **User** | 頻道開放後，在名單內（名單空白時就是頻道裡所有人） | 對話、`new`、`stop`、`model` 等 |

**所有頻道預設都是關閉的**，bot 不會回應。Owner 要到每個想用的頻道執行 `/claude channel on` 開放。私訊另外有自己的規則，見[存取控制](./access)。

## 費用

每個回合都會記錄 Claude 的費用。Owner 可以用 `/claude usage` 查看今天、本週、本月的總額，單一回合的上限是 `limits.maxBudgetUsdPerTurn`（預設 5 美元）。

費用怎麼計算，取決於你讓 Claude Code 用哪種方式登入：API key 依用量計費；用 Claude 訂閱帳號登入時，使用量計入訂閱的額度。

## 下一步

[快速開始](./getting-started)：用 Discord 把 bot 跑起來。
