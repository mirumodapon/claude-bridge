# 疑難排解

先把 `.env` 的 `LOG_LEVEL` 改成 `debug` 再重新啟動，大部分問題都能從 log 看出原因。

## 啟動失敗

| log 訊息 | 原因與解法 |
|---|---|
| `invalid configuration` | 設定有誤，`issues` 會列出每個問題，例如 `owners: ...`、`DISCORD_BOT_TOKEN is required when adapters.discord.enabled is true`。照著修改 |
| `config file not found: ./config.yaml` | 沒有 `config.yaml`，或不是在 repo 根目錄執行。用 `pnpm start` 啟動，或在 `.env` 設定 `BRIDGE_CONFIG` 的完整路徑 |
| `config.yaml: unknown key ...` | `config.yaml` 有打錯或不存在的欄位，對照[設定說明](./configuration) |
| `no platform adapter is enabled` | `adapters` 底下沒有任何平台是 `enabled: true` |
| 平台連線失敗（`PLATFORM_API`） | token 錯誤或過期。重新產生 token，更新 `.env` |
| 資料庫版本比程式新 | 換回了比較舊的程式。更新程式，或還原對應版本的資料庫備份 |

## bot 沒有回應

依序檢查：

1. **其實正在跑，只是還沒送出？** 頻道的顯示方式是 `quiet` 時，bot 完成前只會顯示「正在輸入」（Slack 連這個都沒有），完成後才送出回答。`/coffee channel show` 的「回答方式」可以確認，想看到進度就改成 `/coffee channel reply live`
2. **Claude 選擇不回？** 頻道開了 `/coffee channel skip on` 時，Claude 覺得不需要回的訊息會不回，「思考中」也會被刪掉。`/coffee channel show` 的「不回覆」可以確認，log 會記錄 `reply skipped by Claude` 和原因；想每則都回就執行 `/coffee channel skip off`
3. **bot 暫停了嗎？** `/coffee status` 顯示「暫停中」時，請 Owner 用 `/coffee resume` 恢復（見[暫停所有頻道](./operations#暫停所有頻道)）
4. **頻道開放了嗎？** 在頻道執行 `/coffee channel show`。沒開放就 `/coffee channel on`
5. **有 @bot 嗎？** 預設要 @bot 或回覆 bot 的訊息。不想 @ 就執行 `/coffee channel mention off`
6. **是其他 bot 在叫它嗎？** 預設不回應其他 bot，要在頻道執行 `/coffee channel bots on`，而且對方要 @bot 或回覆 bot
7. **你在使用者名單內嗎？** 名單不是空的時，只有名單上的人能用。`/coffee member list` 可以看到名單
8. **bot 看得到訊息嗎？**
   - Discord：Developer Portal 的 **Message Content Intent** 要開啟
   - Telegram：群組裡要關閉 privacy mode（然後把 bot 移出再加回群組），或把 bot 設成管理員
   - Slack：bot 要先用 `/invite` 加進頻道
9. **看 log**：`LOG_LEVEL=debug` 時，被忽略的訊息會記錄 `message ignored` 和原因：

| `reason` | 意思 |
|---|---|
| `channel_disabled` | 頻道沒開放 |
| `not_addressed` | 沒有 @bot |
| `user_not_allowed` | 不在使用者名單（或私訊名單）內 |
| `dm_disabled` | 私訊政策是 `disabled` |
| `bots_not_allowed` | 其他 bot 發的訊息，但頻道沒有 `channel bots on`（或是私訊） |

另外，被 ban 的人發的訊息會記錄成 `message ignored: banned`，其他 bot 連續太多則時記錄 `bot message ignored: too many in a row`。

## 有回應，但 Claude 出錯

| 狀況 | 原因與解法 |
|---|---|
| 每次都失敗，log 提到登入、認證、401 | Claude Code 沒有登入方式。本機執行時先執行 `claude` 登入，或在 `.env` 填 `ANTHROPIC_API_KEY`；Docker 見[登入方式](./docker#_3-claude-的登入方式)，systemd 服務見[登入方式](./systemd#claude-的登入方式) |
| 改完 `.env` 還是一樣 | 要重新啟動 bot |
| 「已達單一回合的費用上限，已停止。」 | 超過 `limits.maxBudgetUsdPerTurn`。它算的是 Claude Code 程序啟動以來的累計，連續聊天時多則訊息會一起算。用 `/coffee new` 或傳 `!clear` 會重新計算；也可以調高，或設成 `-1` 不限制 |
| 「似乎卡住了」 | Claude 長時間沒有進展，按 **中斷** 或 `/coffee stop`，再換個方式提問 |

## 指令相關

| 狀況 | 原因與解法 |
|---|---|
| Discord 執行指令時顯示「未知整合」，或邀請網址顯示 `Install type not supported` | Developer Portal 的 **Installation** 頁沒有勾選 **Guild Install**。勾選後儲存，重新啟動 bot（重新註冊指令），再按 `Ctrl+R` 重新載入 Discord |
| Discord 看不到 slash command | 沒填 `DISCORD_DEV_GUILD_ID` 時，全域指令可能要等一段時間。填上伺服器 ID 後重新啟動就會立刻出現。另外確認邀請 bot 時有勾 `applications.commands` |
| Slack 輸入指令後說「找不到指令」 | manifest 裡沒有這個指令。照 [Slack](./slack#_1-用-manifest-建立-slack-app) 的 manifest 更新 app 設定 |
| 更新後 Discord 選單還是舊的 `/new`、`/access` | 指令現在都在 `/coffee`（或 `commands.name` 設定的名字）底下。重新啟動 bot 後按 `Ctrl+R` 重新載入 Discord，舊的指令就會消失 |
| 「你沒有使用這個指令的權限。」 | 這個指令需要更高的身分，見[指令一覽](./commands) |
| `/coffee cwd set` 被拒絕 | 路徑不是絕對路徑、不存在，或不在 `workspaceRoots` 底下（symlink 會先解析）。修改 `config.yaml` 的 `workspaceRoots` 後重新啟動 |
| `/coffee model` 說「找不到這個模型」 | 名稱不在 Claude Code 提供的模型清單裡。照回覆列出的名稱重打；別名和完整 ID 都可以，大小寫不拘，也可以加 `[1m]` 使用 1M context |
| `/coffee model` 切換成功，但註明「沒有確認這個模型是否存在」 | bot 暫時拿不到模型清單（log 會有 `listing models failed; the model name goes unchecked`），所以沒檢查就切換了。名稱打錯的話，下一則訊息 Claude 會回報錯誤，再用 `/coffee model` 改回來即可 |
| Telegram 的 `/coffee member add @名字` 沒用 | Telegram 無法用 @username 找到使用者，改用數字 ID，或用[驗證碼配對](./access#用驗證碼核准-pairing) |

## 按鈕相關

| 狀況 | 原因與解法 |
|---|---|
| 按了沒反應（Slack） | app 設定的 **Interactivity** 沒開啟 |
| 「這個按鈕已經失效了。」「這個確認已經失效了。」 | bot 重新啟動過，或確認已經逾時、回合已經結束。重新送出訊息 |
| 「你沒有權限回答這個確認。」 | 只有發起回合的人、Admin、Owner 能回答權限確認 |

## 附件相關

| 狀況 | 原因與解法 |
|---|---|
| 附件下載失敗（Slack） | app 缺少 `files:read` scope，加上後重新安裝 app |
| 附件下載失敗（Telegram） | 超過 Telegram 的 20 MB 限制 |
| 檔案太大 | 超過 `limits.attachmentMaxBytes`（預設 25 MB） |

## 聊天記錄相關

| 狀況 | 原因與解法 |
|---|---|
| Claude 說它看不到前面的訊息 | 這個頻道關了聊天記錄（`/coffee channel show` 查看，用 `/coffee channel history on` 打開），或是在 Telegram（不支援）。也可以直接回覆那則訊息再叫 bot |
| 回覆訊息時 Claude 沒看到被回覆的內容 | 被回覆的人被 ban 了，或 bot 讀不到那則訊息（Discord 需要 Read Message History 權限）。log 會有 `referenced message lookup failed` |
| Claude 讀聊天記錄失敗 | Discord 缺少 Read Message History 權限，或 Slack app 缺少 `channels:history` 等 scope。log 會有 `reading chat history failed` |

## 排程與提醒相關

| 狀況 | 原因與解法 |
|---|---|
| 看不到 `/coffee schedule`、`/coffee remind` | `config.yaml` 沒有設定 `scheduler.enabled: true`。改完重新啟動，Discord 按 `Ctrl+R` |
| 時間差了好幾個小時 | 時區不對。在 `config.yaml` 設定 `scheduler.timezone`，例如 `Asia/Taipei` |
| 時間到了沒有執行 | bot 被 `/coffee pause` 暫停了（log 記錄 `task skipped: bot paused`），或頻道已經關閉、建立的人已經不能使用這個頻道、被 ban 了（log 記錄 `task skipped`） |
| 執行到一半停住 | 需要權限確認但沒人按。設定排程的頻道建議用 `acceptEdits` 或 `auto` 模式，或讓任務只做不需要確認的事 |

## systemd 服務相關

| 狀況 | 原因與解法 |
|---|---|
| 安裝腳本說 `node is not on PATH` | 用 nvm 時，先執行 `source ~/.nvm/nvm.sh` 再執行腳本。不要用 `sudo` 執行腳本，root 沒有你的 nvm |
| 安裝腳本警告 `claude-bridge cannot use ...` | `config.yaml` 裡的目錄 `claude-bridge` 沒有權限。改用 `/var/lib/claude-bridge` 底下的目錄，或照[工作目錄](./systemd#工作目錄)開放權限 |
| 啟動失敗，log 提到 `config.yaml` 或 `.env` 讀不到 | 檔案權限被改掉了。執行 `sudo chown root:claude-bridge /etc/claude-bridge/{config.yaml,.env}` 和 `sudo chmod 640 /etc/claude-bridge/{config.yaml,.env}` |
| `/coffee cwd set` 成功，但 Claude 說沒有權限修改檔案 | 目錄在 `workspaceRoots` 底下，但 `claude-bridge` 不能寫入，照[工作目錄](./systemd#工作目錄)開放權限 |
| 改了設定沒有效果 | 改 `/etc/claude-bridge` 的檔案，不是 repo 裡的 `config.yaml`。改完要 `sudo systemctl restart claude-bridge` |

## Docker 相關

| 狀況 | 原因與解法 |
|---|---|
| `config.yaml` 是資料夾 | 啟動前沒有建立 `config.yaml`。刪掉資料夾，`cp config.example.yaml config.yaml` |
| Claude 無法修改 `projects/` 的檔案 | 檔案擁有者不是 UID 1001，執行 `sudo chown -R 1001:1001 projects` |
| 重啟後對話沒有接續 | `claude-home` volume 被刪除了（例如用了 `docker compose down -v`） |
| 狀態一直是 `unhealthy` | 有平台沒連上，`docker compose logs` 查看原因 |

還是解決不了的話，附上 `LOG_LEVEL=debug` 的 log（token 已自動遮蔽）回報問題。
