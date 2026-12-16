# ADR-0003：以頻道為 session 單位

- 狀態：Accepted
- 日期：2026-12-16

## 背景

規格 v0.3 以「對話串」為 session 單位：在頻道 @bot 時，bot 自動開一個討論串，每個討論串是一個獨立的 session。使用者更正需求：**每個頻道有獨立的 session**，而不是每個對話串。

## 決定

- 一個頻道（含私訊頻道）就是一個 session，`sessionKey` 為 `platform:spaceId:channelId`，與 `scopeKey` 相同
- bot 不自動開討論串，直接在使用者發言的地方回覆
- 頻道底下討論串裡的訊息屬於上層頻道的 session；回覆貼在該討論串裡（每個 Turn 的 renderer 以觸發它的訊息的 ref 建立）
- `/new` 清除上下文並開始新的 session，取代 `/reset`；`/fork` 從需求中移除
- 「bot 開的討論串不需要 @」的規則一併移除，`addressedToBot` 只看 @mention、回覆 bot 的訊息、私訊
- `PlatformAdapter.openThread` 移除

## 考慮過的其他做法

- **討論串各自一個 session，頻道本身另一個**：與使用者的更正不符，且同一頻道的上下文會被切散
- **討論串完全忽略**：使用者仍然可能在討論串裡 @bot，忽略會讓人以為 bot 壞了

## 後果

- 同一頻道裡多人、多個討論串的訊息共用一個上下文，依到達順序排隊（spec §9 第 3 點）
- 長時間使用的頻道上下文會變長，需要靠 `/new` 或 Claude Code 自身的壓縮
- session 與 scope 一對一，兩個 key 的值相同，但程式裡保留兩個名稱以表達用途
