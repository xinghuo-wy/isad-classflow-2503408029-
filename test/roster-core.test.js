/* ===========================================================
   A1 名单导入健壮性 · 纯函数单元测试
   运行：node test/roster-core.test.js
   说明：classflow.js 是浏览器 IIFE，这里用最小 DOM 桩把它加载进 vm，
         直接调用 window.ClassFlow.validateRoster / validateStudentId，
         保证「测试的代码就是要发布的代码」，不做任何复制。
   =========================================================== */
"use strict";

var fs = require("fs");
var path = require("path");
var vm = require("vm");

var ROOT = path.join(__dirname, "..");
var SRC = path.join(ROOT, "classflow.js");
var FIXTURE = path.join(__dirname, "fixtures", "roster-boundary.csv");

var passed = 0, failed = 0;
function ok(name, cond, extra){
  if(cond){ passed++; console.log("  PASS  " + name); }
  else { failed++; console.log("  FAIL  " + name + (extra ? "  -> " + extra : "")); }
}
function eq(name, actual, expected){
  ok(name + " = " + JSON.stringify(expected), actual === expected, "实际为 " + JSON.stringify(actual));
}

/* ---- 加载被测代码 ---- */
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
if(!CF || typeof CF.validateRoster !== "function"){
  console.error("无法加载 window.ClassFlow.validateRoster，请检查 classflow.js 的导出段");
  process.exit(1);
}

/* ---- 学号格式 ---- */
console.log("\n[1] validateStudentId 格式判定");
eq("10 位数字合法", CF.validateStudentId("2503408029"), true);
eq("8 位数字合法", CF.validateStudentId("25034080"), true);
eq("12 位数字合法", CF.validateStudentId("250340802900"), true);
eq("7 位数字非法", CF.validateStudentId("2503408"), false);
eq("13 位数字非法", CF.validateStudentId("2503408029001"), false);
eq("含字母非法", CF.validateStudentId("25034080A1"), false);
eq("含空格非法", CF.validateStudentId("25034080 29"), false);
eq("空值非法", CF.validateStudentId(""), false);

/* ---- 20 行边界样本 ---- */
console.log("\n[2] 20 行边界样本：重复 2 / 格式 2 / 缺专业 2");
var text = fs.readFileSync(FIXTURE, "utf8");
var parsed = CF.parseText(text);
var mapping = CF.guessMapping(parsed);
eq("解析行数（不含表头）", parsed.rows.length, 20);
eq("识别到表头", parsed.hasHeader, true);
eq("学号列映射到索引 1", mapping.学号, 1);
eq("专业列映射到索引 3", mapping.专业, 3);

var res = CF.validateRoster(parsed, mapping, []);
eq("可导入行数", res.counts.ok, 16);
eq("跳过行数", res.counts.skipped, 4);
eq("其中重复", res.counts.dup, 2);
eq("其中格式非法", res.counts.format, 2);
eq("专业缺失行数", res.majorMissing, 2);

console.log("\n[3] 行号与原因可追溯");
var dup = res.skipped.filter(function(s){ return s.reason.indexOf("重复") > -1; });
eq("重复行数", dup.length, 2);
ok("第 8 行报「与第 3 行相同」", dup[0].line === 8 && dup[0].reason.indexOf("第 3 行") > -1, dup[0].reason);
ok("第 17 行报「与第 2 行相同」", dup[1].line === 17 && dup[1].reason.indexOf("第 2 行") > -1, dup[1].reason);
eq("首次出现的第 3 行被标记 dup-first", res.marks[3].type, "dup-first");
eq("首次出现的第 2 行被标记 dup-first", res.marks[2].type, "dup-first");
var bad = res.skipped.filter(function(s){ return s.reason.indexOf("格式非法") > -1; });
ok("格式非法行号为 10 与 18", bad[0].line === 10 && bad[1].line === 18, JSON.stringify(bad.map(function(b){ return b.line; })));

console.log("\n[4] 缺省值规范化");
var noMajor = res.ok.filter(function(r){ return r.major === "未填写"; });
eq("专业为空填「未填写」的行数", noMajor.length, 2);
eq("首行姓名保留", res.ok[0].name, "张三");
eq("序号从 1 连续编号", res.ok[0].seq, 1);

console.log("\n[5] 追加模式：与现有名单去重");
var res2 = CF.validateRoster(parsed, mapping, [{学号:"2503408003"}]);
ok("与现有名单重复的行被跳过", res2.skipped.some(function(s){ return s.reason.indexOf("已存在于现有名单") > -1; }));
eq("追加模式下可导入行数", res2.counts.ok, 15);

console.log("\n[6] 未映射学号列：不误判，按行序生成占位学号");
var res3 = CF.validateRoster(parsed, {姓名:2}, []);
eq("全部行可导入", res3.counts.ok, 20);
eq("跳过 0 行", res3.counts.skipped, 0);
ok("占位学号形如「—1」", res3.ok[0].sid === "—1", res3.ok[0].sid);

console.log("\n[7] 边界：空行与全空映射");
var emptyParsed = CF.parseText("序号,学号,姓名\n1,2503408001,张三\n2,,,\n");
var res4 = CF.validateRoster(emptyParsed, CF.guessMapping(emptyParsed), []);
eq("空行计入 empty", res4.counts.empty, 1);
eq("有效行仍为 1", res4.counts.ok, 1);

/* ---- 汇总 ---- */
console.log("\n========================================");
console.log("通过 " + passed + " 项，失败 " + failed + " 项");
console.log("========================================");
process.exit(failed ? 1 : 0);
