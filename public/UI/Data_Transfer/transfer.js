const csrf = document.querySelector('meta[name="csrf-token"]').content;
const saveForm = document.querySelector('#save-form');
const receiveForm = document.querySelector('#receive-form');
const message = document.querySelector('#transfer-message');
const expiryFormat = new Intl.DateTimeFormat('ja-JP', { dateStyle: 'medium', timeStyle: 'short' });

function notify(text) {
  message.textContent = text;
  message.hidden = !text;
}

function expiration(value) {
  const hours = (new Date(value) - Date.now()) / 3600000;
  const left = hours >= 24 ? `あと${Math.floor(hours / 24)}日` : `あと${Math.max(1, Math.ceil(hours))}時間`;
  return `${left}（${expiryFormat.format(new Date(value))}まで）`;
}

function button(label, action, style = '') {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = style;
  element.textContent = label;
  element.addEventListener('click', () => run(element, action));
  return element;
}

async function run(control, action) {
  notify('');
  control.disabled = true;
  try {
    await action();
  } catch (error) {
    notify(error.message);
  } finally {
    control.disabled = false;
  }
}

async function copy(text) {
  try {
    // navigator.clipboard がない環境でも、ここで例外になる。
    await navigator.clipboard.writeText(text);
  } catch {
    throw new Error('コピーできませんでした。表示された文字を選択してコピーしてください。');
  }
}

document.querySelector('[data-open-screen]').addEventListener('click', (event) => {
  const screen = event.currentTarget.dataset.openScreen;
  window.parent.dispatchEvent(new CustomEvent('transfer:open', { detail: screen }));
});

function copyTextButton(text, style) {
  return button('文章をコピー', async () => {
    await copy(text);
    notify('コピーしました。');
  }, style);
}

function itemContent(item) {
  const content = document.createElement('div');
  const label = document.createElement('strong');
  // 文章には名前がないので、最初の行を見出しにする
  const firstLine = item.kind === 'text' ? item.text.trim().split(/\r?\n/)[0] : '';
  label.textContent = item.kind === 'file' ? item.name : firstLine;
  if (item.sharing) {
    const state = document.createElement('span');
    state.className = 'sharing';
    state.textContent = item.shareCount > 1 ? `共有中（${item.shareCount}件まとめて）` : '共有中';
    label.append(state);
  }
  const expiry = document.createElement('p');
  expiry.className = 'hint';
  expiry.textContent = expiration(item.expiresAt);
  content.append(label, expiry);

  if (item.kind === 'text' && item.text.trim() !== firstLine) {
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = '全文を見る';
    const text = document.createElement('p');
    text.textContent = item.text;
    details.append(summary, text);
    details.open = !saveForm; // 受け取った側では、はじめから開いておく
    content.append(details);
  }
  return content;
}

async function download(url, name, ticket) {
  const options = ticket ? {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
    body: JSON.stringify({ ticket }),
  } : {};
  const response = await apiRequest(url, options);
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.error?.message ?? 'ファイルを受け取れませんでした。');
  }
  // 受け取りの途中で切れたときも、同じ案内にする。
  const blob = await response.blob().catch(() => { throw networkError(); });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Safari でダウンロードがファイルを読み始めるまでは URL を残す。
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

