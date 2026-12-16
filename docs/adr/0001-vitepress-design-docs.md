# ADR-0001：以 VitePress 撰寫設計文件

- 狀態：Superseded by ADR-0002
- 日期：2026-12-16

## 背景

專案一開始的需求規格、技術設計和實作規範是三份獨立的 Markdown 檔案，用來指導實作，並不打算跟程式碼一起進版本控制。但 repo 裡仍然需要一個地方，放會跟著程式碼一起演進的設計文件，例如 ADR 和開發指南。

## 決定

- repo 的 `docs/` 是一個 VitePress 網站（workspace 套件 `@repo/docs`），所有隨程式碼演進的設計文件都寫在這裡
- 規格、技術設計、實作規範三份文件放在 repo 之外，不進 git
- 使用 VitePress 1.x 的穩定版；2.0 正式發佈後再評估升級

## 考慮過的其他做法

- **純 Markdown 目錄**：不需要額外依賴，但沒有導覽、搜尋和交叉連結
- **把三份文件也放進 `docs/`**：與「不進 git」的要求衝突

## 後果

- 文件可以用 `pnpm docs:dev` 在本機預覽，用 `pnpm docs:build` 建置成靜態網站
- 多了 `vitepress` 這個開發依賴；它自帶的 Vite 版本與 vitest 使用的不同，兩者各自安裝，互不影響
- Markdown 不經過 oxfmt（`.oxfmtrc.json` 的 `ignorePatterns`），表格保留手寫排版
