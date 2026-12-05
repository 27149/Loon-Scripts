// 临时调试：上报所有进入 MitM 的 *.soulapp.cn 请求路径到局域网 Mac，不阻塞请求
(function () {
  var url = ($request && $request.url) || "";
  var method = ($request && $request.method) || "GET";
  var shortUrl = url.split("?")[0];
  try {
    $httpClient.post(
      {
        url: "http://192.168.110.196:18923/log",
        timeout: 2,
        headers: { "Content-Type": "text/plain" },
        body: method + " " + shortUrl
      },
      function () {}
    );
  } catch (e) {}
  $done({});
})();
