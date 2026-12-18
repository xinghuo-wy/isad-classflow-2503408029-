# CHANGELOG

本文件记录每次提交的**改动文件、改动原因、验证命令与结果**。提交信息遵循 `<type>(<scope>): <subject>` 约定。

> **路径追溯说明**：第 1～17 条为历史记录，其中出现的 `test/roster-core.test.js`、`test/stats.test.js`、`test/archive.test.js`、`test/live-sync.test.js`、`test/browser-suite.html`、`mock/lab.html` 已由第 18 条统一收敛为 `test/suite.js` 与 `demo.html`；历史条目保持原样不改，以便与对应 commit 逐条对照。

## 总览

| # | commit | 类型 | 摘要 | 影响文件 |
| --- | --- | --- | --- | --- |
| 1 | `43c9cca` | docs | 补齐 Week 14 三份交付物 | `01/02/03-*.md` |
| 2 | `3505f31` | feat | 名单导入增加重复学号与学号格式校验 | `classflow.js`、`style.css`、`test/roster-core.test.js`、`test/fixtures/roster-boundary.csv` |
| 3 | `1ce51da` | fix | 预览单元格回填改用行数组取值 | `classflow.js` |
| 4 | `ada0028` | fix | 替换模式下不再与现有名单比对 | `classflow.js` |
| 5 | `99db335` | feat | 答题统计增加正确率、CSV 导出与空状态 | `classflow.js`、`classflow-cloud.js`、`style.css`、`mock/*`、`test/stats.test.js` |
| 6 | `c6cc69b` | feat | 课堂数据仓归档 | `classflow.js`、`style.css`、`data/*`、`test/archive.test.js`、`test/gen-sample.js` |
| 7 | `b6901c9` | feat | 云端互动去重、失败降级与断线恢复 | `classflow.js`、`style.css`、`mock/lab.html`、`test/live-sync.test.js` |
| 8 | `1da48d1` | feat | 学生端一题仅可作答一次 | `classflow.js`、`style.css`、`mock/*` |
| 9 | `8d93472` | docs | 补充详细设计说明书 | `04-详细设计.md` |
| 10 | 本次提交 | feat | 零依赖运行与一键自测 | `demo.html`、`test/suite.js`、`test/browser-suite.html`、`tools/*`、`启动演示.cmd`、`classflow.js` |

---

## 1. `43c9cca` docs：补齐 Week 14 三份交付物

- **改动文件**：`01-规划与可行性.md`、`02-需求分析.md`、`03-总体设计.md`
- **为什么改**：阶段一至三需要可判分的书面证据，所有痛点与接口均需可回溯到源码位置。
- **验证**：`grep -n "classflow.js:[0-9]" 01-规划与可行性.md` 逐条命中基线源码；三份文档结尾的评分点自检表逐项打勾。
- **结果**：三份文档成稿，目标分 10/15/15。

## 2. `3505f31` feat：名单导入增加重复学号与学号格式校验

- **改动文件**：`classflow.js`（新增 `validateStudentId`、`validateRoster`，重写 `renderPreview` / `confirmImport` / `showImportSuccess`）、`style.css`、`test/roster-core.test.js`、`test/fixtures/roster-boundary.csv`
- **为什么改**：基线 `confirmImport()` 在 `if(sid && seen[sid]) return;` 处静默丢弃重复学号，导入完成页只报「已导入 N 条」，教师无法察觉名单缺人（对应痛点 P1、P2、FR-01～FR-05）。
- **验证**：`node --check classflow.js`；`node test/roster-core.test.js`
- **结果**：33 项断言通过；20 行边界样本导入结果 `ok=16 / skipped=4（重复 2 / 格式 2）`，专业缺失 2 行填「未填写」。

## 3. `1ce51da` fix：预览单元格回填改用行数组取值

- **改动文件**：`classflow.js`
- **为什么改**：自测发现回填时读的是 `data-raw` 属性，而该属性值经过 HTML 转义，含 `&`、`<` 的内容会二次显示为 `&amp;`、`&lt;`。
- **验证**：`node --check classflow.js`；`node test/roster-core.test.js`
- **结果**：33 项仍全部通过；含特殊字符的姓名显示正常。

## 4. `ada0028` fix：替换模式下不再与现有名单比对

- **改动文件**：`classflow.js`（新增 `currentImportMode()`，预览与确认共用）
- **为什么改**：替换模式本应丢弃旧名单，但校验时仍把旧名单当已存在集合，导致正常数据被误判为「学号已存在」，属误判（评分规则：误判正常数据每次扣 1）。
- **验证**：`node test/roster-core.test.js`（追加模式下与现有名单去重的用例仍通过）
- **结果**：替换模式误判消除，追加模式去重行为不变。

## 5. `99db335` feat：答题统计增加正确率、CSV 导出与空状态

- **改动文件**：`classflow.js`（`statsOf`、`pctOf`、`csvCell`、`statsCsv`、`downloadTextFile`、`showStats`、`exportStatsCsv`）、`classflow-cloud.js`（`fetchQuestionKey`）、`style.css`、`mock/cloud-mock.js`、`mock/lab.html`、`test/stats.test.js`
- **为什么改**：基线统计只有人数与占比，无法算正确率——`fetchQuestions()` 的 `select` 不含 `answer_index`，教师端同样取不到正确答案；另无导出、重复作答照单计入（痛点 P6、FR-11～FR-14）。
- **验证**：`node --check classflow.js && node --check classflow-cloud.js`；`node test/stats.test.js`
- **结果**：23 项断言通过；统计页输出「A 3（50%）/ B 2（33.3%）/ C 1（16.7%）/ D 0（0%），正确率 50%（3/6）」。

## 6. `c6cc69b` feat：课堂数据仓归档

- **改动文件**：`classflow.js`（`sha256Hex`、`maskStudentId`、`studentKeyOf`、`buildArchiveFiles`、`openArchivePanel`、`renderArchivePanel`、`commitArchive`、`writeArchiveToDir`、`writeFilesUnder`、`downloadArchiveBundle`、`repoCfg`/`setRepoCfg`/`ghApi`、`getRemoteSha`/`putRemoteFile`）、`style.css`、`data/README.md`、`data/classroom/2026-12-11-ISAD/*`、`test/archive.test.js`、`test/gen-sample.js`
- **为什么改**：考勤状态只存 `localStorage`、上传是整文件覆盖且仓库地址硬编码，课堂过程无留痕（痛点 P3、P4、FR-06～FR-09、FR-18）。同时修正上传面板会把令牌回填进输入框的问题（FR-17）。
- **验证**：`node --check classflow.js`；`node test/archive.test.js`；`grep -rc "25034080" data/classroom/`（应为 0）
- **结果**：36 项断言通过；样例归档 6 个文件，出勤率 66.7%、正确率 100%，原始学号出现 0 次，打码为 `2503****01`。

## 7. `b6901c9` feat：云端互动去重、失败降级与断线恢复

- **改动文件**：`classflow.js`（`takeFresh`、`pullDanmaku`、`pullQuestions`、`markSyncOk`、`markSyncFail`、`refreshLiveStatus`、`liveStatus`、`startLiveSync`、`stopLiveSync`、`visibilitychange` 监听）、`style.css`、`mock/lab.html`、`test/live-sync.test.js`
- **为什么改**：基线 `poll()` 用 `.catch(function(){})` 吞掉所有失败，断线时师生双方无感；轮询重建无幂等保护，存在定时器叠加风险（痛点 P5、FR-10）。
- **验证**：`node --check classflow.js`；`node test/live-sync.test.js`；`mock/lab.html` 注入失败率观察状态条
- **结果**：9 项断言通过；连续 2 次失败转红、5 次暂停并给「立即重试」；同课堂重复 `startLiveSync` 直接返回。

## 8. `1da48d1` feat：学生端一题仅可作答一次

- **改动文件**：`classflow.js`（`loadSubmitted`、`saveSubmitted`、`submitKeyOf`、`showIncomingQuestion`）、`style.css`、`mock/cloud-mock.js`、`mock/lab.html`
- **为什么改**：基线每次点击都 `insert` 一条，可无限重复投票，公平性无据可查（FR-14）。同时按使用反馈移除统计页「提交 N 次，按末次计」的小字。
- **验证**：`node --check classflow.js`；四套测试全通过；浏览器实测点击第二次被拒绝
- **结果**：作答成功后选项置灰并提示「本题已提交（A），不可重复作答」，记录存 `isad_classflow_submitted_v1`，刷新后仍不可重复提交。

## 9. `8d93472` docs：补充详细设计说明书

- **改动文件**：`04-详细设计.md`
- **为什么改**：阶段四要求数据/时序/界面/安全四类设计证据，且需与已实现代码一一对应。
- **验证**：文档 §5「与代码的对应」中的函数名与行号逐条 `grep` 复核。
- **结果**：ER 图 6 实体、两张表 DDL、两张时序图、状态图覆盖 3 类异常态、威胁模型与三方案对比齐备。

## 10. 本次提交 feat：零依赖运行与一键自测

- **改动文件**：`classflow.js`、`demo.html`、`test/suite.js`、`test/browser-suite.html`、`tools/serve.ps1`、`tools/run-tests.js`、`启动演示.cmd`、`05-实施成果/说明.md`、`05-实施成果/自测结果.md`、`06-测试报告.md`、`07-部署交付.md`
- **为什么改**：原来的验收依赖「装 Node / 装 Python / 手敲命令」，判卷人与现场演示都不方便；且页面位于仓库根目录时 `../vendor/` 相对路径会 404。改完后：双击 `demo.html` 即可演示，`test/browser-suite.html` 一键跑 54 项断言，`启动演示.cmd` 用系统自带 Shell 起静态服务，`node tools/run-tests.js` 自动汇总 101 项输出为证据文件。
- **关键实现**：`scriptBase()` 按脚本自身 URL 计算资源基址，替换原写死的 `"../"` 前缀；测试断言全部调用 `window.ClassFlow` 暴露的纯函数，不复制业务逻辑。
- **验证**：`node --check classflow.js`；`node tools/run-tests.js`（Node 101 项 + 浏览器 54 项，失败 0）；`curl` 校验自建服务对 html/js/jpg 的 MIME 与 404 行为。
- **结果**：无环境依赖；`05-实施成果/自测结果.md` 自动生成，含时间戳与复算命令。

## 11. 本次提交 fix：统计页「导出 CSV」点击无响应

- **改动文件**：`classflow.js`、`06-测试报告.md`
- **为什么改**：导出按钮位于 `.cf-modal-foot`，但点击监听挂在 `.cf-modal-body`，且 `wireFoot()` 只分发 `[data-cf-modal]` 属性，导致按钮无人接管（缺陷 D-05）。
- **关键实现**：按钮改走 `data-cf-modal="exportStats"`，在 `wireFoot()` 中统一分发；`exportStatsCsv()` 增加「下载被浏览器拦截 → 弹出可复制文本框」兜底，避免静默失败。
- **验证**：`node --check classflow.js`；`node tools/run-tests.js`（101 + 54 项全通过）；浏览器点击后出现「已导出」提示或复制弹窗。
- **结果**：导出可用，且在受限环境下仍有可复制的兜底路径。

## 12. 本次提交 feat：答题记录按课堂留档，不再直接丢进下载目录

- **改动文件**：`classflow.js`、`demo.html`、`.gitignore`、`05-实施成果/说明.md`、`06-测试报告.md`、`07-部署交付.md`
- **为什么改**：CSV 默认落在浏览器下载目录，课后无法按课堂检索，也容易与其它下载混在一起。
- **关键实现**：主按钮改为「保存到「答题记录」」——首次点击由用户选择目录（`showDirectoryPicker` 必须在点击同帧调用，故先取句柄再写文件），之后本次会话复用句柄；写入 `答题记录/<课堂号>/<日期>-Q<题号>.csv`，并向同目录 `答题汇总.csv` 追加一行（日期/题号/题干/有效作答/答对人数/正确率/保存时间）。不支持或失败时回退为下载与可复制文本框。`答题记录/` 含真实姓名，已加入 `.gitignore`。
- **验证**：`node --check classflow.js`；`node tools/run-tests.js`（101 + 54 项全通过）；浏览器点击后出现「已保存到 答题记录/ISAD/…」提示。
- **结果**：每节课的答题情况按课堂留档，且不会误提交真实姓名。

## 13. 本次提交 feat：教师口令可修改（默认 123456）；导入名单不再强制下载

- **改动文件**：`classflow.js`、`classflow-cloud.js`、`mock/cloud-mock.js`、`test/suite.js`、`demo.html`、`05-实施成果/说明.md`、`06-测试报告.md`、`07-部署交付.md`
- **为什么改**：① 原口令 `isad-teacher-2026` 写死在随站点分发的 JS 里，教师无法更换；② 导入名单后自动触发浏览器下载，文件落在下载目录，与「数据入仓」的诉求相反，也容易误传。
- **关键实现**：新增 `verifyTeacherCode()` / `setTeacherCode()`，默认口令 `123456`，自定义口令以 `sha256(口令|盐)` 存本机 `localStorage`，不保存明文；教师端新增「修改教师口令」面板（校验原口令、两次确认、长度 4–20）。`confirmImport()` 移除 `downloadJson()` 调用，完成页改为提示用「写入本地目录 / 上传到线上仓库」落盘。
- **验证**：`node --check` 三文件通过；`node tools/run-tests.js` 新增 3 条口令断言（默认值、错误口令、空口令），54 + 101 项全通过。
- **结果**：教师可自行改口令且本机不落明文；导入名单不再产生多余下载。

## 14. 本次提交 feat：归档的「写入本地目录」改为绑定固定目录

- **改动文件**：`classflow.js`、`demo.html`、`05-实施成果/说明.md`、`07-部署交付.md`
- **为什么改**：原实现每次都从 IndexedDB 取句柄、取不到就弹目录选择框，导致同一台机器每次归档都要重新选目录；且选择器在若干 `await` 之后调用，Chrome 会因「需要用户手势」直接拒绝。
- **关键实现**：新增 `state.archiveDir` 与 IndexedDB 键 `archiveDir`，**绑定一次固定使用**；点击时若已绑定则直接写入（权限失效则借本次点击重新申请），未绑定才在点击同帧弹选择器；面板显示当前绑定目录并提供「更换目录」。
- **验证**：`node --check classflow.js`；`node tools/run-tests.js`（101 + 54 项全通过）；浏览器连续两次点「写入本地目录」，第二次不再弹窗。
- **结果**：归档目录稳定，演示时少一个打断环节。

## 15. 本次提交 feat：课堂记录/ 固定目录，由本地服务直写，无需选择

- **改动文件**：`tools/serve.ps1`、`classflow.js`、`.gitignore`、`demo.html`、`05-实施成果/说明.md`、`07-部署交付.md`
- **为什么改**：按反馈，归档应固定写入仓库内的 `课堂记录/`，且第一次也不应让用户选目录。浏览器安全模型不允许网页任意指定磁盘路径，因此把写入能力下沉到随项目打包的本地服务。
- **关键实现**：`serve.ps1` 新增 `GET /api/ping`、`POST /api/write`、`GET /api/read`，按 `Content-Length` 逐字节读请求头（避免 `StreamReader` 吞掉 body），统一以 UTF-8 无 BOM 写入；页面侧新增 `apiAvailable()/apiWriteFiles()/apiReadFile()`，归档写入 `课堂记录/<日期>-<课堂号>/`、答题记录写入 `答题记录/<课堂号>/` 并追加 `答题汇总.csv`；未检测到服务时自动退回「选择目录 / 下载」。两个目录均加入 `.gitignore`。
- **验证**：`curl` 实测 ping/write/read，中文与换行正确、目录自动创建；`node --check`；`node tools/run-tests.js`（101 + 54 项全通过）。
- **结果**：起服务后归档与答题记录都零交互落盘，演示不再被打断。

