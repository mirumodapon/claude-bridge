export const MESSAGES = {
  statusThinking: '⏳ 思考中…',
  statusQueued: (position: number): string => `⏳ 排隊中（第 ${position} 位）`,
  statusPermissionWait: (tool: string): string => `🔐 等待確認：${tool}`,
  statusStalled: (seconds: number): string => `⚠️ 似乎卡住了（${seconds} 秒沒有進展）`,
  statusDone: (duration: string, cost: string | null): string =>
    cost === null ? `✅ 完成 · ${duration}` : `✅ 完成 · ${duration} · ${cost}`,
  statusError: (message: string): string => `❌ ${message}`,
  doneMention: (mention: string, duration: string): string => `${mention} 完成了（${duration}）`,
  durationSeconds: (seconds: number): string => `${seconds} 秒`,
  durationMinutes: (minutes: number, seconds: number): string => `${minutes} 分 ${seconds} 秒`,
  askDetailButton: '看更多',
  askNotAllowed: '你沒有權限回答這個確認。',
  askAlreadyAnswered: '已經回答過了。',
  askUnknown: '這個確認已經失效了。',
  askAnswered: (name: string, label: string): string => `✅ ${name} 選擇了「${label}」`,
  askExpired: '⌛ 已逾時或已取消',
  askNoDetail: '沒有更多內容。',
  turnStopButton: '中斷',
  turnRetryButton: '重試',
  commandUnknown: '這個指令目前沒有啟用。',
  commandLeftover: (leftover: string, usage: string): string =>
    usage === '' ? `看不懂這些參數：${leftover}` : `看不懂這些參數：${leftover}\n用法：${usage}`,
} as const
