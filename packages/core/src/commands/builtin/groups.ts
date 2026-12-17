import type { CommandGroup } from '../spec.js'

export const SESSION_GROUP: CommandGroup = { name: 'session', description: '列出、接回、刪除對話' }
export const SYSTEM_GROUP: CommandGroup = {
  name: 'system',
  description: '這個頻道給 Claude 的固定指示',
}
export const CWD_GROUP: CommandGroup = { name: 'cwd', description: '這個頻道的工作目錄' }
export const CHANNEL_GROUP: CommandGroup = { name: 'channel', description: '這個頻道的開放設定' }
export const MEMBER_GROUP: CommandGroup = {
  name: 'member',
  description: '這個頻道的使用者與 Admin',
}
export const DM_GROUP: CommandGroup = { name: 'dm', description: '私訊的權限' }
export const SCHEDULE_GROUP: CommandGroup = {
  name: 'schedule',
  description: '這個聊天室的週期性排程',
}
export const REMIND_GROUP: CommandGroup = { name: 'remind', description: '這個聊天室的單次提醒' }
export const BAN_GROUP: CommandGroup = { name: 'ban', description: 'bot 完全無視的人' }

export const ON_OFF = ['on', 'off'] as const
export const ON_OFF_DEFAULT = ['on', 'off', 'default'] as const