## 16. 本次提交 chore：可移植性收口（干净副本全功能实测）

- **改动文件**：`.gitattributes`、`tools/serve.py`、`启动演示.sh`、`启动演示.cmd`、`07-部署交付.md`、`05-实施成果/说明.md`、`00-交付清单.md`
- **为什么改**：要求「别人从 GitHub 下载到本地也能全功能运行」。审计发现三个硬伤：① `启动演示.cmd` 是 LF 换行，Windows cmd 可能拒绝执行；② 原先只有 Windows 入口；③ 无 `.gitattributes`，换行在跨平台克隆时可能被改写。
- **关键实现**：`*.cmd`/`*.ps1` 固定 CRLF、`*.sh`/`*.py` 固定 LF；新增 `tools/serve.py`（Python 标准库，提供与 PowerShell 版一致的 `/api/ping`、`/api/write`、`/api/read`）与 `启动演示.sh`；`serve.py` 支持 `CF_NO_BROWSER=1` 便于脚本化验证。
- **验证**：用 `tar` 导出一份**不含 `.git` 的干净副本**（1272 个文件 / 155 MB）并实测——4 套 Node 测试 101 项、浏览器套件 54 项全通过；`tools/serve.py` 起服务后 `demo.html`、`mock/lab.html`、`test/browser-suite.html`、教材首页均 200；`/api/write` 成功在副本内创建 `课堂记录/2026-12-11-ISAD/`，`/api/read` 读回中文正确；`images/`、`vendor/`、`选课名单.json` 均 200。
- **结果**：换一台机器、只拿仓库文件即可全功能运行；Windows 与 macOS/Linux 均有入口。

## 17. 本次提交 fix：写入本地目录不再自动下载

- **改动文件**：`classflow.js`、`07-部署交付.md`、`05-实施成果/说明.md`
- **为什么改**：`apiAvailable()` 把「不可用」也缓存下来，页面第一次探测失败（例如用无 `/api/ping` 的静态服务、或 `file://` 打开）后，所有「写入本地目录」都会静默走下载分支，与「写入固定文件夹」的诉求相反。
- **关键实现**：探测只缓存成功，并在启动与每次打开归档面板时重探；`writeRecords()` 在无通道时抛 `NO_CHANNEL`；三个写入口改为「有服务→项目内子目录；无服务→当场要求选择一次目录；都没有→弹说明，由用户显式选择是否下载」。删除已无用的 `archiveSendHint()`；「提交到仓库」在无令牌时改为写入本地目录而非下载。
- **验证**：`node --check`；`node tools/run-tests.js`（101 + 54 项通过）；无服务场景下点击「写入本地目录」应弹目录选择而不是下载。
- **结果**：三处「写入本地目录」行为一致，均落盘到固定子文件夹。

## 18. 本次提交 refactor(entry): 入口收敛为单一页面与单一断言源

- **改动文件**：`demo.html`（重写）、`test/suite.js`（重写）、`tools/run-tests.js`（重写；新增 `apiStatus()` 导出）；删除 `mock/lab.html`、`test/browser-suite.html`、`test/roster-core.test.js`、`test/stats.test.js`、`test/archive.test.js`、`test/live-sync.test.js`、`test/gen-sample.js`。
- **为什么改**：同一份验收动作分散在三个页面（演示台、mock 验证页、浏览器自测页），同一个业务事实有两套断言（Node 101 项 + 浏览器 54 项），维护时容易改一处漏一处，判卷人也要记住三个地址才知道该点哪里。
- **关键实现**：
  - 页面入口合并为 `demo.html` 一个：环境自检 + 本地 mock（悬浮条「互动」直接可用）+ 运行自检面板 + 110 项自测 + 演示清单。
  - 断言源合并为 `test/suite.js` 一份：把原 Node 四套的全部断言按模块并入，去重后共 110 项（名单 33 / 统计 23 / 归档 36 / 去重 8 / 哈希脱敏 7 / 口令 3），浏览器与命令行跑同一文件。
  - `tools/run-tests.js` 不再逐套 spawn 子进程，只加载 `test/suite.js` 生成证据文件，避免「证据与页面结果不一致」。
- **验证**：`node --check classflow.js / classflow-cloud.js / mock/cloud-mock.js`；`node tools/run-tests.js`（110 项，失败 0）；删除文件后全库扫描无残留引用。
- **结果**：入口 3 → 1，断言实现 2 套 → 1 套，覆盖项数 101 → 110（合并时补入原来仅在 Node 侧断言的格式判定、行号追溯、attemptNo、幂等键长度等），删除 7 个冗余文件。

## 19. 本次提交 fix(stats): 答题记录 CSV 增加逐人明细；修复「立即重试」无响应

- **改动文件**：`classflow.js`（`statsCsv()`、`liveStatus()`、`markSyncFail()`、`startLiveSync()`，新增 `retryLiveSync()`）、`test/suite.js`、`demo.html`、`04/06` 与 `05-实施成果/说明.md`、`CHANGELOG.md`
- **为什么改**（两个用户实测反馈）：
  1. 答题记录 CSV 只有各选项人数与一个总正确率，**没有「谁答了什么、谁对谁错」**，教师无法据此复核与答复申诉。
  2. 降级后点「立即重试」**没有任何反应**，状态条永远停在「同步已暂停」。定位为两个原因叠加。
- **关键实现（问题 1）**：`statsCsv()` 在 9 行汇总后追加空行与「序号 / 姓名·昵称 / 选择 / 是否正确 / 提交次数」明细段，每人一行，按 `statsOf()` 的去重口径（同昵称末次计票）输出；答案不可用时对错列写「不可用」而非「错误」；无作答时输出「（本题暂无作答）」占位，避免只有表头。
- **关键实现（问题 2）**：①「立即重试」按钮原用 `data-cf-modal="liveRetry"`，但状态条在对话框**正文区**，而 `wireFoot()` 只分派底部按钮，点击无人接管——改为在 `liveStatus()` 内直接 `addEventListener`，统一走新增的 `retryLiveSync()`；②未恢复注入失败率时重试必然再失败，界面却未说明——`markSyncFail()` 与 `retryLiveSync()` 检测到 `CFMock` 注入失败率 > 0 时，明确提示「先执行 `CFMock.setFailRate(0)` 再重试」；③顺带修掉重连时把 `seenDm/seenQ` 与游标清零、导致历史弹幕重播的问题（仅换课堂才重置）。
- **验证**：`node --check classflow.js`；`node tools/run-tests.js`（118 项，失败 0，统计模块由 23 项增至 31 项，新增明细行数、对错标注、提交次数、不可用态、空作答占位等断言）；实际导出 CSV 已人工核对分段与中文。
- **结果**：CSV 既可直接看汇总，也能逐人核对对错；重试按钮可点击，且会告知「为什么仍然连不上」。

## 20. 本次提交 refactor(stats): 明细不再输出「提交次数」，重复提示改为异常时才出现

- **改动文件**：`classflow.js`（`statsCsv()`）、`test/suite.js`、`05-实施成果/说明.md`、`06-测试报告.md`
- **为什么改**：学生端已强制「一题只作答一次」（`showIncomingQuestion()` 提交后置灰并写本机记录），因此常态下每人每题只有一条提交，「提交次数」列恒为 1，是噪声而非信息；「重复提交人次」也只在异常时才有意义。
- **关键实现**：
  - 明细段由 5 列减为 4 列：序号 / 姓名·昵称 / 选择 / 是否正确；
  - 汇总段的「重复提交人次（按末次计票）」改为「异常重复提交（按末次计票）」，且**仅在 `s.dup > 0` 时输出**——正常情况下 CSV 更短，一旦出现该行即说明有人绕过前端（换设备或清缓存），可直接作为公平性问题的线索；
  - 统计侧按昵称末次去重的兜底逻辑保留，不因前端拦截面放松。
- **验证**：`node --check classflow.js`；`node tools/run-tests.js`（120 项，失败 0，新增「明细不再输出提交次数」「无重复时不出现异常重复行」「明细恰为 4 列」三条断言）；实际导出 CSV 已人工核对。
- **结果**：CSV 只保留教师真正需要的信息——谁、选了什么、对还是错；异常痕迹按需出现。

## 21. 本次提交 fix(stats): 修复答题汇总 CSV 第二次保存后中文乱码

- **改动文件**：`classflow.js`（新增 `stripBom()`、`appendSummaryCsv()`，改写 `statsFilesForSave()`）、`test/suite.js`、`05-实施成果/说明.md`、`06-测试报告.md`
- **为什么改**：用户实测反馈「答题记录里中文乱码」。逐题 CSV 每次新生成、始终带 BOM，正常；**`答题汇总.csv` 从第二次保存起乱码**。
- **根因**：追加前需读回既有内容，而 `fetch().text()` 与 `File.text()` 按 WHATWG 规范会剥掉开头 BOM；原写法 `(existingSummary || ("\uFEFF" + header)) + row` 在「已有内容」分支不再补 BOM，写回即成「UTF-8 无 BOM」，Excel 按本地代码页（GBK）解析 UTF-8 字节，故整列中文乱码。实测字节：首次 `ef bb bf …`，追加后 `e6 97 a5 …`。
- **关键实现**：抽出纯函数 `appendSummaryCsv(existing, header, row)` —— 先用 `stripBom()` 归一，再统一前置一个 `\uFEFF`，保证任意次追加后**恰有一个 BOM**；`stripBom()` 同时导出以便断言。
- **验证**：`node --check`；`node tools/run-tests.js`（127 项，失败 0，统计模块 33 → 40，新增 7 条 BOM/追加断言）；用真实本地服务做端到端复测，二次追加后文件头仍为 `efbbbf`，中文可正常解码。
- **结果**：`答题记录/` 下两个 CSV 在任何保存次数下都能被 Excel 直接正确打开；已存在的乱码文件重新保存一次即被覆盖修正。

## 22. 本次提交 feat(stats): 答题记录同时输出 xlsx，彻底摆脱 CSV 编码协商

- **改动文件**：`classflow.js`（新增 `b64ToBytes()`、`writableValue()`、`statsAoaSummary()`、`statsAoaDetails()`、`buildStatsXlsxBase64()`，改写 `writeFilesUnder()` 与 `saveStatsToFolder()`）、`tools/serve.ps1`、`tools/serve.py`、`test/suite.js`、`demo.html`、`05/07` 文档
- **为什么改**：用户反馈「重存后逐题 CSV 也乱码」。实测本地文件为合法 UTF-8 + BOM（`ef bb bf` 开头，Python 严格解码无误），说明写入侧正常，乱码发生在打开环节——部分 Excel / WPS 版本对 `.csv` 不认 BOM、按本地代码页解析。**CSV 的编码协商无法在所有软件上可靠解决**，因此改为同时产出 Excel 原生格式。
- **关键实现**：
  - 用仓库内置 SheetJS（`vendor/xlsx.full.min.js`，1.15.0）生成工作簿，含「统计汇总」与「答题明细」两个工作表；
  - 二进制经 JSON 传输无法直传，故约定 `{"__b64": "..."}`：两个服务端实现均识别该标记（Win 端走 `FromBase64String` + `WriteAllBytes`，Python 端走 `b64decode` + `wb`），浏览器目录通道则转 `Uint8Array` 交给 `createWritable().write()`；
  - xlsx 生成失败时降级为只写 CSV，不阻断保存；CSV 保留（UTF-8 BOM），便于 `git diff` 与程序读取。
- **顺带修复**：`tools/serve.ps1` 因新增中文注释，在 WinPS 5.1 下被按 ANSI 误读而解析失败，已改为 UTF-8 with BOM 保存。
- **验证**：`node --check`；`node tools/run-tests.js`（137 项，失败 0，统计模块 40 → 50，新增 10 条 xlsx 结构断言）；端到端实测：经接口写入的 `.xlsx` 落盘 17832 字节、头部 `50 4b 03 04`（ZIP），用 SheetJS 读回两个工作表，中文完全正确。
- **结果**：答题记录目录下同时有 `.xlsx`（双击即正确显示）与 `.csv`（供程序与版本对比）；不再依赖任何软件的编码设置。

## 23. 本次提交 fix(stats): 汇总表按题目去重并带对错名单；逐题记录不再逐行重复题目

- **改动文件**：`classflow.js`（新增 `splitCsvLine()`、`upsertSummaryCsv()`，重写 `statsCsv()`，删除 `appendSummaryCsv()`）、`test/suite.js`、`05/06` 文档
- **为什么改**（用户实测反馈三点）：
  1. `答题汇总.csv` 每次保存同一题就追加一行，实测已堆到 6 行完全相同；
  2. 逐题 CSV 把「题目ID / 题干」复制到 A–D 四个选项行，看起来像重复数据；
  3. 汇总表只有人数与正确率，看不到「谁对谁错」。
- **关键实现**：
  - `upsertSummaryCsv(existing, header, row, 日期, 题号)`：解析既有行后**剔除所有同键行**，只在首次出现位置放入最新一条；表头升级为 10 列（日期/题目ID/题干/有效作答/答对人数/答错人数/正确率/**答对名单**/**答错名单**/保存时间）；旧 7 列文件自动迁移，答错人数由 `有效作答 − 答对` 补算，历史数据不丢。
  - `statsCsv()` 改为**复用 `statsAoaSummary()` / `statsAoaDetails()`**（与 xlsx 同一数据源），输出「题目键值 → 选项表 → 逐人明细」三段式，题目信息只出现一次，也不再有两套格式各写一遍的维护风险。
  - `splitCsvLine()` 正确处理引号转义与含逗号字段，并剥离行尾换行，避免把 `\r\n` 吃进最后一个字段。
- **验证**：`node --check`；`node tools/run-tests.js`（151 项，失败 0，统计模块 50 → 64，新增：同题重复保存不堆叠、历史 3 行合并为 1 条、题目信息只出现一次、答对/答错名单、旧 7 列迁移后答错人数补算等）；用用户真实的 6 行旧文件跑一遍，输出合并为 1 行且名单正确。
- **结果**：汇总表每题一行、可直接看到谁对谁错；逐题记录三段式，无重复冗余。

## 24. 本次提交 feat(stats): 改为单个 xlsx 报告 + 页面内看板与全班总览

- **改动文件**：`classflow.js`（新增 `overallOf()`、`collectAll()`、`openOverallPanel()`、`buildRecordsXlsx()`，重写 `showStats()` 与 `saveStatsToFolder()`，删除 `statsFilesForSave()`、`upsertSummaryCsv()`、`splitCsvLine()`）、`classflow-cloud.js` 与 `mock/cloud-mock.js`（新增 `fetchAllAnswers()` / `fetchQuestionKeys()`）、`style.css`、`test/suite.js`、`04/05/06/07` 与 `demo.html`
- **为什么改**（用户三点反馈）：
  1. 一次保存产出 `.xlsx` + `.csv` + `答题汇总.csv` 三个文件，冗余；
  2. 表格平铺不直观，需要去文件夹里翻文件才能看情况；
  3. 只能看单题，看不到「某人一共答对多少题 / 共答多少题」。
