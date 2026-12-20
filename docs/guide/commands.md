# 指令一覽

所有指令都在同一個指令底下：預設是 `/coffee`，可以用 `config.yaml` 的 `commands.name` 改成別的名字，例如改成 `claude` 之後就是 `/claude new`、`/claude session list`。這頁的範例都用 `/coffee`。

忘記指令時：

- `/coffee help` 列出**你在這裡能用的**指令
- 只打 `/coffee` 或 `/coffee session` 這種一半的指令，也會列出可以接什麼
- 打錯字時 bot 會告訴你找不到，並附上清單

## 怎麼輸入

這頁的寫法是 `/coffee 指令 <必填> [選填]`。

| 平台 | 輸入方式 |
|---|---|
| Discord | 打 `/coffee`，從選單選子指令（例如 `session` → `assign`），再填參數欄位 |
| Telegram、Slack | 直接打完整的一行：`/coffee session assign aaaa1111`、`/coffee stop all` |

Telegram、Slack 的參數規則：

- 最主要的參數直接寫：`/coffee model claude-opus-5-5`、`/coffee system set 用英文回答`
- 開關類參數寫名字就是開啟：`/coffee stop all`、`/coffee session list all`
- 其他參數寫成 `名稱:值`：`/coffee new title:重構登入`

## 身分

指令旁標的身分是**最低**需要的身分，Owner 什麼都能用。

| 身分 | 是誰 |
|---|---|
| Owner | `config.yaml` 的 `owners` |
| Admin | 被 Owner 用 `/coffee member admin` 指定的人，只在那個頻道 |
| User | 頻道開放後，能在那個頻道使用 bot 的人 |

詳見[存取控制](./access)。

## 基本

和 Claude 對話、管理這個頻道目前的對話。

