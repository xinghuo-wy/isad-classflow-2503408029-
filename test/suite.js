/* ===========================================================
   ClassFlow 浏览器自测套件（无需 Node）
   覆盖四个模块的核心断言：名单校验 / 答题统计 / 数据仓归档 / 消息去重
   用法：打开 test/browser-suite.html，点「运行自测」
   说明：完整的 101 项断言仍由 test/*.test.js 在 Node 下执行；
         本套件是「人人可跑」的抽检版本，用于现场演示与截图留证。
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

  /* 20 行边界样本：2 个重复学号、2 个非法学号（含字母 / 7 位）、2 个缺专业 */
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

  function archiveCtx(){
    return {
      room: "ISAD", date: "2026-12-11", teacher: "丁老师（演示）",
      salt: "browser-suite-salt", archivedAt: "2026-12-11T12:00:00.000Z",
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

  function run(){
    rows = []; pass = 0; fail = 0;
    var CF = window.ClassFlow;
    if(!CF){ return {error: "classflow.js 未加载：请确认本页与 classflow.js 的相对路径正确"}; }

    /* ---- 哈希与脱敏 ---- */
    eq("哈希", "空串的 SHA-256", CF.sha256Hex(""),
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    eq("哈希", "abc 的 SHA-256", CF.sha256Hex("abc"),
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    eq("脱敏", "10 位学号打码", CF.maskStudentId("2503408029"), "2503****29");
    eq("脱敏", "短学号全遮蔽", CF.maskStudentId("12345"), "*****");
    eq("脱敏", "studentKey 长度", CF.studentKeyOf("2503408029", "s").length, 16);
    ok("脱敏", "同号同盐结果一致", CF.studentKeyOf("2503408029", "s") === CF.studentKeyOf("2503408029", "s"));
    ok("脱敏", "换盐后结果不同", CF.studentKeyOf("2503408029", "s") !== CF.studentKeyOf("2503408029", "s2"));

    /* ---- 教师口令 ---- */
    eq("口令", "默认口令为 123456", CF.defaultTeacherCode(), "123456");
    ok("口令", "错误口令被拒绝", CF.verifyTeacherCode("definitely-wrong") === false);
    ok("口令", "空口令被拒绝", CF.verifyTeacherCode("") === false);

    /* ---- 名单校验 ---- */
    var parsed = CF.parseText(SAMPLE);
    var mapping = CF.guessMapping(parsed);
    var res = CF.validateRoster(parsed, mapping, []);
    eq("名单", "解析行数（不含表头）", parsed.rows.length, 20);
    eq("名单", "学号列映射索引", mapping.学号, 1);
    eq("名单", "可导入行数", res.counts.ok, 16);
    eq("名单", "跳过行数", res.counts.skipped, 4);
    eq("名单", "其中重复", res.counts.dup, 2);
    eq("名单", "其中格式非法", res.counts.format, 2);
    eq("名单", "专业缺失行数", res.majorMissing, 2);
    eq("名单", "首行重复提示行号", res.skipped[0].line, 8);
    ok("名单", "重复原因含「与第 3 行相同」", res.skipped[0].reason.indexOf("第 3 行") > -1, res.skipped[0].reason);
    eq("名单", "首次出现行被标记 dup-first", res.marks[3].type, "dup-first");
    eq("名单", "专业缺省填「未填写」", res.ok.filter(function(r){ return r.major === "未填写"; }).length, 2);

    var noSid = CF.validateRoster(parsed, {姓名: 2}, []);
    eq("名单", "未映射学号列时不误判", noSid.counts.ok, 20);
    var withEmpty = CF.parseText("序号,学号,姓名\n1,2503408001,张三\n2,,,\n");
    eq("名单", "空行单独计数", CF.validateRoster(withEmpty, CF.guessMapping(withEmpty), []).counts.empty, 1);
    var append = CF.validateRoster(parsed, mapping, [{学号: "2503408003"}]);
    ok("名单", "追加模式识别与现有名单重复",
      append.skipped.some(function(s){ return s.reason.indexOf("已存在于现有名单") > -1; }));

    /* ---- 答题统计 ---- */
    var s = CF.statsOf([
      {id: 1, display_name: "张三", choice: 0},
      {id: 2, display_name: "李四", choice: 1},
      {id: 3, display_name: "张三", choice: 1},
      {id: 4, display_name: "王五", choice: 0}
    ], 0);
    eq("统计", "有效作答（去重后）", s.total, 3);
    eq("统计", "重复提交人次", s.dup, 1);
    eq("统计", "B 选项人数", s.counts[1], 2);
    eq("统计", "答对人数", s.correct, 1);
    eq("统计", "答案不可用时置空", CF.statsOf([{id: 1, display_name: "甲", choice: 0}], null).answerIndex, null);
    eq("统计", "空作答不报错", CF.statsOf([], 0).total, 0);
    eq("统计", "非法选项单独计数", CF.statsOf([{id: 1, display_name: "甲", choice: 9}], 0).invalid, 1);

    var csv = CF.statsCsv(7, "需求分析, 的核心产出？", ["需求规格说明书", "项目计划", "", ""], s);
    eq("统计", "CSV 行数", csv.split("\r\n").length, 9);
    ok("统计", "含逗号的题干被引号包裹", csv.indexOf('"需求分析, 的核心产出？"') > -1);
    ok("统计", "含正确率汇总行", csv.indexOf("正确率") > -1 && csv.indexOf("1/3 = 33.3%") > -1);

    /* ---- 数据仓归档 ---- */
    var a = CF.buildArchiveFiles(archiveCtx());
    var files = a.files;
    var all = Object.keys(files).map(function(k){ return files[k]; }).join("\n");
    eq("归档", "目录命名", a.dir, "data/classroom/2026-12-11-ISAD");
    eq("归档", "文件个数", Object.keys(files).length, 6);
    eq("归档", "原始学号出现次数", all.indexOf("2503408029") > -1 ? 1 : 0, 0);
    ok("归档", "出现打码学号 2503****29", all.indexOf("2503****29") > -1);
    eq("归档", "meta 声明盐值不入仓", a.meta.privacy.saltStored, false);
    var snap = JSON.parse(files[a.dir + "/roster.snapshot.json"]);
    eq("归档", "名单快照人数", snap.count, 4);
    ok("归档", "快照主键与函数计算一致",
      snap.students[3].studentKey === CF.studentKeyOf("2503408029", "browser-suite-salt"));
    var ansLines = files[a.dir + "/answers.jsonl"].trim().split("\n").map(function(l){ return JSON.parse(l); });
    eq("归档", "答卷保留全部提交", ansLines.length, 3);
    eq("归档", "第二次提交 attemptNo", ansLines[2].attemptNo, 2);
    var sum = JSON.parse(files[a.dir + "/summary.json"]);
    eq("归档", "出勤率", sum.attendance.出勤率, "50%");
    eq("归档", "正确率（张三末次改 B）", sum.questions.perQuestion["7"].correctRate, "0%");
    var a2 = CF.buildArchiveFiles(archiveCtx());
    eq("归档", "同数据幂等键稳定", a2.idempotencyKey, a.idempotencyKey);
    var ctx3 = archiveCtx();
    ctx3.danmaku.push({id: 3, nickname: "赵六", content: "新弹幕", visible: true, created_at: "2026-12-11T01:06:00Z"});
    ok("归档", "数据变化后幂等键改变", CF.buildArchiveFiles(ctx3).idempotencyKey !== a.idempotencyKey);
    var empty = CF.buildArchiveFiles({room: "T1", date: "2026-12-12", roster: {students: []}, danmaku: [], questions: [], answers: {}});
    eq("归档", "空课堂仍生成 6 个文件", Object.keys(empty.files).length, 6);
    eq("归档", "空课堂出勤率", empty.summary.attendance.出勤率, "0%");

    /* ---- 消息去重 ---- */
    var seen = {};
    eq("去重", "首批去重后条数", CF.takeFresh([{id: 1}, {id: 2}, {id: 1}], seen).length, 2);
    eq("去重", "重叠窗口只取新增", CF.takeFresh([{id: 1}, {id: 2}, {id: 3}], seen).length, 1);
    eq("去重", "同一 id 再次为空", CF.takeFresh([{id: 3}, {id: 2}], seen).length, 0);
    eq("去重", "null 入参不抛错", CF.takeFresh(null, {}).length, 0);
    eq("去重", "缺 id 行被忽略", CF.takeFresh([{content: "x"}, {id: 9}], {}).length, 1);

    return {total: rows.length, passed: pass, failed: fail, rows: rows, at: new Date().toISOString()};
  }

  window.CF_SUITE = {run: run};
})();