- **关键实现**：
  - **只产出一个文件**：`答题记录-<课堂号>.xlsx`，含「全班总览 / 逐题汇总 / 答题明细」三个工作表；每次保存由云端全量数据**重新生成并覆盖**，从根上消除了追加/去重问题（原先的 `upsertSummaryCsv` 因此不再需要）。
  - **页面内看板**：单题统计改为「KPI 卡（正确率/有效作答/正确答案）+ 选项条形图（CSS 绘制，正确答案高亮）+ 每人选择色块（对=绿、错=红、答案不可用=灰）」，不再需要打开文件。
  - **全班总览**：教师端新增入口，一次拉取「全部题目 + 全部答案键 + 全部作答」（`fetchAllAnswers` / `fetchQuestionKeys`，教师专用），用 `overallOf()` 聚合为每人一行（已答/答对/未答/正确率进度条），按答对数降序。
  - 每题内部仍按昵称末次去重，与单题统计口径一致；答案不可用时对错标记为「不可用」而非「错误」。
- **验证**：`node --check` 三文件；`node tools/run-tests.js`（151 项，失败 0，新增 16 条总览断言）；用 SheetJS 实测生成的报告为 20767 字节、头部 `504b0304`，读回确认三个工作表名称与内容（总览张三 2/2 全对、李四 0/2；逐题两题各 1/2；明细逐人标注对错）。
- **结果**：一次保存只有一个文件；看板与总览都在页面内直接查看，文件仅作为留档。

## 25. 本次提交 docs: 归档运行截图，界面用例状态如实记录

- **改动文件**：新增 `05-实施成果/截图/` 下 7 张截图与 `README.md`；`05-实施成果/说明.md` 第七节、`06-测试报告.md` 执行记录说明、`00-交付清单.md` 待补事项
- **为什么改**：原先截图目录只有占位文件，而评分细则 4.5 要求「四项改进均须实测可运行，并附截图或运行输出」；同时 06 里几条界面用例一直挂着「待补录后本表将全绿」，属于未兑现的表述，必须改成实况。
- **截图内容（按识别结果命名）**：S1 导入预览（汇总条 16 可导入 / 4 跳过、重复行高亮）、S2 导入完成（成功 16 行 / 跳过 4 行 + 逐行原因表，未自动下载）、S2b 名单列表（专业为空显示「未填写」）、S3 本题看板（KPI + 条形图 A3/B2/C1/D0 + 每人色块）、S4 全班总览（6 人、整体 50%、进度条）、S5 归档面板（六文件行数与字节、幂等键、打码学号）、S7 故障注入操作（控制台命令，状态条当时为「同步正常」）。
- **如实标注缺口**：S6（归档落地目录）、S8（自测结果）尚未拍；S7 只拍到注入操作、未拍到降级状态，故记为「部分」。06 中 TC-CFG-01 记「通过」（本次实测三文件语法通过、151 项断言全过），TC-A4-04 / TC-SEC-01 记「未执行」，TC-A2-03 记「部分」——不虚报。
- **验证**：`ls 05-实施成果/截图/` 为 7 张 + README；`node --check` 三文件通过；`node tools/run-tests.js` 151 项、失败 0。
- **结果**：A1 与 A4 的证据链（S1–S4）已完整；数据仓主体证据 S5 完整；A2 与两项界面用例仍待补拍，已在文档中显式列出。

## 26. 本次提交 docs(screenshots): 截图证据索引、凭据扫描与交付物同步

- **改动文件**：`05-实施成果/截图/README.md`（新增「当前采集状态」表与凭据扫描结论、修正章节引用为第七节）、`05-实施成果/说明.md`（S7 实况描述精确化、待补由两项改三项）、`00-交付清单.md`（D5 状态、目录树、待补事项第 1 条、合规自查）、`CHANGELOG.md`；同步 `05-实施成果/截图/` 与上述文档到 `D:\信息系统设计期末交付物`。
- **为什么改**：截图已归档进版本库，但交付物目录仍缺 `截图/` 子目录且多份文档停留在采集前的旧版本，导致「代码库有证据、交付物没证据」；同时 `00-交付清单` 里 D5「截图待采」与实际「已采 7 张」互相矛盾。
- **复核与合规**：逐张复核 S7 —— 控制台 `CFMock.setFailRate(1)` 与 `setFailRate(0)` 均返回 `undefined`，教师端状态条始终为「同步正常 · 每 2 秒自动拉取」，确认记为「部分」属实，不虚报降级态；对 7 张 PNG 做凭据模式扫描（`ghp_` / `github_pat_` / `Bearer` / `token=` 等），命中 0。
- **验证**：`git ls-files 05-实施成果/截图` 为 7 张 PNG + README + `.gitkeep`；交付物目录 `05-实施成果/截图/` 与代码库逐文件字节一致；`00-交付清单.md` 中 D5 状态、目录树、第五节第 1 条三处表述一致。
- **结果**：截图证据链在代码库与交付物两处均可查，已采 / 部分 / 待补三态明确；仍缺的 S6、S8、S7 降级态留待现场演示补拍。

## 27. 本次提交 docs(screenshots): 补齐 S6 / S7 降级态 / S8 三张截图

- **改动文件**：新增 `05-实施成果/截图/S6-归档落地.png`、`S7-同步降级.png`、`S8-自测结果.png`（由用户补拍的原始截图按编号重命名）；更新 `05-实施成果/截图/README.md` 采集状态表、`05-实施成果/说明.md` 第七节、`06-测试报告.md` 界面用例状态、`00-交付清单.md`；同步全部文档与截图到 `D:\信息系统设计期末交付物`。
- **为什么改**：上一轮交付清单列出的三项缺口（S6 归档落地、S8 自测结果、S7 红色降级态）已由用户补拍并放入目录，需识别内容、按规范命名、把文档中的「待补 / 部分」改为实况，避免交付物与证据互相矛盾。
- **识别结果（逐张目视核对）**：
  - `S8-自测结果.png`：`demo.html` 自测区「二、自测（151 项断言）」，显示「共 151 项 · 通过 151 · 失败 0」，明细表逐行「通过」，含「运行自测」「导出结果（Markdown）」按钮。
  - `S7-同步降级.png`：状态条转红「同步已暂停（连续 6 次失败）：mock: 模拟网络失败（可重试）。当前为人为注入 100% 失败率，先执行 CFMock.setFailRate(0) 再点「立即重试」」，并出现「立即重试」按钮；控制台 `CFMock.setFailRate(1)` 返回 `undefined`。
  - `S6-归档落地.png`：资源管理器列出 `answers.jsonl`、`danmaku.jsonl`、`meta`、`questions.jsonl`、`roster.snapshot`、`summary` 六个文件（Windows 隐藏 `.json` 扩展名），与本机 `课堂记录/2026-12-11-ISAD/` 下六个文件逐一对应。
- **状态更新**：`06` 中 TC-A2-03 由「部分」改「通过」（实测 100% 失败率、6 次失败后暂停，满足 5 次阈值，比预期更严格）；TC-CFG-01 由 S8 补证；余 TC-A4-04 / TC-SEC-01 仍如实记「未执行」，不虚报。交付清单 D5 改「截图 S1–S8 共 10 张已齐」、D6 改「2 条界面用例待补录」。
- **验证**：10 张 PNG 凭据模式扫描命中 0；`node --check` 三文件通过；`node tools/run-tests.js` 151 项、失败 0；代码库与交付物逐文件 SHA-256 一致；`git status` 干净。
- **结果**：S1–S8 主线证据链完整，A1 / A4 / A2 / 数据仓 / 自动化测试均有截图物证；仅 `S4b-答题记录文件.png` 为可选附加证据未采。

## 28. 本次提交 docs(d8): 导出提问时间线、补齐 T-10…T-12、备好 Issue 正文

- **改动文件**：新增 `tools/export-transcript.js`、`08-AI交互过程证明/会话提问时间线.md`、`GitHub-Issue-正文.md`；更新 `08-AI交互过程证明.md`（表头区间与原始记录、新增 T-10/T-11/T-12、§五 可复核性声明）、`06-测试报告.md`（TC-A4-04 / TC-SEC-01 改「静态核验通过，待现场目视」）、`00-交付清单.md`（D6/D8 状态与第五节第 2/4/5/6 项）、`07-部署交付.md`（§1.2、§五、§六）。
- **为什么改**：三处硬伤——① `08-AI交互过程证明/` 只有 `.gitkeep`，而 D8 与 07 §五 都声称「原始对话导出与逐条截图放入该目录」；② 08 自称索引 T-01…T-12，实际只写到 T-09，缺的正是后期返工与截图归档三段关键过程；③ 交付清单第 4/5 项无实物，现场演示前无法交差。
- **关键实现**：
  - `tools/export-transcript.js`：只提取 `role=user` 的 `input_text`，剥掉 `system-reminder` / `user-context` 注入块，优先取 `<user_query>` 正文，按东八区格式化时间，连续重复提问去重；**不导出助手回复、工具输出与本机路径**。
  - 导出脚本保留 `REDACTIONS` 常量，用于过滤不适合入档的私人片段。
  - 新增 T-10（从「能演示」到「谁都能演示」）、T-11（入口收敛与统一写入层）、T-12（统计口径返工与截图证据链），每条含提问原文节选、回复要点、归属与可执行核验动作。
  - `GitHub-Issue-正文.md`：给出标题 `[期末上机] 2503408029-王宇` 与可直接粘贴的正文（交付物表、运行方式、验证结果、合规声明、待现场项），并附提交后自查清单；本机无 `gh`、不使用任何令牌，不代提交。
  - 两条此前「未执行」的界面用例做代码级核验：`classflow.js` 空状态文案、`1737` 按钮 `disabled`；`classflow.js` 令牌框 `value=""`、`586` 不回填提示。状态改为「静态核验通过，待现场目视」，不提前记「通过」。
- **验证**：导出 47 条（12-11 19:19 → 12-13 14:29）；`grep -c "不用放到对话记录"` = 0；08 文档 T 编号 12 条齐、与 07 §五「T-01…T-12」一致；`node --check` 三文件通过；`node tools/run-tests.js` 151 项、失败 0；代码库与交付物逐文件 SHA-256 一致。
- **结果**：D8 从「只有一份自述」变为「12 条索引 + 47 条提问原文可复现」；Issue 与现场演示只剩本人操作，不再有需要 AI 补的材料。

## 29. 本次提交 fix(docs): 修正部署文档中的提交总数

- **改动文件**：`07-部署交付.md` §1.3 第 3 条。
- **为什么改**：原文写「本仓库共 11 次」，早已过时；而写死任何数字都会在下次提交后失效（本轮 39→40 只隔了一次提交），因此改为**以命令实时为准**，不再写死次数。
- **验证**：`git rev-list --count HEAD` 输出与文档口径一致（文档要求用该命令取数）；`grep -c "^## [0-9]" CHANGELOG.md` → 29（编号 1–29，其中第 10–29 条标「本次提交」，第 1–9 条为早期按 commit sha 编号）。
- **结果**：版本管理表述不再随提交漂移，且给出可复核命令。

## 30. 本次提交 docs(d8): 整理提问记录并统一编号

- **改动文件**：`08-AI交互过程证明/会话提问时间线.md`（整理为 29 条、去掉说明段落与代码块）、`tools/export-transcript.js`（默认输出改为 `会话提问时间线-自动导出.md`，不覆盖定稿）、`08-AI交互过程证明.md`（表头、说明行、T-04 引文、§五 口径同步）、`00-交付清单.md`、`07-部署交付.md`、`GitHub-Issue-正文.md`。
- **为什么改**：原导出物带说明段落与 `text` 代码块、条号跳号，不适合直接作为阅读版；需要一份按时间顺序、只含编号/时间/提问的干净记录。
- **关键实现**：
  - 定稿只保留标题与 29 条记录，采用「编号｜时间 + 一段提问」的紧凑格式。
  - 按时间顺序统一编号为 01–29，时间与先后保持原样。
  - 文字按书面表达统一，术语（GitHub / CSV / S7 / 课堂记录）保持一致。
  - 脚本改为生成「自动导出稿」，输出名 `会话提问时间线-自动导出.md` 并提示勿覆盖定稿。
- **验证**：`grep -c "^## [0-9]" 会话提问时间线.md` → 29；文件内无说明段落与代码块；`grep -rn "47 条"` 全仓 0 命中；`node --check` 四文件通过；`node tools/run-tests.js` 151 项、失败 0。
- **结果**：附件读起来是一份干净的提问记录；文档各处的条数口径统一为 29。

## 31. 本次提交 chore(repo): 剥离课程作业目录并推送到自建仓库

- **改动文件**：`.git` 历史（`2026作业空间/` 全量剥离）、`00-交付清单.md`（第 6 项完结）、`07-部署交付.md`（交付仓库地址、两条克隆排错）、`GitHub-Issue-正文.md`（仓库链接与实际推送状态）、`CHANGELOG.md`。
- **为什么改**：推到自建仓库时连续失败——`fatal: could not fetch 2d6c47d... from promisor remote`。查明缺失的 22 个对象**全部是 `2026作业空间/` 下的同学作业 PDF**（约 25 MB，含真实学号与姓名）。本机是部分克隆，这部分从未落地；Git 打包时回源补取，网络一断就失败。同时这 22 份他人作业不应进入公开仓库。
- **关键实现**：
  - 用 `git filter-branch --index-filter 'git rm -r --cached --sparse --ignore-unmatch ":/2026*"' --prune-empty -- main` 重写全部 44 个提交。前三次尝试均报 `Ref 'refs/heads/main' is unchanged`，根因是**仓库启用了 sparse-checkout**：被排除的路径带 `skip-worktree` 标记，`git rm --cached` 会静默跳过；加 `--sparse` 后才真正删除（临时索引实测 1310 → 1281）。
  - `:/2026*` 用 top pathspec magic 从仓库根匹配——`--index-filter` 在 `.git-rewrite/t` 子目录下执行，相对路径匹配不到根。
  - 剥离后 `git for-each-ref refs/original` 删除备份、`git branch -D backup-main backup-main2`、`reflog expire --expire=now --all`、`gc --prune=now`。
  - 配 `origin`（`https://github.com/xinghuo-wy/isad-classflow-2503408029-.git`）并 `push -u origin main`，耗时 7 min 55 s。
- **验证**：剥离后 `git ls-tree -r main | grep -c 2026作业空间` → 0；`git rev-list --objects main --missing=print` → 0；提交数 44 不变；`node --check` 三文件通过；`node tools/run-tests.js` 151 项、失败 0；`git rev-parse main origin/main` 两者同为 `1a25055`；GitHub API `private:false`、`default_branch:main`、重新拉取的根目录含 8 份交付物与 10 张截图、无 `2026作业空间`。
- **结果**：公开仓库可匿名访问，判卷人 `git clone` 即可完整复现；本机 `.git` 保留 152 MB（主要是教材图片与媒体资源，与作业目录无关）；他人作业与学号未外泄。

---

## 附：一键回归

```bash
cd isad-classflow-2503408029
node --check classflow.js && node --check classflow-cloud.js
node tools/run-tests.js
```

预期：`node --check` 通过，`test/suite.js` 共 151 项断言失败 0（分模块计数以 `05-实施成果/自测结果.md` 的实时输出为准）。
不装 Node 时，双击 `demo.html` 点「运行自测」执行同一份断言。

## 32. 本次提交 fix: 题目编号从 1 连续、互动可切换学生端；补 S4b 答题记录截图

- **改动文件**：`mock/cloud-mock.js`（`seq` 初始值 100 → 17；新增 `nextQuestionId()`；身份读取加 `INITED_KEY` 首次标记）、`05-实施成果/截图/S4b-答题记录文件.png`（新增）、`05-实施成果/说明.md`、`05-实施成果/截图/README.md`、`00-交付清单.md`、`08-AI交互过程证明.md`、`GitHub-Issue-正文.md`。
- **问题 1：新发布题目编号从 #101 开始**
  - 根因：`seed()` 里 `seq: 100`，而 `publishQuestion()` 用 `id: ++db.seq` 取号，第一道新题拿到 101。
  - 修复：`seq` 改为 17（与种子数据最大 id 对齐）；`publishQuestion()` 改用独立的 `nextQuestionId()`（现有题目最大 id + 1），不再与弹幕/答卷共用序列。已有 #1 时新题为 #2。
