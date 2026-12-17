import { defineConfig } from 'vitepress'

export default defineConfig({
  lang: 'zh-TW',
  title: 'Claude Chat Bridge',
  description: '在 Discord、Telegram、Slack 上使用 Claude Code 的自架 bot',
  cleanUrls: true,
  lastUpdated: true,
  themeConfig: {
    nav: [
      { text: '快速開始', link: '/guide/getting-started' },
      { text: '使用指南', link: '/guide/usage' },
      { text: '指令', link: '/guide/commands' },
      { text: '開發', link: '/guide/development' },
    ],
    sidebar: [
      {
        text: '開始',
        items: [
          { text: '運作方式', link: '/guide/concepts' },
          { text: '快速開始', link: '/guide/getting-started' },
        ],
      },
      {
        text: '平台設定',
        items: [
          { text: 'Discord', link: '/guide/discord' },
          { text: 'Telegram', link: '/guide/telegram' },
          { text: 'Slack', link: '/guide/slack' },
        ],
      },
      {
        text: '使用',
        items: [
          { text: '使用方式', link: '/guide/usage' },
          { text: '指令一覽', link: '/guide/commands' },
          { text: '存取控制', link: '/guide/access' },
          { text: '排程與提醒', link: '/guide/scheduler' },
        ],
      },
      {
        text: '部署與維運',
        items: [
          { text: '設定說明', link: '/guide/configuration' },
          { text: 'Docker 部署', link: '/guide/docker' },
          { text: '維運', link: '/guide/operations' },
          { text: '疑難排解', link: '/guide/troubleshooting' },
        ],
      },
      {
        text: '開發',
        items: [
          { text: '開發環境與指令', link: '/guide/development' },
          { text: '架構決策（ADR）', link: '/adr/' },
          { text: 'ADR-0001：以 VitePress 撰寫設計文件', link: '/adr/0001-vitepress-design-docs' },
          { text: 'ADR-0002：改用 VitePress 2.0', link: '/adr/0002-vitepress-2' },
          { text: 'ADR-0003：以頻道為 session 單位', link: '/adr/0003-channel-sessions' },
        ],
      },
    ],
    outline: { level: [2, 3], label: '本頁目錄' },
    docFooter: { prev: '上一頁', next: '下一頁' },
    lastUpdated: { text: '最後更新' },
  },
})
