# 快速開始

照著這頁，從零開始在自己的機器上用 Discord 把 bot 跑起來，大約 15 分鐘。用 Telegram 或 Slack 的話，環境準備和打包（第 1、3 步）相同，建立 bot 和填寫設定的部分改看 [Telegram](./telegram) 或 [Slack](./slack)。

::: tip 完成後你會有
- 一個在你的 Discord 伺服器裡、@ 它就會回答的 Claude
- （選用）一個能在你的專案裡讀寫檔案的頻道
:::

## 1. 準備環境

需要一台 Linux 或 macOS 機器（Windows 請用 WSL），bot 執行期間要一直開著。

| 需要 | 確認方式 |
|---|---|
| Node.js 26 以上 | `node --version` |
| pnpm 12 | `pnpm --version`。沒有的話執行 `corepack enable`，或 `npm install --global pnpm@12` |
| git | `git --version` |
| Claude 的登入方式（二選一） | 見下方 |

**Claude 的登入方式**，二選一：

- **用 Claude 帳號（訂閱）**：在這台機器上[安裝 Claude Code](https://code.claude.com/docs)，執行一次 `claude` 並依指示登入。bot 會沿用這個登入，用量計入你的訂閱額度
- **用 API key**：到 [Claude Console](https://platform.claude.com/) 建立 API key，第 4 步填進 `.env` 的 `ANTHROPIC_API_KEY`，依用量計費

## 2. 建立 Discord bot

1. 打開 [Discord Developer Portal](https://discord.com/developers/applications)，按 **New Application**，取個名字
2. **General Information** 頁：複製 **Application ID**，先記下來
3. **Bot** 頁：
   - 按 **Reset Token**，複製 token，先記下來（只會顯示一次）
   - 往下找到 **Privileged Gateway Intents**，開啟 **Message Content Intent**，按 **Save Changes**。沒開的話 bot 看不到訊息內容
4. **Installation** 頁：**Installation Contexts** 勾選 **Guild Install**（User Install 可以取消），按 **Save Changes**。只勾 User Install 時，指令在伺服器裡會顯示「未知整合」
5. **OAuth2** 頁 → **OAuth2 URL Generator**：
   - Scopes 勾選 `bot` 和 `applications.commands`
   - Bot Permissions 勾選：View Channels、Send Messages、Send Messages in Threads、Read Message History、Attach Files、Use Application Commands
   - 複製最下方產生的網址，用瀏覽器打開，選擇你的伺服器，按「授權」
6. 在 Discord 開啟開發者模式（**使用者設定 → 進階 → 開發者模式**），然後：
   - 在伺服器名稱上按右鍵 → **複製伺服器 ID**，先記下來
   - 在自己的頭像上按右鍵 → **複製使用者 ID**，先記下來

現在你手上應該有四個值：token、Application ID、伺服器 ID、你的使用者 ID。

## 3. 取得原始碼並打包

```sh
git clone <repo 網址> claude-chat-bridge
cd claude-chat-bridge
pnpm install
pnpm build
```

## 4. 填寫設定

```sh
cp .env.example .env && chmod 600 .env
cp config.example.yaml config.yaml
```

編輯 `.env`，填入第 2 步記下的值：

```sh
DISCORD_BOT_TOKEN=第 2 步的 token
DISCORD_APP_ID=第 2 步的 Application ID
DISCORD_DEV_GUILD_ID=第 2 步的伺服器 ID
# 用 API key 登入時才需要
ANTHROPIC_API_KEY=
```

`DISCORD_DEV_GUILD_ID` 讓 slash command 只註冊到這個伺服器，立刻就能用。不填的話指令會註冊到所有伺服器，可能要等一段時間才會出現。

編輯 `config.yaml`，改這三個值（其他先不用動）：

```yaml
owners:
  - discord:123456789012345678   # 換成第 2 步的使用者 ID，前面加 discord:
workspaceRoots:
  - /home/you/projects           # 允許 Claude 工作的目錄，可以先填你放專案的地方
chatSandboxDir: /home/you/.local/share/claude-bridge/sandbox   # 純聊天時使用的空目錄，不存在會自動建立
```

每個欄位的意思見[設定說明](./configuration)。

## 5. 啟動

```sh
pnpm start
```

看到這行就代表啟動成功：

```json
{"level":30,...,"platforms":["discord"],"msg":"bridge started"}
```

如果看到 `invalid configuration`，下面會列出每個有問題的設定，照著改完再啟動一次。其他錯誤見[疑難排解](./troubleshooting)。

要停止 bot 時按 `Ctrl+C`。

## 6. 開放頻道，開始對話

bot 預設不回應任何頻道。到你想用的頻道：

1. 輸入 `/coffee`，從選單選 `channel` → `on`，送出。bot 會回覆「✅ 已開放這個頻道。」（只有你看得到）
2. 傳一則 `@你的bot 你好，請自我介紹`

bot 會先顯示「⏳ 思考中…」，接著邊產生邊更新同一則訊息。完成後狀態列會顯示花費的時間和費用。

::: tip 不想每次都 @bot？
在那個頻道執行 `/coffee channel mention`，`state` 選 `off`，之後頻道裡的每則訊息都會交給 Claude。適合專門給 bot 用的頻道。
:::

## 7. 讓 Claude 在專案裡工作（選用）

在頻道裡執行：

```
/coffee cwd set path:/home/you/projects/my-app
```

路徑必須在 `config.yaml` 的 `workspaceRoots` 底下。之後在這個頻道裡，Claude 可以讀程式碼、修改檔案、執行指令。編輯檔案和執行指令前，bot 會先送出確認按鈕：

- **允許**：只允許這一次
- **這個 session 都允許**：之後同類的動作不再詢問（`/coffee new` 後重新計算）
- **拒絕**

試試看：`@你的bot 這個專案是做什麼的？`

## 完成！接下來

- [和 Claude 對話](./usage)：日常操作、附件、出錯時怎麼辦
- [工作目錄與權限](./workspace)：權限確認和權限模式
- [舊對話與電腦上的 claude](./sessions)：找回對話、在電腦上接續、共用記憶
- [存取控制](./access)：讓其他人使用、指定 Admin、開放私訊
- [指令一覽](./commands)：所有指令
- 讓 bot 長期執行：[用 Docker 部署](./docker)，或[用 systemd 常駐](./operations#用-systemd-常駐)
- 加上 [Telegram](./telegram) 或 [Slack](./slack)
