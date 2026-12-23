/* 機能画面（iframe の中）から PHP の API を呼ぶ共通処理。
   返し方：成功 {ok: true, data}、失敗 {ok: false, error: {code, message, fields}}（src/api.php） */

const LOGIN_PAGE = '/UI/Login/Login.php';
// 各画面は <script src="/js/api.js" data-screen="画面ID"> で読み込む（ID は src/auth.php の APP_SCREENS）
const SCREEN_ID = document.currentScript?.dataset.screen ?? '';

// URL から直接開かれたとき（親の Home がないとき）は、Home の中で開き直す
if (window.top === window && SCREEN_ID) {
  location.replace(`/UI/Home/index.php#${encodeURIComponent(SCREEN_ID)}`);
}

/** Home が今表示している画面 ID。読めなければこの画面の ID（値の確認はサーバーの screen_id() がする） */
function currentScreen() {
  try {
    const hash = window.top.location.hash.slice(1);
    if (/^[a-z]+$/.test(hash)) return hash;
  } catch { /* 読めないときはこの画面の ID */ }
  return SCREEN_ID;
}

function networkError() {
  return Object.assign(new Error('通信できませんでした。接続を確認してください。'), { status: 0, code: 'NETWORK_ERROR', fields: {} });
}

/** fetch して、通信の失敗とログイン切れを扱う。ファイルを受け取るときはこれを直接使う */
async function apiRequest(url, options) {
  let response;
  try {
    response = await fetch(url, options);
  } catch {
    throw networkError();
  }

  // ログインが切れたら、iframe ではなく画面全体をログイン画面へ移す
  // 戻り先は、通信した画面ではなく Home が今表示している画面（# の値）にする
  if (response.status === 401) {
    const result = await response.json().catch(() => null);
    const next = currentScreen();
    window.top.location.href = LOGIN_PAGE + (next ? `?next=${encodeURIComponent(next)}` : '');
    throw Object.assign(new Error('ログインしてください。'), {
      status: 401, code: result?.error?.code ?? 'UNAUTHENTICATED', fields: result?.error?.fields ?? {},
    });
  }
  return response;
}

/** API を呼び、成功なら data を返す。失敗なら status・code・fields 付きの Error を投げる */
async function apiFetch(url, { method = 'GET', body, csrfToken } = {}) {
  const options = { method, headers: { Accept: 'application/json' } };
  if (body !== undefined) {
    if (body instanceof FormData) {
      options.body = body;
    } else {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
  }
  if (csrfToken) options.headers['X-CSRF-Token'] = csrfToken;

  const response = await apiRequest(url, options);
  const result = await response.json().catch(() => null);

  if (!response.ok || !result || result.ok !== true) {
    const error = result?.error ?? {};
    throw Object.assign(new Error(error.message ?? '処理できませんでした。時間をおいてもう一度お試しください。'), {
      status: response.status, code: error.code ?? 'UNKNOWN_ERROR', fields: error.fields ?? {},
    });
  }
  return result.data;
}
