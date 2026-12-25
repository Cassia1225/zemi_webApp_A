// GlassUI（試作）：Home の iframe の中で開いた画面は背景を透明にして、Home の背景をそのまま見せる
if (window.top !== window) document.documentElement.classList.add('framed');
