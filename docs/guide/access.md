# 存取控制

bot 預設只聽 Owner 的。這頁說明怎麼開放頻道、讓其他人使用、開放私訊。所有設定都用 `/coffee channel`、`/coffee member`、`/coffee dm` 這三組指令，只有 Owner 能執行，結果只有你自己看得到。

設定存在資料庫裡，重新啟動也不會消失。

::: tip 指令寫法
範例用預設的 `/coffee`；如果你把 `commands.name` 改成 `claude`，就寫成 `/claude channel on`。Discord 從選單選子指令再填欄位，Telegram、Slack 直接打整行。見[指令一覽](./commands#怎麼輸入)。
:::

## 身分

| 身分 | 怎麼成為 | 範圍 |
|---|---|---|
| Owner | `config.yaml` 的 `owners` | 所有頻道、所有平台 |
| Admin | `/coffee member admin @某人` | 只在執行指令的那個頻道 |
| User | 頻道開放後，在使用者名單內；名單空白時頻道裡所有人都是 | 只在那個頻道 |

各身分能用的指令見[指令一覽](./commands)。

## 頻道

在要設定的頻道裡執行：

| 指令 | 效果 |
|---|---|
| `/coffee channel on` | 開放這個頻道。**沒開放的頻道 bot 完全不回應** |
| `/coffee channel off` | 關閉這個頻道 |
| `/coffee channel show` | 顯示這個頻道目前的設定 |
| `/coffee channel mention off` | 不用 @bot，頻道裡每則訊息都交給 Claude |
| `/coffee channel mention on` | 要 @bot（或回覆 bot）才回應（預設） |
| `/coffee channel bots on` | 也回應其他 bot 與 app（見下方） |
| `/coffee member add @某人` | 加入使用者名單 |
| `/coffee member remove @某人` | 從使用者名單移除 |
| `/coffee member admin @某人` | 指定為這個頻道的 Admin |
| `/coffee member unadmin @某人` | 取消 Admin |
| `/coffee member list` | 顯示使用者名單與 Admin |

**使用者名單是空的時候，頻道裡任何人都能使用**。加入第一個人之後，就只有名單上的人（以及 Admin、Owner）可以用。

`user` 可以填 @提及、使用者 ID（`123456789012345678`），或完整的 `discord:123456789012345678`。Telegram 請用數字 ID。

### 常見的做法

**只有自己用**：開放頻道，再把自己加入名單（Owner 本來就能用，加入自己只是讓名單不為空，其他人就不能用）：

```
/coffee channel on
/coffee member add @你自己
```

**團隊共用的頻道**：開放即可，所有人都能對話；讓信任的人當 Admin。

**專門給 bot 的頻道**：開放後再 `/coffee channel mention off`，不用每次 @。

## 其他 bot 與 app

預設 bot 不理會其他 bot、app、webhook 發的訊息。要讓它們也能叫 Claude（例如讓別的 bot 把通知轉給 Claude 處理），在那個頻道執行：

```
/coffee channel bots on
```

- 其他 bot **一定要 @bot 或回覆 bot** 的訊息才會被回應，即使頻道設了 `channel mention off`。這是為了避免兩個 bot 互相回覆停不下來
- 連續 5 則 bot 訊息之後，要等有人發言，才會再回應 bot。數量可以用 `/coffee channel bots on 10` 這樣設定（1–100），預設值在 `config.yaml` 的 `defaults.botMessagesInARow`
- bot 一律以 User 身分處理，不能用管理指令（就算被加進 Admin 名單也一樣）
- 頻道有使用者名單時，bot 也要在名單上才會被回應：用 `/coffee member add @某個bot` 加入。名單是空的時候，所有 bot 都可以
- 不想理某個 bot，可以用 `/coffee ban add @某個bot`，見[ban](./commands#ban-完全無視的人)
- 私訊一律不接受其他 bot
- 只對開放的頻道有效；`/coffee channel bots off` 關閉
- **Telegram**：Telegram 不會把其他 bot 的訊息送給 bot，所以這個設定在 Telegram 上沒有作用
- **Slack**：bot 要被邀請進頻道，才收得到其他 app 的訊息

## 私訊

私訊的規則對所有私訊一體適用（不分平台），由**私訊政策**決定。Owner 一定可以私訊 bot。

| 政策 | 誰可以私訊 |
|---|---|
| `allowlist`（預設） | 只有私訊名單上的人 |
| `pairing` | 名單上的人；陌生人會收到驗證碼，Owner 核准後加入名單 |
| `off` | 只有 Owner |

| 指令 | 效果 |
|---|---|
| `/coffee dm policy pairing` | 切換私訊政策 |
| `/coffee dm allow @某人` | 加入私訊名單 |
| `/coffee dm remove @某人` | 從私訊名單移除 |
| `/coffee dm pair ABC234` | 核准驗證碼（見下方） |
| `/coffee dm show` | 顯示私訊政策與名單 |

### 用驗證碼核准（`pairing`）

適合不知道對方使用者 ID 的時候，例如 Telegram：

1. Owner 設定 `/coffee dm policy pairing`
2. 對方私訊 bot，bot 回覆一組 6 碼驗證碼，例如 `ABC234`
3. 對方把驗證碼告訴你
4. 你在任何開放的頻道或私訊執行 `/coffee dm pair ABC234`，對方就加入私訊名單

驗證碼 1 小時後失效；同時最多 3 組未核准的驗證碼，同一個人最多收到兩次回覆，避免被洗版。

`config.yaml` 的 `access.dm` 只是初始值（那裡的 `disabled` 就是指令的 `off`）。用 `/coffee dm` 改過私訊設定後，就以資料庫為準。

## 稽核紀錄

存取設定的每次變更、管理指令、每個權限確認的結果（誰允許或拒絕了什麼），都會寫進資料庫的 `audit_log` 資料表。
