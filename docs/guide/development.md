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
| `pnpm dev` | 監看原始碼，自動重新打包並重啟 bot（rolldown watch ＋ `node --watch`） |
| `pnpm build` | 用 rolldown 打包 `apps/bot`，`@repo/*` 直接從原始碼打包 |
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

## 相依套件更新

根目錄的 `renovate.json` 是 [Renovate](https://docs.renovatebot.com/) 的設定。在 GitHub repo 安裝 [Renovate GitHub App](https://github.com/apps/renovate) 後，它會開 PR 更新相依套件：

- 每週一早上 9 點前（台北時間）開 PR，每週也會更新一次 `pnpm-lock.yaml`
- 新版本發佈滿 3 天才會更新，避開被撤回或有問題的版本
- 會更新 `pnpm-workspace.yaml` 的 `catalog`、`package.json` 的 `packageManager`、`Dockerfile`、GitHub Actions
- `Dockerfile` 安裝的 pnpm 版本會和 `packageManager` 一起更新
- 同一組的套件合成一個 PR：oxlint／oxfmt／oxlint-tsgolint、所有 GitHub Actions、Node.js 和 `@types/node` 的大版本
- 不會自動合併，合併前先在本機跑 `pnpm check`

所有 PR 的狀態會列在 repo 的 **Dependency Dashboard** issue。

## 文件網站

文件在 `docs/`，用 VitePress 撰寫，提供繁體中文（`docs/`）與英文（`docs/en/`）兩種語言，兩邊的檔案結構相同。修改文件時請一起更新兩種語言。

```sh
pnpm docs:dev                          # 本機預覽
pnpm docs:build                        # 建置到 docs/.vitepress/dist
pnpm docs:build --base /claude-bot/    # 指定部署的子路徑
```

### 部署到 GitHub Pages

`.github/workflows/docs.yml` 會在 `main` 的 `docs/` 有變動時自動建置並發佈，網址的子路徑是 `/claude-bot/`。第一次使用前，到 GitHub repo 的 **Settings → Pages → Build and deployment**，把 **Source** 改成 **GitHub Actions**。也可以在 **Actions** 頁手動執行 **Deploy docs**。

子路徑要和 GitHub Pages 的網址一致：網址是 `https://<帳號>.github.io/<repo 名稱>/`，所以 repo 名稱不是 `claude-bot` 時，要改 workflow 裡的 `--base`。
