/* ===========================================================
   ClassFlow 自测套件（唯一断言源）

   覆盖：哈希脱敏 / 教师口令 / 名单校验 / 答题统计 / 数据仓归档 / 消息去重 / 题型 / 签到 / 身份
   两个执行通道共用本文件，断言不复制：
     ① 浏览器：打开 demo.html → 点「运行自测」（无需 Node）
     ② 命令行：node tools/run-tests.js（生成 05-实施成果/自测结果.md）

   说明：断言只调用 window.ClassFlow 暴露的纯函数，不复制业务逻辑，
        因此「被测的代码就是发布的代码」。
   =========================================================== */
(function(){
  "use strict";

  var rows = [], pass = 0, fail = 0;

  function eq(module, name, actual, expected){
    var a = JSON.stringify(actual), b = JSON.stringify(expected);
    var ok = a === b;
    rows.push({module: module, name: name, expect: b, actual: a, ok: ok});
    ok ? pass++ : fail++;
  }
  function ok(module, name, cond, detail){
    var good = !!cond;
    rows.push({module: module, name: name, expect: "true", actual: good ? "true" : (detail || "false"), ok: good});
    good ? pass++ : fail++;
  }

  /* 20 行边界样本：2 个重复学号（第 3/16 行同号，第 2/7 行同号）、
     2 个非法学号（第 9 行含字母、第 17 行 7 位）、2 个缺专业（第 4/10 行）。
     与 test/fixtures/roster-boundary.csv 内容一致：后者供人工粘贴演示，
     此处内联供自动断言（浏览器读不了本地文件）。 */
  var SAMPLE = [
    "序号,学号,姓名,专业",
    "1,2503408001,张三,信息资源管理",
    "2,2503408002,李四,图书馆学",
    "3,2503408003,王五,档案学",
    "4,2503408004,赵六,",
    "5,2503408005,钱七,信息资源管理",
    "6,2503408006,孙八,图书馆学",
    "7,2503408002,李四四,图书馆学",
    "8,2503408007,周九,档案学",
    "9,25034080A1,吴十,信息资源管理",
    "10,2503408008,郑十一,",
    "11,2503408009,王十二,图书馆学",
    "12,2503408010,冯十三,档案学",
    "13,2503408011,陈十四,信息资源管理",
    "14,2503408012,褚十五,图书馆学",
    "15,2503408013,卫十六,档案学",
    "16,2503408001,蒋十七,信息资源管理",
    "17,2503408,沈十八,图书馆学",
    "18,2503408014,韩十九,档案学",
    "19,2503408015,杨二十,信息资源管理",
    "20,2503408016,朱二一,图书馆学"
  ].join("\n");

  var SALT = "suite-salt-001";

  function archiveCtx(){
    return {
      room: "ISAD", date: "2026-12-11", teacher: "丁老师（演示）",
      salt: SALT, archivedAt: "2026-12-11T12:00:00.000Z",
      roster: {
        course: "信息系统分析与设计", updatedAt: "2026/12/11 22:00:00",
        students: [
          {序号: 1, 学号: "2503408001", 姓名: "张三", 专业: "信息资源管理", 状态: "正常", 备注: ""},
          {序号: 2, 学号: "2503408002", 姓名: "李四", 专业: "图书馆学", 状态: "迟到", 备注: "地铁延误"},
          {序号: 3, 学号: "2503408003", 姓名: "王五", 专业: "未填写", 状态: "缺勤", 备注: ""},
          {序号: 4, 学号: "2503408029", 姓名: "王宇", 专业: "档案学", 状态: "请假", 备注: ""}
        ]
      },
      danmaku: [
        {id: 1, nickname: "李四", content: "老师，B 选项有问题？", visible: true, created_at: "2026-12-11T01:00:00Z"},
        {id: 2, nickname: "王五", content: "同意楼上", visible: false, created_at: "2026-12-11T01:01:00Z"}
      ],
      questions: [{id: 7, stem: "需求分析阶段的核心产出是什么？",
        options: JSON.stringify(["需求规格说明书", "项目计划", "测试报告"]),
        answer_index: 0, explanation: "第 3 章", published: true, created_at: "2026-12-11T01:02:00Z"}],
      answers: {7: [
        {id: 11, question_id: 7, display_name: "张三", choice: 0, created_at: "2026-12-11T01:03:00Z"},
        {id: 12, question_id: 7, display_name: "李四", choice: 1, created_at: "2026-12-11T01:04:00Z"},
        {id: 13, question_id: 7, display_name: "张三", choice: 1, created_at: "2026-12-11T01:05:00Z"}
      ]}
    };
  }

  /* ---------------- 哈希与脱敏 ---------------- */
  function testHash(CF){
    eq("哈希", "空串的 SHA-256", CF.sha256Hex(""),
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    eq("哈希", "abc 的 SHA-256", CF.sha256Hex("abc"),
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    eq("脱敏", "10 位学号打码", CF.maskStudentId("2503408029"), "2503****29");
    eq("脱敏", "短学号全遮蔽", CF.maskStudentId("12345"), "*****");
    eq("脱敏", "studentKey 长度 16", CF.studentKeyOf("2503408029", "s").length, 16);
    ok("脱敏", "同号同盐结果一致",
      CF.studentKeyOf("2503408029", "s") === CF.studentKeyOf("2503408029", "s"));
    ok("脱敏", "换盐后结果不同",
      CF.studentKeyOf("2503408029", "s") !== CF.studentKeyOf("2503408029", "s2"));
  }

  /* ---------------- 教师口令 ---------------- */
  function testCode(CF){
    eq("口令", "默认口令为 123456", CF.defaultTeacherCode(), "123456");
    ok("口令", "错误口令被拒绝", CF.verifyTeacherCode("definitely-wrong") === false);
    ok("口令", "空口令被拒绝", CF.verifyTeacherCode("") === false);
  }

  /* ---------------- 名单校验 ---------------- */
  function testRoster(CF){
    /* 学号格式判定 */
    eq("名单", "10 位数字合法", CF.validateStudentId("2503408029"), true);
    eq("名单", "8 位数字合法", CF.validateStudentId("25034080"), true);
    eq("名单", "12 位数字合法", CF.validateStudentId("250340802900"), true);
    eq("名单", "7 位数字非法", CF.validateStudentId("2503408"), false);
    eq("名单", "13 位数字非法", CF.validateStudentId("2503408029001"), false);
    eq("名单", "含字母非法", CF.validateStudentId("25034080A1"), false);
    eq("名单", "含空格非法", CF.validateStudentId("25034080 29"), false);
    eq("名单", "空值非法", CF.validateStudentId(""), false);

    /* 20 行边界样本的整体口径 */
    var parsed = CF.parseText(SAMPLE);
    var mapping = CF.guessMapping(parsed);
    var res = CF.validateRoster(parsed, mapping, []);
    eq("名单", "解析行数（不含表头）", parsed.rows.length, 20);
    eq("名单", "识别到表头", parsed.hasHeader, true);
    eq("名单", "学号列映射到索引 1", mapping.学号, 1);
    eq("名单", "专业列映射到索引 3", mapping.专业, 3);
    eq("名单", "可导入行数", res.counts.ok, 16);
    eq("名单", "跳过行数", res.counts.skipped, 4);
    eq("名单", "其中重复", res.counts.dup, 2);
    eq("名单", "其中格式非法", res.counts.format, 2);
    eq("名单", "专业缺失行数", res.majorMissing, 2);

    /* 行号与原因可追溯 */
    var dup = res.skipped.filter(function(s){ return s.reason.indexOf("重复") > -1; });
    eq("名单", "重复行数", dup.length, 2);
    ok("名单", "第 8 行报「与第 3 行相同」",
      dup[0].line === 8 && dup[0].reason.indexOf("第 3 行") > -1, dup[0].reason);
    ok("名单", "第 17 行报「与第 2 行相同」",
      dup[1].line === 17 && dup[1].reason.indexOf("第 2 行") > -1, dup[1].reason);
    eq("名单", "首次出现的第 3 行标记 dup-first", res.marks[3].type, "dup-first");
    eq("名单", "首次出现的第 2 行标记 dup-first", res.marks[2].type, "dup-first");
    var bad = res.skipped.filter(function(s){ return s.reason.indexOf("格式非法") > -1; });
    ok("名单", "格式非法行号为 10 与 18",
      bad[0].line === 10 && bad[1].line === 18,
      JSON.stringify(bad.map(function(b){ return b.line; })));

    /* 缺省值规范化 */
    eq("名单", "专业为空填「未填写」的行数",
      res.ok.filter(function(r){ return r.major === "未填写"; }).length, 2);
    eq("名单", "首行姓名保留", res.ok[0].name, "张三");
    eq("名单", "序号从 1 连续编号", res.ok[0].seq, 1);

    /* 追加模式：与现有名单去重 */
    var res2 = CF.validateRoster(parsed, mapping, [{学号: "2503408003"}]);
    ok("名单", "追加模式识别「已存在于现有名单」",
      res2.skipped.some(function(s){ return s.reason.indexOf("已存在于现有名单") > -1; }));
    eq("名单", "追加模式下可导入行数", res2.counts.ok, 15);

    /* 未映射学号列：不误判 */
    var res3 = CF.validateRoster(parsed, {姓名: 2}, []);
    eq("名单", "未映射学号列时全部行可导入", res3.counts.ok, 20);
    eq("名单", "未映射学号列时跳过 0 行", res3.counts.skipped, 0);
    ok("名单", "占位学号形如「—1」", res3.ok[0].sid === "—1", res3.ok[0].sid);

    /* 空行单独计数 */
    var withEmpty = CF.parseText("序号,学号,姓名\n1,2503408001,张三\n2,,,\n");
    var res4 = CF.validateRoster(withEmpty, CF.guessMapping(withEmpty), []);
    eq("名单", "空行单独计数", res4.counts.empty, 1);
    eq("名单", "空行不计入有效行", res4.counts.ok, 1);
  }

  /* ---------------- 答题统计 ---------------- */
  function testStats(CF){
    var base = [
      {id: 1, display_name: "张三", choice: 0},
      {id: 2, display_name: "李四", choice: 1},
      {id: 3, display_name: "张三", choice: 1},
      {id: 4, display_name: "王五", choice: 0}
    ];
    var s = CF.statsOf(base, 0);
    eq("统计", "有效作答（按昵称去重）", s.total, 3);
    eq("统计", "重复提交人次", s.dup, 1);
    eq("统计", "A 选项人数", s.counts[0], 1);
    eq("统计", "B 选项人数", s.counts[1], 2);
    eq("统计", "正确答案为 A 时答对人数", s.correct, 1);
    ok("统计", "张三按末次（B）计票",
      s.details.filter(function(d){ return d.name === "张三"; })[0].choice === 1);
    ok("统计", "张三提交次数记为 2",
      s.details.filter(function(d){ return d.name === "张三"; })[0].attempts === 2);

    /* 答案不可用：不虚构正确率 */
    var s2 = CF.statsOf(base, null);
    eq("统计", "answerIndex 置空", s2.answerIndex, null);
    eq("统计", "答案不可用时不计算答对人数", s2.correct, 0);
    eq("统计", "答案不可用时人数统计不受影响", s2.counts[1], 2);

    /* 空作答 */
    var s3 = CF.statsOf([], 2);
    eq("统计", "空作答有效数为 0", s3.total, 0);
    eq("统计", "空作答五个选项全 0", s3.counts.join(","), "0,0,0,0,0");
    eq("统计", "空作答明细为空", s3.details.length, 0);

    /* 非法选项 */
    var s4 = CF.statsOf([
      {id: 1, display_name: "甲", choice: 0},
      {id: 2, display_name: "乙", choice: 9},
      {id: 3, display_name: "丙", choice: -1}
    ], 0);
    eq("统计", "非法选项不计入有效作答", s4.total, 1);
    eq("统计", "无效选项单独计数", s4.invalid, 2);

    /* CSV 内容可复核 */
    /* xlsx 输出：Excel/WPS 原生格式，不涉及编码协商（纯函数断言，不依赖 SheetJS） */
    var aoaS = CF.statsAoaSummary(7, "需求分析阶段的核心产出是什么？", ["需求规格说明书", "项目计划", "", ""], s);
    eq("统计", "xlsx 汇总首行为题目键值", aoaS[0][0], "题目ID");
    eq("统计", "xlsx 汇总含题干", aoaS[1][1], "需求分析阶段的核心产出是什么？");
    eq("统计", "xlsx 汇总含有效作答", aoaS[2][1], 3);
    ok("统计", "xlsx 汇总含选项表头（5 列）",
      aoaS.some(function(r){ return r[0] === "选项" && r.length === 5; }));
    ok("统计", "xlsx 汇总在异常重复时计入该行",
      aoaS.some(function(r){ return r[0] === "异常重复提交（按末次计票）"; }));
    var aoaNoDup = CF.statsAoaSummary(7, "题干", ["A", "B", "", ""],
      CF.statsOf([{id: 1, display_name: "甲", choice: 0}], 0));
    ok("统计", "xlsx 汇总无重复时不出现该行",
      !aoaNoDup.some(function(r){ return r[0] === "异常重复提交（按末次计票）"; }));
    var aoaD = CF.statsAoaDetails(s);
    eq("统计", "xlsx 明细首行为表头", aoaD[0][0], "序号");
    eq("统计", "xlsx 明细人数与去重后一致", aoaD.length - 1, s.total);
    eq("统计", "xlsx 明细标注对错", aoaD[1][3], "错误");
    var aoaEmpty = CF.statsAoaDetails(CF.statsOf([], 0));
    ok("统计", "xlsx 空作答给出占位", aoaEmpty[1][1].indexOf("暂无作答") > -1);

    /* 全班总览：按人聚合「答对 / 已答 / 未答 / 正确率」，与单题同口径（昵称末次去重） */
    var oq = [
      {id: 1, stem: "题一", answer_index: 0},
      {id: 2, stem: "题二", answer_index: 1}
    ];
    var oa = [
      {question_id: 1, display_name: "张三", choice: 0},
      {question_id: 1, display_name: "李四", choice: 1},
      {question_id: 2, display_name: "张三", choice: 1},
      {question_id: 2, display_name: "张三", choice: 0}
    ];
    var ov = CF.overallOf(oq, oa);
    eq("总览", "题目数", ov.questionCount, 2);
    eq("总览", "参与人数", ov.studentCount, 2);
    eq("总览", "按答对数降序，首位为张三", ov.students[0].name, "张三");
    eq("总览", "张三已答 2 题", ov.students[0].answered, 2);
    eq("总览", "张三答对 1 题（第 2 题末次改 A）", ov.students[0].correct, 1);
    eq("总览", "张三未答 0 题", ov.students[0].unanswered, 0);
    eq("总览", "张三正确率", ov.students[0].rate, "50%");
    eq("总览", "李四只答 1 题", ov.students[1].answered, 1);
    eq("总览", "李四答对 0 题", ov.students[1].correct, 0);
    eq("总览", "李四未答 1 题", ov.students[1].unanswered, 1);
    eq("总览", "李四正确率 0%", ov.students[1].rate, "0%");
    eq("总览", "逐题汇总保留每题明细", ov.perQuestion[0].details.length, 2);
    eq("总览", "题 1 正确率（张三对、李四错）", ov.perQuestion[0].rate, "50%");
    eq("总览", "题 2 正确率（张三末次选 A 而答案 B）", ov.perQuestion[1].rate, "0%");
    eq("总览", "空数据不报错", CF.overallOf([], []).studentCount, 0);
    ok("总览", "无题目时题数为 0", CF.overallOf([], []).questionCount === 0);
    ok("总览", "答案不可用时正确率标记为 —",
      CF.overallOf([{id: 1, stem: "题", answer_index: null}],
        [{question_id: 1, display_name: "甲", choice: 0}]).students[0].correct === 0);

    var csv = CF.statsCsv(7, "需求分析, 的核心产出？", ["需求规格说明书", "项目计划", "", ""], s);
    var lines = csv.split("\r\n");

    /* 分块结构：题目信息只出现一次，选项表与明细各自独立 */
    eq("统计", "CSV 首行为题目 ID", lines[0], "题目ID,7");
    ok("统计", "题干含逗号时被引号包裹",
      lines[1].indexOf('"需求分析, 的核心产出？"') > -1, lines[1]);
    ok("统计", "题目信息不再逐行重复",
      (csv.match(/需求分析, 的核心产出？/g) || []).length === 1,
      "出现 " + (csv.match(/需求分析, 的核心产出？/g) || []).length + " 次");
    var oi = lines.indexOf("选项,选项内容,人数,占比,是否正确答案");
    ok("统计", "含选项表表头", oi > 0);
    eq("统计", "A 选项人数", lines[oi + 1].split(",")[2], "1");
    eq("统计", "A 选项占比", lines[oi + 1].split(",")[3], "33.3%");
    eq("统计", "正确选项标「是」", lines[oi + 1].split(",")[4], "是");
    eq("统计", "B 选项未标「是」", lines[oi + 2].split(",")[4], "");
    ok("统计", "含正确率行", csv.indexOf("正确率,1/3 = 33.3%") > -1);

    /* 明细段 */
    ok("统计", "CSV 含答题明细表头",
      csv.indexOf("序号,姓名/昵称,选择,是否正确") > -1);
    ok("统计", "明细不再输出「提交次数」列", csv.indexOf("提交次数") === -1);
    var mi = lines.indexOf("序号,姓名/昵称,选择,是否正确");
    ok("统计", "明细紧接表头逐人一行",
      mi > 0 && (lines.length - mi - 1) === s.total,
      "明细 " + (lines.length - mi - 1) + " 行 / 应 " + s.total);
    ok("统计", "明细首行张三标「错误」",
      lines[mi + 1].indexOf("张三") > -1 && lines[mi + 1].indexOf("错误") > -1, lines[mi + 1]);
    ok("统计", "明细末行王五标「正确」",
      lines[mi + 3].indexOf("王五") > -1 && lines[mi + 3].indexOf("正确") > -1, lines[mi + 3]);
    ok("统计", "明细行恰为 4 列", lines[mi + 1].split(",").length === 4, lines[mi + 1]);
    eq("统计", "明细人数等于去重后有效作答", (lines.length - mi - 1), s.total);
    ok("统计", "检测到异常重复时才输出该行", csv.indexOf("异常重复提交") > -1);
    /* 一题只允许提交一次：无人重复时不应出现该行，避免噪声 */
    var csvNoDup = CF.statsCsv(7, "题干", ["A", "B", "", ""],
      CF.statsOf([{id: 1, display_name: "甲", choice: 0}], 0));
    ok("统计", "无重复时不出「异常重复提交」行", csvNoDup.indexOf("异常重复提交") === -1);

    /* 答案不可用时 CSV 如实写「不可用」 */
    var csv2 = CF.statsCsv(7, "题干", ["A", "B", "", ""], s2);
    ok("统计", "答案不可用时正确率写「不可用」", csv2.indexOf("正确率,不可用") > -1);
    ok("统计", "答案不可用时正确答案写「不可用」", csv2.indexOf("正确答案,不可用") > -1);
    var l2 = csv2.split("\r\n");
    var mi2 = l2.indexOf("序号,姓名/昵称,选择,是否正确");
    ok("统计", "答案不可用时明细对错列写「不可用」",
      mi2 > 0 && /,不可用$/.test(l2[mi2 + 1]), l2[mi2 + 1]);
    /* 空作答也要有明细段，不能只有表头 */
    var csv3 = CF.statsCsv(7, "题干", ["A", "B", "", ""], CF.statsOf([], 0));
    ok("统计", "空作答时明细给出「暂无作答」", csv3.indexOf("本题暂无作答") > -1);
  }

  /* ---------------- 数据仓归档 ---------------- */
  function testArchive(CF){
    var a = CF.buildArchiveFiles(archiveCtx());
    var files = a.files;

    eq("归档", "目录按「日期-课堂号」命名", a.dir, "data/classroom/2026-12-11-ISAD");
    eq("归档", "文件个数", Object.keys(files).length, 6);
    ["课堂信息.json", "名单快照.json", "弹幕记录.jsonl", "题目记录.jsonl",
     "作答记录.jsonl", "统计摘要.json"].forEach(function(n){
      ok("归档", "包含 " + n, typeof files[a.dir + "/" + n] === "string");
    });

    /* 隐私：原始学号不得出现 */
    var all = Object.keys(files).map(function(k){ return files[k]; }).join("\n");
    ok("归档", "不含完整学号 2503408029", all.indexOf("2503408029") === -1);
    ok("归档", "不含完整学号 2503408001", all.indexOf("2503408001") === -1);
    ok("归档", "含打码学号 2503****29", all.indexOf("2503****29") > -1);
    eq("归档", "meta 声明盐值不入仓", a.meta.privacy.saltStored, false);

    /* 跨表主键一致且随盐变化 */
    var snap = JSON.parse(files[a.dir + "/名单快照.json"]);
    eq("归档", "名单快照人数", snap.count, 4);
    ok("归档", "快照 studentKey 与函数计算一致",
      snap.students[3].studentKey === CF.studentKeyOf("2503408029", SALT));
    ok("归档", "不同学号得到不同 key",
      CF.studentKeyOf("2503408001", SALT) !== CF.studentKeyOf("2503408002", SALT));
    ok("归档", "换盐后 key 变化",
      CF.studentKeyOf("2503408029", SALT) !== CF.studentKeyOf("2503408029", "another-salt"));
    eq("归档", "studentKey 长度 16", CF.studentKeyOf("2503408029", SALT).length, 16);

    /* JSONL 追加格式与 attemptNo */
    var dmLines = files[a.dir + "/弹幕记录.jsonl"].trim().split("\n");
    eq("归档", "弹幕行数", dmLines.length, 2);
    var dm0 = JSON.parse(dmLines[0]);
    ok("归档", "弹幕字段含 id/nickname/content/visible/createdAt",
      dm0.id === 1 && dm0.nickname === "李四" && dm0.visible === true && !!dm0.createdAt);
    var ansLines = files[a.dir + "/作答记录.jsonl"].trim().split("\n");
    eq("归档", "答卷保留全部提交", ansLines.length, 3);
    var ans = ansLines.map(function(l){ return JSON.parse(l); });
    var zhang = ans.filter(function(x){ return x.displayName === "张三"; });
    eq("归档", "张三第 1 次提交 attemptNo", zhang[0].attemptNo, 1);
    eq("归档", "张三第 2 次提交 attemptNo", zhang[1].attemptNo, 2);

    /* 统计摘要口径 */
    var sum = JSON.parse(files[a.dir + "/统计摘要.json"]);
    eq("归档", "出勤率（正常+迟到）/总数", sum.attendance.出勤率, "50%");
    eq("归档", "缺勤人数", sum.attendance.缺勤, 1);
    eq("归档", "弹幕总数", sum.danmaku.total, 2);
    eq("归档", "可见弹幕数", sum.danmaku.visible, 1);
    eq("归档", "有效作答（去重后）", sum.questions.perQuestion["7"].total, 2);
    /* 张三末次改选 B，李四也选 B → 无人选 A，正确答案 A 时答对 0 人 */
    eq("归档", "答对人数（张三末次为 B）", sum.questions.perQuestion["7"].correct, 0);
    eq("归档", "正确率（张三末次为 B）", sum.questions.perQuestion["7"].correctRate, "0%");
    eq("归档", "B 选项人数", sum.questions.perQuestion["7"].counts[1], 2);

    /* 幂等键 */
    var a2 = CF.buildArchiveFiles(archiveCtx());
    eq("归档", "同数据两次生成幂等键相同", a2.idempotencyKey, a.idempotencyKey);
    eq("归档", "幂等键长度 16", a.idempotencyKey.length, 16);
    var ctx3 = archiveCtx();
    ctx3.danmaku.push({id: 3, nickname: "赵六", content: "新弹幕", visible: true, created_at: "2026-12-11T01:06:00Z"});
    ok("归档", "数据变化后幂等键改变",
      CF.buildArchiveFiles(ctx3).idempotencyKey !== a.idempotencyKey);

    /* 空课堂不报错 */
    var empty = CF.buildArchiveFiles({room: "T1", date: "2026-12-12", roster: {students: []}, danmaku: [], questions: [], answers: {}});
    eq("归档", "空课堂仍生成 6 个文件", Object.keys(empty.files).length, 6);
    eq("归档", "空课堂出勤率", empty.summary.attendance.出勤率, "0%");
    eq("归档", "空课堂弹幕行内容为空串", empty.files[empty.dir + "/弹幕记录.jsonl"], "");
  }

  /* ---------------- 消息去重 ---------------- */
  function testDedup(CF){
    var seen = {};
    eq("去重", "同一批次内重复 id 只取一次",
      CF.takeFresh([{id: 1}, {id: 2}, {id: 1}], seen).length, 2);
    eq("去重", "保留原始顺序",
      CF.takeFresh([{id: 1}, {id: 2}], {}).map(function(x){ return x.id; }).join(","), "1,2");
    eq("去重", "补拉重叠窗口只取新增", CF.takeFresh([{id: 1}, {id: 2}, {id: 3}], seen).length, 1);
    eq("去重", "同一 id 再次出现视为已见", CF.takeFresh([{id: 3}, {id: 2}], seen).length, 0);
    eq("去重", "空数组不抛错", CF.takeFresh([], {}).length, 0);
    eq("去重", "null 入参不抛错", CF.takeFresh(null, {}).length, 0);
    eq("去重", "缺 id 的行被忽略", CF.takeFresh([{content: "x"}, {id: 9}], {}).length, 1);

    /* 弹幕与题目两套去重集合互不影响 */
    var dmSeen = {}, qSeen = {};
    CF.takeFresh([{id: 1}], dmSeen);
    eq("去重", "两套去重集合互不影响", CF.takeFresh([{id: 1}], qSeen).length, 1);
  }

  /* ---------------- 题干与图片占位 ---------------- */
  function testStem(CF){
    var img = "![题目图片](data:image/png;base64,AAAA)";
    eq("题干", "含图题干导出用 [图片] 占位", CF.stemText("看图作答\n\n" + img), "看图作答 [图片]");
    eq("题干", "无图题干保持原样", CF.stemText("普通题干"), "普通题干");
    ok("题干", "纯图片题干不被截断", CF.stemText(img) === "[图片]");
  }

  /* ---------------- 主观题 / 判断题 ---------------- */
  function testSubjective(CF){
    var rows = [
      {id: 1, display_name: "张三", choice: null, text: "需求分析的目的是明确系统要做什么"},
      {id: 2, display_name: "李四", choice: null, text: "先调研再建模"},
      {id: 3, display_name: "张三", choice: null, text: "修改后的答案"}
    ];
    var s = CF.statsOf(rows, -1);
    ok("主观题", "statsOf(-1) 标记为主观题", s.subjective === true);
    eq("主观题", "按昵称末次去重后 2 人", s.total, 2);
    eq("主观题", "张三取末次答案", s.details.filter(function(d){ return d.name === "张三"; })[0].text, "修改后的答案");
    eq("主观题", "主观题正确率为不可用", s.correct, 0);

    var o = CF.overallOf(
      [{id: 1, stem: "选择", options: ["A", "B"], answer_index: 0},
       {id: 2, stem: "主观", options: [], answer_index: -1}],
      [{question_id: 1, display_name: "张三", choice: 0},
       {question_id: 2, display_name: "张三", choice: null, text: "文字答案"}]
    );
    var stu = o.students[0];
    ok("主观题", "总览：主观题不计入正确率分母", stu && stu.answered === 2 && stu.objAnswered === 1 && stu.correct === 1);
    eq("主观题", "总览：主观题 rate 为 —", o.perQuestion[1].rate, "—");
  }

  /* ---------------- 多选题 ---------------- */
  function testMulti(CF){
    var rows = [
      {id: 1, display_name: "张三", choice: null, choices: [0, 2]},
      {id: 2, display_name: "李四", choice: null, choices: [0]},
      {id: 3, display_name: "王五", choice: null, choices: [0, 2]}
    ];
    var s = CF.statsOf(rows, -2, [0, 2]);
    eq("多选", "有效作答 3 人", s.total, 3);
    eq("多选", "答对 2 人（全选对才算对）", s.correct, 2);
    eq("多选", "选项人数按人次累加", s.counts.slice(0, 3).join(","), "3,0,2");
    ok("多选", "标记为多选", s.multi === true);
    eq("多选", "答案集合回传", (s.answerIndexes || []).join(","), "0,2");
    var wrong = CF.statsOf([{id: 1, display_name: "赵六", choice: null, choices: [0, 1]}], -2, [0, 2]);
    eq("多选", "错选一项判错", wrong.correct, 0);
    eq("多选", "未选任何项不计入有效作答", CF.statsOf([{id: 1, display_name: "钱七", choice: null, choices: []}], -2, [0, 2]).total, 0);
  }

  /* ---------------- 课堂签到 ---------------- */
  function testCheckin(CF){
    eq("签到", "cnDate 转中文日期", CF.cnDate("2026-12-18"), "2026年12月18日");
    var roster = [
      {学号: "2503408001", 姓名: "张三", 专业: "信管", 状态: "正常", 备注: ""},
      {学号: "2503408002", 姓名: "李四", 专业: "信管", 状态: "请假", 备注: "病假"},
      {学号: "2503408003", 姓名: "王五", 专业: "信管", 状态: "正常", 备注: ""},
      {学号: "2503408004", 姓名: "赵六", 专业: "信管", 状态: "迟到", 备注: ""}
    ];
    var recs = [
      {id: 1, date: "2026-12-18", nickname: "张三", status: "signed", created_at: "2026-12-18T09:01:00+08:00"},
      {id: 2, date: "2026-12-18", nickname: "王五", status: "signed", created_at: "2026-12-18T09:02:00+08:00"},
      {id: 3, date: "2026-12-18", nickname: "外校同学", status: "signed", created_at: "2026-12-18T09:03:00+08:00"},
      {id: 4, date: "2026-12-17", nickname: "赵六", status: "signed", created_at: "2026-12-17T09:00:00+08:00"}
    ];
    var sum = CF.checkinSummary(roster, recs, "2026-12-18");
    eq("签到", "签到人数含名单外记录", sum.signedCount, 3);
    eq("签到", "请假名单按名单状态", sum.leaveCount, 1);
    eq("签到", "请假名单为李四", sum.leave.map(function(x){ return x.name; }).join(","), "李四");
    eq("签到", "未签到名单为赵六（迟到≠请假，且只算当日）", sum.absent.map(function(x){ return x.name; }).join(","), "赵六");
    eq("签到", "应到人数取名单总数", sum.total, 4);
    eq("签到", "签到率按名单内已签到计", sum.rate, "50%");
    ok("签到", "名单外签到标「不在名单」", sum.signed.some(function(x){ return x.name === "外校同学" && x.remark === "不在名单"; }));
    var aoa = CF.checkinAoa(sum, "ISAD", "2026-12-18");
    eq("签到", "xlsx 签到名单表头", aoa.signed[0].join("|"), "序号|姓名|学号|签到时间|备注");
    eq("签到", "xlsx 请假名单表头", aoa.leave[0].join("|"), "序号|姓名|学号|备注");
    eq("签到", "xlsx 未签到名单表头", aoa.absent[0].join("|"), "序号|姓名|学号");
    eq("签到", "xlsx 请假名单首行", aoa.leave[1][1] + "|" + aoa.leave[1][3], "李四|病假");
    eq("签到", "xlsx 概览含日期与签到率", aoa.overview[1][1] + "|" + aoa.overview[7][1], "2026年12月18日|50%");
    var ros = [{姓名: "张三", 状态: "正常"}, {姓名: "李四", 状态: "请假"}, {姓名: "王五", 状态: "正常"}];
    CF.applyLeaveToRoster(ros, {"0": true});
    ok("签到", "请假选择：勾选者置「请假」", ros[0].状态 === "请假" && ros[2].状态 === "正常");
    eq("签到", "请假选择：未勾选的原请假恢复「正常」", ros[1].状态, "正常");
    var sumM = CF.checkinSummary(roster, [
      {id: 1, date: "2026-12-18", nickname: "张三", status: "signed", manual: true, created_at: "2026-12-18T09:01:00+08:00"}
    ], "2026-12-18");
    ok("签到", "教师补签在名单备注中标明", sumM.signed.some(function(x){ return x.name === "张三" && x.remark.indexOf("教师补签") > -1; }));
    eq("签到", "xlsx 签到名单备注含「教师补签」", CF.checkinAoa(sumM, "ISAD", "2026-12-18").signed[1][4], "教师补签");
    var htmlDoc = CF.checkinHtml(sum, "ISAD", "2026-12-18", 1);
    ok("签到", "HTML 同时包含三份名单标题", htmlDoc.indexOf("签到名单") > -1 && htmlDoc.indexOf("请假名单") > -1 && htmlDoc.indexOf("未签到名单") > -1);
    ok("签到", "HTML 含具体姓名与学号（不转科学计数）", htmlDoc.indexOf("李四") > -1 && htmlDoc.indexOf("2503408002") > -1 && htmlDoc.indexOf("赵六") > -1);
    ok("签到", "HTML 含日期、场次与签到率", htmlDoc.indexOf("2026年12月18日") > -1 && htmlDoc.indexOf("第 1 次") > -1 && htmlDoc.indexOf("50%") > -1);
  }

  /* ---------------- 身份（不预置默认教师） ---------------- */
  function testIdentity(api){
    ok("身份", "数据层已加载（mock / 服务器适配层）", !!api && typeof api.getIdentity === "function");
    if(!api || typeof api.getIdentity !== "function") return;
    var KEY = "cf_mock_identity_v1";
    var backup = null, had = false;
    try { backup = localStorage.getItem(KEY); had = backup !== null; } catch(e){}
    try {
      try { localStorage.removeItem(KEY); } catch(e){}
      eq("身份", "首次进入不预置身份（须自行选择）", api.getIdentity(), null);
      try { localStorage.setItem(KEY, JSON.stringify({role: "teacher", room: "ISAD", nickname: "丁老师（演示）"})); } catch(e){}
      eq("身份", "旧版默认教师种子视为未选择", api.getIdentity(), null);
      eq("身份", "旧种子已从本地存储清除", localStorage.getItem(KEY), null);
      api.setIdentity("student", "ISAD", "张三");
      var id = api.getIdentity();
      ok("身份", "选择学生后读取到学生身份", id && id.role === "student" && id.nickname === "张三");
      api.setIdentity("teacher", "ISAD", "王老师");
      id = api.getIdentity();
      ok("身份", "选择教师并填写姓名后读取到教师身份", id && id.role === "teacher" && id.nickname === "王老师");
      api.clearIdentity();
      eq("身份", "切换身份清空后回到未选择", api.getIdentity(), null);
      var CF = window.ClassFlow;
      ok("身份", "名单姓名匹配：忽略空白（如「 张 三 」匹配「张三」）", !!CF && CF.rosterNameMatch(" 张 三 ", ["张三", "李四"]) === true);
      ok("身份", "不在名单中的姓名不能进入（返回不匹配）", !!CF && CF.rosterNameMatch("王小明", ["张三", "李四"]) === false);
      ok("身份", "名单为空时任何姓名都不匹配（学生端不可进入）", !!CF && CF.rosterNameMatch("张三", []) === false);
      ok("身份", "数据层提供名单读取接口（学生端进入时校验）", typeof api.fetchRosterNames === "function");
    } finally {
      try {
        if(had) localStorage.setItem(KEY, backup);
        else localStorage.removeItem(KEY);
      } catch(e){}
    }
  }

  /* ---------------- 有效弹幕统计（同内容不同学生达标 +1） ---------------- */
  function testDanmaku(CF){
    function dm(name, content, hhmm, visible){
      return {nickname: name, content: content, created_at: "2026-12-18T" + hhmm + ":00+08:00", visible: visible !== false};
    }
    var rows = [
      dm("张三", "选B", "10:00"), dm("李四", "选B", "10:01"), dm("王五", "选B", "10:02"), dm("赵六", "选B", "10:04"),
      dm("张三", "不会", "10:03"), dm("李四", "不会", "10:03"),
      dm("张三", "问号", "10:02"), dm("李四", "问号", "10:02"), dm("王五", "问号", "10:02", false),
      dm("张三", "选B", "10:06"), dm("李四", "选B", "10:07"), dm("王五", "选B", "10:08"),
      dm("张三", "选C", "10:06"), dm("李四", "选C", "10:07"), dm("王五", "选C", "10:08"),
      dm("张三", "选B", "10:11"), dm("李四", "选B", "10:12")
    ];
    var r = CF.danmakuEffectiveStats(rows, 5, 3);
    var by = {};
    r.forEach(function(x){ by[x.name] = x; });
    eq("弹幕", "同内容 3 名不同学生在 5 分钟时段内各 +1（张三有效 3）", by["张三"].valid, 3);
    eq("弹幕", "同一学生同内容发多条只算 1 人且只 +1（张三 1/3）", (function(){
      var d = CF.danmakuEffectiveStats([
        dm("张三", "选B", "10:00"), dm("张三", "选B", "10:01"), dm("张三", "选B", "10:02"),
        dm("李四", "选B", "10:01"), dm("王五", "选B", "10:02")
      ], 5, 3)[0];
      return d.valid + "/" + d.total;
    })(), "1/3");
    eq("弹幕", "内容不同的弹幕不合并计数", CF.danmakuEffectiveStats([
      dm("张三", "选B", "10:00"), dm("李四", "选C", "10:01"), dm("王五", "选A", "10:02")
    ], 5, 3)[0].valid, 0);
    eq("弹幕", "同内容但不同学生不足 n 名不计", CF.danmakuEffectiveStats([
      dm("张三", "选B", "10:11"), dm("李四", "选B", "10:12")
    ], 5, 3)[0].valid, 0);
    ok("弹幕", "已隐藏弹幕不计人数（问号仅 2 名可见学生，不达标）", CF.danmakuEffectiveStats([
      dm("张三", "问号", "10:00"), dm("李四", "问号", "10:01"), dm("王五", "问号", "10:02", false)
    ], 5, 3).every(function(x){ return x.valid === 0; }));
    eq("弹幕", "结果按有效数降序（张三第一）", r[0].name, "张三");
    var r2 = CF.danmakuEffectiveStats(rows, 5, 2);
    var by2 = {};
    r2.forEach(function(x){ by2[x.name] = x; });
    eq("弹幕", "n=2 时 2 名不同学生同内容也达标（张三 6）", by2["张三"].valid, 6);
    var r3 = CF.danmakuEffectiveStats(rows, 1, 3);
    var by3 = {};
    r3.forEach(function(x){ by3[x.name] = x; });
    eq("弹幕", "m=1 时每分钟一段，同内容凑不足 3 人 → 全为 0", by3["张三"].valid, 0);
  }

  function run(){
    rows = []; pass = 0; fail = 0;
    var CF = window.ClassFlow;
    if(!CF){ return {error: "classflow.js 未加载：请确认本页与 classflow.js 的相对路径正确"}; }
    try {
      testHash(CF);
      testCode(CF);
      testRoster(CF);
      testStats(CF);
      testArchive(CF);
      testDedup(CF);
      testStem(CF);
      testSubjective(CF);
      testMulti(CF);
      testCheckin(CF);
      testDanmaku(CF);
      testIdentity(window.ClassFlowCloud);
    } catch(e){
      ok("套件", "执行期间未抛异常", false, e && e.message);
    }
    return {total: rows.length, passed: pass, failed: fail, rows: rows, at: new Date().toISOString()};
  }

  window.CF_SUITE = {run: run};
})();
