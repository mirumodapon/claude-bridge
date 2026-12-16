import { FakeClock } from '@repo/core'
import { describe, expect, it } from 'vitest'
import { type EventContext, toButtonClick, toGateMessage, toSlashCommand } from './slack-events.js'

const CONTEXT: EventContext = {
  teamId: 'T1',
  attachments: {
    clock: new FakeClock(),
    botToken: 'xoxb-t',
    fetch: () => Promise.resolve(new Response('')),
  },
}

const EVENT = {
  type: 'message',
  user: 'U1',
  text: 'hi',
  ts: '1700000000.000100',
  channel: 'C1',
  channel_type: 'channel',
  team: 'T-EXTERNAL',
}

describe('toGateMessage', () => {
  it('maps a plain channel message', () => {
    expect(toGateMessage(EVENT, CONTEXT)).toEqual({
      source: 'message',
      ts: '1700000000.000100',
      userId: 'U1',
      isBot: false,
      text: 'hi',
      location: { teamId: 'T1', channelId: 'C1', isDirect: false, threadTs: null },
      parentUserId: null,
      attachments: [],
      createdAt: new Date(1_700_000_000_000),
    })
  })

  it('keeps thread replies and IM channels apart', () => {
    expect(
      toGateMessage({ ...EVENT, thread_ts: '1699.1', parent_user_id: 'UBOT' }, CONTEXT),
    ).toMatchObject({ location: { threadTs: '1699.1' }, parentUserId: 'UBOT' })
    expect(
      toGateMessage({ ...EVENT, channel: 'D1', channel_type: 'im' }, CONTEXT)?.location.isDirect,
    ).toBe(true)
  })

  it('marks other apps, and ignores its own messages, edits and other subtypes', () => {
    expect(toGateMessage({ ...EVENT, bot_id: 'B1' }, CONTEXT)).toMatchObject({
      userId: EVENT.user,
      isBot: true,
    })
    expect(
      toGateMessage({ ...EVENT, user: undefined, bot_id: 'B2', subtype: 'bot_message' }, CONTEXT),
    ).toMatchObject({ userId: 'B2', isBot: true })
    expect(toGateMessage({ ...EVENT, bot_id: 'B9' }, { ...CONTEXT, botId: 'B9' })).toBeNull()
    expect(toGateMessage({ ...EVENT, subtype: 'message_changed' }, CONTEXT)).toBeNull()
    expect(toGateMessage({ ...EVENT, subtype: 'channel_join' }, CONTEXT)).toBeNull()
    expect(toGateMessage({ ...EVENT, user: undefined }, CONTEXT)).toBeNull()
    expect(toGateMessage({ type: 'reaction_added' }, CONTEXT)).toBeNull()
  })

  it('maps app_mention events and file shares with downloadable files', () => {
    const shared = toGateMessage(
      {
        ...EVENT,
        type: 'app_mention',
        subtype: 'file_share',
        files: [
          {
            id: 'F1',
            name: 'a.png',
            mimetype: 'image/png',
            size: 3,
            url_private_download: 'https://files.slack.com/a.png',
          },
          { id: 'F2', mode: 'tombstone' },
          { id: 'F3', title: 'notes', size: 1, url_private_download: 'https://files.slack.com/n' },
        ],
      },
      CONTEXT,
    )

    expect(shared?.source).toBe('app_mention')
    expect(shared?.attachments).toEqual([
      expect.objectContaining({ id: 'F1', name: 'a.png', contentType: 'image/png', sizeBytes: 3 }),
      expect.objectContaining({ id: 'F3', name: 'notes', sizeBytes: 1 }),
    ])
    expect('contentType' in (shared?.attachments[1] ?? {})).toBe(false)
  })
})

describe('toButtonClick', () => {
  const BODY = {
    type: 'block_actions',
    user: { id: 'U1', username: 'ann', name: 'ann' },
    channel: { id: 'C1' },
    message: { ts: '2.0', thread_ts: '1.0' },
    container: { type: 'message', channel_id: 'C1', message_ts: '2.0' },
    actions: [{ action_id: 'turn:retry:t1', type: 'button' }],
  }

  it('reads the clicked message and its thread', () => {
    expect(toButtonClick(BODY, 'T1')).toEqual({
      actionId: 'turn:retry:t1',
      userId: 'U1',
      userName: 'ann',
      channelId: 'C1',
      messageTs: '2.0',
      location: { teamId: 'T1', channelId: 'C1', isDirect: false, threadTs: '1.0' },
    })
  })

  it('falls back to the container and rejects incomplete payloads', () => {
    const { channel: _c, message: _m, ...rest } = BODY
    expect(toButtonClick(rest, 'T1')).toMatchObject({ channelId: 'C1', messageTs: '2.0' })
    expect(toButtonClick({ ...rest, container: {} }, 'T1')).toBeNull()
    expect(toButtonClick({ ...BODY, actions: [] }, 'T1')).toBeNull()
  })
})

describe('toSlashCommand', () => {
  it('maps the payload to the channel session', () => {
    expect(
      toSlashCommand(
        { command: '/cwd', text: '/srv', user_id: 'U1', user_name: 'ann', channel_id: 'D1' },
        'T1',
      ),
    ).toEqual({
      name: 'cwd',
      text: '/srv',
      userId: 'U1',
      userName: 'ann',
      location: { teamId: 'T1', channelId: 'D1', isDirect: true, threadTs: null },
    })
    expect(toSlashCommand({ command: 'cwd' }, 'T1')).toBeNull()
  })
})