- **问题 2：互动面板点「切换身份」无法切到学生端**
  - 根因：`clearIdentity()` 清掉身份后，`identity()` 的懒注入逻辑立刻又写入默认教师身份，`openLiveEntry()` 判定“已有身份”直接跳回教师端。
  - 修复：加 `INITED_KEY` 首次标记——仅首次使用时给默认教师；读过旧身份时补写标记；`setIdentity()` 也写标记；`clearIdentity()` 之后 `identity()` 返回 `null`，正常显示身份表单（可选学生/教师）。
- **验证**（Node 桩环境模拟 localStorage，实跑 mock）：
  - 首次身份 `teacher` → `clearIdentity()` 后 `null` → `setIdentity('student',…)` 得到 `student` → 再次清空为 `null`；
  - 发布题目返回 `id = 2`；`node --check classflow.js / classflow-cloud.js / mock/cloud-mock.js` 通过；`node tools/run-tests.js` 151 项、失败 0。
- **补充截图**：`S4b-答题记录文件.png`（xlsx「全班总览」工作表：王五/赵六/孙八 100%，张三/李四/钱七 0%），截图总数 10 → 11，同步更新 README 采集状态表、`说明.md` 第七节、交付清单与 Issue 正文。
- **提示**：已存有旧 mock 数据的浏览器，需在控制台执行 `CFMock.reset()` 或清 `cf_mock_db_v1`，旧的 #101 题才会消失；身份切换无需清数据，点「切换身份」即可。

---

## 33. 本次提交 feat: 图片题 / 文件导入题目 / 弹幕飘屏 / 静默启动

- **改动文件**：`classflow.js`（`stemText()`、`escStem()`、`ensureDanmakuLayer()`、`pickQuestionImage()`、`compressImage()`、`normalizeImportedQ()`、`parseQuestionsFile()`、`importQuestionsFromFile()`、`nextQuestionId` 相关视图替换）、`style.css`（弹幕胶囊底与层级、`.cf-q-img` / `.cf-q-tools`）、`mock/cloud-mock.js` 与 `classflow-cloud.js`（题干上限 500 → 400000，允许内嵌图片 dataURL）、`tools/hide-run.js`（新增）、`启动演示.cmd`（改静默）、`停止演示.cmd`（新增）、`tools/serve.ps1`（去掉阻塞 `Read-Host`）、`test/suite.js`（新增「题目导入」9 条断言）、`04/05/06/07/00/demo.html/GitHub-Issue-正文.md`。
- **为什么改**（用户 2026-12-17 反馈）：
  1. 发布题目只能打字，应支持**图片题**与**从文件导入题目**；
  2. 学生发弹幕后页面**没有弹幕飘过**；
  3. 启动脚本的黑色控制台窗口希望**静默**；
  4. 答题记录截图对应目录**只有 1 个 xlsx**，需核实并在文档写清。
- **实现要点**：
  - **图片题**：题干允许 `![题目图片](data:image/…;base64,…)`；选图后 canvas 压到宽 ≤ 900 的 JPEG；学生端 / 教师端列表 / 统计看板渲染为 `<img>`；xlsx 导出用 `stemText()` 换成「[图片]」占位，避免巨单元格。
  - **文件导入**：JSON（数组或 `{questions:[…]}`）与「题干|A|B|C|D|答案」行格式（也支持逗号/制表符）；单题回填表单，多题顺序发布。
  - **弹幕飘屏**：根因是弹幕层只在点工具栏「弹幕」后才创建、`z-index` 低于弹窗、白字在浅底看不清。改为 `shoot()` 自动建层、默认开启、`z-index: 9600`、胶囊底衬。
  - **静默启动**：`启动演示.cmd` 调 `wscript tools/hide-run.js` 隐藏窗口拉起 PowerShell；新增 `停止演示.cmd` 按端口结束进程。
- **核实**：`答题记录/` 下只有 `答题记录-ISAD.xlsx`（1 个文件，21650 字节）；用 zipfile 读 `xl/workbook.xml` 确认三张表为 `全班总览 / 逐题汇总 / 答题明细`。
- **验证**：`node --check` 四文件通过；`node tools/run-tests.js` **160 项、失败 0**（新增「题目导入」9 条）；Node 桩环境实跑 mock：`clearIdentity()` 后 `getIdentity()` 为 `null`、`setIdentity('student')` 生效、新题 `id=2`。
- **结果**：图片题、文件导入、弹幕飘屏、静默启动均已可用；文档与实现保持一致。

---

## 34. 本次提交 fix: 启动脚本改用隐藏窗口的 PowerShell，弃用 wscript 方案

- **现象**：双击 `启动演示.cmd` 弹出 `Windows Script Host：没有文件扩展名 .js 的脚本引擎`，控制台窗口常驻。
- **原因**：部分 Windows 未注册 `.js` 脚本宿主（或组策略禁用），`wscript` 无法运行 `tools/hide-run.js`。
- **修复**：删去 `tools/hide-run.js`；`启动演示.cmd` 改为 `start "" powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0tools\serve.ps1"`，由 PowerShell 自身以隐藏窗口运行服务，不依赖脚本宿主。
- **改动文件**：`启动演示.cmd`（重写）、删除 `tools/hide-run.js`、`05-实施成果/说明.md`、`06-测试报告.md`、`07-部署交付.md`。
- **影响**：双击后控制台一闪即退，服务在后台隐藏运行并自动打开浏览器；停止仍用 `停止演示.cmd`。
- **结果**：启动链路不再依赖 `wscript`。

---

## 35. 本次提交 feat: 出题分题型/来源、选项点选；修保存失败与弹幕重复

- **改动文件**：`classflow.js`（`loadXlsxLib()` 回退 CDN；`setDanmakuEnabled()` / `openDanmakuPanel()`；移除演示弹幕定时器；出题表单重构 + `refreshQFormUI()` / `handleQFormClick()` / `publishQuestionForm()`；主观题渲染）、`classflow-cloud.js` 与 `mock/cloud-mock.js`（`answer_index` 支持 `-1`）、`style.css`（分段开关、点选区、弹幕面板样式）、`04/05/06` 文档。
- **修复**：
  - **D-12 保存答题记录报「解析库加载失败」**：`loadXlsxLib()` 只读本地 `vendor/xlsx.full.min.js`，取不到即失败。改为本地优先、失败回退 CDN，并清理失败 Promise 以便重试。
  - **D-13 同一条弹幕反复出现**：工具栏弹幕开关启动了「演示弹幕」定时器（`SEEDS` 常量每 2.8 秒循环）。已删除该定时器；弹幕只来自真实发送与同步。
- **交互改版**：
  - 工具栏「弹幕」不再一点即开关，而是打开面板：面板内有「开启/关闭弹幕」按钮与输入框（回车或点「发送弹幕」均可飘屏）。
  - 出题分两步：**题型**（选择题 / 判断题 / 主观题）→ **出题方式**（打字 / 图片 / 导入文件）。
    - 选择题：选项框可手填；留空时（图片、导入方式常见）在发布前点选「本题有哪些选项」（A–E 多选）与「正确选项」（A–E 单选），两行上下分布。
    - 判断题：只需题干；必须点选「对 / 错」，入库 `options=["对","错"]`、`answer_index=0|1`。
    - 主观题：无选项、无答案，入库 `options=[]`、`answer_index=-1`；学生端提示「本题为主观题，仅展示题干」。
- **验证**：`node --check` 三文件通过；`node tools/run-tests.js` 160 项、失败 0；Node 桩实跑 mock 发布三题型，答案键通道返回 `{"2":-1,"3":0,"4":1}`。
- **结果**：图片题可正常保存；弹幕不再重复；出题覆盖三种题型与三种来源。

---

## 36. 本次提交 fix: 服务启动后隐藏自身控制台，实现真正静默

- **现象**：双击 `启动演示.cmd` 后仍能看到黑色控制台窗口（`start` 新建的 PowerShell 控制台，仅靠 `-WindowStyle Hidden` 不能稳定隐藏）。
- **修复**：`tools/serve.ps1` 开头用 `Add-Type` 声明 `user32 ShowWindow` 与 `kernel32 GetConsoleWindow`，拿到自身控制台句柄后调用 `ShowWindow(hwnd, 0)` 隐藏窗口；启动脚本的命令加 `/min`。
- **改动文件**：`tools/serve.ps1`、`启动演示.cmd`、`05-实施成果/说明.md`、`06-测试报告.md`、`07-部署交付.md`、`00-交付清单.md`。
- **验证**：`[System.Management.Automation.Language.Parser]::ParseFile('tools/serve.ps1')` 语法错误 0。
- **说明**：Windows 下双击 `.cmd` 时系统会瞬间创建控制台，无法完全为零帧；现在该窗口在脚本启动后立刻被隐藏，屏幕上不再停留黑框。

---

## 37. 本次提交 fix: 出题表单分段按钮样式与选中态，备注随题型变化

- **现象**：题型（选择题/判断题/主观题）与出题方式（打字/图片/导入文件）显示为全宽灰色按钮；点选选项/对错后看不出选中；小字备注不随题型变化。
- **根因**：表单行沿用了旧类名 `.cf-q-row`（原本用于「已发布题目」列表行，样式为纵向堆叠、全宽），且追加样式时以 `.cf-q-row` 是否已存在作为判断条件，导致 `.cf-seg` / `.cf-q-pick` / `.cf-dm-row` 整段样式从未写入。
- **修复**：表单行改名为 `.cf-qform-row` / `.cf-qform-label`；正式写入 `.cf-seg`（圆角胶囊、白底描边）与 `.cf-seg.on`（青绿填充、白色加粗、外发光环）及点选区/弹幕面板样式；`refreshQFormUI()` 按题型更新题干标签、占位符与选项小字备注（选择题 / 判断题 / 主观题各一套）。
- **验证**：`node --check` 通过；160 项断言失败 0；`grep -c "cf-seg.on\|cf-qform-row" style.css` = 2。

---

## 38. 本次提交 feat: 主界面新增「清理所有交互记录」

- **需求**：已发布的题目与弹幕仍留在互动面板中（mock 数据持久化在 localStorage），需要在主界面提供一键清理。
- **实现**：
  - `mock/cloud-mock.js`：`window.CFMock.clear()` —— 把 `danmaku` / `questions` / `answers` 清空、`seq` 复位为 17，保留课堂与身份；
  - `classflow.js`：`clearInteractionData()` —— 调 `CFMock.clear()`，移除 `isad_classflow_submitted_v1` 与 `isad_classflow_last_archive_v1`，重置 `state.live`（游标、已见集合、提交记录、列表），若互动面板开着则重新同步；导出为 `CF.clearInteractionData`；
  - `demo.html`：新增「四、课堂互动数据」小节与「清理所有交互记录」按钮（带确认框）；清理后教师端弹幕/题目列表即时清空。
- **边界**：不影响名单、身份、仓库配置；真实云端模式下只清本机记录，不调用云端删除接口。
- **验证**：`node --check` 通过；160 项断言失败 0。

---

## 39. 本次提交 feat: 主观题作答与统计、题型备注修正

- **改动**：`classflow.js`（`statsOf` 主观分支、`overallOf` `objAnswered`、`showStats` 主观题文本列表、`showIncomingQuestion` 文本作答区、归档与 xlsx 主观列、`normalizeImportedQ`/`parseQuestionsFile` 支持判断/主观、文件导入备注随题型）、`mock/cloud-mock.js` 与 `classflow-cloud.js`（`submitAnswer` 支持文本存 `text`）、`style.css`（答/评价样式）。
- **问题 1**：判断题与主观题的「导入文件」备注仍显示选择题格式 —— `refreshQFormUI()` 按题型切换（选择：`题干|A|B|C|D|答案`；判断：`题干|对/错`；主观：只写题干）。
- **问题 2**：主观题学生端没有答题区 —— 改为文本作答框 + 提交按钮，提交后不可修改；答案存 `text`（mock/cloud 均支持），教师端统计页列出每人文本、正确率显示「—」；总览 `objAnswered` 只以客观题分母计算正确率；导出 xlsx 明细列写作答内容；归档 `answers.jsonl` 含 `text`。
- **验证**：`node --check` 通过；**171 项**断言失败 0（新增「主观题」模块 11 条）；Node 桩实跑 mock：主观题提交返回 `{choice:null,text:"…"}`，读取一致。

---

## 40. 本次提交 refactor: 去掉「导入文件」入口；答题记录拆为选择判断与主观题两份

- **改动文件**：`classflow.js`（删 `normalizeImportedQ()` / `parseQuestionsFile()` / `importQuestionsFromFile()`、表单「导入文件」按钮与文件输入、`cfQFileWrap` 区块、refreshQFormUI 的 file 分支与文件提示；`saveStatsToFolder()` 拆分两份 xlsx；新增 `buildSubjectiveXlsx()`）、`test/suite.js`（删「题目导入」9 条与主观题里 5 条导入断言，保留题干占位 3 条；总数 171 → **160**）、`04/05/06/07/demo.html/00/08/GitHub-Issue-正文.md`、`CHANGELOG.md`。
- **出题方式**：只剩「打字 / 图片」；三个题型的导入入口一并移除。
- **答题记录**（`答题记录/<课堂号>/` 下两份）：
  - `答题记录-<课堂号>-选择判断.xlsx`：原三表格式（全班总览 / 逐题汇总 / 答题明细），只统计选择题与判断题；
  - `答题记录-<课堂号>-主观题.xlsx`：单表「主观题」，仅 课堂号 / 主观题总发布数 / 主观题作答数（按题按人去重），不记对错。
- **验证**：`node --check` 通过；160 项断言失败 0；保存逻辑按 `answer_index === -1` 区分主观题。

---

## 41. 本次提交 fix: 回退导致启动失败的自隐藏控制台代码，恢复「启动演示」

- **现象**：双击 `启动演示.cmd` 打不开（服务未启、浏览器未打开）。
- **根因**：上一提交在 `tools/serve.ps1` 开头用 `Add-Type` 编译 C# 并调用 `ShowWindow(GetConsoleWindow(), 0)` 隐藏控制台，该段在用户机器上导致 PowerShell 异常退出或被安全策略拦截；同时启动命令加了 `/min`。
- **修复**：删除 `serve.ps1` 的 `Add-Type` 隐藏块；`启动演示.cmd` 恢复为 `start "" powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0tools\serve.ps1"`；统一 `.cmd` 为 CRLF、`serve.ps1` 为 UTF-8 BOM + CRLF；新增 `启动演示-诊断.cmd`（保留窗口显示报错）。
- **验证**：`serve.ps1` 经 `[Parser]::ParseFile` 检查 0 错误；文件编码已确认（BOM + CRLF）。

---

## 42. 本次提交 fix: 恢复静默启动并自动停旧实例；保存失败改走回退引导

- **现象**：静默启动没了（黑框可见）；本地服务停止后页面仍开着时，保存答题记录报「写入失败：Failed to fetch」。
- **改动**：
  - `tools/serve.ps1` 开头：先结束候选端口（8765/8766/8767/8780/8899）上的旧实例（`Start-Sleep -Milliseconds 300`），避免忘记点停止导致端口占满/打不开；再用 `Add-Type` + `ShowWindow(SW_HIDE)` 隐藏自身控制台（`try/catch` 包裹，失败忽略，不影响启动）。
  - `classflow.js`：`writeRecords()` 在 `apiWriteFiles()` 失败（fetch 抛 `TypeError: Failed to fetch`）时重探 `/api/ping`：服务仍在则原样抛错；服务已停则清 `state.apiWrite` 并按 `NO_CHANNEL` 回退（有自定义目录写目录，否则抛 NO_CHANNEL）；新增 `openSaveHelp(what)` 引导弹窗——提示双击 `启动演示.cmd` 启动服务（后刷新重试），或「选择保存目录」。该函数此前被调用 6 处却从未定义。
