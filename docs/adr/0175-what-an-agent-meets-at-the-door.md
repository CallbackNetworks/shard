# ADR-0175: agent 在 API 門口遇到的八件事

## Status
Accepted

## Date
2026-12-21

## Context

ADR-0174 評測總覽時，另外開了一個 subagent 扮演 agent，只用 `/api/v1` 和 MCP 從零開始操作，不看程式碼。它能靠 `agent-context` 一次搞懂詞彙，但找到八處問題。共同點是：**錯誤會得到 200，或是問題沒有地方可以問**。人用介面時有下拉選單擋著，所以這些錯誤只有送 JSON 的人碰得到，而送 JSON 的正好是 agent。

1. **任何狀態字串都會存進去。** 例如任務的 `{"status":"blocked"}`、`"in-progress"`、`{"priority":"urgent"}`，以及決策的 `"done"`，全都回 200 並寫入資料庫。這樣的任務會從每一個計數和「下一步」裡消失；`/api/api-keys/agents/summary` 也會因為 `counts[t.status] += 1` 拋 KeyError 而回 500，擁有者的 agent 面板整塊壞掉。
2. **agent 問不到「接下來做什麼」。**
   - 這條規則（ADR-0173/0174）只寫在前端。
   - `/api/v1/summary` 有 62KB，但裡面沒有失敗的任務；逾期數算的是全部專案（含封存）的頂層任務，所以和總覽不一致；也沒有本週到期和今日完成。
3. **欄位名打錯會被當成資料存起來。**
   - `{"stauts":"done"}` 回 200，結果多了一個 `data.stauts`，狀態本身沒變。
   - progress 端點收到 `{"percent":40}` 也回 200，什麼都沒改，卻記下一筆「agent notes updated」。
4. **`governs` 方向寫反時，錯誤訊息叫你改用 `contains`。** 照著做，決策會被放進任務裡面。
5. **只帶 `parent_id` 建立的子任務不屬於任何專案。** 專案的任務清單和所有計數裡都沒有它，活動紀錄卻寫「created in <專案>」。MCP 的工具一向同時送 `container_id`，所以只有直接打 API 的人會碰到。
6. **MCP 沒有建立決策的工具。** `list_decisions` 的說明叫 agent 用 `create_node`，但根本沒有這個工具。
7. **agent 沒辦法認領任務。** 認領要用自己這把 key 的 UUID，可是沒有任何端點會告訴它；送 `"me"` 會得到「Agent API key not found」。
8. **用不存在的狀態篩選，會回 `[]`。**
   - `?type=task&status=overdue` 回空陣列，agent 會解讀成「沒有逾期」。
   - 修這條時又發現兩個問題：專案任務清單的參數叫 `status_filter`，所以傳 `?status=` 會被直接忽略，回傳全部任務；文件寫它接受逗號分隔，程式卻把整串當成一個值比對，`todo,in_progress` 永遠什麼都比不到。

## Decision

1. **寫入時依型別宣告的欄位檢查**（`services/graph/declared_fields.py`）。
   - 照 ADR-0161 的做法向 `write_invariants` 登記在 `ANY` 下，所以兩扇門、內建型別和自訂型別都適用同一套規則。
   - `enum` 欄位的值必須在它的 `options` 裡；拒絕時列出所有合法值，因為 agent 一定會讀錯誤訊息（ADR-0078）。
   - 具有 task 角色的型別，只接受它認得的鍵：節點欄位、引擎會讀的任務欄位、以及型別自己宣告的 `fields`。不論放在頂層還是 `data` 裡，其他鍵一律 422，並附上最接近的欄位名（`stauts` → `status`）。
   - 不具 task 角色的型別，`data` 照舊可以放任何東西。Data 頁的自由圖需要這個，而且任務不同：每個計數、提醒和 agent 工具讀的都是任務的形狀，一個沒人讀的鍵就是打錯字，要用就先宣告成欄位（ADR-0132 已經提供了宣告的表單）。
   - progress 端點設成 `extra="forbid"`；三個欄位都沒帶時也回 422。
   - agent 面板的計數改成容忍未知狀態：規則上線前就存進去的資料，最多讓一個任務算錯，不會讓整個面板壞掉。
