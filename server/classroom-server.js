/* ===========================================================
   ClassFlow 局域网课堂服务器（零依赖，仅用 Node.js 内置模块）
   用途：在教室电脑上跑一个共享后端，全班（~100 人）通过同一 Wi-Fi / 校园网
        访问教师机 IP 即可实时互动（弹幕、随堂题、答题统计、签到）。
   启动：node server/classroom-server.js   （或双击根目录「启动课堂服务器.cmd」）
   数据：server/classroom-db.json（自动生成，含学生昵称/答案，已在 .gitignore 中）
   接口：与 mock/cloud-mock.js 的 ClassFlowCloud 接口一一对应；/demo.html 由本服务
        注入 cloud-http.js 替代 mock/cloud-mock.js。
   =========================================================== */
"use strict";

var http = require("http");
var fs = require("fs");
var path = require("path");
var os = require("os");
var child_process = require("child_process");

var ROOT = path.resolve(__dirname, "..");
var DB_FILE = path.join(__dirname, "classroom-db.json");
var PORT = parseInt(process.env.PORT || "8080", 10);
var HOST = process.env.HOST || "0.0.0.0";

function nowIso(){ return new Date().toISOString(); }
function trim(v){ return String(v == null ? "" : v).trim(); }
function todayStr(){
  var d = new Date();
  function p(n){ return (n < 10 ? "0" : "") + n; }
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
}

/* ---------------- 数据存储（内存 + JSON 文件） ---------------- */
function emptyDb(){
  return {
    seq: 0,
    danmaku: [],
    questions: [],
    answers: [],
    checkins: [],
    checkinState: {date: "", session: 1, active: false, openedAt: null, closedAt: null},
    roster: {names: [], updated_at: ""}
  };
}
var db = emptyDb();
try {
  if(fs.existsSync(DB_FILE)){
    var parsed = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
    if(parsed && typeof parsed === "object"){ db = Object.assign(emptyDb(), parsed); }
  }
} catch(e){ console.error("读取数据文件失败，将使用空数据：", e.message); db = emptyDb(); }
if(!Array.isArray(db.danmaku)) db.danmaku = [];
if(!Array.isArray(db.questions)) db.questions = [];
if(!Array.isArray(db.answers)) db.answers = [];
if(!Array.isArray(db.checkins)) db.checkins = [];
if(!db.checkinState || typeof db.checkinState !== "object") db.checkinState = {date: "", session: 1, active: false, openedAt: null, closedAt: null};
if(!(db.checkinState.session >= 1)) db.checkinState.session = 1;
if(!(db.seq >= 0)) db.seq = 0;
if(!db.roster || typeof db.roster !== "object") db.roster = {names: [], updated_at: ""};
if(!Array.isArray(db.roster.names)) db.roster.names = [];
db.roster.names = db.roster.names.map(function(n){ return trim(n); }).filter(function(n, i, arr){ return !!n && arr.indexOf(n) === i; });

function save(){
  try {
    var tmp = DB_FILE + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(db), "utf8");
    fs.renameSync(tmp, DB_FILE);
  } catch(e){ console.error("写入数据文件失败：", e.message); }
}

