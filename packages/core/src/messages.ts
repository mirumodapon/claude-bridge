import { BOT_MESSAGES_UNLIMITED, type ReplyStyle } from '@repo/config'

import type { AvailableModel } from './agent/factory.js'

type TaskKind = 'schedule' | 'reminder'

const TASK_LABELS: Readonly<Record<TaskKind, string>> = { schedule: '排程', reminder: '提醒' }

/** One `- item` line per entry, each in code style. */
const bullets = (items: readonly string[]): string =>
  items.map((item) => `- \`${item}\``).join('\n')

const PREVIEW_LENGTH = 80
const preview = (text: string): string => {
  const line = text.replaceAll(/\s+/g, ' ').trim()
  return line.length > PREVIEW_LENGTH ? `${line.slice(0, PREVIEW_LENGTH)}…` : line
}

/** How each reply style looks, for command replies and `/coffee channel show`. */
export const REPLY_STYLE_LABELS: Readonly<Record<ReplyStyle, string>> = {
  live: '邊寫邊顯示（先回「思考中」，再一路編輯）',
  final: '先顯示進度與工具，完成時才放上文字',
  quiet: '只顯示「正在輸入」，完成時才送出',
}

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
  continuedElsewhere:
    '🔄 這個 session 在別處（例如電腦上的 claude）有新的對話，已重新載入後再回答。',
  restarted: '⚠️ Bot 重新啟動了，先前進行中的回合已中斷，請重新送出訊息。',
  unknownCommand: '找不到這個指令。',
  unknownCommandNamed: (path: string): string => `找不到 \`${path}\` 這個指令。`,
  rootDescription: '和 Claude 對話，以及管理這個 bot',
  helpHeader: (root: string): string => `**/${root} 指令**（只列出你在這裡可以用的）`,
  helpBasics: '基本',
  modelShown: (model: string): string => `目前的模型：\`${model}\``,
  modeShown: (label: string): string =>
    `目前的權限模式：「${label}」\n可選：default（逐一確認）、plan（只規劃）、acceptEdits（自動允許編輯，Admin）、auto（自動判斷，Admin）、bypassPermissions（全部允許，Owner）`,
  channelOn: '✅ 已開放這個頻道。',
  channelOff: '⛔ 已關閉這個頻道，bot 不會再回應這裡的訊息。',
  mentionOn: '之後要 @bot 才會回應。',
  mentionOff: '之後這個頻道的每則訊息都會交給 Claude，不用 @bot。',
  botsOn: (limit: number): string =>
    limit === BOT_MESSAGES_UNLIMITED
      ? '之後其他 bot 與 app @bot 或回覆 bot 時也會回應，不限制連續則數（兩個 bot 可能會一直互相回應，需要時用 `channel bots on <數量>` 加上限）。'
      : `之後其他 bot 與 app @bot 或回覆 bot 時也會回應（連續 ${limit} 則 bot 訊息後，要等有人發言才會再回應 bot）。`,
  botsOff: '之後不回應其他 bot 與 app 的訊息。',
  banned: (userId: string): string =>
    `已 ban ${userId}：bot 會無視他在所有頻道與私訊的訊息、指令和按鈕。`,
  unbanned: (userId: string): string => `已解除 ${userId} 的 ban。`,
  notBanned: (userId: string): string => `${userId} 沒有被 ban。`,
  banOwnerRefused: 'Owner 不能被 ban。',
  taskFired: (kind: TaskKind, id: string, prompt: string, lateSince: string | null): string =>
    `⏰ ${TASK_LABELS[kind]} \`${id}\` 時間到：${preview(prompt)}${lateSince ? `\n（原定 ${lateSince}，bot 當時沒有在執行，現在補上）` : ''}`,
  taskPrompt: (kind: TaskKind, id: string, now: string, timezone: string, prompt: string): string =>
    `[${TASK_LABELS[kind]} ${id} 自動觸發，現在時間 ${now}（${timezone}）。這是事先設定好的任務，沒有人在線上等著回答問題，請直接完成，你的回答會傳到聊天室。]\n\n${prompt}`,
  scheduleAdded: (id: string, cron: string, next: string): string =>
    `✅ 已新增排程 \`${id}\`（\`${cron}\`），下一次：${next}`,
  reminderAdded: (id: string, at: string): string => `✅ 已新增提醒 \`${id}\`，時間：${at}`,
  taskList: (kind: TaskKind, lines: readonly string[]): string =>
    lines.length === 0
      ? `這個聊天室沒有${TASK_LABELS[kind]}。`
      : `這個聊天室的${TASK_LABELS[kind]}：\n${lines.join('\n')}`,
  taskNotFound: (id: string): string => `這個聊天室沒有 \`${id}\` 這個排程或提醒。`,
  taskNotYours: '只有建立的人或 Admin 可以改這個排程或提醒。',
  taskRemoved: (id: string): string => `已刪除 \`${id}\`。`,
  taskPaused: (id: string): string => `已暫停排程 \`${id}\`，用 schedule resume 恢復。`,
  taskResumed: (id: string, next: string): string => `已恢復排程 \`${id}\`，下一次：${next}`,
  taskRunNow: (id: string): string => `正在執行 \`${id}\`（不影響原本的時間）。`,
  taskLimit: (limit: number): string => `這個聊天室的排程和提醒已經有 ${limit} 個，請先刪掉一些。`,
  scheduleInvalid:
    '看不懂這個時間。可以用「每天 09:00」「平日 09:00」「每週一 09:00」「每小時」，或 cron 格式（例如 `0 9 * * 1-5`）。',
  scheduleTooFrequent: (minutes: number): string => `排程最短每 ${minutes} 分鐘一次。`,
  whenInvalid:
    '看不懂這個時間。可以用「30m」「2h」「1d」「1h30m」、「09:00」（下一個 9 點），或「2026-12-20 09:00」。',
  whenPast: '這個時間已經過了。',
  whenTooFar: '提醒最多只能設定在一年內。',
  banList: (userIds: readonly string[]): string =>
    userIds.length === 0
      ? '目前沒有人被 ban。'
      : `被 ban 的人：\n${userIds.map((id) => `- ${id}`).join('\n')}`,
  memoryOn:
    '🧠 之後 Claude 會讀寫 Claude Code 的記憶（和電腦上的 claude 共用），從新的 session 開始。',
  memoryOff: '之後不使用 Claude Code 的記憶，從新的 session 開始。',
  footerOn: '之後回答最後會顯示「✅ 完成 · 時間 · 費用」。',
  footerOff: '之後回答最後不顯示完成列（只有回答本身）。',
  replyStyleSet: (style: ReplyStyle, isDefault: boolean): string =>
    `之後的回答：${REPLY_STYLE_LABELS[style]}${isDefault ? '（照 config.yaml）' : ''}。`,
  historyOn: (appliesNow: boolean): string =>
    `📜 Claude 需要時可以讀取這個聊天室之前的訊息${appliesNow ? '，下一則訊息開始生效' : '，這次回答結束後的下一次啟動生效'}。`,
  historyOff: (appliesNow: boolean): string =>
    `之後 Claude 不會讀取聊天記錄${appliesNow ? '' : '（這次回答結束後的下一次啟動生效）'}；回覆某則訊息時，那則訊息仍會一起傳給 Claude。`,
  historyUnsupported:
    '已設定，但這個平台不讓 bot 讀取聊天記錄（Telegram）。回覆某則訊息時，那則訊息仍會一起傳給 Claude。',
  skipOn: (appliesNow: boolean): string =>
    `🤐 之後 Claude 覺得不需要回覆的訊息（例如只是道謝、在跟別人說話）可以不回，已經送出的「思考中」也會刪掉${appliesNow ? '' : '（這次回答結束後的下一次啟動生效）'}。`,
  skipOff: (appliesNow: boolean): string =>
    `之後每則交給 Claude 的訊息都會回覆${appliesNow ? '' : '（這次回答結束後的下一次啟動生效）'}。`,
  projectSettingsOn: '之後會讀取專案裡的 CLAUDE.md 與 .claude/ 設定，並從新的 session 開始。',
  projectSettingsOff: '之後不讀取專案設定，並從新的 session 開始。',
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
  modelChangedUnverified: (model: string): string =>
    `🧠 模型已切換為 \`${model}\`（目前無法取得模型清單，沒有確認這個模型是否存在）`,
  modelUnknown: (model: string, available: readonly AvailableModel[]): string =>
    [
      `❌ 找不到 \`${model}\` 這個模型，模型沒有變更。可以用的模型：`,
      ...available.map((m) =>
        m.resolvedId && m.resolvedId !== m.id
          ? `- \`${m.id}\`：${m.displayName}（\`${m.resolvedId}\`）`
          : `- \`${m.id}\`：${m.displayName}`,
      ),
    ].join('\n'),
  noSessions: '這裡還沒有任何 session。',
  systemShown: (prompt: string | null, fallback: string | null): string => {
    if (prompt) return `目前的自訂指示：\n${prompt}`
    if (fallback) return `這個頻道沒有自己的指示，使用 config.yaml 的預設：\n${fallback}`
    return '這個頻道沒有自訂指示。'
  },
  systemSaved: '已更新這個頻道的自訂指示，下一次啟動 session 時生效。',
  systemCleared: '已清除這個頻道的自訂指示，下一次啟動 session 時生效。',
  accessUserRequired: '看不懂這個使用者，請用 @提及、使用者 ID，或 platform:id。',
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
  pairCodeInvalid: '驗證碼不存在或已經過期。',
  pairApproved: (userId: string): string => `已核准 ${userId} 使用私訊。`,
  paired: '✅ 配對完成，現在可以直接私訊我了。',
  pairingCode: (code: string): string =>
    `你還沒有被授權使用這個 bot。請把這組驗證碼交給 bot 的管理者：\`${code}\`（1 小時內有效）`,
  usageNote: '費用為 Claude Code 回報的估計值。',
  shuttingDown: '⏳ Bot 正在關機，請稍後再試。',
  paused: (root: string): string =>
    `⏸️ Bot 已暫停：所有頻道和私訊的新訊息都不會交給 Claude，已經在跑或排隊中的回合會跑完。用 \`/${root} resume\` 恢復。`,
  alreadyPaused: (by: string, since: string, root: string): string =>
    `Bot 已經在 ${since} 由 ${by} 暫停了，用 \`/${root} resume\` 恢復。`,
  reloaded: (applied: readonly string[], pending: readonly string[]): string =>
    [
      applied.length === 0 && pending.length === 0
        ? '🔄 已重新讀取設定檔，沒有變更。'
        : applied.length === 0
          ? '🔄 已重新讀取設定檔，沒有可以立即套用的變更。'
          : `🔄 已重新讀取設定檔，套用了：\n${bullets(applied)}`,
      ...(pending.length === 0 ? [] : [`⚠️ 這些設定要重啟 bot 才會生效：\n${bullets(pending)}`]),
    ].join('\n\n'),
  reloadInvalid: (issues: readonly string[]): string =>
    `❌ 設定檔有錯，沒有套用任何變更：\n${bullets(issues)}`,
  reloadUnavailable: '這個環境不支援重新讀取設定檔，請重啟 bot。',
  resumed: '▶️ Bot 已恢復，會繼續回應訊息。',
  notPaused: 'Bot 目前沒有暫停。',
  pausedNotice: '⏸️ Bot 暫停中，暫時不會回應。',
  statusPaused: (since: string): string => `**Bot**：⏸️ 從 ${since} 起暫停中，所有頻道都不會回應`,
  bypassBanner: '⚠️ 全部允許模式：Claude 的所有操作都不會詢問',
  thisChannel: '這個頻道',
  untitled: '（未命名）',
  chatOnlyShort: '💬 聊天',
  sessionListHeader: (total: number, shown: number): string =>
    total > shown
      ? `**Session**（最近 ${shown} 個，共 ${total} 個）`
      : `**Session**（${total} 個）`,
  sessionListHint: (root: string): string =>
    `接回到這個頻道：\`/${root} session assign <ID>\`　刪除：\`/${root} session delete <ID>\`\n在電腦上接續：\`/${root} session show <ID>\`　電腦上 claude 開的 session 也能用 ID 接回（Owner）`,
  sessionIdTooShort: (min: number): string => `session ID 至少要 ${min} 碼。`,
  sessionNotFound: (id: string): string => `找不到 ID 為 \`${id}\` 的 session。`,
  sessionAmbiguous: (ids: readonly string[]): string =>
    `有多個 session 符合，請輸入更長的 ID：${ids.map((id) => `\`${id}\``).join('、')}`,
  sessionForbidden:
    '你沒有權限操作這個 session：其他頻道的 session，或工作目錄不同的 session，只有 Owner 能操作。',
  sessionChatOnly: (root: string): string =>
    `這是純聊天模式的 session，這個頻道設定了工作目錄，無法接回。請先 \`/${root} cwd clear\`。`,
  sessionCwdUnavailable: (cwd: string): string =>
    `這個 session 的工作目錄 \`${cwd}\` 已經不存在，或不在 workspaceRoots 底下，無法接回。`,
  sessionAlreadyHere: '這個 session 已經在這個頻道了。',
  sessionBusy: (isHere: boolean, root: string): string =>
    isHere
      ? `這個頻道還有回合在進行或排隊，請等它結束，或先 \`/${root} stop all\`。`
      : '這個 session 正在另一個頻道進行回合，請等它結束再試。',
  sessionAssigned: (id: string, title: string | null, cwd: string | null, root: string): string =>
    [
      `▶ 已接回 session \`${id}\`${title ? `「${title}」` : ''}，下一則訊息會延續之前的對話。`,
      ...(cwd ? [`工作目錄：\`${cwd}\`（\`/${root} new\` 後回到這個頻道原本的設定）`] : []),
    ].join('\n'),
  sessionMovedAway: (to: string): string =>
    `這個頻道的 session 已經移到 ${to}，下一則訊息會開始新的對話。`,
  sessionShown: (session: {
    readonly id: string
    readonly title: string | null
    readonly dir: string
    readonly isChatOnly: boolean
    readonly command: string
  }): string =>
    [
      `**Session** \`${session.id}\`${session.title ? `「${session.title}」` : ''}`,
      `目錄：\`${session.dir}\`${session.isChatOnly ? '（純聊天的沙盒）' : ''}`,
      '在電腦上接續：',
      '```',
      session.command,
      '```',
      '⚠️ 不要同時在聊天室和電腦上使用同一個 session，對話會分岔。',
    ].join('\n'),
  sessionDeleted: (id: string): string =>
    `已刪除 session \`${id}\`。Claude Code 的對話紀錄檔仍保留在磁碟上。`,
  sessionDeletedNotice: '這個頻道的 session 已被刪除，下一則訊息會開始新的對話。',
} as const

export const STATE_LABELS = {
  cold: '休眠',
  starting: '啟動中',
  idle: '待命',
  running: '執行中',
  waiting_permission: '等待確認',
} as const
