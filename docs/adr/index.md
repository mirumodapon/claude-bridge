# 架構決策紀錄（ADR）

ADR（Architecture Decision Record）記錄有長期影響的架構決策。

- 檔名：`NNNN-<kebab-title>.md`，編號從 `0001` 開始依序遞增，不重複使用
- 已接受的 ADR 不修改內容；決策改變時寫一份新的 ADR，並把舊的狀態改為 `Superseded by ADR-NNNN`
- 程式碼中只寫 `// See ADR-NNNN.`，不在註解裡重複說明理由
- 新增 ADR 時，中英文都要寫（`docs/adr/` 和 `docs/en/adr/`），並加到 `.vitepress/config.ts` 兩種語言的側邊欄

## 範本

```markdown
# ADR-NNNN：<標題>

- 狀態：Proposed | Accepted | Superseded by ADR-XXXX
- 日期：YYYY-MM-DD

## 背景
## 決定
## 考慮過的其他做法
## 後果
```

## 列表

| 編號 | 標題 | 狀態 |
|---|---|---|
| [0001](./0001-vitepress-design-docs) | 以 VitePress 撰寫設計文件 | Superseded by ADR-0002 |
| [0002](./0002-vitepress-2) | 改用 VitePress 2.0 | Accepted |
| [0003](./0003-channel-sessions) | 以頻道為 session 單位 | Accepted |