/* ---------------- 请求辅助 ---------------- */
function actor(req){
  var role = String(req.headers["x-cf-role"] || "");
  return {role: role};
}
function needTeacher(req){
  if(actor(req).role !== "teacher"){ throw new Error("仅教师可执行该操作"); }
}
function sendJson(res, status, obj){
  var buf = Buffer.from(JSON.stringify(obj), "utf8");
  res.writeHead(status, {"Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Content-Length": buf.length});
  res.end(buf);
}
function ok(res, data){ sendJson(res, 200, {ok: true, data: data}); }
function fail(res, err, status){
  sendJson(res, status || 400, {ok: false, error: (err && err.message) ? err.message : String(err)});
}
function readBody(req){
  return new Promise(function(resolve, reject){
    var chunks = [], size = 0, LIMIT = 12 * 1024 * 1024;
    req.on("data", function(c){
      size += c.length;
      if(size > LIMIT){ reject(new Error("请求体过大")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", function(){
      if(!chunks.length){ resolve({}); return; }
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
      catch(e){ reject(new Error("请求体不是合法 JSON")); }
    });
    req.on("error", reject);
  });
}
function parseOpts(raw){
  if(Array.isArray(raw)) return raw;
  try { var a = JSON.parse(raw || "[]"); return Array.isArray(a) ? a : []; } catch(e){ return []; }
}

/* ---------------- 接口逻辑（与 mock/cloud-mock.js 语义保持一致） ---------------- */
var api = {};
api["GET /api/ping"] = function(){ return {pong: true, time: nowIso()}; };

/* 首页展示「学生访问地址」：返回本机全部局域网 IPv4 对应的学生端网址 */
api["GET /api/lan"] = function(){
  var ips = lanAddresses();
  return {
    port: PORT,
    ips: ips,
    urls: ips.map(function(ip){ return "http://" + ip + ":" + PORT + "/demo.html"; })
  };
};

/* --- 弹幕 --- */
api["POST /api/danmaku"] = function(req, body){
  var content = trim(body.content).slice(0, 200);
  var nickname = trim(body.nickname) || "同学";
  if(!content) throw new Error("弹幕内容不能为空");
  var row = {id: ++db.seq, room: "ISAD", content: content, nickname: nickname, visible: true, created_at: nowIso()};
  db.danmaku.push(row); save();
  return [{id: row.id, content: row.content, nickname: row.nickname, created_at: row.created_at}];
};
api["GET /api/danmaku"] = function(req, body, q){
  var since = parseInt(q.get("since") || "0", 10) || 0;
  var lim = Math.min(parseInt(q.get("limit") || "50", 10) || 50, 100);
  return db.danmaku.filter(function(d){ return d.id > since; })
    .sort(function(a, b){ return a.id - b.id; }).slice(0, lim);
};
api["POST /api/danmaku/hide"] = function(req, body){
  needTeacher(req);
  var id = String(body.id);
  db.danmaku.forEach(function(d){ if(String(d.id) === id) d.visible = false; });
  save();
  return [{id: parseInt(id, 10), visible: false}];
};

/* --- 题目 --- */
function nextQuestionId(){
  var max = 0;
  db.questions.forEach(function(q){ var n = parseInt(q.id, 10) || 0; if(n > max) max = n; });
  return max + 1;
}
api["POST /api/questions"] = function(req, body){
  needTeacher(req);
  var stem = trim(body.stem).slice(0, 400000);
  if(!stem) throw new Error("题干不能为空");
  var opts = Array.isArray(body.options) ? body.options : [];
  var rawIdx = Array.isArray(body.answer_indexes)
    ? body.answer_indexes.map(function(x){ return parseInt(x, 10); }).filter(function(x){ return x >= 0 && x < 5; })
    : [];
  var multi = !!body.multi || rawIdx.length > 1;
  var ai = (body.answer_index === -1) ? -1
    : (body.answer_index === -2) ? -2
    : (parseInt(body.answer_index, 10) >= 0 ? parseInt(body.answer_index, 10) : 0);
  if(ai === -2 || multi){
    multi = true; ai = -2;
    if(!rawIdx.length) rawIdx = [0];
  } else if(ai >= 0 && !rawIdx.length){
    rawIdx = [ai];
  }
  var row = {
    id: nextQuestionId(),
    stem: stem,
    options: JSON.stringify(opts.map(function(o){ return trim(o).slice(0, 120); }).filter(Boolean)),
    answer_index: ai,
    answer_indexes: rawIdx,
    multi: multi,
    explanation: trim(body.explanation || "").slice(0, 500),
    published: true,
    created_at: nowIso()
  };
  db.questions.push(row); save();
  return [{id: row.id, stem: row.stem, options: row.options, multi: row.multi, published: row.published, created_at: row.created_at}];
};
api["GET /api/questions"] = function(req, body, q){
  var since = parseInt(q.get("since") || "0", 10) || 0;
  return db.questions.filter(function(x){ return x.published && x.id > since; })
    .sort(function(a, b){ return a.id - b.id; })
    .map(function(x){ return {id: x.id, room: "ISAD", stem: x.stem, options: x.options, multi: !!x.multi, published: x.published, created_at: x.created_at}; });
};
api["POST /api/questions/withdraw"] = function(req, body){
  needTeacher(req);
  var id = String(body.id);
  db.questions.forEach(function(x){ if(String(x.id) === id) x.published = false; });
  save();
  return [{id: parseInt(id, 10), published: false}];
};
api["GET /api/questions/keys"] = function(req){
  needTeacher(req);
  return db.questions.slice().sort(function(a, b){ return a.id - b.id; }).map(function(x){
    return {id: x.id, answer_index: x.answer_index,
      answer_indexes: x.answer_indexes || (x.answer_index >= 0 ? [x.answer_index] : []), multi: !!x.multi};
  });
};

/* --- 答卷 --- */
api["POST /api/answers"] = function(req, body){
  var qid = parseInt(body.question_id, 10);
  if(!qid) throw new Error("作答无效");
  var choice = body.choice;
  var name = trim(body.display_name) || (body.nickname ? trim(body.nickname) : "");
  if(!name) throw new Error("请先进入课堂");
  var isMulti = Array.isArray(choice);
  var isText = typeof choice === "string";
  var choices = null, idx = null, text = null;
  if(isMulti){
    choices = choice.map(function(x){ return parseInt(x, 10); })
      .filter(function(x, i, a){ return x >= 0 && x < 5 && a.indexOf(x) === i; }).sort();
    if(!choices.length) throw new Error("作答无效");
  } else if(isText){
    text = trim(choice).slice(0, 1000);
    if(!text) throw new Error("答案不能为空");
  } else {
    idx = parseInt(choice, 10);
    if(!(idx >= 0 && idx < 5)) throw new Error("作答无效");
  }
  var row = {id: ++db.seq, question_id: qid, room: "ISAD", display_name: name,
    choice: idx, choices: choices, text: text, created_at: nowIso()};
  db.answers.push(row); save();
  return [{id: row.id, question_id: qid, choice: idx, choices: choices, text: text, created_at: row.created_at}];
};
function mapAnswer(a){
  return {id: a.id, question_id: a.question_id, display_name: a.display_name, choice: a.choice,
    choices: a.choices || null, text: a.text != null ? a.text : null, created_at: a.created_at};
}
api["GET /api/answers"] = function(req, body, q){
  var qid = parseInt(q.get("question_id") || "0", 10);
  return db.answers.filter(function(a){ return a.question_id === qid; })
    .sort(function(a, b){ return a.id - b.id; }).map(mapAnswer);
};
api["GET /api/answers/all"] = function(req){
  needTeacher(req);
  return db.answers.slice().sort(function(a, b){ return a.id - b.id; }).map(mapAnswer);
};

/* --- 课堂签到（一天多次课按场次隔离） --- */
function getCheckinState(){
  var d = todayStr();
  var sameDay = db.checkinState.date === d;
  return {room: "ISAD", date: d, session: sameDay ? (db.checkinState.session || 1) : 1,
    active: !!(sameDay && db.checkinState.active),
    openedAt: sameDay ? (db.checkinState.openedAt || null) : null,
    closedAt: sameDay ? (db.checkinState.closedAt || null) : null};
}
api["GET /api/checkin/state"] = function(){ return getCheckinState(); };
api["POST /api/checkin/open"] = function(req){
  needTeacher(req);
  var d = todayStr();
  if(db.checkinState.active && db.checkinState.date === d){
    return {room: "ISAD", date: d, session: db.checkinState.session || 1, active: true, openedAt: db.checkinState.openedAt || null};
  }
  var next = (db.checkinState.date === d) ? ((db.checkinState.session || 0) + 1) : 1;
  db.checkinState = {date: d, session: next, active: true, openedAt: nowIso(), closedAt: null};
  save();
  return {room: "ISAD", date: d, session: next, active: true, openedAt: db.checkinState.openedAt};
};
api["POST /api/checkin/close"] = function(req){
  needTeacher(req);
  db.checkinState.active = false;
  db.checkinState.closedAt = nowIso();
  if(!db.checkinState.date) db.checkinState.date = todayStr();
  save();
  return {room: "ISAD", date: db.checkinState.date, session: db.checkinState.session || 1, active: false, closedAt: db.checkinState.closedAt};
};
api["POST /api/checkin/submit"] = function(req, body){
  var d = todayStr();
  if(!(db.checkinState.active && db.checkinState.date === d)) throw new Error("签到未开始或已结束");
  var nm = trim(body.nickname);
  if(!nm) throw new Error("请先进入课堂");
  var sess = db.checkinState.session || 1;
  var exists = db.checkins.some(function(c){
    return c.date === d && (c.session || 1) === sess && c.nickname === nm;
  });
  if(exists) throw new Error("本次签到已签到，无需重复签到");
  var row = {id: ++db.seq, room: "ISAD", date: d, session: sess, nickname: nm, status: "signed", manual: false, created_at: nowIso()};
  db.checkins.push(row); save();
  return {id: row.id, room: "ISAD", date: row.date, session: row.session, nickname: row.nickname, status: row.status, manual: false, created_at: row.created_at};
};
api["GET /api/checkin/records"] = function(req, body, q){
  var d = trim(q.get("date")) || todayStr();
  var sessRaw = q.get("session");
  var sess = (sessRaw === null || sessRaw === "") ? null : (parseInt(sessRaw, 10) || 1);
  return db.checkins.filter(function(c){
    return c.date === d && (sess === null || (c.session || 1) === sess);
  }).sort(function(a, b){ return (a.id || 0) - (b.id || 0); }).map(function(c){
    return {id: c.id, room: "ISAD", date: c.date, session: c.session || 1, nickname: c.nickname,
      status: c.status, manual: !!c.manual, created_at: c.created_at};
  });
};
api["POST /api/checkin/mark"] = function(req, body){
  needTeacher(req);
  var d = todayStr();
  if(db.checkinState.date !== d) throw new Error("今日尚未发起签到");
  var sess = db.checkinState.session || 1;
  var nm = trim(body.nickname);
  if(!nm) throw new Error("姓名不能为空");
  var idx = -1;
  db.checkins.forEach(function(c, i){
    if(c.date === d && (c.session || 1) === sess && c.nickname === nm) idx = i;
  });
  if(body.present === false){
    if(idx > -1){ db.checkins.splice(idx, 1); save(); }
    return {ok: true, nickname: nm, present: false};
  }
  if(idx > -1) return {ok: true, nickname: nm, present: true};
  db.checkins.push({id: ++db.seq, room: "ISAD", date: d, session: sess, nickname: nm, status: "signed", manual: true, created_at: nowIso()});
  save();
  return {ok: true, nickname: nm, present: true};
};

/* --- 教师本机写入（/api/write；仅回环地址可用） --- */
function isLoopback(req){
  var a = (req.socket && req.socket.remoteAddress) || "";
  return a === "127.0.0.1" || a === "::1" || a === "::ffff:127.0.0.1";
}
api["POST /api/write"] = function(req, body){
  if(!isLoopback(req)) throw new Error("仅教师本机（localhost）可写入本地目录");
  var folder = trim(body.folder);
  var ALLOWED = ["课堂记录", "答题记录", "签到记录", "弹幕记录", "名单记录"];
  if(ALLOWED.indexOf(folder) < 0) throw new Error("不允许写入该目录：" + folder);
  var files = body.files || {};
  var count = 0, failed = [];
  Object.keys(files).forEach(function(rel){
    var name = String(rel || "");
    if(!name || name.indexOf("..") > -1 || name.charAt(0) === "/" || name.indexOf("\\") > -1 || name.indexOf(":") > -1){
      failed.push(name); return;
    }
    var dest = path.normalize(path.join(ROOT, folder, name));
    var base = path.normalize(path.join(ROOT, folder));
    if(dest.indexOf(base + path.sep) !== 0){ failed.push(name); return; }
    try {
      fs.mkdirSync(path.dirname(dest), {recursive: true});
      var v = files[rel];
      if(v && typeof v === "object" && typeof v.__b64 === "string"){
        fs.writeFileSync(dest, Buffer.from(v.__b64, "base64"));
      } else {
        fs.writeFileSync(dest, String(v), "utf8");
      }
      count++;
    } catch(e){ failed.push(name); }
  });
  return {ok: true, count: count, failed: failed, folder: folder};
};

/* --- 管理：清理所有交互记录（弹幕 / 题目 / 答卷 / 签到） --- */
/* --- 名单（学生端进入校验；教师端导入名单后同步，清除名单时推送空数组） --- */
api["GET /api/roster"] = function(){
  return {names: db.roster.names.slice(), updated_at: db.roster.updated_at || ""};
};
api["POST /api/roster"] = function(req, body){
  needTeacher(req);
  var list = [], seen = {};
  (Array.isArray(body && body.names) ? body.names : []).forEach(function(n){
    var s = trim(n);
    if(!s || seen[s]) return;
    seen[s] = true;
    list.push(s);
  });
  db.roster = {names: list, updated_at: nowIso()};
  save();
  return {ok: true, count: list.length, updated_at: db.roster.updated_at};
};

api["POST /api/admin/clear"] = function(req){
  needTeacher(req);
  db.seq = 0;
  db.danmaku = [];
  db.questions = [];
  db.answers = [];
  db.checkins = [];
  db.checkinState = {date: "", session: 1, active: false, openedAt: null, closedAt: null};
  save();
  return {ok: true};
};

/* ---------------- HTTP 服务：API + 静态文件 ---------------- */
var MIME = {
  ".html": "text/html; charset=utf-8", ".htm": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8", ".csv": "text/csv; charset=utf-8",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
  ".svg": "image/svg+xml", ".ico": "image/x-icon", ".webp": "image/webp",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf"
};

function serveStatic(req, res, pathname){
  if(pathname === "/"){ res.writeHead(302, {Location: "/demo.html"}); res.end(); return; }
  var rel = decodeURIComponent(pathname);
  /* 禁止访问服务端目录、数据文件与隐藏文件 */
  if(rel.indexOf("/server/") === 0 || rel === "/server" || /\/\./.test(rel) || rel.indexOf("classroom-db") > -1){
    res.writeHead(403, {"Content-Type": "text/plain; charset=utf-8"}); res.end("Forbidden"); return;
  }
  var file = path.normalize(path.join(ROOT, rel));
  if(file.indexOf(ROOT) !== 0){ res.writeHead(403); res.end("Forbidden"); return; }
  fs.stat(file, function(err, st){
    if(err || !st.isFile()){ res.writeHead(404, {"Content-Type": "text/plain; charset=utf-8"}); res.end("Not Found"); return; }
    var ext = path.extname(file).toLowerCase();
    /* HTML 页面在服务器模式下统一改用本地课堂服务器数据层：
       - demo.html：mock/cloud-mock.js → cloud-http.js
       - 教材页 / 其他页面：classflow-cloud.js（旧云端）→ cloud-http.js（本地服务器） */
    if(ext === ".html"){
      fs.readFile(file, "utf8", function(e2, html){
        if(e2){ res.writeHead(500); res.end("Read error"); return; }
        var out = html;
        if(rel === "/demo.html"){
          out = out.replace('<script src="mock/cloud-mock.js"></script>', '<script src="cloud-http.js"></script>');
          if(out === html){
            out = out.replace("</head>", '<script src="cloud-http.js"></script>\n</head>');
          }
        }
        out = out.replace(/classflow-cloud\.js/g, "cloud-http.js");
        var buf = Buffer.from(out, "utf8");
        res.writeHead(200, {"Content-Type": MIME[".html"], "Cache-Control": "no-store", "Content-Length": buf.length});
        res.end(buf);
      });
      return;
    }
    var stream = fs.createReadStream(file);
    res.writeHead(200, {"Content-Type": MIME[ext] || "application/octet-stream", "Cache-Control": "no-store"});
    stream.pipe(res);
    stream.on("error", function(){ res.end(); });
  });
}

var server = http.createServer(function(req, res){
  var u;
  try { u = new URL(req.url, "http://" + (req.headers.host || "localhost")); }
  catch(e){ res.writeHead(400); res.end("Bad Request"); return; }
  var pathname = u.pathname;
  if(pathname.indexOf("/api/") === 0){
    var key = req.method + " " + pathname;
    var handler = api[key];
    if(!handler){ fail(res, new Error("接口不存在：" + key), 404); return; }
    var q = u.searchParams;
    function run(body){
      try {
        var out = handler(req, body || {}, q);
        if(pathname === "/api/write"){
          sendJson(res, 200, out);
        } else {
          ok(res, out);
        }
      } catch(err){ fail(res, err, 400); }
    }
    if(req.method === "GET" || req.method === "HEAD"){ run({}); }
    else {
      readBody(req).then(run).catch(function(err){ fail(res, err, 400); });
    }
    return;
  }
  serveStatic(req, res, pathname);
});

function lanAddresses(){
  var out = [];
  var ifaces = os.networkInterfaces();
  Object.keys(ifaces).forEach(function(name){
    (ifaces[name] || []).forEach(function(x){
      if(x.family === "IPv4" && !x.internal) out.push(x.address);
    });
  });
  return out;
}

server.listen(PORT, HOST, function(){
  var ips = lanAddresses();
  console.log("==================================================");
  console.log("  ClassFlow 局域网课堂服务器已启动");
  console.log("==================================================");
  console.log("  教师本机打开： http://localhost:" + PORT + "/demo.html");
  if(ips.length){
    console.log("  学生端打开（同一 Wi-Fi / 校园网）：");
    ips.forEach(function(ip){ console.log("    http://" + ip + ":" + PORT + "/demo.html"); });
    console.log("  提示：多个地址时请选与学生同网段的那个；首次运行请允许 Node.js 通过防火墙。");
  } else {
    console.log("  未检测到局域网 IP（仅本机可用）。");
  }
  console.log("  数据文件：" + DB_FILE);
  console.log("  停止服务：在此窗口按 Ctrl+C（或直接关闭窗口）");
  console.log("==================================================");
  if(process.argv.indexOf("--no-open") < 0 && process.platform === "win32"){
    try {
      child_process.spawn("cmd.exe", ["/c", "start", "", "http://localhost:" + PORT + "/demo.html"], {detached: true, stdio: "ignore"}).unref();
    } catch(e){}
  }
});
server.on("error", function(err){
  if(err && err.code === "EADDRINUSE"){
    console.error("端口 " + PORT + " 已被占用。可先关闭占用程序，或设置环境变量 PORT=8081 后重启。");
  } else {
    console.error("服务器启动失败：", err && err.message);
  }
  process.exit(1);
});
