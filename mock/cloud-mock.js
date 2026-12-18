/* ===========================================================
   ClassFlow Cloud · 本地 mock（仅用于开发与考试环境验证）
   用途：考试期间禁止写入云端生产数据，本题对云端相关改动的验证一律走本 mock。
   约束：接口签名、返回结构、错误语义与 classflow-cloud.js 保持一致，
         便于在不改业务代码的前提下替换实现。
   启用：在页面中先加载本文件，再加载 classflow.js（见 demo.html）。
   =========================================================== */
(function(){
  "use strict";

  var DB_KEY = "cf_mock_db_v1";
  var ID_KEY = "cf_mock_identity_v1";
  var LATENCY = 60;
  var ctl = {failRate: 0, failNext: 0, calls: 0};

  function nowIso(){ return new Date().toISOString(); }
  function trim(v){ return String(v == null ? "" : v).trim(); }

  function seed(){
    var t = nowIso();
    return {
      seq: 17,
      classroom: {room: "ISAD", date: "2026-12-11", teacher: "丁老师（演示）", status: "open"},
      danmaku: [
        {id: 1, room: "ISAD", content: "老师，这道题的 B 选项是不是有问题？", nickname: "李四", visible: true, created_at: t},
        {id: 2, room: "ISAD", content: "同意楼上，题干里的“核心产出”指向不唯一", nickname: "王五", visible: true, created_at: t},
        {id: 3, room: "ISAD", content: "这道题我选 B", nickname: "张三", visible: true, created_at: t}
      ],
      questions: [
        {id: 1, room: "ISAD", stem: "需求分析阶段的核心产出是什么？",
          options: JSON.stringify(["需求规格说明书", "项目计划", "测试报告", "用户手册"]),
          answer_index: 0, explanation: "第 3 章：需求规格说明书是需求分析的正式交付物。",
          published: true, created_at: t}
      ],
      checkins: [],
      checkinState: {date: "", session: 1, active: false, openedAt: null, closedAt: null},
      /* 7 条作答、6 个不同昵称：张三提交两次（末次选 B），用于验证去重与正确率 */
      answers: [
        {id: 11, question_id: 1, room: "ISAD", display_name: "张三", choice: 0, created_at: t},
        {id: 12, question_id: 1, room: "ISAD", display_name: "李四", choice: 1, created_at: t},
        {id: 13, question_id: 1, room: "ISAD", display_name: "王五", choice: 0, created_at: t},
        {id: 14, question_id: 1, room: "ISAD", display_name: "赵六", choice: 0, created_at: t},
        {id: 15, question_id: 1, room: "ISAD", display_name: "钱七", choice: 2, created_at: t},
        {id: 16, question_id: 1, room: "ISAD", display_name: "孙八", choice: 0, created_at: t},
        {id: 17, question_id: 1, room: "ISAD", display_name: "张三", choice: 1, created_at: t}
      ]
    };
  }
  function load(){
    try {
      var raw = localStorage.getItem(DB_KEY);
      var d = raw ? JSON.parse(raw) : seed();
      if(!d || typeof d !== "object") d = seed();
      if(!Array.isArray(d.checkins)) d.checkins = [];
      if(!d.checkinState || typeof d.checkinState !== "object") d.checkinState = {date: "", session: 1, active: false, openedAt: null, closedAt: null};
      if(!(d.checkinState.session >= 1)) d.checkinState.session = 1;
      return d;
    } catch(e){ return seed(); }
  }
  var db = load();
  function save(){
    try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch(e){}
  }
  save();

  /* 不预置默认身份：首次进入由身份选择弹窗决定教师/学生。
     旧版曾自动写入默认教师「丁老师（演示）」，读到该种子视为未选择并清掉。 */
  function legacySeed(obj){
    return !!(obj && obj.role === "teacher" && obj.room === "ISAD" && obj.nickname === "丁老师（演示）");
  }
  function identity(){
    try {
      var raw = localStorage.getItem(ID_KEY);
      var obj = raw ? JSON.parse(raw) : null;
      if(legacySeed(obj)){
        localStorage.removeItem(ID_KEY);
        return null;
      }
      if(obj && obj.role && obj.nickname) return obj;
    } catch(e){}
    return null;
  }

  function bad(){
    if(ctl.failNext > 0){ ctl.failNext--; return true; }
    if(ctl.failRate > 0 && Math.random() < ctl.failRate) return true;
    return false;
  }
  function resp(value){
    ctl.calls++;
    return new Promise(function(resolve, reject){
      setTimeout(function(){
        if(bad()) reject(new Error("mock：模拟网络失败（可重试）"));
        else resolve(value);
      }, LATENCY);
    });
  }
  function room(){ return (identity() || {}).room || "ISAD"; }

  function sendDanmaku(text){
    var id = identity();
    if(!id) return Promise.reject(new Error("请先进入课堂"));
    var content = trim(text).slice(0, 200);
    if(!content) return Promise.reject(new Error("弹幕内容不能为空"));
    var row = {id: ++db.seq, room: id.room, content: content, nickname: id.nickname, visible: true, created_at: nowIso()};
    db.danmaku.push(row); save();
    return resp([{id: row.id, content: row.content, nickname: row.nickname, created_at: row.created_at}]);
  }
  function fetchDanmaku(sinceId, limit){
    var n = parseInt(sinceId, 10) || 0;
    var lim = Math.min(parseInt(limit, 10) || 50, 100);
    return resp(db.danmaku.filter(function(d){ return d.room === room() && d.id > n; })
      .sort(function(a, b){ return a.id - b.id; }).slice(0, lim));
  }
  function hideDanmaku(id){
    if(!identity() || identity().role !== "teacher") return Promise.reject(new Error("仅教师可隐藏弹幕"));
    db.danmaku.forEach(function(d){ if(String(d.id) === String(id)) d.visible = false; });
    save();
    return resp([{id: parseInt(id, 10), visible: false}]);
  }
  function nextQuestionId(){
    var max = 0;
    (db.questions || []).forEach(function(item){
      var n = parseInt(item.id, 10) || 0;
      if(n > max) max = n;
    });
    return max + 1;
  }
  function publishQuestion(q){
    if(!identity() || identity().role !== "teacher") return Promise.reject(new Error("仅教师可发布题目"));
    var stem = trim(q && q.stem).slice(0, 400000);
    if(!stem) return Promise.reject(new Error("题干不能为空"));
    var rawIdx = Array.isArray(q && q.answer_indexes)
      ? q.answer_indexes.map(function(x){ return parseInt(x, 10); }).filter(function(x){ return x >= 0 && x < 5; })
      : [];
    var multi = !!(q && q.multi) || rawIdx.length > 1;
    var ai = (q && q.answer_index === -1) ? -1
      : (q && q.answer_index === -2) ? -2
      : (parseInt(q && q.answer_index, 10) >= 0 ? parseInt(q && q.answer_index, 10) : 0);
    if(ai === -2 || multi){
      multi = true; ai = -2;
      if(!rawIdx.length) rawIdx = [0];
    } else if(ai >= 0 && !rawIdx.length){
      rawIdx = [ai];
    }
    var row = {
      id: nextQuestionId(), room: room(), stem: stem,
      options: JSON.stringify((q.options || []).map(function(o){ return trim(o).slice(0, 120); }).filter(Boolean)),
      answer_index: ai,
      answer_indexes: rawIdx,
      multi: multi,
      explanation: trim(q.explanation || "").slice(0, 500),
      published: true, created_at: nowIso()
    };
    db.questions.push(row); save();
    return resp([{id: row.id, stem: row.stem, options: row.options, multi: multi, published: row.published, created_at: row.created_at}]);
  }
  function fetchQuestions(sinceId){
    var n = parseInt(sinceId, 10) || 0;
    return resp(db.questions.filter(function(q){ return q.room === room() && q.published && q.id > n; })
      .sort(function(a, b){ return a.id - b.id; })
      .map(function(q){
        return {id: q.id, room: q.room, stem: q.stem, options: q.options, multi: !!q.multi, published: q.published, created_at: q.created_at};
      }));
  }
  function withdrawQuestion(id){
    if(!identity() || identity().role !== "teacher") return Promise.reject(new Error("仅教师可撤回题目"));
    db.questions.forEach(function(q){ if(String(q.id) === String(id)) q.published = false; });
    save();
    return resp([{id: parseInt(id, 10), published: false}]);
  }
  function submitAnswer(questionId, choice){
    if(!identity()) return Promise.reject(new Error("请先进入课堂"));
    var qid = parseInt(questionId, 10);
    if(!qid) return Promise.reject(new Error("作答无效"));
    var isMulti = Array.isArray(choice);
    var isText = typeof choice === "string";
    var choices = null, idx = null, text = null;
    if(isMulti){
      choices = choice.map(function(x){ return parseInt(x, 10); })
        .filter(function(x, i, a){ return x >= 0 && x < 5 && a.indexOf(x) === i; })
        .sort();
      if(!choices.length) return Promise.reject(new Error("作答无效"));
    } else if(isText){
      text = trim(choice).slice(0, 1000);
      if(!text) return Promise.reject(new Error("答案不能为空"));
    } else {
      idx = parseInt(choice, 10);
      if(!(idx >= 0 && idx < 5)) return Promise.reject(new Error("作答无效"));
    }
    var row = {id: ++db.seq, question_id: qid, room: room(), display_name: identity().nickname,
      choice: idx, choices: choices, text: text, created_at: nowIso()};
    db.answers.push(row); save();
    return resp([{id: row.id, question_id: qid, choice: idx, choices: choices, text: text, created_at: row.created_at}]);
  }
  function fetchAnswers(questionId){
    return resp(db.answers.filter(function(a){
      return a.room === room() && a.question_id === parseInt(questionId, 10);
    }).sort(function(a, b){ return a.id - b.id; })
      .map(function(a){
        return {id: a.id, question_id: a.question_id, display_name: a.display_name, choice: a.choice, choices: a.choices || null, text: a.text != null ? a.text : null, created_at: a.created_at};
      }));
  }
  /* 教师专用取答案：学生身份调用会拒绝，模拟云端列级权限 42501 */
  function fetchQuestionKey(questionId){
    if(!identity() || identity().role !== "teacher") return Promise.reject(new Error("仅教师可读取正确答案"));
    var q = db.questions.filter(function(x){ return String(x.id) === String(questionId); })[0];
    if(!q) return Promise.reject(new Error("题目不存在"));
    return resp({id: q.id, answer_index: q.answer_index, answer_indexes: q.answer_indexes || (q.answer_index >= 0 ? [q.answer_index] : []), multi: !!q.multi, explanation: q.explanation || ""});
  }
  /* 教师专用：全部题目的答案键 */
  function fetchQuestionKeys(){
    if(!identity() || identity().role !== "teacher") return Promise.reject(new Error("仅教师可读取正确答案"));
    return resp(db.questions.slice().sort(function(a, b){ return a.id - b.id; })
      .map(function(q){ return {id: q.id, answer_index: q.answer_index, answer_indexes: q.answer_indexes || (q.answer_index >= 0 ? [q.answer_index] : []), multi: !!q.multi}; }));
  }
  /* 教师专用：全部作答 */
  function fetchAllAnswers(){
    if(!identity() || identity().role !== "teacher") return Promise.reject(new Error("仅教师可读取全部作答"));
    return resp(db.answers.filter(function(a){ return a.room === room(); })
      .sort(function(a, b){ return a.id - b.id; })
      .map(function(a){
        return {id: a.id, question_id: a.question_id, display_name: a.display_name, choice: a.choice, choices: a.choices || null, text: a.text != null ? a.text : null, created_at: a.created_at};
      }));
  }
  /* ---------------- 课堂签到 ---------------- */
  function todayStr(){
    var d = new Date();
    var p = function(n){ return (n < 10 ? "0" : "") + n; };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }
  function ensureCheckin(){
    if(!Array.isArray(db.checkins)) db.checkins = [];
    if(!db.checkinState || typeof db.checkinState !== "object") db.checkinState = {date: "", session: 1, active: false, openedAt: null, closedAt: null};
    if(!(db.checkinState.session >= 1)) db.checkinState.session = 1;
  }
  function getCheckinState(){
    ensureCheckin();
    var d = todayStr();
    var sameDay = db.checkinState.date === d;
    var active = !!(db.checkinState.active && sameDay);
    return resp({room: room(), date: d, session: sameDay ? (db.checkinState.session || 1) : 1,
      active: active, openedAt: sameDay ? (db.checkinState.openedAt || null) : null,
      closedAt: sameDay ? (db.checkinState.closedAt || null) : null});
  }
  function openCheckin(){
    if(!identity() || identity().role !== "teacher") return Promise.reject(new Error("仅教师可发起签到"));
    ensureCheckin();
    var d = todayStr();
    /* 同一天已在进行中：沿用当前场次；否则开新场次（同一天第 1、2…次） */
    if(db.checkinState.active && db.checkinState.date === d){
      return resp({room: room(), date: d, session: db.checkinState.session || 1, active: true, openedAt: db.checkinState.openedAt || null});
    }
    var next = (db.checkinState.date === d) ? ((db.checkinState.session || 0) + 1) : 1;
    db.checkinState = {date: d, session: next, active: true, openedAt: nowIso(), closedAt: null};
    save();
    return resp({room: room(), date: d, session: next, active: true, openedAt: db.checkinState.openedAt});
  }
  function closeCheckin(){
    if(!identity() || identity().role !== "teacher") return Promise.reject(new Error("仅教师可结束签到"));
    ensureCheckin();
    db.checkinState.active = false;
    db.checkinState.closedAt = nowIso();
    if(!db.checkinState.date) db.checkinState.date = todayStr();
    save();
    return resp({room: room(), date: db.checkinState.date, session: db.checkinState.session || 1, active: false, closedAt: db.checkinState.closedAt});
  }
  function submitCheckin(){
    var id = identity();
    if(!id) return Promise.reject(new Error("请先进入课堂"));
    if(id.role === "teacher") return Promise.reject(new Error("教师身份无需签到"));
    ensureCheckin();
    var d = todayStr();
    if(!(db.checkinState.active && db.checkinState.date === d)){
      return Promise.reject(new Error("签到未开始或已结束"));
    }
    var sess = db.checkinState.session || 1;
    var nm = trim(id.nickname);
    var exists = db.checkins.some(function(c){
      return c.room === id.room && c.date === d && (c.session || 1) === sess && c.nickname === nm;
    });
    if(exists) return Promise.reject(new Error("本次签到已签到，无需重复签到"));
    var row = {id: ++db.seq, room: id.room, date: d, session: sess, nickname: nm, status: "signed", manual: false, created_at: nowIso()};
    db.checkins.push(row); save();
    return resp({id: row.id, room: row.room, date: row.date, session: row.session, nickname: row.nickname, status: row.status, created_at: row.created_at});
  }
  function fetchCheckins(dateStr, sessionNo){
    ensureCheckin();
    var d = trim(dateStr) || todayStr();
    var sess = (sessionNo === undefined || sessionNo === null || sessionNo === "") ? null : (parseInt(sessionNo, 10) || 1);
    return resp(db.checkins.filter(function(c){
      return c.room === room() && c.date === d && (sess === null || (c.session || 1) === sess);
    })
      .sort(function(a, b){ return (a.id || 0) - (b.id || 0); })
      .map(function(c){ return {id: c.id, room: c.room, date: c.date, session: c.session || 1, nickname: c.nickname, status: c.status, manual: !!c.manual, created_at: c.created_at}; }));
  }

  /* 教师补签 / 撤销（用于现场更正；补签记录标记 manual:true） */
  function markCheckin(nickname, present){
    if(!identity() || identity().role !== "teacher") return Promise.reject(new Error("仅教师可补签或撤销"));
    ensureCheckin();
    var d = todayStr();
    if(db.checkinState.date !== d) return Promise.reject(new Error("今日尚未发起签到"));
    var sess = db.checkinState.session || 1;
    var nm = trim(nickname);
    if(!nm) return Promise.reject(new Error("姓名不能为空"));
    var idx = -1;
    db.checkins.forEach(function(c, i){
      if(c.room === room() && c.date === d && (c.session || 1) === sess && c.nickname === nm) idx = i;
    });
    if(present === false){
      if(idx > -1){ db.checkins.splice(idx, 1); save(); }
      return resp({ok: true, nickname: nm, present: false});
    }
    if(idx > -1) return resp({ok: true, nickname: nm, present: true});
    db.checkins.push({id: ++db.seq, room: room(), date: d, session: sess, nickname: nm, status: "signed", manual: true, created_at: nowIso()});
    save();
    return resp({ok: true, nickname: nm, present: true});
  }

  /* ---------------- 名单（学生端进入校验；mock 与教师名单共用同一浏览器 localStorage） ---------------- */
  var ROSTER_KEY = "isad_classflow_roster_v1";
  function fetchRosterNames(){
    try {
      var raw = localStorage.getItem(ROSTER_KEY);
      var d = raw ? JSON.parse(raw) : null;
      var names = (d && Array.isArray(d.学生) ? d.学生 : []).map(function(x){ return trim(x && x.姓名); }).filter(function(x){ return !!x; });
      return Promise.resolve({names: names, updated_at: (d && d.更新时间) || ""});
    } catch(e){ return Promise.resolve({names: [], updated_at: ""}); }
  }
  function syncRoster(names){
    return Promise.resolve({ok: true, count: (names || []).length});
  }

  function poll(task, ms){
    var timer = null, stopped = false;
    function run(){
      if(stopped) return;
      Promise.resolve().then(task).catch(function(){});
    }
    run();
    timer = setInterval(run, ms || 2000);
    return function(){ stopped = true; clearInterval(timer); };
  }

  window.ClassFlowCloud = {
    config: {defaultRoom: "ISAD", pollMs: 2000, mock: true},
    ready: function(){ return Promise.resolve(true); },
    getIdentity: function(){ return identity(); },
    setIdentity: function(role, r, nickname){
      var id = {role: role, room: trim(r) || "ISAD", nickname: trim(nickname) || "同学"};
      try {
        localStorage.setItem(ID_KEY, JSON.stringify(id));
      } catch(e){}
      return id;
    },
    clearIdentity: function(){ try { localStorage.removeItem(ID_KEY); } catch(e){} },
    sendDanmaku: sendDanmaku,
    fetchDanmaku: fetchDanmaku,
    hideDanmaku: hideDanmaku,
    publishQuestion: publishQuestion,
    fetchQuestions: fetchQuestions,
    withdrawQuestion: withdrawQuestion,
    submitAnswer: submitAnswer,
    fetchAnswers: fetchAnswers,
    fetchAllAnswers: fetchAllAnswers,
    fetchQuestionKeys: fetchQuestionKeys,
    fetchQuestionKey: fetchQuestionKey,
    getCheckinState: getCheckinState,
    openCheckin: openCheckin,
    closeCheckin: closeCheckin,
    submitCheckin: submitCheckin,
    fetchCheckins: fetchCheckins,
    markCheckin: markCheckin,
    getLanInfo: function(){ return Promise.resolve({port: 0, ips: [], urls: []}); },
    fetchRosterNames: fetchRosterNames,
    syncRoster: syncRoster,
    poll: poll
  };

  /* 故障注入与重置，供 A2 可靠性与测试用例使用 */
  window.CFMock = {
    reset: function(){ db = seed(); ctl.failRate = 0; ctl.failNext = 0; ctl.calls = 0; save(); },
    clear: function(){
      db = {seq: 17, classroom: (db && db.classroom) || {room: "ISAD", date: "", teacher: "丁老师（演示）", status: "open"}, danmaku: [], questions: [], answers: [], checkins: [], checkinState: {date: "", session: 1, active: false, openedAt: null, closedAt: null}};
      ctl.failRate = 0; ctl.failNext = 0; ctl.calls = 0; save();
    },
    setFailRate: function(p){ ctl.failRate = Math.max(0, Math.min(1, Number(p) || 0)); },
    failNext: function(n){ ctl.failNext = Math.max(0, parseInt(n, 10) || 0); },
    stats: function(){ return {calls: ctl.calls, failRate: ctl.failRate, failNext: ctl.failNext}; },
    db: function(){ return db; }
  };
})();
