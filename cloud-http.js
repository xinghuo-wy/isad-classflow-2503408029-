/* ===========================================================
   ClassFlow Cloud · 局域网服务器适配层（替代 mock/cloud-mock.js）
   由 server/classroom-server.js 在 /demo.html 中注入；接口与 ClassFlowCloud 完全一致。
   身份仍存本机 localStorage（与 mock 相同的键）；教师类操作通过 X-CF-Role 头标记，
   仅作课堂内角色区分，不能防止有意伪造（LAN 课堂场景）。
   =========================================================== */
(function(){
  "use strict";

  var ID_KEY = "cf_mock_identity_v1";
  var ctl = {calls: 0};
  /* 接口基址：按 cloud-http.js 自身所在目录计算（根目录部署时为站点根），
     使教材页等子目录页面（如 /html教材/index.html）也能正确请求 /api/*。 */
  var API_BASE = (function(){
    try {
      var s = document.currentScript;
      if(!s){ var all = document.getElementsByTagName("script"); s = all[all.length - 1]; }
      var src = (s && s.src) || "";
      if(src) return src.replace(/[?#].*$/, "").replace(/[^/]*$/, "");
    } catch(e){}
    return "";
  })();

  function trim(v){ return String(v == null ? "" : v).trim(); }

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
  function setIdentity(role, r, nickname){
    var id = {role: role, room: trim(r) || "ISAD", nickname: trim(nickname) || "同学"};
    try {
      localStorage.setItem(ID_KEY, JSON.stringify(id));
    } catch(e){}
    return id;
  }
  function clearIdentity(){ try { localStorage.removeItem(ID_KEY); } catch(e){} }

  function handle(res){
    return res.json().catch(function(){ return {ok: false, error: "HTTP " + res.status}; }).then(function(j){
      if(!res.ok || !j || !j.ok) throw new Error((j && j.error) || ("请求失败：HTTP " + res.status));
      return j.data;
    });
  }
  function api(method, path, body){
    ctl.calls++;
    var headers = {};
    var id = identity();
    if(id && id.role) headers["X-CF-Role"] = id.role;
    var opt = {method: method, headers: headers, cache: "no-store"};
    if(body !== undefined && body !== null && method !== "GET"){
      headers["Content-Type"] = "application/json";
      opt.body = JSON.stringify(body);
    }
    return fetch(API_BASE + "api" + path, opt).catch(function(){
      throw new Error("无法连接课堂服务器（请确认教师机服务已启动且在同一网络）");
    }).then(handle);
  }
  function requireTeacher(msg){
    var id = identity();
    if(!id || id.role !== "teacher") return Promise.reject(new Error(msg));
    return null;
  }

  /* ---------------- 弹幕 ---------------- */
  function sendDanmaku(text){
    var id = identity();
    if(!id) return Promise.reject(new Error("请先进入课堂"));
    var content = trim(text).slice(0, 200);
    if(!content) return Promise.reject(new Error("弹幕内容不能为空"));
    return api("POST", "/danmaku", {content: content, nickname: id.nickname});
  }
  function fetchDanmaku(sinceId, limit){
    var n = parseInt(sinceId, 10) || 0;
    var lim = Math.min(parseInt(limit, 10) || 50, 100);
    return api("GET", "/danmaku?since=" + n + "&limit=" + lim);
  }
  function hideDanmaku(id){
    var no = requireTeacher("仅教师可隐藏弹幕");
    if(no) return no;
    return api("POST", "/danmaku/hide", {id: id});
  }

  /* ---------------- 题目 ---------------- */
  function publishQuestion(q){
    var no = requireTeacher("仅教师可发布题目");
    if(no) return no;
    if(!trim(q && q.stem)) return Promise.reject(new Error("题干不能为空"));
    return api("POST", "/questions", {
      stem: q.stem, options: q.options || [], answer_index: q.answer_index,
      answer_indexes: q.answer_indexes || [], multi: !!q.multi, explanation: q.explanation || ""
    });
  }
  function fetchQuestions(sinceId){
    var n = parseInt(sinceId, 10) || 0;
    return api("GET", "/questions?since=" + n);
  }
  function withdrawQuestion(id){
    var no = requireTeacher("仅教师可撤回题目");
    if(no) return no;
    return api("POST", "/questions/withdraw", {id: id});
  }
  function fetchQuestionKeys(){
    var no = requireTeacher("仅教师可读取正确答案");
    if(no) return no;
    return api("GET", "/questions/keys");
  }
  function fetchQuestionKey(questionId){
    return fetchQuestionKeys().then(function(rows){
      var q = (rows || []).filter(function(x){ return String(x.id) === String(questionId); })[0];
      if(!q) throw new Error("题目不存在");
      return q;
    });
  }

  /* ---------------- 答卷 ---------------- */
  function submitAnswer(questionId, choice){
    var id = identity();
    if(!id) return Promise.reject(new Error("请先进入课堂"));
    return api("POST", "/answers", {question_id: questionId, display_name: id.nickname, choice: choice});
  }
  function fetchAnswers(questionId){
    return api("GET", "/answers?question_id=" + encodeURIComponent(questionId));
  }
  function fetchAllAnswers(){
    var no = requireTeacher("仅教师可读取全部作答");
    if(no) return no;
    return api("GET", "/answers/all");
  }

  /* ---------------- 课堂签到 ---------------- */
  function getCheckinState(){ return api("GET", "/checkin/state"); }
  function openCheckin(){
    var no = requireTeacher("仅教师可发起签到");
    if(no) return no;
    return api("POST", "/checkin/open", {});
  }
  function closeCheckin(){
    var no = requireTeacher("仅教师可结束签到");
    if(no) return no;
    return api("POST", "/checkin/close", {});
  }
  function submitCheckin(){
    var id = identity();
    if(!id) return Promise.reject(new Error("请先进入课堂"));
    if(id.role === "teacher") return Promise.reject(new Error("教师身份无需签到"));
    return api("POST", "/checkin/submit", {nickname: id.nickname});
  }
  function fetchCheckins(dateStr, sessionNo){
    var q = "";
    if(dateStr) q += "&date=" + encodeURIComponent(dateStr);
    if(sessionNo !== undefined && sessionNo !== null && sessionNo !== "") q += "&session=" + encodeURIComponent(sessionNo);
    return api("GET", "/checkin/records?" + q.replace(/^&/, ""));
  }
  function markCheckin(nickname, present){
    var no = requireTeacher("仅教师可补签或撤销");
    if(no) return no;
    return api("POST", "/checkin/mark", {nickname: nickname, present: present !== false});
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

  /* ---------------- 名单（学生端进入校验） ---------------- */
  function fetchRosterNames(){
    return api("GET", "/roster").then(function(d){
      d = d || {};
      return {names: Array.isArray(d.names) ? d.names : [], updated_at: d.updated_at || ""};
    });
  }
  function syncRoster(names){
    var no = requireTeacher("仅教师可同步名单");
    if(no) return no;
    return api("POST", "/roster", {names: Array.isArray(names) ? names : []});
  }

  /* 局域网信息：首页「学生访问地址」用，返回 {port, ips, urls} */
  function getLanInfo(){
    return api("GET", "/lan").catch(function(){
      return {port: 0, ips: [], urls: []};
    });
  }

  window.ClassFlowCloud = {
    config: {defaultRoom: "ISAD", pollMs: 2000, mock: false, http: true},
    ready: function(){ return Promise.resolve(true); },
    getIdentity: identity,
    setIdentity: setIdentity,
    clearIdentity: clearIdentity,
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
    getLanInfo: getLanInfo,
    fetchRosterNames: fetchRosterNames,
    syncRoster: syncRoster,
    poll: poll
  };

  /* 兼容 demo.html 的统计/清理按钮：服务器模式下列表来自服务端，清理走 /api/admin/clear */
  window.CFMock = {
    reset: function(){ return api("POST", "/admin/clear", {}).then(function(){ return true; }); },
    clear: function(){ return api("POST", "/admin/clear", {}).then(function(){ return true; }); },
    setFailRate: function(){},
    failNext: function(){},
    stats: function(){ return {calls: ctl.calls, failRate: 0, failNext: 0, server: true}; },
    db: function(){ return null; }
  };
})();
