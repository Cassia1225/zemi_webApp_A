// 全画面の <head> で読み込む。ガラスの透け感（くっきり clear／ひかえめ soft／なし none）を当て、
// Home の中に出ているときは背景を透明にする。選んだ値はこのブラウザに保存する。色は /css/theme.css
const glass = {
  KEY: 'ui:glass',

  get() {
    try {
      const saved = localStorage.getItem(this.KEY);
      if (saved) return saved;
    } catch { /* 保存を読めないブラウザでは標準を使う */ }
    // 端末で「透明度を下げる」を選んでいる人には、初めから透けない板を出す
    return matchMedia('(prefers-reduced-transparency: reduce)').matches ? 'none' : 'clear';
  },

  apply() {
    document.documentElement.dataset.glass = this.get();
  },

  set(level) {
    document.documentElement.dataset.glass = level;
    try {
      localStorage.setItem(this.KEY, level); // 開いているほかの画面には storage イベントで伝わる
    } catch { /* 保存できなければ、この画面だけに当てる */ }
  },
};

document.documentElement.classList.toggle('framed', window !== window.parent);
glass.apply();
window.addEventListener('storage', event => {
  if (event.key === glass.KEY) glass.apply();
});