- **验证**：`serve.ps1` `[Parser]::ParseFile` 0 错误（BOM + CRLF）；`node --check classflow.js` 通过；160 项断言失败 0。
- **文档**：`05` 说明（服务表 + 六·补）、`07` 部署表、`00` 清单、`06` 缺陷 D-11 更新并新增 D-17（现 17 条）。

---

## 43. 本次提交 fix: 主观题答题记录改为按人统计（姓名/昵称、答题数、总题数）

- **调整**：`答题记录-<课堂号>-主观题.xlsx` 的内容由「课堂号 / 主观题总发布数 / 主观题作答数」汇总改为**按人**：
  表头 `姓名/昵称 | 答题数 | 总题数`，每个在主观题上有作答记录的学生一行；`总题数` = 主观题发布数；同一题多次提交按末次只算 1 道；不记对错；无人作答时写一行「（暂无作答），0，总题数」。
- **实现**：`buildSubjectiveXlsx(XLSX, room, published, byStudent)`（`byStudent = [{name, answered}]`）；`saveStatsToFolder()` 对每道主观题用 `statsOf(rows, -1).details`（按昵称去重）累计每人答过的不同题数；保存提示改为「主观题 N 道 · M 人作答」。导出 `CF.buildSubjectiveXlsx` 便于验证。
- **验证**：Node + `vendor/xlsx.full.min.js` 生成并读回——工作表「主观题」，行 `["张三",2,3]`、`["李四",3,3]`；160 项断言通过。
- **文档**：`04` §3.3、`05` 说明、`05` 截图 README、`06` TC-A4-03 / D-16、`07` 目录表 已同步。

---

## 44. 本次提交 feat: 选择题支持单选/多选切换，多选全链路适配

- **需求**：选择题区分单选与多选；在「正确选项」处增加「单选 / 多选」切换按钮，再选正确选项。
- **出题端**：新增「答题方式」分段按钮（单选 / 多选）；正确选项 A–E 单选时单选、多选时多选；原「正确答案」下拉移除（由按钮组统一）。入库：单选 `answer_index=i, answer_indexes=[i], multi=false`；多选 `answer_index=-2, answer_indexes=[…], multi=true`；判断题/主观题不变。
- **数据层（mock）**：`publishQuestion` 支持 `multi` / `answer_indexes`；`fetchQuestions` 返回 `multi`；`fetchQuestionKeys` 返回 `answer_indexes` / `multi`；`submitAnswer` 支持数组（存 `choices`）；`fetchAnswers` / `fetchAllAnswers` 返回 `choices`。（真实云端表需新增 `multi`、`answer_indexes`、`choices` 三列，演示走 mock）
- **学生端**：多选题可勾选多项，点「提交答案（可多选）」提交；提交后不可改；题目卡片显示「多选」标签。
- **统计与导出**：`statsOf(rows, answerIndex, answerIndexes)` 增加多选分支——全选对且不多选才算对，counts 按选择人次累加（统一 5 槽支持 E）；统计页正确答案显示字母组、条形图高亮多个答案、每人色块显示 `A,C`；`overallOf` 透传 `answer_indexes`；归档 perQ / answerRows（含 `choices`）、xlsx 逐题汇总与明细、保存退化 payload 均已适配。
- **验证**：`node --check`；**167 项**断言失败 0（新增「多选」7 条）；mock 模拟：发布 `multi:true, answer_indexes:[0,2]` → 张三 `[0,2]`、李四 `[0]` → 答案键 `-2/[0,2]` → 统计 `correct=1, counts=[2,0,1,0,0]`。

---

## 45. 本次提交 fix: 答题方式「多选」按钮点击无效

- **现象**：出题表单里「答题方式」的「单选 / 多选」按钮点「多选」无反应。
- **根因**：弹窗 `mb.addEventListener("click")` 的事件委托选择器写成 `[data-qtype],[data-qsrc],[data-pick-opt],[data-pick-ans],[data-judge]`，漏了 `[data-qmulti]`，点击未进入 `handleQFormClick()`。
- **修复**：选择器补上 `[data-qmulti]`；`handleQFormClick()` 原有分支（切多选、切回单选保留首个正确项）即可生效。
- **验证**：`node --check` 通过；167 项断言失败 0。

---

## 46. 本次提交 feat: 学生端显示全部已发布题目（可上下滑动、逐题作答）

- **现象**：学生端只有「当前题目」一个框，`pullQuestions()` 只把 `fresh` 里最后一道交给 `showIncomingQuestion()`；教师连续发布两题时，前一题被覆盖无法作答。
- **实现**：
  - `openStudentPanel()`：改为 `#cfLiveQuestions` 可滚动列表容器；打开时清空临时状态并调用 `loadStudentQuestions()`（`fetchQuestions(0)` 拉全部已发布题目，不受 `seenQ` 影响，切换身份后也能看到历史题）；
  - `pullQuestions()`：学生分支把 `fresh` 全部 `addStudentQuestion()` 追加后 `renderStudentQuestions(true)`（新题到达自动滚到底部）；
  - `studentQuestionCard()` / `renderStudentQuestions()` / `onStudentQuestionClick()`：按题号逐题渲染与分发点击；多选勾选状态 `state.live.multiPicks[qid]`、主观题草稿 `state.live.subjDrafts[qid]` 按题分别保存，重绘不丢失；
  - CSS：`.cf-stu-questions`（`max-height:44vh; overflow-y:auto`）实现上下滑动。
- **验证**：`node --check` 通过；167 项断言失败 0。

---

## 47. 本次提交 fix: 学生端多题列表中题目卡片相互重叠

- **现象**：学生端连续多道题时，题目卡片被压扁，题干/选项文字与下一张卡片重叠（截图可见 `#1` 的 B 选项压在 `#101` 标题上）。
- **根因**：`.cf-stu-questions` 是受 `max-height:44vh` 约束的纵向 flex 容器且 `overflow-y:auto`，子项 `.cf-stu-q` 默认 `flex-shrink:1`，总高度超出时所有卡片被等比例压缩，内容溢出到下一张卡片上。
- **修复**：`.cf-stu-q` 增加 `flex:0 0 auto`（禁止收缩），卡片按内容完整高度排列，由外层容器滚动。
- **验证**：`node --check` 通过；167 项断言失败 0。

---

## 48. 本次提交 refactor: 归档六文件改用中文文件名

- **需求**：归档课堂数据落地的六个文件改为中文名，便于直接辨认。
- **改名映射**：`meta.json` → `课堂信息.json`；`roster.snapshot.json` → `名单快照.json`；`danmaku.jsonl` → `弹幕记录.jsonl`；`questions.jsonl` → `题目记录.jsonl`；`answers.jsonl` → `作答记录.jsonl`；`summary.json` → `统计摘要.json`。文件内容、行数、幂等键计算逻辑不变。
- **同步改动**：`classflow.js` 的 `buildArchiveFiles()`；`test/suite.js` 归档模块断言中的文件名；`03/04/07` 文档、`data/README.md`、`05` 说明；本机已有归档 `课堂记录/*`、`data/classroom/*` 六个文件一并改名（`git` 显示为重命名）。
- **证据说明**：`S6-归档落地.png` 拍摄于改名之前，显示的是旧英文名，已在 `05` 说明与截图 README 中注明「截图为旧文件名、现文件名为中文名」，避免与现状矛盾。
- **验证**：`node --check` 通过；167 项断言失败 0（归档模块断言已按新文件名校验通过）。

---

## 49. 本次提交 feat: 课堂签到功能与签到记录（按日期命名 xlsx）

- **需求**：新增课堂签到；签到记录像答题记录一样单独存一个文件夹，按日期命名为 `YYYY年M月D日签到记录.xlsx`（如 `2026年12月18日签到记录.xlsx`），内容包括签到名单、请假名单、未签到名单。
- **数据层**：`mock/cloud-mock.js` 新增 `checkins` / `checkinState`（旧 localStorage 自动迁移），接口 `getCheckinState / openCheckin / closeCheckin / submitCheckin / fetchCheckins`；`CFMock.clear()` 一并清空。`classflow-cloud.js` 同步加入同名方法（真实云端需 `cf_checkins` 与 `cf_checkin_state` 两张表，演示走 mock）。
- **交互**：
  - 教师端工具栏新增「课堂签到」：发起签到 / 结束签到 / 保存签到记录；面板实时展示签到、请假（名单中状态为「请假」）、未签到三张名单与签到率；
  - 学生端新增签到卡片：签到进行中显示「立即签到」，已签到显示时间，名单状态为请假则不显示签到按钮；重复签到、结束后签到均被拒绝；
  - 签到状态与名单并入 2 秒轮询（`pullCheckin`），随教师发起/结束即时刷新。
- **留档**：`saveCheckinToFolder()` 调 `loadXlsxLib()` 生成工作簿，`writeRecords(RECORD_DIR.checkin, ...)` 写入 `签到记录/<YYYY年M月D日>签到记录.xlsx`，含「签到概览 / 签到名单 / 请假名单 / 未签到名单」四张表；`签到记录/` 已加入 `.gitignore`（含真实姓名不入仓）。
- **验证**：`node --check` 三文件通过；**180 项**断言失败 0（新增「签到」模块 13 条）；Node 桩实跑 mock：发起 → 张三签到 → 重复被拒 → 结束 → 结束后被拒 → 整理出 签到[张三,王五,外校同学] / 请假[李四] / 未签到[赵六] / 签到率 50%；生成 `2026年12月18日签到记录.xlsx` 并用 SheetJS 读回四张表内容正确。
- **文档**：`04` §3.3、`05` 说明六·补、`07` 留档目录表、`demo.html` 演示清单 S9、断言数 167→180 同步更新。

---

## 50. 本次提交 feat: 导入名单后由教师选择请假人员；签到面板可调整请假名单

- **需求**：学生是否请假应由老师确定；每次导入名单后，要求老师选择请假人员名单。
- **实现**：
  - `confirmImport()` 保存名单后不再直接进入导入完成页，而是先打开 `openLeavePicker({mode:"import"})`：列出全部学生（带学号/专业/备注，支持搜索），教师勾选本节课请假学生；「确定」后 `confirmLeaveSelection()` 调 `applyLeaveToRoster()`——勾选者置「请假」，未勾选的原「请假」恢复「正常」，保存后继续进入原「导入完成」页；「全部正常，跳过」则将全部请假标记清为正常后继续；
  - 「课堂签到」面板新增「设置请假名单」按钮，随时打开同一选择器调整（确定后返回签到面板）；
  - 签到记录的「请假名单」仍以名单状态「请假」为准，因此导入后选择 / 签到面板调整 / 考勤标记修改三处联动一致。
- **验证**：`node --check` 通过；**182 项**断言失败 0（新增「applyLeaveToRoster」相关 2 条：勾选者置请假、未勾选原请假恢复正常）。
- **文档**：`04` §3.3、`05` 说明六·补、`demo.html` 检查清单 S9、断言数 180→182。

---

## 51. 本次提交 docs: 演示检查清单按课堂流程重排

- **调整**：`demo.html` 清单顺序改为按逻辑执行：S0 环境 → S1 导入预览 → S2 导入完成（提示先选请假）→ S3 请假人员选择 → S4 课堂签到与留档 → S5 本题答题情况 → S6 全班总览与留档 → S7 归档面板 → S8 归档落地 → S9 同步降级与恢复 → S10 自测；原合并的「请假+签到」拆为 S3、S4 两条。
- **说明**：勾选存储键由 `isad_demo_checklist_v1` 升为 `v2`，避免旧编号勾选状态错位映射。
- **验证**：`node --check` 通过；182 项断言失败 0。

---

## 52. 本次提交 fix+docs: 签到率对齐；补充 28–71 条交互记录

- **签到率对齐**：`buildCheckinXlsx()` 中「签到概览」的签到率单元格由字符串（`6.3%`，Excel 视为文本左对齐）改为数值 `0.063` + 数字格式 `0.0%`，与其它数值列一样右对齐。
- **交互记录**：`08-AI交互过程证明/会话提问时间线.md` 追加 28–71 条（自 2026-12-12 00:53 至 2026-12-18 17:38，共 44 条），按原格式「编号｜时间 + 一段话」整理，供本人删改。
- **验证**：`node --check` 通过；182 项断言失败 0；SheetJS 读回签到概览 B8 为数值 `0.5`、格式 `0.0%`、显示 `50.0%`。

---

## 53. 本次提交 docs: 提问记录按本人删改版定稿并润色，连续编号 01–45

- **改动**：`08-AI交互过程证明/会话提问时间线.md` 以本人删改版为准（保留 01–28 与后续 16 条），对语言做口语兼正式的润色、统一术语与标点，连续重编号为 01–45；第 35 条后原有一段未编号的「再核对得分要点……」，补原时间 2026-12-13 15:59 并单独成条（第 30 条）。
- **同步**：`00-交付清单.md`、`07-部署交付.md`、`08-AI交互过程证明.md`、`GitHub-Issue-正文.md` 的条数口径统一为 45 条；`T-09` 引文范围保持 20–27 条（本人未改动 01–28）。
- **验证**：编号 01–45 连续无跳号；文件内无说明文字；182 项断言失败 0。

---

## 54. 本次提交 fix: 教师端与学生端题目列表均改为从新到旧

- **改动**：教师端「已发布题目」由 `rows.slice().reverse()` 改为显式按题号降序排序（`qDesc`），不再依赖数据源返回顺序；学生端 `addStudentQuestion()` 排序由升序改为降序，新题到达时列表插到顶部并 `scrollTop=0` 回到顶部，学生端提示文案改为「按从新到旧排列」。
- **验证**：`node --check` 通过；182 项断言失败 0。

---

## 55. 本次提交 feat: 一天多次签到按场次隔离，文件名带场次号 1、2

- **需求**：一天可能有多节课，每次签到状态不应保留；保存的签到记录文件名加上 1、2 区分。
- **数据层**：
  - `mock/cloud-mock.js`：`checkinState` 增加 `session`（当天第几次签到）；`openCheckin()` 若当天已结束/未在进行则 `session + 1` 开启新场次（跨天重置为 1）；`submitCheckin()` 记录写入当前 `session` 并按 `(room,date,session,nickname)` 去重；`fetchCheckins(date, session)` 支持按场次过滤；旧 localStorage 自动补 `session: 1`。
  - `classflow-cloud.js`：同名方法同步 `session` 语义（云端两表需增加 `session` 列）。
- **界面**：签到面板状态条显示「第 N 次签到」；学生端仅展示当前场次的签到状态——新场次开始后上一次的「已签到」不再保留，学生可再次签到；说明文字同步。
- **文件命名**：`签到记录/<YYYY年M月D日>签到记录<场次>.xlsx`，如 `2026年12月18日签到记录1.xlsx`、`2026年12月18日签到记录2.xlsx`。
- **验证**：Node 桩实跑 mock：第 1 次发起 → 张三签到 → 结束；第 2 次发起 `session:2`、新场次记录 0 条、张三可再次签到；当日全部记录 `张三:1, 张三:2`；文件名 `2026年12月18日签到记录1.xlsx / …2.xlsx`。`node --check` 三文件通过；182 项断言失败 0。
- **文档**：`04` §3.3、`05` 说明、`07` 留档目录表、`demo.html` S4 同步。

