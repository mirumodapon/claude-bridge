export const MESSAGES = {
  interrupted: '已中斷',
  cancelledInQueue: '已取消（排隊中的訊息已清除）',
  maxTurns: '已達單一回合的步數上限，已停止。',
  budget: '已達單一回合的費用上限，已停止。',
  overloaded: 'Claude 服務暫時忙碌，請稍後再試。',
  executionError: '執行時發生錯誤，請稍後再試。',
  processCrash: 'Claude Code 程序意外結束，下一則訊息會自動重新啟動。',
  startFailed: '無法啟動 Claude Code，請稍後再試。',
  contextLost: '無法恢復先前的對話內容，下一則訊息會開始新的對話。',
} as const
