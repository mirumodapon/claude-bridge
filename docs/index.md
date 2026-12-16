---
layout: home

hero:
  name: Claude Chat Bridge
  text: 在聊天室裡使用 Claude Code
  tagline: 自己架設的 bot，讓每個 Discord、Telegram、Slack 頻道都有一個獨立的 Claude Code session
  actions:
    - theme: brand
      text: 快速開始
      link: /guide/getting-started
    - theme: alt
      text: 運作方式
      link: /guide/concepts

features:
  - title: 一個頻道一個 session
    details: 在頻道裡 @bot 就能對話，上下文會延續；/claude new 隨時重新開始。
  - title: 在你的專案裡寫程式
    details: 指定工作目錄後，Claude 可以讀寫檔案、執行指令，每個有風險的動作都會先在聊天室詢問。
  - title: 誰能用由你決定
    details: 頻道預設關閉，Owner 逐一開放；可限制使用者、指定 Admin、用驗證碼核准私訊。
  - title: 三個平台同時連線
    details: Discord、Telegram、Slack 可以同時啟用，指令與行為一致。
---

## 從哪裡開始

| 我想要… | 看這裡 |
|---|---|
| 了解這個 bot 能做什麼、怎麼運作 | [運作方式](./guide/concepts) |
| 第一次架設，用 Discord 跑起來 | [快速開始](./guide/getting-started)（約 15 分鐘） |
| 改用 Telegram 或 Slack | [Telegram](./guide/telegram)、[Slack](./guide/slack) |
| 長期在伺服器上執行 | [Docker 部署](./guide/docker) 或 [維運](./guide/operations#用-systemd-常駐) |
| 查某個設定值的意思 | [設定說明](./guide/configuration) |
| bot 沒有反應或出錯 | [疑難排解](./guide/troubleshooting) |
| 修改 bot 的程式碼 | [開發環境](./guide/development) |