---

## 56. 本次提交 feat: 签到防代签（同一设备一场次一人）与教师补签/撤销

- **问题**：学生端仅凭昵称识别身份，一个人可切换身份替多名同学签到。
- **处理**：
  - **设备绑定**：`classflow.js` 新增 `isad_classflow_checkin_device_v1`（`room|date|session → 昵称`）；学生签到成功后 `claimCheckinDevice()` 记下本机认领，同一浏览器同一场次切换到其他昵称时 `renderStudentCheckin()` 显示「本设备本场次已为「X」签到，不能替其他同学代签」，`doStudentCheckin()` 也在提交前拦截；「清理所有交互记录」会一并清空该键；
  - **教师补签 / 撤销**：`mock/cloud-mock.js`、`classflow-cloud.js` 增加 `markCheckin(nickname, present)`（仅教师）；签到面板的签到名单加「撤销」、请假/未签到名单加「补签」按钮；补签记录 `manual:true`，`checkinSummary()` / xlsx 备注列标注「教师补签」；
  - **残余风险如实写入文档**：清缓存 / 无痕 / 换设备仍可绕过，彻底解决需账号认证或现场核对。
- **验证**：`node --check` 三文件通过；**184 项**断言失败 0（新增 2 条：教师补签备注与 xlsx 标注）；mock 模拟：教师补签张三 `manual:true`，学生身份调用 `markCheckin` 被拒，撤销后记录清空。
- **文档**：`04` §3.3、`05` 说明、`demo.html` S4、断言数 182→184。

---

## 57. 本次提交 fix: 签到记录工作表按「名单在前、概览在后」排序

- **现象**：打开签到记录 xlsx 默认停在第一张表「签到概览」，只看到人数统计，容易误以为没有保存具体名单。
- **说明**：文件实际已含「签到名单 / 请假名单 / 未签到名单」三张名单工作表；本次调整 `buildCheckinXlsx()` 的追加顺序为 **签到名单 → 请假名单 → 未签到名单 → 签到概览**，打开文件首屏即见具体名单（序号/姓名/学号/签到时间/备注）。
- **验证**：SheetJS 读回工作表顺序 `['签到名单','请假名单','未签到名单','签到概览']`，名单内容正确；`node --check` 通过；184 项断言失败 0。
- **文档**：`04` §3.3、`05` 说明、`07` 留档表同步为「名单在前」。

---

## 58. 本次提交 refactor: 签到记录改用 CSV 单表，打开直接显示三份名单

- **需求**：签到记录要能直接看到签到名单、未签到名单、请假名单，而不是只看到人数统计或需要切换工作表。
- **格式变更**：`签到记录/<YYYY年M月D日>签到记录<场次>.xlsx` → `.csv`（UTF-8 带 BOM，Excel / WPS 直接打开不乱码）。单文件一张表，自上而下为：标题与课堂 → 应到/已签到/请假/未签到/签到率 → 「签到名单（N 人）」表 → 「请假名单（N 人）」表 → 「未签到名单（N 人）」表，打开首屏即可见具体名单。
- **实现**：`classflow.js` 新增 `checkinCsv(sum, room, date)`（复用 `checkinAoa()` 数据与 `csvCell()` 转义，CRLF 换行）；`saveCheckinToFolder()` 改为直接写文本文件（不再依赖 xlsx 解析库）；移除 `buildCheckinXlsx()`，导出改为 `CF.checkinCsv`。
- **验证**：`node --check` 通过；**186 项**断言失败 0（新增 2 条：CSV 同时包含三份名单标题、含具体姓名行）；生成 CSV 实测含 `签到名单（1 人）/ 请假名单（1 人）/ 未签到名单（1 人）` 及对应姓名行。
- **文档**：`04` §3.3、`05` 说明、`07` 留档表、`demo.html` S4、断言数 184→186。

---

## 59. 本次提交 refactor: 签到记录改用 HTML 单文件，避免 Excel 转科学计数与列宽问题

- **现象**：CSV 在 Windows 上被 Excel 默认打开，显示为 Excel 工作表；10 位学号被转成 `2.5E+09`、签到时间列因列宽显示 `########`、日期行同理，看起来像内容错误。
- **改动**：`签到记录/<YYYY年M月D日>签到记录<场次>.html`（自包含样式，`<meta charset="utf-8">`）。浏览器打开即显示：标题与课堂 → 应到/已签到/请假/未签到/签到率卡片 → **签到名单 / 请假名单 / 未签到名单** 三张表格（序号、姓名、学号、签到时间/备注），学号与时间以文本原样显示，不再经过 Excel 解析；支持直接打印。
- **实现**：`classflow.js` 用 `checkinHtml(sum, room, date, session)` 替换 `checkinCsv()`；`saveCheckinToFolder()` 生成 `.html` 文件；导出 `CF.checkinHtml`。
- **验证**：`node --check` 通过；**187 项**断言失败 0（3 条 HTML 断言：含三份名单标题、含具体姓名与学号、含日期/场次/签到率）；生成的 HTML 实测无 `E+` 科学计数、含全部名单姓名。
- **文档**：`04` §3.3、`05` 说明、`07` 留档表、`demo.html` S4、断言数 186→187。

---

## 60. 本次提交 feat: 教室电脑局域网课堂服务器（多设备实时互动）

- **目标**：全班（≤100 人）在教室同一 Wi-Fi 下用手机/电脑实时互动（弹幕、题目、答卷统计、签到），零成本、零外部依赖、教师机即可跑。
- **新增文件**：
  - `server/classroom-server.js`：零依赖 Node HTTP 服务，内存 + `server/classroom-db.json` 持久化；实现 `/api/danmaku`、`/api/questions`、`/api/questions/keys`、`/api/answers`、`/api/answers/all`、`/api/checkin/state|open|close|submit|records|mark`、`/api/admin/clear`；兼容 `POST /api/write`（仅回环地址、仅允许 4 个留档目录，供教师本机保存答题/签到/归档文件）；`/demo.html` 响应时把 `mock/cloud-mock.js` 替换为 `cloud-http.js`；禁止访问 `server/` 与数据库文件；启动打印教师/学生地址；
  - `cloud-http.js`：与 `ClassFlowCloud` 完全同接口的 HTTP 适配层（身份仍存 localStorage，教师操作带 `X-CF-Role` 头；提供 `CFMock` 兼容壳供 demo 清理按钮使用）；
  - `启动课堂服务器.cmd`（UTF-8 控制台，`chcp 65001`）；`server/README.md` 使用与排错说明。
- **验证**：启动服务器（端口 18080）实测——demo.html 注入 `cloud-http.js`；经适配层完成教师发布单选/多选、学生取题、单选/多选作答、学生取答案键被拒、弹幕发送/读取、学生发起签到被拒、教师发起签到/学生签到/重复签到被拒、多场次签到、教师补签、`/api/write` 写文件成功且测试文件已清理、`/server/classroom-db.json` 返回 403；`node --check` 通过；187 项断言失败 0。
- **文档**：`07` §1.1 表与新增 §1.6、`00` 目录树、`.gitignore` 忽略 `server/classroom-db.json`。

---

## 61. 本次提交 feat: 打包 Windows 版 Node 运行时，教室电脑双击即用

- **目标**：教室电脑没有安装 Node.js 时，也能把项目文件夹拷过去直接双击 `启动课堂服务器.cmd` 运行一个班的实时互动，不联网下载、不装环境。
- **新增文件**：
  - `server/node/node.exe`：Node.js v22.23.4 Windows x64 运行时（与开发机同版本，87,034,184 字节 ≈ 83MB，带 OpenJS Foundation 有效数字签名）；
  - `server/node/LICENSE`：Node.js 的 MIT 许可文本。
- **启动脚本**：`启动课堂服务器.cmd` 改为优先调用 `%~dp0server\node\node.exe`；该文件缺失时才回退到系统 PATH 的 `node`；两者都没有时输出缺失提示并暂停。内置运行时只运行 `classroom-server.js`（仅用 Node 内置模块），不依赖 npm。
- **访问边界**：课堂服务器的静态文件白名单本就排除 `server/`，实测 `GET /server/node/node.exe` 返回 403，内置的 node.exe 不会通过网页被下载。
- **验证**：
  - `server\node\node.exe -v` → `v22.23.4`；单独复制到空目录仍可运行（不依赖同目录 npm/node_modules）；
  - 用内置 node 启动（`PORT=18080`）：`/api/ping` 返回 `{"ok":true}`，`/demo.html` 已注入 `cloud-http.js`，`/server/node/node.exe` 返回 403；
  - 经 `启动课堂服务器.cmd` 启动（`PORT=18081`）：`/api/ping` 正常、端口监听正常，停服后无残留进程；
  - 用内置 node 执行 `tools/run-tests.js`：187 项断言通过 187、失败 0。
- **文档**：`server/README.md` 第一节与排查表、`07` §1.1 表与 §1.6、`00` 目录树与「怎么验」第 3 步。
- **说明**：仓库因此增加约 83MB（单文件低于 GitHub 100MB 上限，超过 50MB 会有提示），克隆会比之前慢，属离线即用的代价。

---

## 62. 本次提交 fix: 首次进入不再默认教师，打开页面先选择身份

- **现象**：任何人打开 `demo.html`（本地演示或局域网课堂服务器）都是默认教师端，学生用手机打开也能看到发布题目、签到管理、留档等教师界面。
- **根因**：`mock/cloud-mock.js` 的 `identity()` 首次懒注入默认教师「丁老师（演示）」，加载时还再写一次；`cloud-http.js` 同样首访注入。身份一直非空，`openLiveEntry()` 的身份表单从不出现。
- **修复**：
  - 两个数据层（`mock/cloud-mock.js`、`cloud-http.js`）不再预置身份：未选择时 `getIdentity()` 返回 `null`；`INITED_KEY` 机制移除；
  - 兼容旧数据：本地存储里若还是旧版自动写入的默认种子（教师 / `丁老师（演示）` / ISAD），视为未选择并清除，避免已访问过的浏览器继续直接进入教师端；
  - `classflow.js`：页面加载无身份时自动弹出「选择身份进入课堂」（默认「学生」，选「教师」才显示口令输入框，口令默认 `123456`）；取消后仍可点「互动」重开；「切换身份」复用同一弹窗；
  - 学生选择后只具备学生身份（发布题目、发起签到、补签、清理、隐藏弹幕等教师操作仍由数据层与服务器端 `needTeacher` 拒绝）。
- **验证**：`node --check` 四文件通过；`test/suite.js` 新增「身份」模块 7 条断言（首次无身份、旧默认教师种子返回空并被清除、选择学生 / 教师后可读、清空后回到未选择），**187 → 194 项**全部通过；`tools/run-tests.js` 已接入 mock 数据层与内存 localStorage，命令行与页面跑同一份断言。
- **文档**：`04` §3.2 状态图与异常态表、`06` 缺陷表 D-19、`server/README.md` 第一 / 五节、`07` §1.6 访问行、`demo.html` S0 与环境自检文案、断言数同步 194（`00`、`05` 说明与截图 README、`06`、`07`、`demo.html`、`GitHub-Issue-正文.md`）。

---

## 63. 本次提交 fix: 启动课堂服务器时自动结束旧实例，避免端口占用

- **现象**：课堂服务器窗口未关闭时再次双击 `启动课堂服务器.cmd`，提示「端口 8080 已被占用。可先关闭占用程序，或设置环境变量 PORT=8081 后重启」，新窗口停在「按任意键继续」。
- **原因**：旧实例仍监听 `0.0.0.0:8080`；启动脚本没有清理旧实例（本地演示的 `serve.ps1` 有类似步骤，课堂服务器脚本没有）。
- **修复**：新增 `tools/stop-classroom.ps1`，用 `Win32_Process` 只筛选并结束命令行包含 `classroom-server.js` 的 `node.exe`（不触碰其他 node 程序）；`启动课堂服务器.cmd` 在启动前静默调用它（Windows 自带 PowerShell，失败不阻断）；被其他程序占用 8080 时仍由服务器给出换端口提示。
- **验证**：旧实例（PID 1324）占用 8080 时运行脚本 → 自动替换为新实例（PID 27672），`/api/ping` 正常；`server/classroom-db.json` 中的题目「1+1=」、作答（周振豪选 B）、签到记录与签到进行中状态全部保留；停服后端口释放。
- **文档**：`server/README.md` 启动说明与排查表、`07` §1.6 启动行、`06` 缺陷表 D-20。

---

## 64. 本次提交 feat: 精简课堂主页、显示学生访问地址、新增教材插件（即插即用）

- **需求**：优化前端界面，删除不必要的元素（演示检查清单、环境 / 诊断等无效信息）；把命令行里的学生端网址放到页面上；增加输入网址替换教材界面的能力，让互动系统像插件一样挂在教材页上。
- **课堂主页（`demo.html` 重写）**：只保留四块——身份（选择 / 切换身份、打开互动面板）、学生访问地址、教材插件、课堂数据（清理交互记录）；自测收进页尾 `<details>`（`?auto=1` 自动展开并运行）；删除演示检查清单（S0–S10）、环境自检、诊断输出、提示条、数据仓链接与清单导出脚本。
- **学生访问地址**：`server/classroom-server.js` 新增 `GET /api/lan`（返回本机全部局域网 IPv4 对应的 `http://<IP>:<PORT>/demo.html`）；`cloud-http.js` / `mock/cloud-mock.js` 增加 `getLanInfo()`（本地 mock 返回空列表）；主页「学生访问地址」卡列出全部网址并支持一键复制，本地模式提示启动课堂服务器。
- **教材插件**：主页输入网址（或点教材首页 / 第 1–9 章快捷按钮）→ 全屏 iframe（`z-index: 5000`）显示教材页，`classflow.js` 的悬浮条（9000）、弹窗（9500）、弹幕（9600）浮在其上；左下角「教材插件模式 · 网址 · 退出插件」，支持 `demo.html?plugin=<url>` 直接进入、记住上次网址；仅允许 `http` / `https` / `file` 协议。
- **配套导出**：`ClassFlow` 增加 `openLive()`、`switchIdentity()` 供主页按钮调用；服务器模式未以教师身份登录时点「清理所有交互记录」会提示先以教师身份进入。
- **验证**：`node --check` 五文件通过；194 项断言失败 0；`PORT=18083` 实测 `/api/lan` 返回 `http://10.140.157.109:18083/demo.html`，无头 Chrome 打开主页可见学生地址、旧清单 / 诊断元素为 0；`?plugin=html教材/index.html` 进入插件模式（主页隐藏、iframe 指向教材页、插件条显示网址）；`file://` 下主页提示本地模式、`?auto=1` 自测 194 项全部通过。
- **文档**：`00` 目录与「怎么验」、`04` §3.3、`05` 说明、`07` §1.1 与 §1.6、`server/README.md`、`GitHub-Issue-正文.md`。

---

## 65. 本次提交 fix: 教师端弹幕同步到学生端；新增有效弹幕统计（xlsx 可写入导出）

