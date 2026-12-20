# 存取控制

bot 預設只聽 Owner 的，所有頻道都是關閉的。這頁說明怎麼開放頻道、讓其他人使用、開放私訊、處理其他 bot 和搗亂的人。

- 這些設定都用指令完成，存在資料庫裡，重新啟動也不會消失
- 這頁的指令（`channel`、`member`、`dm`、`ban`）只有 Owner 能用，回覆只有你自己看得到
- 完整的指令與參數見[指令一覽](./commands#channel-開放頻道)

## 三種身分

| 身分 | 怎麼成為 | 範圍 |
|---|---|---|
| **Owner** | `config.yaml` 的 `owners` | 所有頻道、所有平台 |
| **Admin** | `/coffee member admin @某人` | 只在執行指令的那個頻道 |
| **User** | 頻道開放後，在使用者名單內；名單空白時頻道裡所有人都是 | 只在那個頻道 |

各身分能用哪些指令，見[指令一覽](./commands#身分)。

## 開放頻道

在要開放的頻道裡執行：

```
/coffee channel on
```

**沒開放的頻道 bot 不會回應任何對話**，只有 Owner 的管理指令能用。`/coffee channel show` 可以看這個頻道目前的所有設定。

開放之後可以調整：

| 想要 | 指令 |
|---|---|
| 不用 @bot，每則訊息都交給 Claude | `/coffee channel mention off` |
| 回答最後不顯示「✅ 完成 · 時間 · 費用」 | `/coffee channel footer off` |
| 回答完成時才一次送出，不要一路編輯 | `/coffee channel reply final` 或 `quiet`（見[換一種顯示方式](./usage#換一種顯示方式)） |
| 不讓 Claude 讀寫記憶 | `/coffee channel memory off` |
| 不讓 Claude 讀取聊天記錄 | `/coffee channel history off` |
| 讓 Claude 自己判斷某些訊息不用回 | `/coffee channel skip on`（見[讓 Claude 自己決定要不要回](./usage#讓-claude-自己決定要不要回)） |
| 關閉頻道 | `/coffee channel off` |

## 決定誰能用

**使用者名單是空的時候，頻道裡任何人都能用**。加入第一個人之後，就只有名單上的人（以及 Admin、Owner）能用。

| 想要 | 指令 |
|---|---|
| 加入使用者名單 | `/coffee member add @某人` |
| 從名單移除 | `/coffee member remove @某人` |
| 指定為這個頻道的 Admin | `/coffee member admin @某人` |
| 取消 Admin | `/coffee member unadmin @某人` |
| 看名單 | `/coffee member list` |

`@某人` 也可以填使用者 ID（`123456789012345678`）或完整寫法（`discord:123456789012345678`）。Telegram 請用數字 ID。

### 常見的做法

**只有自己用**：開放頻道，再把自己加入名單。Owner 本來就能用，加入自己只是讓名單不為空，其他人就不能用了：

```
/coffee channel on
/coffee member add @你自己
```

**團隊共用**：開放就好，所有人都能對話；讓信任的人當 Admin。

**專門給 bot 的頻道**：開放後再 `/coffee channel mention off`，不用每次 @。

## 私訊

私訊的規則對所有平台的私訊一體適用，由**私訊政策**決定。Owner 一定可以私訊 bot，每個人和 bot 的私訊是各自獨立的對話。

| 政策 | 誰可以私訊 |
|---|---|
| `allowlist`（預設） | 只有私訊名單上的人 |
| `pairing` | 名單上的人；陌生人會收到驗證碼，Owner 核准後加入名單 |
| `off` | 只有 Owner |

| 想要 | 指令 |
|---|---|
| 切換政策 | `/coffee dm policy pairing` |
| 允許某人私訊 | `/coffee dm allow @某人` |
| 取消某人的私訊權限 | `/coffee dm remove @某人` |
| 看政策與名單 | `/coffee dm show` |

### 用驗證碼核准（pairing）

適合不知道對方使用者 ID 的時候，例如 Telegram：

1. Owner 執行 `/coffee dm policy pairing`
2. 對方私訊 bot，bot 回覆一組 6 碼驗證碼，例如 `ABC234`
3. 對方把驗證碼告訴你
4. 你在任何地方執行 `/coffee dm pair ABC234`，對方就加入私訊名單

驗證碼 1 小時後失效；同時最多 3 組未核准的驗證碼，同一個人最多收到兩次回覆，避免被洗版。

`config.yaml` 的 `access.dm` 只是初始值。用 `/coffee dm` 改過之後就以資料庫為準，再改 `config.yaml` 不會生效。

## 其他 bot 與 app

預設 bot 不理會其他 bot、app、webhook 發的訊息。要讓它們也能叫 Claude（例如讓別的 bot 把通知轉給 Claude 處理），在那個頻道執行：

```
/coffee channel bots on
```

開啟後的規則：

- 其他 bot **一定要 @bot 或回覆 bot** 才會被回應，即使頻道設了 `mention off`，避免兩個 bot 互相回覆停不下來
- 連續 5 則 bot 訊息之後，要等有人發言才會再回應 bot。數量用 `/coffee channel bots on 10` 設定（1–9999；`-1` 表示不限制，兩個 bot 可能會一直互相回應，請小心使用），預設值是 `config.yaml` 的 `defaults.botMessagesInARow`
- bot 一律以 User 身分處理，不能用管理指令，就算被加進 Admin 名單也一樣
- 頻道有使用者名單時，bot 也要在名單上：`/coffee member add @某個bot`
- 私訊一律不接受其他 bot
- **Telegram**：Telegram 不會把其他 bot 的訊息送給 bot，這個設定沒有作用
- **Slack**：bot 要被邀請進頻道，才收得到其他 app 的訊息

## ban：完全無視某人

```
/coffee ban add @某人
```

被 ban 的人（或 bot），bot 會直接無視他在**所有頻道和私訊**的訊息、指令和按鈕，不會有任何回應，即使他在使用者或 Admin 名單上也一樣。他設定的排程和提醒也不會執行。

- `/coffee ban remove @某人` 解除，`/coffee ban list` 查看
- Owner 不能被 ban
- Discord 上被 ban 的人輸入指令時，畫面會顯示「應用程式沒有回應」

## 稽核紀錄

存取設定的每次變更、管理指令、每個權限確認的結果（誰允許或拒絕了什麼），都會寫進資料庫的 `audit_log` 資料表。
