import { Cron } from 'croner'

import { err, ok, type Result } from '../shared/result.js'

const MINUTE_MS = 60_000
/** Schedules may not run more often than this: each run is a paid Claude turn. */
export const MIN_SCHEDULE_INTERVAL_MS: number = 5 * MINUTE_MS
/** Reminders can be set at most this far ahead. */
const MAX_REMINDER_AHEAD_MS = 366 * 24 * 60 * MINUTE_MS

export type ScheduleError = 'invalid' | 'too_frequent'
export type WhenError = 'invalid' | 'past' | 'too_far'

const TIME = String.raw`([01]?\d|2[0-3]):([0-5]\d)`
const WEEKDAYS: Readonly<Record<string, number>> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
  日: 0,
  天: 0,
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
}

/**
 * Turns the friendly forms into cron: `每天 09:00` / `daily 09:00`, `平日 09:00` /
 * `weekdays 09:00`, `每週一 09:00` / `weekly mon 09:00`, `每小時` / `hourly`. Anything else is
 * returned as is, to be read as a cron pattern.
 */
export function toCronPattern(input: string): string {
  const text = input.trim().replaceAll(/\s+/g, ' ')
  const lower = text.toLowerCase()
  if (lower === 'hourly' || text === '每小時') return '0 * * * *'
  const daily = new RegExp(`^(?:daily|每天|每日) ${TIME}$`, 'i').exec(text)
  if (daily) return `${Number(daily[2])} ${Number(daily[1])} * * *`
  const weekdays = new RegExp(`^(?:weekdays|平日|工作日) ${TIME}$`, 'i').exec(text)
  if (weekdays) return `${Number(weekdays[2])} ${Number(weekdays[1])} * * 1-5`
  const weekly = new RegExp(`^(?:weekly ([a-z]{3})|每(?:週|周|星期)(.)) ?${TIME}$`, 'i').exec(text)
  if (weekly) {
    const day = WEEKDAYS[(weekly[1] ?? weekly[2] ?? '').toLowerCase()]
    if (day !== undefined) return `${Number(weekly[4])} ${Number(weekly[3])} * * ${day}`
  }
  return text
}

/** The next run of a schedule after `after`, or an error for a bad or too frequent pattern. */
export function checkSchedule(
  input: string,
  timezone: string,
  after: number,
): Result<{ readonly cron: string; readonly nextRunAt: number }, ScheduleError> {
  const cron = toCronPattern(input)
  // Five fields or a nickname such as @daily: no seconds field.
  if (!cron.startsWith('@') && cron.split(' ').length !== 5) return err('invalid')
  let job: Cron
  try {
    job = new Cron(cron, { timezone })
  } catch {
    return err('invalid')
  }
  // A few runs ahead catch patterns like `*/2 9 * * *` that are frequent only part of the time.
  const runs = job.nextRuns(12, new Date(after)).map((run) => run.getTime())
  const [first] = runs
  if (first === undefined) return err('invalid')
  const isTooFrequent = runs.some(
    (run, i) => i > 0 && run - (runs[i - 1] ?? run) < MIN_SCHEDULE_INTERVAL_MS,
  )
  if (isTooFrequent) return err('too_frequent')
  return ok({ cron, nextRunAt: first })
}

/** The next run of a stored (already checked) pattern, or null if it has none. */
export function nextScheduleRun(cron: string, timezone: string, after: number): number | null {
  try {
    return new Cron(cron, { timezone }).nextRun(new Date(after))?.getTime() ?? null
  } catch {
    return null
  }
}

/**
 * When a reminder fires: `30m`, `2h`, `1d`, `1h30m` from now; `09:00` (the next one); or
 * `2026-12-20 09:00` in `timezone`.
 */
export function parseWhen(input: string, timezone: string, now: number): Result<number, WhenError> {
  const text = input.trim().replaceAll(/\s+/g, ' ')
  const relative = /^(?:(\d+)d)?(?:(\d+)h)?(?:(\d+)m(?:in)?)?$/i.exec(text)
  if (relative && text !== '') {
    const [, days = '0', hours = '0', minutes = '0'] = relative
    const ms = ((Number(days) * 24 + Number(hours)) * 60 + Number(minutes)) * MINUTE_MS
    if (ms <= 0) return err('invalid')
    return within(now + ms, now)
  }
  const clock = new RegExp(`^${TIME}$`).exec(text)
  if (clock) {
    const next = nextScheduleRun(`${Number(clock[2])} ${Number(clock[1])} * * *`, timezone, now)
    return next === null ? err('invalid') : ok(next)
  }
  const date = new RegExp(String.raw`^(\d{4})-(\d{1,2})-(\d{1,2})[ T]${TIME}$`).exec(text)
  if (date) {
    const [, year, month, day, hour, minute] = date
    const iso = `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${minute}:00`
    let at: Date | null
    try {
      at = new Cron(iso, { timezone }).nextRun(new Date(now))
    } catch {
      return err('invalid')
    }
    return at === null ? err('past') : within(at.getTime(), now)
  }
  return err('invalid')
}

const pad = (value: string | undefined): string => (value ?? '').padStart(2, '0')

function within(at: number, now: number): Result<number, WhenError> {
  if (at <= now) return err('past')
  if (at - now > MAX_REMINDER_AHEAD_MS) return err('too_far')
  return ok(at)
}

/** `2026/12/20 09:00` in `timezone`. */
export function formatTime(ms: number, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(ms))
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? ''
  return `${part('year')}/${part('month')}/${part('day')} ${part('hour')}:${part('minute')}`
}
