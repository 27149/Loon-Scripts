/**
 * Soul 去广告精简版 v1.3（单文件，新文件名防缓存）
 * 1. 开屏广告 + 信息流广告（含第三方 SDK 竞价 biddings）：http-request 拦截 ssp.soulapp.cn/api/q 秒回空广告
 * 2. 关注页顶部「猜你喜欢」派对联系人：http-request 直接秒回 code=10001 空列表（覆盖本地缓存）
 * 3. 关注流推荐兜底：v5/post/focused 清空 recUsers / recPosts
 * 4. 私聊打招呼/送花弹窗（「狠心错过」）：api-chat.soulapp.cn/chat/limitInfo 置 data.limit = false
 */

(function () {
  var url = ($request && $request.url) || "";

  // 1) http-request: 直接秒回合法空 JSON（code=10001 避免客户端回退本地缓存）
  if (typeof $response === "undefined") {
    var mockBody;
    if (/\/post\/relationUser\/chatRooms(\?|$)/.test(url)) {
      mockBody = JSON.stringify({
        code: 10001,
        data: { userList: [], hasNext: false },
        success: true
      });
    } else if (/\/v2\/rec\/user(\?|$)/.test(url)) {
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
    if (data && typeof data === "object" && data.limit !== false) {
      data.limit = false;
      changed = true;
    }
  }

  $done(changed ? { body: JSON.stringify(json) } : {});
})();
