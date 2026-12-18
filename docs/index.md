---
layout: home

hero:
  name: Claude Chat Bridge
  text: 在聊天室裡使用 Claude Code
  tagline: 自己架設的 bot，讓 Discord、Telegram、Slack 的每個頻道都有一個獨立的 Claude Code
  actions:
    - theme: brand
      text: 快速開始
      link: /guide/getting-started
    - theme: alt
      text: 運作方式
      link: /guide/concepts

features:
  - title: 一個頻道一段對話
    details: 在頻道裡 @bot 就能對話，上下文會延續；回覆某則訊息、或請它看前面的討論，Claude 也能參考聊天室裡的其他訊息。
  - title: 在你的專案裡寫程式
    details: 替頻道指定工作目錄後，Claude 能讀寫檔案、執行指令，有風險的動作都會先在聊天室詢問。
  - title: 和電腦上的 claude 接續
    details: 聊天室的對話可以在電腦上用 claude --resume 繼續，反過來也行，記憶也共用。
  - title: 排程與提醒
    details: 讓 Claude 每天早上整理新聞、30 分鐘後提醒開會，結果直接傳到聊天室。
  - title: 誰能用由你決定
    details: 頻道預設關閉，Owner 逐一開放；可以限制使用者、指定 Admin、用驗證碼核准私訊、ban 掉搗亂的人。
  - title: 三個平台同時連線
    details: Discord、Telegram、Slack 可以同時啟用，指令與行為一致。
---

## 從哪裡開始

| 我想要… | 看這裡 |
|---|---|
| 先了解這個 bot 能做什麼、怎麼運作 | [運作方式](./guide/concepts)（5 分鐘） |
| 第一次架設，用 Discord 跑起來 | [快速開始](./guide/getting-started)（約 15 分鐘） |
| 改用或加上 Telegram、Slack | [Telegram](./guide/telegram)、[Slack](./guide/slack) |
| 學會日常使用 | [和 Claude 對話](./guide/usage) → [工作目錄與權限](./guide/workspace) |
| 讓其他人使用、管理權限 | [存取控制](./guide/access) |
| 長期在伺服器上執行 | [Docker 部署](./guide/docker) 或 [用 systemd 常駐](./guide/operations#用-systemd-常駐) |
| 查某個指令或設定值 | [指令一覽](./guide/commands)、[設定說明](./guide/configuration) |
| bot 沒有反應或出錯 | [疑難排解](./guide/troubleshooting) |
| 修改 bot 的程式碼 | [開發環境](./guide/development) |
