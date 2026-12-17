# 工作目錄與權限

頻道預設是**純聊天模式**：Claude 只能搜尋網路、讀網頁，碰不到你電腦上的檔案。替頻道設定**工作目錄**之後，Claude 就能在那個目錄裡讀程式碼、修改檔案、執行指令，每個有風險的動作都會先在聊天室問你。

## 設定工作目錄

工作目錄只有 Owner 能設定，而且必須在 `config.yaml` 的 `workspaceRoots` 底下：

```yaml
workspaceRoots:
  - /home/you/projects
```

在頻道裡執行：

| 指令 | 效果 |
|---|---|
| `/coffee cwd set /home/you/projects/app` | 設定工作目錄（絕對路徑） |
| `/coffee cwd show` | 查看目前的設定 |
| `/coffee cwd clear` | 清除，回到純聊天模式 |
| `/coffee cwd project on` | 讀取專案裡的 `CLAUDE.md` 和 `.claude/` 設定 |

- symlink 會先解析成真正的路徑再檢查，不能用 symlink 繞出 `workspaceRoots`
- 設定、清除工作目錄或切換 `cwd project` 後，這個頻道會從新的對話開始（Claude 看到的環境變了）

::: warning 只對信任的專案開啟 `cwd project`
專案的 `.claude/` 設定可以定義 hook（會自動執行的指令）。開啟 `cwd project` 等於讓那個專案的設定在 bot 的機器上執行。
:::

## 權限確認

讀檔、搜尋程式碼、讀網頁不需要確認。**編輯檔案、執行指令**這類動作，bot 會先在聊天室送出確認訊息：

| 按鈕 | 效果 |
|---|---|
| **允許** | 只允許這一次 |
| **這個 session 都允許** | 同類的動作之後不再詢問，`/coffee new` 後重新計算 |
| **拒絕** | Claude 會收到被拒絕的訊息，改用別的做法 |
| **看更多** | 顯示完整的指令或修改內容 |

- 「同類」的意思：指令以第一個字為單位（允許 `npm test` 等於允許所有 `npm` 開頭的指令），其他工具以工具為單位
- 只有發起這個回答的人、這個頻道的 Admin 和 Owner 能按
- 5 分鐘沒人回應就自動拒絕（`limits.permissionTimeoutMs`）

## 權限模式

`/coffee mode` 決定 Claude 動手前要不要先問：

| 模式 | 誰能設定 | 行為 |
|---|---|---|
| `default` | User | 照上面的方式逐一確認（預設） |
| `plan` | User | Claude 只提出計畫，不動手 |
| `acceptEdits` | Admin | 修改檔案自動允許，執行指令仍要確認 |
| `auto` | Admin | Claude Code 的自動模式：Claude 判斷安全的動作直接執行，有風險的才問 |
| `bypassPermissions` | Owner | 全部自動允許。設定時要再按一次確認，之後每則回覆都會顯示 ⚠️ 提醒 |

用 `/coffee mode plan` 切換，`/coffee mode` 不帶參數會顯示目前的模式。新頻道的預設模式由 `config.yaml` 的 `defaults.permissionMode` 決定。

::: danger bypassPermissions
這個模式等於讓 Claude 在工作目錄裡做任何事，包括刪除檔案、執行任意指令。只在你清楚風險、而且工作目錄裡沒有重要資料時使用。
:::

## 能用哪些工具

| 模式 | 工具 | 設定 |
|---|---|---|
| 純聊天 | 網路搜尋、讀網頁；開啟記憶時另外可以讀寫[記憶檔](./sessions#記憶) | `defaults.chatAllowedTools` |
| 有工作目錄 | 讀寫檔案、搜尋程式碼、執行指令、網路搜尋 | `defaults.allowedTools` |

詳見[設定說明](./configuration#defaults-claude-code-的預設值)。
