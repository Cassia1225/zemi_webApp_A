// 設定画面とアカウント削除の画面の補助：エラーの行を見せる、削除の確認、ガラスの透け感、シェアIDのコピー、パスワードの表示の切り替え
// 画面にない部品は飛ばすので、2つの画面で同じファイルを読み込める

// 送ったあとはページの先頭に戻るので、エラーが下の行にあれば、そこまで動かす
const errors = document.querySelector('.errors');
if (errors) {
  errors.tabIndex = -1;
  errors.focus({ preventScroll: true });
  errors.scrollIntoView({ block: 'center' });
}

// data-confirm のあるフォームは、送る前に確かめる
document.querySelectorAll('form[data-confirm]').forEach((form) => {
  form.addEventListener('submit', (event) => {
    if (!window.confirm(form.dataset.confirm)) event.preventDefault();
  });
});

// ガラスの透け感。保存と反映は /js/glass.js
const glassLevels = document.querySelector('#glass-levels');
if (glassLevels) {
  glassLevels.querySelector(`[value="${glass.get()}"]`).checked = true;
  glassLevels.addEventListener('change', event => glass.set(event.target.value));
}

document.querySelector('#copy-share-id')?.addEventListener('click', async () => {
  const result = document.querySelector('#copy-result');
  try {
    await navigator.clipboard.writeText(document.querySelector('#share-id').textContent);
    result.textContent = 'コピーしました。';
  } catch {
    result.textContent = 'コピーできませんでした。文字を選択してコピーしてください。';
  }
});

const showPasswords = document.querySelector('#show-passwords');

function setPasswordsVisible(visible) {
  for (const input of showPasswords.form.querySelectorAll('[autocomplete$="-password"]')) {
    input.type = visible ? 'text' : 'password';
  }
  showPasswords.setAttribute('aria-pressed', String(visible));
  showPasswords.textContent = visible ? '文字を隠す' : '文字を表示';
}

showPasswords?.addEventListener('click', () => {
  setPasswordsVisible(showPasswords.getAttribute('aria-pressed') !== 'true');
});
// 送る前に隠す（ブラウザーの入力履歴に残さない）
showPasswords?.form.addEventListener('submit', () => setPasswordsVisible(false));