2. **`GET /api/v1/next-up` 加上 MCP 工具 `get_next_up`。**
   - 規則與總覽相同：理由順序、配額、逾期的排序都一樣；範圍也一樣，是 active 專案裡直接放的任務，每個任務只算一次。
   - `metrics` 給出總覽的四個數字，另外加上 `open` 和 `in_progress`。
   - 前端那份規則保留。總覽的切片是在已經載入的資料上篩選，改成每次點擊都打一次伺服器，會把 ADR-0173 省下的成本又花回去。
   - 兩份規則靠一組鏡像案例綁住：`tests/test_agent_experience.py` 和 `commandCenter.test.js` 有同一張表，改其中一邊、沒改另一邊，就會有一邊的測試失敗。前後端容器看不到對方的檔案，所以沒辦法共用同一個 fixture。
   - 順手修正：同一個任務放在兩個 active 專案裡時，總覽會算兩次、列兩次，現在改成只算一次。
   - 內建助理也加了 `get_next_up`，呼叫同一個服務；它做「規劃今天」時本來就需要這個答案。
3. **未宣告的欄位見第 1 點。**
4. **方向寫反時，錯誤訊息改成「反過來」。** 如果同一個關係反方向是合法的，就直接說「reverse it」，並給出正確的 source 和 target，不再推薦另一個剛好接受這個方向的關係。
5. **只帶 `parent_id` 的子任務會繼承父任務所在的容器。**
6. **新增 MCP 工具 `create_decision`。**
   - 參數用 `name`，和每個讀取決策的地方、以及內建助理同名工具的參數一致（ADR-0161 的對照測試會檢查）。
   - 狀態只能是 proposed、accepted 或 deprecated；superseded 刻意不提供，因為它是 `supersedes` 邊造成的結果（ADR-0159）。
   - 內建助理的同名工具仍然只能建 proposed，決定要不要採用留給擁有者。
7. **讓 agent 能認領任務：**
   - 新增 `GET /api/v1/me` 和 MCP 工具 `whoami`。
   - v1 的節點寫入接受 `assigned_agent_key_id: "me"`。
   - 專案任務清單新增 `?assigned_to=me`。
   - MCP 的 `update_task` 新增 `assign_to_me`，`list_tasks` 新增 `assigned_to_me`。
8. **篩選值不在型別宣告的狀態裡時，回 422。**
   - 只在型別有宣告狀態 enum 時才檢查；自訂型別的狀態是自由字串，沒有範圍可以超出。
   - `none` 仍然代表 NULL。
   - 專案任務清單同時接受 `status` 和 `status_filter`，並支援文件一直寫著的逗號分隔；優先級也一併檢查。

## Consequences

- **寫入變嚴格了，而且是刻意的。**
  - 以前存得進去的錯字和自創狀態，現在都是 422。
  - 已經存在的資料不受影響：這些規則只在寫入時檢查。
  - 會受影響的只有直接打 API、而且送了未宣告鍵的呼叫者。前端送出的鍵都查過，全部在允許清單裡；內部的匯入器和排程器直接呼叫 graph 層，不經過這個檢查。
- MCP 從 52 個工具增加到 55 個（`get_next_up`、`whoami`、`create_decision`）。
- **「下一步」的規則現在有兩份。** 這是用鏡像案例表換來的妥協，不是單一實作。如果哪天總覽改成直接讀伺服器的結果，就可以刪掉前端那份。
- 「今日完成」在伺服器上用 UTC 日期計算，總覽用的是瀏覽器的本地日期，所以在換日前後的幾個小時，兩邊可能差一。任務沒有完成時間欄位，兩邊都只能用 `updated_at` 近似。
- **沒做的**（評測列為次要）：
  - 留言不讀 `X-Agent-Id`。
  - agent 面板裡的任務 `project_id` 是 null。
  - `write` key 能建立專案，卻不能刪除專案。
