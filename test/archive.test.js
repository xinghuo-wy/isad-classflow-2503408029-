/* ===========================================================
   课堂数据仓 · 归档纯函数单元测试
   运行：node test/archive.test.js
   覆盖：目录命名、学号脱敏（原文不得出现）、跨表主键一致性、
         JSONL 行数与 attemptNo、出勤率与正确率、幂等键稳定性
   =========================================================== */
"use strict";

var fs = require("fs");
var path = require("path");
var vm = require("vm");

var SRC = path.join(__dirname, "..", "classflow.js");
var passed = 0, failed = 0;
function ok(name, cond, extra){
  if(cond){ passed++; console.log("  PASS  " + name); }
  else { failed++; console.log("  FAIL  " + name + (extra ? "  -> " + extra : "")); }
}
function eq(name, actual, expected){
  ok(name + " = " + JSON.stringify(expected), actual === expected, "实际为 " + JSON.stringify(actual));
}

var sandbox = {
  console: console,
  setTimeout: setTimeout,
  clearTimeout: clearTimeout,
  document: {
    addEventListener: function(){},
    querySelector: function(){ return null; },
    querySelectorAll: function(){ return []; },
    createElement: function(){ return {style:{}, addEventListener:function(){}, appendChild:function(){}}; }
  },
  localStorage: { getItem: function(){ return null; }, setItem: function(){}, removeItem: function(){} }
};
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(SRC, "utf8"), sandbox, { filename: "classflow.js" });

var CF = sandbox.window.ClassFlow;
if(!CF || typeof CF.buildArchiveFiles !== "function"){ console.error("无法加载 buildArchiveFiles"); process.exit(1); }

/* ---- 构造一节课的数据 ---- */
var ctx = {
  room: "ISAD",
  date: "2026-12-11",
  teacher: "丁老师（演示）",
  salt: "test-salt-001",
  archivedAt: "2026-12-11T12:00:00.000Z",
  roster: {
    course: "信息系统分析与设计",
    updatedAt: "2026/12/11 19:00:00",
    students: [
      {序号: 1, 学号: "2503408001", 姓名: "张三", 专业: "信息资源管理", 状态: "正常", 备注: ""},
      {序号: 2, 学号: "2503408002", 姓名: "李四", 专业: "图书馆学", 状态: "迟到", 备注: "地铁延误"},
      {序号: 3, 学号: "2503408003", 姓名: "王五", 专业: "未填写", 状态: "缺勤", 备注: ""},
      {序号: 4, 学号: "2503408029", 姓名: "王宇", 专业: "档案学", 状态: "请假", 备注: ""}
    ]
  },
  danmaku: [
    {id: 1, nickname: "李四", content: "老师，B 选项是不是有问题？", visible: true, created_at: "2026-12-11T01:00:00Z"},
    {id: 2, nickname: "王五", content: "同意楼上", visible: false, created_at: "2026-12-11T01:01:00Z"}
  ],
  questions: [{id: 7, stem: "需求分析阶段的核心产出是什么？", options: JSON.stringify(["需求规格说明书", "项目计划", "测试报告"]),
    answer_index: 0, explanation: "第 3 章", published: true, created_at: "2026-12-11T01:02:00Z"}],
  answers: {
    7: [
      {id: 11, question_id: 7, display_name: "张三", choice: 0, created_at: "2026-12-11T01:03:00Z"},
      {id: 12, question_id: 7, display_name: "李四", choice: 1, created_at: "2026-12-11T01:04:00Z"},
      {id: 13, question_id: 7, display_name: "张三", choice: 1, created_at: "2026-12-11T01:05:00Z"}
    ]
  }
};

var a = CF.buildArchiveFiles(ctx);
var files = a.files;

console.log("\n[1] 目录与文件清单");
eq("目录按「日期-课堂号」命名", a.dir, "data/classroom/2026-12-11-ISAD");
eq("文件个数", Object.keys(files).length, 6);
["meta.json", "roster.snapshot.json", "danmaku.jsonl", "questions.jsonl", "answers.jsonl", "summary.json"].forEach(function(n){
  ok("包含 " + n, typeof files[a.dir + "/" + n] === "string");
});

