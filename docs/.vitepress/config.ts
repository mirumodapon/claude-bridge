import { defineConfig } from 'vitepress'

export default defineConfig({
  lang: 'zh-TW',
  title: 'Claude Chat Bridge',
  description: '在聊天平台上和 Claude Code 對話的 bot：設計文件',
  cleanUrls: true,
  lastUpdated: true,
  themeConfig: {
    nav: [
      { text: '開發指南', link: '/guide/development' },
      { text: 'ADR', link: '/adr/' },
    ],
    sidebar: [
      {
        text: '指南',
        items: [
          { text: '開發環境與指令', link: '/guide/development' },
          { text: '部署與執行', link: '/guide/running' },
          { text: '設定說明', link: '/guide/configuration' },
        ],
      },
      {
        text: '架構決策（ADR）',
        items: [
          { text: '總覽與範本', link: '/adr/' },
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
