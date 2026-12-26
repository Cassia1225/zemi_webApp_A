// 設定画面の補助：エラーの行を見せる、ガラスの透け感、シェアIDのコピー、パスワードの表示の切り替え

// 送ったあとはページの先頭に戻るので、エラーが下の行にあれば、そこまで動かす
const errors = document.querySelector('.errors');
if (errors) {
  errors.tabIndex = -1;
  errors.focus({ preventScroll: true });
  errors.scrollIntoView({ block: 'center' });
}

// ガラスの透け感。保存と反映は /js/glass.js
const glassLevels = document.querySelector('#glass-levels');
glassLevels.querySelector(`[value="${glass.get()}"]`).checked = true;
glassLevels.addEventListener('change', event => glass.set(event.target.value));

document.querySelector('#copy-share-id').addEventListener('click', async () => {
  const result = document.querySelector('#copy-result');
  try {
    await navigator.clipboard.writeText(document.querySelector('#share-id').textContent);
    result.textContent = 'コピーしました。';
  } catch {
    result.textContent = 'コピーできませんでした。文字を選択してコピーしてください。';
  }
});

const showPasswords = document.querySelector('#show-passwords');
const passwordForm = showPasswords.form;

function setPasswordsVisible(visible) {
  for (const input of passwordForm.querySelectorAll('[autocomplete$="-password"]')) {
    input.type = visible ? 'text' : 'password';
  }
  showPasswords.setAttribute('aria-pressed', String(visible));
  showPasswords.textContent = visible ? '文字を隠す' : '文字を表示';
}

showPasswords.addEventListener('click', () => {
  setPasswordsVisible(showPasswords.getAttribute('aria-pressed') !== 'true');
});
// 送る前に隠す（ブラウザーの入力履歴に残さない）
passwordForm.addEventListener('submit', () => setPasswordsVisible(false));
