/* ===========================================================
   A4 答题统计 · 纯函数单元测试
   运行：node test/stats.test.js
   覆盖：去重口径、正确率、无效选项、空作答、CSV 内容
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
if(!CF || typeof CF.statsOf !== "function"){ console.error("无法加载 statsOf"); process.exit(1); }

/* ---- 去重与正确率 ---- */
console.log("\n[1] 同一昵称重复提交：按末次计票");
var rows = [
  {id: 1, display_name: "张三", choice: 0},
  {id: 2, display_name: "李四", choice: 1},
  {id: 3, display_name: "张三", choice: 1},
  {id: 4, display_name: "王五", choice: 0}
];
var s = CF.statsOf(rows, 0);
eq("有效作答（去重后）", s.total, 3);
eq("重复提交人次", s.dup, 1);
eq("A 选项人数", s.counts[0], 1);
eq("B 选项人数", s.counts[1], 2);
eq("正确答案为 A 时答对人数", s.correct, 1);
ok("张三按末次（B）计票", s.details.filter(function(d){ return d.name === "张三"; })[0].choice === 1);
ok("张三提交次数记为 2", s.details.filter(function(d){ return d.name === "张三"; })[0].attempts === 2);

console.log("\n[2] 答案不可用（列级权限拒绝）：不虚构正确率");
var s2 = CF.statsOf(rows, null);
eq("answerIndex 置空", s2.answerIndex, null);
eq("答对人数为 0", s2.correct, 0);
eq("人数统计不受影响", s2.counts[1], 2);

console.log("\n[3] 空作答：返回零值而非报错");
var s3 = CF.statsOf([], 2);
eq("有效作答为 0", s3.total, 0);
eq("四选项人数全 0", s3.counts.join(","), "0,0,0,0");
eq("明细为空", s3.details.length, 0);

console.log("\n[4] 非法选项值不计入，单独计数");
var s4 = CF.statsOf([
  {id: 1, display_name: "甲", choice: 0},
  {id: 2, display_name: "乙", choice: 9},
  {id: 3, display_name: "丙", choice: -1}
], 0);
eq("有效作答", s4.total, 1);
eq("无效选项条数", s4.invalid, 2);

console.log("\n[5] CSV 内容可复核");
var csv = CF.statsCsv(7, "需求分析, 的核心产出？", ["需求规格说明书", "项目计划", "", ""], s);
var lines = csv.split("\r\n");
eq("行数（表头 + 4 选项 + 4 汇总）", lines.length, 9);
ok("含逗号的题干被引号包裹", lines[1].indexOf('"需求分析, 的核心产出？"') > -1, lines[1]);
ok("A 行人数与占比正确", lines[1].indexOf(",A,需求规格说明书,1,") > -1, lines[1]);
ok("正确选项标「是」", lines[1].split(",").slice(-1)[0] === "是", lines[1]);
ok("含正确率汇总行", csv.indexOf("正确率") > -1 && csv.indexOf("1/3 = 33.3%") > -1);
ok("含重复提交行", csv.indexOf("重复提交人次（按末次计票）,1") > -1);

console.log("\n[6] 答案不可用时 CSV 如实写「不可用」");
var csv2 = CF.statsCsv(7, "题干", ["A", "B", "", ""], s2);
ok("正确率单元格为「不可用」", csv2.indexOf("正确率,不可用") > -1);
ok("正确答案单元格为「不可用」", csv2.indexOf("正确答案,不可用") > -1);

console.log("\n========================================");
console.log("通过 " + passed + " 项，失败 " + failed + " 项");
console.log("========================================");
process.exit(failed ? 1 : 0);
