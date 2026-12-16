# 開發環境與指令

## 需求

| 工具 | 版本 |
|---|---|
| Node.js | 26 LTS 以上 |
| pnpm | 12（由根目錄 `package.json` 的 `packageManager` 鎖定） |

```sh
pnpm install
```

## 常用指令

| 指令 | 用途 |
|---|---|
| `pnpm check` | 格式、lint、型別檢查、測試，commit 前必須通過 |
| `pnpm build` | 先以 `tsc -b` 建置 `packages/*`，再用 rolldown 打包 `apps/bot` |
| `pnpm dev` | 以 `development` condition 直接執行 `apps/bot` 的原始碼 |
| `pnpm fmt` | 以 oxfmt 格式化 |
| `pnpm lint:fix` | 以 oxlint 自動修正 |
| `pnpm docs:dev` | 在本機預覽這個文件網站 |
| `pnpm docs:build` | 建置文件網站 |

## 目錄

```
apps/bot/            組裝層：讀設定、建 adapter、啟動
packages/core/       跟平台無關的核心：介面、Session、指令、存取控制
packages/adapter-*/  各聊天平台的 adapter
packages/config/     設定的 zod schema
packages/db/         SQLite 與 migration
docs/                這個文件網站（VitePress）
```

內部套件只透過各自的 `src/index.ts` 對外公開，依賴方向由 oxlint 的 `no-restricted-imports` 強制執行。

## 程式碼風格

- 敘述結尾不加 `;`
- 多行的物件、陣列、參數列，結尾一律加 `,`
- 以上由 oxfmt 處理，不需要手動調整
