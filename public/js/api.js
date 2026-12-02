/* 機能画面（iframe の中）で共通に使う処理。各画面の <script src="/js/api.js" data-screen="画面ID"> で読み込む */
(() => {
  const screen = document.currentScript?.dataset.screen ?? '';

  // URL から直接開かれたとき（親の Home がないとき）は、Home の中で開き直す。
  // タイマーやナビは Home にあるので、単独では動かない部分が出るため。
  if (window.top === window && screen) {
    location.replace(`/UI/Home/index.php#${encodeURIComponent(screen)}`);
  }

  /** ログイン切れのときは、iframe の中ではなく画面全体をログイン画面へ移す */
  function toLogin() {
    const next = screen ? `?next=${encodeURIComponent(screen)}` : '';
    window.top.location.href = `/UI/Login/Login.php${next}`;
  }

  /**
   * PHP の API を呼ぶ。src/api.php の {ok, data} / {ok:false, error} を受け取り、
   * 成功なら data を返し、失敗なら Error（status・code・fields 付き）を投げる。
   */
  async function apiRequest(url, { method = 'GET', body, csrfToken } = {}) {
    const options = { method, headers: { Accept: 'application/json' } };
    if (body !== undefined) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    if (csrfToken) options.headers['X-CSRF-Token'] = csrfToken;

    let response;
    try {
      response = await fetch(url, options);
    } catch {
      throw Object.assign(new Error('サーバーにつながりません。通信状況を確認してください。'), { status: 0 });
    }
    const result = await response.json().catch(() => null);
    if (response.status === 401) toLogin();
    if (!response.ok || result?.ok !== true) {
      const error = new Error(result?.error?.message ?? '処理できませんでした。時間をおいてもう一度お試しください。');
      error.status = response.status;
      error.code = result?.error?.code ?? 'UNKNOWN';
      error.fields = result?.error?.fields ?? {};
      throw error;
    }
    return result.data;
  }

  window.apiRequest = apiRequest;
})();
