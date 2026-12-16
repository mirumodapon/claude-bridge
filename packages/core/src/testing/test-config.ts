import { type Config, loadConfig } from '@repo/config'

import { AppError } from '../shared/errors.js'

const BASE_YAML = `owners: [discord:owner]
chatSandboxDir: /srv/chat-sandbox
workspaceRoots: [/home/bot/projects]
adapters:
  discord:
    enabled: false
`

export function testConfig(extraYaml = ''): Config {
  const result = loadConfig({
    env: { HOME: '/home/bot' },
    readFile: () => `${BASE_YAML}${extraYaml}`,
  })
  if (!result.ok) {
    throw new AppError('CONFIG_INVALID', `invalid test config: ${result.issues.join('; ')}`)
  }
  return result.config
}