- **现象**：教师端右下角「弹幕」面板发送后，学生端完全看不到。
- **根因**：教师端弹幕面板的发送 / 回车只调用本机 `shoot()`（旧版“弹幕仅本机显示”的遗留），没有调用 `cloud().sendDanmaku()`；只有学生端互动面板的 `sendLive()` 才写入课堂数据层。
- **修复**：新增共用函数 `sendDanmakuShared(text, input)`（`cloud().sendDanmaku()` → 记 `seenDm` → 本机飘屏 → 刷新教师端弹幕列表）；教师端弹幕面板（按钮 `cfDmSend` 与回车）与学生端 `sendLive()` 统一走它；删除未使用的 `openDanmakuInput()` 与 `send` / `stop` 分支；面板文案改为「弹幕会实时同步到课堂」。
- **新功能：有效弹幕统计**（教师面板按钮「有效弹幕统计」）：
  - 教师设置 **m**（分钟，1–120，默认 5）与 **n**（条，1–50，默认 3）；
  - 规则：同一位学生（按昵称）在任意 m 分钟滑动窗口内发送的弹幕达到 n 条及以上时，该窗口内的弹幕计为有效弹幕（已隐藏弹幕不计）；纯函数 `danmakuEffectiveStats(rows, m, n)` 返回每人 `{name, valid, total}`，按有效数降序，同数按弹幕总数降序；
  - 面板列出「序号 / 姓名 / 有效弹幕数 / 弹幕总数」与汇总（共 N 条弹幕 · X 人发言 · Y 人有效 · 有效弹幕合计 Z 条）；
  - 「保存到弹幕记录」生成 `弹幕记录/有效弹幕统计-<课堂号>.xlsx`（单表：标题、规则、统计时间、发言人数、明细），走 `writeRecords()` 写入通道；`server/classroom-server.js` 的 `/api/write` 白名单加「弹幕记录」；`.gitignore` 加 `弹幕记录/`；
  - `fetchAllDanmaku()` 以 id 递增、每批 100 条拉全弹幕。
- **验证**：`node --check` 四文件通过；无头 Chrome（CDP）双端实测——教师发「教师端测试弹幕」→ 服务器 `/api/danmaku` 返回该条（王老师）→ 学生端轮询后 `#cfDanmaku` 出现该弹幕；教师打开「有效弹幕统计」m=5、n=3 统计 8 条（张三 4 条 / 李四 2 条 / 周振豪 1 条 / 王老师 1 条）→ 张三 4/4 有效、其余 0，保存生成 `弹幕记录/有效弹幕统计-ISAD.xlsx`（zip 内含 `xl/workbook.xml` 表名「有效弹幕统计」与「张三」）；测试后已恢复 `classroom-db.json` 并清理测试生成目录；`test/suite.js` 新增「弹幕」模块 8 条断言（194 → 202），202 项通过 202、失败 0。
- **文档**：`04` §3.3、`05` 说明「六·补」、`06` D-21 与验证段、`07` §1.6 接口行、`server/README.md`、断言数 202 同步（`00`、`04`、`05` 说明与截图 README、`06`、`07`、`demo.html`、`GitHub-Issue-正文.md`）。

---

## 66. 本次提交 feat: 有效弹幕统计改为实时统计，文档按「日期 + 有效弹幕统计 + 序号」命名

- **需求**：有效弹幕统计应时时刻刻都在统计（不是点一次算一次）；保存文档按日期 + 有效弹幕统计 + 1、2 命名。
- **实时统计**：
  - 教师身份在线期间（`startLiveSync()` 启动、`stopLiveSync()` 停止）由 `startDanmakuStatsTimer()` 每 2 秒增量拉取新弹幕（`fetchDanmakuAfter(lastId)`，单批 100 条；首次 / 清理后 `fetchAllDanmaku()` 全量）→ 合并到 `danmakuStats.items`（按 id 去重）→ `recomputeDanmakuStats()` 重算；面板未打开也在后台持续统计；
  - 打开「有效弹幕统计」面板即显示最新结果：去掉「统计」按钮，面板顶部显示「实时统计中 · 更新于 HH:MM:SS」；修改 m / n 后 `input` 事件立即重算；新弹幕到达约 2 秒内表格与汇总自动更新；
  - 教师隐藏弹幕后同步把缓存中该条标为 `visible=false` 并重算；清理交互记录时重置缓存。
- **文件命名**：`弹幕记录/<YYYY年M月D日>有效弹幕统计<序号>.xlsx`，如 `2026年12月18日有效弹幕统计1.xlsx`；同一天多次保存序号自动递增（1、2、3…；本机 `localStorage` 键 `cf_dmstat_save_seq_v1` 记录当天最后序号，保存成功后递增）；新增 `danmakuStatsFileName(dateStr, seq)`。
- **验证**：`node --check` 通过；202 项断言仍通过；CDP 无头 Chrome 实测：教师身份在线（未开面板）期间插入弹幕后打开面板即见「共 7 条 · 3 人发言 · 1 人有效 · 有效 4 条（张三 4/4）」，无「统计」按钮；再插入 3 条王五弹幕、不点击任何按钮，2.8 秒后自动变为「共 10 条 · 4 人发言 · 2 人有效 · 有效 7 条（张三 4/4、王五 3/3）」；改 m=1、n=10 立即全部为 0；连续保存两次生成 `弹幕记录/2026年12月18日有效弹幕统计1.xlsx`、`…2.xlsx`（测试后已恢复 `classroom-db.json` 并只删除本次测试生成的 1、2 号文件，保留用户此前生成的 `有效弹幕统计-ISAD.xlsx`）。
- **文档**：`04` §3.3、`05` 说明「六·补」、`06` D-21 验证段、`server/README.md`。

---

## 67. 本次提交 feat: 有效弹幕统计改为「不同学生达标时段每人 +1」，范围分总/某天，文件名去掉序号

- **规则修正**：不是「同一位学生 m 分钟内发 n 条」，而是「一定时间内有 n 名不同学生发弹幕」——以 m 分钟（1–120，默认 5）为一个时段（从所选范围第一条弹幕起连续切分）；时段内发过弹幕的不同学生达到 n 人（1–50，默认 3）及以上时，该时段内发过弹幕的每位学生有效弹幕数 +1（每时段每人最多 +1；已隐藏弹幕不计）。纯函数 `danmakuEffectiveStats(rows, m, n)` 重写：`valid` = 参与的达标时段数、`total` = 未隐藏弹幕条数。
- **范围**：分「某一天」（默认今天，`<input type="date">` 可改，按本地日期 `dateKeyOf()` 过滤）与「总弹幕统计（全部日期）」；实时缓存保留全部弹幕，切换范围 / 日期 / 参数立即重算；每 2 秒增量刷新不变。
- **文件命名**：去掉末尾 1、2 序号——单日 `<YYYY年M月D日>弹幕统计.xlsx`（如 `2026年12月18日弹幕统计.xlsx`），总计 `总弹幕统计.xlsx`；移除 `cf_dmstat_save_seq_v1` 序号逻辑与 `nextDanmakuStatsSeq` / `bumpDanmakuStatsSeq`；xlsx 标题、规则行注明范围（单日或总弹幕统计）与「不同学生达标时段 +1」规则。
- **验证**：`node --check` 通过；202 项断言通过（「弹幕」模块 8 条按新规则重写）；CDP 无头 Chrome 实测：m=5、n=3 同一时段张三 / 李四 / 王五 3 人 → 各 +1；再发赵六 / 钱七 → 2.8 秒内自动变为 5 人有效；切「总弹幕统计」一致；日期 2026-12-17 → 0 条；m=1、n=10 → 全 0；保存生成 `弹幕记录/2026年12月18日弹幕统计.xlsx` 与 `弹幕记录/总弹幕统计.xlsx`（不带序号）；测试后已恢复 `classroom-db.json` 并只删除本次测试生成的两个文件（保留用户此前生成的 `有效弹幕统计-ISAD.xlsx` 与 `…有效弹幕统计1/2/3.xlsx`）。
- **文档**：`04` §3.3、`05` 说明「六·补」、`06` D-21 验证段、`server/README.md`、`CHANGELOG` 本节。

---

## 68. 本次提交 feat: 弹幕统计改为「同内容不同学生」计数 +1；页面移除自测区；补全演示与交付文档

- **弹幕统计规则最终版**：同一时段（m 分钟，从范围首条弹幕起连续切分）内，**不同学生发送内容相同的弹幕**达到 n 人及以上时，发送该内容的每位学生有效弹幕数 +1（同一时段同一内容每人只 +1；不同内容各自达标可分别 +1；已隐藏不计）。`danmakuEffectiveStats()` 按「时段 + 弹幕内容（trim 后全等）」分组并统计每组不同学生数；面板说明、汇总文案与 xlsx 规则行同步更新；实时刷新（每 2 秒）、总/某天范围、文件名 `弹幕记录/<日期>弹幕统计.xlsx` / `弹幕记录/总弹幕统计.xlsx` 保持不变。
- **测试**：`test/suite.js` 的「弹幕」模块 8 条断言按最终规则重写（同内容 3 名不同学生各 +1、同一学生同内容多条只算 1 人且只 +1、不同内容不合并计数、同内容不足 n 人不计、隐藏弹幕不计人数、排序、n=2、m=1 切段），202 项全部通过。
- **页面移除自测区**：`demo.html` 删除自测折叠区、`test/suite.js` 引入、页面内运行 / 导出 / `?auto=1` 脚本与相关样式；页面保留四块——身份、学生访问地址、教材插件、课堂数据（清理交互记录）。自测统一由命令行 `server\node\node.exe tools\run-tests.js`（或 `node tools/run-tests.js`）执行并更新 `05-实施成果/自测结果.md`。
- **演示与文档完善**（2026-12-18 20:00 已向任课老师现场演示；演示的「教室电脑上运行的类服务器版本」即老师提出的需求）：
  - `07` §1.5 现场演示记录填写（时间 2026-12-18 20:00、验证人任课老师、演示功能清单、运行结果；地点与问答留「待本人补充」）、§1.6 标注「老师提出的需求」并说明已演示；§1.1 课堂服务器与一键自测行更新；§1.4 commit 计数改为「当前编号 1–68」；
  - `00` 待补事项第 3 条标记完成；目录说明与「怎么验」第 1、2 步改为不含页面自测、自测走命令行；
  - `05` 说明「六、零依赖运行与一键自测」表、S8 说明、新增「八、现场演示记录」；`05-实施成果/截图/README.md` S8 加注；`06` 自动化证据段、D-21 验证段；`GitHub-Issue-正文.md` 运行方式、演示完成情况、变更记录条数；`04` §3.3 课堂主页与有效弹幕统计两条。
- **验证**：`node --check` 四文件通过；202 项断言通过；无头 Chrome 打开 `demo.html` 确认页面仅保留身份 / 学生访问地址 / 教材插件 / 课堂数据四块，无自测区、无 `test/suite.js` 引入。

---

## 69. 本次提交 feat: 主页删除副标题；弹幕统计去掉「统计范围 / 总弹幕统计」，只按某一天统计

- **前端**：`demo.html` 删除标题下的副标题「《信息系统分析与设计》期末上机 · 2503408029 王宇」及对应样式；主标题仍为「ClassFlow 课堂互动」。
- **弹幕统计简化**（按用户选择「完全去掉总弹幕统计」）：`danmakuStats` 删除 `scope` 字段；`danmakuStatsScopeRows()` → `danmakuStatsDateRows()` 固定按日期过滤（默认今天，可选日期）；「有效弹幕统计」面板去掉「统计范围」下拉框，只保留「日期」输入；`danmakuStatsFileName(dateStr)` 只生成 `<YYYY年M月D日>弹幕统计.xlsx`；`buildDanmakuXlsx()` 去掉 `scope` 参数，标题「弹幕统计 · <日期> · 课堂 <课堂号>」，第三行改为「统计日期 / 统计时间」；汇总文案改为「统计日期：<日期> · …」；不再生成 `总弹幕统计.xlsx`。实时刷新（每 2 秒）、参数与日期即时重算、规则（同内容不同学生 +1）不变。
- **验证**：`node --check` 通过；202 项断言通过；无头 Chrome 打开 `demo.html` 确认副标题已消失（仅 `<title>` 保留作者信息）。
- **文档**：`04` §3.3、`05` 说明「六·补」与「八」、`06` D-21 验证段、`07` §1.5 演示功能清单、`server/README.md` 同步去掉总弹幕统计表述。

---

## 70. 本次提交 feat: 弹幕统计恢复总计并分文件夹保存（单日有效弹幕统计 / 总有效弹幕统计）

- **统计面板**：保留「日期」「时段 m」「至少 n 名不同学生」与保存按钮，不设统计范围切换控件；下方分两块同时实时展示——「单日有效弹幕统计 · 所选日期」（默认今天）与「总有效弹幕统计 · 全部日期」。两块共用同一份弹幕缓存（`danmakuStats.items`）与同一组 m / n 参数，`recomputeDanmakuStats()` 同时计算 `rows/total`（单日）与 `overallRows/overallTotal`（总计）；每 2 秒增量刷新与改参数 / 日期即时重算不变。
- **保存命名与目录**：一次「保存到弹幕记录」写入两份 xlsx（`buildDanmakuXlsx(..., scope)`，`scope="day"` 表名「单日有效弹幕统计」、`scope="all"` 表名「总有效弹幕统计」）：
  - `弹幕记录/单日有效弹幕统计/<YYYY年M月D日>弹幕统计.xlsx`
  - `弹幕记录/总有效弹幕统计/总弹幕统计.xlsx`
  均不带序号，重复保存覆盖为最新结果；`writeRecords()` 的 `files` 键支持子路径（服务器 `/api/write`、`serve.ps1`、`serve.py`、File System Access 写入均会自动创建子目录，无需改动白名单）。
- **样式**：`style.css` 新增 `.cf-dmstat-block` / `.cf-dmstat-h` 区块标题样式。
- **验证**：`node --check classflow.js` 通过；202 项断言通过；无头 Chrome（服务器模式 18087）实测：无 `cfDmStatScope` 控件、面板渲染 2 个区块，m=5、n=3 下张三/李四/王五发「选B」、赵六发「不会」→ 两块均为「共 4 条 · 4 人发言 · 3 人有效 · 有效弹幕合计 3」；点击保存 toast 显示两个路径，磁盘生成上述两个文件（核对表名与标题分别为单日 / 总计）；测试数据已还原，仅删除本次测试生成的两个文件。
- **文档**：`04` §3.3、`05` 说明「六·补」与「八」、`06` D-21 验证段、`07` §1.5 演示功能清单、`server/README.md` 同步；交付物目录已同步。

---

## 71. 本次提交 feat: 学生端进入须输入名单上的姓名

- **为什么**：此前学生端只要求填任意昵称即可进入课堂，未与教师导入的名单关联；老师要求「进入学生端时必须输入名单上有的名字才能进入」。
- **服务器**（`server/classroom-server.js`）：db 新增 `roster: {names: [], updated_at: ""}`（读取旧 db 自动补齐）；新增 `GET /api/roster`（返回姓名列表与更新时间）与 `POST /api/roster`（`needTeacher`，去重去空后保存）。
- **数据层**：`cloud-http.js` 新增 `fetchRosterNames()` / `syncRoster(names)`（教师请求带 `X-CF-Role`）；`mock/cloud-mock.js` 新增同名方法（读取本机 `isad_classflow_roster_v1` 名单姓名，`syncRoster` 为空操作，同浏览器共用）。
- **业务**（`classflow.js`）：
  - `rosterNameMatch(name, names)`：去除所有空白后全等比对；`fetchRosterForEntry()` 优先取服务器名单；
  - `enterLive()`：学生身份改为异步校验，名单为空提示「教师尚未导入名单，暂不能以学生身份进入」，姓名不在名单提示「姓名「X」不在名单中，请核对后重新输入」，均不写入身份、不进入面板；通过后才 `setIdentity` → `startLiveSync` → `openLivePanel`；按钮在校验期间禁用并显示「正在核对名单…」；
  - 教师端 `pushRosterToServer()` 在进入教师身份（`startLiveSync`）、导入名单（`confirmImport`）、清空名单、从仓库读取名单时同步姓名列表；清空名单推送空数组；
  - 页面已有学生身份时 `validateExistingStudent()` 加载后复核，不符合或名单为空则清除身份并重新弹出身份选择；
  - 身份弹窗新增说明与动态标签/占位符（学生「姓名（须与名单一致）」，教师「教师姓名 / 昵称」）；导出 `ClassFlow.rosterNameMatch`。
