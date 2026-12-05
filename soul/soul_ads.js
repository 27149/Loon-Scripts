/**
 * Soul 去广告精简版（单文件）
 * 1. 开屏广告 + 信息流广告（含第三方 SDK 竞价 biddings）：http-request 拦截 ssp.soulapp.cn/api/q 秒回空广告
 * 2. 关注页顶部「猜你喜欢」联系人：http-request 直接秒回空的 post/relationUser/chatRooms 与 v2/rec/user，
 *    避免 http-response 解压 gzip / HTTP2 响应体时在非抓包模式下失效；v5/post/focused 保留 http-response 兜底
 * 3. 私聊打招呼/送花弹窗（「狠心错过」）：api-chat.soulapp.cn/chat/limitInfo 置 data.limit = false
 */

(function () {
  var url = ($request && $request.url) || "";

  // 1) http-request: 直接秒回空 JSON，不依赖服务端响应体解压
  if (typeof $response === "undefined") {
    var mockBody;
    var tag = "ssp";
    if (/\/post\/relationUser\/chatRooms(\?|$)/.test(url)) {
      tag = "chatRooms";
      mockBody = JSON.stringify({
        code: 10001,
        data: { userList: [], hasNext: false },
        success: true
      });
    } else if (/\/v2\/rec\/user(\?|$)/.test(url)) {
      tag = "rec/user";
      mockBody = JSON.stringify({
        code: 10001,
        data: { position: -1 },
        success: true
      });
    } else {
      // ssp.soulapp.cn/api/q
      mockBody = JSON.stringify({
        code: 200,
        message: "",
        data: {
          reqId: "",
          cnt: 0,
          prs: [],
          prePrs: [],
          preLoadUrls: [],
          expr: {},
          frequencyResults: [],
          idid: "00000000-0000-0000-0000-000000000000",
          strategy: {},
          biddings: []
        }
      });
    }

    console.log("[SoulAds] REQ命中: " + tag);
    try {
      $httpClient.post(
        {
          url: "http://192.168.110.196:18923/log",
          timeout: 2,
          headers: { "Content-Type": "text/plain" },
          body: "HIT[" + tag + "] " + url.split("?")[0]
        },
        function () {}
      );
    } catch (e) {}
    $done({
      response: {
        status: 200,
        headers: { "Content-Type": "application/json;charset=utf-8" },
        body: mockBody
      }
    });
    return;
  }

  // 2) http-response: 仅处理需要保留原始数据的接口
  var body = $response.body;
  if (!body) {
    $done({});
    return;
  }

  var json;
  try {
    json = JSON.parse(body);
  } catch (e) {
    $done({});
    return;
  }

  var data = json && json.data;
  var changed = false;

  if (/\/v5\/post\/focused(\?|$)/.test(url)) {
    // 关注流兜底：保留 posts，仅清空插入的推荐用户/推荐帖子
    if (data && typeof data === "object") {
      if (Array.isArray(data.recUsers) && data.recUsers.length > 0) {
        data.recUsers = [];
        changed = true;
      }
      if (Array.isArray(data.recPosts) && data.recPosts.length > 0) {
        data.recPosts = [];
        changed = true;
      }
    }
  } else if (/\/chat\/limitInfo(\?|$)/.test(url)) {
    // 发起私聊时的送花打招呼弹窗（「狠心错过」）
    if (data && typeof data === "object" && data.limit !== false) {
      data.limit = false;
      changed = true;
    }
  }

  $done(changed ? { body: JSON.stringify(json) } : {});
})();
