import { defineConfig, type DefaultTheme } from 'vitepress'

const zhSidebar: DefaultTheme.SidebarItem[] = [
  {
    text: '入門',
    items: [
      { text: '運作方式', link: '/guide/concepts' },
      { text: '快速開始', link: '/guide/getting-started' },
    ],
  },
  {
    text: '連接平台',
    items: [
      { text: 'Discord', link: '/guide/discord' },
      { text: 'Telegram', link: '/guide/telegram' },
      { text: 'Slack', link: '/guide/slack' },
    ],
  },
  {
    text: '日常使用',
    items: [
      { text: '和 Claude 對話', link: '/guide/usage' },
      { text: '工作目錄與權限', link: '/guide/workspace' },
      { text: '舊對話與電腦上的 claude', link: '/guide/sessions' },
      { text: '排程與提醒', link: '/guide/scheduler' },
    ],
  },
  {
    text: '管理',
    items: [{ text: '存取控制', link: '/guide/access' }],
  },
  {
    text: '參考',
    items: [
      { text: '指令一覽', link: '/guide/commands' },
      { text: '設定說明', link: '/guide/configuration' },
      { text: '疑難排解', link: '/guide/troubleshooting' },
    ],
  },
  {
    text: '部署與維運',
    items: [
      { text: 'Docker 部署', link: '/guide/docker' },
      { text: '維運', link: '/guide/operations' },
    ],
  },
  {
    text: '開發',
    collapsed: true,
    items: [
      { text: '開發環境與指令', link: '/guide/development' },
      { text: '架構決策（ADR）', link: '/adr/' },
      { text: 'ADR-0001：以 VitePress 撰寫設計文件', link: '/adr/0001-vitepress-design-docs' },
      { text: 'ADR-0002：改用 VitePress 2.0', link: '/adr/0002-vitepress-2' },
      { text: 'ADR-0003：以頻道為 session 單位', link: '/adr/0003-channel-sessions' },
    ],
  },
]

const enSidebar: DefaultTheme.SidebarItem[] = [
  {
    text: 'Introduction',
    items: [
      { text: 'How it works', link: '/en/guide/concepts' },
      { text: 'Getting started', link: '/en/guide/getting-started' },
    ],
  },
  {
    text: 'Platforms',
    items: [
      { text: 'Discord', link: '/en/guide/discord' },
      { text: 'Telegram', link: '/en/guide/telegram' },
      { text: 'Slack', link: '/en/guide/slack' },
    ],
  },
  {
    text: 'Everyday use',
    items: [
      { text: 'Talking to Claude', link: '/en/guide/usage' },
      { text: 'Working directory and permissions', link: '/en/guide/workspace' },
      { text: 'Past conversations and the claude CLI', link: '/en/guide/sessions' },
      { text: 'Schedules and reminders', link: '/en/guide/scheduler' },
    ],
  },
  {
    text: 'Administration',
    items: [{ text: 'Access control', link: '/en/guide/access' }],
  },
  {
    text: 'Reference',
    items: [
      { text: 'Commands', link: '/en/guide/commands' },
      { text: 'Configuration', link: '/en/guide/configuration' },
      { text: 'Troubleshooting', link: '/en/guide/troubleshooting' },
    ],
  },
  {
    text: 'Deployment and operations',
    items: [
      { text: 'Docker', link: '/en/guide/docker' },
      { text: 'Operations', link: '/en/guide/operations' },
    ],
  },
  {
    text: 'Development',
    collapsed: true,
    items: [
      { text: 'Development setup', link: '/en/guide/development' },
      { text: 'Architecture decisions (ADR)', link: '/en/adr/' },
      { text: 'ADR-0001: VitePress for design docs', link: '/en/adr/0001-vitepress-design-docs' },
      { text: 'ADR-0002: Move to VitePress 2.0', link: '/en/adr/0002-vitepress-2' },
      { text: 'ADR-0003: One session per channel', link: '/en/adr/0003-channel-sessions' },
    ],
  },
]

export default defineConfig({
  title: 'Claude Chat Bridge',
  cleanUrls: true,
  lastUpdated: true,
  themeConfig: {
    search: {
      provider: 'local',
      options: {
        locales: {
          root: {
            translations: {
              button: { buttonText: '搜尋', buttonAriaLabel: '搜尋文件' },
              modal: {
                displayDetails: '顯示詳細內容',
                resetButtonTitle: '清除搜尋',
                backButtonTitle: '關閉搜尋',
                noResultsText: '找不到相關結果',
                footer: {
                  selectText: '選擇',
                  selectKeyAriaLabel: 'Enter',
                  navigateText: '切換',
                  navigateUpKeyAriaLabel: '上',
                  navigateDownKeyAriaLabel: '下',
                  closeText: '關閉',
                  closeKeyAriaLabel: 'Esc',
                },
              },
            },
          },
        },
      },
    },
  },
  locales: {
    root: {
      label: '繁體中文',
      lang: 'zh-TW',
      description: '在 Discord、Telegram、Slack 上使用 Claude Code 的自架 bot',
      themeConfig: {
        nav: [
          { text: '快速開始', link: '/guide/getting-started' },
          { text: '使用', link: '/guide/usage' },
          { text: '指令', link: '/guide/commands' },
          { text: '設定', link: '/guide/configuration' },
        ],
        sidebar: zhSidebar,
        outline: { level: [2, 3], label: '本頁目錄' },
        docFooter: { prev: '上一頁', next: '下一頁' },
        lastUpdated: { text: '最後更新' },
        langMenuLabel: '語言',
        returnToTopLabel: '回到頂端',
        sidebarMenuLabel: '選單',
        darkModeSwitchLabel: '外觀',
        lightModeSwitchTitle: '切換到淺色模式',
        darkModeSwitchTitle: '切換到深色模式',
        notFound: {
          title: '找不到這個頁面',
          quote: '網址可能打錯了，或這個頁面已經搬家。',
          linkText: '回到首頁',
        },
      },
    },
    en: {
      label: 'English',
      lang: 'en',
      link: '/en/',
      description: 'A self-hosted bot that brings Claude Code to Discord, Telegram and Slack',
      themeConfig: {
        nav: [
          { text: 'Getting started', link: '/en/guide/getting-started' },
          { text: 'Usage', link: '/en/guide/usage' },
          { text: 'Commands', link: '/en/guide/commands' },
          { text: 'Configuration', link: '/en/guide/configuration' },
        ],
        sidebar: enSidebar,
        outline: { level: [2, 3] },
      },
    },
  },
})
