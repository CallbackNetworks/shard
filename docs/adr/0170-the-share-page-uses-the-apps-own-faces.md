# ADR-0170: 分享頁用 app 自己的字體

## Status
Accepted

## Date
2026-12-12

## Context
ADR-0164 第 2 點為分享頁選了 Space Grotesk 當「說這是什麼」的字體。ADR-0169 把標題換回 Anton 之後，使用者看著其餘的字說：還是有點卡通圓潤。

Space Grotesk 的字形偏圓、帶一點俏皮的造型（a、g、數字尤其明顯）。放在直角的版面、窄體大寫的標題和等寬字的標籤旁邊，它是整頁唯一柔軟的東西。

## Decision
拿掉 Space Grotesk。分享頁只用三種字，前兩種就是 app 本來的搭配：

- **Anton**：標題，以及所有大數字和區段標題（完成度、入口上的計數、Decisions 等區段名）。新 token `--share-figure`。
- **Inter**：所有要讀的字。分享頁的 `--kt-display` 指向它；原本靠 Space Grotesk 的粗細來強調的地方改用 Inter 的 600。
- **JetBrains Mono**：讀數與標籤，不變。

這取代 ADR-0164 第 2 點；ADR-0169 關於標題的部分不變。

## Consequences
- 分享頁和 app 的字體一致，少載入一個字體檔。
- 區段標題回到 Anton 大寫，和 app 的頁面標題是同一種東西。
- Anton 只有拉丁字母：中文的區段內容不受影響（那些是 Inter 與後備字體），但中文的專案名稱當標題時不會是窄體。
