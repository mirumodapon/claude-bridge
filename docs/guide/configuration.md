# 設定說明

bot 的設定分成兩個檔案，都放在 repo 根目錄，都不要 commit：

| 檔案 | 放什麼 | 範本 |
|---|---|---|
| `.env` | token 等機密、資料目錄、log 等級 | `.env.example` |
| `config.yaml` | 誰是 Owner、工作目錄、預設模型、各種上限 | `config.example.yaml` |

```sh
cp .env.example .env && chmod 600 .env
cp config.example.yaml config.yaml
```

啟動時會檢查兩個檔案，有錯誤（缺少必填值、打錯 key、數值不合法）就列出**所有**問題後結束，不會帶著錯誤設定執行。

## 最小設定（只用 Discord）

`.env`：

```sh
DISCORD_BOT_TOKEN=你的 bot token
DISCORD_APP_ID=你的 Application ID
```

`config.yaml`：

```yaml
owners:
  - discord:123456789012345678   # 你自己的 Discord 使用者 ID
workspaceRoots:
  - /home/you/projects           # cwd set 只能指到這些目錄底下
chatSandboxDir: /home/you/.cache/claude-bridge/sandbox
```

其他值都有預設。改完後 `pnpm build && pnpm start`，再到要用的頻道執行 `/coffee channel on`。

## 怎麼找使用者 ID

`owners` 和各種名單都用 `<平台>:<使用者 ID>` 的格式。

