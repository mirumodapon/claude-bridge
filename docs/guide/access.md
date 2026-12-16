# 存取控制

bot 預設只聽 Owner 的。這頁說明怎麼開放頻道、讓其他人使用、開放私訊。所有設定都用 `/access` 指令，只有 Owner 能執行，結果只有你自己看得到。

設定存在資料庫裡，重新啟動也不會消失。

::: tip 指令寫法
這頁用 Discord 的寫法（`/access action:enable`）。Telegram 和 Slack 寫成 `/access enable`、`/access allow user:...`。
:::

## 身分

| 身分 | 怎麼成為 | 範圍 |
|---|---|---|
| Owner | `config.yaml` 的 `owners` | 所有頻道、所有平台 |
| Admin | `/access action:admin user:@某人` | 只在執行指令的那個頻道 |
| User | 頻道開放後，在使用者名單內；名單空白時頻道裡所有人都是 | 只在那個頻道 |

各身分能用的指令見[使用方式](./usage#指令一覽)。

## 頻道

在要設定的頻道裡執行：

| 指令 | 效果 |
|---|---|
| `/access action:enable` | 開放這個頻道。**沒開放的頻道 bot 完全不回應** |
| `/access action:disable` | 關閉這個頻道 |
| `/access action:show` | 顯示這個頻道和私訊的目前設定 |
| `/access action:no_mention` | 不用 @bot，頻道裡每則訊息都交給 Claude |
| `/access action:require_mention` | 要 @bot（或回覆 bot）才回應（預設） |
| `/access action:allow user:@某人` | 加入使用者名單 |
| `/access action:disallow user:@某人` | 從使用者名單移除 |
| `/access action:admin user:@某人` | 指定為這個頻道的 Admin |
| `/access action:unadmin user:@某人` | 取消 Admin |

**使用者名單是空的時候，頻道裡任何人都能使用**。加入第一個人之後，就只有名單上的人（以及 Admin、Owner）可以用。

`user` 可以填 @提及、使用者 ID（`123456789012345678`），或完整的 `discord:123456789012345678`。Telegram 請用數字 ID。

### 常見的做法

**只有自己用**：只開放頻道，不加任何人，然後 `allow` 自己（Owner 本來就能用，加入自己只是讓名單不為空）：

```
/access action:enable
/access action:allow user:@你自己
```

**團隊共用的頻道**：開放即可，所有人都能對話；讓信任的人當 Admin。

**專門給 bot 的頻道**：開放後再加 `no_mention`，不用每次 @。

## 私訊

私訊的規則對所有私訊一體適用（不分平台），由**私訊政策**決定。Owner 一定可以私訊 bot。

| 政策 | 誰可以私訊 |
|---|---|
| `allowlist`（預設） | 只有私訊名單上的人 |
| `pairing` | 名單上的人；陌生人會收到驗證碼，Owner 核准後加入名單 |
| `disabled` | 只有 Owner |

| 指令 | 效果 |
|---|---|
| `/access action:dm_policy policy:pairing` | 切換私訊政策 |
| `/access action:dm_allow user:@某人` | 加入私訊名單 |
| `/access action:dm_disallow user:@某人` | 從私訊名單移除 |
| `/access action:pair code:ABC234` | 核准驗證碼（見下方） |

### 用驗證碼核准（`pairing`）

適合不知道對方使用者 ID 的時候，例如 Telegram：

1. Owner 設定 `/access action:dm_policy policy:pairing`
2. 對方私訊 bot，bot 回覆一組 6 碼驗證碼，例如 `ABC234`
3. 對方把驗證碼告訴你
4. 你在任何開放的頻道或私訊執行 `/access action:pair code:ABC234`，對方就加入私訊名單

驗證碼 1 小時後失效；同時最多 3 組未核准的驗證碼，同一個人最多收到兩次回覆，避免被洗版。

`config.yaml` 的 `access.dm` 只是初始值。用 `/access` 改過私訊設定後，就以資料庫為準。

## 稽核紀錄

`/access` 的每次變更、管理指令、每個權限確認的結果（誰允許或拒絕了什麼），都會寫進資料庫的 `audit_log` 資料表。
