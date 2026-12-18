# Telegram

可以只用 Telegram，也可以和 Discord、Slack 同時使用。先照[快速開始](./getting-started)準備好環境（第 1、3 步），再回到這頁。

## 1. 建立 bot

1. 在 Telegram 打開 [@BotFather](https://t.me/BotFather)，傳 `/newbot`
2. 依指示輸入顯示名稱和使用者名稱（必須以 `bot` 結尾）
3. BotFather 會給你一組 token，像 `123456789:AAH...`，先記下來

### 要在群組使用：關閉 privacy mode

Telegram 的 bot 預設開啟 privacy mode，在群組裡只收得到指令和回覆 bot 的訊息，**看不到群組裡的一般訊息**，所以 @bot 提問或 `channel mention off` 都可能沒有反應。

1. 對 @BotFather 傳 `/setprivacy`，選你的 bot，選 **Disable**
2. **把 bot 移出群組再加回來**，設定才會生效

另一個做法是把 bot 設成群組管理員，管理員不受 privacy mode 限制。只在私訊使用的話可以跳過這步。

不需要用 `/setcommands` 設定指令，bot 啟動時會自動註冊。

## 2. 找到你的使用者 ID

Telegram 的使用者 ID 是一串數字（不是 @username）。私訊 [@userinfobot](https://t.me/userinfobot)，它會回覆你的 ID。

## 3. 設定

`.env`：

```sh
TELEGRAM_BOT_TOKEN=123456789:AAH...
```

`config.yaml`：

```yaml
owners:
  - telegram:12345678        # 你的使用者 ID，前面加 telegram:
  # - discord:...            # 同時使用 Discord 的話一起列上

adapters:
  discord:
    enabled: false           # 不用 Discord 就關掉，否則會要求 Discord 的 token
  telegram:
    enabled: true
```

`pnpm build && pnpm start`，log 出現 `"platforms":["telegram"]` 和 `bridge started` 就成功了。

## 4. 開始使用

- **私訊**：Owner 直接私訊 bot 就能用
- **群組**：把 bot 加進群組，Owner 在群組裡傳 `/coffee channel on`，然後 `@你的bot 你好`

群組裡回覆 bot 的訊息也算是對 bot 說話。論壇型群組的所有主題共用同一個 session，回覆會送到你發言的主題。

## 指令的寫法

Telegram 的指令選單只有 `/coffee` 一個。子指令和參數直接寫在後面：

| 寫法 | 例子 |
|---|---|
| 整段文字當主要參數 | `/coffee chat 幫我看這個錯誤`、`/coffee model claude-opus-5-5`、`/coffee mode plan`、`/coffee cwd set /home/you/projects/app` |
| `名稱:值` | `/coffee new title:重構` |
| 值有空白時加引號 | `/coffee new title:"週報 bot"` |
| 開關：寫名稱就是開 | `/coffee stop all`、`/coffee session list all` |

群組裡有好幾個 bot 時，可以寫成 `/coffee@你的bot new`。

指定使用者時，請用數字 ID（`/coffee member add 12345678`）。Telegram 的 @username 無法換成 ID。

## 和 Discord 不同的地方

- **沒有「只有你看得到」的訊息**：在群組執行 `/coffee channel show`、`/coffee status` 這類指令時，回覆會改成私訊給你。如果你從沒私訊過 bot（Telegram 不允許 bot 主動私訊陌生人），就直接回在群組。建議先私訊 bot 一次
- **檔案大小**：Telegram 只讓 bot 下載 20 MB 以內的檔案
- **不能讀聊天記錄**：Telegram 不開放 bot 讀取之前的訊息，`/coffee channel history` 在這裡沒有作用。想讓 Claude 看某則訊息，回覆那則訊息再叫 bot
- bot 離線期間收到的訊息，啟動時會略過，不會補回
- bot 重新啟動後，舊訊息上的按鈕會失效
