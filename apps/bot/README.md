# @repo/bot

組裝層與進入點：讀設定、建立 logger / clock / db / agent factory，組裝 core 和各平台 adapter 後啟動。這是唯一知道所有套件的地方。

- `pnpm build`：以 rolldown 打包到 `dist/`，只打包自己的程式碼和 `@repo/*`，第三方依賴一律 external
- `pnpm start`：執行打包結果

M0 的進入點只是確認打包與內部套件解析可以運作的佔位程式，M1 換成真正的組裝。
