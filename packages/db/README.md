# @repo/db

SQLite（better-sqlite3 + drizzle-orm）的 schema、migration 與 repository。只依賴 `@repo/config`。全部是同步 API。

- 資料表依 tech §11：`sessions`、`scopes`、`access`（只有一列，`id = 1`）、`pairing_codes`（M4 使用）、`turns`、`audit_log`
- `access` 不存 owners，owners 只來自 `config.yaml`
- Migration 是 `src/migrations.ts` 裡依序排列的 SQL，以 `PRAGMA user_version` 記錄已套用的數量，開啟資料庫時在單一 transaction 中套用尚未執行的部分。不使用 drizzle-kit，因為打包成單一檔案後，執行期很難帶著 migrations 目錄
- 新增 migration：在 `MIGRATIONS` 陣列**尾端**加一段 SQL，同步修改對應的 drizzle table 定義；`schema.test.ts` 會逐欄比對兩者。已發佈的 migration 不可修改
- 每個 table 的 drizzle 定義和使用它的 repository 放在同一個檔案（`isolatedDeclarations` 無法輸出 drizzle 推導的型別，所以 table 不對外 export）；`schema.ts` 只以 `SQLiteTable` 列出所有 table 供測試比對
- JSON 欄位和列舉欄位在讀取時以 zod 驗證；資料不符代表資料庫損毀，直接拋出 `Error`，訊息包含資料表、欄位和該列的 key
- 檔案資料庫啟用 `journal_mode = WAL`；所有連線啟用 `foreign_keys = ON`

## 對外公開的 API

| 名稱 | 說明 |
|---|---|
| `openDatabase(path: string): Database` | 開啟（或建立）資料庫並套用 migration；`path` 可以是 `':memory:'` |
| `Database` | `sessions`、`scopes`、`access`、`turns`、`audit` 五個 repository 和 `close()` |
| `SessionRepository` | `get`、`upsert`、`listByScope`（依建立時間排序）、`resetActiveStates`（把所有非 `cold` 的 session 改成 `cold`，回傳修改前的紀錄，用於重啟復原）、`delete` |
| `ScopeRepository` | `get`、`upsert`、`list`（依 scope key 排序） |
| `AccessRepository` | `get`（尚未儲存時回傳 `undefined`）、`save` |
| `TurnRepository` | `insert`、`totalCostSince(sinceMs)`（`started_at >= sinceMs` 的費用總和，沒有資料時為 0） |
| `AuditRepository` | `insert`（`detail` 以 JSON 儲存）、`list(limit)`（新的在前） |
| `SessionRecord`、`ScopeRecord`、`AccessRecord`、`TurnRecord`、`AuditEntry` | 各資料表對應的紀錄（全部 `readonly`） |
| `StoredPlatform`、`StoredRef`、`StoredSessionState`、`StoredDmPolicy` | 紀錄中使用的型別 |

`ScopeRecord` 中 `allowedTools`、`loadProjectSettings` 等欄位為 `null` 時，代表沿用 `config.yaml` 的預設值。