// 預ける画面の準備（saveForm は、この画面にだけある）
function setupSaveScreen() {
  const saveFields = document.querySelector('#save-fields');
  const items = document.querySelector('#transfer-items');
  const empty = document.querySelector('#box-empty');
  const text = document.querySelector('#transfer-text');
  const file = document.querySelector('#transfer-file');
  const textFields = document.querySelector('#text-fields');
  const fileFields = document.querySelector('#file-fields');
  const dialog = document.querySelector('#share-dialog');
  const code = document.querySelector('#share-code');
  const qr = document.querySelector('#share-qr');
  const shareMessage = document.querySelector('#share-message');
  const maxFileBytes = Number(file.dataset.maxBytes);
  const bundleBar = document.querySelector('#bundle-bar');
  const bundleShare = document.querySelector('#bundle-share');
  const selected = new Set(); // まとめて渡すためにチェックした項目の id
  let entries = [];
  let shareUrl = '';

  function updateKind() {
    const isFile = saveForm.elements.kind.value === 'file';
    fileFields.hidden = file.disabled = !isFile;
    file.required = isFile;
    textFields.hidden = text.disabled = isFile;
    text.required = !isFile;
  }

  function loadMemo() {
    // 保存中に届いたメモは、送信した入力を片付けてから取り込む。
    if (saveFields.disabled) return;
    const memo = sessionStorage.getItem('transfer-memo');
    if (memo === null) return;
    sessionStorage.removeItem('transfer-memo');
    if (memo.trim() === '') return;
    if (text.value !== '' && text.value !== memo &&
        !window.confirm('入力中の文章を休憩メモに置き換えますか？')) return;
    saveForm.elements.kind.value = 'text';
    updateKind();
    text.value = memo;
    text.focus();
  }

  function showShare(share) {
    code.value = share.code;
    shareUrl = share.url;
    qr.src = share.qr;
    const prefix = share.count > 1 ? `${share.count}件をこのコードで渡します。` : '';
    document.querySelector('#share-expiry').textContent = prefix + expiration(share.expiresAt);
    shareMessage.textContent = '';
    dialog.showModal();
  }

  async function copyShare(value) {
    try {
      await copy(value);
      shareMessage.textContent = 'コピーしました。';
    } catch (error) {
      shareMessage.textContent = error.message;
    }
  }

  document.querySelector('#copy-share-code').addEventListener('click', () => copyShare(code.value));
  document.querySelector('#copy-share-url').addEventListener('click', () => copyShare(shareUrl));
  dialog.addEventListener('close', () => {
    code.value = '';
    shareUrl = '';
    qr.removeAttribute('src');
  });

  async function change(action, body) {
    return apiFetch('items.php?action=' + action, { method: 'POST', body, csrfToken: csrf });
  }

  async function makeCode(ids) {
    const share = await change('share', { ids });
    showShare(share);
    await loadBox();
  }

  function updateBundle() {
    bundleBar.hidden = entries.length < 2;
    bundleShare.disabled = selected.size < 2;
    bundleShare.textContent = selected.size < 2 ? '選んだものを1つのコードにする' : `選んだ${selected.size}件を1つのコードにする`;
  }

  function renderItem(item) {
    const row = document.createElement('li');
    const entry = document.createElement('div');
    entry.className = 'entry';
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.checked = selected.has(item.id);
    check.addEventListener('change', () => {
      if (check.checked) selected.add(item.id);
      else selected.delete(item.id);
      updateBundle();
    });
    const content = itemContent(item);
    check.setAttribute('aria-label', content.querySelector('strong').firstChild.textContent + 'を選ぶ');
    entry.append(check, content);
    const actions = document.createElement('div');
    actions.className = 'actions';
    row.append(entry, actions);

    const together = item.shareCount > 1;
    actions.append(button(item.sharing ? 'コードを作り直す' : 'コードを作る', async () => {
      const warning = together
        ? `今のコードで渡している${item.shareCount}件は、そのコードでは受け取れなくなります。この1件だけの新しいコードを作りますか？`
        : '前の共有コードを停止し、新しいコードを作りますか？';
      if (item.sharing && !window.confirm(warning)) return;
      await makeCode([item.id]);
    }));
    if (item.kind === 'text') {
      actions.append(copyTextButton(item.text, 'plain'));
    } else {
      actions.append(button('ダウンロード', () => download('items.php?action=download&id=' + item.id, item.name), 'plain'));
    }
    if (item.sharing) {
      actions.append(button('共有を停止', async () => {
        if (together && !window.confirm(`同じコードで渡している${item.shareCount}件すべての共有を停止しますか？`)) return;
        await change('stop', { id: item.id });
        await loadBox();
        notify('共有を停止しました。');
      }, 'plain'));
    }
    actions.append(button('削除', async () => {
      if (!window.confirm('預けた内容を削除しますか？')) return;
      await change('delete', { id: item.id });
      await loadBox();
      notify('削除しました。');
    }, 'danger'));
    return row;
  }

  async function loadBox() {
    entries = await apiFetch('items.php');
    const ids = new Set(entries.map((item) => item.id));
    selected.forEach((id) => { if (!ids.has(id)) selected.delete(id); });
    items.replaceChildren(...entries.map(renderItem));
    empty.hidden = entries.length > 0;
    updateBundle();
  }

  bundleShare.addEventListener('click', async () => {
    const chosen = entries.filter((item) => selected.has(item.id));
    if (chosen.some((item) => item.sharing) &&
        !window.confirm('共有中のものが含まれています。前のコードは停止されます。新しいコードを作りますか？')) return;
    await run(bundleShare, async () => {
      await makeCode(chosen.map((item) => item.id));
      selected.clear();
      await loadBox();
    });
    updateBundle();
  });

  async function send(payload) {
    return apiFetch('items.php', { method: 'POST', body: payload, csrfToken: csrf });
  }

  // サーバーは1回に1つ受け取るので、選んだファイルを順番に送る。
  // 途中で失敗しても残りを送り、預けられなかったものは名前と理由を出す。
  async function saveFiles(payload, files) {
    const failures = [];
    const savedIds = [];
    for (const [index, item] of files.entries()) {
      if (files.length > 1) notify(`${files.length}件中${index + 1}件目を預けています…`);
      try {
        if (item.size > maxFileBytes) throw new Error(`ファイルは${maxFileBytes / 1024 / 1024}MiBまで保存できます。`);
        payload.set('file', item);
        savedIds.push((await send(payload)).id);
      } catch (error) {
        failures.push({ name: item.name, message: error.message });
      }
    }
    const saved = files.length - failures.length;
    // 全部失敗したときは、選んだファイルを残してやり直せるようにする。
    if (saved > 0) {
      saveForm.reset();
      saveForm.elements.kind.value = 'file';
      updateKind();
      // まとめて預けた分は、そのまま1つのコードにできるようにチェックしておく。
      if (savedIds.length > 1) {
        selected.clear();
        savedIds.forEach((id) => selected.add(id));
      }
      await loadBox();
    }
    if (failures.length === 0) {
      notify(files.length > 1 ? `${files.length}件を預けました。一覧の上のボタンで、1つのコードにまとめられます。` : '預けました。');
    } else if (files.length === 1) {
      notify(failures[0].message);
    } else {
      const list = failures.map((failure) => `${failure.name}：${failure.message}`).join('\n');
      notify(`${files.length}件中${saved}件を預けました。預けられなかったファイル：\n${list}`);
    }
  }

  saveForm.addEventListener('change', updateKind);
  saveForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (saveFields.disabled) return;
    // 無効化した入力欄は送信されないため、先にフォームの内容を取り出す。
    const payload = new FormData(saveForm);
    const files = file.disabled ? [] : [...file.files];
    saveFields.disabled = true;
    run(saveForm.querySelector('button[type="submit"]'), async () => {
      if (files.length > 0) {
        await saveFiles(payload, files);
        return;
      }
      await send(payload);
      saveForm.reset();
      updateKind();
      await loadBox();
      notify('預けました。');
    }).finally(() => {
      saveFields.disabled = false;
      loadMemo();
    });
  });
  window.addEventListener('transfer:memo', loadMemo);
  updateKind();
  loadMemo();
  loadBox().catch((error) => notify(error.message));
}

// 受け取る画面の準備
function setupReceiveScreen() {
  const code = document.querySelector('#receive-code');
  const result = document.querySelector('#received-item');

  async function receive() {
    result.hidden = true;
    result.replaceChildren();
    const { items: received } = await apiFetch('receive.php', { method: 'POST', body: { code: code.value }, csrfToken: csrf });
    code.value = '';
    const list = document.createElement('ul');
    list.className = 'items';
    list.append(...received.map((item) => {
      const row = document.createElement('li');
      const action = item.kind === 'text'
        ? copyTextButton(item.text)
        : button('ダウンロード', () => download('receive.php', item.name, item.ticket));
      row.append(itemContent(item), action);
      return row;
    }));
    result.append(list);
    result.hidden = false;
  }

  receiveForm.addEventListener('submit', (event) => {
    event.preventDefault();
    run(receiveForm.querySelector('button[type="submit"]'), receive);
  });
  const incomingCode = sessionStorage.getItem('transfer-code');
  if (incomingCode !== null) {
    sessionStorage.removeItem('transfer-code');
    code.value = incomingCode;
    receiveForm.requestSubmit();
  }
}

if (saveForm) setupSaveScreen();
if (receiveForm) setupReceiveScreen();
