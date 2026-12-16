# Slack

Slack 使用 Socket Mode 連線，不需要公開的網址或開防火牆。先照[快速開始](./getting-started)準備好環境（第 1、3 步），再回到這頁。

## 1. 用 manifest 建立 Slack app

1. 打開 <https://api.slack.com/apps> → **Create New App** → **From a manifest**
2. 選擇要安裝的 workspace
3. 選 **YAML**，把下面整段貼上（`name` 和 `display_name` 可以改），按 **Next** → **Create**

```yaml
display_information:
  name: Claude
features:
  bot_user:
    display_name: Claude
    always_online: true
  app_home:
    messages_tab_enabled: true
    messages_tab_read_only_enabled: false
  slash_commands:
    - command: /chat
      description: 把內容送進這個頻道的 session（不需要 @bot）
      usage_hint: "<content>"
      should_escape: true
    - command: /new
      description: 清除上下文，在這個頻道開始新的 session
      usage_hint: "[<title>]"
      should_escape: true
    - command: /stop
      description: 中斷目前的回合
      usage_hint: "[all]"
      should_escape: true
    - command: /status
      description: 顯示這個頻道 session 的狀態
      should_escape: true
    - command: /model
      description: 切換這個頻道 session 使用的模型
      usage_hint: "<name>"
      should_escape: true
    - command: /session
      description: 列出、接回或刪除 Claude Code 的 session
      usage_hint: "[action:<list|assign|delete>] [all] [<id>]"
      should_escape: true
    - command: /mode
      description: 切換這個頻道 session 的權限模式
      usage_hint: "<default|acceptEdits|plan|bypassPermissions>"
      should_escape: true
    - command: /system
      description: 設定或查看這個頻道的自訂指示
      usage_hint: "[clear] [<content>]"
      should_escape: true
    - command: /cwd
      description: 設定這個頻道的工作目錄
      usage_hint: "[clear] [project_settings] [<path>]"
      should_escape: true
    - command: /access
      description: 管理這個頻道的開放設定、使用者與私訊政策
      usage_hint: "<action> [user:<user>] [policy:<pairing|allowlist|disabled>] [code:<code>]"
      should_escape: true
    - command: /usage
      description: 查看今天、本週、本月的費用
      should_escape: true
oauth_config:
  scopes:
    bot:
      - app_mentions:read
      - channels:history
      - groups:history
      - im:history
      - mpim:history
      - chat:write
      - files:read
      - files:write
      - commands
      - users:read
settings:
  event_subscriptions:
    bot_events:
      - app_mention
      - message.channels
      - message.groups
      - message.im
      - message.mpim
  interactivity:
    is_enabled: true
  socket_mode_enabled: true
  token_rotation_enabled: false
```

::: warning 不要改指令名稱
bot 只認得上面這些指令名稱。如果 workspace 裡其他 app 也有同名的指令（例如 `/status`），Slack 會在執行時讓使用者選要交給哪個 app。
:::

## 2. 取得兩組 token

1. **Basic Information** → **App-Level Tokens** → **Generate Token and Scopes**：
   - 名稱隨意，scope 選 `connections:write`
   - 產生的 `xapp-...` 就是 `SLACK_APP_TOKEN`
2. **Install App** → **Install to Workspace** → 允許
   - **Bot User OAuth Token**（`xoxb-...`）就是 `SLACK_BOT_TOKEN`

## 3. 找到你的成員 ID

在 Slack 點自己的頭像 → **個人檔案** → **⋮** → **複製成員 ID**，像 `U0123ABCD`。

## 4. 設定

`.env`：

```sh
SLACK_BOT_TOKEN=xoxb-...
SLACK_APP_TOKEN=xapp-...
```

`config.yaml`：

```yaml
owners:
  - slack:U0123ABCD          # 你的成員 ID，前面加 slack:

adapters:
  discord:
    enabled: false           # 不用 Discord 就關掉
  slack:
    enabled: true
```

`pnpm build && pnpm start`，log 出現 `"platforms":["slack"]` 和 `bridge started` 就成功了。

## 5. 開始使用

1. 在要用的頻道輸入 `/invite @Claude`（你的 bot 名稱），把 bot 加進頻道
2. Owner 執行 `/access enable`
3. `@Claude 你好`

也可以在側邊欄的 **Apps** 找到 bot，直接傳私訊。

## 指令的寫法

參數直接寫在指令後面，規則和 Telegram 相同：

| 寫法 | 例子 |
|---|---|
| 整段文字當主要參數 | `/chat 幫我看這個錯誤`、`/mode plan`、`/cwd /home/you/projects/app` |
| `名稱:值`，有空白時加引號 | `/new title:"週報 bot"` |
| 開關：寫名稱就是開 | `/stop all`、`/cwd clear` |
| 指定使用者可以直接 @ | `/access allow user:@小明` |

寫錯時 bot 會回覆用法說明，不會執行。

## 和 Discord 不同的地方

- bot 不會「回覆」你的訊息：頻道裡的訊息得到頻道裡的回覆；在討論串裡發言，回覆就在討論串裡
- 在 bot 訊息底下的討論串裡發言，不用 @ 也算是對 bot 說話
- slash command 在討論串裡執行時，視為頻道層級（Slack 不提供討論串資訊）
- Slack 沒有「輸入中」提示，進度都顯示在回覆的狀態列
- Claude 回覆中的 `@channel`、`@here` 不會真的通知所有人
