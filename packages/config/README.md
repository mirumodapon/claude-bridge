# @repo/config

讀取並驗證環境變數與 `config.yaml`，套用預設值（spec §7、tech §12）。不依賴任何內部套件。

- 環境變數只放機密與路徑：`DISCORD_BOT_TOKEN`、`DISCORD_APP_ID`、`DISCORD_DEV_GUILD_ID`、`ANTHROPIC_API_KEY`、`BRIDGE_CONFIG`（預設 `./config.yaml`）、`BRIDGE_DATA_DIR`（預設 `./data`）、`LOG_LEVEL`（預設 `info`）。空字串視為未設定
- `config.yaml` 以 `yaml` 解析、zod 驗證。除了 `owners`（至少一個 `<platform>:<userId>`）和 `chatSandboxDir` 之外都有預設值；未知的欄位一律拒絕，避免拼錯字被默默忽略
- `adapters.discord.enabled` 為 `true` 時，`DISCORD_BOT_TOKEN` 和 `DISCORD_APP_ID` 為必填
- 檔案讀取由呼叫端注入，套件本身不碰檔案系統，也不讀 `process.env`

完整範例見根目錄的 `config.example.yaml` 與 `.env.example`。

## 對外公開的 API

| 名稱 | 說明 |
|---|---|
| `loadConfig(input: ConfigInput): LoadConfigResult` | 驗證並組出 `Config`。**絕不拋出例外**；失敗時回傳 `{ ok: false, issues }` |
| `Config`、`Secrets`、`Limits` | 驗證後的設定（全部 `readonly`） |
| `ConfigInput` | `{ env, readFile }`；`readFile` 回傳 `undefined` 代表檔案不存在 |
| `LoadConfigResult` | `{ ok: true, config }` 或 `{ ok: false, issues }` |
| `EnvSchema`、`Env` | 環境變數的 zod schema 與輸出型別 |
| `FileConfigSchema`、`FileConfig` | `config.yaml` 的 zod schema 與輸出型別 |
| `LogLevel`、`PermissionModeSetting`、`DmPolicy` | 字串字面量 union，對應的值列在 `LOG_LEVELS`、`PERMISSION_MODES`、`DM_POLICIES` |
| `DEFAULT_MODEL`、`DEFAULT_ALLOWED_TOOLS`、`DEFAULT_CHAT_ALLOWED_TOOLS` | 預設值常數 |

`issues` 是給人看的英文字串，帶有欄位路徑，例如：

```
config.yaml: limits.maxTurns: expected number
env: DISCORD_BOT_TOKEN is required when adapters.discord.enabled is true
config file not found: ./config.yaml
```

訊息只包含欄位名稱，不會包含欄位的值，所以機密不會出現在錯誤訊息或 log 中。

```ts
import { existsSync, readFileSync } from 'node:fs'
import { loadConfig } from '@repo/config'

const result = loadConfig({
  env: process.env,
  readFile: (path) => (existsSync(path) ? readFileSync(path, 'utf8') : undefined),
})
```
