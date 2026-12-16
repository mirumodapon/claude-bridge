# Docker 部署

在伺服器上長期執行，最省事的方式是 Docker Compose：當機會自動重啟，資料都保存在 volume 裡。

需要 Docker 和 Docker Compose（`docker compose version` 確認）。

## 1. 取得原始碼

```sh
git clone <repo 網址> claude-chat-bridge
cd claude-chat-bridge
mkdir -p projects
```

`projects/` 會掛載到容器裡的 `/home/bot/projects`，要讓 Claude 工作的專案放在這裡。

## 2. 準備平台的 bot

照 [Discord](./discord)、[Telegram](./telegram) 或 [Slack](./slack) 的說明建立 bot，取得 token 和你的使用者 ID。

## 3. Claude 的登入方式

容器裡沒有你的 Claude Code 登入，所以要在 `.env` 提供以下其中一個：

| 方式 | 怎麼取得 | `.env` |
|---|---|---|
| API key（依用量計費） | [Claude Console](https://platform.claude.com/) 建立 | `ANTHROPIC_API_KEY=sk-ant-...` |
| Claude 帳號（訂閱額度） | 在有安裝 Claude Code 的電腦執行 `claude setup-token`，依指示登入後會印出一組 token | `CLAUDE_CODE_OAUTH_TOKEN=...` |

## 4. 設定

```sh
cp .env.example .env && chmod 600 .env
cp config.example.yaml config.yaml
```

`.env` 填入平台的 token 和上一步的登入資訊，例如：

```sh
DISCORD_BOT_TOKEN=...
DISCORD_APP_ID=...
ANTHROPIC_API_KEY=sk-ant-...
```

`BRIDGE_CONFIG`、`BRIDGE_DATA_DIR`、`BRIDGE_HEALTH_PORT` 由映像檔設定，`.env` 裡的值會被忽略，不用改。

`config.yaml` 的路徑要用**容器裡的路徑**：

```yaml
owners:
  - discord:123456789012345678
workspaceRoots:
  - /home/bot/projects
chatSandboxDir: /home/bot/chat-sandbox
```

::: warning 先建立 config.yaml 再啟動
`config.yaml` 不存在時，Docker 會在原地建立一個同名的**資料夾**，bot 會無法啟動。萬一發生了，刪掉那個資料夾，重新 `cp config.example.yaml config.yaml`。
:::

## 5. 啟動

```sh
docker compose up -d --build
docker compose logs -f
```

看到 `bridge started` 就成功了，按 `Ctrl+C` 離開 log（bot 會繼續執行）。接著到聊天室執行 `/coffee channel on` 開放頻道，見[快速開始第 6 步](./getting-started#_6-開放頻道-開始對話)。

## 檔案權限

容器以使用者 `bot`（UID 1001）執行。Claude 要能修改 `projects/` 裡的檔案，這些檔案的擁有者就要是 UID 1001：

```sh
sudo chown -R 1001:1001 projects
```

## 資料存在哪裡

| 容器內路徑 | 來源 | 內容 |
|---|---|---|
| `/config/config.yaml` | `./config.yaml`（唯讀） | 設定 |
| `/data` | volume `bridge-data` | 資料庫（頻道設定、session、費用、稽核紀錄）、附件 |
| `/home/bot/.claude` | volume `claude-home` | Claude Code 的對話紀錄與記憶。**一定要保留**，否則重啟後無法接續對話。想和主機上的 `claude` 共用時，改成掛載主機的 `~/.claude`（容器裡的路徑也要一致，session 才找得到） |
| `/home/bot/projects` | `./projects` | 工作目錄 |

`docker compose down` 不會刪除 volume；`docker compose down -v` 會，資料會全部消失。

## 日常操作

| 要做的事 | 指令 |
|---|---|
| 看 log | `docker compose logs -f` |
| 重新啟動（改了 `config.yaml` 或 `.env` 之後） | `docker compose up -d --force-recreate` |
| 停止 | `docker compose stop`（進行中的回合有 30 秒可以完成） |
| 更新到新版 | `git pull && docker compose up -d --build` |
| 查看健康狀態 | `docker compose ps`（STATUS 欄顯示 `healthy`） |

備份與其他維運事項見[維運](./operations)。
