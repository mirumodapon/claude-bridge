# Discord

[快速開始](./getting-started)已經走過一次完整的 Discord 設定。這頁補充細節：每個設定的用途、私訊、正式上線時的指令註冊。

## 建立應用程式

1. [Discord Developer Portal](https://discord.com/developers/applications) → **New Application**
2. **General Information**：複製 **Application ID** → `.env` 的 `DISCORD_APP_ID`
3. **Bot**：
   - **Reset Token** → `.env` 的 `DISCORD_BOT_TOKEN`。token 等同 bot 的密碼，外流時立刻重設
   - **Privileged Gateway Intents** → 開啟 **Message Content Intent**（必要）
   - 不想讓別人把 bot 加進他們的伺服器：關閉 **Public Bot**
4. **Installation**：**Installation Contexts** 勾選 **Guild Install**。bot 是加進伺服器使用的，User Install 用不到
5. **OAuth2 → OAuth2 URL Generator**：產生邀請網址（見下表），打開後選擇伺服器

| 設定 | 值 | 用途 |
|---|---|---|
| Scopes | `bot`、`applications.commands` | 加入伺服器、註冊 slash command |
| View Channels、Read Message History | 必要 | 讀取頻道訊息、被回覆的訊息與聊天記錄 |
| Send Messages、Send Messages in Threads | 必要 | 回覆（包含討論串） |
| Attach Files | 必要 | 傳送 Claude 產生的檔案 |
| Use Application Commands | 必要 | slash command |

bot 不需要管理員權限，也不需要 Server Members Intent、Presence Intent。

## `.env`

```sh
DISCORD_BOT_TOKEN=...
DISCORD_APP_ID=...
DISCORD_DEV_GUILD_ID=...   # 選用
```

`config.yaml` 的 `adapters.discord.enabled` 預設就是 `true`。

### Slash command 的註冊

| `DISCORD_DEV_GUILD_ID` | 指令註冊到 | 生效時間 |
|---|---|---|
| 有填 | 只有那個伺服器 | 立刻 |
| 沒填 | 所有 bot 所在的伺服器 | 可能要等一段時間 |

bot 只在一個伺服器使用時，填上 `DISCORD_DEV_GUILD_ID` 最省事。要在多個伺服器使用指令，就不要填。bot 每次啟動都會重新註冊，指令有增減時會自動更新。

## 使用

- 在已開放的頻道 @bot，或**回覆** bot 的訊息，都算是對 bot 說話
- 討論串裡 @bot，屬於上層頻道的 session，回覆會留在討論串裡
- 所有指令都在一個 slash command 底下：打 `/coffee`，從選單選子指令（例如 `cwd` → `set`），再填參數欄位
- 只有自己看得到的回覆（例如 `/coffee channel show` 的結果）以「只有你看得到這則訊息」顯示

## 私訊

使用者可以直接私訊 bot，但：

- Discord 只允許和 bot 有共同伺服器的人私訊它
- 誰能私訊由私訊政策決定，預設只有 Owner 和名單上的人。見[存取控制](./access#私訊)
- 每個人和 bot 的私訊是一個獨立的 session
