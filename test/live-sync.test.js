/* ===========================================================
   A2 云端互动可靠性 · 消息去重单元测试
   运行：node test/live-sync.test.js
   说明：轮询调度、降级提示与定时器叠加涉及浏览器定时器与 DOM，
         这三项在 mock/lab.html 中做人工实测（见 06-测试报告.md TC-A2-03/04）；
         此处专门验证可自动化的去重口径。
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
if(!CF || typeof CF.takeFresh !== "function"){ console.error("无法加载 takeFresh"); process.exit(1); }

console.log("\n[1] 同一批次内重复 id 只取一次");
var seen = {};
var batch = [{id: 1, content: "a"}, {id: 2, content: "b"}, {id: 1, content: "a"}];
var fresh = CF.takeFresh(batch, seen);
eq("首次拉取条数", fresh.length, 2);
eq("保留顺序", fresh.map(function(x){ return x.id; }).join(","), "1,2");

console.log("\n[2] 重复拉取（补拉重叠窗口）不产生重复消息");
var again = CF.takeFresh([{id: 1}, {id: 2}, {id: 3}], seen);
eq("第二次只取新增", again.length, 1);
eq("新增 id 为 3", again[0].id, 3);

console.log("\n[3] 同一 id 再次出现视为已见");
eq("第三次拉取为空", CF.takeFresh([{id: 3}, {id: 2}], seen).length, 0);

console.log("\n[4] 异常入参不抛错");
eq("空数组", CF.takeFresh([], {}).length, 0);
eq("null 入参", CF.takeFresh(null, {}).length, 0);
eq("缺 id 的行被忽略", CF.takeFresh([{content: "x"}, {id: 9}], {}).length, 1);

console.log("\n[5] 两套去重集合互不影响（弹幕 / 题目）");
var dmSeen = {}, qSeen = {};
CF.takeFresh([{id: 1}], dmSeen);
eq("题目集合仍为空", CF.takeFresh([{id: 1}], qSeen).length, 1);

console.log("\n========================================");
console.log("通过 " + passed + " 项，失败 " + failed + " 项");
console.log("========================================");
process.exit(failed ? 1 : 0);
