/* ===========================================================
   生成样例归档（用于演示字段口径与 git diff 效果）
   运行：node test/gen-sample.js
   说明：直接调用 classflow.js 里的 buildArchiveFiles，保证样例与运行时
         产物是同一套代码生成的，不存在「文档一套、实现一套」。
   =========================================================== */
"use strict";

var fs = require("fs");
var path = require("path");
var vm = require("vm");

var ROOT = path.join(__dirname, "..");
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
vm.runInContext(fs.readFileSync(path.join(ROOT, "classflow.js"), "utf8"), sandbox, { filename: "classflow.js" });
var CF = sandbox.window.ClassFlow;

var t = "2026-12-11T11:00:00.000Z";
var ctx = {
  room: "ISAD",
  date: "2026-12-11",
  teacher: "丁老师（演示）",
  salt: "sample-salt-2026",
  archivedAt: "2026-12-11T12:00:00.000Z",
  roster: {
    course: "信息系统分析与设计",
    updatedAt: "2026/12/11 19:30:00",
    students: [
      {序号: 1, 学号: "2503408001", 姓名: "张三", 专业: "信息资源管理", 状态: "正常", 备注: ""},
      {序号: 2, 学号: "2503408002", 姓名: "李四", 专业: "图书馆学", 状态: "正常", 备注: ""},
      {序号: 3, 学号: "2503408003", 姓名: "王五", 专业: "档案学", 状态: "迟到", 备注: "地铁延误 10 分钟"},
      {序号: 4, 学号: "2503408004", 姓名: "赵六", 专业: "未填写", 状态: "请假", 备注: "已提交假条"},
      {序号: 5, 学号: "2503408005", 姓名: "钱七", 专业: "信息资源管理", 状态: "缺勤", 备注: ""},
      {序号: 6, 学号: "2503408006", 姓名: "孙八", 专业: "图书馆学", 状态: "正常", 备注: ""}
    ]
  },
  danmaku: [
    {id: 1, nickname: "李四", content: "老师，B 选项和题干对不上", visible: true, created_at: t},
    {id: 2, nickname: "王五", content: "同意，核心产出应该只有一项", visible: true, created_at: t},
    {id: 3, nickname: "钱七", content: "这段能再讲一遍吗", visible: false, created_at: t}
  ],
  questions: [{
    id: 1, stem: "需求分析阶段的核心产出是什么？",
    options: JSON.stringify(["需求规格说明书", "项目计划", "测试报告", "用户手册"]),
    answer_index: 0, explanation: "第 3 章：需求规格说明书是需求分析的正式交付物。",
    published: true, created_at: t
  }],
  answers: {
    1: [
      {id: 11, question_id: 1, display_name: "张三", choice: 0, created_at: t},
      {id: 12, question_id: 1, display_name: "李四", choice: 0, created_at: t},
      {id: 13, question_id: 1, display_name: "王五", choice: 1, created_at: t},
      {id: 14, question_id: 1, display_name: "孙八", choice: 0, created_at: t},
      {id: 15, question_id: 1, display_name: "王五", choice: 0, created_at: t}
    ]
  }
};

var a = CF.buildArchiveFiles(ctx);
Object.keys(a.files).forEach(function(p){
  var abs = path.join(ROOT, p);
  fs.mkdirSync(path.dirname(abs), {recursive: true});
  fs.writeFileSync(abs, a.files[p], "utf8");
  console.log("写入 " + p + "  (" + a.files[p].length + " 字节)");
});
console.log("\n幂等键 " + a.idempotencyKey + " · 出勤率 " + a.summary.attendance.出勤率);
