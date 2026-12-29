/**
 * Soul 去广告精简版 v1.6（单文件）
 * 1. 开屏广告 + 信息流广告（含第三方 SDK 竞价 biddings）：http-request 拦截 ssp.soulapp.cn/api/q 秒回空广告
 * 2. 关注页顶部「猜你喜欢」派对联系人：http-request 直接秒回 code=10001 空列表（覆盖本地缓存）
 * 3. 关闭仅针对 post.soulapp.cn 的网络灰度实验（photon-open-api exp 1099/1100/893），防止 post.soulapp.cn 绕过 MitM
 * 4. 关注流推荐兜底：v5/post/focused 清空 recUsers / recPosts
 * 5. 私聊打招呼/送花弹窗（「狠心错过」）：api-chat.soulapp.cn/chat/limitInfo 置 data.limit = false
 * 6. 私聊输入框「小助手将提供实时聊天建议」浮标：api-chat.soulapp.cn/chat/aigc/preCheckConfig 关闭全部自动触发开关
 * 7. 聊天页顶部「近期互动/近期聊过」与「再遇见」横栏：chatList/top/recommendList 秒回空列表，chat/entrance/first 移除 meetAgainPreview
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
    } else if (/\/chatList\/top\/recommendList(\?|$)/.test(url)) {
      mockBody = JSON.stringify({
        code: 10001,
        message: "success",
        data: { recUserList: [] },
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

  if (/\/experiment\/listConfig(\?|$)/.test(url)) {
    // 关闭专门针对 post.soulapp.cn 的网络灰度（1099/1100 特殊网络栈、893 v6first），使其与 api-chat/ssp 一样正常走标准 HTTPS
    var exps = data && data.exps;
    if (exps && typeof exps === "object") {
      if (exps["1099"] && exps["1099"].value !== "[]") {
        exps["1099"].value = "[]";
        changed = true;
      }
      if (exps["1100"] && exps["1100"].value !== "[]") {
        exps["1100"].value = "[]";
        changed = true;
      }
      if (exps["893"] && typeof exps["893"].value === "string" && exps["893"].value.indexOf("post.soulapp.cn") !== -1) {
        try {
          var v6map = JSON.parse(exps["893"].value);
          if (v6map && Object.prototype.hasOwnProperty.call(v6map, "post.soulapp.cn")) {
            delete v6map["post.soulapp.cn"];
            exps["893"].value = JSON.stringify(v6map);
            changed = true;
          }
        } catch (e) {}
      }
    }
  } else if (/\/v5\/post\/focused(\?|$)/.test(url)) {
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
  } else if (/\/chat\/aigc\/preCheckConfig(\?|$)/.test(url)) {
    // 关闭私聊输入框弹起键盘时的「小助手将提供实时聊天建议」浮标及 AI 自动检测触发
    if (data && typeof data === "object") {
      var offFlags = [
        "mainSwitch",
        "notInputSwitch",
        "shortContentSwitch",
        "mineFieldSwitch",
        "unfriendlySwitch",
        "characterSwitch"
      ];
      for (var i = 0; i < offFlags.length; i++) {
        if (data[offFlags[i]] !== false) {
          data[offFlags[i]] = false;
          changed = true;
        }
      }
      if (data.sessionLimit !== 0) {
        data.sessionLimit = 0;
        changed = true;
      }
    }
  } else if (/\/chat\/entrance\/first(\?|$)/.test(url)) {
    // 隐藏聊天页顶部「再遇见」入口
    if (data && typeof data === "object" && Object.prototype.hasOwnProperty.call(data, "meetAgainPreview")) {
      delete data.meetAgainPreview;
      changed = true;
    }
  }

  $done(changed ? { body: JSON.stringify(json) } : {});
})();
