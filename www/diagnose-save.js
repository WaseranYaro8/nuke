// 保存フローの詳細診断
(function(){
  var origFetch = window.fetch;
  window.fetch = function(url, opts) {
    if (url.indexOf('/api/obf/') >= 0) {
      console.log('[SAVE-DIAG] Request:', url, opts);
    }
    return origFetch.apply(this, arguments).then(function(resp) {
      if (url.indexOf('/api/obf/') >= 0) {
        var clone = resp.clone();
        clone.text().then(function(text) {
          console.log('[SAVE-DIAG] Response:', url, resp.status, text.substring(0, 500));
        });
      }
      return resp;
    }).catch(function(err) {
      if (url.indexOf('/api/obf/') >= 0) {
        console.error('[SAVE-DIAG] Error:', url, err);
      }
      throw err;
    });
  };
})();
