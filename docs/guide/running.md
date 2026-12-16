# 部署與執行

## 1. 建立 Discord 應用程式

1. 在 [Discord Developer Portal](https://discord.com/developers/applications) 建立應用程式，記下 **Application ID**
2. 在 **Bot** 頁面產生 token，並開啟 **Message Content Intent**
3. 用 OAuth2 URL Generator 邀請 bot，scope 勾選 `bot` 與 `applications.commands`，權限至少需要：
   - View Channels、Send Messages、Send Messages in Threads、Read Message History
   - Attach Files、Add Reactions、Use Application Commands

### Telegram 與 Slack（選用）

同一個 bot 可以同時連接多個平台（`config.yaml` 的 `adapters.<platform>.enabled`）。

- **Telegram**：向 @BotFather 建立 bot，取得 `TELEGRAM_BOT_TOKEN`。要讓 bot 看到群組中沒有 @ 它的訊息，需關閉 privacy mode 或把 bot 設為群組管理員。詳見 `packages/adapter-telegram/README.md`
- **Slack**：以 Socket Mode 建立 Slack app，取得 `SLACK_BOT_TOKEN`（`xoxb-`）與 `SLACK_APP_TOKEN`（`xapp-`）。Slack 的 slash command 要在 app manifest 中宣告，manifest 範例與所需 scope 見 `packages/adapter-slack/README.md`

與 Discord 的差異：Telegram 和 Slack 的指令參數以文字輸入（例如 `/cwd path:/home/bot/projects/app`、`/mode plan`）；Telegram 沒有「只有自己看得到」的訊息，群組中的管理指令回覆會改用私訊傳送。

## 2. 設定

```sh
cp .env.example .env && chmod 600 .env
cp config.example.yaml config.yaml
```

- `.env`：填入 `DISCORD_BOT_TOKEN`、`DISCORD_APP_ID`。`ANTHROPIC_API_KEY` 可不填，不填時沿用這台機器上 Claude Code 的登入。開發時填 `DISCORD_DEV_GUILD_ID`，slash command 會只註冊到該伺服器，更新立即生效
- `config.yaml`：至少填 `owners`（例如 `discord:123456789012345678`）、`workspaceRoots` 與 `chatSandboxDir`。未知的 key 會被拒絕，啟動時會列出所有錯誤

每個欄位的意思、預設值和怎麼找使用者 ID，見[設定說明](./configuration)。

`.env` 與 `config.yaml` 都在 `.gitignore` 裡，不要 commit。

## 3. 啟動

```sh
pnpm install
pnpm build
pnpm start   # 讀 repo 根目錄的 .env 與 config.yaml
```

開發時用 `pnpm dev`，修改原始碼會自動重新打包並重啟。

資料存在 `BRIDGE_DATA_DIR`（預設 `./data`）的 `bridge.db`。Log 是 JSON，輸出到 stdout，token 等機密欄位會被遮蔽。

### 用 Docker 執行

```sh
mkdir -p projects
docker compose up -d --build
```

- `config.yaml` 掛載到 `/config/config.yaml`，`workspaceRoots` 請填 `/home/bot/projects`，`chatSandboxDir` 填 `/home/bot/chat-sandbox`
- `/data`（SQLite、inbox）和 `/home/bot/.claude`（Claude Code 的 session 檔案）是 volume。**`/home/bot/.claude` 一定要持久化**，否則重啟後無法接續對話
- `./projects` 掛載到 `/home/bot/projects`，就是工作目錄的根目錄
- 容器以非 root 使用者 `bot` 執行，`restart: unless-stopped` 讓 bot 崩潰後自動重啟
- 映像檔內建健康檢查（`BRIDGE_HEALTH_PORT=8080` 的 `GET /healthz`）

### 健康檢查

設定 `BRIDGE_HEALTH_PORT` 後，`GET /healthz` 回傳各平台的連線狀態、啟動中的 session 數、進行中的回合數和排隊數。所有平台都連線時回 200，否則回 503。

## 4. 開放頻道

bot 預設不回應任何頻道。Owner 在要開放的頻道執行：

```
/access action:enable
```

其他常用動作：

| 指令 | 效果 |
|---|---|
| `/access action:show` | 顯示這個頻道與私訊的存取設定 |
| `/access action:no_mention` | 這個頻道不需要 @bot 也會回應 |
| `/access action:allow user:@someone` | 只允許名單中的人（名單空白時頻道裡任何人都可以） |
| `/access action:admin user:@someone` | 指定這個頻道的 Admin（可以用 `/system`） |
| `/access action:dm_policy policy:allowlist` | 私訊政策 |
| `/access action:dm_allow user:@someone` | 允許某人私訊 bot |
| `/access action:pair code:ABC234` | 核准私訊配對（私訊政策為 `pairing` 時） |

私訊政策為 `pairing` 時，陌生人私訊 bot 會收到一組 6 碼驗證碼（同一個人最多收到兩次，同時最多 3 組，1 小時後失效），Owner 用 `/access action:pair` 核准後就能使用。

`/usage` 讓 Owner 查看今天、本週（週一起算）和本月的費用。權限決策、存取設定變更和管理指令都會寫入稽核紀錄（資料庫的 `audit_log`）。

## 5. 使用

- 每個頻道是一個 session（[ADR-0003](../adr/0003-channel-sessions)）：@bot 提問，bot 在原地回覆；討論串裡 @bot 也屬於上層頻道的 session
- `/new` 清除上下文；`/stop` 中斷目前回合（`all:true` 一併清空排隊）；`/status` 查看狀態；`/model` 切換模型

### 工作目錄

沒有設定工作目錄的頻道是**純聊天模式**：只能使用 WebSearch 與 WebFetch，工作目錄是 `chatSandboxDir`。

Owner 用 `/cwd path:/home/bot/projects/app` 設定工作目錄。路徑必須是絕對路徑，解析 symlink 後要在 `workspaceRoots` 底下。設定或清除（`clear:true`）工作目錄後，這個頻道會從新的 session 開始，因為 Claude Code 的對話紀錄是依目錄存放的。`project_settings:true` 會讀取工作目錄裡的 `CLAUDE.md` 等專案設定；專案設定可以定義 hook，只對信任的專案開啟。

### 權限確認

Read、Glob、Grep、WebSearch、WebFetch、TodoWrite 不需要確認，其他工具（編輯檔案、執行指令等）會在聊天室發出確認訊息：

- **允許**、**這個 session 都允許**、**拒絕**、**看更多**
- 只有發起這個回合的人、這個頻道的 Admin 和 Owner 可以回答
- 5 分鐘（`limits.permissionTimeoutMs`）沒有回答就自動拒絕
- 「這個 session 都允許」對 Bash 以指令的第一個字為單位（例如允許 `npm` 開頭的指令），其他工具以工具名稱為單位；`/new` 會清除

`/mode` 切換權限模式：

| 模式 | 誰可以設定 | 行為 |
|---|---|---|
| `default` | User | 上述的確認流程 |
| `plan` | User | Claude 只提出計畫，不實際執行 |
| `acceptEdits` | Admin | 修改檔案自動允許，執行指令仍要確認 |
| `bypassPermissions` | Owner | 所有操作自動允許；設定時要再按一次確認，之後每則回覆都顯示 ⚠️ |

### Claude Code 指令

以 `!` 開頭的訊息會當作 Claude Code 的 slash command，例如 `!compact`、`!review` 或專案自訂的指令。`config.yaml` 的 `passthrough.enabled` 可以關閉，`passthrough.allow` 可以限制只能用哪些指令。

### 附件

- 圖片（PNG、JPEG、GIF、WebP）會直接交給 Claude 看
- 其他檔案存到 `{dataDir}/inbox/{session}/`，Claude 需要時自己讀取
- 單一檔案上限 25 MB（`limits.attachmentMaxBytes`）
- Claude 可以用 `send_file` 工具把工作目錄裡的檔案傳回聊天室，但 bot 的設定檔、資料庫、`.env` 和金鑰檔一律拒絕

### 穩定性

- 一段時間（`limits.stallWarningMs`，預設 90 秒）完全沒有進展時，回覆上會出現「似乎卡住了」和 **中斷** 按鈕；等待權限確認的時間不算
- 回合超過 `limits.turnTimeoutMs`（預設 30 分鐘）會自動中斷
- 可以重試的錯誤會附上 **重試** 按鈕，按下後重新送出同一則訊息；回合中途失敗不會自動重試
- 同時進行的回合數超過 `limits.maxConcurrentTurns` 時排隊，並顯示排在第幾位
- 閒置超過 `limits.idleTimeoutMs` 的 session 會釋放 Claude Code process，下次發言時自動 resume；暖著的 session 超過 `limits.maxWarmSessions` 時，從最久沒用的開始釋放

## 停止

送出 `SIGINT` 或 `SIGTERM` 後，bot 停止接收新訊息，讓進行中的回合最多再跑 30 秒，之後中斷剩下的回合、關閉資料庫。重新啟動時，原本進行中的回合會被標記為中斷，並在對應的頻道通知。
