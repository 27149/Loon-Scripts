/*************************************************************
 * 瑞幸咖啡 · 广告与弹窗接口拦截（v23）
 *
 * v23 改进（2026-12-10，基于 171 号 HAR 抓包）：
 *   1. 将触达弹窗源头拦截从 homePage/menu 扩展为全页面通配：
 *        - /^\/resource\/m\/sys\/[^/]+\/contactor\/modules$/
 *      新增覆盖订单详情/取餐码页（orderDetail/contactor/modules）等所有触达弹窗，
 *      返回该接口自身真实的 664 字节无弹窗密文（EMPTY_CONTACTOR，
 *      与 homePage/menu/orderDetail 前 3 个加密块完全一致，含 loginState=1），
 *      App 根本不会创建 WebView 弹窗容器，彻底消除“一闪而过”。
 *   2. 保留 contactor/modules 独立会话安全阀（uid_len 3 秒自检），
 *      一旦检测到拦截后会话异常自动停用并通知，防掉登录。
 *   3. 保留 mkt.lkcoffee.com/webdialog 回源注入关闭作为兜底。
 *
 * 每个接口都可以单独开关：注释掉对应那行即可回退。
 *************************************************************/
(function () {
  // 取自 /resource/m/sys/visual/effect/modules 的空响应（客户端可正常解密）
  var EMPTY = "-UBHkcAJ3OmMImYZUqpZFSq6F9XXNfjIELv4HZUdZRDaSi-pRBTbLeTL6IsJGh-oB_Rti0AhsF2j7SdHYvllbK2gLtxAEiipsx-uk-n4dBnZESZ7a6Nb0r9qTt0UeyBUdFj4LxqiaccdyK8PnN4FYb50_Lw47ZLrMTBaW_4DO5YDwVZ9p5fY_lQP6C90DSE2qgLl4DyZ7PgEHi08cS0yPI_ojG68kMA8LTqGO0wpVV4IAqVaxDjm4SZ4MUGqGz_MC1f_mHH1q8Num1bn0SamilxnA-5dBUI9F9ImNLQg9MhlGwk7g1BGwe395GIsNUWnm1w88FmEYJv-NeOksSAyWIULVm4504TvPsfrRp0ikJcehz8o9J9cEWTPU4tyAwvviF0GkP_irZ6Dc-eJrFVoensYiyt03QFg3b9Tchgxfzg=";

  // 取自 154 号抓包 /resource/m/sys/menu/contactor/modules 无弹窗响应（664 字节合法密文）
  // 与 homePage/menu/orderDetail 的 contactor/modules 顶层结构完全一致
  var EMPTY_CONTACTOR = "-UBHkcAJ3OmMImYZUqpZFSq6F9XXNfjIELv4HZUdZRCrrCpmFqLMHT2HKRGMhDUE4AJ3VHUGifchFUw0X0fIDtnVqqMG0gcteNnxsKpGX4y92TC9wUVXT6kOsoWbKoPI2W_ct66sk1NrVkoEysyLdmRThPSDl7lksG1j1AAGgp5PdHP3FuVpv2ljGzQF0rMCG674nde0E6cIhIqKoa7i2GD3ugzvnoTFFgkGYwaZ0y-RlX8PmQzGHqVPaXNSRIl8ZkGXVbmVoWJOrGInfMVshgiLJy9lQtFtR8doECs7rU4H9G2LQCGwXaPtJ0di-WVsraAu3EASKKmzH66T6fh0GdkRJntro1vSv2pO3RR7IFR0WPgvGqJpxx3Irw-c3gVhTD1XYRpiChnLWTg0De7Cw1jiTm_fp-SByebSqnqpFdVVCXnRiZ0RtFCDHp-pMUps8euM3e3iTCZXSv5wfxGcXAgCpVrEOObhJngxQaobP8wBsBqqdMD2IVejqaYUwoOxMLddtabK9GKQR-18jEGZ9GUbCTuDUEbB7f3kYiw1RaebXDzwWYRgm_4146SxIDJYhQtWbjnThO8-x-tGnSKQlx6HPyj0n1wRZM9Ti3IDC-8lYRlUiIKytMaGvDFNSPzWWLJSwtkqZ2iDT72gE4BRhA==";

  var INTERCEPT = [
    // 开屏广告。129 号抓包：被伪造 3 次，全程 uid 稳定在 123，安全
    /^\/resource\/m\/sys\/app\/adposNew$/,

    // 视觉效果模块（首页弹窗素材）。129 号抓包：被伪造 14 次，全程 uid 稳定在 123，安全
    /^\/resource\/m\/sys\/visual\/effect\/modules$/,
  ];

  // ---------- 全页面弹窗源头：/*/contactor/modules（带安全阀） ----------
  // 154/171 号抓包：homePage / menu / orderDetail 等页面的弹窗均由
  // /resource/m/sys/<page>/contactor/modules 驱动；返回 EMPTY_CONTACTOR 从源头掐断。
  var CONTACTOR_PATHS = [
    /^\/resource\/m\/sys\/[^/]+\/contactor\/modules$/,
  ];
  var contactorOff = "0";
  try { contactorOff = String($persistentStore.read("luckin_contactor_off") || "0"); } catch (e) {}

  // ---------- 下单弹窗：preRecommender（带安全阀） ----------
  // 132 号抓包：下单页那一簇里只有 preRecommender 是 19KB 的推荐数据。
  var ORD_PATH = /^\/resource\/core\/v2\/product\/preRecommender$/;
  var ordOff = "0";
  try { ordOff = String($persistentStore.read("luckin_ord_off") || "0"); } catch (e) {}

  var url = ($request && $request.url) ? String($request.url) : "";
  var path = url.split("?")[0].replace(/^https?:\/\/[^/]+/, "");
  var method = ($request && $request.method) ? $request.method : "?";
  var host = url.replace(/^https?:\/\//, "").split("/")[0].toLowerCase();

  // ---------- 兜底：mkt.lkcoffee.com/webdialog 回源 + 注入自动关闭 ----------
  // 正常情况下源头 contactor/modules 拦截后不会再触发 webdialog；
  // 保留此分支防止其他未覆盖入口调起 webdialog 时出现无法关闭的蒙层。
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

  // 版本升级时重置安全阀与通知节流（确保更新到 v23 后立刻生效并弹一次版本自证通知）
  try {
    if (String($persistentStore.read("luckin_ver") || "") !== "23") {
      $persistentStore.write("0", "luckin_ord_off");
      $persistentStore.write("0", "luckin_contactor_off");
      $persistentStore.write("0", "luckin_ver_notified");
      $persistentStore.write("23", "luckin_ver");
      ordOff = "0";
      contactorOff = "0";
      console.log("[瑞幸] v23 首次运行：已重置安全阀");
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
          responseBody = EMPTY_CONTACTOR;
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
      console.log("[瑞幸] ===== v23 生效 | 全页面源头弹窗拦截: " + ctState + " | 下单拦截: " + ordState + " =====");
      try {
        $notification.post("瑞幸去广告 v23", "全页面弹窗拦截: " + ctState + " | 下单拦截: " + ordState, "已通配拦截 /*/contactor/modules（含订单详情页）");
      } catch (e) {}
    }
  } catch (e) {}

  // ---------- 会话变化自检 ----------
  // HAR 实测：登录态体现在 cookie 的 uid 字段长度上
  //   len=123 → 已登录；len=49 / 0 → 未登录或会话被清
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

    var KEY_LEN = "luckin_uid_len";
    var KEY_REC = "luckin_recent";
    var prevLen = parseInt($persistentStore.read(KEY_LEN) || "-1", 10);
    var recent = [];
    try { recent = JSON.parse($persistentStore.read(KEY_REC) || "[]") || []; } catch (e) { recent = []; }
    if (!(recent instanceof Array)) recent = [];

    if (prevLen >= 0 && prevLen !== uidLen) {
      // 安全阀：只有「拦截之后 3 秒内」会话被清，才认定是拦截导致
      if (prevLen >= 100 && uidLen < 100) {
        var lastHit = 0;
        var lastType = "";
        try { lastHit = parseInt($persistentStore.read("luckin_last_hit_ts") || "0", 10) || 0; } catch (e) {}
        try { lastType = String($persistentStore.read("luckin_last_hit_type") || ""); } catch (e) {}
        if (Date.now() - lastHit < 3000) {
          if (lastType === "contactor") {
            try { $persistentStore.write("1", "luckin_contactor_off"); } catch (e) {}
            console.log("[瑞幸] ⚠ 拦截后 3 秒内会话被清，已自动停用 contactor/modules 拦截");
          } else if (lastType === "ord") {
            try { $persistentStore.write("1", "luckin_ord_off"); } catch (e) {}
            console.log("[瑞幸] ⚠ 拦截后 3 秒内会话被清，已自动停用 preRecommender 拦截");
          } else {
            try { $persistentStore.write("1", "luckin_contactor_off"); } catch (e) {}
            try { $persistentStore.write("1", "luckin_ord_off"); } catch (e) {}
            console.log("[瑞幸] ⚠ 拦截后 3 秒内会话被清，已自动停用扩展拦截");
          }
        } else {
          console.log("[瑞幸] 会话变化（非拦截导致），安全阀不触发");
        }
      }
      // 重新登录 → 解除安全阀
      if (prevLen < 100 && uidLen >= 100) {
        try { $persistentStore.write("0", "luckin_ord_off"); } catch (e) {}
        try { $persistentStore.write("0", "luckin_contactor_off"); } catch (e) {}
        console.log("[瑞幸] 已重新登录，安全阀已解除");
      }
      var tail = recent.slice(-4).join(" ← ");
      console.log("[瑞幸] ⚠ 会话变化 uid_len " + prevLen + " → " + uidLen + " | 变化前: " + tail);
      try {
        $notification.post("瑞幸会话变化", "uid " + prevLen + " → " + uidLen,
          tail ? ("前几个请求: " + tail).slice(0, 180) : path);
      } catch (e) {}
    }

    $persistentStore.write(String(uidLen), KEY_LEN);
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