| 指令 | 身分 | 用途 |
|---|---|---|
| `/coffee chat <content>` | User | 和 Claude 說話，效果和 @bot 一樣 |
| `/coffee new [title]` | User | 開始新的對話，可以順便取名。舊的對話可以用 `session list` 找回 |
| `/coffee stop [all]` | User | 中斷 Claude 目前的回覆；加 `all` 一併清空排隊中的訊息 |
| `/coffee status` | User | 這個頻道目前的模型、權限模式、工作目錄、費用與 session ID |
| `/coffee model [name]` | User | 切換模型，可以用別名（`opus`、`sonnet`、`haiku`）或完整 ID（`claude-opus-5-5`）；不存在的模型會被拒絕並列出可用的模型。不帶參數時顯示目前的模型 |
| `/coffee mode [mode]` | User | 切換權限模式；不帶參數時顯示目前的模式（見下方） |
| `/coffee usage` | Owner | 今天、本週（週一起算）、本月花了多少錢 |
| `/coffee pause` | Owner | 暫停 bot：所有頻道和私訊的新訊息都不交給 Claude，排程與提醒到時間也跳過。已經在跑或排隊中的回合會跑完。重啟後仍維持暫停（[說明](./operations#暫停所有頻道)） |
| `/coffee resume` | Owner | 恢復 bot，繼續回應訊息 |
| `/coffee reload` | Owner | 重新讀取 `config.yaml`，不用重啟 bot。設定檔有錯就整份不套用；只能在啟動時決定的設定（平台、指令名稱、排程器等）會列出來，要重啟才生效（[說明](./operations#重新讀取設定檔)） |
| `/coffee help` | User | 列出你能用的指令 |

### 權限模式（`mode`）

Claude 修改檔案、執行指令之前要不要先問你，詳見[工作目錄與權限](./workspace#權限模式)。

| 模式 | 身分 | 行為 |
|---|---|---|
| `default` | User | 每次都先問（預設） |
| `plan` | User | Claude 只提出計畫，不動手 |
| `acceptEdits` | Admin | 修改檔案不用問，執行指令仍要問 |
| `auto` | Admin | Claude Code 的自動模式：Claude 判斷安全的動作直接執行，有風險的才問 |
| `bypassPermissions` | Owner | 什麼都不問。設定時要再按一次確認 |

## session：舊的對話

每次 `new`（或工作目錄改變）都會開始新的對話，舊的會留在清單裡，可以接回來。詳見[舊對話與電腦上的 claude](./sessions)。

| 指令 | 身分 | 用途 |
|---|---|---|
| `/coffee session list [all]` | User | 列出這個伺服器最近的對話；`all` 列出所有伺服器與私訊（Owner） |
| `/coffee session show <id>` | User | 顯示完整的 session ID，以及在電腦上用 `claude --resume` 接續的指令 |
| `/coffee session assign <id>` | Admin | 把一段舊對話接回到這個頻道。其他頻道的、工作目錄不同的，或電腦上用 `claude` 開的 session 需要 Owner |
| `/coffee session delete <id>` | Admin | 從清單刪除一段對話。其他頻道的需要 Owner |

`id` 是清單上的 8 碼，只打前 4 碼以上也可以。

## system：固定指示

每次對話開始時都會交給 Claude 的指示，例如「用英文回答」「回答要簡短」。

| 指令 | 身分 | 用途 |
|---|---|---|
| `/coffee system show` | Admin | 查看這個頻道的固定指示 |
| `/coffee system set <content>` | Admin | 設定固定指示，下一段新對話開始生效 |
| `/coffee system clear` | Admin | 清除固定指示 |

## cwd：工作目錄

沒有工作目錄的頻道是純聊天模式，Claude 碰不到你的檔案。設定之後 Claude 能在那個目錄讀寫檔案、執行指令。

| 指令 | 身分 | 用途 |
|---|---|---|
| `/coffee cwd show` | Owner | 查看這個頻道的工作目錄 |
| `/coffee cwd set <path>` | Owner | 設定工作目錄（絕對路徑，必須在 `workspaceRoots` 底下） |
| `/coffee cwd clear` | Owner | 清除，回到純聊天模式 |
| `/coffee cwd project <on\|off>` | Owner | 是否讀取專案的 `CLAUDE.md` 與 `.claude/` 設定。只對信任的專案開啟 |

`set`、`clear`、`project` 會改變 Claude 看到的環境，所以執行後這個頻道會從新的對話開始。

## channel：開放頻道

在要設定的頻道裡執行。**沒開放的頻道 bot 完全不回應。**

| 指令 | 身分 | 用途 |
|---|---|---|
| `/coffee channel show` | Owner | 查看這個頻道的設定、使用者與 Admin |
| `/coffee channel on` | Owner | 開放這個頻道 |
| `/coffee channel off` | Owner | 關閉這個頻道 |
| `/coffee channel mention <on\|off>` | Owner | `on`：要 @bot 才回應（預設）；`off`：頻道裡每則訊息都交給 Claude |
| `/coffee channel memory <on\|off\|default>` | Owner | 是否讓 Claude 讀寫 Claude Code 的記憶；`default` 照 `config.yaml` 的 `defaults.memory`（預設開） |
| `/coffee channel footer <on\|off\|default>` | Owner | 回答最後是否顯示「✅ 完成 · 5 秒 · $0.04」；`default` 照 `config.yaml` 的 `defaults.footer` |
| `/coffee channel reply <live\|final\|quiet\|default>` | Owner | 回答的顯示方式：`live` 邊寫邊顯示、`final` 完成時才放上文字、`quiet` 只顯示正在輸入，完成才送出；`default` 照 `defaults.replyStyle`（見[換一種顯示方式](./usage#換一種顯示方式)） |
| `/coffee channel skip <on\|off\|default>` | Owner | 是否讓 Claude 自己判斷某些訊息不需要回覆（[說明](./usage#讓-claude-自己決定要不要回)）；`default` 照 `defaults.skipReply`（預設關） |
| `/coffee channel history <on\|off\|default>` | Owner | 是否讓 Claude 自己讀取聊天室之前的訊息（[說明](./usage#讓-claude-看聊天室裡的其他訊息)）；`default` 照 `defaults.chatHistory` |
| `/coffee channel bots <on\|off> [limit]` | Owner | 是否回應其他 bot 與 app 的訊息（預設 `off`）。`limit`：連續回應幾則 bot 訊息後要等有人發言（1–9999，`-1` 不限制；不填照 `config.yaml`，預設 5）。見[存取控制](./access#其他-bot-與-app) |

## member：誰能用這個頻道

`user` 可以填 @提及、使用者 ID，或 `discord:123…` 這種完整寫法。Telegram 請用數字 ID。

| 指令 | 身分 | 用途 |
|---|---|---|
| `/coffee member list` | Owner | 查看使用者名單與 Admin |
| `/coffee member add <user>` | Owner | 加入使用者名單 |
| `/coffee member remove <user>` | Owner | 從使用者名單移除 |
| `/coffee member admin <user>` | Owner | 指定為這個頻道的 Admin |
| `/coffee member unadmin <user>` | Owner | 取消 Admin |

**名單是空的時候，頻道裡任何人都能用**；加入第一個人之後，就只有名單上的人（以及 Admin、Owner）可以用。

## dm：私訊

私訊的設定對所有平台的私訊一體適用。Owner 一定可以私訊 bot。

| 指令 | 身分 | 用途 |
|---|---|---|
| `/coffee dm show` | Owner | 查看私訊政策與名單 |
| `/coffee dm policy <pairing\|allowlist\|off>` | Owner | `allowlist`：只限名單（預設）；`pairing`：陌生人可以用驗證碼申請；`off`：只有 Owner |
| `/coffee dm allow <user>` | Owner | 允許某人私訊 bot |
| `/coffee dm remove <user>` | Owner | 取消某人的私訊權限 |
| `/coffee dm pair <code>` | Owner | 核准陌生人私訊時收到的 6 碼驗證碼 |

## schedule、remind：排程與提醒

需要在 `config.yaml` 設定 `scheduler.enabled: true` 才會出現。

| 指令 | 身分 | 用途 |
|---|---|---|
| `/coffee remind add <when> <task>` | User | 新增單次提醒，`when` 例如 `30m`、`09:00`、`2026-12-20 09:00` |
| `/coffee remind list` / `remove <id>` | User / 建立的人或 Admin | 查看、取消提醒 |
| `/coffee schedule add <when> <task>` | Admin | 新增週期性排程，`when` 例如 `平日 09:00`、`每週一 10:00`、cron |
| `/coffee schedule list` / `remove <id>` | User / 建立的人或 Admin | 查看、刪除排程 |
| `/coffee schedule pause` / `resume` / `run <id>` | Admin | 暫停、恢復、馬上執行一次 |

詳細說明見[排程與提醒](./scheduler)。

## ban：完全無視的人

被 ban 的人（或 bot），bot 會直接無視他在**所有頻道和私訊**的訊息、指令和按鈕，不會有任何回應，即使他在使用者名單或 Admin 名單上也一樣。Owner 不能被 ban。詳見[存取控制](./access#ban-完全無視某人)。

| 指令 | 身分 | 用途 |
|---|---|---|
| `/coffee ban add <user>` | Owner | ban 一個人或 bot |
| `/coffee ban remove <user>` | Owner | 解除 ban |
| `/coffee ban list` | Owner | 查看被 ban 的人 |

## 不是 bot 指令的東西

以 `!` 開頭的訊息會交給 Claude Code 當成它自己的指令，例如 `!compact`、`!review`。見[和 Claude 對話](./usage#claude-code-自己的指令)。
