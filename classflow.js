/* ===========================================================
   ClassFlow · 《信息系统分析与设计》课堂悬浮条
   功能：名单导入 / 考勤状态标记 / 选课名单.json 生成 · 弹幕 · 练习入口
   依赖：无（原生 JS）；样式见 style.css 末尾 ClassFlow 段
   =========================================================== */
(function(){
  "use strict";

  var STORE_KEY  = "isad_classflow_roster_v1";
  var SESSION_KEY = "isad_classflow_prompted_v1";
  /* 资源基址：按 classflow.js 自身所在目录计算，避免页面位于仓库根目录时
     "../vendor/…" 解析到站点之外（原实现在根 index.html 下会 404）。 */
  function scriptBase(){
    try {
      var s = document.currentScript;
      if(!s){
        var all = document.getElementsByTagName("script");
        s = all[all.length - 1];
      }
      var src = (s && s.src) || "";
      if(src) return src.replace(/[?#].*$/, "").replace(/[^/]*$/, "");
    } catch(e){}
    return "../";
  }
  var BASE = scriptBase();
  var ROSTER_URL = BASE + encodeURIComponent("选课名单.json");
  var XLSX_LIB = BASE + "vendor/xlsx.full.min.js";
  var REPO_FILE = "选课名单.json";
  var DB_NAME = "isad-classflow";
  var REPO_CFG_KEY = "isad_classflow_repo_cfg_v1";
  function repoCfg(){
    try {
      var raw = localStorage.getItem(REPO_CFG_KEY);
      var o = raw ? JSON.parse(raw) : null;
      if(o && o.owner && o.name) return {owner: o.owner, name: o.name, branch: trim(o.branch) || GH_BRANCH};
    } catch(e){}
    return {owner: "DSDH-Python", name: "ISAD", branch: GH_BRANCH};
  }
  function setRepoCfg(owner, name, branch){
    var o = {owner: trim(owner), name: trim(name), branch: trim(branch) || GH_BRANCH};
    try { localStorage.setItem(REPO_CFG_KEY, JSON.stringify(o)); } catch(e){}
    return o;
  }
  function ghApi(){ var c = repoCfg(); return "https://api.github.com/repos/" + c.owner + "/" + c.name; }
  function ownerRepoLabel(){ var c = repoCfg(); return c.owner + "/" + c.name; }
  var GH_BRANCH = "main";
  var GH_TOKEN_KEY = "isad_classflow_github_token_v1";
  var SUBMIT_KEY = "isad_classflow_submitted_v1";
  var CHECKIN_DEVICE_KEY = "isad_classflow_checkin_device_v1";
  var TEACHER_CODE_KEY = "isad_classflow_teacher_code_v1";
  var DM_ON_KEY = "isad_classflow_danmaku_on_v1";
  function readDanmakuOn(){
    try { return localStorage.getItem(DM_ON_KEY) !== "0"; } catch(e){ return true; }
  }
  var DEFAULT_TEACHER_CODE = "123456";
  var STATUS = ["正常", "请假", "缺勤", "迟到", "早退", "其他"];
  var STATUS_CODE = {"正常":"normal", "请假":"leave", "缺勤":"absent", "迟到":"late", "早退":"early", "其他":"other"};
  /* 学号规则：8–12 位纯数字（教务系统学号为 10 位，留出 8–12 的兼容区间） */
  var SID_RE = /^\d{8,12}$/;
  var MAJOR_FALLBACK = "未填写";
  var SEEDS = [
    "欢迎来到《信息系统分析与设计》课堂",
    "ClassFlow 弹幕已开启，请文明发言",
    "有疑问可以课后在课程仓库提 Issue",
    "第 1—9 章实验共用同一项目主线",
    "记得保存学习进度与练习证据"
  ];

  var state = {
    roster: {课程:"信息系统分析与设计", 更新时间:"", 学生:[]},
    modal: null,
    lastFocus: null,
    toastTimer: null,
    danmakuOn: readDanmakuOn(),
    danmakuTimer: null,
    rosterView: {filter:"全部", keyword:""},
    xlsxPromise: null,
    qImage: "",
    qForm: null,
    githubToken: "",
    recordRoot: null,
    apiWrite: null,
    live: {dmStop:null, qStop:null, cStop:null, lastDm:0, lastQ:0, currentQ:0, dmList:[], questions:[],
      running:false, room:"", fails:0, seenDm:{}, seenQ:{}, submitted:{}, multiPicks:{}, stuQuestions:[], subjDrafts:{},
      dmPrimed:false, dmPriming:false},
    checkin: {active:false, date:"", session:1, openedAt:null, records:[]},
    leavePicker: null
  };

  function cloud(){ return window.ClassFlowCloud || null; }

  /* ---------------- 通用工具 ---------------- */
  function esc(v){
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function trim(v){ return String(v == null ? "" : v).trim(); }
  /* ---- 题干中的图片：`![alt](data:image/...;base64,...)`，渲染为 <img>，导出/文本用 [图片] 占位 ---- */
  var STEM_IMG_RE = /!\[[^\]]*\]\(data:image\/[a-zA-Z0-9+.-]+;base64,[^)\s]+\)/g;
  function stemText(stem){ return String(stem == null ? "" : stem).replace(STEM_IMG_RE, "[图片]").replace(/\s+/g, " ").trim(); }
  function escStem(stem){
    var raw = String(stem == null ? "" : stem);
    var parts = raw.split(/(!\[[^\]]*\]\(data:image\/[a-zA-Z0-9+.-]+;base64,[^)\s]+\))/g);
    return parts.map(function(seg){
      var m = seg.match(/^!\[([^\]]*)\]\((data:image\/[a-zA-Z0-9+.-]+;base64,[^)\s]+)\)$/);
      if(m) return '<img class="cf-q-img" alt="' + esc(m[1]) + '" src="' + m[2] + '">';
      return esc(seg);
    }).join("");
  }
  function byId(id){ return document.getElementById(id); }
  function baseHref(){
    try { return decodeURIComponent(location.pathname).indexOf("html教材") > -1 ? "" : "../html教材/"; }
    catch(e){ return ""; }
  }
  function isHomepage(){
    return /index\.html$/.test(location.pathname) && decodeURIComponentSafe(location.pathname).indexOf("html教材") > -1;
  }
  function decodeURIComponentSafe(s){
    try { return decodeURIComponent(s); } catch(e){ return s; }
  }
  function toast(msg, type){
    var t = byId("cfToast");
    if(!t){
      t = document.createElement("div");
      t.id = "cfToast";
      t.className = "cf-toast";
      t.setAttribute("role", "status");
      t.setAttribute("aria-live", "polite");
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.className = "cf-toast show" + (type ? " " + type : "");
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function(){ t.className = "cf-toast"; }, 3200);
  }

  /* ---------------- 名单解析 ---------------- */
  function detectDelimiter(line){
    var s = String(line || "");
    var tabs = (s.match(/\t/g) || []).length;
    var commas = (s.match(/,/g) || []).length;
    var cn = (s.match(/，/g) || []).length;
    var semi = (s.match(/;/g) || []).length;
    var best = null, max = 0;
    if(tabs > max){ best = "\t"; max = tabs; }
    if(commas > max){ best = ","; max = commas; }
    if(cn > max){ best = "，"; max = cn; }
    if(semi > max){ best = ";"; max = semi; }
    return best;
  }
  function parseCsvLine(line){
    var out = [], cur = "", quoted = false;
    for(var i = 0; i < line.length; i++){
      var c = line.charAt(i);
      if(c === '"'){
        if(quoted && line.charAt(i + 1) === '"'){ cur += '"'; i++; }
        else quoted = !quoted;
      }else if(c === "," && !quoted){
        out.push(cur.trim()); cur = "";
      }else cur += c;
    }
    out.push(cur.trim());
    return out;
  }
  function splitLine(line, delim){
    if(delim === null) return line.trim().split(/\s{2,}/).map(trim);
    if(delim === ",") return parseCsvLine(line);
    return line.split(delim).map(trim);
  }
  function pick(o, keys){
    for(var i = 0; i < keys.length; i++){
      var v = o[keys[i]];
      if(v !== undefined && v !== null && v !== "") return v;
    }
    return "";
  }
  function normalizeData(data){
    var arr = Array.isArray(data) ? data : ((data && (data.学生 || data.students || data.data)) || []);
    if(!Array.isArray(arr)) return [];
    return arr.map(function(o){
      return {
        序号: pick(o, ["序号", "no", "NO", "index", "order"]),
        学号: pick(o, ["学号", "studentId", "student_id", "sid", "id", "ID"]),
        姓名: pick(o, ["姓名", "name", "Name"]),
        专业: pick(o, ["专业", "major", "Major", "院系"]),
        状态: pick(o, ["状态", "status", "statusText"]),
        备注: pick(o, ["备注", "note", "remark"])
      };
    });
  }
  function parseRosterText(text){
    var t = String(text || "").trim();
    if(!t) return {header:[], rows:[], hasHeader:false};
    if(t.charAt(0) === "[" || t.charAt(0) === "{"){
      var data;
      try { data = JSON.parse(t); }
      catch(e){ throw new Error("JSON 解析失败：" + e.message); }
      var arr = normalizeData(data);
      if(!arr.length) throw new Error("JSON 中没有读到学生记录");
      var keys = ["序号", "学号", "姓名", "专业", "状态", "备注"];
      return {
        header: keys,
        rows: arr.map(function(s){ return keys.map(function(k){ return s[k] || ""; }); }),
        hasHeader: true,
        json: true
      };
    }
    var lines = t.split(/\r?\n/).filter(function(l){ return l.trim(); });
    var delim = detectDelimiter(lines[0]);
    var matrix = lines.map(function(l){ return splitLine(l, delim); });
    var width = 0;
    matrix.forEach(function(r){ if(r.length > width) width = r.length; });
    if(width > 12) width = 12;
    matrix.forEach(function(r){ while(r.length < width) r.push(""); });
    var hasHeader = matrix[0].some(function(c){
      return /学号|姓名|专业|序号|student|name|major|^id$|^no\.?$/i.test(trim(c));
    });
    var header = hasHeader ? matrix[0].slice(0, width) : [];
    if(!hasHeader){ for(var i = 0; i < width; i++) header.push("第" + (i + 1) + "列"); }
    var rows = hasHeader ? matrix.slice(1) : matrix;
    return {header:header, rows:rows, hasHeader:hasHeader, delimiter:delim};
  }
  function guessMapping(parsed){
    var g = {};
    var patterns = {
      学号: /学号|student\s*id|^id$|^sno$|^no\./i,
      姓名: /姓名|名字|^name$/i,
      专业: /专业|major|院系/i,
      状态: /状态|考勤|status/i,
      备注: /备注|说明|note|remark/i,
      序号: /序号|^no\.?$|编号|index|序/i
    };
    ["学号", "姓名", "专业", "状态", "备注", "序号"].forEach(function(k){
      for(var i = 0; i < parsed.header.length; i++){
        if(g[k] === undefined && patterns[k].test(trim(parsed.header[i]))) g[k] = i;
      }
    });
    if(!parsed.hasHeader){
      if(parsed.header.length >= 4){ g.序号 = 0; g.学号 = 1; g.姓名 = 2; g.专业 = 3; }
      else if(parsed.header.length === 3){ g.学号 = 0; g.姓名 = 1; g.专业 = 2; }
      else if(parsed.header.length === 2){ g.学号 = 0; g.姓名 = 1; }
    }
    return g;
  }

  /* ---------------- 名单数据质量校验（纯函数，无 DOM 依赖） ----------------
     说明：本段刻意不访问 document / localStorage，便于在 Node 中直接做单元测试
     （见 test/suite.js 名单模块）。行号按「原始文本行号」计，含表头行。 */
  function validateStudentId(sid){
    return SID_RE.test(trim(sid));
  }
  function validateRoster(parsed, mapping, existing){
    var rows = (parsed && parsed.rows) || [];
    var offset = parsed && parsed.hasHeader ? 1 : 0;
    var map = mapping || {};
    var checkSid = map.学号 !== undefined;
    var seen = {};
    (existing || []).forEach(function(s){
      var k = trim(s && s.学号);
      if(k && k.charAt(0) !== "—") seen[k] = {line: 0};
    });
    var out = {
      total: rows.length,
      ok: [],
      skipped: [],
      marks: {},
      counts: {ok:0, skipped:0, dup:0, format:0, missing:0, empty:0},
      majorMissing: 0
    };
    rows.forEach(function(row, i){
      var line = i + 1 + offset;
      var sid = checkSid ? trim(row[map.学号]) : "";
      var name = map.姓名 !== undefined ? trim(row[map.姓名]) : "";
      var major = map.专业 !== undefined ? trim(row[map.专业]) : "";
      var remark = map.备注 !== undefined ? trim(row[map.备注]) : "";
      var status = map.状态 !== undefined ? trim(row[map.状态]) : "";
      var no = map.序号 !== undefined ? trim(row[map.序号]) : "";

      function skip(reason, type, kind){
        out.skipped.push({line: line, sid: sid, name: name, reason: reason});
        out.marks[line] = {type: type, reason: reason};
        out.counts.skipped++;
        out.counts[kind]++;
      }

      if(!sid && !name){ skip("空行（学号与姓名均为空）", "empty", "empty"); return; }
      if(checkSid){
        if(!sid){ skip("缺少学号（该列有值才能导入）", "bad", "missing"); return; }
        if(!validateStudentId(sid)){ skip("学号格式非法（应为 8–12 位数字）", "bad", "format"); return; }
        if(seen[sid]){
          var firstLine = seen[sid].line;
          skip(firstLine
            ? ("学号重复（与第 " + firstLine + " 行相同）")
            : "学号已存在于现有名单", "dup", "dup");
          if(firstLine && out.marks[firstLine] && out.marks[firstLine].type === "ok"){
            out.marks[firstLine] = {type: "dup-first", reason: "学号在第 " + line + " 行重复出现"};
          }
          return;
        }
      }
      var rec = {
        line: line,
        seq: out.ok.length + 1,
        sid: sid || ("—" + (out.ok.length + 1)),
        name: name || "（未填）",
        major: major || MAJOR_FALLBACK,
        status: STATUS.indexOf(status) > -1 ? status : "正常",
        remark: remark,
        no: no
      };
      if(!major) out.majorMissing++;
      out.ok.push(rec);
      out.marks[line] = {type: "ok", majorMissing: !major};
      if(sid) seen[sid] = {line: line};
      out.counts.ok++;
    });
    return out;
  }

  /* ---------------- 存取与 JSON ---------------- */
  function loadLocal(){
    try {
      var raw = localStorage.getItem(STORE_KEY);
      var data = raw ? JSON.parse(raw) : null;
      return data && Array.isArray(data.学生) ? data : null;
    } catch(e){ return null; }
  }
  function saveLocal(){
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state.roster));
      return true;
    } catch(e){
      toast("本机存储不可用，状态可能无法保留", "warn");
      return false;
    }
  }
  function hasRoster(){ return state.roster.学生.length > 0; }
  function rosterJson(){
    return JSON.stringify({
      课程: state.roster.课程 || "信息系统分析与设计",
      更新时间: state.roster.更新时间 || "",
      学生: state.roster.学生.map(function(s){
        return {
          序号: Number(s.序号) || 0,
          学号: String(s.学号 || ""),
          姓名: String(s.姓名 || ""),
          专业: String(s.专业 || ""),
          状态: STATUS.indexOf(s.状态) > -1 ? s.状态 : "正常",
          备注: String(s.备注 || "")
        };
      })
    }, null, 2);
  }
  function downloadJson(text){
    try {
      var blob = new Blob([text], {type:"application/json;charset=utf-8"});
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "选课名单.json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function(){ URL.revokeObjectURL(url); }, 1500);
      return true;
    } catch(e){ return false; }
  }
  /* ---- 导出到仓库：绑定目录后可一键写入 ---- */
  function openDb(){
    return new Promise(function(resolve, reject){
      if(!window.indexedDB){ reject(new Error("浏览器不支持目录记忆")); return; }
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function(){ req.result.createObjectStore("settings"); };
      req.onsuccess = function(){ resolve(req.result); };
      req.onerror = function(){ reject(req.error || new Error("数据库打开失败")); };
    });
  }
  /* 本地写接口：由「启动课堂服务器.cmd」启动的服务提供，直接在仓库里创建
     课堂记录/ 与 答题记录/，因此无需目录选择器。file:// 或纯静态托管时不可用，
     此时自动退回「选择目录 / 下载」路径。 */
  function probeApi(){
    return fetch(BASE + "api/ping", {cache:"no-store"})
      .then(function(r){ state.apiWrite = !!r.ok; return state.apiWrite; })
      .catch(function(){ state.apiWrite = false; return false; });
  }
  function apiAvailable(force){
    /* 只缓存「可用」；不可用时每次重探，避免服务后启动却一直被当成不可用 */
    if(!force && state.apiWrite === true) return Promise.resolve(true);
    return probeApi().then(function(ok){ refreshRecordState(); return ok; });
  }
  function apiWriteFiles(folder, files){
    return fetch(BASE + "api/write", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({folder: folder, files: files})
    }).then(function(r){
      if(!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function(res){
      if(!res || !res.ok) throw new Error((res && res.error) || "写入失败");
      return res;
    });
  }
  function getSetting(key){
    return openDb().then(function(db){
      return new Promise(function(resolve, reject){
        var req = db.transaction("settings", "readonly").objectStore("settings").get(key);
        req.onsuccess = function(){ resolve(req.result || null); };
        req.onerror = function(){ reject(req.error); };
      });
    }).catch(function(){ return null; });
  }
  function setSetting(key, value){
    return openDb().then(function(db){
      return new Promise(function(resolve, reject){
        var tx = db.transaction("settings", "readwrite");
        tx.objectStore("settings").put(value, key);
        tx.oncomplete = function(){ resolve(true); };
        tx.onerror = function(){ reject(tx.error); };
      });
    }).catch(function(){ return false; });
  }
  /* ---------------- 记录写入：统一入口 ----------------
     三处写入（课堂记录 / 答题记录 / 名单记录）共用同一套规则：
     ① 默认写到项目内的同名子目录，由本地服务（/api/write）直写，不需要选择目录；
     ② 可一键切换到自定义目录，文件仍落在同名子目录下；
     ③ 两者都不可用时退化为下载。 */
  var RECORD_DIR = {archive: "课堂记录", answers: "答题记录", roster: "名单记录", checkin: "签到记录", danmaku: "弹幕记录"};

  function recordRootLabel(){
    if(state.recordRoot) return "自定义目录：" + esc(state.recordRoot.name || "已选择");
    if(state.apiWrite === true) return "项目内（<code>课堂记录/</code>、<code>答题记录/</code>、<code>签到记录/</code>、<code>弹幕记录/</code>、<code>名单记录/</code>）";
    return "项目内（未检测到本地服务，写入时会要求选择一次目录；建议用 <code>启动课堂服务器.cmd</code> 打开）";
  }
  function refreshRecordState(){
    ["cfArchiveDirState", "cfRepoState"].forEach(function(id){
      var el = byId(id);
      if(el) el.innerHTML = "保存位置：" + recordRootLabel();
    });
  }
  function restoreRecordRoot(){
    getSetting("recordRoot").then(function(h){ if(h) state.recordRoot = h; });
  }
  function toggleRecordRoot(){
    if(state.recordRoot){
      state.recordRoot = null;
      setSetting("recordRoot", null);
      toast("已切回项目内：课堂记录/、答题记录/、名单记录/");
      refreshRecordState();
      return;
    }
    if(!window.showDirectoryPicker){
      toast("当前浏览器不支持选择目录，保持项目内写入", "warn");
      return;
    }
    window.showDirectoryPicker({id:"isad-record-root", mode:"readwrite"}).then(function(picked){
      state.recordRoot = picked;
      return setSetting("recordRoot", picked);
    }).then(function(){
      toast("已切换到自定义目录：" + ((state.recordRoot && state.recordRoot.name) || "所选目录"));
      refreshRecordState();
    }).catch(function(e){
      if(e && e.name === "AbortError"){ toast("已取消", "warn"); return; }
      toast("选择目录失败：" + (e.message || "浏览器限制"), "warn");
    });
  }
  function writeRecords(folder, files){
    function writeToRoot(){
      var prefixed = {};
      Object.keys(files).forEach(function(k){ prefixed[folder + "/" + k] = files[k]; });
      return writeFilesUnder(state.recordRoot, prefixed).then(function(){
        return {count: Object.keys(files).length, target: (state.recordRoot.name || "所选目录") + "/" + folder};
      });
    }
    if(state.recordRoot) return writeToRoot();
    if(state.apiWrite === true){
      return apiWriteFiles(folder, files).then(function(res){
        return {count: res.count, target: folder};
      }).catch(function(err){
        /* 本地服务可能已停止（页面还开着）：重探一次；不可用则清标记并按无通道处理 */
        return probeApi().then(function(ok){
          if(ok) throw err;
          if(state.recordRoot) return writeToRoot();
          var e = new Error("NO_CHANNEL"); e.code = "NO_CHANNEL"; throw e;
        });
      });
    }
    var err = new Error("NO_CHANNEL");
    err.code = "NO_CHANNEL";
    return Promise.reject(err);
  }

  /* 无本地写服务且未选目录时的引导弹窗：启动服务 / 手动选目录 */
  function openSaveHelp(what){
    var body =
      '<p class="cf-sub">未能写入「' + esc(what) + '」：本地写服务不可用（本地服务未启动、已停止，或页面是以 file:// 直接打开的）。</p>' +
      '<p class="cf-sub">解决方式任选其一：</p>' +
      '<ol class="cf-sub" style="margin:4px 0 0 18px;line-height:1.8">' +
        '<li>双击项目根目录的 <code>启动课堂服务器.cmd</code> 启动课堂服务器，刷新页面后重试；</li>' +
        '<li>点击下方「选择保存目录」指定一个本机文件夹，选好后重新点一次保存。</li>' +
      '</ol>';
    var foot =
      '<button type="button" class="cf-btn" data-cf-modal="recordRoot">选择保存目录</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="close">关闭</button>';
    openModal("保存失败：本地服务不可用", body, foot);
  }

  function saveToRepo(){
    var text = rosterJson();
    if(!hasRoster()){ openImport(); return; }
    var ready = (state.apiWrite === true) ? Promise.resolve(true) : ensureRecordRoot();
    ready.then(function(ok){
      if(!ok){ openSaveHelp("选课名单.json"); return; }
      return writeRecords(RECORD_DIR.roster, {"选课名单.json": text}).then(function(res){
        toast("已写入 " + res.target + "/选课名单.json");
        refreshRecordState();
      });
    }).catch(function(err){
      if(err && err.code === "NO_CHANNEL"){ openSaveHelp("选课名单.json"); return; }
      toast("写入失败：" + (err.message || ""), "warn");
    });
  }
  function loadXlsxLib(){
    if(window.XLSX) return Promise.resolve(window.XLSX);
    if(state.xlsxPromise) return state.xlsxPromise;
    /* 先读本地 vendor（零依赖）；若取不到（本地服务未启动 / 路径不可达），
       回退到公共 CDN，避免「解析库加载失败」导致答题记录无法保存 */
    var urls = [XLSX_LIB, "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"];
    state.xlsxPromise = new Promise(function(resolve, reject){
      var i = 0;
      function loadNext(){
        if(i >= urls.length){ state.xlsxPromise = null; reject(new Error("解析库加载失败")); return; }
        var s = document.createElement("script");
        s.src = urls[i++];
        s.onload = function(){ window.XLSX ? resolve(window.XLSX) : loadNext(); };
        s.onerror = function(){ loadNext(); };
        document.head.appendChild(s);
      }
      loadNext();
    });
    return state.xlsxPromise;
  }
  function loadFromRepo(silent){
    return fetch(ROSTER_URL + "?t=" + Date.now(), {cache:"no-store"})
      .then(function(r){ if(!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function(data){
        var arr = normalizeData(data);
        if(!arr.length) throw new Error("仓库名单为空");
        state.roster.学生 = arr.map(function(s, i){
          return {
            序号: s.序号 || (i + 1),
            学号: trim(s.学号),
            姓名: trim(s.姓名),
            专业: trim(s.专业),
            状态: STATUS.indexOf(s.状态) > -1 ? s.状态 : "正常",
            备注: trim(s.备注)
          };
        });
        state.roster.更新时间 = (data && data.更新时间) || new Date().toLocaleString("zh-CN");
        saveLocal();
        pushRosterToServer(true, true);
        refreshRosterRows();
        if(!silent) toast("已从仓库载入 " + arr.length + " 人");
        return arr.length;
      })
      .catch(function(e){
        if(!silent) toast("读取仓库名单失败：" + e.message, "warn");
        throw e;
      });
  }

  /* ---------------- 上传到线上仓库（GitHub Contents API） ---------------- */
  function toBase64(str){
    if(window.TextEncoder){
      var bytes = new TextEncoder().encode(str), bin = "";
      for(var i = 0; i < bytes.length; i += 0x8000){
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      }
      return btoa(bin);
    }
    return btoa(unescape(encodeURIComponent(str)));
  }
  function ghHeaders(token){
    return {
      "Authorization": "Bearer " + token,
      "Accept": "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json"
    };
  }
  function ghPath(){ return encodeURIComponent(REPO_FILE); }
  function getRemoteSha(token, path){
    var p = String(path).split("/").map(encodeURIComponent).join("/");
    return fetch(ghApi() + "/contents/" + p + "?ref=" + repoCfg().branch, {headers:ghHeaders(token)})
      .then(function(r){
        if(r.status === 200) return r.json().then(function(j){ return j.sha || null; });
        if(r.status === 404) return null;
        if(r.status === 401) throw new Error("令牌无效或已过期");
        if(r.status === 403) throw new Error("没有访问权限或请求过于频繁");
        throw new Error("HTTP " + r.status);
      });
  }
  function putRemoteFile(token, path, text, sha, message){
    var p = String(path).split("/").map(encodeURIComponent).join("/");
    var payload = {message: message || ("ClassFlow: 更新 " + path), content: toBase64(text), branch: repoCfg().branch};
    if(sha) payload.sha = sha;
    return fetch(ghApi() + "/contents/" + p, {
      method:"PUT", headers:ghHeaders(token), body:JSON.stringify(payload)
    }).then(function(r){
      return r.json().then(function(j){
        var failed = (typeof r.status === "number") ? (r.status >= 400) : !r.ok;
        if(failed) throw new Error(j.message || ("HTTP " + (r.status || "")));
        return j;
      });
    });
  }
  function getOnlineSha(token){
    return getRemoteSha(token, REPO_FILE);
  }
  function putOnline(token, text, sha){
    return putRemoteFile(token, REPO_FILE, text, sha, "ClassFlow: 更新选课名单");
  }
  function getToken(){
    if(state.githubToken) return state.githubToken;
    try { return sessionStorage.getItem(GH_TOKEN_KEY) || ""; } catch(e){ return ""; }
  }
  function openUploadModal(){
    var token = getToken();
    var body =
      '<p class="cf-sub">当前仓库：<code>' + esc(repoCfg().owner + "/" + repoCfg().name) + '</code> → <code>' + REPO_FILE + '</code>（<code>' + esc(repoCfg().branch) + '</code> 分支）。</p>' +
      '<div class="cf-repo-cfg">' +
        '<label class="cf-field"><span>仓库 owner</span><input id="cfRepoOwner" type="text" placeholder="例如 xinghuo-wy" value="' + esc(repoCfg().owner) + '"></label>' +
        '<label class="cf-field"><span>仓库名</span><input id="cfRepoName" type="text" placeholder="例如 isad-classflow-2503408029" value="' + esc(repoCfg().name) + '"></label>' +
        '<button type="button" class="cf-btn ghost" data-cf-modal="saveRepo">保存仓库设置</button>' +
      '</div>' +
      '<label class="cf-field"><span>GitHub Personal Access Token</span>' +
        '<input type="password" id="cfToken" autocomplete="off" spellcheck="false" placeholder="ghp_… 或 github_pat_…" value="">' +
      '</label>' +
      '<p class="cf-sub">为降低凭据泄露风险，输入框不回填已保存的令牌；本次会话' + (token ? "已有令牌（可直接提交）" : "尚未保存令牌") + '。</p>' +
      '<label class="cf-check"><input type="checkbox" id="cfRememberToken"' + (token ? " checked" : "") + '> 本次会话记住令牌（只存于浏览器会话，不写入本地文件）</label>' +
      '<p class="cf-sub">令牌需对该仓库有 Contents 写权限：经典 token 勾选 <code>repo</code>；fine-grained token 授予该仓库 <code>Contents: write</code>。' +
        '<a href="https://github.com/settings/tokens/new?scopes=repo&description=ISAD%20ClassFlow" target="_blank" rel="noopener noreferrer">创建令牌 →</a></p>' +
      '<p class="cf-sub" id="cfUploadStatus">令牌只用于调用 GitHub API，不会随名单内容上传。</p>';
    var foot =
      '<button type="button" class="cf-btn ghost" data-cf-modal="close">取消</button>' +
      '<button type="button" class="cf-btn" data-cf-modal="doUpload">上传并提交</button>';
    openModal("上传到线上仓库", body, foot);
  }
  function performUpload(){
    var input = byId("cfToken");
    var token = input ? input.value.trim() : "";
    if(!token){ toast("请输入 GitHub 令牌", "warn"); return; }
    state.githubToken = token;
    try {
      if(byId("cfRememberToken").checked) sessionStorage.setItem(GH_TOKEN_KEY, token);
      else sessionStorage.removeItem(GH_TOKEN_KEY);
    } catch(e){}
    var status = byId("cfUploadStatus");
    status.textContent = "正在检查线上文件…";
    var text = rosterJson();
    getOnlineSha(token).then(function(sha){
      status.textContent = "正在提交到 GitHub…";
      return putOnline(token, text, sha);
    }).then(function(res){
      var url = res.html_url || ("https://github.com/" + ownerRepoLabel() + "/blob/" + repoCfg().branch + "/" + ghPath());
      status.innerHTML = '✓ 已上传并提交 · <a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">查看线上文件 →</a>';
      status.className = "cf-sub cf-ok-inline";
      toast("已上传到线上仓库");
    }).catch(function(e){
      var msg = (e && e.message) || "未知错误";
      if(msg.indexOf("fetch") > -1 || msg.indexOf("Failed") > -1) msg = "网络请求失败，请检查网络后重试";
      status.textContent = "上传失败：" + msg;
      status.className = "cf-sub";
      toast("上传失败：" + msg, "warn");
    });
  }

  /* ---------------- 悬浮条 ---------------- */
  function initDock(){
    if(byId("cfDock")) return;
    var dock = document.createElement("aside");
    dock.id = "cfDock";
    dock.className = "cf-dock";
    dock.setAttribute("aria-label", "ClassFlow 课堂工具");
    dock.innerHTML =
      '<div class="cf-tools" id="cfTools" hidden>' +
        '<button type="button" class="cf-tool" data-cf="roster"><span class="cf-ico">名</span><span>名单</span></button>' +
        '<button type="button" class="cf-tool" data-cf="live"><span class="cf-ico">互</span><span>互动</span></button>' +
        '<button type="button" class="cf-tool on" data-cf="danmaku" aria-pressed="true"><span class="cf-ico">弹</span><span>弹幕</span></button>' +
        '<button type="button" class="cf-tool" data-cf="practice"><span class="cf-ico">练</span><span>练习</span></button>' +
        '<button type="button" class="cf-tool" data-cf="export" title="上传到线上仓库（GitHub）"><span class="cf-ico">云</span><span>上传</span></button>' +
      '</div>' +
      '<button type="button" class="cf-toggle" id="cfToggle" aria-expanded="false" aria-controls="cfTools" aria-label="展开 ClassFlow 课堂工具">' +
        '<span class="cf-mark">CF</span><span class="cf-name">ClassFlow</span><span class="cf-arrow" aria-hidden="true">›</span>' +
      '</button>';
    document.body.appendChild(dock);
    ensureDanmakuLayer();
    setDanmakuEnabled(state.danmakuOn, true);

    byId("cfToggle").addEventListener("click", function(){
      var tools = byId("cfTools");
      var open = tools.hidden;
      tools.hidden = !open;
      dock.classList.toggle("open", open);
      this.setAttribute("aria-expanded", String(open));
      this.setAttribute("aria-label", (open ? "收起" : "展开") + " ClassFlow 课堂工具");
      if(open && !hasRoster() && isHomepage()){
        var prompted = false;
        try { prompted = sessionStorage.getItem(SESSION_KEY) === "1"; } catch(e){}
        if(!prompted){
          try { sessionStorage.setItem(SESSION_KEY, "1"); } catch(e){}
          openImport();
        }
      }
    });

    dock.addEventListener("click", function(e){
      var btn = e.target.closest ? e.target.closest(".cf-tool") : null;
      if(!btn) return;
      var action = btn.getAttribute("data-cf");
      if(action === "roster"){ hasRoster() ? openRoster() : openImport(); }
      else if(action === "live") openLiveEntry();
      else if(action === "danmaku") openDanmakuPanel();
      else if(action === "practice") openPractice();
      else if(action === "export") openUploadModal();
    });
  }

  /* ---------------- 弹窗 ---------------- */
  function ensureModal(){
    if(state.modal) return state.modal;
    var m = document.createElement("div");
    m.className = "cf-modal";
    m.id = "cfModal";
    m.hidden = true;
    m.setAttribute("role", "dialog");
    m.setAttribute("aria-modal", "true");
    m.setAttribute("aria-labelledby", "cfModalTitle");
    m.innerHTML =
      '<div class="cf-modal-card">' +
        '<header class="cf-modal-head"><h3 class="cf-modal-title" id="cfModalTitle"></h3>' +
        '<button type="button" class="cf-modal-close" data-cf-modal="close" aria-label="关闭弹窗">×</button></header>' +
        '<div class="cf-modal-body"></div><footer class="cf-modal-foot"></footer>' +
      '</div>';
    document.body.appendChild(m);
    state.modal = m;
    m.addEventListener("click", function(e){
      if(e.target === m) closeModal();
    });
    m.querySelector(".cf-modal-close").addEventListener("click", closeModal);
    document.addEventListener("keydown", function(e){
      if(!state.modal || state.modal.hidden) return;
      if(e.key === "Escape"){ closeModal(); return; }
      if(e.key !== "Tab") return;
      var f = state.modal.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]');
      if(!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if(e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); }
      else if(!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
    });
    return m;
  }
  function wireFoot(){
    var foot = state.modal.querySelector(".cf-modal-foot");
    function handle(e){
      var b = e.target.closest ? e.target.closest("[data-cf-modal]") : null;
      if(!b) return;
      var a = b.getAttribute("data-cf-modal");
      if(a === "close") closeModal();
      else if(a === "liveEnter") enterLive();
      else if(a === "liveSwitch"){ cloud().clearIdentity(); stopLiveSync(); closeModal(); openLiveEntry(); }
      else if(a === "cfQImgClear"){
        state.qImage = "";
        var pvq = byId("cfQImgPrev"); if(pvq) pvq.innerHTML = "";
      }
      else if(a === "livePublish") publishQuestionForm();
      else if(a === "liveSend") sendLive();
      else if(a === "dmToggle") toggleDanmaku();
      else if(a === "cfDmSend"){
        var dmf = byId("cfDanmakuText");
        if(dmf) sendDanmakuShared(dmf.value, dmf);
      }
      else if(a === "liveBack") openTeacherPanel(liveIdentity());
      else if(a === "liveRetry") retryLiveSync();
      else if(a === "overall") openOverallPanel();
      else if(a === "saveStats") saveStatsToFolder();
      else if(a === "saveOverall") saveOverallToFolder();
      else if(a === "save") openUploadModal();
      else if(a === "saveRepo"){
        var ow = byId("cfRepoOwner"), nm = byId("cfRepoName");
        if(!ow || !nm || !ow.value.trim() || !nm.value.trim()){ toast("请填写仓库 owner 与仓库名", "warn"); return; }
        setRepoCfg(ow.value, nm.value, repoCfg().branch);
        toast("已保存仓库设置：" + ownerRepoLabel());
        openUploadModal();
      }
      else if(a === "changeCode") openTeacherCodePanel();
      else if(a === "doChangeCode") performTeacherCodeChange();
      else if(a === "archiveOpen") openArchivePanel();
      else if(a === "archiveCommit") commitArchive();
      else if(a === "archiveDir") writeArchiveToDir();
      else if(a === "recordRoot") toggleRecordRoot();
      else if(a === "pickRecordRoot"){
        var kind = b.getAttribute("data-what");
        ensureRecordRoot().then(function(ok){
          if(!ok) return;
          closeModal();
          if(kind === "archive") writeArchiveToDir();
          else if(kind === "stats") saveStatsToFolder();
          else saveToRepo();
        });
      }
      else if(a === "checkinOpen") openCheckinPanel();
      else if(a === "checkinStart") startCheckin();
      else if(a === "checkinStop") stopCheckin();
      else if(a === "checkinSave") saveCheckinToFolder();
      else if(a === "checkinDo") doStudentCheckin();
      else if(a === "leavePick") openLeavePicker({mode:"adjust"});
      else if(a === "leaveConfirm") confirmLeaveSelection(false);
      else if(a === "leaveSkip") confirmLeaveSelection(true);
      else if(a === "checkinMark"){
        var nmM = b.getAttribute("data-name") || "";
        var presentM = b.getAttribute("data-present") === "1";
        if(!nmM) return;
        if(!hasCloud() || typeof cloud().markCheckin !== "function"){ toast("当前数据层不支持补签", "warn"); return; }
        cloud().markCheckin(nmM, presentM).then(function(){
          toast(presentM ? ("已为「" + nmM + "」补签") : ("已撤销「" + nmM + "」的签到"));
          loadCheckinPanel();
        }).catch(function(err){ toast((err && err.message) || "操作失败", "warn"); });
      }
      else if(a === "archiveBundle") downloadArchiveBundle();
      else if(a === "doUpload") performUpload();
      else if(a === "localSave") saveToRepo();
      else if(a === "download"){ downloadJson(rosterJson()); toast("已下载 选课名单.json"); }
      else if(a === "roster") openRoster();
      else if(a === "import") openImport();
      else if(a === "reload") loadFromRepo(false).catch(function(){});
      else if(a === "rebind") toggleRecordRoot();
      else if(a === "dmStats") openDanmakuStatsPanel();
      else if(a === "dmStatsSave") saveDanmakuStats();
      else if(a === "clear"){
        if(confirm("确定清空本机名单吗？仓库中的 JSON 文件不会被删除。")){
          state.roster.学生 = [];
          state.roster.更新时间 = "";
          saveLocal();
          pushRosterToServer(true);
          closeModal();
          toast("名单已清空");
        }
      }
    }
    foot.onclick = handle;
    var mb = state.modal.querySelector(".cf-modal-body");
    if(mb) mb.addEventListener("click", handle);
  }
  function openModal(title, bodyHtml, footHtml){
    var m = ensureModal();
    state.lastFocus = document.activeElement;
    m.querySelector(".cf-modal-title").textContent = title;
    var oldBody = m.querySelector(".cf-modal-body");
    var freshBody = oldBody.cloneNode(false);
    oldBody.parentNode.replaceChild(freshBody, oldBody);
    freshBody.innerHTML = bodyHtml;
    m.querySelector(".cf-modal-foot").innerHTML = footHtml || "";
    m.hidden = false;
    document.body.classList.add("cf-lock");
    wireFoot();
    var f = m.querySelector(".cf-modal-body button, .cf-modal-body input, .cf-modal-body textarea, .cf-modal-body select");
    if(f) f.focus();
    return m;
  }
  function closeModal(){
    if(!state.modal || state.modal.hidden) return;
    state.modal.hidden = true;
    document.body.classList.remove("cf-lock");
    if(state.lastFocus && typeof state.lastFocus.focus === "function") state.lastFocus.focus();
    state.lastFocus = null;
  }

  /* ---------------- 导入名单 ---------------- */
  function openImport(){
    var body =
      '<p class="cf-sub">支持 Excel 复制粘贴（制表符分隔）、<b>.xls / .xlsx</b> 工作簿、CSV / TSV / TXT / JSON 文件；首行可以是表头。导入后生成 <code>选课名单.json</code>。</p>' +
      '<label class="cf-field"><span>粘贴名单</span><textarea id="cfInput" rows="8" spellcheck="false" placeholder="序号,学号,姓名,专业&#10;1,2503408001,张三,信息资源管理&#10;2,2503408002,李四,图书馆学"></textarea></label>' +
      '<label class="cf-field"><span>或选择文件（.xls / .xlsx / .csv / .tsv / .txt / .json）</span><input type="file" id="cfFile" accept=".xls,.xlsx,.csv,.tsv,.txt,.json,text/csv,application/json,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label>' +
      '<p class="cf-sub" id="cfRepoState"></p>' +
      '<div id="cfPreview" class="cf-preview" hidden></div>';
    var foot =
      '<label class="cf-check"><input type="radio" name="cfMode" value="replace" checked> 替换现有名单</label>' +
      '<label class="cf-check"><input type="radio" name="cfMode" value="append"' + (hasRoster() ? "" : " disabled") + '> 追加到现有名单</label>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="close">取消</button>' +
      '<button type="button" class="cf-btn" id="cfParse">解析并预览</button>';
    var m = openModal("导入选课名单", body, foot);
    refreshRecordState();

    byId("cfFile").addEventListener("change", function(e){
      var file = e.target.files && e.target.files[0];
      if(!file) return;
      var name = file.name.toLowerCase();
      var reader = new FileReader();
      if(/\.(xls|xlsx)$/.test(name)){
        reader.onload = function(){
          loadXlsxLib().then(function(XLSX){
            var wb = XLSX.read(new Uint8Array(reader.result), {type:"array"});
            var sheet = wb.SheetNames[0];
            if(!sheet) throw new Error("工作簿中没有工作表");
            var csv = XLSX.utils.sheet_to_csv(wb.Sheets[sheet], {blankrows:false});
            byId("cfInput").value = csv;
            toast("已读取工作表“" + sheet + "”，请点击“解析并预览”");
          }).catch(function(err){
            toast("Excel 读取失败：" + err.message + "；可另存为 CSV 后导入", "warn");
          });
        };
        reader.onerror = function(){ toast("文件读取失败", "warn"); };
        reader.readAsArrayBuffer(file);
        return;
      }
      reader.onload = function(){ byId("cfInput").value = String(reader.result || ""); toast("文件已读入，请点击“解析并预览”"); };
      reader.onerror = function(){ toast("文件读取失败", "warn"); };
      reader.readAsText(file, "UTF-8");
    });
    byId("cfParse").addEventListener("click", function(){
      var text = byId("cfInput").value;
      if(!text.trim()){ toast("请先粘贴名单或选择文件", "warn"); return; }
      var parsed;
      try { parsed = parseRosterText(text); }
      catch(err){ toast(err.message, "warn"); return; }
      if(!parsed.rows.length){ toast("没有读到数据行", "warn"); return; }
      renderPreview(parsed);
    });
  }
  var previewCtx = null;

  function readPreviewMapping(){
    var mapping = {};
    var box = byId("cfPreview");
    if(!box) return mapping;
    Array.prototype.forEach.call(box.querySelectorAll("select[data-col]"), function(s){
      if(s.value) mapping[s.value] = parseInt(s.getAttribute("data-col"), 10);
    });
    return mapping;
  }

  function currentImportMode(){
    var checked = document.querySelector('input[name="cfMode"]:checked');
    return checked ? checked.value : "replace";
  }

  function refreshPreviewValidation(){
    var box = byId("cfPreview");
    if(!box || !previewCtx) return;
    var mapping = readPreviewMapping();
    var existing = (currentImportMode() === "append" && hasRoster()) ? state.roster.学生 : [];
    var res = validateRoster(previewCtx.parsed, mapping, existing);
    previewCtx.mapping = mapping;
    previewCtx.result = res;

    var sidCol = mapping.学号, majorCol = mapping.专业;
    var offset = previewCtx.parsed.hasHeader ? 1 : 0;
    Array.prototype.forEach.call(box.querySelectorAll("tbody tr[data-line]"), function(tr){
      var line = parseInt(tr.getAttribute("data-line"), 10);
      var mk = res.marks[line] || {type: "ok"};
      var rawRow = previewCtx.parsed.rows[line - 1 - offset] || [];
      tr.className = mk.type === "ok" ? "" : ("cf-row-" + mk.type);
      tr.title = mk.reason || "";
      for(var c = 0; c < tr.children.length; c++){
        var td = tr.children[c];
        td.textContent = rawRow[c] == null ? "" : String(rawRow[c]);
        td.className = "";
        if(mk.type !== "ok" && c === sidCol) td.className = "cf-cell-bad";
        if(c === majorCol && !td.textContent.trim()){
          td.textContent = MAJOR_FALLBACK;
          td.className = "cf-cell-missing";
        }
      }
    });

    var sum = byId("cfPreviewSummary");
    if(sum){
      var c = res.counts;
      var bits = ["共 " + res.total + " 行", "可导入 " + c.ok];
      if(c.skipped){
        var detail = ["重复 " + c.dup, "格式 " + c.format, "缺学号 " + c.missing];
        if(c.empty) detail.push("空行 " + c.empty);
        bits.push("跳过 " + c.skipped + "（" + detail.join(" / ") + "）");
      }
      if(res.majorMissing) bits.push("专业缺失 " + res.majorMissing + " 行已填「" + MAJOR_FALLBACK + "」");
      if(mapping.学号 === undefined) bits.push("未映射学号列，将按行序生成占位学号");
      sum.textContent = bits.join(" · ");
      sum.className = "cf-preview-summary" + (c.skipped ? " has-skip" : "");
    }

    var btn = byId("cfConfirm");
    if(btn){
      btn.disabled = res.counts.ok === 0;
      btn.textContent = res.counts.ok ? ("确认导入 " + res.counts.ok + " 行") : "无可导入的行";
    }
  }

  function renderPreview(parsed){
    var box = byId("cfPreview");
    if(!box) return;
    var guess = guessMapping(parsed);
    var keys = ["序号", "学号", "姓名", "专业", "状态", "备注"];
    var selects = parsed.header.map(function(h, i){
      return '<select data-col="' + i + '" aria-label="第' + (i + 1) + '列映射">' +
        '<option value="">不使用</option>' +
        keys.map(function(k){ return '<option value="' + k + '"' + (guess[k] === i ? " selected" : "") + '>' + k + "</option>"; }).join("") +
        "</select>";
    }).join("");
    var head = "<tr>" + selects + "</tr><tr>" + parsed.header.map(function(h){ return "<th>" + esc(h) + "</th>"; }).join("") + "</tr>";
    var offset = parsed.hasHeader ? 1 : 0;
    var body = parsed.rows.map(function(row, i){
      var line = i + 1 + offset;
      return '<tr data-line="' + line + '">' + row.map(function(c, ci){
        return '<td data-col="' + ci + '">' + esc(c) + "</td>";
      }).join("") + "</tr>";
    }).join("");
    box.innerHTML =
      '<div class="cf-preview-head">识别到 ' + parsed.rows.length + " 行 · 请在第一行下拉框确认列对应关系，下方自动校验并显示全部行</div>" +
      '<div class="cf-preview-summary" id="cfPreviewSummary"></div>' +
      '<div class="cf-table-scroll"><table class="cf-table cf-preview-table"><thead>' + head + "</thead><tbody>" + body + "</tbody></table></div>" +
      '<button type="button" class="cf-btn" id="cfConfirm">确认导入</button>';
    box.hidden = false;
    previewCtx = {parsed: parsed, mapping: {}, result: null};
    Array.prototype.forEach.call(box.querySelectorAll("select[data-col]"), function(s){
      s.addEventListener("change", refreshPreviewValidation);
    });
    Array.prototype.forEach.call(document.querySelectorAll('input[name="cfMode"]'), function(r){
      r.addEventListener("change", refreshPreviewValidation);
    });
    byId("cfConfirm").addEventListener("click", function(){ confirmImport(parsed); });
    refreshPreviewValidation();
    box.scrollIntoView({behavior:"smooth", block:"nearest"});
  }
  function confirmImport(parsed){
    var mapping = previewCtx ? previewCtx.mapping : readPreviewMapping();
    if(mapping.学号 === undefined && mapping.姓名 === undefined){
      toast("请至少指定“学号”或“姓名”列", "warn"); return;
    }
    var mode = currentImportMode();
    if(mode === "append" && !hasRoster()) mode = "replace";

    var existing = mode === "append" ? state.roster.学生.slice() : [];
    var res = validateRoster(parsed, mapping, existing);
    if(!res.counts.ok){
      toast("没有可导入的有效行：请检查学号格式与列映射", "warn"); return;
    }
    var list = existing.slice();
    res.ok.forEach(function(r){
      list.push({
        序号: 0,
        学号: r.sid,
        姓名: r.name,
        专业: r.major,
        状态: r.status,
        备注: r.remark
      });
    });
    list.forEach(function(s, i){ s.序号 = i + 1; });
    state.roster.学生 = list;
    state.roster.更新时间 = new Date().toLocaleString("zh-CN");
    saveLocal();
    pushRosterToServer(true);
    var json = rosterJson();
    /* 每次导入名单后，由教师确认本节课请假人员，再进入导入完成页 */
    openLeavePicker({mode: "import", res: res, json: json});
  }
  function showImportSuccess(res, json){
    var m = state.modal;
    var c = res.counts;
    m.querySelector(".cf-modal-title").textContent = "导入完成";
    var body =
      '<div class="cf-ok"><b>✓ 成功 ' + c.ok + " 行 / 跳过 " + c.skipped + " 行</b>" +
      "<p>名单已保存到本机（刷新页面不丢失），含序号、学号、姓名、专业（另含状态、备注）。</p>" +
      '<p class="cf-sub">需要落盘时，用下方「写入本地目录」或「上传到线上仓库」；仅在确实需要单个文件时才点「下载 JSON」。</p>' +
      (res.majorMissing ? "<p>" + res.majorMissing + " 行专业为空，已统一填「" + MAJOR_FALLBACK + "」。</p>" : "") +
      '<p class="cf-sub">点击下方「上传到线上仓库」，用有写权限的 GitHub 令牌即可把 <code>选课名单.json</code> 直接提交到线上仓库；也可写入本地目录或下载后手动提交。</p></div>';
    if(res.skipped.length){
      body +=
        '<div class="cf-skip-head">被跳过的行（共 ' + res.skipped.length + " 行，未进入名单）</div>" +
        '<div class="cf-table-scroll"><table class="cf-table cf-skip-table"><thead><tr>' +
        "<th>行号</th><th>学号</th><th>姓名</th><th>原因</th></tr></thead><tbody>" +
        res.skipped.map(function(s){
          return "<tr><td>" + esc(s.line) + "</td><td>" + esc(s.sid || "—") + "</td><td>" +
            esc(s.name || "—") + '</td><td class="cf-skip-reason">' + esc(s.reason) + "</td></tr>";
        }).join("") + "</tbody></table></div>";
    }
    body += '<pre class="cf-json-preview">' + esc(json.slice(0, 1200)) + (json.length > 1200 ? "\n…" : "") + "</pre>";
    m.querySelector(".cf-modal-body").innerHTML = body;
    m.querySelector(".cf-modal-foot").innerHTML =
      '<button type="button" class="cf-btn" data-cf-modal="save">上传到线上仓库</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="localSave">写入本地目录</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="download">重新下载 JSON</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="roster">查看全班名单</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="close">关闭</button>';
    wireFoot();
  }

  /* ---------------- 请假人员选择（导入名单后必经；也可在签到面板调整） ---------------- */
  /* 纯函数：按勾选索引把对应学生置为「请假」，其余原「请假」恢复为「正常」 */
  function applyLeaveToRoster(list, idxSet){
    (list || []).forEach(function(st, i){
      if(idxSet && idxSet[String(i)]) st.状态 = "请假";
      else if(trim(st.状态) === "请假") st.状态 = "正常";
    });
    return list;
  }
  function openLeavePicker(opts){
    opts = opts || {};
    var list = state.roster.学生 || [];
    if(!list.length){ toast("名单为空，无法设置请假人员", "warn"); return; }
    var rows = list.map(function(st, i){
      var checked = trim(st.状态) === "请假";
      var hay = [st.学号, st.姓名, st.专业].join(" ").toLowerCase();
      return '<label class="cf-leave-item' + (checked ? " on" : "") + '" data-hay="' + esc(hay) + '">' +
        '<input type="checkbox" data-leave-idx="' + i + '"' + (checked ? " checked" : "") + '>' +
        '<span><b>' + esc(st.姓名 || "（未填姓名）") + '</b> <em>' + esc(st.学号 || "—") + '</em> <em>' + esc(st.专业 || "") + '</em>' +
        (trim(st.备注) ? ' <span class="cf-sub">备注：' + esc(st.备注) + '</span>' : '') +
        '</span></label>';
    }).join("");
    var body =
      '<p class="cf-sub">请勾选本节课<strong>请假</strong>的学生；不勾选即视为全部正常。取消勾选后保存会恢复为「正常」。</p>' +
      '<div class="cf-toolbar"><input id="cfLeaveSearch" class="cf-search" type="search" placeholder="搜索学号 / 姓名 / 专业" aria-label="搜索名单"></div>' +
      '<div id="cfLeaveList" class="cf-leave-list">' + rows + '</div>' +
      '<p class="cf-sub" id="cfLeaveCount"></p>';
    var foot =
      '<button type="button" class="cf-btn" data-cf-modal="leaveConfirm">确定</button>' +
      (opts.mode === "import"
        ? '<button type="button" class="cf-btn ghost" data-cf-modal="leaveSkip">全部正常，跳过</button>'
        : '<button type="button" class="cf-btn ghost" data-cf-modal="checkinOpen">返回签到</button>') +
      '<button type="button" class="cf-btn ghost" data-cf-modal="close">关闭</button>';
    state.leavePicker = {mode: opts.mode || "adjust", res: opts.res || null, json: opts.json || null};
    openModal(opts.mode === "import" ? "选择请假人员（导入后必选）" : "设置请假名单", body, foot);
    var mb = state.modal.querySelector(".cf-modal-body");
    function refreshCount(){
      var n = mb.querySelectorAll("[data-leave-idx]:checked").length;
      var el = byId("cfLeaveCount");
      if(el) el.textContent = "已勾选请假 " + n + " 人 / 名单共 " + list.length + " 人";
    }
    mb.addEventListener("input", function(e){
      if(e.target && e.target.id === "cfLeaveSearch"){
        var kw = e.target.value.trim().toLowerCase();
        Array.prototype.forEach.call(mb.querySelectorAll(".cf-leave-item"), function(it){
          it.hidden = !!kw && it.getAttribute("data-hay").indexOf(kw) < 0;
        });
      }
    });
    mb.addEventListener("change", function(e){
      if(e.target && e.target.hasAttribute("data-leave-idx")){
        var lab = e.target.closest ? e.target.closest(".cf-leave-item") : null;
        if(lab) lab.classList.toggle("on", e.target.checked);
        refreshCount();
      }
    });
    refreshCount();
  }
  function confirmLeaveSelection(skip){
    var payload = state.leavePicker || {mode: "adjust", res: null, json: null};
    var mb = state.modal && state.modal.querySelector(".cf-modal-body");
    var set = {};
    if(!skip && mb){
      Array.prototype.forEach.call(mb.querySelectorAll("[data-leave-idx]"), function(cb){
        if(cb.checked) set[cb.getAttribute("data-leave-idx")] = true;
      });
    }
    applyLeaveToRoster(state.roster.学生 || [], set);
    state.roster.更新时间 = new Date().toLocaleString("zh-CN");
    saveLocal();
    var n = Object.keys(set).length;
    state.leavePicker = null;
    if(payload.mode === "import" && payload.res){
      toast(skip ? "已设为全部正常" : ("已记录请假人员：" + n + " 人"));
      showImportSuccess(payload.res, payload.json);
    } else {
      toast(skip ? "已设为全部正常" : ("请假名单已更新：" + n + " 人"));
      openCheckinPanel();
    }
  }

  /* ---------------- 全班名单与考勤状态 ---------------- */
  function statsHtml(){
    var c = {全部:state.roster.学生.length};
    STATUS.forEach(function(s){ c[s] = 0; });
    state.roster.学生.forEach(function(s){
      var k = STATUS.indexOf(s.状态) > -1 ? s.状态 : "正常";
      c[k]++;
    });
    var keys = ["全部"].concat(STATUS);
    return '<div class="cf-stats">' + keys.map(function(k){
      return '<span class="cf-stat">' + k + " <b>" + c[k] + "</b></span>";
    }).join("") + "</div>";
  }
  function rowsHtml(){
    var kw = state.rosterView.keyword.toLowerCase();
    var filter = state.rosterView.filter;
    var rows = [];
    state.roster.学生.forEach(function(s, i){
      if(filter !== "全部" && (STATUS.indexOf(s.状态) > -1 ? s.状态 : "正常") !== filter) return;
      var hay = [s.序号, s.学号, s.姓名, s.专业, s.备注].join(" ").toLowerCase();
      if(kw && hay.indexOf(kw) < 0) return;
      rows.push({i:i, s:s});
    });
    if(!rows.length) return '<tr><td colspan="6" class="cf-empty">没有符合条件的学生</td></tr>';
    return rows.map(function(r){
      var s = r.s, st = STATUS.indexOf(s.状态) > -1 ? s.状态 : "正常";
      return "<tr>" +
        "<td>" + esc(s.序号) + "</td>" +
        "<td>" + esc(s.学号) + "</td>" +
        "<td><b>" + esc(s.姓名) + "</b></td>" +
        "<td>" + esc(s.专业) + "</td>" +
        '<td><select class="cf-status cf-s-' + STATUS_CODE[st] + '" data-status="' + r.i + '" aria-label="' + esc(s.姓名) + '的考勤状态">' +
          STATUS.map(function(k){ return '<option value="' + k + '"' + (k === st ? " selected" : "") + ">" + k + "</option>"; }).join("") +
        "</select></td>" +
        '<td><input class="cf-remark" data-remark="' + r.i + '" value="' + esc(s.备注) + '" placeholder="备注" aria-label="' + esc(s.姓名) + '的备注"></td>' +
      "</tr>";
    }).join("");
  }
  function refreshRosterRows(){
    var m = state.modal;
    if(!m || m.hidden) return;
    var body = m.querySelector(".cf-modal-body");
    var tbody = byId("cfRosterRows");
    if(!body || !tbody) return;
    tbody.innerHTML = rowsHtml();
    var stats = byId("cfStats");
    if(stats) stats.innerHTML = statsHtml();
    Array.prototype.forEach.call(body.querySelectorAll(".cf-chip"), function(chip){
      chip.classList.toggle("on", chip.getAttribute("data-filter") === state.rosterView.filter);
    });
  }
  function openRoster(){
    state.rosterView = {filter:"全部", keyword:""};
    var body =
      '<div id="cfStats">' + statsHtml() + "</div>" +
      '<div class="cf-toolbar"><input id="cfSearch" class="cf-search" type="search" placeholder="搜索学号 / 姓名 / 专业" aria-label="搜索名单">' +
      '<div class="cf-chips">' + ["全部"].concat(STATUS).map(function(k){
        return '<button type="button" class="cf-chip' + (k === "全部" ? " on" : "") + '" data-filter="' + k + '">' + k + "</button>";
      }).join("") + "</div></div>" +
      '<div class="cf-table-scroll"><table class="cf-table"><thead><tr>' +
        "<th>序号</th><th>学号</th><th>姓名</th><th>专业</th><th>状态</th><th>备注</th>" +
      "</tr></thead><tbody id=\"cfRosterRows\">" + rowsHtml() + "</tbody></table></div>" +
      '<p class="cf-sub" id="cfRepoState"></p>' +
      '<p class="cf-sub">状态与备注保存在本机浏览器；上传到线上仓库后全班可见。更新时间：' + esc(state.roster.更新时间 || "—") + "</p>";
    var foot =
      '<button type="button" class="cf-btn" data-cf-modal="save">上传到线上仓库</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="localSave">写入本地目录</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="download">下载 JSON</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="recordRoot">保存位置</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="reload">从仓库载入</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="import">重新导入</button>' +
      '<button type="button" class="cf-btn danger" data-cf-modal="clear">清空名单</button>';
    var m = openModal("全班名单 · 考勤标记", body, foot);
    refreshRecordState();
    var mb = m.querySelector(".cf-modal-body");
    mb.addEventListener("input", function(e){
      if(e.target.id === "cfSearch"){
        state.rosterView.keyword = e.target.value.trim();
        refreshRosterRows();
      }
      if(e.target.matches && e.target.matches("[data-remark]")){
        var i = parseInt(e.target.getAttribute("data-remark"), 10);
        if(state.roster.学生[i]){
          state.roster.学生[i].备注 = e.target.value;
          state.roster.更新时间 = new Date().toLocaleString("zh-CN");
          saveLocal();
        }
      }
    });
    mb.addEventListener("change", function(e){
      if(!e.target.matches || !e.target.matches("[data-status]")) return;
      var i = parseInt(e.target.getAttribute("data-status"), 10);
      var s = state.roster.学生[i];
      if(!s) return;
      s.状态 = e.target.value;
      s.备注 = s.备注 || "";
      state.roster.更新时间 = new Date().toLocaleString("zh-CN");
      saveLocal();
      e.target.className = "cf-status cf-s-" + (STATUS_CODE[s.状态] || "other");
      refreshRosterRows();
      toast(s.姓名 + " 已标记为“" + s.状态 + "”");
    });
    mb.addEventListener("click", function(e){
      var chip = e.target.closest ? e.target.closest("[data-filter]") : null;
      if(!chip) return;
      state.rosterView.filter = chip.getAttribute("data-filter");
      refreshRosterRows();
    });
  }

  /* ---------------- 云端师生互动 ---------------- */
  function hasCloud(){ return !!cloud(); }
  function liveIdentity(){ return hasCloud() ? cloud().getIdentity() : null; }

  function openLiveEntry(){
    if(!hasCloud()){ toast("互动模块未加载", "warn"); return; }
    var id = liveIdentity();
    if(id){ openLivePanel(); return; }
    var body =
      '<p class="cf-sub">请选择身份进入课堂：学生可发弹幕、答题、签到；教师可发布题目、管理签到与留档（需教师口令）。同一课堂号内学生弹幕与答题实时汇聚到教师端（约 2 秒同步）；身份仅保存在本机浏览器，可随时点「切换身份」重选。</p>' +
      '<p class="cf-sub"><b>学生须输入教师导入名单中的姓名才能进入</b>（姓名不在名单中会被拒绝；名单由教师端导入后自动同步到课堂服务器）。</p>' +
      '<label class="cf-field"><span>身份</span><select id="cfLiveRole">' +
        '<option value="student">学生（发弹幕 / 答题 / 签到）</option>' +
        '<option value="teacher">教师（发布题目 / 管理弹幕 / 签到）</option>' +
      '</select></label>' +
      '<label class="cf-field"><span>课堂号</span><input id="cfLiveRoom" type="text" maxlength="24" value="' + esc(cloud().config.defaultRoom) + '" placeholder="ISAD"></label>' +
      '<label class="cf-field"><span id="cfLiveNameLabel">姓名（须与名单一致）</span><input id="cfLiveName" type="text" maxlength="40" placeholder="请输入名单中的姓名，例如：张三" autocomplete="off"></label>' +
      '<div id="cfTeacherGate" hidden><label class="cf-field"><span>教师口令</span><input id="cfTeacherCode" type="password" autocomplete="off" placeholder="教师演示口令"></label>' +
      '<p class="cf-sub">教师口令默认 <code>' + DEFAULT_TEACHER_CODE + '</code>，可由教师自行修改；仅用于本机切换演示角色，不写入云端、不作安全鉴权。</p></div>';
    var foot =
      '<button type="button" class="cf-btn ghost" data-cf-modal="close">取消</button>' +
      '<button type="button" class="cf-btn" data-cf-modal="liveEnter">进入课堂</button>';
    openModal("选择身份进入课堂", body, foot);
    var role = byId("cfLiveRole");
    var nameLabel = byId("cfLiveNameLabel");
    var nameInput = byId("cfLiveName");
    function syncRoleFields(){
      var isTeacher = role.value === "teacher";
      byId("cfTeacherGate").hidden = !isTeacher;
      if(nameLabel) nameLabel.textContent = isTeacher ? "教师姓名 / 昵称" : "姓名（须与名单一致）";
      if(nameInput) nameInput.placeholder = isTeacher ? "例如：王老师" : "请输入名单中的姓名，例如：张三";
    }
    role.addEventListener("change", syncRoleFields);
    syncRoleFields();
  }
  /* 姓名比对：去掉所有空白（含首尾与全角空格）后全等 */
  function rosterNameMatch(name, names){
    var target = String(name == null ? "" : name).replace(/[\s\u3000]+/g, "");
    if(!target) return false;
    var list = names || [];
    for(var i = 0; i < list.length; i++){
      if(String(list[i] == null ? "" : list[i]).replace(/[\s\u3000]+/g, "") === target) return true;
    }
    return false;
  }
  /* 本机名单里的姓名列表 */
  function rosterNames(){
    return (state.roster.学生 || []).map(function(x){ return trim(x && x.姓名); }).filter(function(x){ return !!x; });
  }
  /* 把教师本机名单同步到课堂服务器（学生端进入时据此校验姓名）；force=true 时允许推送空名单（清空名单） */
  var rosterSyncWarned = false;
  function pushRosterToServer(force, quiet){
    if(!hasCloud() || typeof cloud().syncRoster !== "function") return Promise.resolve(false);
    var names = rosterNames();
    if(!force && !names.length) return Promise.resolve(false);
    return cloud().syncRoster(names).then(function(){
      rosterSyncWarned = false;
      return true;
    }).catch(function(err){
      if(!quiet && !rosterSyncWarned){
        rosterSyncWarned = true;
        toast("名单同步到课堂服务器失败：" + ((err && err.message) || "请确认服务器已更新并重启"), "warn");
      }
      return false;
    });
  }
  /* 读取用于进入校验的名单：优先课堂服务器（学生端设备没有本机名单），数据层不支持时退回本机名单 */
  function fetchRosterForEntry(){
    if(hasCloud() && typeof cloud().fetchRosterNames === "function"){
      return cloud().fetchRosterNames().then(function(res){
        return (res && Array.isArray(res.names)) ? res.names : [];
      });
    }
    /* 兼容旧缓存的 cloud-http.js（尚无 fetchRosterNames）：课堂服务器模式下直接请求名单接口 */
    var cfg = (hasCloud() && cloud().config) || {};
    if(cfg.http || cfg.mock === false){
      return fetch(BASE + "api/roster", {cache: "no-store"}).then(function(r){
        return r.json().catch(function(){ return {ok: false, error: "HTTP " + r.status}; });
      }).then(function(j){
        if(!j || !j.ok) throw new Error((j && j.error) || "无法读取名单");
        return (j.data && Array.isArray(j.data.names)) ? j.data.names : [];
      });
    }
    return Promise.resolve(rosterNames());
  }
  function enterLive(){
    var role = byId("cfLiveRole").value;
    var room = byId("cfLiveRoom").value.trim();
    var name = byId("cfLiveName").value.trim();
    if(!name){ toast("请输入姓名", "warn"); return; }
    if(role === "teacher"){
      if(!verifyTeacherCode(byId("cfTeacherCode").value)){
        toast("教师口令不正确", "warn"); return;
      }
      finishEnterLive(role, room, name);
      return;
    }
    /* 学生端：必须输入名单上有的名字才能进入 */
    var btn = document.querySelector('[data-cf-modal="liveEnter"]');
    if(btn && btn.disabled) return;
    if(btn){ btn.disabled = true; btn.textContent = "正在核对名单…"; }
    function restore(){
      if(btn){ btn.disabled = false; btn.textContent = "进入课堂"; }
    }
    fetchRosterForEntry().then(function(names){
      restore();
      if(!names.length){
        toast("教师尚未导入名单，暂不能以学生身份进入，请等老师导入名单后再试", "warn");
        return;
      }
      if(!rosterNameMatch(name, names)){
        toast("姓名「" + name + "」不在名单中，请核对后重新输入", "warn");
        return;
      }
      finishEnterLive(role, room, name);
    }).catch(function(err){
      restore();
      toast("无法读取名单：" + ((err && err.message) || "请稍后重试"), "warn");
    });
  }
  function finishEnterLive(role, room, name){
    cloud().setIdentity(role, room, name);
    startLiveSync();
    openLivePanel();
    toast("已进入课堂：" + (room || cloud().config.defaultRoom));
  }
  /* 页面已有学生身份时复核一次名单（防止旧身份绕过）；名单为空或姓名不在名单中则退回身份选择 */
  function validateExistingStudent(){
    var id = liveIdentity();
    if(!id || id.role !== "student" || !hasCloud() || typeof cloud().fetchRosterNames !== "function") return;
    fetchRosterForEntry().then(function(names){
      var cur = liveIdentity();
      if(!cur || cur.role !== "student") return;
      if(names.length && rosterNameMatch(cur.nickname, names)) return;
      cloud().clearIdentity();
      stopLiveSync();
      toast(names.length ? "当前姓名不在名单中，请重新输入" : "教师尚未导入名单，请等老师导入后再进入", "warn");
      openLiveEntry();
    }).catch(function(){});
  }
  function stopLiveSync(){
    if(state.live.dmStop){ state.live.dmStop(); state.live.dmStop = null; }
    if(state.live.qStop){ state.live.qStop(); state.live.qStop = null; }
    if(state.live.cStop){ state.live.cStop(); state.live.cStop = null; }
    stopDanmakuStatsTimer();
    state.live.running = false;
    state.live.room = "";
    state.live.dmPrimed = false;
    state.live.dmPriming = false;
  }
  function startLiveSync(){
    var id = liveIdentity();
    if(!id || !hasCloud()) return;
    /* 防定时器叠加：同一课堂已在同步中则不再新建轮询 */
    if(state.live.running && state.live.room === id.room) return;
    var sameRoom = state.live.room === id.room;
    stopLiveSync();
    state.live.running = true;
    state.live.room = id.room;
    state.live.fails = 0;
    /* 仅换课堂才重置游标；断线重连保留已见集合，否则会把历史弹幕重播一遍 */
    if(!sameRoom){
      state.live.seenDm = {};
      state.live.seenQ = {};
      state.live.lastDm = 0;
      state.live.lastQ = 0;
    }
    state.live.dmStop = cloud().poll(function(){ return pullDanmaku(id); });
    state.live.qStop = cloud().poll(function(){ return pullQuestions(id); });
    if(typeof cloud().getCheckinState === "function"){
      state.live.cStop = cloud().poll(function(){ return pullCheckin(id); });
    }
    /* 教师在线期间持续统计有效弹幕：每 2 秒增量拉取，无需打开面板或手动点「统计」 */
    if(id.role === "teacher"){
      startDanmakuStatsTimer();
      /* 教师进入课堂时把本机名单同步到课堂服务器（学生端进入时据此核对姓名） */
      pushRosterToServer(false, true);
    }
  }
  function liveStatus(text, degraded, withRetry){
    var el = byId("cfLiveStatus");
    if(!el) return;
    el.className = "cf-live-status" + (degraded ? " is-degraded" : "");
    el.innerHTML = esc(text) + (withRetry ? ' <button type="button" class="cf-btn ghost" id="cfLiveRetry">立即重试</button>' : "");
    /* 状态条在对话框正文区，而 wireFoot 只分发底部按钮；此处直接绑定，
       否则点击「立即重试」不会有任何反应（缺陷 D-06）。 */
    var btn = el.querySelector("#cfLiveRetry");
    if(btn) btn.addEventListener("click", function(e){ e.preventDefault(); retryLiveSync(); });
  }
  /* 重连：清失败计数、重建轮询；若仍在人为注入失败率，明确告知原因与恢复方式 */
  function retryLiveSync(){
    var injected = (window.CFMock && window.CFMock.stats) ? ((window.CFMock.stats() || {}).failRate || 0) : 0;
    state.live.fails = 0;
    startLiveSync();
    setTimeout(refreshLiveStatus, 200);
    if(injected > 0){
      toast("已重启同步，但当前仍注入 " + Math.round(injected * 100) + "% 失败率；" +
            "请先在控制台执行 CFMock.setFailRate(0)，否则会再次中断", "warn");
    }
  }
  function forceIdleStyle(){
    var el = byId("cfLiveStatus");
    if(el) el.className = "cf-live-status is-idle";
  }
  function markSyncOk(){
    state.live.fails = 0;
    liveStatus("同步正常 · 每 2 秒自动拉取", false, false);
  }
  function refreshLiveStatus(){
    if(!state.live.running){
      var paused = state.live.fails >= 5;
      liveStatus(paused ? ("同步已暂停（连续 " + state.live.fails + " 次失败）") : "尚未开始同步（未进入课堂或身份已失效）", paused, paused);
      if(!paused) forceIdleStyle();
      return;
    }
    if(state.live.fails >= 2){ liveStatus("同步中断，自动重试中（第 " + state.live.fails + " 次）", true, false); return; }
    markSyncOk();
  }
  function markSyncFail(err){
    state.live.fails++;
    var msg = (err && err.message) ? err.message : "网络异常";
    if(state.live.fails >= 5){
      /* 连续失败达到阈值：停止定时器，避免空转与无意义请求堆积 */
      if(state.live.dmStop){ state.live.dmStop(); state.live.dmStop = null; }
      if(state.live.qStop){ state.live.qStop(); state.live.qStop = null; }
      if(state.live.cStop){ state.live.cStop(); state.live.cStop = null; }
      state.live.running = false;
      var hint = "";
      var fr = (window.CFMock && window.CFMock.stats) ? ((window.CFMock.stats() || {}).failRate || 0) : 0;
      if(fr > 0) hint = "。当前为人为注入 " + Math.round(fr * 100) + "% 失败率，先执行 CFMock.setFailRate(0) 再点「立即重试」";
      liveStatus("同步已暂停（连续 " + state.live.fails + " 次失败）：" + msg + hint, true, true);
      return;
    }
    if(state.live.fails >= 2){
      liveStatus("同步中断，自动重试中（第 " + state.live.fails + " 次）：" + msg, true, false);
    }
  }
  /* 去重：只保留此前未处理过的 id；纯函数，便于自动化验证 */
  function takeFresh(rows, seen){
    var out = [];
    (rows || []).forEach(function(r){
      if(!r || r.id === undefined || r.id === null) return;
      if(seen[r.id]) return;
      seen[r.id] = true;
      out.push(r);
    });
    return out;
  }
  /* 首次拉取：把当前已有的历史弹幕全部标记为已见（分页取完），不飘屏；
     之后只飘「进入课堂之后新发出」的弹幕，避免每次启动 / 刷新都重播旧弹幕。 */
  function primeDanmakuSeen(){
    var guard = 0;
    function step(){
      return cloud().fetchDanmaku(state.live.lastDm, 100).then(function(rows){
        rows = rows || [];
        rows.forEach(function(r){
          var rid = parseInt(r && r.id, 10);
          if(isNaN(rid)) return;
          state.live.seenDm[rid] = true;
          if(rid > state.live.lastDm) state.live.lastDm = rid;
        });
        if(rows.length >= 100 && ++guard < 50) return step();
        return true;
      });
    }
    return step();
  }
  function pullDanmaku(id){
    if(!hasCloud()) return Promise.resolve();
    if(!state.live.dmPrimed){
      if(state.live.dmPriming) return Promise.resolve();
      state.live.dmPriming = true;
      return primeDanmakuSeen().then(function(){
        state.live.dmPriming = false;
        state.live.dmPrimed = true;
        if(id.role === "teacher") refreshTeacherList();
        markSyncOk();
      }).catch(function(err){
        state.live.dmPriming = false;
        markSyncFail(err);
      });
    }
    var since = Math.max(0, state.live.lastDm - 20);
    return cloud().fetchDanmaku(since, 100).then(function(rows){
      var fresh = takeFresh(rows, state.live.seenDm);
      var showed = 0;
      fresh.forEach(function(r){
        state.live.lastDm = Math.max(state.live.lastDm, r.id);
        if(r.visible !== false && (id.role === "teacher" || r.nickname !== id.nickname)){
          shoot(r.content);
          showed++;
        }
      });
      if(id.role === "teacher" && showed) refreshTeacherList();
      markSyncOk();
    }).catch(function(err){ markSyncFail(err); });
  }
  function pullQuestions(id){
    if(!hasCloud()) return Promise.resolve();
    var since = Math.max(0, state.live.lastQ - 20);
    return cloud().fetchQuestions(since).then(function(rows){
      var fresh = takeFresh(rows, state.live.seenQ);
      if(!fresh.length) return;
      fresh.forEach(function(r){ state.live.lastQ = Math.max(state.live.lastQ, r.id); });
      if(id.role === "student"){
        fresh.forEach(function(r){ addStudentQuestion(r); });
        renderStudentQuestions(true);
      }
      else refreshTeacherList();
      markSyncOk();
    }).catch(function(err){ markSyncFail(err); });
  }
  /* 每 2 秒同步签到状态与当日签到名单；学生端刷新签到卡片，教师端若正开着签到面板则同步刷新 */
  function pullCheckin(id){
    if(!hasCloud() || typeof cloud().getCheckinState !== "function") return Promise.resolve();
    return cloud().getCheckinState().then(function(st){
      var date = (st && st.date) || todayKey();
      var session = parseInt(st && st.session, 10) || 1;
      return cloud().fetchCheckins(date, session).then(function(recs){
        state.checkin = {
          active: !!(st && st.active),
          date: date,
          session: session,
          openedAt: (st && st.openedAt) || null,
          records: recs || []
        };
        if(id.role === "student") renderStudentCheckin();
        else syncCheckinPanel();
        markSyncOk();
      });
    }).catch(function(err){ markSyncFail(err); });
  }
  /* ---------------- 题目图片 ---------------- */
  function compressImage(dataUrl, maxW, cb){
    try {
      var img = new Image();
      img.onload = function(){
        var w = img.width, h = img.height;
        if(w > maxW){ h = Math.round(h * maxW / w); w = maxW; }
        try {
          var c = document.createElement("canvas");
          c.width = w; c.height = h;
          c.getContext("2d").drawImage(img, 0, 0, w, h);
          cb(c.toDataURL("image/jpeg", 0.72));
        } catch(e){ cb(dataUrl); }
      };
      img.onerror = function(){ cb(dataUrl); };
      img.src = dataUrl;
    } catch(e){ cb(dataUrl); }
  }
  function pickQuestionImage(file){
    if(!file) return;
    if(!/^image\//.test(file.type || "")){ toast("请选择图片文件（png / jpg / gif / webp）", "warn"); return; }
    var reader = new FileReader();
    reader.onload = function(){
      compressImage(String(reader.result || ""), 900, function(dataUrl){
        state.qImage = dataUrl;
        var pv = byId("cfQImgPrev");
        if(pv) pv.innerHTML = '<div class="cf-q-img-wrap"><img class="cf-q-img" alt="题目图片预览" src="' + dataUrl + '">' +
          '<button type="button" class="cf-btn ghost" data-cf-modal="cfQImgClear">移除图片</button></div>';
        toast("图片已插入题干，发布时随题干一起提交");
      });
    };
    reader.readAsDataURL(file);
  }
  /* ---------------- 出题表单：题型 / 来源 / 选项点选 ---------------- */
  function qFormState(){
    if(!state.qForm) state.qForm = {type: "choice", src: "text", pickOpts: [], corrects: [], multi: false, judge: null};
    if(!state.qForm.corrects) state.qForm.corrects = [];
    return state.qForm;
  }
  function refreshQFormUI(){
    var f = qFormState();
    var root = state.modal;
    if(!root) return;
    root.querySelectorAll("[data-qtype]").forEach(function(b){
      b.classList.toggle("on", b.getAttribute("data-qtype") === f.type);
    });
    root.querySelectorAll("[data-qsrc]").forEach(function(b){
      b.classList.toggle("on", b.getAttribute("data-qsrc") === f.src);
    });
    var wText = byId("cfQStemWrap"), wImg = byId("cfQImgWrap");
    if(wText) wText.hidden = false;
    if(wImg) wImg.hidden = f.src !== "image";
    var wOpts = byId("cfQOptsWrap"), wJudge = byId("cfQJudgeWrap");
    if(wOpts) wOpts.hidden = f.type !== "choice";
    if(wJudge) wJudge.hidden = f.type !== "judge";
    var optLines = ((byId("cfQOpts") || {}).value || "").split(/\r?\n/).map(function(x){ return x.trim(); }).filter(Boolean);
    var needPick = f.type === "choice" && optLines.length < 2;
    var pick = byId("cfQPick");
    if(pick) pick.hidden = !needPick;
    var cw = byId("cfQCorrectWrap");
    if(cw) cw.hidden = f.type !== "choice";
    var limit = optLines.length >= 2 ? Math.min(5, optLines.length) : 5;
    root.querySelectorAll("[data-qmulti]").forEach(function(b){
      b.classList.toggle("on", (b.getAttribute("data-qmulti") === "1") === !!f.multi);
    });
    root.querySelectorAll("[data-pick-opt]").forEach(function(b){
      b.classList.toggle("on", f.pickOpts.indexOf(b.getAttribute("data-pick-opt")) > -1);
    });
    root.querySelectorAll("[data-pick-ans]").forEach(function(b){
      var L = b.getAttribute("data-pick-ans");
      var pos = "ABCDE".indexOf(L);
      var dis = optLines.length >= 2 && pos >= limit;
      b.disabled = !!dis;
      b.classList.toggle("on", !dis && f.corrects.indexOf(L) > -1);
    });
    root.querySelectorAll("[data-judge]").forEach(function(b){
      b.classList.toggle("on", String(f.judge) === b.getAttribute("data-judge"));
    });
    var cLabel = byId("cfQCorrectLabel");
    if(cLabel) cLabel.textContent = f.multi ? "正确选项（多选）" : "正确选项（单选）";
    /* 小字备注随题型变化 */
    var stemLabel = byId("cfQStemLabel"), optsLabel = byId("cfQOptsLabel"), stemEl2 = byId("cfQStem");
    var hints = {
      choice: {stem: "题干（选择题）", ph: "例如：需求分析阶段的核心产出是什么？", opts: "选项（每行一个，A–E；可留空，发布时点选）"},
      judge: {stem: "题干（判断题）", ph: "例如：需求分析是软件开发的起点。", opts: ""},
      subjective: {stem: "题干（主观题）", ph: "例如：请简述需求分析的主要目的。", opts: ""}
    };
    var h = hints[f.type] || hints.choice;
    if(stemLabel) stemLabel.textContent = h.stem;
    if(optsLabel) optsLabel.textContent = h.opts;
    if(stemEl2) stemEl2.setAttribute("placeholder", h.ph);
  }
  function handleQFormClick(btn){
    var f = qFormState();
    if(btn.hasAttribute("data-qtype")){ f.type = btn.getAttribute("data-qtype"); }
    else if(btn.hasAttribute("data-qsrc")){ f.src = btn.getAttribute("data-qsrc"); }
    else if(btn.hasAttribute("data-qmulti")){
      f.multi = btn.getAttribute("data-qmulti") === "1";
      if(!f.multi && f.corrects.length > 1) f.corrects = [f.corrects[0]];
    }
    else if(btn.hasAttribute("data-pick-opt")){
      var L = btn.getAttribute("data-pick-opt");
      var i = f.pickOpts.indexOf(L);
      if(i > -1) f.pickOpts.splice(i, 1); else f.pickOpts.push(L);
      f.corrects = f.corrects.filter(function(x){ return f.pickOpts.indexOf(x) > -1; });
    }
    else if(btn.hasAttribute("data-pick-ans")){
      var A = btn.getAttribute("data-pick-ans");
      var optLines = ((byId("cfQOpts") || {}).value || "").split(/\r?\n/).map(function(x){ return x.trim(); }).filter(Boolean);
      var pos = "ABCDE".indexOf(A);
      if(optLines.length >= 2 && pos >= Math.min(5, optLines.length)) return;
      if(f.multi){
        var idx2 = f.corrects.indexOf(A);
        if(idx2 > -1) f.corrects.splice(idx2, 1);
        else { f.corrects.push(A); f.corrects.sort(); }
      } else {
        f.corrects = [A];
      }
      if(optLines.length < 2 && f.pickOpts.indexOf(A) < 0){ f.pickOpts.push(A); f.pickOpts.sort(); }
    }
    else if(btn.hasAttribute("data-judge")){
      f.judge = parseInt(btn.getAttribute("data-judge"), 10);
    }
    refreshQFormUI();
  }
  function publishQuestionForm(){
    var f = qFormState();
    var stemEl = byId("cfQStem"), optsEl = byId("cfQOpts");
    var text = stemEl ? stemEl.value.trim() : "";
    var hasImg = !!state.qImage;
    if(!text && !hasImg){ toast("请输入题干，或选择题目图片", "warn"); return; }
    var fullStem = text + (hasImg ? ((text ? "\n\n" : "") + "![题目图片](" + state.qImage + ")") : "");
    var options = [], answerIndex = -1, answerIndexes = [], multi = false;
    if(f.type === "subjective"){
      options = []; answerIndex = -1; answerIndexes = [];
    } else if(f.type === "judge"){
      if(f.judge === null || f.judge === undefined){ toast("判断题请点选「对」或「错」作为正确答案", "warn"); return; }
      options = ["对", "错"]; answerIndex = f.judge; answerIndexes = [f.judge];
    } else {
      var list = optsEl ? optsEl.value.split(/\r?\n/).map(function(x){ return x.trim(); }).filter(Boolean) : [];
      var letters = "ABCDE";
      var chosen = [];
      if(list.length >= 2){
        options = list.slice(0, 5);
        chosen = f.corrects.map(function(L){ return letters.indexOf(L); })
          .filter(function(i){ return i >= 0 && i < options.length; });
        if(!chosen.length){ toast("请点选正确选项（A–" + letters.charAt(options.length - 1) + "）", "warn"); return; }
      } else {
        if(f.pickOpts.length < 2){ toast("选项框为空：请点选本题有哪些选项（至少 2 个）", "warn"); return; }
        var sorted = f.pickOpts.slice().sort();
        chosen = f.corrects.map(function(L){ return sorted.indexOf(L); }).filter(function(i){ return i >= 0; });
        if(!chosen.length){ toast("请点选正确选项", "warn"); return; }
        options = sorted.map(function(L){ return "选项 " + L; });
      }
      chosen = chosen.filter(function(v, i, a){ return a.indexOf(v) === i; }).sort(function(a, b){ return a - b; });
      if(f.multi){
        multi = true; answerIndexes = chosen; answerIndex = -2;
      } else {
        if(chosen.length !== 1){ chosen = [chosen[0]]; }
        multi = false; answerIndexes = chosen; answerIndex = chosen[0];
      }
    }
    var payload = {stem: fullStem, options: options, answer_index: answerIndex, multi: multi};
    if(answerIndexes.length) payload.answer_indexes = answerIndexes;
    cloud().publishQuestion(payload).then(function(){
      toast("题目已发布给学生端");
      if(stemEl) stemEl.value = "";
      if(optsEl) optsEl.value = "";
      state.qImage = "";
      var pv = byId("cfQImgPrev"); if(pv) pv.innerHTML = "";
      state.qForm = {type: f.type, src: f.src, pickOpts: [], corrects: [], multi: false, judge: null};
      refreshQFormUI();
      refreshTeacherList();
    }).catch(function(err){ toast(err.message, "warn"); });
  }
  function refreshTeacherList(){
    var m = state.modal;
    if(!m || m.hidden) return;
    var box = byId("cfLiveDmList");
    if(box){
      cloud().fetchDanmaku(0, 100).then(function(rows){
        box.innerHTML = rows.length ? rows.slice().reverse().map(function(r){
          return '<div class="cf-dm-row"><span class="cf-dm-nick">' + esc(r.nickname) + "</span>" +
            '<span class="cf-dm-text">' + esc(r.content) + "</span>" +
            (r.visible !== false ? '<button type="button" class="cf-dm-hide" data-hide="' + r.id + '">隐藏</button>' : '<span class="cf-dm-hidden">已隐藏</span>') +
            "</div>";
        }).join("") : '<div class="cf-empty">暂无弹幕</div>';
      }).catch(function(){});
    }
    var qbox = byId("cfLiveQuestionList");
    if(qbox){
      cloud().fetchQuestions(0).then(function(rows){
        state.live.questions = rows || [];
        var qDesc = (rows || []).slice().sort(function(a, b){
          return (parseInt(b.id, 10) || 0) - (parseInt(a.id, 10) || 0);
        });
        qbox.innerHTML = qDesc.length ? qDesc.map(function(r){
          var opts = parseOptions(r.options);
          return '<div class="cf-q-row"><b>#' + r.id + " " + escStem(r.stem) + "</b>" +
            '<span class="cf-sub">' + (opts.length ? opts.map(function(o, i){ return "ABCD"[i] + ". " + esc(o); }).join(" · ") : "主观题（无选项）") + "</span>" +
            '<button type="button" class="cf-btn ghost" data-stats="' + r.id + '">答题统计</button>' +
            '<button type="button" class="cf-btn ghost" data-withdraw="' + r.id + '">撤回</button></div>';
        }).join("") : '<div class="cf-empty">暂无已发布题目</div>';
      }).catch(function(){});
    }
  }
  function parseOptions(raw){
    if(Array.isArray(raw)) return raw;
    try { var a = JSON.parse(raw || "[]"); return Array.isArray(a) ? a : []; } catch(e){ return []; }
  }
  function openLivePanel(){
    var id = liveIdentity();
    if(!id) return openLiveEntry();
    if(id.role === "teacher") openTeacherPanel(id);
    else openStudentPanel(id);
  }
  function openTeacherPanel(id){
    var body =
      '<div class="cf-live-head"><span class="cf-badge teacher">教师端</span> 课堂 ' + esc(id.room || cloud().config.defaultRoom) + ' · ' + esc(id.nickname) +
      ' <button type="button" class="cf-btn ghost" data-cf-modal="liveSwitch">切换身份</button></div>' +
      '<div class="cf-archive-bar"><button type="button" class="cf-btn ghost" data-cf-modal="overall">全班答题总览</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="checkinOpen">课堂签到</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="dmStats">有效弹幕统计</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="changeCode">修改教师口令</button>' +
      '<button type="button" class="cf-btn" data-cf-modal="archiveOpen">结束课堂并归档</button>' +
      '<span class="cf-sub">把本节课的名单、弹幕、题目、答卷与统计摘要写入仓库 data/classroom/</span></div>' +
      '<div id="cfLiveStatus" class="cf-live-status">同步状态加载中…</div>' +
      '<h4 class="cf-h4">发布随堂题</h4>' +
      '<div class="cf-qform-row"><span class="cf-qform-label">题型</span>' +
        '<button type="button" class="cf-seg on" data-qtype="choice">选择题</button>' +
        '<button type="button" class="cf-seg" data-qtype="judge">判断题</button>' +
        '<button type="button" class="cf-seg" data-qtype="subjective">主观题</button>' +
      '</div>' +
      '<div class="cf-qform-row"><span class="cf-qform-label">出题方式</span>' +
        '<button type="button" class="cf-seg on" data-qsrc="text">打字</button>' +
        '<button type="button" class="cf-seg" data-qsrc="image">图片</button>' +
      '</div>' +
      '<div id="cfQStemWrap"><label class="cf-field"><span id="cfQStemLabel">题干</span><textarea id="cfQStem" rows="2" maxlength="4000" placeholder="例如：需求分析阶段的核心产出是什么？"></textarea></label></div>' +
      '<div id="cfQImgWrap" class="cf-q-tools" hidden><label class="cf-btn ghost cf-file-btn">选择图片<input type="file" id="cfQImg" accept="image/*" hidden></label><span class="cf-sub">只需图片时题干可留空，发布后学生端显示图片</span></div>' +
      '<div id="cfQImgPrev"></div>' +
      '<div id="cfQOptsWrap">' +
        '<label class="cf-field"><span id="cfQOptsLabel">选项（每行一个，A–E；可留空，发布时点选）</span><textarea id="cfQOpts" rows="4" placeholder="需求规格说明书&#10;项目计划&#10;测试报告&#10;用户手册"></textarea></label>' +
        '<div class="cf-q-pick" id="cfQPick" hidden>' +
          '<div class="cf-pick-row"><span class="cf-pick-label">本题有哪些选项</span><div class="cf-pick-opts" id="cfQPickOpts">' +
            '<button type="button" class="cf-seg" data-pick-opt="A">A</button><button type="button" class="cf-seg" data-pick-opt="B">B</button><button type="button" class="cf-seg" data-pick-opt="C">C</button><button type="button" class="cf-seg" data-pick-opt="D">D</button><button type="button" class="cf-seg" data-pick-opt="E">E</button>' +
          '</div></div>' +
        '</div>' +
        '<div class="cf-q-pick" id="cfQCorrectWrap">' +
          '<div class="cf-pick-row"><span class="cf-pick-label">答题方式</span><div class="cf-pick-opts" id="cfQMultiWrap">' +
            '<button type="button" class="cf-seg on" data-qmulti="0">单选</button><button type="button" class="cf-seg" data-qmulti="1">多选</button>' +
          '</div></div>' +
          '<div class="cf-pick-row"><span class="cf-pick-label" id="cfQCorrectLabel">正确选项（单选）</span><div class="cf-pick-opts" id="cfQPickAns">' +
            '<button type="button" class="cf-seg" data-pick-ans="A">A</button><button type="button" class="cf-seg" data-pick-ans="B">B</button><button type="button" class="cf-seg" data-pick-ans="C">C</button><button type="button" class="cf-seg" data-pick-ans="D">D</button><button type="button" class="cf-seg" data-pick-ans="E">E</button>' +
          '</div></div>' +
        '</div>' +
      '</div>' +
      '<div id="cfQJudgeWrap" class="cf-q-pick" hidden>' +
        '<div class="cf-pick-row"><span class="cf-pick-label">正确答案（必选）</span><div class="cf-pick-opts" id="cfQJudgeAns">' +
          '<button type="button" class="cf-seg" data-judge="0">对</button><button type="button" class="cf-seg" data-judge="1">错</button>' +
        '</div></div>' +
      '</div>' +
      '<button type="button" class="cf-btn" data-cf-modal="livePublish">发布题目</button>' +
      '<h4 class="cf-h4">弹幕管理</h4><div id="cfLiveDmList" class="cf-live-list"><div class="cf-empty">加载中…</div></div>' +
      '<h4 class="cf-h4">已发布题目</h4><div id="cfLiveQuestionList" class="cf-live-list"><div class="cf-empty">加载中…</div></div>';
    var foot = '<button type="button" class="cf-btn ghost" data-cf-modal="close">关闭</button>';
    openModal("课堂互动 · 教师端", body, foot);
    if(!state.live.running) startLiveSync();
    state.qForm = {type: "choice", src: "text", pickOpts: [], pickAns: null, judge: null};
    refreshQFormUI();
    refreshLiveStatus();
    refreshTeacherList();
    var mb = state.modal.querySelector(".cf-modal-body");
    mb.addEventListener("click", function(e){
      var t = e.target;
      if(t.matches && t.matches("[data-hide]")){
        var hideId = t.getAttribute("data-hide");
        cloud().hideDanmaku(hideId).then(function(){
          toast("已隐藏该弹幕");
          var hid = parseInt(hideId, 10);
          danmakuStats.items.forEach(function(r){ if(parseInt(r && r.id, 10) === hid) r.visible = false; });
          recomputeDanmakuStats();
          refreshTeacherList();
        }).catch(function(err){ toast(err.message, "warn"); });
      }
      if(t.matches && t.matches("[data-withdraw]")){
        cloud().withdrawQuestion(t.getAttribute("data-withdraw")).then(function(){ toast("题目已撤回"); refreshTeacherList(); }).catch(function(err){ toast(err.message, "warn"); });
      }
      if(t.matches && t.matches("[data-stats]")) showStats(t.getAttribute("data-stats"));
      var qa = t.closest ? t.closest("[data-qtype],[data-qsrc],[data-pick-opt],[data-pick-ans],[data-qmulti],[data-judge]") : null;
      if(qa) handleQFormClick(qa);
    });
    mb.addEventListener("input", function(e){
      if(e.target && (e.target.id === "cfQOpts" || e.target.id === "cfQStem")) refreshQFormUI();
    });
    mb.addEventListener("change", function(e){
      var t = e.target;
      if(t && t.id === "cfQImg"){ pickQuestionImage(t.files && t.files[0]); t.value = ""; }
    });
  }
  /* ---------------- 答题统计（纯函数部分，便于自动化测试） ----------------
     statsOf(rows, answerIndex)
       rows        云端 cf_answers 记录数组（id / display_name / choice）
       answerIndex 正确答案下标；null 表示不可用（列级权限拒绝等）
     口径：同一昵称对同一题多次提交，按「末次提交」计 1 份，并如实给出重复人次。 */
  function statsOf(rows, answerIndex, answerIndexes){
    var list = (rows || []).slice().sort(function(a, b){ return (parseInt(a.id, 10) || 0) - (parseInt(b.id, 10) || 0); });
    /* 主观题（answerIndex = -1）：按昵称末次取文本答案，不判对错 */
    if(answerIndex === -1 || answerIndex === "subjective"){
      var sMap = {}, sOrder = [], sAttempts = {}, sDup = 0, sDetails = [];
      list.forEach(function(r){
        var nm = String(r.display_name == null ? "" : r.display_name).trim() || "匿名";
        var tx = String(r.text != null ? r.text : (typeof r.choice === "string" ? r.choice : "")).trim();
        if(!tx) return;
        sAttempts[nm] = (sAttempts[nm] || 0) + 1;
        if(sMap[nm] !== undefined) sDup++; else sOrder.push(nm);
        sMap[nm] = tx;
      });
      sOrder.forEach(function(nm){
        sDetails.push({name: nm, choice: null, text: sMap[nm], right: null, attempts: sAttempts[nm] || 1});
      });
      return {counts: [0, 0, 0, 0, 0], total: sOrder.length, dup: sDup, invalid: 0, correct: 0,
        answerIndex: -1, answerIndexes: [], multi: false, subjective: true, details: sDetails};
    }
    /* 答案集合（多选）：answerIndex = -2 或 answerIndexes 长度 > 1 */
    var keyIdx = Array.isArray(answerIndexes)
      ? answerIndexes.map(function(x){ return parseInt(x, 10); }).filter(function(x){ return x >= 0 && x < 5; })
          .filter(function(v, i, a){ return a.indexOf(v) === i; }).sort(function(a, b){ return a - b; })
      : [];
    var isMulti = (answerIndex === -2) || keyIdx.length > 1;
    if(isMulti){
      var mMap = {}, mOrder = [], mAttempts = {}, mDup = 0, mInvalid = 0;
      list.forEach(function(r){
        var name = String(r.display_name == null ? "" : r.display_name).trim() || "匿名";
        var chs = Array.isArray(r.choices) ? r.choices : (Array.isArray(r.choice) ? r.choice : []);
        chs = chs.map(function(x){ return parseInt(x, 10); }).filter(function(x){ return x >= 0 && x < 5; })
          .filter(function(v, i, a){ return a.indexOf(v) === i; }).sort(function(a, b){ return a - b; });
        if(!chs.length){ mInvalid++; return; }
        mAttempts[name] = (mAttempts[name] || 0) + 1;
        if(mMap[name]) mDup++; else mOrder.push(name);
        mMap[name] = chs;
      });
      var mCounts = [0, 0, 0, 0, 0], mCorrect = 0, mDetails = [];
      var hasMKey = keyIdx.length > 0;
      mOrder.forEach(function(name){
        var chs2 = mMap[name];
        chs2.forEach(function(i){ mCounts[i]++; });
        var right = hasMKey && chs2.length === keyIdx.length && chs2.every(function(v, i){ return v === keyIdx[i]; });
        if(right) mCorrect++;
        mDetails.push({name: name, choice: null, choices: chs2, right: right, attempts: mAttempts[name] || 1});
      });
      return {counts: mCounts, total: mOrder.length, dup: mDup, invalid: mInvalid, correct: mCorrect,
        answerIndex: -2, answerIndexes: keyIdx, multi: true, subjective: false, details: mDetails};
    }
    var map = {}, order = [], attempts = {}, dup = 0, invalid = 0;
    list.forEach(function(r){
      var ch = parseInt(r.choice, 10);
      if(!(ch >= 0 && ch < 5)){ invalid++; return; }
      var name = String(r.display_name == null ? "" : r.display_name).trim() || "匿名";
      attempts[name] = (attempts[name] || 0) + 1;
      if(map[name]) dup++;
      else order.push(name);
      map[name] = {choice: ch, raw: r};
    });
    var counts = [0, 0, 0, 0, 0], correct = 0, details = [];
    var hasKey = answerIndex !== null && answerIndex !== undefined && answerIndex >= 0 && answerIndex < 5;
    order.forEach(function(name){
      var c = map[name].choice;
      counts[c]++;
      var right = hasKey && c === answerIndex;
      if(right) correct++;
      details.push({name: name, choice: c, right: right, attempts: attempts[name] || 1});
    });
    return {
      counts: counts,
      total: order.length,
      dup: dup,
      invalid: invalid,
      correct: correct,
      answerIndex: hasKey ? answerIndex : null,
      answerIndexes: hasKey ? [answerIndex] : [],
      multi: false,
      subjective: false,
      details: details
    };
  }
  /* 全课堂总览：把「全部题目 + 全部作答」聚合为
       - students: 每人一行（已答题数 / 答对数 / 正确率 / 未答题数）
       - perQuestion: 每题一行（有效作答 / 答对 / 正确率）
     每题内部仍按昵称末次去重，与单题统计口径完全一致。 */
  function overallOf(questions, answers){
    var byQ = {};
    (answers || []).forEach(function(a){
      var k = String(a.question_id);
      (byQ[k] = byQ[k] || []).push(a);
    });
    var students = {}, order = [], perQ = [];
    var qs = questions || [];
    qs.forEach(function(q){
      var ai = (q.answer_index === null || q.answer_index === undefined) ? null : parseInt(q.answer_index, 10);
      if(isNaN(ai)) ai = null;
      var s = statsOf(byQ[String(q.id)] || [], ai, q.answer_indexes);
      perQ.push({
        id: q.id, stem: q.stem, answerIndex: s.answerIndex,
        answerIndexes: s.answerIndexes || [],
        multi: !!s.multi,
        subjective: !!s.subjective,
        total: s.total, correct: s.correct,
        rate: s.subjective ? "—" : (s.total ? pctOf(s.correct, s.total) : "—"),
        details: s.details
      });
      s.details.forEach(function(d){
        var st = students[d.name];
        if(!st){ st = students[d.name] = {name: d.name, answered: 0, correct: 0, objAnswered: 0}; order.push(d.name); }
        st.answered++;
        if(!s.subjective) st.objAnswered++;
        if(d.right === true) st.correct++;
      });
    });
    var qn = qs.length;
    var list = order.map(function(n){
      var st = students[n];
      return {
        name: n, answered: st.answered, correct: st.correct,
        objAnswered: st.objAnswered || 0,
        unanswered: Math.max(0, qn - st.answered),
        rate: st.objAnswered ? pctOf(st.correct, st.objAnswered) : "—"
      };
    });
    list.sort(function(a, b){ return b.correct - a.correct || b.answered - a.answered; });
    return {questionCount: qn, studentCount: list.length, students: list, perQuestion: perQ};
  }
  function pctOf(n, total){
    if(!total) return "0%";
    return (Math.round(n * 1000 / total) / 10) + "%";
  }
  function csvCell(v){
    var s = String(v == null ? "" : v);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  /* CSV 与 xlsx 共用同一份二维数组，避免两套格式各写一遍、内容还不一致：
     题目信息只出现一次，选项表与逐人明细分开，不再逐行重复题干。 */
  function statsCsv(qid, stem, opts, s){
    var out = [];
    statsAoaSummary(qid, stem, opts, s).forEach(function(r){
      out.push(r.map(csvCell).join(","));
    });
    out.push("");
    statsAoaDetails(s).forEach(function(r){ out.push(r.map(csvCell).join(",")); });
    return out.join("\r\n");
  }
  function downloadTextFile(name, text, mime){
    try {
      var blob = new Blob([text], {type: mime || "text/plain;charset=utf-8"});
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function(){ URL.revokeObjectURL(url); }, 1500);
      return true;
    } catch(e){ return false; }
  }

  /* ---------------- 课堂数据仓：脱敏、哈希与归档文件组装（纯函数） ----------------
     设计要点：
     ① 学号入仓前打码（2503****29），跨表主键统一用 studentKey，盐值不入仓；
     ② 归档文件按「一节课一目录」组织，弹幕/题目/答卷用 JSONL，便于 git diff；
     ③ 幂等键由课堂号、日期与各表最大 id / 条目数决定，重复归档不产生重复提交。 */
  var ARCHIVE_SCHEMA = 1;

  /* SHA-256：纯 JS 实现，避免 crypto.subtle 在 file:// 下不可用 */
  function sha256Hex(input){
    function rr(n, x){ return (x >>> n) | (x << (32 - n)); }
    var K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
      0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
      0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
      0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
      0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
      0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
      0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
      0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
    var H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    var s = unescape(encodeURIComponent(String(input == null ? "" : input)));
    var bytes = [];
    for(var i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i) & 255);
    var bitLen = bytes.length * 8;
    bytes.push(0x80);
    while(bytes.length % 64 !== 56) bytes.push(0);
    var hi = Math.floor(bitLen / 4294967296), lo = bitLen >>> 0;
    bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255);
    bytes.push((lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
    var w = new Array(64);
    for(var off = 0; off < bytes.length; off += 64){
      for(var t = 0; t < 16; t++){
        w[t] = (bytes[off + t * 4] << 24) | (bytes[off + t * 4 + 1] << 16) |
               (bytes[off + t * 4 + 2] << 8) | bytes[off + t * 4 + 3];
      }
      for(t = 16; t < 64; t++){
        var x = w[t - 15], y = w[t - 2];
        var s0 = rr(7, x) ^ rr(18, x) ^ (x >>> 3);
        var s1 = rr(17, y) ^ rr(19, y) ^ (y >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for(t = 0; t < 64; t++){
        var S1 = rr(6, e) ^ rr(11, e) ^ rr(25, e);
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + K[t] + w[t]) | 0;
        var S0 = rr(2, a) ^ rr(13, a) ^ rr(22, a);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0;
        d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    return H.map(function(n){
      var hex = (n >>> 0).toString(16);
      return "00000000".slice(hex.length) + hex;
    }).join("");
  }

  /* 教师口令：默认 123456，可由教师在本机修改。
     存储形式为 sha256(口令|盐)，不保存明文；校验只在本机进行，
     作用是把「演示角色」与「学生」区分开，不构成服务端鉴权。 */
  function teacherCodeState(){
    try {
      var raw = localStorage.getItem(TEACHER_CODE_KEY);
      var o = raw ? JSON.parse(raw) : null;
      return (o && o.hash && o.salt) ? o : null;
    } catch(e){ return null; }
  }
  function isDefaultTeacherCode(){ return !teacherCodeState(); }
  function setTeacherCode(code){
    var salt = sha256Hex(String(Date.now()) + "|" + Math.random()).slice(0, 8);
    var rec = {hash: sha256Hex(trim(code) + "|" + salt), salt: salt, updatedAt: new Date().toISOString()};
    try { localStorage.setItem(TEACHER_CODE_KEY, JSON.stringify(rec)); return true; } catch(e){ return false; }
  }
  function verifyTeacherCode(code){
    var input = trim(code);
    if(!input) return false;
    var st = teacherCodeState();
    if(!st) return input === DEFAULT_TEACHER_CODE;
    return sha256Hex(input + "|" + st.salt) === st.hash;
  }
  function maskStudentId(sid){
    var s = trim(sid);
    if(!s) return "";
    if(s.length <= 6) return s.replace(/[\s\S]/g, "*");
    return s.slice(0, 4) + "****" + s.slice(-2);
  }
  function studentKeyOf(sid, salt){
    return sha256Hex(trim(sid) + "|" + (salt || "isad")).slice(0, 16);
  }

  /* 组装一节课的归档文件；ctx = {room, date, teacher, roster, danmaku, questions, answers, salt, archivedAt} */
  function buildArchiveFiles(ctx){
    var c = ctx || {};
    var room = trim(c.room) || "ISAD";
    var date = trim(c.date) || new Date().toISOString().slice(0, 10);
    var dir = "data/classroom/" + date + "-" + room;
    var salt = c.salt || "isad";
    var archivedAt = c.archivedAt || new Date().toISOString();
    var students = ((c.roster && c.roster.students) || []).map(function(s){
      return {
        studentKey: studentKeyOf(s.学号, salt),
        studentIdMasked: maskStudentId(s.学号),
        name: s.姓名 || "",
        major: s.专业 || MAJOR_FALLBACK,
        status: s.状态 || "正常",
        remark: s.备注 || ""
      };
    });
    var att = {total: students.length, 正常: 0, 请假: 0, 缺勤: 0, 迟到: 0, 早退: 0, 其他: 0};
    students.forEach(function(s){ att[s.status] = (att[s.status] || 0) + 1; });
    att.出勤率 = students.length
      ? (Math.round((att.正常 + att.迟到) * 1000 / students.length) / 10) + "%"
      : "0%";

    var danmaku = (c.danmaku || []).map(function(d){
      return {id: d.id, nickname: d.nickname, content: d.content, visible: d.visible !== false, createdAt: d.created_at};
    });
    var questions = (c.questions || []).map(function(q){
      return {id: q.id, stem: q.stem, options: parseOptions(q.options), answerIndex: q.answer_index,
        answerIndexes: Array.isArray(q.answer_indexes) ? q.answer_indexes : [],
        multi: !!q.multi || parseInt(q.answer_index, 10) === -2,
        explanation: q.explanation || "", published: q.published !== false, createdAt: q.created_at};
    });

    var answerRows = [], perQ = {};
    (c.questions || []).forEach(function(q){
      var rows = (c.answers || {})[q.id] || [];
      var attempt = {};
      rows.slice().sort(function(x, y){ return (x.id || 0) - (y.id || 0); }).forEach(function(a){
        var name = trim(a.display_name) || "匿名";
        attempt[name] = (attempt[name] || 0) + 1;
        var chv = parseInt(a.choice, 10);
        var rec = {id: a.id, questionId: q.id, displayName: name,
          choice: isFinite(chv) ? chv : null,
          createdAt: a.created_at, attemptNo: attempt[name]};
        if(Array.isArray(a.choices)){
          rec.choices = a.choices.map(function(x){ return parseInt(x, 10); })
            .filter(function(x){ return x >= 0 && x < 5; })
            .filter(function(v, i, arr){ return arr.indexOf(v) === i; })
            .sort(function(x, y){ return x - y; });
        }
        if(a.text != null && String(a.text) !== "") rec.text = String(a.text);
        answerRows.push(rec);
      });
      var map = {}, counts = [0, 0, 0, 0, 0], correct = 0;
      var qIsSubjective = parseInt(q.answer_index, 10) === -1;
      var qIsMulti = parseInt(q.answer_index, 10) === -2 || !!q.multi;
      var qKeyIdx = Array.isArray(q.answer_indexes) ? q.answer_indexes.map(function(x){ return parseInt(x, 10); })
        .filter(function(x){ return x >= 0 && x < 5; }).sort(function(a, b){ return a - b; }) : [];
      rows.slice().sort(function(x, y){ return (parseInt(x.id, 10) || 0) - (parseInt(y.id, 10) || 0); })
        .forEach(function(a){
          var nm = trim(a.display_name) || "匿名";
          if(qIsSubjective){
            var tx = String(a.text != null ? a.text : (typeof a.choice === "string" ? a.choice : "")).trim();
            if(tx) map[nm] = tx;
            return;
          }
          if(qIsMulti){
            var chs = Array.isArray(a.choices) ? a.choices : [];
            chs = chs.map(function(x){ return parseInt(x, 10); }).filter(function(x){ return x >= 0 && x < 5; })
              .filter(function(v, i, arr){ return arr.indexOf(v) === i; }).sort(function(x, y){ return x - y; });
            if(chs.length) map[nm] = chs;
            return;
          }
          var ch = parseInt(a.choice, 10);
          if(ch >= 0 && ch < 5){ map[nm] = ch; }
        });
      var total = Object.keys(map).length;
      if(qIsSubjective){
        perQ[q.id] = {total: total, counts: counts, correct: 0, correctRate: "—"};
      } else if(qIsMulti){
        Object.keys(map).forEach(function(n){
          map[n].forEach(function(i){ counts[i]++; });
          var ok = qKeyIdx.length > 0 && map[n].length === qKeyIdx.length && map[n].every(function(v, i){ return v === qKeyIdx[i]; });
          if(ok) correct++;
        });
        perQ[q.id] = {total: total, counts: counts, correct: correct,
          correctRate: total ? (Math.round(correct * 1000 / total) / 10) + "%" : "0%"};
      } else {
        Object.keys(map).forEach(function(n){
          counts[map[n]]++;
          if(parseInt(q.answer_index, 10) === map[n]) correct++;
        });
        perQ[q.id] = {total: total, counts: counts, correct: correct,
          correctRate: total ? (Math.round(correct * 1000 / total) / 10) + "%" : "0%"};
      }
    });

    var maxId = function(arr){ return arr.reduce(function(m, x){ return Math.max(m, parseInt(x.id, 10) || 0); }, 0); };
    var idempotencyKey = sha256Hex([date, room, students.length, danmaku.length, maxId(danmaku),
      questions.length, maxId(questions), answerRows.length, maxId(answerRows)].join("|")).slice(0, 16);

    var meta = {
      schemaVersion: ARCHIVE_SCHEMA,
      classroom: room,
      date: date,
      teacher: trim(c.teacher) || "",
      archivedAt: archivedAt,
      idempotencyKey: idempotencyKey,
      counts: {students: students.length, danmaku: danmaku.length, questions: questions.length, answers: answerRows.length},
      privacy: {studentIdMasked: true, keyAlgorithm: "sha256(学号|salt)[0:16]", saltStored: false}
    };
    var summary = {
      schemaVersion: ARCHIVE_SCHEMA,
      idempotencyKey: idempotencyKey,
      attendance: att,
      danmaku: {total: danmaku.length, visible: danmaku.filter(function(d){ return d.visible; }).length},
      questions: {published: questions.filter(function(q){ return q.published; }).length, perQuestion: perQ},
      answers: {rows: answerRows.length, uniqueStudents: Object.keys(answerRows.reduce(function(m, a){
        m[a.questionId + "#" + a.displayName] = 1; return m; }, {})).length}
    };

    var joinLines = function(arr){ return arr.length ? arr.map(function(o){ return JSON.stringify(o); }).join("\n") + "\n" : ""; };
    var files = {};
    files[dir + "/课堂信息.json"] = JSON.stringify(meta, null, 2);
    files[dir + "/名单快照.json"] = JSON.stringify({
      schemaVersion: ARCHIVE_SCHEMA,
      course: (c.roster && c.roster.course) || "信息系统分析与设计",
      updatedAt: (c.roster && c.roster.updatedAt) || "",
      count: students.length,
      students: students
    }, null, 2);
    files[dir + "/弹幕记录.jsonl"] = joinLines(danmaku);
    files[dir + "/题目记录.jsonl"] = joinLines(questions);
    files[dir + "/作答记录.jsonl"] = joinLines(answerRows);
    files[dir + "/统计摘要.json"] = JSON.stringify(summary, null, 2);
    return {dir: dir, files: files, meta: meta, summary: summary, idempotencyKey: idempotencyKey};
  }

  var lastStats = null;
  var lastOverall = null;
  function showStats(qid){
    var c = cloud();
    if(!c){ toast("云端数据层未就绪", "warn"); return; }
    var cached = (state.live.questions || []).filter(function(q){ return String(q.id) === String(qid); })[0] || null;
    var keyPromise = (typeof c.fetchQuestionKey === "function")
      ? c.fetchQuestionKey(qid).catch(function(){ return null; })
      : Promise.resolve(null);
    Promise.all([c.fetchAnswers(qid), keyPromise]).then(function(res){
      var rows = res[0] || [];
      var keyRow = res[1] || null;
      var answerIndex = (keyRow && keyRow.answer_index !== null && keyRow.answer_index !== undefined)
        ? parseInt(keyRow.answer_index, 10) : null;
      if(answerIndex !== null && answerIndex !== -1 && answerIndex !== -2 && !(answerIndex >= 0 && answerIndex < 5)) answerIndex = null;
      var answerIndexes = (keyRow && Array.isArray(keyRow.answer_indexes)) ? keyRow.answer_indexes : null;
      var s = statsOf(rows, answerIndex, answerIndexes);
      var stem = (cached && cached.stem) || ("题目 #" + qid);
      var opts = cached ? parseOptions(cached.options) : [];
      lastStats = {qid: qid, stem: stem, opts: opts, s: s,
        room: (c.getIdentity() || {}).room || "",
        date: new Date().toISOString().slice(0, 10)};

      var body = "";
      if(s.subjective){
        body += '<div class="cf-dash-head">' +
          '<div class="cf-dash-q">#' + esc(qid) + "　" + escStem(stem) + "</div>" +
          '<div class="cf-dash-kpi">' +
            '<span class="cf-kpi"><b>' + s.total + "</b><i>已提交</i></span>" +
            '<span class="cf-kpi"><b>主观</b><i>题型</i></span>' +
            (s.dup ? '<span class="cf-kpi"><b>' + s.dup + "</b><i>异常重复</i></span>" : "") +
          "</div></div>";
        if(!s.total){
          body += '<div class="cf-empty">本题暂无作答，学生提交后会即时汇总。</div>';
        } else {
          body += '<div class="cf-text-answers">' + s.details.map(function(d){
            return '<div class="cf-text-answer"><b>' + esc(d.name) + "</b><p>" + esc(d.text) + "</p></div>";
          }).join("") + "</div>";
        }
      } else {
        body += '<div class="cf-dash-head">' +
          '<div class="cf-dash-q">#' + esc(qid) + "　" + escStem(stem) + "</div>" +
          '<div class="cf-dash-kpi">' +
            '<span class="cf-kpi"><b>' + (s.answerIndex === null || !s.total ? "—" : pctOf(s.correct, s.total)) + "</b><i>正确率</i></span>" +
            '<span class="cf-kpi"><b>' + s.total + "</b><i>有效作答</i></span>" +
            '<span class="cf-kpi"><b>' + (s.answerIndex === null ? "—" : (s.multi ? s.answerIndexes.map(function(i){ return "ABCDE".charAt(i); }).join(", ") : "ABCDE".charAt(s.answerIndex))) + "</b><i>正确答案</i></span>" +
            (s.dup ? '<span class="cf-kpi"><b>' + s.dup + "</b><i>异常重复</i></span>" : "") +
          "</div></div>";

        if(!s.total){
          body += '<div class="cf-empty">本题暂无作答，学生提交后会即时汇总。</div>';
        } else {
          var barCount = (opts.length > 4 || (s.answerIndexes || []).some(function(x){ return x >= 4; }) || s.counts[4]) ? 5 : 4;
          body += '<div class="cf-bars">' + ["A", "B", "C", "D", "E"].slice(0, barCount).map(function(k, i){
            var w = Math.round(s.counts[i] * 100 / s.total);
            var isKey = s.multi ? (s.answerIndexes || []).indexOf(i) > -1 : s.answerIndex === i;
            return '<div class="cf-bar-row' + (isKey ? " is-key" : "") + '">' +
              '<span class="cf-bar-k">' + k + "</span>" +
              '<div class="cf-bar-track"><div class="cf-bar-fill" style="width:' + w + '%"></div></div>' +
              '<span class="cf-bar-v">' + s.counts[i] + " 人 · " + w + "%</span></div>";
          }).join("") + "</div>";

          body += '<div class="cf-people">' + s.details.map(function(d){
            var cls = s.answerIndex === null ? "is-na" : (d.right ? "is-right" : "is-wrong");
            var pickTxt = s.multi
              ? (d.choices || []).map(function(i){ return "ABCDE".charAt(i); }).join(",")
              : "ABCDE".charAt(d.choice);
            return '<span class="cf-person ' + cls + '">' + esc(d.name) +
              "<em>" + pickTxt + "</em></span>";
          }).join("") + "</div>";
        }

        if(s.answerIndex === null){
          body += '<p class="cf-acc">正确率不可用：未能读取答案列（学生端为列级权限禁止，教师端需走取答案通道）。</p>';
        }
        if(s.invalid){
          body += '<p class="cf-acc">另有 ' + s.invalid + " 条无效选项未计入。</p>";
        }
      }

      var dis = s.total ? "" : " disabled";
      var foot =
        '<button type="button" class="cf-btn" data-cf-modal="saveStats"' + dis + '>保存答题记录</button>' +
        '<button type="button" class="cf-btn ghost" data-cf-modal="overall">全班总览</button>' +
        '<button type="button" class="cf-btn ghost" data-cf-modal="recordRoot">保存位置</button>' +
        '<button type="button" class="cf-btn ghost" data-cf-modal="liveBack">返回教师端</button>';
      openModal("本题答题情况", body, foot);
    }).catch(function(err){ toast(err.message || "统计加载失败", "warn"); });
  }
  /* 统计汇总表的二维数组：键值区 + 选项表，导出 xlsx 用 */
  function statsAoaSummary(qid, stem, opts, s){
    var rows = [
      ["题目ID", qid],
      ["题干", stem],
      ["有效作答（去重后）", s.total]
    ];
    if(s.dup) rows.push(["异常重复提交（按末次计票）", s.dup]);
    rows.push(["正确答案", s.answerIndex === null ? "不可用" : "ABCD".charAt(s.answerIndex)]);
    rows.push(["正确率", s.answerIndex === null ? "不可用" : (s.correct + "/" + s.total + " = " + pctOf(s.correct, s.total))]);
    rows.push([]);
    rows.push(["选项", "选项内容", "人数", "占比", "是否正确答案"]);
    ["A", "B", "C", "D"].forEach(function(k, i){
      rows.push([k, (opts && opts[i]) || "", s.counts[i], pctOf(s.counts[i], s.total),
        (s.answerIndex === i ? "是" : "")]);
    });
    return rows;
  }
  /* 逐人明细的二维数组 */
  function statsAoaDetails(s){
    var rows = [["序号", "姓名/昵称", "选择", "是否正确"]];
    if(!s.details.length){
      rows.push(["", "（本题暂无作答）", "", ""]);
      return rows;
    }
    var noKey = s.answerIndex === null;
    s.details.forEach(function(d, i){
      rows.push([i + 1, d.name, "ABCD".charAt(d.choice),
        (noKey ? "不可用" : (d.right ? "正确" : "错误"))]);
    });
    return rows;
  }
  /* 一个课堂一份文件：全班总览 / 逐题汇总 / 答题明细 三个工作表。
     每次由全量数据重新生成并覆盖，天然不产生重复行，也无需追加合并。 */
  function buildRecordsXlsx(XLSX, room, data, o){
    var wb = XLSX.utils.book_new();

    var ov = [["姓名", "已答", "答对", "未答", "正确率"]];
    o.students.forEach(function(x){
      ov.push([x.name, x.answered + "/" + o.questionCount, x.correct, x.unanswered, x.rate]);
    });
    var ws1 = XLSX.utils.aoa_to_sheet(ov);
    ws1["!cols"] = [{wch: 16}, {wch: 10}, {wch: 8}, {wch: 8}, {wch: 10}];
    XLSX.utils.book_append_sheet(wb, ws1, "全班总览");

    var qs = [["题号", "题干", "正确答案", "有效作答", "答对", "正确率"]];
    o.perQuestion.forEach(function(p){
      qs.push([p.id, stemText(p.stem),
        p.subjective ? "主观题" : (p.multi ? (p.answerIndexes || []).map(function(i){ return "ABCDE".charAt(i); }).join(",") : (p.answerIndex === null ? "不可用" : "ABCDE".charAt(p.answerIndex))),
        p.total, p.subjective ? "—" : p.correct, p.rate]);
    });
    var ws2 = XLSX.utils.aoa_to_sheet(qs);
    ws2["!cols"] = [{wch: 6}, {wch: 46}, {wch: 10}, {wch: 10}, {wch: 8}, {wch: 10}];
    XLSX.utils.book_append_sheet(wb, ws2, "逐题汇总");

    var dt = [["题号", "题干", "姓名/昵称", "选择", "是否正确"]];
    o.perQuestion.forEach(function(p){
      (p.details || []).forEach(function(d){
        dt.push([p.id, stemText(p.stem), d.name,
          p.subjective ? String(d.text == null ? "" : d.text) : (p.multi ? (d.choices || []).map(function(i){ return "ABCDE".charAt(i); }).join(",") : "ABCDE".charAt(d.choice)),
          p.subjective ? "已提交" : (p.answerIndex === null ? "不可用" : (d.right ? "正确" : "错误"))]);
      });
    });
    var ws3 = XLSX.utils.aoa_to_sheet(dt);
    ws3["!cols"] = [{wch: 6}, {wch: 40}, {wch: 16}, {wch: 8}, {wch: 10}];
    XLSX.utils.book_append_sheet(wb, ws3, "答题明细");

    return XLSX.write(wb, {bookType: "xlsx", type: "base64"});
  }
  /* 主观题答题记录：按人统计——每人答了主观题几道 / 主观题总数，不记对错。
     byStudent = [{name, answered}]（同一题多次提交按末次只算 1 道） */
  function buildSubjectiveXlsx(XLSX, room, published, byStudent){
    var wb = XLSX.utils.book_new();
    var rows = [["姓名/昵称", "答题数", "总题数"]];
    (byStudent || []).forEach(function(x){ rows.push([x.name, x.answered, published]); });
    if(!byStudent || !byStudent.length) rows.push(["（暂无作答）", 0, published]);
    var ws = XLSX.utils.aoa_to_sheet(rows);
    ws["!cols"] = [{wch: 18}, {wch: 10}, {wch: 10}];
    XLSX.utils.book_append_sheet(wb, ws, "主观题");
    return XLSX.write(wb, {bookType: "xlsx", type: "base64"});
  }
  /* 保存答题记录：写两个 xlsx（<root>/答题记录/<课堂号>/ 下）——
     答题记录-<课堂号>-选择判断.xlsx（全班总览/逐题汇总/答题明细，同原格式）
     答题记录-<课堂号>-主观题.xlsx（仅主观题总发布数与作答数）。
     目录句柄首次由用户选择，之后记住；权限失效时借本次点击重新申请。 */
  function saveStatsToFolder(){
    if(!lastStats){ toast("暂无可保存的统计", "warn"); return; }
    var room = (cloud() && cloud().getIdentity ? (cloud().getIdentity() || {}).room : "") || lastStats.room || "ISAD";
    var ready = (state.apiWrite === true) ? Promise.resolve(true) : ensureRecordRoot();
    ready.then(function(ok){
      if(!ok){ openSaveHelp("答题记录"); return; }
      /* 优先拉全量（全部题目 + 全部作答）生成完整报告；拉不到则退化为仅含当前题 */
      return collectAll().catch(function(){ return null; }).then(function(d){
        return loadXlsxLib().then(function(XLSX){
          var payload;
          if(d && d.questions && d.questions.length){
            payload = {questions: d.questions, answers: d.answers};
          } else {
            var qs = [{id: lastStats.qid, stem: lastStats.stem,
              options: JSON.stringify(lastStats.opts || []), answer_index: lastStats.s.answerIndex,
              answer_indexes: lastStats.s.answerIndexes || [], multi: !!lastStats.s.multi}];
            var ans = lastStats.s.details.map(function(x){
              var oo = {question_id: lastStats.qid, display_name: x.name, choice: x.choice};
              if(Array.isArray(x.choices)) oo.choices = x.choices.slice();
              if(x.text != null) oo.text = x.text;
              return oo;
            });
            payload = {questions: qs, answers: ans};
          }
          return writeAnswerRecords(XLSX, payload, room);
        });
      });
    }).catch(function(err){
      if(err && err.code === "NO_CHANNEL"){ openSaveHelp("答题记录"); return; }
      toast("写入失败：" + (err.message || ""), "warn");
    });
  }

  /* 生成并写入答题记录两份 xlsx（选择判断 / 主观题）：
     选择/判断题一份（原三表格式），主观题单独一份（只记发布数与作答数）。
     返回写入 Promise；无题目 / 无作答时也会生成仅含表头（或「暂无作答」）的文件。 */
  function writeAnswerRecords(XLSX, payload, room){
    var allQ = payload.questions || [];
    var allA = payload.answers || [];
    var objQs = allQ.filter(function(q){ return parseInt(q.answer_index, 10) !== -1; });
    var objIds = {};
    objQs.forEach(function(q){ objIds[String(q.id)] = true; });
    var objAns = allA.filter(function(a){ return objIds[String(a.question_id)]; });
    var subQs = allQ.filter(function(q){ return parseInt(q.answer_index, 10) === -1; });
    var subAns = allA.filter(function(a){ return !objIds[String(a.question_id)]; });

    var o = overallOf(objQs, objAns);
    var objFile = "答题记录-" + room + "-选择判断.xlsx";
    var b64Obj = buildRecordsXlsx(XLSX, room, {questions: objQs, answers: objAns}, o);

    /* 主观题按人统计：每人答过几道主观题（同题去重），总题数 = 主观题发布数 */
    var subMap = {}, subOrder = [];
    subQs.forEach(function(q){
      var rows = subAns.filter(function(a){ return String(a.question_id) === String(q.id); });
      statsOf(rows, -1).details.forEach(function(d){
        if(!subMap[d.name]){ subMap[d.name] = 0; subOrder.push(d.name); }
        subMap[d.name] += 1;
      });
    });
    var subByStudent = subOrder.map(function(n){ return {name: n, answered: subMap[n]}; });
    var subFile = "答题记录-" + room + "-主观题.xlsx";
    var b64Sub = buildSubjectiveXlsx(XLSX, room, subQs.length, subByStudent);

    var files = {};
    files[objFile] = {__b64: b64Obj};
    files[subFile] = {__b64: b64Sub};
    return writeRecords(RECORD_DIR.answers, files).then(function(res){
      toast("已保存 " + res.target + "：" + objFile + "（" + o.questionCount + " 题 · " + o.studentCount + " 人）、" + subFile + "（主观题 " + subQs.length + " 道 · " + subByStudent.length + " 人作答）");
    });
  }

  /* 全班答题总览保存：不依赖「本题答题统计」是否保存过；任何时候（含暂无作答）
     点击总览的「保存到答题记录」都会重新拉取全部题目与作答并写入两份 xlsx。 */
  function saveOverallToFolder(){
    var ready = (state.apiWrite === true) ? Promise.resolve(true) : ensureRecordRoot();
    ready.then(function(ok){
      if(!ok){ openSaveHelp("答题记录"); return; }
      var cached = (lastOverall && lastOverall.data) ? lastOverall.data : null;
      return collectAll().then(function(d){ return d; }, function(){ return cached; }).then(function(d){
        if(!d){ toast("读取答题数据失败，请稍后重试", "warn"); return; }
        var room = (cloud() && cloud().getIdentity ? (cloud().getIdentity() || {}).room : "") || (lastOverall && lastOverall.room) || "ISAD";
        return loadXlsxLib().then(function(XLSX){
          return writeAnswerRecords(XLSX, {questions: d.questions || [], answers: d.answers || []}, room);
        });
      });
    }).catch(function(err){
      if(err && err.code === "NO_CHANNEL"){ openSaveHelp("答题记录"); return; }
      toast("写入失败：" + (err.message || ""), "warn");
    });
  }

  /* 拉取「全部题目 + 全部答案键 + 全部作答」，供总览与导出复用 */
  function collectAll(){
    var c = cloud();
    if(!c || typeof c.fetchAllAnswers !== "function"){
      return Promise.reject(new Error("当前数据层不支持批量读取"));
    }
    return Promise.all([
      c.fetchQuestions(0),
      (typeof c.fetchQuestionKeys === "function")
        ? c.fetchQuestionKeys().catch(function(){ return []; })
        : Promise.resolve([]),
      c.fetchAllAnswers()
    ]).then(function(r){
      var keys = {}, keyIdx = {};
      (r[1] || []).forEach(function(k){
        keys[String(k.id)] = k.answer_index;
        keyIdx[String(k.id)] = k.answer_indexes || null;
      });
      var qs = (r[0] || []).map(function(q){
        var kk = String(q.id);
        q.answer_index = (keys[kk] === undefined) ? null : keys[kk];
        q.answer_indexes = keyIdx[kk] || (q.answer_index >= 0 ? [q.answer_index] : []);
        return q;
      });
      return {questions: qs, answers: r[2] || []};
    });
  }
  /* ================= 有效弹幕统计（实时统计 · 单日 + 总计） =================
     规则：以 m 分钟为一个时段（从所统计范围的第一条弹幕起连续切分）；同一时段内，
     「不同学生」发送「内容相同」的弹幕达到 n 人及以上时，发送该内容的每位学生
     有效弹幕数 +1（同一时段同一内容每人只 +1；已隐藏的弹幕不计）。
     范围：单日有效弹幕统计（按所选日期，默认今天）与总有效弹幕统计（全部日期）
     同时统计、共用同一份弹幕缓存与同一组 m / n 参数。
     教师身份在线期间（startLiveSync → stopLiveSync）每 2 秒增量拉取新弹幕并重算，
     打开统计面板即见最新结果；修改 m / n / 日期立即重算。
     保存为 Excel（不带序号，始终覆盖最新结果）：
       弹幕记录/单日有效弹幕统计/<YYYY年M月D日>弹幕统计.xlsx
       弹幕记录/总有效弹幕统计/总弹幕统计.xlsx。 */
  var DM_DAY_DIR = "单日有效弹幕统计";
  var DM_ALL_DIR = "总有效弹幕统计";
  var DM_ALL_FILE = "总弹幕统计.xlsx";
  var danmakuStats = {room: "", m: 5, n: 3, date: "", rows: [], total: 0,
    overallRows: [], overallTotal: 0, at: "",
    items: [], byId: {}, lastId: 0, inited: false, timer: null};

  /* 纯函数：rows 为弹幕数组（nickname / content / created_at / visible），m 分钟、n 名不同学生。
     规则：以 m 分钟为一个时段（从范围内第一条弹幕起连续切分）；同一时段内，发送过
     「内容相同」弹幕的不同学生达到 n 人及以上时，发送该内容的每位学生有效弹幕数 +1
     （同一时段同一内容每人只 +1；同一时段不同内容各自达标可分别 +1；已隐藏弹幕不计）。
     返回 [{name, valid, total}]：valid = 有效计数，total = 未隐藏弹幕条数；
     按有效数降序（相同则按弹幕总数降序、姓名升序）。 */
  function danmakuEffectiveStats(rows, m, n){
    var win = Math.max(1, parseInt(m, 10) || 0) * 60000;
    var need = Math.max(1, parseInt(n, 10) || 0);
    var list = [];
    (rows || []).forEach(function(r){
      if(!r || r.visible === false) return;
      var t = Date.parse(r.created_at);
      if(isNaN(t)) return;
      list.push({t: t, name: trim(r.nickname) || "匿名", content: trim(r.content)});
    });
    list.sort(function(a, b){ return a.t - b.t; });
    if(!list.length) return [];
    var base = list[0].t;
    var groups = {}, counts = {};
    list.forEach(function(x){
      var idx = Math.floor((x.t - base) / win);
      var key = idx + "\u0001" + x.content;
      if(!groups[key]) groups[key] = {};
      groups[key][x.name] = true;
      if(!counts[x.name]) counts[x.name] = {name: x.name, valid: 0, total: 0};
      counts[x.name].total++;
    });
    Object.keys(groups).forEach(function(key){
      var names = Object.keys(groups[key]);
      if(names.length >= need){
        names.forEach(function(nm){ if(counts[nm]) counts[nm].valid++; });
      }
    });
    var out = Object.keys(counts).map(function(k){ return counts[k]; });
    out.sort(function(a, b){
      if(b.valid !== a.valid) return b.valid - a.valid;
      if(b.total !== a.total) return b.total - a.total;
      return a.name < b.name ? -1 : (a.name > b.name ? 1 : 0);
    });
    return out;
  }

  /* ISO 时间 → 本地日期 YYYY-MM-DD（与 todayKey 一致，用于按天过滤） */
  function dateKeyOf(iso){
    var d = new Date(iso);
    if(isNaN(d.getTime())) return "";
    return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
  }
  /* 单日统计文件名：<YYYY年M月D日>弹幕统计.xlsx（不含目录、不带序号） */
  function danmakuDayFileName(dateStr){
    return cnDate(dateStr || todayKey()) + "弹幕统计.xlsx";
  }

  /* 全量拉取弹幕（fetchDanmaku 单次最多 100 条，按 id 递增循环取完） */
  function fetchAllDanmaku(){
    if(!hasCloud() || typeof cloud().fetchDanmaku !== "function") return Promise.reject(new Error("当前数据层不支持弹幕读取"));
    var out = [], since = 0, guard = 0;
    function step(){
      return cloud().fetchDanmaku(since, 100).then(function(rows){
        rows = rows || [];
        rows.forEach(function(r){
          out.push(r);
          var id = parseInt(r && r.id, 10);
          if(id > since) since = id;
        });
        if(rows.length >= 100 && ++guard < 200) return step();
        return out;
      });
    }
    return step();
  }
  /* 增量拉取（since 之后的弹幕，单次最多 100 条，满 100 继续） */
  function fetchDanmakuAfter(since){
    if(!hasCloud() || typeof cloud().fetchDanmaku !== "function") return Promise.reject(new Error("当前数据层不支持弹幕读取"));
    var out = [], cur = parseInt(since, 10) || 0, guard = 0;
    function step(){
      return cloud().fetchDanmaku(cur, 100).then(function(rows){
        rows = rows || [];
        rows.forEach(function(r){
          out.push(r);
          var id = parseInt(r && r.id, 10);
          if(id > cur) cur = id;
        });
        if(rows.length >= 100 && ++guard < 20) return step();
        return out;
      });
    }
    return step();
  }
  function addDanmakuStatItem(r){
    if(!r) return;
    var id = parseInt(r && r.id, 10);
    if(isNaN(id) || danmakuStats.byId[id]) return;
    danmakuStats.byId[id] = true;
    danmakuStats.items.push(r);
    if(id > danmakuStats.lastId) danmakuStats.lastId = id;
  }
  function danmakuStatsDateRows(){
    var d = danmakuStats.date || todayKey();
    return danmakuStats.items.filter(function(r){ return dateKeyOf(r && r.created_at) === d; });
  }
  function recomputeDanmakuStats(){
    var rows = danmakuStatsDateRows();
    danmakuStats.rows = danmakuEffectiveStats(rows, danmakuStats.m, danmakuStats.n);
    danmakuStats.total = rows.filter(function(r){ return r && r.visible !== false; }).length;
    var all = danmakuStats.items;
    danmakuStats.overallRows = danmakuEffectiveStats(all, danmakuStats.m, danmakuStats.n);
    danmakuStats.overallTotal = all.filter(function(r){ return r && r.visible !== false; }).length;
    danmakuStats.at = new Date().toISOString();
    renderDanmakuStatsBody();
  }
  /* 刷新统计缓存：full=true 或首次 → 全量；否则只拉 since 之后的新弹幕。
     教师在线期间每 2 秒调用一次，面板即使没打开统计也在持续更新。 */
  function refreshDanmakuStats(full){
    if(!hasCloud() || typeof cloud().fetchDanmaku !== "function") return Promise.resolve(false);
    var job;
    if(full || !danmakuStats.inited){
      job = fetchAllDanmaku().then(function(rows){
        danmakuStats.items = []; danmakuStats.byId = {}; danmakuStats.lastId = 0;
        (rows || []).forEach(addDanmakuStatItem);
      });
    } else {
      job = fetchDanmakuAfter(danmakuStats.lastId).then(function(rows){
        (rows || []).forEach(addDanmakuStatItem);
      });
    }
    return job.then(function(){
      danmakuStats.inited = true;
      recomputeDanmakuStats();
      return true;
    }).catch(function(){ return false; });
  }
  function startDanmakuStatsTimer(){
    stopDanmakuStatsTimer();
    if(!hasCloud() || typeof cloud().fetchDanmaku !== "function") return;
    refreshDanmakuStats(false);
    danmakuStats.timer = setInterval(function(){
      var id = liveIdentity();
      if(!id || id.role !== "teacher"){ stopDanmakuStatsTimer(); return; }
      refreshDanmakuStats(false);
    }, 2000);
  }
  function stopDanmakuStatsTimer(){
    if(danmakuStats.timer){ clearInterval(danmakuStats.timer); danmakuStats.timer = null; }
  }

  function readDmStatParams(){
    var mEl = byId("cfDmStatM"), nEl = byId("cfDmStatN");
    var m = parseInt(mEl && mEl.value, 10); if(!(m >= 1)) m = 5; if(m > 120) m = 120;
    var n = parseInt(nEl && nEl.value, 10); if(!(n >= 1)) n = 3; if(n > 50) n = 50;
    return {m: m, n: n};
  }

  /* 弹幕统计 Excel（scope: "day" 单日 / "all" 总计）：
     单表（标题 / 规则 / 日期（或范围）与时间 / 发言人数 / 明细：序号、姓名、有效弹幕数、弹幕总数） */
  function buildDanmakuXlsx(XLSX, room, m, n, list, at, dateStr, scope){
    var wb = XLSX.utils.book_new();
    var dayLabel = cnDate(dateStr || todayKey());
    var isAll = scope === "all";
    var title = isAll ? ("总有效弹幕统计 · 全部日期 · 课堂 " + room)
      : ("单日有效弹幕统计 · " + dayLabel + " · 课堂 " + room);
    var scopeDesc = isAll ? "全部弹幕的第一条" : "当日第一条";
    var rangeRow = isAll ? ["统计范围", "全部日期（总计）", "统计时间", fmtDateTime(at)]
      : ["统计日期", dayLabel, "统计时间", fmtDateTime(at)];
    var rows = [
      [title],
      ["规则：以 " + m + " 分钟为一个时段（从" + scopeDesc + "弹幕起连续切分）；同一时段内发送内容相同弹幕的不同学生达到 " + n + " 人及以上时，发送该内容的每位学生有效弹幕数 +1（同一时段同一内容每人只 +1；已隐藏弹幕不计）"],
      rangeRow,
      ["发言人数", (list || []).length],
      [],
      ["序号", "姓名", "有效弹幕数", "弹幕总数"]
    ];
    (list || []).forEach(function(x, i){ rows.push([i + 1, x.name, x.valid, x.total]); });
    if(!list || !list.length) rows.push(["", "（暂无弹幕）", 0, 0]);
    var ws = XLSX.utils.aoa_to_sheet(rows);
    ws["!cols"] = [{wch: 6}, {wch: 20}, {wch: 12}, {wch: 10}];
    XLSX.utils.book_append_sheet(wb, ws, isAll ? "总有效弹幕统计" : "单日有效弹幕统计");
    return XLSX.write(wb, {bookType: "xlsx", type: "base64"});
  }

  function renderDanmakuStatsBody(){
    var box = byId("cfDmStatBody");
    if(!box) return;
    var live = byId("cfDmStatLive");
    if(live) live.textContent = danmakuStats.inited ? ("实时统计中 · 更新于 " + fmtClock(danmakuStats.at)) : "正在读取弹幕…";
    var rule = '（每 ' + danmakuStats.m + ' 分钟时段内 ≥ ' + danmakuStats.n + ' 名不同学生发送相同内容，参与该内容者各 +1）';
    function block(title, sub, list, total){
      var people = list.filter(function(x){ return x.valid > 0; }).length;
      var validSum = list.reduce(function(s, x){ return s + x.valid; }, 0);
      var h = '<div class="cf-dmstat-block">' +
        '<h4 class="cf-dmstat-h">' + esc(title) + '</h4>' +
        '<p class="cf-sub">' + sub + ' · 共 ' + (total || 0) + ' 条弹幕 · ' + list.length +
        ' 人发言 · ' + people + ' 人有效 · 有效弹幕合计 ' + validSum + '</p>';
      if(!list.length){
        h += '<div class="cf-empty">暂无弹幕</div>';
      } else {
        h += '<div class="cf-table-scroll"><table class="cf-table"><thead><tr><th>序号</th><th>姓名</th><th>有效弹幕数</th><th>弹幕总数</th></tr></thead><tbody>' +
          list.map(function(x, i){
            return '<tr><td>' + (i + 1) + '</td><td>' + esc(x.name) + '</td><td><b>' + x.valid + '</b></td><td>' + x.total + '</td></tr>';
          }).join("") + '</tbody></table></div>';
      }
      return h + '</div>';
    }
    var dayLabel = cnDate(danmakuStats.date || todayKey());
    var html = block("单日有效弹幕统计 · " + dayLabel, "统计日期：" + esc(dayLabel) + rule, danmakuStats.rows || [], danmakuStats.total);
    html += block("总有效弹幕统计 · 全部日期", "统计范围：全部弹幕" + rule, danmakuStats.overallRows || [], danmakuStats.overallTotal);
    box.innerHTML = html;
  }

  function openDanmakuStatsPanel(){
    var id = liveIdentity() || {};
    var room = id.room || (state.live && state.live.room) || "ISAD";
    danmakuStats.room = room;
    if(!danmakuStats.date) danmakuStats.date = todayKey();
    var body =
      '<p class="cf-sub">规则：以 <b>m</b> 分钟为一个时段（从所统计范围的第一条弹幕起连续切分）；同一时段内，<b>不同学生发送内容相同的弹幕</b>达到 <b>n</b> 人及以上时，发送该内容的每位学生有效弹幕数 <b>+1</b>（同一时段同一内容每人只 +1；已隐藏的弹幕不计）。每 2 秒自动更新，修改参数 / 日期立即重算；<b>单日</b>（所选日期）与<b>总计</b>（全部日期）同时统计。保存为 Excel：<span class="mono">弹幕记录/单日有效弹幕统计/&lt;日期&gt;弹幕统计.xlsx</span> 与 <span class="mono">弹幕记录/总有效弹幕统计/总弹幕统计.xlsx</span>。</p>' +
      '<div class="cf-dmstat-set">' +
        '<label>日期<input type="date" id="cfDmStatDate" value="' + esc(danmakuStats.date) + '"></label>' +
        '<label>时段 m（分钟）<input type="number" id="cfDmStatM" min="1" max="120" step="1" value="' + danmakuStats.m + '"></label>' +
        '<label>至少 n 名不同学生<input type="number" id="cfDmStatN" min="1" max="50" step="1" value="' + danmakuStats.n + '"></label>' +
        '<button type="button" class="cf-btn ghost" data-cf-modal="dmStatsSave">保存到弹幕记录</button>' +
        '<span class="cf-dmstat-live" id="cfDmStatLive">' + (danmakuStats.inited ? ("实时统计中 · 更新于 " + fmtClock(danmakuStats.at)) : "正在读取弹幕…") + '</span>' +
      '</div>' +
      '<div id="cfDmStatBody"></div>';
    var foot =
      '<button type="button" class="cf-btn ghost" data-cf-modal="liveBack">返回教师端</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="close">关闭</button>';
    openModal("有效弹幕统计", body, foot);
    function onParam(){
      var p = readDmStatParams();
      danmakuStats.m = p.m; danmakuStats.n = p.n;
      recomputeDanmakuStats();
    }
    var mEl = byId("cfDmStatM"), nEl = byId("cfDmStatN");
    if(mEl) mEl.addEventListener("input", onParam);
    if(nEl) nEl.addEventListener("input", onParam);
    var dateEl = byId("cfDmStatDate");
    if(dateEl) dateEl.addEventListener("change", function(){
      danmakuStats.date = dateEl.value || todayKey();
      recomputeDanmakuStats();
    });
    renderDanmakuStatsBody();
    refreshDanmakuStats(false);
    var me = liveIdentity();
    if(me && me.role === "teacher" && !danmakuStats.timer) startDanmakuStatsTimer();
  }

  function saveDanmakuStats(){
    var p = readDmStatParams();
    danmakuStats.m = p.m; danmakuStats.n = p.n;
    if(!danmakuStats.inited){ toast("弹幕统计尚未就绪，请稍候再试", "warn"); return; }
    if(!danmakuStats.date) danmakuStats.date = todayKey();
    recomputeDanmakuStats();
    var room = (liveIdentity() || {}).room || danmakuStats.room || "ISAD";
    var dateStr = danmakuStats.date;
    var dayPath = DM_DAY_DIR + "/" + danmakuDayFileName(dateStr);
    var allPath = DM_ALL_DIR + "/" + DM_ALL_FILE;
    var ready = (state.apiWrite === true) ? Promise.resolve(true) : ensureRecordRoot();
    ready.then(function(ok){
      if(!ok){ openSaveHelp("弹幕记录"); return; }
      return loadXlsxLib().then(function(XLSX){
        var dayB64 = buildDanmakuXlsx(XLSX, room, danmakuStats.m, danmakuStats.n, danmakuStats.rows, danmakuStats.at, dateStr, "day");
        var allB64 = buildDanmakuXlsx(XLSX, room, danmakuStats.m, danmakuStats.n, danmakuStats.overallRows, danmakuStats.at, dateStr, "all");
        var files = {};
        files[dayPath] = {__b64: dayB64};
        files[allPath] = {__b64: allB64};
        return writeRecords(RECORD_DIR.danmaku, files).then(function(res){
          var daySum = danmakuStats.rows.reduce(function(s, x){ return s + x.valid; }, 0);
          var allSum = danmakuStats.overallRows.reduce(function(s, x){ return s + x.valid; }, 0);
          toast("已保存 " + res.target + "/" + dayPath + "（" + danmakuStats.rows.length + " 人 · 有效 " + daySum +
            "）与 " + res.target + "/" + allPath + "（" + danmakuStats.overallRows.length + " 人 · 有效 " + allSum + "）");
        });
      });
    }).catch(function(err){
      if(err && err.code === "NO_CHANNEL"){ openSaveHelp("弹幕记录"); return; }
      toast("写入失败：" + (err.message || ""), "warn");
    });
  }

  /* 全班答题总览：每人一行（答对 / 已答 / 正确率），并按答对数排序。
     底部「保存到答题记录」始终可用（不依赖先打开 / 保存单题答题统计）：
     加载中、暂无作答、汇总失败、正常结果四种状态都保留该按钮，点击走 saveOverallToFolder()。 */
  function openOverallPanel(){
    var saveBtn = '<button type="button" class="cf-btn" data-cf-modal="saveOverall">保存到答题记录</button>';
    var backBtn = '<button type="button" class="cf-btn ghost" data-cf-modal="liveBack">返回教师端</button>';
    openModal("全班答题总览", '<div class="cf-empty">正在汇总全部作答…</div>', saveBtn + backBtn);
    collectAll().then(function(d){
      var o = overallOf(d.questions, d.answers);
      lastOverall = {room: (cloud().getIdentity() || {}).room || "", data: d, overall: o};
      if(!o.studentCount){
        openModal("全班答题总览", '<div class="cf-empty">还没有人作答。可直接点下方「保存到答题记录」保存当前答题记录（生成空表头文件）。</div>',
          saveBtn + backBtn);
        return;
      }
      var totalAns = 0, totalRight = 0;
      o.students.forEach(function(x){ totalAns += (x.objAnswered || 0); totalRight += x.correct; });
      var avg = totalAns ? pctOf(totalRight, totalAns) : "—";
      var body = '<div class="cf-dash-head">' +
        '<div class="cf-dash-q">共 ' + o.questionCount + " 道题 · " + o.studentCount + " 人参与</div>" +
        '<div class="cf-dash-kpi">' +
          '<span class="cf-kpi"><b>' + avg + "</b><i>整体正确率</i></span>" +
          '<span class="cf-kpi"><b>' + totalRight + "/" + totalAns + "</b><i>答对 / 已答</i></span>" +
          '<span class="cf-kpi"><b>' + o.students[0].correct + "</b><i>最高答对数</i></span>" +
        "</div></div>";
      body += '<div class="cf-ov-wrap"><table class="cf-ov"><thead><tr>' +
        "<th>姓名</th><th>已答</th><th>答对</th><th>正确率</th></tr></thead><tbody>" +
        o.students.map(function(x){
          var obj = x.objAnswered || 0;
          var rate = obj ? Math.round(x.correct * 100 / obj) : 0;
          var cls = !obj ? "" : (rate >= 60 ? "" : (rate > 0 ? " is-low" : " is-zero"));
          return "<tr><td>" + esc(x.name) + "</td>" +
            '<td class="num">' + x.answered + "/" + o.questionCount + "</td>" +
            '<td class="num">' + x.correct + "</td>" +
            '<td><div class="cf-rate"><div class="cf-mini' + cls + '"><i style="width:' + rate + '%"></i></div>' +
            "<span>" + (obj ? rate + "%" : "—") + "</span></div></td></tr>";
        }).join("") + "</tbody></table></div>";
      body += '<p class="cf-acc">仅统计已作答的题目；主观题计入已答但不计入正确率。</p>';
      openModal("全班答题总览", body, saveBtn + backBtn);
    }).catch(function(err){
      openModal("全班答题总览", '<div class="cf-empty">汇总失败：' + esc(err.message || "未知错误") + "（仍可点下方「保存到答题记录」重新拉取并保存）</div>",
        saveBtn + backBtn);
    });
  }
  function openStudentPanel(id){
    var body =
      '<div class="cf-live-head"><span class="cf-badge">学生端</span> 课堂 ' + esc(id.room || cloud().config.defaultRoom) + ' · ' + esc(id.nickname) +
      ' <button type="button" class="cf-btn ghost" data-cf-modal="liveSwitch">切换身份</button></div>' +
      '<div id="cfLiveStatus" class="cf-live-status">同步状态加载中…</div>' +
      '<h4 class="cf-h4">课堂签到</h4><div id="cfStuCheckin" class="cf-stu-checkin"><div class="cf-empty">签到状态加载中…</div></div>' +
      '<label class="cf-field"><span>发送弹幕到教师端</span><input id="cfLiveDmText" type="text" maxlength="200" placeholder="输入弹幕，回车发送"></label>' +
      '<button type="button" class="cf-btn" data-cf-modal="liveSend">发送弹幕</button>' +
      '<h4 class="cf-h4">已发布题目（可上下滑动查看）</h4>' +
      '<div id="cfLiveQuestions" class="cf-stu-questions"><div class="cf-empty">等待教师发布题目…</div></div>' +
      '<p class="cf-sub">已发布题目按从新到旧排列，可上下滑动查看并逐题作答；弹幕与题目每 2 秒自动同步，无需刷新页面。</p>';
    openModal("课堂互动 · 学生端", body, '<button type="button" class="cf-btn ghost" data-cf-modal="close">关闭</button>');
    state.live.stuQuestions = [];
    state.live.multiPicks = {};
    state.live.subjDrafts = {};
    if(!state.live.running) startLiveSync();
    refreshLiveStatus();
    renderStudentCheckin();
    loadStudentQuestions();
    var qbox = byId("cfLiveQuestions");
    if(qbox && !qbox.__bound){ qbox.__bound = true; qbox.addEventListener("click", onStudentQuestionClick); }
    var f = byId("cfLiveDmText");
    f.addEventListener("keydown", function(e){ if(e.key === "Enter"){ e.preventDefault(); sendLive(); } });
  }
  /* 发送弹幕（学生端互动面板与教师端「弹幕」面板共用）：提交到课堂数据层，
     成功后记入已见集合、本机飘屏，并刷新教师端弹幕列表。
     旧版教师端弹幕面板只在本机 shoot()、没有上传，导致学生端看不到教师弹幕。 */
  function sendDanmakuShared(rawText, input){
    var text = String(rawText == null ? "" : rawText).trim();
    if(!text){ toast("请输入弹幕内容", "warn"); return; }
    if(!hasCloud() || typeof cloud().sendDanmaku !== "function"){ toast("互动模块未加载", "warn"); return; }
    var id = liveIdentity();
    if(!id){ toast("请先选择身份进入课堂", "warn"); return; }
    cloud().sendDanmaku(text).then(function(rows){
      (rows || []).forEach(function(r){ if(r && r.id !== undefined) state.live.seenDm[r.id] = true; });
      if(input) input.value = "";
      shoot(text);
      if(byId("cfLiveDmList")) refreshTeacherList();
      if(input && input.focus) input.focus();
    }).catch(function(err){ toast((err && err.message) || "弹幕发送失败", "warn"); });
  }
  function sendLive(){
    var f = byId("cfLiveDmText");
    if(!f) return;
    sendDanmakuShared(f.value, f);
  }
  /* 学生端：一题一次作答。已答记录存本机，刷新页面后仍保持不可重复作答；
     统计侧仍按昵称去重作为兜底（跨设备重复提交无法仅靠前端拦截）。 */
  function loadSubmitted(){
    try {
      var raw = localStorage.getItem(SUBMIT_KEY);
      var o = raw ? JSON.parse(raw) : null;
      return o && typeof o === "object" ? o : {};
    } catch(e){ return {}; }
  }
  function saveSubmitted(){
    try { localStorage.setItem(SUBMIT_KEY, JSON.stringify(state.live.submitted)); } catch(e){}
  }
  function submitKeyOf(qid, room){
    var r = room || (liveIdentity() || {}).room || "ISAD";
    return r + "#" + qid;
  }
  /* ---------------- 学生端题目列表（全部题目、可上下滑动） ---------------- */
  function studentQuestionLabel(q){
    var opts = parseOptions(q.options);
    var multi = opts.length > 0 && (q.multi === true || q.multi === 1 || q.multi === "true" || q.multi === "1");
    return {opts: opts, subjective: opts.length === 0, multi: multi};
  }
  function addStudentQuestion(q){
    if(!q || q.id === undefined || q.id === null) return;
    var list = state.live.stuQuestions || (state.live.stuQuestions = []);
    for(var i = 0; i < list.length; i++){ if(String(list[i].id) === String(q.id)){ list[i] = q; return; } }
    list.push(q);
    /* 从新到旧：题号大的排在前面 */
    list.sort(function(a, b){ return (parseInt(b.id, 10) || 0) - (parseInt(a.id, 10) || 0); });
  }
  function loadStudentQuestions(){
    if(!hasCloud()) return;
    /* 打开学生端时一次性拉全部已发布题目（不受 seenQ 影响），保证切换身份后也能看到历史题 */
    cloud().fetchQuestions(0).then(function(rows){
      (rows || []).forEach(function(r){
        if(r && r.id !== undefined){
          state.live.seenQ[r.id] = true;
          state.live.lastQ = Math.max(state.live.lastQ, parseInt(r.id, 10) || 0);
          addStudentQuestion(r);
        }
      });
      renderStudentQuestions(false);
    }).catch(function(){ /* 失败则等轮询兜底 */ });
  }
  function studentQuestionCard(q){
    var info = studentQuestionLabel(q);
    var opts = info.opts, subjective = info.subjective, multi = info.multi;
    var key = submitKeyOf(q.id, (liveIdentity() || {}).room);
    var picked = state.live.submitted[key];
    var answered = picked !== undefined;
    var sel = (state.live.multiPicks && state.live.multiPicks[q.id]) || [];
    var letters = "ABCDE";
    var pickedTxt = multi
      ? (Array.isArray(picked) ? picked.map(function(i){ return letters.charAt(i); }).join("、") : String(picked || ""))
      : (answered ? letters.charAt(picked) : "");
    var draft = (state.live.subjDrafts && state.live.subjDrafts[q.id]) || "";
    var body;
    if(subjective){
      body = '<label class="cf-field"><span>你的答案（主观题）</span><textarea class="cf-subj-input" data-subj-draft="' + q.id + '" rows="3" maxlength="1000" placeholder="请用文字作答，提交后不可修改"' + (answered ? " disabled" : "") + '>' + esc(answered ? String(picked) : draft) + '</textarea></label>' +
        (answered ? '<p class="cf-sub cf-submitted">本题已提交，不可重复作答。</p>'
                  : '<button type="button" class="cf-btn" data-subject="' + q.id + '">提交答案</button>');
    } else {
      body = opts.map(function(o, i){
        var on2 = multi
          ? (answered ? (Array.isArray(picked) && picked.indexOf(i) > -1) : sel.indexOf(i) > -1)
          : (answered && picked === i);
        var cls = "cf-q-opt" + (on2 ? " picked" : "");
        var attr = multi ? (' data-mopt="' + q.id + ":" + i + '"') : (' data-answer="' + q.id + ":" + i + '"');
        return '<button type="button" class="' + cls + '"' + attr + (answered ? " disabled" : "") + ">" + letters.charAt(i) + ". " + esc(o) + "</button>";
      }).join("") +
      (multi
        ? (answered
            ? '<p class="cf-sub cf-submitted">本题已提交（' + esc(pickedTxt) + '），不可重复作答。</p>'
            : '<button type="button" class="cf-btn" data-msubmit="' + q.id + '">提交答案（可多选）</button>')
        : (answered ? '<p class="cf-sub cf-submitted">本题已提交（' + esc(pickedTxt) + '），不可重复作答。</p>' : ""));
    }
    return '<div class="cf-q-card cf-stu-q" data-qcard="' + q.id + '">' +
      '<div class="cf-q-stem">#' + q.id + " " + escStem(q.stem) + (multi ? ' <span class="cf-q-tag">多选</span>' : "") + "</div>" +
      body + "</div>";
  }
  function renderStudentQuestions(scrollBottom){
    var box = byId("cfLiveQuestions");
    if(!box) return;
    /* 记住已输入未提交的主观题草稿与滚动位置，重绘时不丢失 */
    var drafts = state.live.subjDrafts || (state.live.subjDrafts = {});
    box.querySelectorAll("[data-subj-draft]").forEach(function(ta){
      var id = ta.getAttribute("data-subj-draft");
      if(id && !ta.disabled) drafts[id] = ta.value;
    });
    var keepTop = box.scrollTop;
    var list = state.live.stuQuestions || [];
    if(!list.length){
      box.innerHTML = '<div class="cf-empty">等待教师发布题目…</div>';
      return;
    }
    box.innerHTML = list.map(studentQuestionCard).join("");
    /* 有新题到达时回到顶部，直接看到最新一题；否则保持原滚动位置 */
    box.scrollTop = scrollBottom ? 0 : keepTop;
  }
  function onStudentQuestionClick(e){
    var t = e.target;
    var mo = t.closest ? t.closest("[data-mopt]") : null;
    if(mo){
      if(mo.disabled) return;
      var mp = mo.getAttribute("data-mopt").split(":");
      var qid = mp[0], mi = parseInt(mp[1], 10);
      var picks = state.live.multiPicks || (state.live.multiPicks = {});
      var arr = picks[qid] || (picks[qid] = []);
      var pos = arr.indexOf(mi);
      if(pos > -1) arr.splice(pos, 1); else { arr.push(mi); arr.sort(); }
      renderStudentQuestions(false);
      return;
    }
    var ms = t.closest ? t.closest("[data-msubmit]") : null;
    if(ms){
      var qid2 = ms.getAttribute("data-msubmit");
      var picks2 = state.live.multiPicks || {};
      var arr2 = (picks2[qid2] || []).slice().sort();
      if(!arr2.length){ toast("请选择至少一个选项", "warn"); return; }
      var k3 = submitKeyOf(qid2, (liveIdentity() || {}).room);
      if(state.live.submitted[k3] !== undefined){ toast("本题已提交，不能重复作答", "warn"); return; }
      cloud().submitAnswer(qid2, arr2).then(function(){
        state.live.submitted[k3] = arr2; saveSubmitted();
        delete picks2[qid2];
        toast("已提交答案（" + arr2.map(function(i){ return "ABCDE".charAt(i); }).join("、") + "），本题不可重复作答");
        renderStudentQuestions(false);
      }).catch(function(err){ toast(err.message, "warn"); });
      return;
    }
    var sb = t.closest ? t.closest("[data-subject]") : null;
    if(sb){
      var qid3 = sb.getAttribute("data-subject");
      var ta = document.querySelector('#cfLiveQuestions [data-subj-draft="' + qid3 + '"]');
      var txt = ta ? String(ta.value || "").trim() : "";
      if(!txt){ toast("请填写答案", "warn"); return; }
      var k2 = submitKeyOf(qid3, (liveIdentity() || {}).room);
      if(state.live.submitted[k2] !== undefined){ toast("本题已提交，不能重复作答", "warn"); return; }
      cloud().submitAnswer(qid3, txt).then(function(){
        state.live.submitted[k2] = txt; saveSubmitted();
        if(state.live.subjDrafts) delete state.live.subjDrafts[qid3];
        toast("已提交答案，本题不可重复作答");
        renderStudentQuestions(false);
      }).catch(function(err){ toast(err.message, "warn"); });
      return;
    }
    var b = t.closest ? t.closest("[data-answer]") : null;
    if(!b || b.disabled) return;
    var parts = b.getAttribute("data-answer").split(":");
    var k = submitKeyOf(parts[0], (liveIdentity() || {}).room);
    if(state.live.submitted[k] !== undefined){
      toast("本题已提交，不能重复作答", "warn");
      return;
    }
    var choice = parseInt(parts[1], 10);
    cloud().submitAnswer(parts[0], choice).then(function(){
      state.live.submitted[k] = choice;
      saveSubmitted();
      toast("已提交答案 " + "ABCDE".charAt(choice) + "，本题不可重复作答");
      renderStudentQuestions(false);
    }).catch(function(err){ toast(err.message, "warn"); });
  }

  /* ---------------- 弹幕 ---------------- */
  function ensureDanmakuLayer(){
    var layer = byId("cfDanmaku");
    if(!layer){
      layer = document.createElement("div");
      layer.id = "cfDanmaku";
      layer.className = "cf-danmaku";
      document.body.appendChild(layer);
    }
    return layer;
  }
  function shoot(text){
    if(!text) return;
    var layer = ensureDanmakuLayer();
    if(layer.hidden) return;
    var item = document.createElement("span");
    item.className = "cf-danmaku-item";
    item.textContent = text;
    item.style.top = (6 + Math.random() * 76) + "%";
    item.style.animationDuration = (10 + Math.random() * 5) + "s";
    layer.appendChild(item);
    item.addEventListener("animationend", function(){ item.remove(); });
  }
  /* 开关只控制飘屏层显隐，不再循环播放演示弹幕（旧实现每 2.8 秒重播固定文案，
     导致同一条弹幕反复出现） */
  function setDanmakuEnabled(on, silent){
    state.danmakuOn = !!on;
    try { localStorage.setItem(DM_ON_KEY, state.danmakuOn ? "1" : "0"); } catch(e){}
    var layer = ensureDanmakuLayer();
    layer.hidden = !state.danmakuOn;
    if(!state.danmakuOn) layer.innerHTML = "";
    var dockBtn = document.querySelector('#cfDock [data-cf="danmaku"]');
    if(dockBtn){
      dockBtn.classList.toggle("on", state.danmakuOn);
      dockBtn.setAttribute("aria-pressed", String(state.danmakuOn));
    }
    var pBtn = byId("cfDmToggle");
    if(pBtn){
      pBtn.textContent = state.danmakuOn ? "关闭弹幕" : "开启弹幕";
      var st = byId("cfDmState");
      if(st) st.textContent = state.danmakuOn ? "当前：已开启" : "当前：已关闭";
    }
    if(state.danmakuOn && !silent) shoot("ClassFlow 弹幕已开启");
  }
  function toggleDanmaku(btn){
    setDanmakuEnabled(!state.danmakuOn);
    toast(state.danmakuOn ? "弹幕已开启" : "弹幕已关闭");
  }
  /* 清理所有交互记录：mock 弹幕/题目/答卷、本机作答记录、同步游标与已见集合。
     不影响名单、身份、仓库配置；真实云端模式下不触碰云端数据。 */
  function clearInteractionData(){
    var out = {mock: false, localKeys: [], promise: null, error: ""};
    var clearJob = null;
    try {
      if(window.CFMock && typeof window.CFMock.clear === "function"){
        clearJob = window.CFMock.clear();
        out.mock = true;
      }
    } catch(e){}
    try {
      [SUBMIT_KEY, "isad_classflow_last_archive_v1", CHECKIN_DEVICE_KEY].forEach(function(k){
        if(localStorage.getItem(k) !== null){ localStorage.removeItem(k); out.localKeys.push(k); }
      });
    } catch(e){}
    stopLiveSync();
    state.live.lastDm = 0; state.live.lastQ = 0;
    state.live.seenDm = {}; state.live.seenQ = {};
    state.live.submitted = {}; state.live.dmList = []; state.live.questions = [];
    state.live.multiPicks = {}; state.live.stuQuestions = []; state.live.subjDrafts = {};
    state.live.fails = 0; state.live.room = "";
    danmakuStats.at = ""; danmakuStats.rows = []; danmakuStats.total = 0;
    danmakuStats.overallRows = []; danmakuStats.overallTotal = 0;
    danmakuStats.items = []; danmakuStats.byId = {}; danmakuStats.lastId = 0; danmakuStats.inited = false;
    state.checkin = {active:false, date:"", session:1, openedAt:null, records:[]};
    var qbox = byId("cfLiveQuestions");
    if(qbox) qbox.innerHTML = '<div class="cf-empty">等待教师发布题目…</div>';
    var qboxOld = byId("cfLiveQuestion");
    if(qboxOld) qboxOld.innerHTML = '<div class="cf-empty">等待教师发布题目…</div>';
    var dbox = byId("cfLiveDmList");
    if(dbox) dbox.innerHTML = '<div class="cf-empty">暂无弹幕</div>';
    var qlist = byId("cfLiveQuestionList");
    if(qlist) qlist.innerHTML = '<div class="cf-empty">暂无已发布题目</div>';
    /* 清空飘屏层：已在屏幕上的旧弹幕立即移除，避免清理后仍残留 */
    var layer = byId("cfDanmaku");
    if(layer) layer.innerHTML = "";
    function resumeAfterClear(){
      if(!liveIdentity()) return;
      startLiveSync();
      if(state.modal && !state.modal.hidden && state.modal.querySelector("#cfLiveDmList")) refreshTeacherList();
    }
    /* 服务器模式下 CFMock.clear() 是异步 POST：必须等它真正清空后再恢复轮询，
       否则紧接着的 GET /api/danmaku 可能读到清理前的旧弹幕并重新飘屏。 */
    out.promise = Promise.resolve(clearJob).then(function(){
      resumeAfterClear();
      return out;
    }, function(err){
      out.error = (err && err.message) || String(err || "清理失败");
      resumeAfterClear();
      throw err;
    });
    if(!clearJob || typeof clearJob.then !== "function"){
      /* 本地 mock 同步清理：立即恢复同步，promise 仅供调用方等待 */
      /* 微任务中 resumeAfterClear 已足够，保持与异步路径一致 */
    }
    return out;
  }
  /* ---------------- 课堂签到（教师发起 → 学生签到 → 保存记录） ---------------- */
  function p2(n){ return (n < 10 ? "0" : "") + n; }
  function todayKey(){
    var d = new Date();
    return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
  }
  /* 2026-12-18 → 2026年12月18日（用于文件名与展示） */
  function cnDate(dateStr){
    var m = String(dateStr || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if(!m) return String(dateStr || "");
    return m[1] + "年" + parseInt(m[2], 10) + "月" + parseInt(m[3], 10) + "日";
  }
  function fmtDateTime(iso){
    if(!iso) return "";
    var d = new Date(iso);
    if(isNaN(d.getTime())) return String(iso);
    return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()) + " " + p2(d.getHours()) + ":" + p2(d.getMinutes()) + ":" + p2(d.getSeconds());
  }
  function fmtClock(iso){
    if(!iso) return "";
    var d = new Date(iso);
    if(isNaN(d.getTime())) return String(iso).slice(11, 16);
    return p2(d.getHours()) + ":" + p2(d.getMinutes());
  }
  /* 纯函数：把「名单 + 当日签到记录」整理成 签到 / 请假 / 未签到 三张名单。
     - 请假：名单中状态为「请假」的学生（无需签到）；
     - 未签到：名单中既不签到也非请假的学生；
     - 签到：当日有签到记录的学生（昵称匹配名单姓名；不在名单里的也保留并标「不在名单」）。 */
  function joinRemark(base, rec){
    var parts = [];
    if(base) parts.push(base);
    if(rec && rec.manual) parts.push("教师补签");
    return parts.join("；");
  }
  function checkinSummary(rosterStudents, records, date){
    var list = Array.isArray(rosterStudents) ? rosterStudents : [];
    var recs = (records || []).filter(function(r){ return !date || r.date === date; });
    var signMap = {}, signOrder = [];
    recs.forEach(function(r){
      if(r.status && r.status !== "signed") return;
      var nm = trim(r.nickname || r.display_name || r.name || "");
      if(!nm || signMap[nm]) return;
      signMap[nm] = r;
      signOrder.push(nm);
    });
    var signed = [], leave = [], absent = [], inRoster = {};
    list.forEach(function(st){
      var nm = trim(st.姓名 || st.name || "");
      if(!nm) return;
      if(signMap[nm]){
        inRoster[nm] = true;
        signed.push({name: nm, sid: trim(st.学号 || ""), time: signMap[nm].created_at || "", remark: joinRemark(trim(st.备注 || ""), signMap[nm])});
      } else if(trim(st.状态 || "") === "请假"){
        leave.push({name: nm, sid: trim(st.学号 || ""), remark: trim(st.备注 || "")});
      } else {
        absent.push({name: nm, sid: trim(st.学号 || ""), remark: ""});
      }
    });
    signOrder.forEach(function(nm){
      if(inRoster[nm]) return;
      signed.push({name: nm, sid: "", time: signMap[nm].created_at || "", remark: joinRemark("不在名单", signMap[nm])});
    });
    signed.sort(function(a, b){ return String(a.time || "").localeCompare(String(b.time || "")); });
    var rosterCount = list.length;
    return {
      date: date,
      total: rosterCount || signed.length,
      signed: signed,
      leave: leave,
      absent: absent,
      signedCount: signed.length,
      leaveCount: leave.length,
      absentCount: absent.length,
      rate: rosterCount ? pctOf(Object.keys(inRoster).length, rosterCount) : "—"
    };
  }
  /* 签到记录四张表（纯数据，便于测试与 xlsx 组装） */
  function checkinAoa(sum, room, date){
    var s = sum || {};
    var signed = s.signed || [], leave = s.leave || [], absent = s.absent || [];
    var overview = [
      ["项目", "数值"],
      ["日期", cnDate(date)],
      ["课堂号", room],
      ["应到人数", s.total],
      ["已签到人数", s.signedCount],
      ["请假人数", s.leaveCount],
      ["未签到人数", s.absentCount],
      ["签到率", s.rate]
    ];
    var sheetSigned = [["序号", "姓名", "学号", "签到时间", "备注"]].concat(signed.map(function(x, i){
      return [i + 1, x.name, x.sid || "—", x.time ? fmtDateTime(x.time) : "—", x.remark || ""];
    }));
    var sheetLeave = [["序号", "姓名", "学号", "备注"]].concat(leave.map(function(x, i){
      return [i + 1, x.name, x.sid || "—", x.remark || ""];
    }));
    var sheetAbsent = [["序号", "姓名", "学号"]].concat(absent.map(function(x, i){
      return [i + 1, x.name, x.sid || "—"];
    }));
    return {overview: overview, signed: sheetSigned, leave: sheetLeave, absent: sheetAbsent};
  }
  /* 签到记录 HTML 单文件：浏览器直接打开（不经过 Excel，学号/时间不会被转成科学计数或 ########），
     顶部统计，其下直接展示签到名单、请假名单、未签到名单三张表。 */
  function checkinHtml(sum, room, date, session){
    var a = checkinAoa(sum, room, date);
    function tableHtml(rows){
      if(!rows || rows.length < 2) return '<p class="empty">（暂无）</p>';
      var head = "<tr>" + rows[0].map(function(h){ return "<th>" + esc(h) + "</th>"; }).join("") + "</tr>";
      var body = rows.slice(1).map(function(r){
        return "<tr>" + r.map(function(c){ return "<td>" + esc(c === "" || c == null ? "—" : c) + "</td>"; }).join("") + "</tr>";
      }).join("");
      return "<table><thead>" + head + "</thead><tbody>" + body + "</tbody></table>";
    }
    var title = cnDate(date) + "签到记录" + (session ? "（第 " + session + " 次）" : "");
    var s0 = sum || {};
    return [
      "<!DOCTYPE html>",
      '<html lang="zh-CN"><head><meta charset="utf-8">',
      "<title>" + esc(title) + "</title>",
      "<style>",
      'body{font-family:"Microsoft YaHei","PingFang SC",Arial,sans-serif;color:#20343c;background:#f5f8f9;margin:0;padding:28px}',
      ".wrap{max-width:920px;margin:0 auto;background:#fff;border:1px solid #dbe7ea;border-radius:12px;padding:26px 30px;box-shadow:0 8px 24px rgba(15,60,70,.08)}",
      "h1{font-size:22px;margin:0 0 6px;color:#0e2f3a}",
      ".sub{color:#5b6b73;font-size:13px;margin:0 0 16px}",
      ".kpis{display:flex;flex-wrap:wrap;gap:10px;margin:12px 0 20px}",
      ".kpi{flex:1 1 110px;border:1px solid #dbe7ea;border-radius:8px;padding:8px 12px;background:#f7fafb}",
      ".kpi b{display:block;font-size:20px;color:#0f6b5e}",
      ".kpi i{font-style:normal;font-size:12px;color:#5b6b73}",
      "h2{font-size:16px;margin:22px 0 8px;padding-left:10px;border-left:4px solid #2b8a7a;color:#12586b}",
      "h2 span{font-size:12.5px;color:#5b6b73;font-weight:400;margin-left:6px}",
      "table{width:100%;border-collapse:collapse;font-size:13.5px}",
      "th,td{border:1px solid #dbe7ea;padding:6px 10px;text-align:left}",
      "th{background:#eef5f6;color:#12586b;font-weight:600}",
      "tbody tr:nth-child(even){background:#fafcfc}",
      ".empty{color:#7b8b93;font-size:13px;margin:4px 0 8px}",
      ".foot{margin-top:22px;font-size:12px;color:#7b8b93}",
      "@media print{body{background:#fff;padding:0}.wrap{border:0;box-shadow:none;padding:0}}",
      "</style></head><body><div class=\"wrap\">",
      "<h1>" + esc(title) + "</h1>",
      '<p class="sub">课堂 ' + esc(room) + " · 生成时间 " + esc(fmtDateTime(new Date().toISOString())) + "</p>",
      '<div class="kpis">' +
        '<div class="kpi"><b>' + s0.total + "</b><i>应到</i></div>" +
        '<div class="kpi"><b>' + s0.signedCount + "</b><i>已签到</i></div>" +
        '<div class="kpi"><b>' + s0.leaveCount + "</b><i>请假</i></div>" +
        '<div class="kpi"><b>' + s0.absentCount + "</b><i>未签到</i></div>" +
        '<div class="kpi"><b>' + esc(s0.rate) + "</b><i>签到率</i></div>" +
      "</div>",
      "<h2>签到名单<span>" + Math.max(0, a.signed.length - 1) + " 人</span></h2>",
      tableHtml(a.signed),
      "<h2>请假名单<span>" + Math.max(0, a.leave.length - 1) + " 人</span></h2>",
      tableHtml(a.leave),
      "<h2>未签到名单<span>" + Math.max(0, a.absent.length - 1) + " 人</span></h2>",
      tableHtml(a.absent),
      '<p class="foot">说明：补签记录在备注列标注「教师补签」；不在名单内的签到昵称标注「不在名单」。</p>',
      "</div></body></html>"
    ].join("\n");
  }
  /* 一台设备（同一浏览器）同一场次只能为一名学生签到：防止一人切换身份替多人代签。
     局限：清缓存 / 无痕 / 换设备可绕过，彻底解决需账号认证或现场核对；教师可在名单中补签/撤销。 */
  function checkinDeviceKey(){
    var c = state.checkin || {};
    var id = liveIdentity() || {};
    return (id.room || "ISAD") + "|" + (c.date || todayKey()) + "|" + (parseInt(c.session, 10) || 1);
  }
  function loadCheckinDeviceMap(){
    try {
      var raw = localStorage.getItem(CHECKIN_DEVICE_KEY);
      var o = raw ? JSON.parse(raw) : null;
      return o && typeof o === "object" ? o : {};
    } catch(e){ return {}; }
  }
  function saveCheckinDeviceMap(map){
    try { localStorage.setItem(CHECKIN_DEVICE_KEY, JSON.stringify(map)); } catch(e){}
  }
  function checkinDeviceConflict(nickname){
    var map = loadCheckinDeviceMap();
    var rec = map[checkinDeviceKey()];
    var nm = trim(nickname);
    if(rec && trim(rec.nickname) && trim(rec.nickname) !== nm) return rec;
    return null;
  }
  function claimCheckinDevice(nickname){
    var map = loadCheckinDeviceMap();
    map[checkinDeviceKey()] = {nickname: trim(nickname), at: new Date().toISOString()};
    var keys = Object.keys(map);
    if(keys.length > 30){
      keys.sort().slice(0, keys.length - 30).forEach(function(k){ delete map[k]; });
    }
    saveCheckinDeviceMap(map);
  }
  function saveCheckinToFolder(){
    if(!hasCloud() || typeof cloud().fetchCheckins !== "function"){ toast("当前数据层不支持签到", "warn"); return; }
    var id = (cloud().getIdentity && cloud().getIdentity()) || {};
    var room = id.room || (state.live && state.live.room) || "ISAD";
    var date = (state.checkin && state.checkin.date) || todayKey();
    var session = parseInt(state.checkin && state.checkin.session, 10) || 1;
    var ready = (state.apiWrite === true) ? Promise.resolve(true) : ensureRecordRoot();
    ready.then(function(ok){
      if(!ok){ openSaveHelp("签到记录"); return; }
      return cloud().fetchCheckins(date, session).then(function(recs){
        var sum = checkinSummary(state.roster.学生 || [], recs || [], date);
        /* 同一天多次课用场次号区分：2026年12月18日签到记录1.html / …2.html；
           HTML 单文件用浏览器直接打开，三份名单与统计一屏可见。 */
        var fileName = cnDate(date) + "签到记录" + session + ".html";
        var files = {};
        files[fileName] = "\ufeff" + checkinHtml(sum, room, date, session);
        return writeRecords(RECORD_DIR.checkin, files).then(function(res){
          toast("已保存 " + res.target + "/" + fileName + "（签到 " + sum.signedCount + " · 请假 " + sum.leaveCount + " · 未签到 " + sum.absentCount + "）");
        });
      });
    }).catch(function(err){
      if(err && err.code === "NO_CHANNEL"){ openSaveHelp("签到记录"); return; }
      toast("写入失败：" + (err.message || ""), "warn");
    });
  }
  function openCheckinPanel(){
    var body =
      '<div id="cfCheckinState" class="cf-live-status">签到状态加载中…</div>' +
      '<div id="cfCheckinBody"><div class="cf-empty">加载签到数据…</div></div>' +
      '<p class="cf-sub">教师点「发起签到」后，学生在学生端点「立即签到」。同一天可多次课：每次发起签到开启一个新场次（第 1、2… 次），新场次不继承上一次的签到状态，同一场次每名学生只记一次。同一浏览器每场次只能为一名学生签到，切换身份代签会被拒绝；个别情况可由教师在下方名单中点「补签 / 撤销」（补签记录会标注「教师补签」）。请假名单取自名单中状态为「请假」的学生。保存位置：项目内「签到记录/」，文件名带场次号（如 2026年12月18日签到记录1.html），双击用浏览器打开即可直接看到签到、请假、未签到三份名单。</p>';
    var foot =
      '<button type="button" class="cf-btn" data-cf-modal="checkinStart">发起签到</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="checkinSave">保存签到记录</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="leavePick">设置请假名单</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="liveBack">返回教师端</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="close">关闭</button>';
    openModal("课堂签到", body, foot);
    loadCheckinPanel();
  }
  function loadCheckinPanel(){
    if(!hasCloud() || typeof cloud().getCheckinState !== "function"){
      var el0 = byId("cfCheckinState");
      if(el0){ el0.className = "cf-live-status is-degraded"; el0.textContent = "当前数据层未启用签到"; }
      return;
    }
    cloud().getCheckinState().then(function(st){
      var date = (st && st.date) || todayKey();
      var session = parseInt(st && st.session, 10) || 1;
      return cloud().fetchCheckins(date, session).then(function(recs){
        state.checkin = {active: !!(st && st.active), date: date, session: session, openedAt: (st && st.openedAt) || null, records: recs || []};
        renderCheckinPanel();
      });
    }).catch(function(err){
      var el = byId("cfCheckinState");
      if(el){ el.className = "cf-live-status is-degraded"; el.textContent = "读取签到状态失败：" + (err && err.message ? err.message : "未知错误"); }
    });
  }
  function syncCheckinPanel(){
    if(!byId("cfCheckinBody")) return;
    renderCheckinPanel();
  }
  function renderCheckinPanel(){
    var stateEl = byId("cfCheckinState"), bodyEl = byId("cfCheckinBody");
    if(!stateEl || !bodyEl) return;
    var c = state.checkin || {};
    var date = c.date || todayKey();
    var sum = checkinSummary(state.roster.学生 || [], c.records || [], date);
    var sess = parseInt(c.session, 10) || 1;
    stateEl.className = "cf-live-status";
    stateEl.innerHTML = "签到日期 " + esc(cnDate(date)) + " · 第 " + sess + " 次签到 · " + (c.active ? "签到进行中" : "未发起 / 已结束") +
      (c.openedAt ? " · 发起时间 " + esc(fmtClock(c.openedAt)) : "");
    var kpi = '<div class="cf-checkin-kpi">' +
      '<span class="cf-kpi"><b>' + sum.signedCount + '</b><i>已签到</i></span>' +
      '<span class="cf-kpi"><b>' + sum.leaveCount + '</b><i>请假</i></span>' +
      '<span class="cf-kpi"><b>' + sum.absentCount + '</b><i>未签到</i></span>' +
      '<span class="cf-kpi"><b>' + sum.total + '</b><i>应到</i></span>' +
      '<span class="cf-kpi"><b>' + esc(sum.rate) + '</b><i>签到率</i></span>' +
      '</div>';
    function markBtn(name, present){
      return '<button type="button" class="cf-checkin-act" data-cf-modal="checkinMark" data-name="' + esc(name) +
        '" data-present="' + (present ? "1" : "0") + '">' + (present ? "补签" : "撤销") + '</button>';
    }
    function list(title, rows, fmt, empty, act){
      var h = '<div class="cf-checkin-sec"><div class="cf-checkin-sec-title">' + esc(title) + ' <span class="cf-sub">' + rows.length + ' 人</span></div>';
      if(!rows.length) h += '<div class="cf-empty">' + esc(empty) + '</div>';
      else h += '<div class="cf-checkin-list">' + rows.map(function(x, i){
        return '<span class="cf-checkin-item">' + (i + 1) + '. ' + esc(fmt(x)) + (act ? act(x) : "") + '</span>';
      }).join("") + '</div>';
      return h + '</div>';
    }
    bodyEl.innerHTML = kpi +
      list("签到名单", sum.signed, function(x){
        return x.name + (x.sid ? "（" + x.sid + "）" : "") + (x.time ? " · " + fmtClock(x.time) : "") + (x.remark ? " · " + x.remark : "");
      }, "暂无学生签到", function(x){ return markBtn(x.name, false); }) +
      list("请假名单", sum.leave, function(x){
        return x.name + (x.sid ? "（" + x.sid + "）" : "") + (x.remark ? " · " + x.remark : "");
      }, "暂无请假学生（名单中状态为「请假」自动列入）", function(x){ return markBtn(x.name, true); }) +
      list("未签到名单", sum.absent, function(x){
        return x.name + (x.sid ? "（" + x.sid + "）" : "");
      }, "没有未签到的学生", function(x){ return markBtn(x.name, true); });
    var foot = state.modal && state.modal.querySelector(".cf-modal-foot");
    if(foot){
      foot.innerHTML =
        (c.active
          ? '<button type="button" class="cf-btn danger" data-cf-modal="checkinStop">结束签到</button>'
          : '<button type="button" class="cf-btn" data-cf-modal="checkinStart">发起签到</button>') +
        '<button type="button" class="cf-btn ghost" data-cf-modal="checkinSave">保存签到记录</button>' +
        '<button type="button" class="cf-btn ghost" data-cf-modal="leavePick">设置请假名单</button>' +
        '<button type="button" class="cf-btn ghost" data-cf-modal="liveBack">返回教师端</button>' +
        '<button type="button" class="cf-btn ghost" data-cf-modal="close">关闭</button>';
    }
  }
  function startCheckin(){
    if(!hasCloud() || typeof cloud().openCheckin !== "function"){ toast("当前数据层不支持签到", "warn"); return; }
    cloud().openCheckin().then(function(){
      toast("已发起签到，学生端可点「立即签到」");
      loadCheckinPanel();
    }).catch(function(err){ toast((err && err.message) || "发起签到失败", "warn"); });
  }
  function stopCheckin(){
    if(!hasCloud() || typeof cloud().closeCheckin !== "function"){ toast("当前数据层不支持签到", "warn"); return; }
    cloud().closeCheckin().then(function(){
      toast("签到已结束，可点「保存签到记录」");
      loadCheckinPanel();
    }).catch(function(err){ toast((err && err.message) || "结束签到失败", "warn"); });
  }
  function renderStudentCheckin(){
    var box = byId("cfStuCheckin");
    if(!box) return;
    var id = liveIdentity();
    if(!id){ box.innerHTML = '<div class="cf-empty">未进入课堂</div>'; return; }
    var c = state.checkin || {};
    var date = c.date || todayKey();
    var sess = parseInt(c.session, 10) || 1;
    var nm = trim(id.nickname);
    var mine = (c.records || []).filter(function(r){
      return r.date === date && (parseInt(r.session, 10) || 1) === sess && trim(r.nickname) === nm && (!r.status || r.status === "signed");
    })[0] || null;
    var rosterRow = (state.roster.学生 || []).filter(function(st){ return trim(st.姓名) === nm; })[0] || null;
    var conflict = mine ? null : checkinDeviceConflict(nm);
    if(conflict){
      box.innerHTML = '<div class="cf-checkin-mine is-leave"><b>本设备本场次已为「' + esc(conflict.nickname) +
        '」签到</b> · 不能替其他同学代签</div>';
      return;
    }
    if(mine){
      box.innerHTML = '<div class="cf-checkin-mine is-ok"><b>已签到</b> · ' + esc(fmtClock(mine.created_at)) +
        " · 第 " + sess + " 次签到" + (c.active ? "进行中" : "已结束") + '</div>';
      return;
    }
    if(rosterRow && trim(rosterRow.状态) === "请假"){
      box.innerHTML = '<div class="cf-checkin-mine is-leave"><b>名单状态：请假</b> · 无需签到' +
        (rosterRow.备注 ? "（" + esc(rosterRow.备注) + "）" : "") + '</div>';
      return;
    }
    if(c.active){
      box.innerHTML = '<div class="cf-checkin-mine is-active"><b>第 ' + sess + ' 次签到进行中</b> · 请完成本次签到' +
        '<button type="button" class="cf-btn cf-checkin-btn" data-cf-modal="checkinDo">立即签到</button></div>';
      return;
    }
    box.innerHTML = '<div class="cf-checkin-mine"><b>教师尚未发起签到</b></div>';
  }
  function doStudentCheckin(){
    if(!hasCloud() || typeof cloud().submitCheckin !== "function"){ toast("当前数据层不支持签到", "warn"); return; }
    var me = liveIdentity() || {};
    var conflict = checkinDeviceConflict(me.nickname);
    if(conflict){
      toast("本设备本场次已为「" + conflict.nickname + "」签到，不能替其他同学代签", "warn");
      return;
    }
    cloud().submitCheckin().then(function(){
      claimCheckinDevice(me.nickname);
      toast("签到成功");
      return cloud().getCheckinState().then(function(st){
        var date = (st && st.date) || todayKey();
        var session = parseInt(st && st.session, 10) || 1;
        return cloud().fetchCheckins(date, session).then(function(recs){
          state.checkin = {active: !!(st && st.active), date: date, session: session, openedAt: (st && st.openedAt) || null, records: recs || []};
          renderStudentCheckin();
        });
      });
    }).catch(function(err){ toast((err && err.message) || "签到失败", "warn"); });
  }
  function openDanmakuPanel(){
    var body =
      '<p class="cf-sub">弹幕会实时同步到课堂（约 2 秒）：教师发的弹幕学生端可以飘屏看到，学生在互动面板发的弹幕也会显示在教师端。下方开关只控制本机是否飘屏显示。</p>' +
      '<div class="cf-dm-row">' +
        '<span class="cf-dm-state" id="cfDmState">当前：' + (state.danmakuOn ? "已开启" : "已关闭") + '</span>' +
        '<button type="button" class="cf-btn ghost" id="cfDmToggle" data-cf-modal="dmToggle">' + (state.danmakuOn ? "关闭弹幕" : "开启弹幕") + '</button>' +
      '</div>' +
      '<label class="cf-field"><span>弹幕内容</span><input id="cfDanmakuText" type="text" maxlength="60" placeholder="例如：这道题我选 B，对吗？"></label>' +
      '<button type="button" class="cf-btn" data-cf-modal="cfDmSend">发送弹幕</button>';
    var foot = '<button type="button" class="cf-btn ghost" data-cf-modal="close">关闭面板</button>';
    openModal("课堂弹幕", body, foot);
    var f = byId("cfDanmakuText");
    if(f){
      f.addEventListener("keydown", function(e){
        if(e.key === "Enter"){ e.preventDefault(); sendDanmakuShared(f.value, f); }
      });
    }
  }
  /* ---------------- 练习入口 ---------------- */
  function openPractice(){
    var titles = [
      "信息系统与智能体概述", "规划与可行性", "需求分析", "总体设计与架构",
      "知识库与提示词", "记忆与多模态", "工作流与多智能体", "低代码与 AI 编程", "实施测试与项目管理"
    ];
    var cards = titles.map(function(t, i){
      var n = i + 1 < 10 ? "0" + (i + 1) : String(i + 1);
      return '<a class="cf-practice-card" href="' + baseHref() + 'ch' + n + '.html"><b>第 ' + n + " 章</b>" + esc(t) + "</a>";
    }).join("");
    var body =
      '<p class="cf-sub">九章练习与实验入口均来自教材现有页面，点击即可打开。</p>' +
      '<div class="cf-practice-grid">' + cards +
        '<a class="cf-practice-card" href="' + baseHref() + 'lab-redesign.html"><b>实验体系</b>抗 AI 代做四机制</a>' +
        '<a class="cf-practice-card" href="' + baseHref() + 'project-packs.html"><b>场景项目包</b>三套贯穿式项目</a>' +
        '<a class="cf-practice-card" href="' + baseHref() + '课程实验环境.html"><b>实验环境</b>平台与工具说明</a>' +
      "</div>";
    openModal("练习入口", body, '<button type="button" class="cf-btn ghost" data-cf-modal="close">关闭</button>');
  }

  /* ---------------- 课堂数据仓：归档 ---------------- */
  var lastArchive = null;

  function archiveSalt(){
    var k = "isad_classflow_salt_v1";
    try { var v = localStorage.getItem(k); if(v) return v; } catch(e){}
    var made = sha256Hex(String(Date.now()) + "|" + Math.random()).slice(0, 16);
    try { localStorage.setItem(k, made); } catch(e){}
    return made;
  }
  function collectArchiveContext(){
    var c = cloud();
    var id = (c && c.getIdentity && c.getIdentity()) || {};
    var room = id.room || (c && c.config && c.config.defaultRoom) || "ISAD";
    var dmP = c ? c.fetchDanmaku(0, 100).catch(function(){ return []; }) : Promise.resolve([]);
    var qP = c ? c.fetchQuestions(0).catch(function(){ return []; }) : Promise.resolve([]);
    return Promise.all([dmP, qP]).then(function(res){
      var qs = res[1] || [];
      var aP = qs.map(function(q){
        return (q && q.id && c.fetchAnswers ? c.fetchAnswers(q.id) : Promise.resolve([])).catch(function(){ return []; });
      });
      var kP = qs.map(function(q){
        return (typeof c.fetchQuestionKey === "function" ? c.fetchQuestionKey(q.id) : Promise.resolve(null))
          .catch(function(){ return null; });
      });
      return Promise.all([Promise.all(aP), Promise.all(kP)]).then(function(both){
        var answers = {}, questions = [];
        qs.forEach(function(q, i){
          answers[q.id] = both[0][i] || [];
          var k = both[1][i];
          questions.push({
            id: q.id, stem: q.stem, options: q.options, published: q.published, created_at: q.created_at,
            answer_index: (k && k.answer_index !== null && k.answer_index !== undefined) ? parseInt(k.answer_index, 10) : null,
            explanation: (k && k.explanation) || ""
          });
        });
        return {
          room: room,
          date: new Date().toISOString().slice(0, 10),
          teacher: id.nickname || "",
          roster: {course: state.roster.课程, updatedAt: state.roster.更新时间, students: state.roster.学生},
          danmaku: (res[0] || []).map(function(d){
            return {id: d.id, nickname: d.nickname, content: d.content, visible: d.visible, created_at: d.created_at};
          }),
          questions: questions,
          answers: answers,
          salt: archiveSalt()
        };
      });
    });
  }
  function openTeacherCodePanel(){
    var body =
      '<p class="cf-sub">当前为' + (isDefaultTeacherCode() ? '<b>默认口令 ' + DEFAULT_TEACHER_CODE + '</b>，建议修改' : '<b>自定义口令</b>') +
      '。口令只保存在本机（以哈希形式），不写入云端、不上传到仓库。</p>' +
      '<label class="cf-field"><span>原口令</span><input id="cfCodeOld" type="password" autocomplete="off" placeholder="输入当前口令"></label>' +
      '<label class="cf-field"><span>新口令</span><input id="cfCodeNew" type="password" autocomplete="off" placeholder="4–20 位，建议不要用纯数字"></label>' +
      '<label class="cf-field"><span>确认新口令</span><input id="cfCodeNew2" type="password" autocomplete="off" placeholder="再输一次"></label>' +
      '<p class="cf-sub" id="cfCodeState">修改后立即生效；忘记口令可在浏览器控制台执行 <code>localStorage.removeItem("isad_classflow_teacher_code_v1")</code> 重置为默认值。</p>';
    var foot =
      '<button type="button" class="cf-btn ghost" data-cf-modal="close">取消</button>' +
      '<button type="button" class="cf-btn" data-cf-modal="doChangeCode">保存新口令</button>';
    openModal("修改教师口令", body, foot);
  }
  function performTeacherCodeChange(){
    var oldV = (byId("cfCodeOld") || {}).value || "";
    var n1 = (byId("cfCodeNew") || {}).value || "";
    var n2 = (byId("cfCodeNew2") || {}).value || "";
    if(!verifyTeacherCode(oldV)){ toast("原口令不正确", "warn"); return; }
    if(n1.length < 4 || n1.length > 20){ toast("新口令需为 4–20 位", "warn"); return; }
    if(n1 !== n2){ toast("两次输入的新口令不一致", "warn"); return; }
    if(n1 === trim(oldV)){ toast("新口令与原口令相同", "warn"); return; }
    if(!setTeacherCode(n1)){ toast("本机存储不可用，修改失败", "warn"); return; }
    closeModal();
    toast("教师口令已更新（本机生效）");
  }
  function openArchivePanel(){
    if(!hasRoster()){ toast("请先导入选课名单，再归档课堂数据", "warn"); return; }
    openModal("归档课堂数据", '<div class="cf-empty">正在汇总本节课数据…</div>',
      '<button type="button" class="cf-btn ghost" data-cf-modal="close">取消</button>');
    apiAvailable(true);
    collectArchiveContext().then(function(ctx){
      lastArchive = buildArchiveFiles(ctx);
      renderArchivePanel();
    }).catch(function(e){ toast("汇总失败：" + (e.message || "未知错误"), "warn"); });
  }
  function renderArchivePanel(){
    var a = lastArchive;
    if(!a) return;
    var meta = a.meta, sum = a.summary;
    var rows = Object.keys(a.files).map(function(p){
      var text = a.files[p];
      return "<tr><td><code>" + esc(p.slice(a.dir.length + 1)) + "</code></td><td>" +
        (text ? text.split("\n").filter(Boolean).length : 0) + "</td><td>" + text.length + " 字节</td></tr>";
    }).join("");
    var body =
      '<div class="cf-stats-line"><b>' + esc(a.dir) + "</b><span>课堂 " + esc(meta.classroom) +
      " · 名单 " + meta.counts.students + " 人 · 弹幕 " + meta.counts.danmaku +
      " 条 · 题目 " + meta.counts.questions + " 道 · 答卷 " + meta.counts.answers + " 份</span></div>" +
      '<p class="cf-acc">出勤率 <b>' + esc(sum.attendance.出勤率) + "</b> · 幂等键 <code>" + esc(a.idempotencyKey) +
      "</code>（同一节课重复归档不会重复提交）</p>" +
      '<div class="cf-table-scroll"><table class="cf-table"><thead><tr><th>文件</th><th>行数</th><th>大小</th></tr></thead><tbody>' +
      rows + "</tbody></table></div>" +
      '<p class="cf-sub">学号已打码为 <code>2503****29</code>，跨表主键使用 <code>studentKey</code>；盐值只存本机，不入仓。</p>' +
      '<p class="cf-sub" id="cfArchiveDirState">保存位置：' + recordRootLabel() + "</p>";
    var foot =
      '<button type="button" class="cf-btn" data-cf-modal="archiveCommit">提交到仓库</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="archiveDir">写入本地目录</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="recordRoot">保存位置</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="archiveBundle">下载归档包</button>' +
      '<button type="button" class="cf-btn ghost" data-cf-modal="close">关闭</button>';
    openModal("归档课堂数据", body, foot);
  }
  function commitArchive(){
    var a = lastArchive;
    if(!a) return;
    var token = getToken();
    if(!token){
      toast("未配置令牌，改为写入本地目录", "warn");
      writeArchiveToDir();
      return;
    }
    var paths = Object.keys(a.files);
    var i = 0, done = 0;
    function step(){
      if(i >= paths.length){
        try { localStorage.setItem("isad_classflow_last_archive_v1", a.dir + "|" + a.idempotencyKey); } catch(e){}
        toast("归档完成：已提交 " + done + " 个文件到 " + a.dir);
        return;
      }
      var p = paths[i++];
      getRemoteSha(token, p).then(function(sha){
        return putRemoteFile(token, p, a.files[p], sha,
          "feat(archive): " + a.meta.date + " " + a.meta.classroom + " 归档 " + p.slice(a.dir.length + 1));
      }).then(function(){ done++; step(); })
        .catch(function(err){ toast("归档中断于第 " + done + " 个文件：" + (err.message || ""), "warn"); });
    }
    step();
  }
  /* base64 转字节：xlsx 等二进制文件经 JSON 传输时用 base64 承载 */
  function b64ToBytes(b64){
    var bin = atob(String(b64 == null ? "" : b64));
    var out = new Uint8Array(bin.length);
    for(var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  /* 值可以是字符串（文本）或 {__b64: "..."}（二进制） */
  function writableValue(v){
    if(v && typeof v === "object" && v.__b64) return b64ToBytes(v.__b64);
    return String(v == null ? "" : v);
  }
  function writeFilesUnder(root, files){
    return Object.keys(files).reduce(function(chain, path){
      return chain.then(function(){
        var seg = path.split("/");
        var walk = Promise.resolve(root);
        seg.slice(0, -1).forEach(function(dir){
          walk = walk.then(function(h){ return h.getDirectoryHandle(dir, {create:true}); });
        });
        return walk
          .then(function(dirH){ return dirH.getFileHandle(seg[seg.length - 1], {create:true}); })
          .then(function(fh){ return fh.createWritable(); })
          .then(function(w){ return w.write(writableValue(files[path])).then(function(){ return w.close(); }); });
      });
    }, Promise.resolve());
  }
  /* 归档目录：绑定一次后固定使用，再次点击不再弹窗。
     首次（或点「更换目录」时）由用户选择；目录句柄存 IndexedDB，刷新后仍生效。
     建议选择仓库根目录，文件会写到 <root>/data/classroom/<日期>-<课堂号>/。 */
  function archiveFiles(a){
    var files = {};
    Object.keys(a.files).forEach(function(p){
      files[p.replace(/^data\/classroom\//, "")] = a.files[p];
    });
    return files;
  }
  function writeArchiveToDir(){
    var a = lastArchive;
    if(!a) return;
    var ready = (state.apiWrite === true) ? Promise.resolve(true) : ensureRecordRoot();
    ready.then(function(ok){
      if(!ok){ openSaveHelp("归档包"); return; }
      return writeRecords(RECORD_DIR.archive, archiveFiles(a)).then(function(res){
        toast("已写入 " + res.target + "/ 共 " + res.count + " 个文件");
        refreshRecordState();
      });
    }).catch(function(err){
      if(err && err.code === "NO_CHANNEL"){ openSaveHelp("归档包"); return; }
      toast("写入失败：" + (err.message || ""), "warn");
    });
  }
  function downloadArchiveBundle(){
    var a = lastArchive;
    if(!a) return;
    var name = "归档包-" + a.meta.date + "-" + a.meta.classroom + ".json";
    var payload = JSON.stringify({dir: a.dir, idempotencyKey: a.idempotencyKey, files: a.files}, null, 2);
    if(downloadTextFile(name, payload, "application/json;charset=utf-8")) toast("已下载 " + name);
    else toast("下载失败，请检查浏览器下载权限", "warn");
  }

  /* 是否处于 demo.html 教材插件层的 iframe 中：插件模式下互动由外层页面提供，
     内层教材页不再初始化第二套悬浮条 / 身份弹窗（否则会与旧版 classflow-cloud.js
     联动并重复弹出身份选择、误报未导入名单）。 */
  function inDemoPluginFrame(){
    try {
      if(window.self === window.top) return false;
      var fe = window.frameElement;
      var pd = window.parent && window.parent.document;
      return !!(fe && pd && pd.getElementById && pd.getElementById("cfPlugin") && fe.id === "cfPluginFrame");
    } catch(e){}
    return false;
  }
  /* ---------------- 启动 ---------------- */
  document.addEventListener("DOMContentLoaded", function(){
    if(inDemoPluginFrame()) return;
    var local = loadLocal();
    if(local) state.roster = local;
    else loadFromRepo(true).catch(function(){});
    state.live.submitted = loadSubmitted();
    restoreRecordRoot();
    apiAvailable(true);
    initDock();
    if(cloud() && cloud().getIdentity()){
      cloud().ready().then(function(){ startLiveSync(); validateExistingStudent(); }).catch(function(){});
    } else if(cloud() && typeof cloud().getIdentity === "function"){
      /* 首次进入不预置教师身份：打开页面即弹出身份选择，由用户选学生 / 教师（取消后仍可点「互动」再选） */
      openLiveEntry();
    }
    /* 页面重新可见时补拉一次：覆盖「切走标签页」期间的增量，避免恢复后长时间空窗 */
    document.addEventListener("visibilitychange", function(){
      if(document.visibilityState !== "visible") return;
      var id = liveIdentity();
      if(!id || !hasCloud()) return;
      if(!state.live.running){ startLiveSync(); return; }
      pullDanmaku(id);
      pullQuestions(id);
    });
  });

  /* 供自动化检查使用 */
  window.ClassFlow = {
    parseText: parseRosterText,
    clearInteractionData: clearInteractionData,
    stemText: stemText,
    guessMapping: guessMapping,
    rosterJson: rosterJson,
    getRoster: function(){ return state.roster; },
    validateStudentId: validateStudentId,
    validateRoster: validateRoster,
    statsOf: statsOf,
    overallOf: overallOf,
    statsCsv: statsCsv,
    statsAoaSummary: statsAoaSummary,
    statsAoaDetails: statsAoaDetails,
    buildRecordsXlsx: buildRecordsXlsx,
    buildSubjectiveXlsx: buildSubjectiveXlsx,
    checkinSummary: checkinSummary,
    applyLeaveToRoster: applyLeaveToRoster,
    checkinAoa: checkinAoa,
    checkinHtml: checkinHtml,
    cnDate: cnDate,
    sha256Hex: sha256Hex,
    maskStudentId: maskStudentId,
    studentKeyOf: studentKeyOf,
    buildArchiveFiles: buildArchiveFiles,
    /* 供演示页显示「写入通道」状态，不触发新的探测 */
    apiStatus: function(){
      return {available: state.apiWrite === true, probed: state.apiWrite !== null};
    },
    debugLive: function(){
      return {
        running: state.live.running,
        fails: state.live.fails,
        room: state.live.room,
        lastDm: state.live.lastDm,
        lastQ: state.live.lastQ,
        seen: Object.keys(state.live.seenDm).length
      };
    },
    verifyTeacherCode: verifyTeacherCode,
    defaultTeacherCode: function(){ return DEFAULT_TEACHER_CODE; },
    /* 供课堂主页按钮调用：打开互动（无身份先弹身份选择）；切换身份先清空当前身份 */
    openLive: function(){ if(liveIdentity()) openLivePanel(); else openLiveEntry(); },
    switchIdentity: function(){ if(!hasCloud()) return; cloud().clearIdentity(); stopLiveSync(); openLiveEntry(); },
    danmakuEffectiveStats: danmakuEffectiveStats,
    rosterNameMatch: rosterNameMatch,
    saveOverallToFolder: saveOverallToFolder,
    takeFresh: takeFresh
  };
})();
