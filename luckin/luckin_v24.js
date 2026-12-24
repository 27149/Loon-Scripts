/*************************************************************
 * 瑞幸咖啡 · 广告与弹窗接口拦截（v24）
 *
 * v24 改进（2026-12-25，基于 180 号 HAR 抓包根治掉登录）：
 *   1. 根因定位：v22/v23 的硬编码密文 EMPTY_CONTACTOR（664 字节）内嵌了
 *      2026-11-17 录制时的过期会话 uid（1bc8c705...），一旦在 POST
 *      menu/contactor/modules 返回给客户端，App 会立刻用过期 uid 覆盖当前
 *      有效 Cookie，导致后续接口被服务端拒绝（472 字节登录失效错误）而掉登录。
 *   2. 彻底移除 EMPTY_CONTACTOR，/<page>/contactor/modules 改用不含 uid 的
 *      EMPTY 密文（320 字节，与 /resource/m/sys/.../modules 同结构），
 *      既不创建弹窗容器，也不会污染客户端 uid。
 *   3. 升级会话安全阀：除检测 uid 长度骤降（>=100 → <100）外，新增检测
 *      uid 前 49 位 UUID+时间戳前缀突变，且窗口由 3 秒放宽至 10 秒。
 *   4. 保留 mkt.lkcoffee.com/webdialog 回源注入自动关闭作为兜底。
 *
 * 每个接口都可以单独开关：注释掉对应那行即可回退。
 *************************************************************/
