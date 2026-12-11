# 课堂数据仓（data/）规范

本目录存放**课堂过程数据**的文本化归档。设计目标：可阅读、可版本化（`git diff` 可逐行比对）、可追溯（一节课一目录、一次归档一次提交）。

## 目录结构

```
data/
└── classroom/
    └── <YYYY-MM-DD>-<课堂号>/        # 例：2026-12-11-ISAD
        ├── meta.json                # 会话元数据与幂等键
        ├── roster.snapshot.json     # 名单快照（学号已打码）
        ├── danmaku.jsonl            # 弹幕，一行一条
        ├── questions.jsonl          # 题目，一行一道（含正确答案，归档后可见）
        ├── answers.jsonl            # 答卷，一行一次提交（含 attemptNo）
        └── summary.json             # 统计摘要：出勤率、弹幕数、逐题正确率
```

## 字段口径

### meta.json

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `schemaVersion` | number | 归档结构版本，当前为 `1`；字段变更时递增 |
| `classroom` | string | 课堂号，来自云端身份 |
| `date` | string | `YYYY-MM-DD`，取归档当天 |
| `teacher` | string | 教师昵称 |
| `archivedAt` | string | ISO 8601 归档时刻 |
| `idempotencyKey` | string | 幂等键：`sha256(日期\|课堂号\|名单数\|弹幕数\|最大弹幕id\|题目数\|最大题目id\|答卷数\|最大答卷id)[0:16]` |
| `counts` | object | 四类条目数量，用于快速核对 |
| `privacy.studentIdMasked` | boolean | 恒为 `true`，声明学号已打码 |
| `privacy.keyAlgorithm` | string | `sha256(学号\|salt)[0:16]` |
| `privacy.saltStored` | boolean | 恒为 `false`，声明盐值不入仓 |

### roster.snapshot.json

| 字段 | 说明 |
| --- | --- |
| `studentKey` | 跨表主键，`sha256(学号 + "|" + salt)` 前 16 位；同一学生在所有文件中一致 |
| `studentIdMasked` | 打码学号，如 `2503****29` |
| `name` / `major` / `status` / `remark` | 姓名、专业、考勤状态、备注 |

### *.jsonl

- `danmaku.jsonl`：`{id, nickname, content, visible, createdAt}`
- `questions.jsonl`：`{id, stem, options[], answerIndex, explanation, published, createdAt}`
- `answers.jsonl`：`{id, questionId, displayName, choice, createdAt, attemptNo}`
  - `attemptNo` 表示同一作答者对同一题的第几次提交；**统计按末次计票，但原始提交全部保留**，用于识别重复作答与代答。

### summary.json

| 字段 | 说明 |
| --- | --- |
| `attendance` | 各考勤状态人数 + `出勤率 = (正常 + 迟到) / 总人数` |
| `danmaku` | 总条数、可见条数（隐藏的不删除，只标记 `visible:false`） |
| `questions.perQuestion` | 逐题：有效作答数（去重后）、各选项人数、答对人数、正确率 |

## 提交频率与冲突处理

- **频率**：每节课结束归档一次，一个目录一次提交；不逐条实时提交（避免噪声提交与限流）。
- **提交信息**：`feat(archive): <日期> <课堂号> 归档 <文件名>`。
- **冲突处理**：写入前先取远端 `sha` 再 PUT，避免覆盖他人提交；`meta.idempotencyKey` 相同视为同一节课，重复触发不重复归档。
- **隐私边界**：入仓只放打码学号与 `studentKey`，原始名单与脱敏盐**只留本机、不入仓**；隐藏弹幕保留但标记 `visible:false`，便于事后追溯而非销毁证据。

## 样例

`data/classroom/2026-12-11-ISAD/` 是由 `test/gen-sample.js` 依据 mock 课堂数据生成的样例，用于演示字段口径与 `git diff` 效果，非真实课堂数据。
