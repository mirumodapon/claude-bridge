# ADR-0002：改用 VitePress 2.0

- 狀態：Accepted
- 日期：2026-12-16

## 背景

ADR-0001 決定以 VitePress 撰寫設計文件，並先使用 1.x 穩定版，等 2.0 正式發佈後再評估升級。之後決定不等正式版，直接採用 2.0。

## 決定

- repo 的 `docs/` 是 VitePress 2.0 網站（workspace 套件 `@repo/docs`），所有隨程式碼演進的設計文件都寫在這裡
- 規格、技術設計、實作規範三份文件放在 repo 之外，不進 git（沿用 ADR-0001）
- 2.0 目前還是 alpha，catalog 以**精確版本**鎖定（例如 `2.0.0-alpha.21`），升級時獨立一個 commit，並確認 `pnpm docs:build` 通過

## 考慮過的其他做法

- **維持 1.x 直到 2.0 正式版**：最穩定，但 1.x 自帶 Vite 5 和 esbuild，與 vitest 使用的 Vite 8 重複，還需要為 esbuild 的 install script 設定例外
- **以 `^2.0.0-alpha` 範圍引用**：alpha 之間可能有破壞性變更，不適合自動升級

## 後果

- VitePress 與 vitest 共用同一份 Vite 8，依賴樹變小，也不再需要 `allowBuilds` 的 esbuild 例外
- alpha 版本可能有 bug 或 API 變動；文件網站不影響 bot 本身，出問題時可以暫時退回 1.x
- 2.0 正式發佈後，把 catalog 換成正式版本即可，不需要新的 ADR
