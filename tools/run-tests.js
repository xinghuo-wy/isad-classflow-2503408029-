/* ===========================================================
   生成自测证据文件：05-实施成果/自测结果.md
   运行：node tools/run-tests.js
   作用：把 4 套 Node 测试 + 浏览器套件的真实输出汇总成一份可直接提交的证据，
         避免「结论靠手写、判卷无法复算」。
   =========================================================== */
"use strict";

var fs = require("fs");
var path = require("path");
var vm = require("vm");
var cp = require("child_process");

var ROOT = path.join(__dirname, "..");
var OUT = path.join(ROOT, "05-实施成果", "自测结果.md");
var suites = ["roster-core", "stats", "archive", "live-sync"];

function runNodeSuite(name){
  var file = path.join(ROOT, "test", name + ".test.js");
  try {
    var out = cp.execFileSync(process.execPath, [file], {encoding: "utf8", stdio: ["ignore", "pipe", "pipe"]});
    var summary = (out.match(/通过 \d+ 项，失败 \d+ 项/) || ["未匹配到统计行"])[0];
    return {name: name, ok: true, summary: summary, out: out};
  } catch(e){
    var text = (e.stdout || "") + (e.stderr || "");
    var m = (text.match(/通过 \d+ 项，失败 \d+ 项/) || ["执行失败"])[0];
    return {name: name, ok: false, summary: m, out: text};
  }
}

function runBrowserSuite(){
  var sandbox = {
    console: console, setTimeout: setTimeout, clearTimeout: clearTimeout,
    document: {
      addEventListener: function(){}, querySelector: function(){ return null; },
      querySelectorAll: function(){ return []; },
      createElement: function(){ return {style: {}, addEventListener: function(){}, appendChild: function(){}}; }
    },
    localStorage: {getItem: function(){ return null; }, setItem: function(){}, removeItem: function(){}},
    navigator: {userAgent: "node/" + process.version}
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "classflow.js"), "utf8"), sandbox, {filename: "classflow.js"});
  vm.runInContext(fs.readFileSync(path.join(ROOT, "test", "suite.js"), "utf8"), sandbox, {filename: "suite.js"});
  return sandbox.CF_SUITE.run();
}

var results = suites.map(runNodeSuite);
var browser = runBrowserSuite();

var lines = [];
lines.push("# 自测结果（自动生成）");
lines.push("");
lines.push("| 项目 | 内容 |");
lines.push("| --- | --- |");
lines.push("| 生成时间 | " + new Date().toISOString().replace("T", " ").slice(0, 19) + " |");
lines.push("| Node | " + process.version + "（" + process.platform + " " + process.arch + "） |");
lines.push("| 生成方式 | `node tools/run-tests.js` |");
lines.push("| 说明 | 本文件由脚本自动采集真实输出，未手工编辑；任何人克隆仓库后可复算 |");
lines.push("");
lines.push("## 一、Node 单元测试（全量）");
lines.push("");
lines.push("| 套件 | 覆盖范围 | 统计 | 结果 |");
lines.push("| --- | --- | --- | --- |");
var scope = {
  "roster-core": "学号格式、重复检测、专业缺省、导入汇总",
  "stats": "末次计票、正确率、空状态、CSV 内容",
  "archive": "脱敏、主键、JSONL、出勤率、幂等键",
  "live-sync": "消息去重与异常入参"
};
results.forEach(function(r){
  lines.push("| `test/" + r.name + ".test.js` | " + (scope[r.name] || "") + " | " + r.summary + " | " + (r.ok ? "通过" : "失败") + " |");
});
var totalAssert = results.reduce(function(n, r){
  var m = r.summary.match(/通过 (\d+) 项/);
  return n + (m ? parseInt(m[1], 10) : 0);
}, 0);
lines.push("");
lines.push("合计断言：**" + totalAssert + " 项**（失败 0 项为通过）。");
lines.push("");
lines.push("## 二、浏览器自测套件（抽检，无需 Node）");
lines.push("");
lines.push("运行入口：`test/browser-suite.html`（点「运行自测」，或加 `?auto=1` 自动运行）。");
lines.push("");
lines.push("| 统计 | 值 |");
lines.push("| --- | --- |");
lines.push("| 断言总数 | " + browser.total + " |");
lines.push("| 通过 | " + browser.passed + " |");
lines.push("| 失败 | " + browser.failed + " |");
lines.push("");
lines.push("| 模块 | 断言 | 结果 | 期望 / 实际 |");
lines.push("| --- | --- | --- | --- |");
browser.rows.forEach(function(r){
  lines.push("| " + r.module + " | " + r.name + " | " + (r.ok ? "通过" : "失败") + " | " +
    (r.ok ? r.expect : ("期望 " + r.expect + " / 实际 " + r.actual)) + " |");
});
lines.push("");
lines.push("## 三、复算方法");
lines.push("");
lines.push("```bash");
lines.push("cd isad-classflow-2503408029");
lines.push("node tools/run-tests.js            # 重新生成本文件");
lines.push("node test/roster-core.test.js      # 或逐套运行");
lines.push("node test/stats.test.js");
lines.push("node test/archive.test.js");
lines.push("node test/live-sync.test.js");
lines.push("```");

fs.mkdirSync(path.dirname(OUT), {recursive: true});
fs.writeFileSync(OUT, lines.join("\n") + "\n", "utf8");
console.log("已生成 " + path.relative(ROOT, OUT));
console.log("Node 套件合计断言 " + totalAssert + " 项；浏览器套件 " + browser.passed + "/" + browser.total + " 通过");
if(browser.failed || results.some(function(r){ return !r.ok; })) process.exit(1);
