/* ===========================================================
   生成自测证据文件：05-实施成果/自测结果.md
   运行：node tools/run-tests.js

   说明：断言只有一份，即 test/suite.js；本脚本是它在命令行的执行通道，
         同一份文件也在 demo.html 里由浏览器直接运行（无需 Node）。
         因此不存在第二套断言，证据文件也不会与页面结果不一致。
   =========================================================== */
"use strict";

var fs = require("fs");
var path = require("path");
var vm = require("vm");

var ROOT = path.join(__dirname, "..");
var OUT = path.join(ROOT, "05-实施成果", "自测结果.md");

function runSuite(){
  var store = {};
  var sandbox = {
    console: console, setTimeout: setTimeout, clearTimeout: clearTimeout,
    document: {
      addEventListener: function(){}, querySelector: function(){ return null; },
      querySelectorAll: function(){ return []; },
      createElement: function(){ return {style: {}, addEventListener: function(){}, appendChild: function(){}}; }
    },
    localStorage: {
      getItem: function(k){ return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem: function(k, v){ store[k] = String(v); },
      removeItem: function(k){ delete store[k]; }
    },
    navigator: {userAgent: "node/" + process.version}
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  /* 与 demo.html 相同的加载顺序：数据层（本地 mock）→ 业务逻辑 → 断言 */
  vm.runInContext(fs.readFileSync(path.join(ROOT, "mock", "cloud-mock.js"), "utf8"), sandbox, {filename: "mock/cloud-mock.js"});
  vm.runInContext(fs.readFileSync(path.join(ROOT, "classflow.js"), "utf8"), sandbox, {filename: "classflow.js"});
  vm.runInContext(fs.readFileSync(path.join(ROOT, "test", "suite.js"), "utf8"), sandbox, {filename: "suite.js"});
  if(!sandbox.CF_SUITE) throw new Error("test/suite.js 未导出 window.CF_SUITE");
  return sandbox.CF_SUITE.run();
}

var r = runSuite();
if(r.error) { console.error(r.error); process.exit(1); }

var modules = {};
r.rows.forEach(function(x){
  if(!modules[x.module]) modules[x.module] = {pass: 0, fail: 0};
  x.ok ? modules[x.module].pass++ : modules[x.module].fail++;
});

var lines = [];
lines.push("# 自测结果（自动生成）");
lines.push("");
lines.push("> 本文件由 `node tools/run-tests.js` 采集真实运行结果，未手工编辑；");
lines.push("> 断言源为唯一一份 `test/suite.js`，浏览器入口 `demo.html` 跑的是同一个文件。");
lines.push("");
lines.push("| 项目 | 内容 |");
lines.push("| --- | --- |");
lines.push("| 生成时间 | " + new Date().toISOString().replace("T", " ").slice(0, 19) + " |");
lines.push("| 运行环境 | Node " + process.version + "（" + process.platform + " " + process.arch + "） |");
lines.push("| 断言源 | `test/suite.js`（" + r.total + " 项） |");
lines.push("| 结果 | 通过 " + r.passed + "，失败 " + r.failed + " |");
lines.push("");
lines.push("## 一、按模块汇总");
lines.push("");
lines.push("| 模块 | 覆盖范围 | 断言 | 通过 | 失败 |");
lines.push("| --- | --- | --- | --- | --- |");
var scope = {
  "哈希": "SHA-256 与 Node 原生一致、学号脱敏、studentKey",
  "口令": "默认口令、错误口令拒绝",
  "名单": "学号格式、重复检测与行号、专业缺省、追加模式、空行",
  "统计": "末次计票、正确率、无效选项、空状态、CSV 内容",
  "归档": "目录命名、脱敏、跨表主键、JSONL、出勤率、幂等键",
  "去重": "批次内去重、补拉重叠、异常入参、双集合隔离",
  "身份": "首次不预置身份、旧默认教师种子清理、选择/切换/清空、名单姓名匹配与名单读取接口",
  "弹幕": "有效弹幕统计：滑动窗口、阈值、隐藏排除、排序"
};
Object.keys(modules).forEach(function(m){
  var x = modules[m];
  lines.push("| " + m + " | " + (scope[m] || "") + " | " + (x.pass + x.fail) + " | " + x.pass + " | " + x.fail + " |");
});
lines.push("");
lines.push("## 二、逐条断言明细");
lines.push("");
lines.push("| 模块 | 断言 | 结果 | 期望 / 实际 |");
lines.push("| --- | --- | --- | --- |");
r.rows.forEach(function(x){
  lines.push("| " + x.module + " | " + x.name + " | " + (x.ok ? "通过" : "失败") + " | " +
    (x.ok ? x.expect : ("期望 " + x.expect + " / 实际 " + x.actual)) + " |");
});
lines.push("");
lines.push("## 三、复算方法");
lines.push("");
lines.push("```bash");
lines.push("cd isad-classflow-2503408029");
lines.push("node tools/run-tests.js");
lines.push("```");
lines.push("");
lines.push("不装 Node 也可复算：双击 `demo.html` → 点「运行自测」，跑的是同一份 `test/suite.js`。");

fs.mkdirSync(path.dirname(OUT), {recursive: true});
fs.writeFileSync(OUT, lines.join("\n") + "\n", "utf8");
console.log("已生成 " + path.relative(ROOT, OUT));
console.log("断言 " + r.total + " 项：通过 " + r.passed + "，失败 " + r.failed);
if(r.failed) process.exit(1);
