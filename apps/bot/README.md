# @repo/bot

組裝層與進入點：讀設定、建立 logger / clock / db / agent factory，組裝 core 和各平台 adapter 後啟動。這是唯一知道所有套件的地方。

- `pnpm dev`：先打包一次，接著同時執行 `rolldown --watch` 和 `node --watch dist/index.js`；改動 `apps/bot` 或任何 `@repo/*` 的原始碼都會重新打包並重啟
- `pnpm build`：以 rolldown 打包到 `dist/`，只打包自己的程式碼和 `@repo/*`，第三方依賴一律 external。`@repo/*` 透過 `development` condition 直接從原始碼打包，不需要先建置各套件
- `pnpm start`：執行打包結果

M0 的進入點只是確認打包與內部套件解析可以運作的佔位程式，M1 換成真正的組裝。