console.log("\n[2] 隐私：原始学号不得出现");
var all = Object.keys(files).map(function(k){ return files[k]; }).join("\n");
ok("不含完整学号 2503408029", all.indexOf("2503408029") === -1);
ok("不含完整学号 2503408001", all.indexOf("2503408001") === -1);
ok("含打码学号 2503****29", all.indexOf("2503****29") > -1);
eq("meta 声明盐值不入仓", a.meta.privacy.saltStored, false);

console.log("\n[3] 跨表主键一致且随盐变化");
var snap = JSON.parse(files[a.dir + "/roster.snapshot.json"]);
eq("名单快照人数", snap.count, 4);
var keyOf = function(sid){ return CF.studentKeyOf(sid, "test-salt-001"); };
ok("快照中的 studentKey 与函数计算结果一致", snap.students[3].studentKey === keyOf("2503408029"));
ok("不同学号得到不同 key", keyOf("2503408001") !== keyOf("2503408002"));
ok("换盐后 key 变化", keyOf("2503408029") !== CF.studentKeyOf("2503408029", "another-salt"));
eq("key 长度 16", keyOf("2503408029").length, 16);

console.log("\n[4] JSONL 追加格式与 attemptNo");
var dmLines = files[a.dir + "/danmaku.jsonl"].trim().split("\n");
eq("弹幕行数", dmLines.length, 2);
var dm0 = JSON.parse(dmLines[0]);
ok("弹幕字段含 id/nickname/content/visible/createdAt",
  dm0.id === 1 && dm0.nickname === "李四" && dm0.visible === true && !!dm0.createdAt);
var ansLines = files[a.dir + "/answers.jsonl"].trim().split("\n");
eq("答卷行数（保留全部提交）", ansLines.length, 3);
var ans = ansLines.map(function(l){ return JSON.parse(l); });
eq("张三第 1 次提交 attemptNo", ans.filter(function(x){ return x.displayName === "张三"; })[0].attemptNo, 1);
eq("张三第 2 次提交 attemptNo", ans.filter(function(x){ return x.displayName === "张三"; })[1].attemptNo, 2);

console.log("\n[5] 统计摘要口径");
var sum = JSON.parse(files[a.dir + "/summary.json"]);
eq("出勤率（正常+迟到）/总数", sum.attendance.出勤率, "50%");
eq("缺勤人数", sum.attendance.缺勤, 1);
eq("弹幕总数", sum.danmaku.total, 2);
eq("可见弹幕数", sum.danmaku.visible, 1);
eq("有效作答（去重后）", sum.questions.perQuestion["7"].total, 2);
/* 张三末次改选 B，李四也选 B → 无人选 A，正确答案 A 时答对 0 人 */
eq("答对人数（张三末次为 B）", sum.questions.perQuestion["7"].correct, 0);
eq("正确率", sum.questions.perQuestion["7"].correctRate, "0%");
eq("B 选项人数", sum.questions.perQuestion["7"].counts[1], 2);

console.log("\n[6] 幂等键");
var a2 = CF.buildArchiveFiles(JSON.parse(JSON.stringify(ctx)));
eq("同数据两次生成幂等键相同", a2.idempotencyKey, a.idempotencyKey);
var ctx3 = JSON.parse(JSON.stringify(ctx));
ctx3.danmaku.push({id: 3, nickname: "赵六", content: "新弹幕", visible: true, created_at: "2026-12-11T01:06:00Z"});
ok("数据变化后幂等键改变", CF.buildArchiveFiles(ctx3).idempotencyKey !== a.idempotencyKey);
eq("幂等键长度 16", a.idempotencyKey.length, 16);

console.log("\n[7] 空课堂不报错");
var empty = CF.buildArchiveFiles({room: "T1", date: "2026-12-12", roster: {students: []}, danmaku: [], questions: [], answers: {}});
eq("空课堂仍生成 6 个文件", Object.keys(empty.files).length, 6);
eq("空课堂出勤率", empty.summary.attendance.出勤率, "0%");
eq("空课堂弹幕行内容为空串", empty.files[empty.dir + "/danmaku.jsonl"], "");

console.log("\n========================================");
console.log("通过 " + passed + " 项，失败 " + failed + " 项");
console.log("========================================");
process.exit(failed ? 1 : 0);
