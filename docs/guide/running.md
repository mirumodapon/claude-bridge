# 部署與執行

## 1. 建立 Discord 應用程式

1. 在 [Discord Developer Portal](https://discord.com/developers/applications) 建立應用程式，記下 **Application ID**
2. 在 **Bot** 頁面產生 token，並開啟 **Message Content Intent**
3. 用 OAuth2 URL Generator 邀請 bot，scope 勾選 `bot` 與 `applications.commands`，權限至少需要：
   - View Channels、Send Messages、Send Messages in Threads、Read Message History
   - Attach Files、Add Reactions、Use Application Commands

## 2. 設定

```sh
cp .env.example .env && chmod 600 .env
cp config.example.yaml config.yaml
```

- `.env`：填入 `DISCORD_BOT_TOKEN`、`DISCORD_APP_ID`、`ANTHROPIC_API_KEY`。開發時填 `DISCORD_DEV_GUILD_ID`，slash command 會只註冊到該伺服器，更新立即生效
- `config.yaml`：至少填 `owners`（例如 `discord:123456789012345678`）與 `chatSandboxDir`。未知的 key 會被拒絕，啟動時會列出所有錯誤

`.env` 與 `config.yaml` 都在 `.gitignore` 裡，不要 commit。

## 3. 啟動

```sh
pnpm install
pnpm build
pnpm --filter @repo/bot start   # 讀 repo 根目錄的 .env
```

開發時用 `pnpm dev`，修改原始碼會自動重新打包並重啟。

資料存在 `BRIDGE_DATA_DIR`（預設 `./data`）的 `bridge.db`。Log 是 JSON，輸出到 stdout，token 等機密欄位會被遮蔽。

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

## 5. 使用

- 每個頻道是一個 session（[ADR-0003](../adr/0003-channel-sessions)）：@bot 提問，bot 在原地回覆；討論串裡 @bot 也屬於上層頻道的 session
- `/new` 清除上下文；`/stop` 中斷目前回合（`all:true` 一併清空排隊）；`/status` 查看狀態；`/model` 切換模型
- 沒有設定工作目錄的頻道是**純聊天模式**：只能使用 WebSearch 與 WebFetch，工作目錄是 `chatSandboxDir`
- 目前需要使用者確認的工具一律拒絕，確認按鈕的流程在 M2 加入

## 停止

送出 `SIGINT` 或 `SIGTERM`，bot 會在 15 秒內結束所有 session 並關閉資料庫。重新啟動時，原本進行中的回合會被標記為中斷，並在對應的頻道通知。
