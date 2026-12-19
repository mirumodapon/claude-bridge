import { type Config, type LoadConfigResult, loadConfig } from '@repo/config'

import { AppError } from '../shared/errors.js'

const BASE_YAML = `owners: [discord:owner]
chatSandboxDir: /srv/chat-sandbox
workspaceRoots: [/home/bot/projects]
adapters:
  discord:
    enabled: false
`

/** Loads the test config with `extraYaml` appended, reporting problems instead of throwing. */
export function loadTestConfig(extraYaml = ''): LoadConfigResult {
  return loadConfig({ env: { HOME: '/home/bot' }, readFile: () => `${BASE_YAML}${extraYaml}` })
}

export function testConfig(extraYaml = ''): Config {
  const result = loadTestConfig(extraYaml)
  if (!result.ok) {
    throw new AppError('CONFIG_INVALID', `invalid test config: ${result.issues.join('; ')}`)
  }
  return result.config
}
