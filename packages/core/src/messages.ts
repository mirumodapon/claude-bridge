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
  restarted: '⚠️ Bot 重新啟動了，先前進行中的回合已中斷，請重新送出訊息。',
  unknownCommand: '找不到這個指令。',
  forbidden: '你沒有使用這個指令的權限。',
  invalidArgs: '參數不正確：',
  commandFailed: '指令執行失敗，請稍後再試。',
  chatSubmitted: '已送出。',
  chatQueued: (position: number): string => `已送出，目前排在第 ${position} 位。`,
  newSession: (title: string | undefined): string =>
    title ? `🆕 已開始新的 session：${title}` : '🆕 已開始新的 session，先前的上下文已清除。',
  stopped: '⏹️ 已要求中斷目前的回合。',
  stoppedAll: '⏹️ 已要求中斷目前的回合，並清空排隊中的訊息。',
  nothingToStop: '目前沒有進行中的回合。',
  modelChanged: (model: string): string => `🧠 模型已切換為 \`${model}\``,
  noSessions: '這裡還沒有任何 session。',
  systemShown: (prompt: string | null): string =>
    prompt ? `目前的自訂指示：\n${prompt}` : '這個頻道沒有自訂指示。',
  systemSaved: '已更新這個頻道的自訂指示，下一次啟動 session 時生效。',
  systemCleared: '已清除這個頻道的自訂指示，下一次啟動 session 時生效。',
  accessUserRequired: '這個動作需要指定 user（@提及、使用者 ID，或 platform:id）。',
  accessPolicyRequired: '這個動作需要指定 policy。',
  accessUpdated: '存取設定已更新。',
  chatOnly: '純聊天模式',
  modeChanged: (label: string): string => `🔐 權限模式已切換為「${label}」`,
  modeForbidden: (label: string): string => `你沒有權限切換到「${label}」模式。`,
  modeCancelled: '已取消，權限模式沒有變更。',
  bypassConfirm:
    '⚠️ 「全部允許」模式下，Claude 的所有操作（包括執行任何指令、刪除檔案）都不會再詢問。確定要開啟嗎？',
  confirmYes: '確定',
  confirmNo: '取消',
  cwdSet: (path: string): string =>
    `📁 工作目錄已設定為 \`${path}\`。這個頻道會從新的 session 開始。`,
  cwdCleared: '📁 已清除工作目錄，這個頻道回到純聊天模式，並從新的 session 開始。',
  cwdShown: (path: string | null, loadsProjectSettings: boolean): string =>
    path
      ? `📁 工作目錄：\`${path}\`（${loadsProjectSettings ? '讀取' : '不讀取'}專案設定）`
      : '📁 這個頻道沒有工作目錄（純聊天模式）。',
  cwdNotAbsolute: '請提供絕對路徑。',
  cwdNotFound: '找不到這個路徑。',
  cwdOutsideRoots: (roots: readonly string[]): string =>
    roots.length > 0
      ? `工作目錄必須在以下目錄底下：${roots.map((r) => `\`${r}\``).join('、')}`
      : '還沒有設定 workspaceRoots，無法設定工作目錄。',
  passthroughBlocked: (name: string): string => `不允許使用 \`${name}\` 這個 Claude Code 指令。`,
  actionUnavailable: '這個按鈕已經失效了。',
  turnTimeout: '⏱️ 這個回合超過時間上限，已自動中斷。',
  retrying: '🔁 重新送出了。',
  pairCodeRequired: '請提供配對驗證碼（code）。',
  pairCodeInvalid: '驗證碼不存在或已經過期。',
  pairApproved: (userId: string): string => `已核准 ${userId} 使用私訊。`,
  paired: '✅ 配對完成，現在可以直接私訊我了。',
  pairingCode: (code: string): string =>
    `你還沒有被授權使用這個 bot。請把這組驗證碼交給 bot 的管理者：\`${code}\`（1 小時內有效）`,
  usageNote: '費用為 Claude Code 回報的估計值。',
  shuttingDown: '⏳ Bot 正在關機，請稍後再試。',
  bypassBanner: '⚠️ 全部允許模式：Claude 的所有操作都不會詢問',
} as const

export const STATE_LABELS = {
  cold: '休眠',
  starting: '啟動中',
  idle: '待命',
  running: '執行中',
  waiting_permission: '等待確認',
} as const
