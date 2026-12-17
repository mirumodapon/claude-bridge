import { describe, expect, it } from 'vitest'

import { checkSchedule, formatTime, nextScheduleRun, parseWhen, toCronPattern } from './time.js'

const TZ = 'Asia/Taipei'
// Thursday 2026-12-17 11:00 in Taipei.
const NOW = Date.parse('2026-12-17T03:00:00Z')
const at = (iso: string): number => Date.parse(iso)

describe('toCronPattern', () => {
  it('turns friendly forms into cron and leaves cron alone', () => {
    expect(toCronPattern('每天 09:00')).toBe('0 9 * * *')
    expect(toCronPattern('daily 9:30')).toBe('30 9 * * *')
    expect(toCronPattern('平日 18:05')).toBe('5 18 * * 1-5')
    expect(toCronPattern('每週一 08:00')).toBe('0 8 * * 1')
    expect(toCronPattern('weekly fri 17:00')).toBe('0 17 * * 5')
    expect(toCronPattern('每小時')).toBe('0 * * * *')
    expect(toCronPattern('0  9 * * 1-5')).toBe('0 9 * * 1-5')
  })
})

describe('checkSchedule', () => {
  it('gives the next run in the time zone', () => {
    expect(checkSchedule('平日 09:00', TZ, NOW)).toEqual({
      ok: true,
      value: { cron: '0 9 * * 1-5', nextRunAt: at('2026-12-18T01:00:00Z') },
    })
    expect(checkSchedule('@daily', TZ, NOW)).toMatchObject({ ok: true })
  })

  it('rejects bad, second-level and too frequent patterns', () => {
    expect(checkSchedule('every day', TZ, NOW)).toEqual({ ok: false, error: 'invalid' })
    expect(checkSchedule('0 0 9 * * *', TZ, NOW)).toEqual({ ok: false, error: 'invalid' })
    expect(checkSchedule('* * * * *', TZ, NOW)).toEqual({ ok: false, error: 'too_frequent' })
    expect(checkSchedule('*/2 9 * * *', TZ, NOW)).toEqual({ ok: false, error: 'too_frequent' })
    expect(checkSchedule('*/5 * * * *', TZ, NOW)).toMatchObject({ ok: true })
  })

  it('finds the run after a given time', () => {
    expect(nextScheduleRun('0 9 * * *', TZ, at('2026-12-18T01:00:00Z'))).toBe(
      at('2026-12-19T01:00:00Z'),
    )
  })
})

describe('parseWhen', () => {
  it('reads relative times', () => {
    expect(parseWhen('30m', TZ, NOW)).toEqual({ ok: true, value: NOW + 30 * 60_000 })
    expect(parseWhen('1h30m', TZ, NOW)).toEqual({ ok: true, value: NOW + 90 * 60_000 })
    expect(parseWhen('2d', TZ, NOW)).toEqual({ ok: true, value: NOW + 2 * 86_400_000 })
  })

  it('reads a clock time as the next one and a date in the time zone', () => {
    expect(parseWhen('09:00', TZ, NOW)).toEqual({ ok: true, value: at('2026-12-18T01:00:00Z') })
    expect(parseWhen('15:30', TZ, NOW)).toEqual({ ok: true, value: at('2026-12-17T07:30:00Z') })
    expect(parseWhen('2026-12-20 9:00', TZ, NOW)).toEqual({
      ok: true,
      value: at('2026-12-20T01:00:00Z'),
    })
  })

  it('rejects nonsense, the past and the far future', () => {
    expect(parseWhen('tomorrow', TZ, NOW)).toEqual({ ok: false, error: 'invalid' })
    expect(parseWhen('0m', TZ, NOW)).toEqual({ ok: false, error: 'invalid' })
    expect(parseWhen('2026-12-01 09:00', TZ, NOW)).toEqual({ ok: false, error: 'past' })
    expect(parseWhen('400d', TZ, NOW)).toEqual({ ok: false, error: 'too_far' })
  })
})

describe('formatTime', () => {
  it('formats in the time zone', () => {
    expect(formatTime(at('2026-12-18T01:05:00Z'), TZ)).toBe('2026/12/18 09:05')
  })
})
