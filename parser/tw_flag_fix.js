/**
 * Loon 节点解析器：把国行 iPhone 显示为「X」的 🇹🇼 旗帜替换为指定 Emoji（默认 🇨🇳）
 * 仅在刷新订阅时执行一次，日常运行零开销。
 */
(function () {
  var content = typeof $resource !== "undefined" ? String($resource) : "";
  var flag = "🇨🇳";
  if (typeof $argument !== "undefined" && $argument) {
    if (typeof $argument === "object" && $argument.flag) {
      flag = String($argument.flag).trim() || flag;
    } else if (typeof $argument === "string") {
      var s = $argument.trim();
      var m = s.match(/flag=([^,&\]]+)/);
      if (m && m[1]) flag = m[1].trim() || flag;
      else if (s && s !== "{flag}") flag = s;
    }
  }
  if (!content) {
    $done("");
    return;
  }
  var replaced = content
    .replace(/\uD83C\uDDF9\uD83C\uDDFC/g, flag)
    .replace(/%F0%9F%87%B9%F0%9F%87%BC/gi, encodeURIComponent(flag));
  $done(replaced);
})();
