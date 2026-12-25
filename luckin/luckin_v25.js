/*************************************************************
 * 瑞幸咖啡 · 广告与弹窗接口拦截（v25）
 *
 * v25 彻底根治掉登录（2026-12-25，基于 180/182 号抓包）：
 *   1. 终极根因：瑞幸 capi.lkcoffee.com 的所有加密响应（包括 428B 空响应）
 *      均内嵌了服务端签发的 uid，客户端收到后会直接覆写本地 Cookie。
 *      任何硬编码的历史密文在重新登录换新 uid 后都会把当前会话覆写成过期
 *      uid 导致服务端踢下线。
 *   2. 零硬编码密文：彻底移除所有历史静态密文，新增轻量 http-response 仅
 *      监听 visual/effect/modules，自动学习并缓存“当前登录会话”自身的
 *      428 字节合法空密文，并与当前 49 位 uid 前缀严格绑定。
 *   3. 严格会话校验：拦截时仅当「缓存的 uid 前缀 === 当前请求的 uid 前缀」
 *      才返回该空密文；未登录或重登换新 uid 时绝不返回旧密文，自动放行
 *      并由 http-response 瞬间学习新会话密文。
 *   4. 优化安全阀：豁免 /resource/m/sys/base/ 等正常的 49 位定位接口，
 *      且要求非豁免接口连续 2 次掉 uid 才熔断，消除误停 contactor 拦截。
 *   5. 保留 mkt.lkcoffee.com/webdialog 回源注入自动关闭作为兜底。
 *************************************************************/