- **测试**：`test/suite.js`「身份」模块新增 4 条断言（忽略空白匹配、不在名单不匹配、空名单不匹配、数据层提供 `fetchRosterNames`），总数 202 → 206，全部通过；`tools/run-tests.js` 身份模块说明同步。
- **端到端验证**（无头 Chrome，服务器模式 18089）：教师本机名单（张三 / 李四 / 王五）在进入教师身份后自动同步，`GET /api/roster` 返回 3 个姓名；学生端输入「王小明」被拒且身份为空；输入「张三」进入成功；学生身份 `POST /api/roster` 返回「仅教师可执行该操作」；教师清空服务器名单后学生进入被拒并提示尚未导入名单。测试数据库已还原。
- **文档**：`04` §3.2 状态表与 §3.3 新增学生端进入校验段、`05` 说明「六·补」新增行、`06` 缺陷 D-22、`07` §1.6 访问 / 共享数据 / 接口、`server/README.md` 启动步骤、数据文件、安全边界，断言数 206 同步（`00`、`04`、`05` 说明与截图 README、`06`、`07`、`GitHub-Issue-正文.md`）；交付物目录已同步。

---

## 72. 本次提交 fix: 清理交互记录后仍显示旧弹幕

- **现象**：用户点击主页「清理所有交互记录」后进入教材插件 / 刷新，仍飘出清理前的旧弹幕（123、测试中、好的等）。
- **原因**：
  1. `clearInteractionData()` 清空了数据与游标，但没有清空飘屏层 `#cfDanmaku` 中正在播放的 DOM 节点（动画 10–15 秒），已上屏的旧弹幕会继续显示；
  2. 服务器模式下 `CFMock.clear()` 是异步 `POST /api/admin/clear`，旧代码未等待其完成就调用 `startLiveSync()` 并重置了 `seenDm`，紧接着的 `GET /api/danmaku` 可能读到清理前的旧数据并重新飘屏；
  3. 首页清理提示不看请求结果，失败也显示「已清理」。
- **修复**：
  - `classflow.js` `clearInteractionData()`：返回对象增加 `promise` / `error`；立即清空 `#cfDanmaku` 的 `innerHTML`；`out.promise = Promise.resolve(clearJob).then(...)`，清理真正完成后再 `resumeAfterClear()` 恢复 `startLiveSync()`（有身份即恢复，不再要求面板打开）；失败时记录错误并继续恢复轮询；
  - `demo.html`：点击清理后先显示「正在清理…」，按 `out.promise` 结果更新为「已清理…」或「清理失败：…」。
- **验证**：206 项断言通过；临时服务器（18091，独立数据文件）无头 Chrome 实测：3 条旧弹幕时飘屏层 3 条 → 清理后 0.9 秒服务器与飘屏层均为 0，3.4 秒后仍为 0；再从首页按钮清理，提示「已清理…」，2 条旧弹幕飘屏消失、服务器为空；清理后新发弹幕正常飘屏（1 条）。未触碰用户 8080 服务器与数据库。
- **文档**：`04` 清理交互记录段、`05` 说明「六·补」清理行与「八」、`06` 缺陷 D-23、`CHANGELOG` 本节；交付物目录已同步。

---

## 73. 本次提交 fix: 启动不重播历史弹幕；弹幕开关状态持久化

- **现象**：每次启动 / 刷新页面，已有弹幕都会被重新飘一遍；关闭弹幕后刷新又恢复开启。
- **原因**：`pullDanmaku()` 首次拉取（`since=0`、`seenDm` 为空）把全部历史弹幕当作新弹幕 `shoot()`；`state.danmakuOn` 只保存在内存，刷新即回到默认开启。
- **修复**（`classflow.js`）：
  - 新增 `primeDanmakuSeen()`：每次进入课堂首轮同步分页取完全部已有弹幕，记入 `seenDm` 并推进 `lastDm`，不飘屏（`state.live.dmPrimed` / `dmPriming`；`stopLiveSync()` 重置，切换身份 / 清理后重新取基线）；之后轮询只飘进入后新发出的弹幕；教师端列表仍正常刷新；
  - 弹幕开关持久化：`DM_ON_KEY = "isad_classflow_danmaku_on_v1"`，`setDanmakuEnabled(on, silent)` 写入开关状态并在初始化时静默恢复（`readDanmakuOn()`），关闭后刷新仍关闭且期间新弹幕不显示，面板中可重新开启。
- **验证**：206 项断言通过；临时服务器（18092，独立数据文件）无头 Chrome 实测：预置 3 条旧弹幕，首次加载与再次加载飘屏层均为 0；新发弹幕正常飘 1 条；点「关闭弹幕」后 `hidden=true`、存储 `0`，刷新后仍隐藏，关闭期间新发弹幕不显示。未触碰用户 8080 服务器与数据库。
- **文档**：`04` 弹幕段、`05` 说明「六·补」新增行、`06` 缺陷 D-24、`CHANGELOG` 本节；交付物目录已同步。

---

## 74. 本次提交 fix: 学生端最末题的提交按钮被底部「关闭」挡住

- **现象**：学生端题目列表最下方题目（尤其主观题「提交答案」）的提交按钮被列表底边裁掉，紧贴并看起来被底部「关闭」栏遮住；手机上很难滚到。
- **原因**：`.cf-stu-questions` 自身设了 `max-height:44vh; overflow-y:auto` 形成嵌套滚动区，弹窗主体也是滚动区；底部卡片按钮落在内层列表的裁剪边缘。
- **修复**（`style.css`）：`.cf-stu-questions` 去掉 `max-height` / `overflow-y:auto` / `overscroll-behavior`，改为 `overflow:visible; padding:2px 0 10px`，让弹窗主体 `.cf-modal-body` 统一滚动；`.cf-modal-body` 底部内边距 18px → 26px，给最末卡片与底部按钮栏留出安全间距。
- **验证**：无头 Chrome 在 390×700（手机）与 1200×800（桌面）视口、最末题为带「提交答案」的主观题与多选题时：滚动到底，最末卡片与提交按钮完整可见（手机视口提交按钮底边 y=494、主体底边 y=597、底部栏顶 y=597），页面仅一条滚动条、无重叠；206 项断言不受影响（未改 JS）。
- **文档**：`04` 学生端作答段、`05` 说明「六·补」新增行、`06` 缺陷 D-25、`CHANGELOG` 本节；交付物目录已同步。

---

## 75. 本次提交 chore: 清理项目目录中的旧格式测试产物与未引用页面

- **删除**：
  - `破冰游戏.html`（全仓库无任何引用，与 ClassFlow / 数字教材站点无关的独立页面）；
  - `弹幕记录/` 下 4 个旧命名测试文件（`有效弹幕统计-ISAD.xlsx`、`2026年12月18日有效弹幕统计1/2/3.xlsx`，已被「单日/总两个子文件夹」新命名取代；目录由保存时自动重建）；
  - `答题记录/答题记录-ISAD.xlsx`（拆分选择判断/主观题之前的旧格式）与空目录 `答题记录/ISAD/`；
  - `签到记录/2026年12月18日签到记录3.csv`、`…4.csv`（改用 HTML 单文件前的旧 CSV 测试产物）。
- **保留**：当前格式记录（`答题记录-ISAD-选择判断/主观题.xlsx`、`签到记录/…4.html`、`…5.html`、`课堂记录/`、`名单记录/选课名单.json`）、`学生选课名单.xls`（名单源文件）、`server/classroom-db.json`（运行中服务器的数据与名单）、教材站点所需的 `html教材/`、`pages/`、`media/`、`images/`、`app.js`、`classflow-cloud.js`（文档引用的基线源码）等，均不影响任何功能。
- **验证**：清理前已备份到 `%TEMP%/cf-cleanup-backup`；206 项断言通过；8080 运行中的课堂服务器 `/api/ping`、`/api/roster` 正常。

---

## 76. 本次提交 chore: 根目录只保留唯一启动入口「启动课堂服务器.cmd」

- **删除**：`启动演示.cmd`、`启动演示-诊断.cmd`、`停止演示.cmd`、`启动演示.sh`、`tools/serve.ps1`、`tools/serve.py`（旧的本地演示静态服务链路，与课堂服务器重复）。
- **保留唯一入口**：`启动课堂服务器.cmd`（内置 `server/node/node.exe`、启动前自动结束旧课堂服务器、监听 8080 并自动打开浏览器）；`tools/stop-classroom.ps1` 保留（由该入口调用）。
- **代码文案**：`classflow.js` 三处提示（本地写接口注释、无服务时的写入通道提示、保存失败帮助）由 `启动演示.cmd` 改为 `启动课堂服务器.cmd`；`server/classroom-server.js` 注释同步。
- **文档同步**：`00` 目录树与「怎么验」唯一入口、`05` 说明「六·零依赖」表（删除旧服务两行，改为唯一启动入口一行）与「六·补」启动入口整合行、`07` §1.1（删除旧演示服务与开发期静态服务行，改为唯一入口 + 仅查看行）、§1.2 写入通道、§1.4 排查表、`06` D-11 加注、`GitHub-Issue-正文.md` 运行方式、`server/README.md` 本地演示关系。
- **验证**：206 项断言通过；`启动课堂服务器.cmd` 与运行中的 8080 服务正常；交付物目录同步删除旧脚本副本。

---

## 77. 本次提交 fix: 学生端误报「教师端未导入名单」无法进入

- **现象**：教师端已导入名单（服务器 `GET /api/roster` 返回 75 个姓名、db `roster.names` 有 75 人），部分学生端仍一直提示「教师尚未导入名单，暂不能以学生身份进入」。
- **原因**：学生浏览器缓存了旧版 `cloud-http.js`（尚无 `fetchRosterNames`）；`classflow.js` 的 `fetchRosterForEntry()` 发现数据层没有该方法时退回本机名单，而学生设备本机名单为空 → 被误判为「名单为空」。另服务器静态资源使用 `Cache-Control: no-cache`，手机浏览器可能继续使用旧脚本。
- **修复**：
  - `classflow.js` `fetchRosterForEntry()`：当数据层无 `fetchRosterNames` 且为服务器模式（`config.http` 或 `mock === false`）时，直接 `fetch("api/roster", {cache:"no-store"})` 读取 `{ok, data:{names}}` 兜底；mock 模式仍读取本机名单；
  - `server/classroom-server.js`：静态文件（HTML / JS / CSS / 其他）响应头统一改为 `Cache-Control: no-store`，`/demo.html` 注入响应同样改为 `no-store`。
- **验证**：206 项断言通过；在运行中的 8080 上用无头 Chrome 实测：正常数据层输入名单内「王宇」→ 进入成功；删除 `ClassFlowCloud.fetchRosterNames` 模拟旧缓存后输入「周振豪」→ 兜底直连 `/api/roster` 进入成功。
- **文档**：`04` 学生端进入校验段、`05` 说明「六·补」名单校验行、`06` 缺陷 D-26、`CHANGELOG` 本节；交付物目录已同步。

---

## 78. 本次提交 fix: 教材插件模式 / 教材页内学生端误报未导入名单

- **现象**：学生以插件模式进入教材（`demo.html?plugin=html教材/index.html`）或在教材页内选择学生身份，输入名单内姓名仍提示「教师尚未导入名单」无法进入。
- **原因**：教材页本身带了 `<script src="../classflow-cloud.js"></script>` + `classflow.js`。① 在 demo.html 插件 iframe 中，内层教材页又初始化了一套悬浮条与身份选择弹窗（使用旧云端适配层 `classflow-cloud.js`，无 `fetchRosterNames`，本机名单为空 → 误报未导入名单）；② 直接打开 `http://<教师机IP>:8080/html教材/index.html` 时也走旧云端层，且 `cloud-http.js` 的接口路径 `api/...` 相对子目录会解析到 `/html教材/api/...`。
- **修复**：
  - `classflow.js`：新增 `inDemoPluginFrame()`（仅当位于父页面 `#cfPluginFrame` 内），初始化前判断并直接返回，插件模式只保留外层 demo.html 一套互动；直接打开教材页仍正常初始化为服务器数据层；
  - `server/classroom-server.js`：所有 `.html` 响应统一处理——`demo.html` 替换 mock 为 `cloud-http.js`，其余页面把 `classflow-cloud.js` 替换为 `cloud-http.js`（仍为 `no-store`）；
  - `cloud-http.js`：按自身脚本 URL 计算 `API_BASE`（`fetch(API_BASE + "api" + path)`），子目录页面也能请求根目录 `/api/*`；
  - `classflow.js` `fetchRosterForEntry()` 兜底请求改为 `BASE + "api/roster"`。
- **验证**：206 项断言通过；独立服务器（18094）无头 Chrome 实测：插件模式 iframe 内 `#cfDock` 0、`.cf-modal` 0，外层输入「王宇」→ 已进入课堂；直接打开 `html教材/index.html` 数据层 `config.http=true` 且有 `fetchRosterNames`，输入「周振豪」→ 已进入课堂。
- **文档**：`04` 学生端进入校验段、`05` 说明「六·补」新增行、`06` 缺陷 D-27、`CHANGELOG` 本节；交付物目录已同步。

---

## 79. 本次提交 fix: 全班答题总览随时可保存，不再依赖先保存单题答题统计

- **现象**：在「全班答题总览」点「保存到答题记录」会提示「暂无可保存的统计」，必须先打开某一题的「本题答题情况」并保存过统计后才能保存；「还没有人作答」时总览甚至没有保存按钮。
- **原因**：总览的保存按钮复用了 `data-cf-modal="saveStats"` → `saveStatsToFolder()`，该函数依赖 `lastStats`（只在 `showStats()` 打开单题统计时才赋值）。
- **修复**（`classflow.js`）：
  - 新增 `saveOverallToFolder()` 与操作分发 `saveOverall`：点击时优先 `collectAll()` 重新拉取全部题目 + 答案键 + 全部作答（失败则用总览已缓存的 `lastOverall.data`），直接写入两份答题记录 xlsx，不读取 `lastStats`；
  - 抽取共用写入函数 `writeAnswerRecords(XLSX, payload, room)`（选择判断三表 + 主观题按人统计；无题目 / 无作答时也生成仅表头或「暂无作答」文件），`saveStatsToFolder()` 改为调用它，行为不变；
  - `openOverallPanel()` 在加载中、暂无作答、汇总失败、正常结果四种状态都保留「保存到答题记录」按钮（`data-cf-modal="saveOverall"`）；空状态文案提示可直接保存生成空表头文件；
  - 导出 `ClassFlow.saveOverallToFolder` 便于检查。
- **验证**：206 项断言通过；独立服务器（18095）无头 Chrome 实测：① 不打开单题统计，直接打开总览点保存 → toast「已保存 答题记录：答题记录-ISAD-选择判断.xlsx（1 题 · 1 人）、答题记录-ISAD-主观题.xlsx（主观题 0 道 · 0 人作答）」；② `POST /api/admin/clear` 清空题目与作答后，总览显示「还没有人作答」且保留保存按钮，点击生成 0 题 0 人的两份 xlsx。测试前备份、测试后已还原用户 `答题记录/`。
- **文档**：`04` 答题记录段、`05` 说明「六·补」新增行、`06` 缺陷 D-28、`CHANGELOG` 本节；交付物目录已同步。

