# 排程與提醒

每個聊天室（頻道、私訊）都可以有自己的**排程**和**提醒**。時間到時，bot 會在那個聊天室發一則「⏰ 時間到」的通知，然後讓 Claude 執行你設定的任務，回答直接傳到聊天室。

- **排程**：週期性的任務，例如每天早上整理新聞、每週一提醒大家交週報
- **提醒**：單次任務，例如 30 分鐘後提醒開會、12 月 20 日早上確認部署

這個功能預設關閉，要先在 `config.yaml` 開啟：

```yaml
scheduler:
  enabled: true
  timezone: Asia/Taipei # 不填就用系統時區（或 TZ 環境變數）
  maxTasksPerChannel: 20 # 每個聊天室最多幾個（1–200，-1 表示不限制）
```

改完重新啟動 bot，Discord 重新載入一次（電腦版按 `Ctrl+R`，Mac 按 `Cmd+R`，手機重新開啟 app），就會看到 `/coffee schedule` 和 `/coffee remind`。

## 提醒（單次）

```
/coffee remind add when:30m task:提醒大家開會
/coffee remind add when:09:00 task:整理昨天的 issue
/coffee remind add when:2026-12-20 14:00 task:確認部署狀態
```

`when` 可以寫：

| 寫法 | 意思 |
|---|---|
| `30m`、`2h`、`1d`、`1h30m` | 從現在起多久之後 |
| `09:00` | 下一個 9 點（今天已經過了就是明天） |
| `2026-12-20 09:00` | 指定日期時間 |

最多可以設定在一年內。提醒執行一次後就會自動刪除。

## 排程（週期性）

```
/coffee schedule add when:平日 09:00 task:整理今天的科技新聞重點
/coffee schedule add when:每週一 10:00 task:提醒大家填寫週報
/coffee schedule add when:0 */4 * * * task:檢查網站是否正常
```

`when` 可以寫：

| 寫法 | 意思 |
|---|---|
| `每天 09:00`（`daily 09:00`） | 每天 9 點 |
| `平日 09:00`（`weekdays 09:00`） | 週一到週五 9 點 |
| `每週一 09:00`（`weekly mon 09:00`） | 每週一 9 點；`每週日`～`每週六` |
| `每小時`（`hourly`） | 每小時整點 |
| cron，例如 `0 9 * * 1-5` | 分 時 日 月 星期，五個欄位 |

每次執行都是一次付費的 Claude 回答，所以排程最短每 5 分鐘一次。

## 指令

| 指令 | 身分 | 用途 |
|---|---|---|
| `/coffee remind add <when> <task>` | User | 新增提醒 |
| `/coffee remind list` | User | 查看這個聊天室的提醒 |
| `/coffee remind remove <id>` | 建立的人或 Admin | 取消提醒 |
| `/coffee schedule add <when> <task>` | Admin | 新增排程 |
| `/coffee schedule list` | User | 查看這個聊天室的排程與下一次時間 |
| `/coffee schedule remove <id>` | 建立的人或 Admin | 刪除排程 |
| `/coffee schedule pause <id>` | Admin | 暫停排程 |
| `/coffee schedule resume <id>` | Admin | 恢復排程 |
| `/coffee schedule run <id>` | Admin | 馬上執行一次（不影響原本的時間） |

ID 是 6 碼英數字，新增時和 `list` 都看得到。每個聊天室只能看到、改到自己的排程和提醒。

Telegram 和 Slack 用文字輸入指令時，`when` 和 `task` 要用 `key:"..."` 的寫法，例如：

```
/coffee remind add when:"2026-12-20 14:00" task:"確認部署狀態"
/coffee schedule add when:"0 9 * * 1-5" task:"整理今天的新聞"
```

## 執行時的規則

- **用聊天室的 session 執行**：和在聊天室裡跟 Claude 說話一樣，會接著原本的對話，使用聊天室的工作目錄、模型和權限模式
- **以建立的人身分執行**：需要權限確認時，按鈕會出現在聊天室，建立的人或 Admin 可以按；沒人按會在逾時後拒絕
- **不會執行的情況**：頻道已經關閉、建立的人已經不能使用這個頻道或被 ban。排程仍會照時間往下排，重新開放後繼續
- **bot 沒在執行時錯過的時間**：重新啟動後補執行一次（不會把錯過的每一次都補上），通知會註明原定時間
- **時區**：所有時間都用 `scheduler.timezone`；沒設定就用 `TZ` 環境變數，再沒有就用系統時區