(function () {
  // 取自 /resource/m/sys/visual/effect/modules 的空响应（320 字节，不含 uid，客户端可正常解密）
  var EMPTY = "-UBHkcAJ3OmMImYZUqpZFSq6F9XXNfjIELv4HZUdZRDaSi-pRBTbLeTL6IsJGh-oB_Rti0AhsF2j7SdHYvllbK2gLtxAEiipsx-uk-n4dBnZESZ7a6Nb0r9qTt0UeyBUdFj4LxqiaccdyK8PnN4FYb50_Lw47ZLrMTBaW_4DO5YDwVZ9p5fY_lQP6C90DSE2qgLl4DyZ7PgEHi08cS0yPI_ojG68kMA8LTqGO0wpVV4IAqVaxDjm4SZ4MUGqGz_MC1f_mHH1q8Num1bn0SamilxnA-5dBUI9F9ImNLQg9MhlGwk7g1BGwe395GIsNUWnm1w88FmEYJv-NeOksSAyWIULVm4504TvPsfrRp0ikJcehz8o9J9cEWTPU4tyAwvviF0GkP_irZ6Dc-eJrFVoensYiyt03QFg3b9Tchgxfzg=";

  var INTERCEPT = [
    // 开屏广告
    /^\/resource\/m\/sys\/app\/adposNew$/,

    // 视觉效果模块（首页弹窗素材）
    /^\/resource\/m\/sys\/visual\/effect\/modules$/,
  ];

  // ---------- 全页面弹窗源头：/<page>/contactor/modules（带安全阀，改用不含 uid 的 EMPTY） ----------
  var CONTACTOR_PATHS = [
    /^\/resource\/m\/sys\/[^/]+\/contactor\/modules$/,
  ];
  var contactorOff = "0";
  try { contactorOff = String($persistentStore.read("luckin_contactor_off") || "0"); } catch (e) {}

  // ---------- 下单弹窗：preRecommender（带安全阀） ----------
  var ORD_PATH = /^\/resource\/core\/v2\/product\/preRecommender$/;
  var ordOff = "0";
  try { ordOff = String($persistentStore.read("luckin_ord_off") || "0"); } catch (e) {}

  var url = ($request && $request.url) ? String($request.url) : "";
  var path = url.split("?")[0].replace(/^https?:\/\/[^/]+/, "");
  var method = ($request && $request.method) ? $request.method : "?";
  var host = url.replace(/^https?:\/\//, "").split("/")[0].toLowerCase();

  // ---------- 兜底：mkt.lkcoffee.com/webdialog 回源 + 注入自动关闭 ----------
  if (host === "mkt.lkcoffee.com" && path.indexOf("/webdialog") === 0) {
    var isEcho = false;
    try {
      var hh = ($request && $request.headers) ? $request.headers : {};
      for (var hk in hh) {
        if (Object.prototype.hasOwnProperty.call(hh, hk) && hk.toLowerCase() === "x-luckin-echo") { isEcho = true; break; }
      }
    } catch (e) {}
    if (isEcho) { $done({}); return; }

    var fallback = function () { $done({}); };

    try {
      $httpClient.get({ url: url, headers: { "X-Luckin-Echo": "1" } }, function (err, resp, body) {
        try {
          if (err || !body || resp.status !== 200) { console.log("[瑞幸] webdialog 回源失败，放行"); fallback(); return; }

          var CLOSER = "<script>(function(){" +
            "var n=0;function call(){" +
            "try{if(window.nativeSupportApp&&typeof window.nativeSupportApp.closeH5View==='function'){window.nativeSupportApp.closeH5View();}}catch(e){}" +
            "try{if(window.WebViewJavascriptBridge&&window.WebViewJavascriptBridge.callHandler){window.WebViewJavascriptBridge.callHandler('nativeSupportApp.closeH5View',{},function(){});}}catch(e){}" +
            "if(n++<300)setTimeout(call,50);}" +
            "call();" +
            "try{document.addEventListener('DOMContentLoaded',call);window.addEventListener('load',call);}catch(e){}" +
            "setTimeout(function(){try{document.documentElement.style.opacity='1';document.documentElement.style.visibility='visible';" +
            "document.body.style.opacity='1';document.body.style.visibility='visible';}catch(e){}},3000);" +
            "})();<\/script>";

          var out = String(body);
          var HEAD = "<style>html,body{opacity:0!important;visibility:hidden!important}</style>" + CLOSER;

          var hi = out.search(/<head[^>]*>/i);
          if (hi >= 0) {
            var hend = out.indexOf(">", hi) + 1;
            out = out.slice(0, hend) + HEAD + out.slice(hend);
          } else {
            out = HEAD + out;
          }

          console.log("[瑞幸] webdialog(兜底) 已回源并注入自动关闭（" + out.length + " 字节）");
          $done({
            response: {
              status: 200,
              headers: { "Content-Type": "text/html; charset=utf-8" },
              body: out
            }
          });
        } catch (e2) { fallback(); }
      });
      return;
    } catch (e3) { /* 落到下面正常流程 */ }
  }

  // 版本升级时重置安全阀与通知节流
  try {
    if (String($persistentStore.read("luckin_ver") || "") !== "24") {
      $persistentStore.write("0", "luckin_ord_off");
      $persistentStore.write("0", "luckin_contactor_off");
      $persistentStore.write("0", "luckin_ver_notified");
      $persistentStore.write("", "luckin_uid_prefix");
      $persistentStore.write("24", "luckin_ver");
      ordOff = "0";
      contactorOff = "0";
      console.log("[瑞幸] v24 首次运行：已重置安全阀");
    }
  } catch (e) {}

  var hit = false;
  var hitType = "";
  var responseBody = EMPTY;

  for (var i = 0; i < INTERCEPT.length; i++) {
    if (INTERCEPT[i].test(path)) {
      hit = true;
      hitType = "base";
      responseBody = EMPTY;
      break;
    }
  }

  if (!hit) {
    for (var j = 0; j < CONTACTOR_PATHS.length; j++) {
      if (CONTACTOR_PATHS[j].test(path)) {
        if (contactorOff !== "1") {
          hit = true;
          hitType = "contactor";
          responseBody = EMPTY;
        } else {
          console.log("[瑞幸] " + path + " → 触达弹窗拦截已被安全阀停用，放行");
        }
        break;
      }
    }
  }

  if (!hit && ORD_PATH.test(path)) {
    if (ordOff !== "1") {
      hit = true;
      hitType = "ord";
      responseBody = EMPTY;
    } else {
      console.log("[瑞幸] " + path + " → 下单拦截已被安全阀停用，放行");
    }
  }

  // ---------- 版本自证 ----------
  try {
    var KEY_V = "luckin_ver_notified";
    var lastV = parseInt($persistentStore.read(KEY_V) || "0", 10) || 0;
    var nowV = Date.now();
    if (nowV - lastV > 600000) {
      $persistentStore.write(String(nowV), KEY_V);
      var ordState = (ordOff === "1") ? "已停用" : "开启";
      var ctState = (contactorOff === "1") ? "已停用" : "开启";
      console.log("[瑞幸] ===== v24 生效 | 全页面源头弹窗拦截: " + ctState + " | 下单拦截: " + ordState + " =====");
      try {
        $notification.post("瑞幸去广告 v24", "全页面弹窗拦截: " + ctState + " | 下单拦截: " + ordState, "已移除旧 uid 密文，安全阀升级支持 uid 前缀突变检测");
      } catch (e) {}
    }
  } catch (e) {}

  // ---------- 会话变化自检（长度骤降 + 49位 UUID 前缀突变双检测） ----------
  try {
    var ck = "";
    var hs = ($request && $request.headers) ? $request.headers : {};
    for (var k in hs) {
      if (Object.prototype.hasOwnProperty.call(hs, k) && k.toLowerCase() === "cookie") { ck = String(hs[k]); break; }
    }
    var uidVal = "";
    var m = ck.match(/(?:^|;\s*)uid=([^;]*)/);
    if (m) uidVal = m[1];
    var uidLen = uidVal.length;
    var uidPrefix = (uidLen >= 49) ? uidVal.slice(0, 49) : "";

    var KEY_LEN = "luckin_uid_len";
    var KEY_PRE = "luckin_uid_prefix";
    var KEY_REC = "luckin_recent";
    var prevLen = parseInt($persistentStore.read(KEY_LEN) || "-1", 10);
    var prevPrefix = String($persistentStore.read(KEY_PRE) || "");
    var recent = [];
    try { recent = JSON.parse($persistentStore.read(KEY_REC) || "[]") || []; } catch (e) { recent = []; }
    if (!(recent instanceof Array)) recent = [];

    var lenDropped = (prevLen >= 100 && uidLen < 100);
    var prefixMutated = (prevLen >= 100 && uidLen >= 100 && prevPrefix.length === 49 && uidPrefix.length === 49 && prevPrefix !== uidPrefix);

    if (lenDropped || prefixMutated) {
      var lastHit = 0;
      var lastType = "";
      try { lastHit = parseInt($persistentStore.read("luckin_last_hit_ts") || "0", 10) || 0; } catch (e) {}
      try { lastType = String($persistentStore.read("luckin_last_hit_type") || ""); } catch (e) {}
      if (Date.now() - lastHit < 10000) {
        if (lastType === "contactor") {
          try { $persistentStore.write("1", "luckin_contactor_off"); } catch (e) {}
          console.log("[瑞幸] ⚠ 拦截后 10 秒内会话异常(" + (prefixMutated ? "uid前缀突变" : "uid长度骤降") + ")，已自动停用 contactor/modules 拦截");
        } else if (lastType === "ord") {
          try { $persistentStore.write("1", "luckin_ord_off"); } catch (e) {}
          console.log("[瑞幸] ⚠ 拦截后 10 秒内会话异常，已自动停用 preRecommender 拦截");
        } else {
          try { $persistentStore.write("1", "luckin_contactor_off"); } catch (e) {}
          try { $persistentStore.write("1", "luckin_ord_off"); } catch (e) {}
          console.log("[瑞幸] ⚠ 拦截后 10 秒内会话异常，已自动停用扩展拦截");
        }
      }
      var tail = recent.slice(-4).join(" ← ");
      var reason = prefixMutated ? ("uid前缀 " + prevPrefix.slice(0, 8) + " → " + uidPrefix.slice(0, 8)) : ("uid " + prevLen + " → " + uidLen);
      console.log("[瑞幸] ⚠ 会话变化 " + reason + " | 变化前: " + tail);
      try {
        $notification.post("瑞幸会话变化", reason, tail ? ("前几个请求: " + tail).slice(0, 180) : path);
      } catch (e) {}
    } else if (prevLen >= 0 && prevLen < 100 && uidLen >= 100) {
      // 重新登录 → 解除安全阀
      try { $persistentStore.write("0", "luckin_ord_off"); } catch (e) {}
      try { $persistentStore.write("0", "luckin_contactor_off"); } catch (e) {}
      console.log("[瑞幸] 已重新登录，安全阀已解除");
    }

    $persistentStore.write(String(uidLen), KEY_LEN);
    if (uidPrefix) $persistentStore.write(uidPrefix, KEY_PRE);
    recent.push((hit ? "[拦]" : "") + path);
    while (recent.length > 6) recent.shift();
    $persistentStore.write(JSON.stringify(recent), KEY_REC);
  } catch (e) { /* 自检失败不影响拦截 */ }

  if (hit) {
    try {
      $persistentStore.write(String(Date.now()), "luckin_last_hit_ts");
      $persistentStore.write(hitType, "luckin_last_hit_type");
    } catch (e) {}
    console.log("[瑞幸] " + method + " " + path + " → 空响应(" + hitType + ")");
    $done({
      response: {
        status: 200,
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body: responseBody
      }
    });
    return;
  }

  // 非目标接口：只记录，不改动
  console.log("[瑞幸] " + method + " " + path);
  $done({});
})();
