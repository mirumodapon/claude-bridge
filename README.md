# Claude Chat Bridge

自己架設的聊天 bot：在 Discord、Telegram、Slack 的頻道裡 @bot，就能和 Claude Code 對話。每個頻道是一個獨立的 session，指定工作目錄後 Claude 還能在你的專案裡讀寫檔案、執行指令，有風險的動作都會先在聊天室詢問。

## 快速開始

需要 Node.js 26、pnpm 12，以及 Claude Code 的登入（或 `ANTHROPIC_API_KEY`）。

```sh
pnpm install
pnpm build
cp .env.example .env && chmod 600 .env      # 填入 bot token
cp config.example.yaml config.yaml          # 填入 owners、workspaceRoots、chatSandboxDir
pnpm start
```

接著在聊天室執行 `/access action:enable` 開放頻道，然後 @bot。

完整的步驟（建立 Discord bot、填設定、開放頻道）見文件的[快速開始](docs/guide/getting-started.md)。

## 文件

文件在 [`docs/`](docs/)，用瀏覽器看：

```sh
pnpm docs:dev
```

| 主題 | 文件 |
|---|---|
| 運作方式 | [docs/guide/concepts.md](docs/guide/concepts.md) |
| 快速開始（Discord） | [docs/guide/getting-started.md](docs/guide/getting-started.md) |
| Telegram／Slack | [telegram.md](docs/guide/telegram.md)、[slack.md](docs/guide/slack.md) |
| 使用方式與指令 | [docs/guide/usage.md](docs/guide/usage.md) |
| 存取控制 | [docs/guide/access.md](docs/guide/access.md) |
| 設定說明 | [docs/guide/configuration.md](docs/guide/configuration.md) |
| Docker 部署 | [docs/guide/docker.md](docs/guide/docker.md) |
| 維運（systemd、備份、更新） | [docs/guide/operations.md](docs/guide/operations.md) |
| 疑難排解 | [docs/guide/troubleshooting.md](docs/guide/troubleshooting.md) |
| 開發 | [docs/guide/development.md](docs/guide/development.md) |
