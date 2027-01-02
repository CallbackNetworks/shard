# Architecture Decision Records

| ADR | Title | Status | Date |
|-----|-------|--------|------|
| [0001](0001-ci-cd-tooling.md) | CI/CD Tooling | Accepted | 2026-05-29 |
| [0002](0002-code-quality-tools.md) | Code Quality Tools | Accepted | 2026-05-29 |
| [0003](0003-docker-dev-prod-split.md) | Docker Dev/Prod Split | Superseded by ADR-0108 | 2026-05-29 |
| [0004](0004-decision-records-as-enhanced-labels.md) | Decision Records as Enhanced Labels | Accepted | 2026-05-29 |
| [0005](0005-mcp-server-http-proxy.md) | MCP Server HTTP Proxy Architecture | Superseded by ADR-0080 | 2026-05-29 |
| [0006](0006-cicd-adapter-architecture.md) | CI/CD Adapter Architecture for Multi-Platform Webhook Support | Accepted | 2026-05-30 |
| [0007](0007-multi-database-support.md) | Multi-Database Support (SQLite / PostgreSQL / MySQL) | Accepted | 2026-06-05 |
| [0008](0008-automated-docker-deployment.md) | Automated Docker Deployment via CD Pipeline | Accepted | 2026-06-19 |
| [0009](0009-agent-integration-architecture.md) | Agent Integration Architecture | Accepted | 2026-07-04 |
| [0010](0010-gitea-github-compatible-api-base.md) | Gitea Support via GitHub-Compatible API Base Resolution | Accepted | 2026-07-05 |
| [0011](0011-runtime-adjustable-system-settings.md) | Runtime-Adjustable System Settings | Accepted | 2026-07-05 |
| [0012](0012-frontend-styling-strategy.md) | Frontend Styling Strategy — CSS Modules over Inline Styles | Accepted | 2026-07-06 |
| [0013](0013-full-data-backup-strategy.md) | Full-Data Backup Strategy | Accepted | 2026-07-06 |
| [0014](0014-bidirectional-issue-sync.md) | Bidirectional Issue Sync for Comments, Labels, and State | Accepted | 2026-07-09 |
| [0015](0015-outbound-field-sync-last-write-wins.md) | Outbound Field Sync with Last-Write-Wins Semantics | Accepted | 2026-07-09 |
| [0016](0016-guest-notes-on-share-pages.md) | Guest Notes on Public Share Pages | Accepted | 2026-07-10 |
| [0017](0017-pr-signal-sync-content-stays-external.md) | PR Signal Sync — Signals In, Content Stays External | Accepted | 2026-07-10 |
| [0018](0018-postgres-parity-and-fresh-db-bootstrap.md) | PostgreSQL Behavior Parity and Fresh-Database Alembic Bootstrap | Accepted | 2026-07-10 |
| [0019](0019-scheduler-long-run-resilience.md) | Scheduler Long-Run Resilience — Check Isolation, Persistent Dedup, Heartbeat, Fake-Clock Tests | Accepted | 2026-07-10 |
| [0020](0020-databases-as-coequal-test-targets.md) | SQLite and PostgreSQL as Co-Equal Test Targets | Accepted | 2026-07-11 |
| [0021](0021-token-protected-ical-feed.md) | Token-Protected iCal Feed via Reused Project Share Token | Superseded by ADR-0022 | 2026-07-11 |
| [0022](0022-independent-ical-token.md) | Independent iCal Token Separate from Share Token | Superseded by ADR-0023 | 2026-07-11 |
| [0023](0023-scoped-ical-feeds-global-identity-project.md) | Scoped iCal Feeds — Global (Personal), Identity, and Project | Accepted | 2026-07-11 |
| [0024](0024-backup-restore-endpoint.md) | Backup Restore Endpoint | Accepted | 2026-07-11 |
| [0025](0025-project-share-expiry-and-audit.md) | Project Share-Link Expiry and Access Audit | Accepted | 2026-07-11 |
| [0026](0026-create-external-issue-from-task.md) | Create External Issue from a Shard Task | Accepted | 2026-07-11 |
| [0027](0027-due-date-sync-gitea-gitlab.md) | Due-Date Sync for Gitea and GitLab | Accepted | 2026-07-11 |
| [0028](0028-estimate-calibration-suggestion.md) | Estimate Calibration Suggestion | Accepted | 2026-07-11 |
| [0029](0029-milestone-cycle-sync.md) | Milestone ↔ Cycle Sync | Accepted | 2026-07-11 |
| [0030](0030-app-auth-hardening-and-forward-auth.md) | Application Auth Hardening and Forward-Auth Delegation | Accepted | 2026-07-14 |
| [0031](0031-kinetic-typography-system.md) | Kinetic Typography System and Runtime-Switchable Display Font | Accepted | 2026-07-14 |
| [0032](0032-unified-node-edge-graph-model.md) | Unified Node/Edge Graph Model over Fixed Container Relations | Accepted | 2026-07-15 |
| [0033](0033-graph-foundation-final-shape.md) | Graph Foundation Final Shape — Data-Driven Type/Edge Vocabularies, Audit Provenance, Node-Only Endgame | Accepted | 2026-07-16 |
| [0034](0034-user-defined-containers-and-compat-project-fields.md) | User-Defined Containers and Compat Project Fields — Literal-Project project_ids plus Generic container_ids | Accepted | 2026-07-17 |
| [0035](0035-user-defined-task-like-types.md) | User-Defined Task-Like Types as First-Class Tasks | Accepted | 2026-07-17 |
| [0036](0036-internal-api-under-api-prefix.md) | Internal API under an /api Prefix — Eliminate Frontend/Backend Path Collisions | Accepted | 2026-07-18 |
| [0037](0037-graph-native-frontend.md) | Graph-Native Frontend — Universal Node Page and Container Views | Accepted | 2026-07-18 |
| [0038](0038-unified-task-mutation-pipeline.md) | Unified Task Mutation Pipeline — Single Post-Mutation Sequence Service | Accepted | 2026-07-19 |
| [0039](0039-cross-cutting-capabilities-as-node-type-flags.md) | Cross-cutting Capabilities as Node-Type Flags — De-privileging Built-in Identity | Accepted | 2026-07-20 |
| [0040](0040-single-graph-write-surface-and-node-roles.md) | Single Graph Write Surface and Node Capabilities as a Roles Set | Accepted | 2026-07-22 |
| [0041](0041-goal-as-container-and-remaining-write-surface-collapse.md) | Goal as a Container Role, Identity Write Collapse, Decision Stays an Enhanced Label | Accepted | 2026-07-23 |
| [0042](0042-external-api-graph-native-write-surface.md) | External API v1 Collapses to the Graph-Native Write Surface | Accepted | 2026-07-26 |
| [0043](0043-collapse-container-scoped-writes-to-nodes.md) | Internal project/label/cycle Writes Collapse to /api/nodes (container-delete cascade role) | Accepted | 2026-07-26 |
| [0044](0044-close-the-task-pipeline-bypasses.md) | 關閉 Task Pipeline 的旁路，並以 guard test 固定此不變式 | Accepted | 2026-07-26 |
| [0045](0045-edge-dispatch-and-relationship-write-collapse.md) | 關係寫入收斂到 edge dispatcher，並讓 `task.label_added` 真正生效 | Accepted | 2026-07-26 |
| [0046](0046-validate-workflow-rule-vocabulary.md) | 工作流程規則的詞彙在寫入時驗證，標籤動作接受名稱 | Accepted | 2026-07-28 |
| [0047](0047-notification-events-single-list.md) | 通知事件收斂成單一清單，並讓每個事件真的送得出去 | Accepted | 2026-07-28 |
| [0048](0048-rule-actions-through-the-pipeline-and-event-subscription.md) | 規則的動作走同一條寫入管線，通知來源成為可訂閱的設定 | Accepted | 2026-07-30 |
| [0049](0049-rules-trigger-on-nodes-not-tasks.md) | 規則的觸發從 task 收斂到 node | Accepted | 2026-07-30 |
| [0050](0050-every-skipped-rule-action-is-visible.md) | 規則動作跳過時一律留下原因 | Accepted | 2026-07-30 |
| [0051](0051-webhooks-never-invent-an-outcome.md) | Webhook 兩端都不再自己編造結果 | Accepted | 2026-07-31 |
| [0052](0052-recorded-is-not-visible.md) | 記錄下來不等於看得見 | Accepted | 2026-08-01 |
| [0053](0053-an-execution-record-says-what-it-set-off.md) | 執行紀錄要說出它觸發了什麼 | Accepted | 2026-08-01 |
| [0054](0054-one-prediction-shared-by-three-surfaces.md) | 預演與執行共用同一個判斷 | Accepted | 2026-08-01 |
| [0055](0055-rules-trigger-on-graph-change-not-only-creation.md) | 規則觸發於整張圖的變更，而不只是建立 | Accepted | 2026-08-01 |
| [0056](0056-every-value-box-knows-what-belongs-in-it.md) | 每一個數值欄位都知道自己該裝什麼 | Accepted | 2026-08-01 |
| [0057](0057-pin-what-a-fresh-build-installs.md) | 上線前的重建：升掉 React Router 的警報，並釘死一份重建就會變的相依 | Accepted | 2026-08-01 |
| [0058](0058-engine-names-and-user-names.md) | 引擎取的名字唸成人話，使用者取的名字原字照搬 | Accepted | 2026-08-01 |
| [0059](0059-credentials-do-not-leave-the-server.md) | 憑證不離開伺服器，以及沒有人在聽的即時事件 | Accepted | 2026-08-05 |
| [0060](0060-a-callback-is-signed-or-it-is-not-accepted.md) | 回呼有簽章，否則不算數 | Accepted | 2026-08-05 |
| [0061](0061-a-page-route-is-not-a-backend-path.md) | 頁面路由不是後端路徑 | Accepted | 2026-08-06 |
| [0062](0062-offline-writes-are-queued-where-every-write-passes.md) | 離線的寫入排在每一筆寫入都會經過的地方 | Accepted | 2026-08-06 |
| [0063](0063-an-integrations-configuration-is-credentials.md) | 整合設定裡裝的就是憑證 | Accepted | 2026-08-06 |
| [0064](0064-the-schema-upgrade-needs-a-home.md) | 升級 schema 這件事需要一個歸屬 | Accepted | 2026-08-06 |
| [0065](0065-a-containers-numbers-count-its-whole-subtree.md) | 容器的數字要算到它底下的每一層 | Accepted | 2026-08-07 |
| [0066](0066-one-control-with-n-values-is-not-n-nav-entries.md) | 一個控制項的 N 個值，不是 N 個導航入口 | Accepted | 2026-08-07 |
| [0067](0067-fast-switching-does-not-need-permanent-screen-space.md) | 快速切換不需要永久佔著畫面 | Accepted | 2026-08-07 |
| [0068](0068-a-project-has-one-size.md) | 一個專案的大小只有一個答案 | Accepted | 2026-08-07 |
| [0069](0069-the-map-draws-the-level-the-user-inserted.md) | 結構圖畫出使用者插進去的那一層 | Accepted | 2026-08-07 |
| [0070](0070-one-share-panel-for-every-shareable-node.md) | 分享面板只有一個實作 | Accepted | 2026-08-07 |
| [0071](0071-one-public-door-and-it-cannot-be-the-page-itself.md) | 只留一扇公開的門，而那扇門不能是頁面本身 | Accepted | 2026-08-07 |
| [0072](0072-a-lock-that-can-be-set-is-a-lock-that-is-enforced.md) | 設得上去的鎖，就必須是會擋人的鎖 | Accepted | 2026-08-07 |
| [0073](0073-a-project-is-shared-like-everything-else.md) | 專案跟其他東西用同一套分享 | Accepted | 2026-08-07 |
| [0074](0074-a-type-declares-which-fields-are-the-users.md) | 型別自己宣告哪些欄位是使用者的 | Accepted | 2026-08-07 |
| [0075](0075-a-container-status-has-one-rule.md) | 容器的狀態只有一套規則 | Accepted | 2026-08-14 |
| [0076](0076-remote-mcp-through-the-existing-door.md) | 遠端 MCP 走既有那扇門，而且那扇門一定上鎖 | Superseded by ADR-0080 | 2026-08-14 |
| [0077](0077-the-tool-list-is-the-code.md) | 工具清單就是程式碼本身 | Accepted | 2026-08-14 |
| [0078](0078-a-relation-declares-what-may-sit-at-each-end.md) | 關係自己宣告兩端可以接什麼 | Accepted | 2026-08-14 |
| [0079](0079-a-layer-can-be-created-through-the-api.md) | 新增一個層級，不能只有 UI 做得到 | Accepted | 2026-08-15 |
| [0080](0080-a-protocol-adapter-lives-in-the-process-it-wraps.md) | 協定外皮住在它包裝的那個行程裡 | Accepted | 2026-08-15 |
| [0081](0081-focus-follows-ownership-and-containment.md) | 聚焦沿著擁有和包含關係走，不是寫死在身分上 | Accepted | 2026-08-15 |
| [0082](0082-a-container-can-log-inbound-cicd-events-too.md) | 容器也能收 CI/CD 回呼，但只記錄不套用 | Accepted | 2026-08-15 |
| [0083](0083-a-filter-narrows-the-work-not-the-view.md) | 篩選縮小的是工作，不是某一個檢視 | Accepted | 2026-08-15 |
| [0084](0084-configuring-ci-is-not-a-browser-only-act.md) | 設定 CI/CD 不能只有瀏覽器做得到 | Accepted | 2026-08-16 |
| [0085](0085-a-capability-is-not-browser-only.md) | 一個能力不能只有瀏覽器做得到 | Accepted | 2026-08-16 |
| [0086](0086-a-field-you-can-read-is-a-field-you-can-write.md) | 讀得到的東西就要寫得了 | Accepted | 2026-08-16 |
| [0087](0087-the-last-duplicate-share-implementation.md) | 最後一份重複的分享實作 | Accepted | 2026-08-16 |
| [0088](0088-a-colour-means-one-thing.md) | 一個顏色只能代表一件事 | Accepted | 2026-08-16 |
| [0089](0089-one-assistant-one-definition-of-overdue.md) | 一個助理，一個「逾期」的定義 | Accepted | 2026-08-16 |
| [0090](0090-a-task-like-type-is-a-task-everywhere.md) | 宣告了 task 角色，就在每一個地方都是任務 | Accepted | 2026-08-16 |
| [0091](0091-configuring-the-instance-is-not-a-browser-only-act.md) | 設定這台實例本身，也不能只有瀏覽器做得到 | Accepted | 2026-08-16 |
| [0092](0092-work-gets-in-and-out-through-both-doors.md) | 工作進得來、出得去、歸得了檔，兩道門都要能做 | Accepted | 2026-08-16 |
| [0093](0093-the-mcp-registry-catches-up-with-the-api.md) | MCP 註冊表要跟得上 API | Accepted | 2026-08-16 |
| [0094](0094-a-node-says-where-it-lives.md) | 每個節點都說得出自己住在哪 | Accepted | 2026-08-17 |
| [0095](0095-an-identity-is-a-place-work-lives.md) | 身分也是一個「工作住的地方」 | Accepted | 2026-08-17 |
| [0096](0096-the-assistants-provider-is-a-runtime-setting.md) | 助理要打哪個 provider 是一個執行期設定，不是一個部署決策 | Accepted | 2026-08-17 |
| [0097](0097-provider-is-a-protocol-base-url-is-the-vendor.md) | provider 選的是協定，vendor 是 base_url 決定的 | Accepted | 2026-08-17 |
| [0098](0098-the-public-assistant-only-knows-what-the-page-shows.md) | 公開的問答助理只能知道分享頁本來就顯示的東西 | Accepted | 2026-08-18 |
| [0099](0099-a-share-chat-log-gets-its-own-agent-door.md) | share-chat-log 也要有 v1/MCP 的門 | Accepted | 2026-08-18 |
| [0100](0100-token-counts-not-cost.md) | 記錄 token 用量，不記錄花費 | Accepted | 2026-08-18 |
| [0101](0101-one-worker-not-a-persisted-rate-limiter.md) | 少開一個 worker，而不是把限流做成永久的 | Accepted | 2026-08-18 |
| [0102](0102-the-internal-assistant-catches-up-to-mcp-on-its-own-domain.md) | 內部助理補齊跟 MCP 同一個範圍的落差，不多不少 | Accepted | 2026-08-18 |
| [0103](0103-openai-is-a-real-dependency-and-get-provider-cannot-crash.md) | openai 變成真的依賴，而且 get_provider 不能讓請求整個炸掉 | Accepted | 2026-08-18 |
| [0104](0104-a-tool-call-needs-a-second-round-trip.md) | 工具叫完了，還要再打一次才輪得到文字回答 | Accepted | 2026-08-19 |
| [0105](0105-user-registered-activity-watch-curves.md) | 活動跑馬燈下面的曲線可以自己註冊 | Accepted | 2026-08-19 |
| [0106](0106-one-event-catalog-for-triggers-and-notifications.md) | 規則的觸發條件跟通知事件合成同一份清單 | Accepted | 2026-08-20 |
| [0107](0107-api-key-scope-is-a-container-not-a-project.md) | API 金鑰的範圍是一個 container，不只是一個 project | Accepted | 2026-08-21 |
| [0108](0108-the-production-compose-is-generated-not-overridden.md) | 正式環境的 compose 是生成的，不是覆蓋出來的 | Accepted | 2026-08-22 |
| [0109](0109-one-answer-to-who-is-calling.md) | 「誰在呼叫」只有一個答案，而信任多深是部署知識 | Accepted | 2026-08-22 |
| [0110](0110-replay-protection-the-sender-does-not-opt-into.md) | 重播防護不能由寄件方決定要不要開 | Accepted | 2026-08-24 |
| [0111](0111-the-runner-shares-a-host-so-ci-declares-its-limits.md) | Runner 跟別人共用主機，所以 CI 要自己宣告上限 | Accepted | 2026-08-24 |
| [0112](0112-the-build-is-reproducible-and-does-not-run-as-root.md) | 建置要可重現，而且不以 root 執行 | Accepted | 2026-08-25 |
| [0113](0113-ink-on-a-fill-is-a-token.md) | 填色上的墨色是一個 token，不是寫死的黑或白 | Accepted | 2026-08-27 |
| [0114](0114-a-relation-names-both-of-its-ends.md) | 關係要說得出自己兩端是誰 | Accepted | 2026-08-27 |
| [0115](0115-a-download-names-its-file-after-a-person.md) | 一個下載，檔名是人寫的字 | Accepted | 2026-08-27 |
| [0116](0116-ci-reclaims-what-earlier-runs-leaked.md) | CI 開跑前先收回前幾次跑漏掉的東西 | Accepted | 2026-08-27 |
| [0117](0117-someone-who-is-not-us-can-run-this.md) | 不是我們的人，也要跑得起來 | Accepted | 2026-08-27 |
| [0118](0118-a-decision-is-its-own-node-type.md) | 決策是一種節點型別，不是穿著標籤外衣的東西 | Accepted | 2026-08-28 |
| [0119](0119-a-builtin-declaration-change-ships-with-a-backfill.md) | 改了內建型別的宣告，就要附一支 backfill | Accepted | 2026-08-28 |
| [0120](0120-a-shared-page-says-why-the-work-exists.md) | 公開分享頁要說得出這些工作是依什麼決定的 | Accepted | 2026-08-28 |
| [0121](0121-a-builtin-declaration-is-code-not-a-row.md) | 內建型別宣告的來源是程式碼，不是可改的資料列 | Accepted | 2026-08-28 |
| [0122](0122-a-relation-is-drawn-once-and-can-be-created.md) | 一條關係只畫一次，而且建得出來 | Accepted | 2026-08-29 |
| [0123](0123-the-dev-stack-binds-to-the-loopback.md) | 開發用的 port 綁在 loopback，不綁 0.0.0.0 | Accepted | 2026-08-29 |
| [0124](0124-the-dev-stack-has-a-password-because-the-tunnel-bypasses-the-bind.md) | dev 也要有密碼，因為 tunnel 繞過了綁定 | Superseded by ADR-0125 | 2026-08-29 |
| [0125](0125-the-only-door-is-the-tunnel-so-the-tunnel-is-the-control.md) | 唯一的入口是 tunnel，所以控制點就在 tunnel | Accepted | 2026-08-29 |
| [0126](0126-a-decision-is-filed-where-it-lives.md) | 決策按「它住在哪裡」歸檔，量大時預設收起 | Accepted | 2026-08-29 |
| [0127](0127-a-decision-names-its-premises-and-its-conflicts.md) | 決策要說得出自己的前提，以及自己跟誰矛盾 | Accepted | 2026-08-29 |
| [0128](0128-the-decision-graph-is-a-view-you-can-act-on.md) | 決策的關係圖是一個可以動手的檢視 | Accepted | 2026-08-29 |
| [0129](0129-an-overlay-does-not-trust-its-ancestors.md) | 覆蓋層不信任自己的祖先：portal 到 body，入場動畫不留 transform | Accepted | 2026-08-29 |
| [0130](0130-a-decision-lands-where-it-is-read.md) | 一筆決策要落在會被讀到的地方 | Accepted | 2026-08-30 |
| [0131](0131-what-dies-with-a-node.md) | 刪掉一個節點，屬於它的列也要跟著走 | Accepted | 2026-08-30 |
| [0132](0132-a-field-declaration-can-be-declared.md) | 一個欄位宣告要在畫面上宣告得出來 | Accepted | 2026-08-30 |
| [0133](0133-hover-is-a-state-change-not-a-stunt.md) | 滑過是狀態改變，不是特技；入場動畫的 fill 不是放狀態的地方 | Accepted | 2026-08-31 |
| [0134](0134-an-explicit-grid-fits-a-screen-someone-holds.md) | 明確宣告的 grid 要塞得進真的有人拿在手上的螢幕 | Accepted | 2026-08-31 |
| [0135](0135-the-pipeline-runs-on-somebody-elses-machine-too.md) | CI 的 runner 是設定，不是寫死的字面值；沒設 registry 就不發佈也不部署 | Accepted | 2026-08-31 |
| [0136](0136-an-install-has-an-upgrade-path-and-a-version.md) | 一份安裝要有升級路徑，也要說得出自己是哪一版 | Accepted | 2026-08-31 |
| [0137](0137-the-images-are-published-where-somebody-can-pull-them.md) | 把 image 發到別人拉得到的地方；版本 tag 不可變，latest 才會動 | Accepted | 2026-09-01 |
| [0138](0138-a-bind-mount-a-clone-does-not-carry-is-created-by-root.md) | clone 沒帶的 bind mount 目錄會由 root 建出來，容器就寫不進去 | Superseded by ADR-0139 | 2026-09-01 |
| [0139](0139-the-self-host-stack-keeps-its-data-in-a-volume.md) | 自架的資料放 named volume：volume 從 image 繼承擁有者，就不再綁主機的 uid | Accepted | 2026-09-01 |
| [0140](0140-an-upgrade-stops-first-and-keeps-what-it-replaces.md) | 升級要先停、先留一份可以回去的資料，再跑 migration | Accepted | 2026-09-01 |
| [0141](0141-extension-is-declared-data-not-loaded-code.md) | 擴充點是宣告出來的資料，不是載入進來的程式碼：不做 plugin 機制 | Accepted | 2026-09-01 |
| [0142](0142-an-unset-status-is-open-in-sql-too.md) | 沒設定的狀態在 SQL 裡也算「還開著」：NULL NOT IN 會把整列丟掉 | Accepted | 2026-09-02 |
| [0143](0143-a-share-link-is-a-door-in-not-a-subscription-out.md) | 分享連結是進來的門，不是出去的訂閱：訪客不能自己註冊 webhook | Accepted | 2026-09-02 |
| [0144](0144-the-install-check-runs-where-the-installer-runs.md) | 檢查安裝的 job 要跑在安裝的人所在的地方：DooD 下主機路徑不是 job 的路徑 | Accepted | 2026-09-02 |
| [0145](0145-the-audit-gate-blocks-on-what-can-be-fixed.md) | 稽核關卡只擋修得動的東西：門檻降到 high，tiptap 大版升級另外欠著 | Accepted | 2026-09-03 |
| [0146](0146-a-check-that-could-not-run-is-not-a-check-that-failed.md) | 跑不起來的檢查不等於沒通過的檢查：npm 掛掉不該擋部署 | Accepted | 2026-09-04 |
| [0147](0147-an-entry-is-a-way-to-reach-what-it-names.md) | 一個條目就是通往它所指之物的路：Overview 的數字與列都要到得了它指名的東西 | Accepted | 2026-09-04 |
| [0148](0148-the-product-explains-itself-in-the-product.md) | 產品要在產品裡把自己說清楚：圖文說明頁、聚光燈導覽、入門清單，圖片是產生的 | Accepted | 2026-09-04 |
| [0149](0149-recurring-work-is-scheduled-here-and-run-there.md) | 週期性工作的「排程」存在 Shard、「執行」在 agent 那邊：不做時間觸發器，也不做認領 | Accepted | 2026-09-04 |
| [0150](0150-a-picker-is-built-from-the-rule-the-write-path-enforces.md) | 選擇器要用「寫入時真正執行的那條規則」蓋出來：關係方向可選、Data 四頁併兩頁 | Accepted | 2026-09-04 |
| [0151](0151-onboarding-must-not-block-the-app-under-it.md) | 入門導覽不能擋住它底下的 app：導覽的 scrim 讓每個 e2e 點擊超時，連紅三個 run | Accepted | 2026-09-04 |
| [0152](0152-help-is-asked-for-where-you-are-standing.md) | 求助是站在某個地方問的：導覽變成一頁一個、說明頁重寫成一模組一章、scrim 不再擋住底下的 app | Accepted | 2026-09-04 |
| [0153](0153-a-listing-answers-a-question.md) | 一份清單要回答的是一個問題，不是印出一張資料表：排序／狀態／id 搜尋／整批歸檔，清單規則兩個門共用 | Accepted | 2026-09-05 |
| [0154](0154-a-filter-shows-its-count-before-you-apply-it.md) | 一個篩選要在被套用之前就說出自己有幾筆：孤立併進篩選清單並帶計數；順帶更正 ADR-0153 一句量反的話 | Accepted | 2026-09-05 |
| [0155](0155-a-relation-is-editable-where-the-node-is-read.md) | 關係要在讀得到這個節點的地方就編得動：關係面板收成一個，掛到專案／容器／身分頁 | Accepted | 2026-09-08 |
| [0156](0156-a-path-is-walked-in-both-directions.md) | 一條路徑要走得了兩個方向：跳轉規則三份收成一份、麵包屑帶自己、上一層是真的上一層 | Accepted | 2026-09-08 |
| [0157](0157-a-relation-is-drawn-where-it-is-read-by-a-stranger.md) | 一條關係要畫在讀它的陌生人面前：分享頁補上結構圖、Ask 改成 dock；順手修掉結構圖上決策狀態永遠是 proposed | Accepted | 2026-09-09 |
| [0158](0158-a-count-is-asked-for-as-a-count.md) | 一個數字要當成一個數字去要：跑馬燈改讀伺服器計數，`/api/projects` 從每一頁的載入路徑上消失；overview 兩份實作收成一份 | Accepted | 2026-09-10 |
| [0159](0159-a-status-that-is-a-consequence-is-not-a-word-you-type.md) | 一個「後果」性質的狀態不是一個可以自己打上去的字：`superseded` 沒有邊撐著就拒絕，正式站 17 筆死結在畫面上修得掉 | Accepted | 2026-09-11 |
| [0160](0160-a-key-a-component-asks-for-is-a-key-the-locales-have.md) | 元件要得到的 key 必須是語言檔真的有的 key：補上第三個方向的守衛，位置參數的英文預設值不再算數 | Accepted | 2026-09-11 |
| [0161](0161-a-rule-lives-where-a-writer-would-look-for-it.md) | 規則要住在會去找它的人會看的地方：寫入不變量改成向型別登記、助理工具說明收成一份、六顆刪除鈕照既有規則走 | Accepted | 2026-09-11 |
| [0162](0162-the-share-page-draws-the-analytics-it-already-had.md) | 分享頁畫出分析頁的圖，而且算的是同一份：分析計算三份收一份、地形圖、跑馬燈帶最新活動 | Accepted | 2026-11-19 |
| [0163](0163-the-terrain-opens-onto-the-structure.md) | 地形圖是總覽，點一座山才打開那個專案的結構：兩張圖合成 MAP 一區，Structure 改成一次開一個專案 | Accepted | 2026-11-22 |
| [0164](0164-the-share-page-has-one-look-of-its-own.md) | 分享頁有自己的一套外觀：地形當頁首主圖、讀數列、專案卡收合，token 在 `.kt-share-page` 上重設 | Accepted | 2026-12-11 |
| [0165](0165-the-header-picture-is-the-map-itself.md) | 頁首的圖就是地圖本身：`ShareMap` 搬到標題右邊，裝飾用的第二張地形與 Map 區拿掉（取代 ADR-0164 第 3 點） | Accepted | 2026-12-11 |
| [0166](0166-the-share-page-is-one-screen.md) | 分享頁是一屏：名稱、現況、地形，其餘區段在底邊的門後面滑出面板；地形預設俯視並調平靜 | Accepted | 2026-12-11 |
| [0167](0167-decisions-are-read-and-a-count-is-its-own-door.md) | 決策是用讀的（改了什麼／還沒定的／已定案的），在一屏模式取代地形的位置；一個數字只出現一次且本身就是入口；底邊改成記號列加文字入口 | Accepted | 2026-12-11 |
| [0168](0168-ask-about-a-part-of-the-page.md) | 用框選來問頁面上的某一塊：送出的是框到的對象名稱而不是截圖，伺服器不變 | Accepted | 2026-12-12 |
| [0169](0169-the-share-title-is-kinetic.md) | 分享頁標題改回 Anton 大寫，逐詞進場加游標（取代 ADR-0164 第 2 點的標題部分） | Accepted | 2026-12-12 |
| [0170](0170-the-share-page-uses-the-apps-own-faces.md) | 分享頁拿掉 Space Grotesk，改用 app 自己的 Anton（標題與大數字）與 Inter（內文），加 JetBrains Mono（取代 ADR-0164 第 2 點） | Accepted | 2026-12-12 |
| [0171](0171-the-share-picture-is-a-wind-map.md) | 分享頁主圖改成低飽和風場（取代地形圖預設，刪掉三種雷達試做版）；跑馬燈、完成度圓環、By project 長條、空的 In progress 框拿掉；沒有任務的專案寫 No tasks yet；同時只亮一個入口 | Accepted | 2026-12-14 |
| [0172](0172-the-share-page-reads-in-the-visitors-language.md) | 分享頁用訪客的語言顯示：分享頁專用翻譯器（getFixedT，不動擁有者的 app 語言）、依過往選擇→app 語言→瀏覽器語言決定、頁首 EN/中文 切換；coverage 測試不再排除分享頁 | Accepted | 2026-12-14 |
| [0173](0173-the-overview-answers-what-to-do-next.md) | 總覽回答「接下來做什麼」：數字只算一次（逾期/失敗/本週到期/今日完成，各自連到同判斷式的切片）、「即將到期」加下界、「下一步」排序清單取代 hero 與四條泳道、預設分頁「現在」、專案網格自成分頁、agent 縮成一行 | Accepted | 2026-12-21 |
| [0174](0174-the-overview-as-five-people-use-it.md) | 總覽照五種使用者評測修正：系統減動設定全站生效（兩處強制 full 拿掉）、跑馬燈可暫停、羅盤移右上、「下一步」配額與最近逾期優先、統計改成一條、Focus 套整頁、活動連結略過已刪除、分頁 tablist、面板標題統一 | Accepted | 2026-12-21 |
| [0175](0175-what-an-agent-meets-at-the-door.md) | agent 在 API 門口的八件事：寫入依型別宣告檢查（enum 值、task 未宣告鍵 422 並提示最近欄位）、`/api/v1/next-up` + MCP `get_next_up`（與總覽同規則、鏡像案例表綁住）、反向邊提示「反過來」、只帶 parent_id 的子任務繼承容器、MCP `create_decision`、`/me` + `"me"` 認領、篩選不存在的狀態回 422 | Accepted | 2026-12-21 |
| [0176](0176-one-identity-and-the-land-made-of-late-work.md) | 產品自己的樣子：一頁的圖必須回答那頁的問題、總覽與專案頁用逾期工作堆成的地形（Worker + 原生 WebGL2 + IndexedDB 快取）、決策頁一次問一題加取代線路圖、全站單一字體 Archivo、橘色只代表逾期 | Accepted | 2026-12-22 |
| [0177](0177-quiet-pages-speak-the-same-language.md) | 辦事用的頁面不畫圖，只說同一種話：改共用 `.kt-*` 類別（卡片變成列、標籤變成文字、每頁一顆實心按鈕）、字級與對比下限、警告不再用琥珀色、跑馬燈只留在活動頁 | Accepted | 2026-12-22 |
| [0178](0178-the-share-page-is-the-same-land.md) | 外人看到的是同一座山：分享頁用同一片地形加一排門、決策借用擁有者的線路圖、登入／PIN／失效連結共用一個門口畫面、斷線不再把頁面換成「找不到」、`next` 只接受站內路徑 | Accepted | 2026-12-22 |
| [0179](0179-the-activity-page-is-a-bulletin.md) | 活動頁改成新聞：伺服器從紀錄推出你何時離開、之後哪些工作需要你，四個角度（頭條、逐時、誰做的、完整紀錄），畫面是各專案自己的山，不自動播放、拿掉跑馬燈；同一份給 v1、MCP `get_bulletin` 和助理 | Accepted | 2026-12-22 |
| [0180](0180-the-land-is-drawn-as-slices.md) | 山改用切片畫：固定間距的剖面，一條細線加一層往下淡出的面，由遠到近互相遮擋；山形、鏡頭、標示不動，2D canvas 取代 WebGL2，拉近不再糊 | Accepted | 2026-12-22 |
| [0181](0181-a-goal-is-asked-whether-it-will-land.md) | 目標頁改成新聞：伺服器依最近四週的速度推估每個目標何時完成並附上可驗算的數字，三個角度（頭條、趕得上嗎、全部目標），落後的目標直接給「改期限／放掉」並可復原，寫入只在側欄；同一份給 v1、MCP `get_goals` 和助理 | Accepted | 2026-12-23 |
| [0182](0182-an-error-is-written-down-plainly.md) | 錯誤用純文字記錄：MCP SDK 裝的 `RichHandler` 會在事件迴圈上替每個錯誤堆疊做語法上色，一波錯誤就讓整個後端停止回應；關掉上色、堆疊照記 | Accepted | 2026-12-23 |
| [0183](0183-the-overview-is-three-angles-on-one-set-of-work.md) | 總覽只剩三個角度（現在、專案、任務），拿掉五個重複的分頁和四個 widget；一件工作＝任務連同底下所有子任務，逾期和失敗算在主任務上、兩者不重疊，所有回報件數的地方用同一條規則；新增「各專案每日完成數」報表 | Accepted | 2026-12-24 |
| [0184](0184-analytics-is-three-questions.md) | 分析頁改成三個問題：有沒有越堆越多、多久做得完、估得準不準，一題一張圖一句答案，全部由伺服器算（`work-history` 報表，兩邊 API 與 MCP 都有）；舊的大數字、熱區圖、燃盡圖、速度圖、狀態趨勢拿掉；專案寫進網址，數字點進去就是那幾件，總覽任務清單新增「放超過一個月」 | Accepted | 2026-12-24 |
| [0185](0185-the-hierarchy-is-who-has-the-work.md) | 階層頁改成兩個問題：工作在哪裡（一條線一件未完成的任務，從組織、角色連到專案，粗的地方就是工作多的地方）、誰在等誰（`depends_on` 的先後，直接說出最該先做的那件）；件數和總覽同一套規則，只有歸屬還沒放好的畫虛線並可當場歸檔與復原，放不下就改成同樣順序的清單；四種畫法、縮放、篩選和六個數字拿掉，分享頁保留舊圖 | Accepted | 2026-12-24 |
| [0186](0186-the-delivery-page-is-does-it-arrive.md) | Webhook 紀錄頁改成兩個角度：送達狀況（每個整合一條線，送不到的期間線會斷，線下一道標記是一筆未送達，直接說出哪個整合、從何時、為什麼、能做什麼）和傳送紀錄；每筆的結果與原因由伺服器判定（`/deliveries/summary`，兩邊 API 與 MCP 都有）；重送會先問、由舊到新、遇失敗即停；被重啟中斷的通知標成狀態不明並可重送；文件改寫成實際的重試方式（約每小時一次，共五次） | Accepted | 2026-12-24 |
| [0187](0187-a-scene-on-paper.md) | 淺色主題下場景頁改畫在紙上：每個場景顏色寫成 `var(--sc-*, 深色值)`，深色不變，淺色的整組值只定義一次；山用墨線畫、山在兩個主題都只留線、面片不再上光；字板與底列在紙上加細邊線；分享頁維持深色 | Accepted | 2026-12-25 |
| [0188](0188-an-email-is-a-delivery.md) | 電子郵件通知也寫送達紀錄：郵件伺服器收下算送達，沒收下照 webhook 的排程重試；沒設收件人或郵件伺服器就直接放棄。原因多三種（`mail`、`nomail`、`nobody`），頁面上郵件整合和網址整合讀法相同，「無紀錄」拿掉。 | Accepted | 2026-12-25 |
| [0189](0189-an-integration-says-once-whether-it-arrives.md) | 整合頁每張卡片只用一句話說送達狀況（沿用 Webhook 紀錄頁的判讀與用字），附連結到該整合的紀錄；成功率那一行和卡片裡的舊表格拿掉 | Accepted | 2026-12-25 |
| [0190](0190-a-test-is-not-a-notification.md) | 測試通知留在紀錄裡，但不算進送達狀況：摘要不含測試、失敗不重試、補送時跳過 | Accepted | 2026-12-25 |
| [0191](0191-a-batch-is-announced-after-it-is-saved.md) | 一次建立多筆任務時，通知的紀錄跟著同一個交易寫入，commit 之後才送出；中途失敗就什麼都不留、也不通知 | Accepted | 2026-12-26 |
| [0192](0192-a-phone-keeps-its-buttons-along-the-top.md) | 手機上助理按鈕從右下角移到頂端那一排（導覽、助理、鈴鐺），底部不再有固定的東西蓋住最右欄；桌面不變 | Accepted | 2026-12-26 |
| [0193](0193-a-container-page-says-what-it-holds.md) | 容器頁 `/c/{id}` 改成回答「裡面有什麼、狀況如何」：標題下一句話、底下的容器一列一個（完成、逾期、失敗）、直接歸在這層的任務有才列出；`/subtree` 多了每層的逾期、失敗、進行中；天數改用日曆天算 | Accepted | 2026-12-26 |
| [0194](0194-two-reads-nobody-calls-are-removed.md) | 刪掉 `/api/identities/hub-stats` 和 `/api/api-keys/agents/summary`：總覽改版後沒有頁面在讀，也不在 `/api/v1` 和 MCP 裡 | Accepted | 2026-12-26 |
| [0195](0195-a-share-page-stands-on-the-owners-land-and-reads-like-the-hierarchy-page.md) | 分享頁的山改由伺服器算位置（`services/land.py`，和專案頁同一座），結構區換成階層頁的兩個問題（工作在哪裡、誰在等誰）；舊的格子圖、畫布和排版全部刪除 | Accepted | 2026-12-27 |
| [0196](0196-ask-is-on-the-top-line-of-a-share-page-and-a-panel-keeps-its-top.md) | 分享頁的「提問」在每種寬度都是頂端那一行的最後一個字，底部不再有固定的按鈕；側欄頂端留一條放「關閉」；會被側欄邊緣切到的字不畫；頁面跟著視窗大小換版面；側欄開著時 Tab 留在側欄和「提問」 | Accepted | 2026-12-27 |
| [0197](0197-a-share-page-says-how-the-work-went-and-which-project-moves.md) | 分享頁的分析區重做：先畫未完成的工作（和自己的分析頁同一張圖），再一個專案一列畫每週更新次數，線底下一層代表一天；熱度圖不再閃、總數只出現一次；自動升級提醒不算更新 | Accepted | 2026-12-28 |
| [0198](0198-a-share-page-names-the-work-that-changed-and-says-how-a-sprint-stands.md) | 分享頁的動態改成按日期列出哪些任務完成、失敗、開始、退回待辦、新增或有留言，不再送出操作者和系統紀錄；燃盡圖和速度圖換成一句話加一條線，超過結束日的衝刺算到今天 | Accepted | 2026-12-28 |
| [0199](0199-an-update-on-a-share-page-is-what-activity-lists.md) | 分享頁的更新次數和「動態」讀同一份清單：連結上還在的任務，一天算一次，按訪客的日期；每天的更新可以用手指和鍵盤讀；分段列放不下時只寫目前這一段，按下去列出全部 | Accepted | 2026-12-28 |
| [0200](0200-lines-make-the-plain-and-the-lit-name-stands-clear.md) | 首頁和分享頁的平地也有淡線，和山的線是同一條；被選的專案名稱抬到後面的山之上，用細線連回山頂 | Accepted | 2026-12-29 |
| [0201](0201-activity-goes-back-as-far-as-the-reader-asks.md) | 分享頁的「動態」先列最近 80 筆，更早的按下去才向伺服器拿；每天的更新裡有更新的每一天都能跳過去 | Accepted | 2026-12-30 |
| [0202](0202-a-share-page-counts-the-waits-that-lead-out-of-it.md) | 分享頁也算進和未分享任務之間的等待，只給數量，不給名稱、專案或 id；子任務的等待也算；被外面卡住的任務不再說成可以開始 | Accepted | 2026-12-31 |
| [0203](0203-a-webhook-a-restart-cut-off-is-sent-again-once.md) | 送到一半被重新啟動中斷的 Webhook，Shard 啟動後自動重送一次；每則通知帶固定編號 `X-Shard-Delivery`，收的一方認得重複；Email、測試、超過一天的仍由人決定 | Accepted | 2027-01-02 |
