/* ===========================================================
   ClassFlow Cloud · 师生双向互动数据层
   依赖：vendor/workbuddy-cloud-sdk.global.js（本地内置，CDN 兜底）
   说明：云端 SDK 不提供实时订阅，采用 2 秒轮询实现秒级同步。
   身份：课堂号 + 昵称；教师需口令，仅用于 UI 角色区分。
   =========================================================== */
(function(){
  "use strict";

  /* publicConfig 来自云服务开通返回值，可直接随静态站点分发 */
  var CFG = {
    endpoint: "https://isad-classflow.app.workbuddy.host",
    oauthRelayBaseUrl: "https://www.workbuddy.cn/v2/as/genie-baas/oauth",
    publishableKey: "wbpk_toVO64kJ8hHUM8rxfKeMGi_DJbJQYTwlr8gceOzDv9EeggtRH553m6N",
    sdkLocal: "../vendor/workbuddy-cloud-sdk.global.js",
    sdkCdn: "https://cdn.jsdelivr.net/npm/@tencent-ai/workbuddy-cloud-sdk@dev/lib/index.global.js",
    defaultRoom: "ISAD",
    pollMs: 2000
  };

  var ID_KEY = "isad_classflow_live_identity_v1";
  var state = {
    client: null,
    readyPromise: null,
    identity: null
  };

  function loadScript(src){
    return new Promise(function(resolve, reject){
      var s = document.createElement("script");
      s.src = src;
      s.onload = function(){ resolve(true); };
      s.onerror = function(){ reject(new Error("加载失败：" + src)); };
      document.head.appendChild(s);
    });
  }
  function ensureClient(){
    if(state.client) return Promise.resolve(state.client);
    if(state.readyPromise) return state.readyPromise;
    state.readyPromise = (window.WorkBuddyCloud
        ? Promise.resolve(true)
        : loadScript(CFG.sdkLocal).catch(function(){ return loadScript(CFG.sdkCdn); })
      ).then(function(){
        if(!window.WorkBuddyCloud || typeof window.WorkBuddyCloud.createWorkBuddyCloud !== "function"){
          throw new Error("云端 SDK 未就绪");
        }
        state.client = window.WorkBuddyCloud.createWorkBuddyCloud({
          endpoint: CFG.endpoint,
          oauthRelayBaseUrl: CFG.oauthRelayBaseUrl,
          publishableKey: CFG.publishableKey
        });
        return state.client;
      }).catch(function(e){
        state.readyPromise = null;
        throw e;
      });
    return state.readyPromise;
  }

  function unwrap(res){
    if(res && res.error) throw new Error(res.error.message || "云端请求失败");
    return (res && res.data) || [];
  }
  function trim(v){ return String(v == null ? "" : v).trim(); }
  function roomOf(){ return (state.identity && state.identity.room) || CFG.defaultRoom; }

  function loadIdentity(){
    try {
      var raw = localStorage.getItem(ID_KEY);
      var obj = raw ? JSON.parse(raw) : null;
      return obj && obj.role && obj.nickname ? obj : null;
    } catch(e){ return null; }
  }
  function setIdentity(role, room, nickname){
    state.identity = {role: role, room: trim(room) || CFG.defaultRoom, nickname: trim(nickname) || "同学"};
    try { localStorage.setItem(ID_KEY, JSON.stringify(state.identity)); } catch(e){}
    return state.identity;
  }
  function clearIdentity(){
    state.identity = null;
    try { localStorage.removeItem(ID_KEY); } catch(e){}
  }

  /* ---------------- 弹幕 ---------------- */
  function sendDanmaku(text){
    var id = state.identity;
    if(!id) return Promise.reject(new Error("请先进入课堂"));
    var content = trim(text).slice(0, 200);
    if(!content) return Promise.reject(new Error("弹幕内容不能为空"));
    return ensureClient().then(function(c){
      return c.database.from("cf_danmaku").insert({
        room: id.room, content: content, nickname: id.nickname, visible: true
      }).select("id, content, nickname, created_at");
    }).then(unwrap);
  }
  function fetchDanmaku(sinceId, limit){
    var n = parseInt(sinceId, 10) || 0;
    return ensureClient().then(function(c){
      var q = c.database.from("cf_danmaku")
        .select("id, room, content, nickname, visible, created_at")
        .eq("room", roomOf())
        .gt("id", n)
        .order("id", {ascending:true})
        .limit(Math.min(parseInt(limit, 10) || 50, 100));
      return q;
    }).then(unwrap);
  }
  function hideDanmaku(id){
    if(!state.identity || state.identity.role !== "teacher") return Promise.reject(new Error("仅教师可隐藏弹幕"));
    return ensureClient().then(function(c){
      return c.database.from("cf_danmaku").update({visible:false}).eq("id", id).select("id, visible");
    }).then(unwrap);
  }

  /* ---------------- 题目 ---------------- */
  function publishQuestion(q){
    if(!state.identity || state.identity.role !== "teacher") return Promise.reject(new Error("仅教师可发布题目"));
    /* 题干可含内嵌图片（dataURL），放宽到 40 万字符；纯文本题目仍按 500 字以内使用 */
    var stem = trim(q.stem).slice(0, 400000);
    if(!stem) return Promise.reject(new Error("题干不能为空"));
    var payload = {
      room: roomOf(),
      stem: stem,
      options: JSON.stringify((q.options || []).map(function(o){ return trim(o).slice(0, 120); }).filter(Boolean)),
      answer_index: (q.answer_index === -1 || q.answer_index === null || q.answer_index === undefined) ? -1 : (parseInt(q.answer_index, 10) >= 0 ? parseInt(q.answer_index, 10) : 0),
      explanation: trim(q.explanation || "").slice(0, 500),
      published: true,
      updated_at: new Date().toISOString()
    };
    return ensureClient().then(function(c){
      return c.database.from("cf_questions").insert(payload).select("id, stem, options, published, created_at");
    }).then(unwrap);
  }
  function fetchQuestions(sinceId){
    var n = parseInt(sinceId, 10) || 0;
    return ensureClient().then(function(c){
      return c.database.from("cf_questions")
        .select("id, room, stem, options, published, created_at")
        .eq("room", roomOf())
        .eq("published", true)
        .gt("id", n)
        .order("id", {ascending:true})
        .limit(100);
    }).then(unwrap);
  }
  function withdrawQuestion(id){
    if(!state.identity || state.identity.role !== "teacher") return Promise.reject(new Error("仅教师可撤回题目"));
    return ensureClient().then(function(c){
      return c.database.from("cf_questions").update({published:false, updated_at:new Date().toISOString()}).eq("id", id).select("id, published");
    }).then(unwrap);
  }

  /* ---------------- 答卷 ---------------- */
  function submitAnswer(questionId, choice){
    if(!state.identity) return Promise.reject(new Error("请先进入课堂"));
    var qid = parseInt(questionId, 10);
    if(!qid) return Promise.reject(new Error("作答无效"));
    var isText = typeof choice === "string";
    var idx = isText ? null : parseInt(choice, 10);
    if(!isText && !(idx >= 0 && idx < 4)) return Promise.reject(new Error("作答无效"));
    var payload = {
      question_id: qid, room: roomOf(), display_name: state.identity.nickname, choice: idx
    };
    if(isText) payload.text = trim(choice).slice(0, 1000); /* 主观题文本答案（云端表需含 text 列） */
    return ensureClient().then(function(c){
      return c.database.from("cf_answers").insert(payload).select("id, question_id, choice, created_at");
    }).then(unwrap);
  }
  function fetchAnswers(questionId){
    return ensureClient().then(function(c){
      return c.database.from("cf_answers")
        .select("id, question_id, display_name, choice, created_at")
        .eq("room", roomOf())
        .eq("question_id", parseInt(questionId, 10))
        .order("id", {ascending:true})
        .limit(500);
    }).then(unwrap);
  }

  /* 教师专用：读取正确答案。
     学生端对 answer_index 为列级 REVOKE（云端返回 42501），因此答案只能由教师端取；
     注意：此处的前端角色判断只是体验层区分，不构成鉴权，真正的隔离由云端列级权限保证。 */
  function fetchQuestionKey(questionId){
    if(!state.identity || state.identity.role !== "teacher"){
      return Promise.reject(new Error("仅教师可读取正确答案"));
    }
    var qid = parseInt(questionId, 10);
    if(!qid) return Promise.reject(new Error("题目编号无效"));
    return ensureClient().then(function(c){
      return c.database.from("cf_questions")
        .select("id, answer_index, explanation")
        .eq("id", qid)
        .limit(1);
    }).then(unwrap).then(function(rows){
      return (rows && rows[0]) || null;
    });
  }

  /* 教师专用：一次取回本课堂全部题目答案键，供「全员总览」批量计算，避免按题循环请求 */
  function fetchQuestionKeys(){
    if(!state.identity || state.identity.role !== "teacher"){
      return Promise.reject(new Error("仅教师可读取正确答案"));
    }
    return ensureClient().then(function(c){
      return c.database.from("cf_questions")
        .select("id, answer_index")
        .eq("room", roomOf())
        .order("id", {ascending:true})
        .limit(500);
    }).then(unwrap);
  }
  /* 教师专用：一次取回本课堂全部作答 */
  function fetchAllAnswers(){
    if(!state.identity || state.identity.role !== "teacher"){
      return Promise.reject(new Error("仅教师可读取全部作答"));
    }
    return ensureClient().then(function(c){
      return c.database.from("cf_answers")
        .select("id, question_id, display_name, choice, created_at")
        .eq("room", roomOf())
        .order("id", {ascending:true})
        .limit(2000);
    }).then(unwrap);
  }

  /* ---------------- 课堂签到 ----------------
     真实云端需两张表：cf_checkins(id, room, date, session, nickname, status, created_at) 与
     cf_checkin_state(room, date, session, active, opened_at, closed_at)；
     session 为当天第几次签到（每次「发起签到」开启新场次，旧场次状态不继承）。演示与验证统一走 mock。 */
  function todayStr(){
    var d = new Date();
    var p = function(n){ return (n < 10 ? "0" : "") + n; };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }
  function getCheckinState(){
    var d = todayStr();
    return ensureClient().then(function(c){
      return c.database.from("cf_checkin_state")
        .select("room, date, session, active, opened_at, closed_at")
        .eq("room", roomOf()).eq("date", d).limit(1);
    }).then(unwrap).then(function(rows){
      var r = (rows && rows[0]) || null;
      return {room: roomOf(), date: d, session: r ? (parseInt(r.session, 10) || 1) : 1,
        active: !!(r && r.active === true),
        openedAt: r ? (r.opened_at || null) : null, closedAt: r ? (r.closed_at || null) : null};
    });
  }
  function openCheckin(){
    if(!state.identity || state.identity.role !== "teacher") return Promise.reject(new Error("仅教师可发起签到"));
    var d = todayStr(), t = new Date().toISOString();
    return ensureClient().then(function(c){
      return c.database.from("cf_checkin_state")
        .select("room, date, session, active, opened_at")
        .eq("room", roomOf()).eq("date", d).limit(1);
    }).then(unwrap).then(function(rows){
      var r = (rows && rows[0]) || null;
      if(r && r.active === true){
        return [{room: roomOf(), date: d, session: parseInt(r.session, 10) || 1, active: true, openedAt: r.opened_at || null}];
      }
      var next = r ? ((parseInt(r.session, 10) || 0) + 1) : 1;
      return ensureClient().then(function(c){
        return c.database.from("cf_checkin_state")
          .upsert({room: roomOf(), date: d, session: next, active: true, opened_at: t, closed_at: null}, {onConflict: "room,date"})
          .select("room, date, session, active, opened_at");
      }).then(unwrap);
    }).then(function(r){ return (r && r[0]) || r; });
  }
  function closeCheckin(){
    if(!state.identity || state.identity.role !== "teacher") return Promise.reject(new Error("仅教师可结束签到"));
    var d = todayStr(), t = new Date().toISOString();
    return getCheckinState().then(function(st){
      return ensureClient().then(function(c){
        return c.database.from("cf_checkin_state")
          .upsert({room: roomOf(), date: d, session: st.session || 1, active: false, closed_at: t}, {onConflict: "room,date"})
          .select("room, date, session, active, closed_at");
      }).then(unwrap);
    }).then(function(r){ return (r && r[0]) || r; });
  }
  function submitCheckin(){
    if(!state.identity) return Promise.reject(new Error("请先进入课堂"));
    if(state.identity.role === "teacher") return Promise.reject(new Error("教师身份无需签到"));
    var d = todayStr(), nm = trim(state.identity.nickname);
    return getCheckinState().then(function(st){
      if(!st.active) throw new Error("签到未开始或已结束");
      var sess = st.session || 1;
      return ensureClient().then(function(c){
        return c.database.from("cf_checkins")
          .select("id").eq("room", roomOf()).eq("date", d).eq("session", sess).eq("nickname", nm).limit(1);
      }).then(unwrap).then(function(rows){
        if(rows && rows.length) throw new Error("本次签到已签到，无需重复签到");
        return ensureClient().then(function(c){
          return c.database.from("cf_checkins")
            .insert({room: roomOf(), date: d, session: sess, nickname: nm, status: "signed"})
            .select("id, room, date, session, nickname, status, created_at");
        }).then(unwrap).then(function(r){ return (r && r[0]) || r; });
      });
    });
  }
  function fetchCheckins(dateStr, sessionNo){
    var d = trim(dateStr) || todayStr();
    var sess = (sessionNo === undefined || sessionNo === null || sessionNo === "") ? null : (parseInt(sessionNo, 10) || 1);
    return ensureClient().then(function(c){
      var q = c.database.from("cf_checkins")
        .select("id, room, date, session, nickname, status, manual, created_at")
        .eq("room", roomOf()).eq("date", d);
      if(sess !== null) q = q.eq("session", sess);
      return q.order("id", {ascending: true}).limit(1000);
    }).then(unwrap);
  }

  /* 教师补签 / 撤销（补签记录 manual:true） */
  function markCheckin(nickname, present){
    if(!state.identity || state.identity.role !== "teacher") return Promise.reject(new Error("仅教师可补签或撤销"));
    var d = todayStr(), nm = trim(nickname);
    if(!nm) return Promise.reject(new Error("姓名不能为空"));
    return getCheckinState().then(function(st){
      if(st.date !== d) throw new Error("今日尚未发起签到");
      var sess = st.session || 1;
      return ensureClient().then(function(c){
        if(present === false){
          return c.database.from("cf_checkins").delete()
            .eq("room", roomOf()).eq("date", d).eq("session", sess).eq("nickname", nm);
        }
        return c.database.from("cf_checkins")
          .select("id").eq("room", roomOf()).eq("date", d).eq("session", sess).eq("nickname", nm).limit(1)
          .then(unwrap).then(function(rows){
            if(rows && rows.length) return rows;
            return c.database.from("cf_checkins")
              .insert({room: roomOf(), date: d, session: sess, nickname: nm, status: "signed", manual: true})
              .select("id");
          }).then(unwrap);
      }).then(function(){ return {ok: true, nickname: nm, present: present !== false}; });
    });
  }

  /* ---------------- 轮询调度 ---------------- */
  function poll(task, ms){
    var timer = null, stopped = false;
    function run(){
      if(stopped) return;
      Promise.resolve().then(task).catch(function(){});
    }
    run();
    timer = setInterval(run, ms || CFG.pollMs);
    return function(){ stopped = true; clearInterval(timer); };
  }

  state.identity = loadIdentity();

  window.ClassFlowCloud = {
    config: CFG,
    ready: ensureClient,
    getIdentity: function(){ return state.identity; },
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
    getCheckinState: getCheckinState,
    openCheckin: openCheckin,
    closeCheckin: closeCheckin,
    submitCheckin: submitCheckin,
    fetchCheckins: fetchCheckins,
    markCheckin: markCheckin,
    poll: poll
  };
})();