(function () {
  var SUCCESS_HEAD = "-UBHkcAJ3OmMImYZUqpZFSq6F9XXNfjIELv4HZUdZR";

  function extractUid(req) {
    var ck = "";
    try {
      var hs = (req && req.headers) ? req.headers : {};
      for (var k in hs) {
        if (Object.prototype.hasOwnProperty.call(hs, k) && k.toLowerCase() === "cookie") {
          ck = String(hs[k]);
          break;
        }
      }
    } catch (e) {}
    var val = "";
    var m = ck.match(/(?:^|;\s*)uid=([^;]*)/);
    if (m) val = m[1];
    var len = val.length;
    var prefix = (len >= 49) ? val.slice(0, 49) : "";
    return { val: val, len: len, prefix: prefix };
  }

  var url = ($request && $request.url) ? String($request.url) : "";
  var path = url.split("?")[0].replace(/^https?:\/\/[^/]+/, "");
  var method = ($request && $request.method) ? $request.method : "?";
  var host = url.replace(/^https?:\/\//, "").split("/")[0].toLowerCase();

  // ========== 模式 A：http-response 轻量学习当前会话的 428B 空密文 ==========
  if (typeof $response !== "undefined" && $response !== null) {
    try {
      var st = $response.status;
      var body = (typeof $response.body === "string") ? $response.body.trim() : "";
      var uResp = extractUid($request);
      if (st === 200 && body.length === 428 && body.indexOf(SUCCESS_HEAD) === 0 && uResp.len >= 100 && uResp.prefix.length === 49) {
        var prevLearnedUid = String($persistentStore.read("luckin_live_empty_uid") || "");
        $persistentStore.write(body, "luckin_live_empty");
        $persistentStore.write(uResp.prefix, "luckin_live_empty_uid");
        if (prevLearnedUid !== uResp.prefix) {
          console.log("[瑞幸] 已学习当前会话 428B 空密文 (uid前缀=" + uResp.prefix.slice(0, 8) + ")");
        }
      }
    } catch (e) {}
    $done({});
    return;
  }

  // ========== 模式 B：http-request 拦截 ==========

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

  // 版本升级时重置安全阀（保留已学习的同会话空密文）
  var contactorOff = "0";
  var ordOff = "0";
  try {
    if (String($persistentStore.read("luckin_ver") || "") !== "25") {
      $persistentStore.write("0", "luckin_ord_off");
      $persistentStore.write("0", "luckin_contactor_off");
      $persistentStore.write("0", "luckin_drop_streak");
      $persistentStore.write("0", "luckin_ver_notified");
      $persistentStore.write("25", "luckin_ver");
      console.log("[瑞幸] v25 首次运行：已重置安全阀");
    }
    contactorOff = String($persistentStore.read("luckin_contactor_off") || "0");
    ordOff = String($persistentStore.read("luckin_ord_off") || "0");
  } catch (e) {}

  var u = extractUid($request);
  var liveEmpty = "";
  var liveUid = "";
  try {
    liveEmpty = String($persistentStore.read("luckin_live_empty") || "");
    liveUid = String($persistentStore.read("luckin_live_empty_uid") || "");
  } catch (e) {}

  var hasFreshEmpty = (
    u.len >= 100 &&
    u.prefix.length === 49 &&
    liveEmpty.length === 428 &&
    liveEmpty.indexOf(SUCCESS_HEAD) === 0 &&
    liveUid === u.prefix
  );

  var INTERCEPT = [
    /^\/resource\/m\/sys\/app\/adposNew$/,
    /^\/resource\/m\/sys\/visual\/effect\/modules$/,
  ];
  var CONTACTOR_PATHS = [
    /^\/resource\/m\/sys\/[^/]+\/contactor\/modules$/,
  ];
  var ORD_PATH = /^\/resource\/core\/v2\/product\/preRecommender$/;

  var hit = false;
  var hitType = "";

  if (hasFreshEmpty) {
    for (var i = 0; i < INTERCEPT.length; i++) {
      if (INTERCEPT[i].test(path)) {
        hit = true;
        hitType = "base";
        break;
      }
    }
    if (!hit) {
      for (var j = 0; j < CONTACTOR_PATHS.length; j++) {
        if (CONTACTOR_PATHS[j].test(path)) {
          if (contactorOff !== "1") {
            hit = true;
            hitType = "contactor";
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
      } else {
        console.log("[瑞幸] " + path + " → 下单拦截已被安全阀停用，放行");
      }
    }
  } else if (u.len >= 100 && /^\/resource\/m\/sys\/(app\/adposNew|visual\/effect\/modules|[^/]+\/contactor\/modules)$/.test(path)) {
    console.log("[瑞幸] 当前会话(" + u.prefix.slice(0, 8) + ")尚未学习到专属 428B 空密文，放行等待学习: " + path);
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
      var cacheState = hasFreshEmpty ? "已就绪" : "待学习";
      console.log("[瑞幸] ===== v25 生效 | 空密文: " + cacheState + " | 弹窗拦截: " + ctState + " | 下单拦截: " + ordState + " =====");
    }
  } catch (e) {}

  // ---------- 会话变化自检（豁免 /resource/m/sys/base/ 定位接口，防误熔断） ----------
  try {
    var KEY_LEN = "luckin_uid_len";
    var KEY_PRE = "luckin_uid_prefix";
    var KEY_REC = "luckin_recent";
    var KEY_STREAK = "luckin_drop_streak";

    var prevLen = parseInt($persistentStore.read(KEY_LEN) || "-1", 10);
    var prevPrefix = String($persistentStore.read(KEY_PRE) || "");
    var streak = parseInt($persistentStore.read(KEY_STREAK) || "0", 10) || 0;
    var recent = [];
    try { recent = JSON.parse($persistentStore.read(KEY_REC) || "[]") || []; } catch (e) { recent = []; }
    if (!(recent instanceof Array)) recent = [];

    var isExempt = (path.indexOf("/resource/m/sys/base/") === 0);

    if (u.len >= 100) {
      streak = 0;
      $persistentStore.write("0", KEY_STREAK);
      // 检查是否出现意外的 uid 前缀突变（如被旧密文覆写）
      if (prevLen >= 100 && prevPrefix.length === 49 && u.prefix.length === 49 && prevPrefix !== u.prefix) {
        var lastHitM = parseInt($persistentStore.read("luckin_last_hit_ts") || "0", 10) || 0;
        var lastTypeM = String($persistentStore.read("luckin_last_hit_type") || "");
        if (Date.now() - lastHitM < 10000) {
          if (lastTypeM === "contactor") $persistentStore.write("1", "luckin_contactor_off");
          else if (lastTypeM === "ord") $persistentStore.write("1", "luckin_ord_off");
          console.log("[瑞幸] ⚠ 拦截后 uid 前缀突变 " + prevPrefix.slice(0, 8) + " → " + u.prefix.slice(0, 8) + "，已熔断 " + lastTypeM);
        }
      } else if (prevLen >= 0 && prevLen < 100) {
        // 重新登录 → 解除安全阀
        $persistentStore.write("0", "luckin_ord_off");
        $persistentStore.write("0", "luckin_contactor_off");
        console.log("[瑞幸] 已重新登录，安全阀已解除");
      }
      $persistentStore.write(String(u.len), KEY_LEN);
      if (u.prefix) $persistentStore.write(u.prefix, KEY_PRE);
    } else if (!isExempt) {
      streak += 1;
      $persistentStore.write(String(streak), KEY_STREAK);
      if (prevLen >= 100 && streak >= 2) {
        var lastHitD = parseInt($persistentStore.read("luckin_last_hit_ts") || "0", 10) || 0;
        var lastTypeD = String($persistentStore.read("luckin_last_hit_type") || "");
        if (Date.now() - lastHitD < 10000) {
          if (lastTypeD === "contactor") $persistentStore.write("1", "luckin_contactor_off");
          else if (lastTypeD === "ord") $persistentStore.write("1", "luckin_ord_off");
          else {
            $persistentStore.write("1", "luckin_contactor_off");
            $persistentStore.write("1", "luckin_ord_off");
          }
          console.log("[瑞幸] ⚠ 连续 2 次非豁免接口 uid 骤降，已熔断 " + lastTypeD);
        }
        $persistentStore.write(String(u.len), KEY_LEN);
      }
    }

    recent.push((hit ? "[拦]" : "") + path);
    while (recent.length > 6) recent.shift();
    $persistentStore.write(JSON.stringify(recent), KEY_REC);
  } catch (e) {}

  if (hit) {
    try {
      $persistentStore.write(String(Date.now()), "luckin_last_hit_ts");
      $persistentStore.write(hitType, "luckin_last_hit_type");
    } catch (e) {}
    console.log("[瑞幸] " + method + " " + path + " → 当前会话空密文(" + hitType + ")");
    $done({
      response: {
        status: 200,
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body: liveEmpty
      }
    });
    return;
  }

  $done({});
})();
