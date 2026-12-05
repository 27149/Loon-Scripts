/**
 * Soul 去广告精简版（单文件）
 * 1. 开屏广告 + 信息流广告（含第三方 SDK 竞价 biddings）：http-request 拦截 ssp.soulapp.cn/api/q 秒回空广告
 * 2. 关注页顶部「猜你喜欢」联系人：清理 post/relationUser/chatRooms、v5/post/focused、v2/rec/user
 * 3. 私聊打招呼/送花弹窗（「狠心错过」）：api-chat.soulapp.cn/chat/limitInfo 置 data.limit = false
 */

(function () {
  var url = ($request && $request.url) || "";

  // 1) http-request: 开屏 + 信息流 SSP 广告（含第三方竞价 biddings），直接秒回空响应
  if (typeof $response === "undefined") {
    $done({
      response: {
        status: 200,
        headers: { "Content-Type": "application/json;charset=utf-8" },
        body: JSON.stringify({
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
        })
      }
    });
    return;
  }

  // 2) http-response: 关注页「猜你喜欢」+ 私聊打招呼弹窗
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

  if (/\/post\/relationUser\/chatRooms(\?|$)/.test(url)) {
    // 关注页顶部「猜你喜欢」联系人列表（relationType=16 / subTitle="猜你喜欢"）
    if (data && Array.isArray(data.userList) && data.userList.length > 0) {
      var filtered = data.userList.filter(function (u) {
        return u && u.subTitle !== "猜你喜欢" && u.relationType !== 16;
      });
      if (filtered.length !== data.userList.length) {
        data.userList = filtered;
        if (filtered.length === 0 && "hasNext" in data) data.hasNext = false;
        changed = true;
      }
    }
  } else if (/\/v5\/post\/focused(\?|$)/.test(url)) {
    // 关注流兜底：清空插入的推荐用户/推荐帖子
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
  } else if (/\/v2\/rec\/user(\?|$)/.test(url)) {
    // 关注页/推荐页顶部推荐用户模块兜底
    if (Array.isArray(json.data) && json.data.length > 0) {
      json.data = [];
      changed = true;
    } else if (data && typeof data === "object") {
      for (var k in data) {
        if (Object.prototype.hasOwnProperty.call(data, k) && Array.isArray(data[k]) && data[k].length > 0) {
          data[k] = [];
          changed = true;
        }
      }
      if (data.position !== -1) {
        data.position = -1;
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
