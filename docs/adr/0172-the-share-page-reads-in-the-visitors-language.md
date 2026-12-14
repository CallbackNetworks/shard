# ADR-0172: 分享頁用訪客的語言顯示

## Status
Accepted

## Date
2026-12-14

## Context

App 本身有英文和繁體中文（ADR-0088），可是公開分享頁一直刻意只有英文。`i18nCoverage.test.js` 把整個 `components/share/` 和 `ShareView` 排除在外，理由寫的是「訪客沒有登入、也沒有語言偏好，所以分享頁維持單一語言」。

結果是：擁有者把分享連結發給說中文的人，對方看到的整頁都是英文。這包括標題下那句現況、入口、地圖圖例、專案卡、決策頁，以及問答助理的介面。

這裡有兩個限制：

- 訪客確實沒有設定可以讀。
- app 的 `i18n.changeLanguage` 會把語言寫進 `localStorage.lang`，那是擁有者 app 的語言偏好。如果分享頁直接用它切換語言，擁有者在自己的電腦上點開分享連結、切成英文，就會連帶改掉自己 app 的語言。

## Decision

- 新增 `components/share/shareLang.jsx`，包含 `ShareLangProvider`、`useShareT()` 和 `ShareLangSwitch`。分享頁的翻譯器是 `i18n.getFixedT(lang)`，所以語言只活在分享頁裡，不呼叫 `changeLanguage`。
- 初始語言依序取：
  1. 訪客之前在分享頁上的選擇（`localStorage['share.lang']`）
  2. 這個瀏覽器在 app 用的語言（`localStorage.lang`）
  3. 瀏覽器語言：`navigator.languages` 裡有任何 `zh*` 就用繁中，否則英文
- 頁首時間旁有 EN / 中文 切換。選擇只存在 `share.lang`。
- 所有分享頁元件和 `WindMap` 都改用 `t('share.*')`，日期和相對時間也照語言格式化（`formatDate(d, lang)`、`relativeTime(d, t)`）。專案名稱、任務、決策內文、訪客留言和助理回覆都是資料，不翻譯。
- `i18nCoverage.test.js` 不再排除分享頁：分享頁必須呼叫翻譯器（`useShareT` 也算）。原有的「key 存在」和「兩份語言檔一致」兩道檢查也自動涵蓋分享頁。

## Consequences

- 中文瀏覽器的訪客第一次打開分享連結就看到中文，也可以自己切回英文。
- 擁有者和訪客的語言選擇互不影響；代價是同一台電腦上的 app 和分享頁可以是不同語言。
- 語言檔多了一個 `share.*` 命名空間。之後分享頁新增的字串都要寫進兩份語言檔，否則 coverage 測試會失敗。
- 問答助理的提示按鈕改用訪客的語言送出問題，回答則由模型依問題語言決定，伺服器不變。