| 平台 | 格式 | 怎麼找 |
|---|---|---|
| Discord | `discord:123456789012345678` | 設定 → 進階 → 開啟「開發者模式」，在自己的頭像上按右鍵 →「複製使用者 ID」 |
| Telegram | `telegram:12345678` | 私訊 [@userinfobot](https://t.me/userinfobot)；或設 `LOG_LEVEL=debug` 後私訊 bot，log 的 `message ignored` 會帶出你的 `userId` |
| Slack | `slack:U0123ABCD` | 點自己的頭像 →「個人檔案」→ ⋮ →「複製成員 ID」 |

在頻道裡用 `/coffee member add` 這類指令時可以直接 @ 對方，不必手動找 ID。

## `.env`

| 變數 | 必填 | 說明 |
|---|---|---|
| `DISCORD_BOT_TOKEN`、`DISCORD_APP_ID` | 啟用 Discord 時 | Developer Portal 的 bot token 與 Application ID |
| `DISCORD_DEV_GUILD_ID` | | 只把 slash command 註冊到這個伺服器，更新立即生效（開發用） |
| `TELEGRAM_BOT_TOKEN` | 啟用 Telegram 時 | @BotFather 給的 token |
| `SLACK_BOT_TOKEN`、`SLACK_APP_TOKEN` | 啟用 Slack 時 | `xoxb-` 與 `xapp-`（Socket Mode）token |
| `ANTHROPIC_API_KEY` | | Claude 的 API key。不填時沿用這台機器上 Claude Code 的登入（先執行過 `claude` 並登入） |
| `BRIDGE_CONFIG` | | `config.yaml` 的路徑，預設 `./config.yaml` |
| `BRIDGE_DATA_DIR` | | 資料庫與附件的目錄，預設 `./data` |
| `CLAUDE_CONFIG_DIR` | | Claude Code 存放 session 與記憶的目錄，預設 `~/.claude`。和 Claude Code 本身用同一個變數 |
| `LOG_LEVEL` | | `trace`、`debug`、`info`（預設）、`warn`、`error`、`fatal` |
| `BRIDGE_HEALTH_PORT` | | 設定後在這個 port 提供 `GET /healthz` |

空值等於沒設定。相對路徑以 repo 根目錄為準（`pnpm start` 和 `pnpm dev` 都在根目錄執行 bot）。

## `config.yaml`

未知的 key 會被拒絕，避免打錯字而沒發現。

改完後，Owner 可以用 `/coffee reload` 讓 bot 重新讀取，大部分設定不用重啟就會生效（哪些要重啟見[重新讀取設定檔](./operations#重新讀取設定檔)）。

### 必填

| 欄位 | 說明 |
|---|---|
| `owners` | 擁有全部權限的使用者，可以在任何頻道用所有指令 |
| `chatSandboxDir` | 沒有設定工作目錄的頻道（純聊天）使用的目錄，不存在會自動建立 |

### 工作目錄

| 欄位 | 預設 | 說明 |
|---|---|---|
| `workspaceRoots` | `[]` | `/coffee cwd set` 只能指到這些目錄底下（會先解析 symlink 再檢查）。空白表示不能設定工作目錄，所有頻道都只能聊天 |

### `defaults`：Claude Code 的預設值

| 欄位 | 預設 | 說明 |
|---|---|---|
| `model` | `claude-sonnet-5-5` | 預設模型，頻道裡可以用 `/coffee model` 改 |
| `permissionMode` | `default` | `default`（每次詢問）、`acceptEdits`（自動允許改檔）、`plan`（只規劃不執行）、`auto`（Claude Code 的自動模式：判斷安全的動作直接執行）、`bypassPermissions`（全部自動允許，危險） |
| `allowedTools` | Read、Glob、Grep、Edit、Write、Bash、WebSearch、WebFetch | 有工作目錄的頻道能用的工具。讀取類工具自動允許，其他每次詢問 |
| `chatAllowedTools` | WebSearch、WebFetch | 純聊天頻道能用的工具 |
| `loadProjectSettings` | `false` | 是否載入工作目錄裡的 `CLAUDE.md` 和 `.claude/` 設定 |
| `memory` | `true` | 是否讓 Claude 讀寫 Claude Code 的記憶（和電腦上的 `claude` 共用），每個頻道可以用 `/coffee channel memory` 改。見[記憶](./sessions#記憶) |
| `footer` | `true` | 回答最後是否顯示「✅ 完成 · 5 秒 · $0.04」，每個頻道可以用 `/coffee channel footer` 改 |
| `linkPreviews` | `true` | bot 訊息裡的網址是否展開成預覽卡片（Discord、Telegram、Slack 都適用）。這個設定套用到所有頻道，沒有頻道指令可以改，改完要重啟 bot（`/coffee reload` 不會套用） |
| `replyStyle` | `live` | 回答的顯示方式：`live` 邊寫邊編輯、`final` 進度照常更新但完成時才放上文字、`quiet` 只顯示正在輸入，完成才送出。每個頻道可以用 `/coffee channel reply` 改 |
| `requireMention` | `true` | **之後開放**的頻道是否要 @bot 才回應。已經設定過的頻道不受影響，用 `/coffee channel mention` 改 |
| `allowBots` | `false` | **之後開放**的頻道是否回應其他 bot，已設定的頻道用 `/coffee channel bots` 改 |
| `systemPrompt` | `null` | 沒有用 `/coffee system set` 設定自己指示的頻道，使用這段固定指示 |
| `botMessagesInARow` | `5` | 開放其他 bot 的頻道，連續回應幾則 bot 訊息後要等有人發言（1–9999；`-1` 表示不限制，但兩個 bot 可能會一直互相回應），每個頻道可以用 `/coffee channel bots on <數量>` 改 |
| `chatHistory` | `true` | 讓 Claude 需要時自己讀取聊天室之前的訊息（Discord、Slack；Telegram 不支援），每個頻道可以用 `/coffee channel history` 改。回覆某則訊息時，那則訊息一律會交給 Claude |
| `skipReply` | `false` | 讓 Claude 判斷不需要回覆的訊息可以不回（見[讓 Claude 自己決定要不要回](./usage#讓-claude-自己決定要不要回)），每個頻道可以用 `/coffee channel skip` 改 |
| `showInClaudeResume` | `true` | 讓電腦上的 `claude --resume` 清單也列出 bot 的對話。見[在電腦上繼續聊天室的對話](./sessions#在電腦上繼續聊天室的對話) |

每個頻道設定都有預設值：`memory`、`footer`、`replyStyle`、`systemPrompt`、`model`、`permissionMode`、`loadProjectSettings` 在頻道沒有自己設定時隨時套用這裡的值；`requireMention`、`allowBots` 在頻道第一次被設定時決定。頻道開放與否沒有預設值，一律要 Owner 用 `/coffee channel on` 開放，避免 bot 一啟動就回應所有頻道。

### `limits`：上限與逾時

時間的單位都是毫秒。除了 `chatHistoryMaxMessages`，每一項都可以設成 `-1` 表示不限制，下表列出各項設成 `-1` 的效果。

| 欄位 | 預設 | 說明 | 設成 `-1` |
|---|---|---|---|
| `maxWarmSessions` | `8` | 同時保持啟動的 session 數，超過時讓最久沒用的休眠 | 不因數量休眠 |
| `maxConcurrentTurns` | `4` | 同時執行的回合數，超過的排隊 | 不排隊，全部同時執行 |
| `idleTimeoutMs` | `900000`（15 分） | session 閒置多久後休眠（下次說話會自動接續） | 閒置也不休眠 |
| `stallWarningMs` | `90000`（90 秒） | 多久沒進度就顯示「⚠️ 似乎卡住了」與 **中斷** 按鈕 | 不顯示卡住警告 |
| `turnTimeoutMs` | `1800000`（30 分） | 單一回合的時間上限 | 回合不會逾時 |
| `permissionTimeoutMs` | `300000`（5 分） | 權限詢問多久沒回應就視為拒絕 | 一直等到有人回應 |
| `doneMentionThresholdMs` | `30000`（30 秒） | 回合超過這個時間才在完成時 @ 提問者 | 完成時一律不 @ |
| `maxTurns` | `100` | 單一回合內 Claude 最多的工具呼叫輪數 | 不限輪數 |
| `maxBudgetUsdPerTurn` | `5` | 費用上限（美元，Claude Code 估算的金額）。注意它算的是同一個 Claude Code 程序從啟動起的累計花費：頻道連續聊天、中間沒閒置到休眠時，多則訊息會一起累計，見下方說明 | 不限費用 |
| `attachmentMaxBytes` | `26214400`（25 MB） | 附件大小上限，包括使用者上傳的附件和 Claude 傳出的檔案 | 不限大小，但仍受各平台本身的上傳限制 |
| `chatHistoryMaxMessages` | `50` | Claude 一次最多讀幾則聊天記錄（1–100），要更早的訊息時會再往前翻 | 不支援，平台一次最多只給 100 則 |
| `sessionRetentionDays` | `3` | 閒置超過這麼多天的 session 自動從清單刪除，佔用它的頻道下一則訊息會開始新對話。Claude Code 的對話紀錄檔不會被刪除 | 永不刪除（`0` 也是） |

`maxBudgetUsdPerTurn` 的累計會在 Claude Code 程序重新啟動時歸零，例如 session 閒置超過 `idleTimeoutMs` 休眠、`/coffee new`、切換工作目錄、bot 重新啟動，或在頻道傳 `!clear`。如果把 `idleTimeoutMs` 設成 `-1`，程序不會因閒置而重啟，累計就會一直加上去，建議同時把 `maxBudgetUsdPerTurn` 設成 `-1` 或調高。

### `passthrough`：Claude Code 指令

| 欄位 | 預設 | 說明 |
|---|---|---|
| `enabled` | `true` | 是否允許用前綴把指令直接交給 Claude Code（例如 `!compact`） |
| `prefix` | `!` | 前綴 |
| `allow` | `[]` | 允許的指令名稱，空白表示全部允許 |

### `commands`：指令名稱

| 欄位 | 預設 | 說明 |
|---|---|---|
| `name` | `coffee` | 所有指令都在 `/<name>` 底下，例如改成 `claude` 就是 `/claude new`。1–32 個小寫英文、數字或底線。改了要重新啟動（`/coffee reload` 不會套用）；Slack 還要改 app manifest 裡的指令名稱 |

### `scheduler`：排程與提醒

| 欄位 | 預設 | 說明 |
|---|---|---|
| `enabled` | `false` | 是否開啟排程與提醒（`/coffee schedule`、`/coffee remind`）。關閉時指令不會出現，已設定的任務也不會執行 |
| `timezone` | `null` | 任務時間用的時區，例如 `Asia/Taipei`。不填就用 `TZ` 環境變數，再沒有就用系統時區 |
| `maxTasksPerChannel` | `20` | 每個聊天室最多幾個排程加提醒（1–200；`-1` 表示不限制） |

用法見[排程與提醒](./scheduler)。

### `access`：私訊的初始設定

| 欄位 | 預設 | 說明 |
|---|---|---|
| `dm.policy` | `allowlist` | `pairing`（陌生人拿驗證碼請 Owner 核准）、`allowlist`（只有名單上的人）、`disabled`（不接受私訊） |
| `dm.allowFrom` | `[]` | 允許私訊的使用者 |

這裡是初始值：還沒用 `/coffee dm` 改過私訊設定前使用這裡的值，改過之後以資料庫為準，再改 `config.yaml` 不會生效。`disabled` 對應指令的 `dm policy off`。頻道的權限一律用 `/coffee channel`、`/coffee member` 管理。Owner 一定可以私訊。

### `adapters`：要連的平台

| 欄位 | 預設 |
|---|---|
| `discord.enabled` | `true` |
| `telegram.enabled` | `false` |
| `slack.enabled` | `false` |

啟用的平台一定要在 `.env` 填對應的 token。至少要啟用一個平台。

## 用 Docker 時

容器裡的路徑和本機不同，`config.yaml` 要這樣填：

```yaml
workspaceRoots:
  - /home/bot/projects
chatSandboxDir: /home/bot/chat-sandbox
```

`BRIDGE_CONFIG`、`BRIDGE_DATA_DIR`、`BRIDGE_HEALTH_PORT` 已由映像檔設定，`.env` 裡不用填。詳見 [Docker 部署](./docker)。
