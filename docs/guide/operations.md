# 維運

## 用 systemd 常駐

見[用 systemd 常駐](./systemd)：用安裝腳本把 bot 註冊成以專用帳號 `claude-bridge` 執行的服務，或以自己的帳號執行使用者服務。

## 停止與重新啟動

收到停止訊號（`Ctrl+C`、`systemctl stop`、`docker compose stop`）時，bot 會：

1. 不再接收新訊息
2. 讓進行中的回合最多再跑 30 秒
3. 中斷剩下的回合，關閉資料庫

重新啟動後，原本被中斷的回合會在對應的頻道通知。各頻道的對話會自動接續，不用重新開始。

改了 `.env` 要重新啟動才會生效。改了 `config.yaml` 可以用 [`/coffee reload`](#重新讀取設定檔) 套用，不用重啟。用指令（`/coffee channel`、`/coffee cwd`、`/coffee model` 等）改的設定則立即生效。

## 重新讀取設定檔

改完 `config.yaml` 後，Owner 可以下 `/coffee reload`，bot 不用重啟就會重新讀取：

- 設定檔有錯（YAML 格式錯、值不合法）時，**整份都不套用**，回覆會列出錯在哪裡，bot 繼續用原本的設定
- 成功時會列出套用了哪些設定，例如 `defaults.footer`、`owners`
- 下面這些設定在啟動時就固定了，改了也要**重啟才會生效**。`reload` 會保留原本的值，並在回覆裡列出來：

| 設定 | 原因 |
|---|---|
| `adapters`、`.env` 裡的 token | 平台連線在啟動時建立 |
| `chatSandboxDir`、資料目錄、`CLAUDE_CONFIG_DIR` | 啟動時建立和使用的目錄 |
| `commands.name` | 指令在啟動時註冊到各平台 |
| `scheduler` | 排程器在啟動時建立 |
| `defaults.linkPreviews`、`limits.doneMentionThresholdMs` | 平台連線建立時就設定好了 |
| `limits.maxConcurrentTurns` | 同時回合數的上限在啟動時決定 |
| `LOG_LEVEL`、`HEALTH_PORT` | 來自環境變數，不在 `config.yaml` 裡 |

其他設定 `reload` 後就會套用，但要注意：

- 模型、工具、系統提示這類 Claude 啟動時就決定的設定，從各頻道**下一次啟動 Claude** 時才套用。要馬上套用，可以在該頻道下 `/coffee new`，或等它閒置休眠
- `limits` 裡的逾時設定（`stallWarningMs`、`turnTimeoutMs`、`permissionTimeoutMs`），已經在記憶體裡的 session 繼續用舊值，新的 session 才用新值
- `defaults.requireMention`、`defaults.allowBots` 本來就只影響之後才開放的頻道

## 暫停所有頻道

想讓 bot 暫時不回應任何人，又不想停掉程式時（例如額度快用完、要調整設定），Owner 可以下 `/coffee pause`：

- 所有頻道和私訊的新訊息都不會交給 Claude。每個頻道第一次有人找 bot 時，會回一次「⏸️ Bot 暫停中，暫時不會回應。」，之後不再重複
- `/coffee chat` 和失敗訊息的**重試**按鈕也會被擋下
- 排程與提醒到時間時直接跳過，恢復後不會補跑；單次提醒跳過後就不會再出現
- 已經在跑或排隊中的回合會照常跑完；要中斷用 `/coffee stop`
- 指令照常可以用，各頻道原本的開關設定不會被改掉
- 暫停狀態存在資料庫，重新啟動後仍然是暫停中
- `/coffee status` 會顯示暫停中；[健康檢查](#健康檢查)的 `paused` 是 `true`，但仍回傳 200

用 `/coffee resume` 恢復。

## 更新到新版

```sh
git pull
pnpm install
pnpm build
# 再重新啟動 bot
```

用安裝腳本註冊成服務的話，`git pull` 之後再執行一次 `deploy/systemd/install.sh` 就好，它會重新打包並重新啟動服務。

資料庫結構有變動時，啟動時會自動升級。如果資料庫比程式還新（例如換回舊版），bot 會拒絕啟動，避免弄壞資料。

## 備份

要保留的資料：

| 資料 | 位置（本機執行） | 位置（systemd 服務） | 位置（Docker） |
|---|---|---|---|
| 設定 | `.env`、`config.yaml` | `/etc/claude-bridge/` | 同本機執行 |
| 資料庫：頻道權限、session、費用、稽核紀錄 | `data/bridge.db` | `/var/lib/claude-bridge/data/bridge.db` | volume `bridge-data` |
| Claude Code 的對話紀錄 | `~/.claude/projects/` | `/var/lib/claude-bridge/.claude/projects/` | volume `claude-home` |

資料庫是 SQLite。最簡單的備份方式是停止 bot 後複製 `data/` 整個資料夾。不想停機時可以用 `sqlite3 data/bridge.db ".backup bridge-backup.db"`。

## 健康檢查

在 `.env` 設定 `BRIDGE_HEALTH_PORT=8080`（Docker 映像預設已開啟）後：

```sh
curl http://127.0.0.1:8080/healthz
```

```json
{"ok":true,"adapters":[{"platform":"discord","status":"connected"}],"warmSessions":2,"runningTurns":1,"waitingSessions":0,"paused":false}
```

所有平台都連線時回傳 200，有任何平台斷線時回傳 503。`paused` 表示 Owner 用 `/coffee pause` 暫停了 bot，不影響狀態碼，可以接上 Uptime Kuma 等監控工具。這個 port 只應該在本機或內網開放。

## Log

log 是 JSON 格式，輸出到標準輸出；token 等機密欄位會被遮蔽。`.env` 的 `LOG_LEVEL` 控制詳細程度，排查問題時改成 `debug`。

想看比較好讀的格式：

```sh
pnpm start | npx pino-pretty
```

## 費用與稽核

- `/coffee usage`（Owner）：今天、本週、本月的費用
- `/coffee status`：這個頻道 session 的累計費用
- 每個回合的費用、存取設定的變更、權限確認的結果，都記錄在資料庫（`turns`、`audit_log` 資料表）
