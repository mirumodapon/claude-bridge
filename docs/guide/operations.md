# 維運

## 用 systemd 常駐

不用 Docker 時，可以用 systemd 讓 bot 開機自動啟動、當機自動重啟。以下用「使用者服務」，bot 以你的帳號執行，沿用你的 Claude Code 登入。

1. 先照[快速開始](./getting-started)確認 `pnpm start` 能正常執行，然後 `Ctrl+C` 停掉
2. 查出 node 的完整路徑：

   ```sh
   which node
   ```

3. 建立 `~/.config/systemd/user/claude-bridge.service`，把兩個路徑換成你的：

   ```ini
   [Unit]
   Description=Claude Chat Bridge
   After=network-online.target

   [Service]
   WorkingDirectory=/home/you/claude-chat-bridge
   ExecStart=/home/you/.nvm/versions/node/v26.0.0/bin/node --env-file=.env --enable-source-maps apps/bot/dist/index.js
   Restart=on-failure
   RestartSec=5
   KillSignal=SIGTERM
   TimeoutStopSec=50

   [Install]
   WantedBy=default.target
   ```

4. 啟用並啟動：

   ```sh
   systemctl --user daemon-reload
   systemctl --user enable --now claude-bridge
   loginctl enable-linger "$USER"   # 登出後也繼續執行
   ```

| 要做的事 | 指令 |
|---|---|
| 看狀態 | `systemctl --user status claude-bridge` |
| 看 log | `journalctl --user -u claude-bridge -f` |
| 重新啟動 | `systemctl --user restart claude-bridge` |
| 停止 | `systemctl --user stop claude-bridge` |

## 停止與重新啟動

收到停止訊號（`Ctrl+C`、`systemctl stop`、`docker compose stop`）時，bot 會：

1. 不再接收新訊息
2. 讓進行中的回合最多再跑 30 秒
3. 中斷剩下的回合，關閉資料庫

重新啟動後，原本被中斷的回合會在對應的頻道通知。各頻道的對話會自動接續，不用重新開始。

改了 `config.yaml` 或 `.env` 都要重新啟動才會生效。用指令（`/coffee channel`、`/coffee cwd`、`/coffee model` 等）改的設定則立即生效。

## 更新到新版

```sh
git pull
pnpm install
pnpm build
# 再重新啟動 bot
```

資料庫結構有變動時，啟動時會自動升級。如果資料庫比程式還新（例如換回舊版），bot 會拒絕啟動，避免弄壞資料。

## 備份

要保留的資料：

| 資料 | 位置（本機執行） | 位置（Docker） |
|---|---|---|
| 設定 | `.env`、`config.yaml` | 同左 |
| 資料庫：頻道權限、session、費用、稽核紀錄 | `data/bridge.db` | volume `bridge-data` |
| Claude Code 的對話紀錄 | `~/.claude/projects/` | volume `claude-home` |

資料庫是 SQLite。最簡單的備份方式是停止 bot 後複製 `data/` 整個資料夾。不想停機時可以用 `sqlite3 data/bridge.db ".backup bridge-backup.db"`。

## 健康檢查

在 `.env` 設定 `BRIDGE_HEALTH_PORT=8080`（Docker 映像預設已開啟）後：

```sh
curl http://127.0.0.1:8080/healthz
```

```json
{"ok":true,"adapters":[{"platform":"discord","status":"connected"}],"warmSessions":2,"runningTurns":1,"waitingSessions":0}
```

所有平台都連線時回傳 200，有任何平台斷線時回傳 503，可以接上 Uptime Kuma 等監控工具。這個 port 只應該在本機或內網開放。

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
