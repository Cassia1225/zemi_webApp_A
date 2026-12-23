/*
 * zemi_webApp 直下の assets/typing_assets から CSS と JavaScript を読み込む。
 * 1. そのままのパスで読む
 * 2. サーバーの公開フォルダが public で 1 が読めないときは、asset.php に読んでもらう
 */
function loadTyping(files, done) {
  'use strict';
  var BASES = ['../../../../../assets/typing_assets/', 'asset.php?f='];

  function script(src, next) {
    var s = document.createElement('script');
    s.src = src;
    s.onload = s.onerror = next;
    document.body.appendChild(s);
  }

  function link(rel, href, next) {
    var l = document.createElement('link');
    l.rel = rel;
    l.href = href;
    if (next) l.onload = l.onerror = next;
    document.head.appendChild(l);
  }

  function show() { document.documentElement.style.visibility = ''; }

  function run(base) {
    link('icon', base + 'icon.svg');
    link('stylesheet', base + 'style.css', function () {
      var rest = files.slice();
      (function next() {
        if (rest.length) { script(base + rest.shift(), next); return; }
        if (done) done();
        show();
      })();
    });
  }

  // works.js を読めた場所を使う(エラーページが返る場合もあるので中身で確かめる)
  (function find(i) {
    if (i === BASES.length) {
      var p = document.createElement('p');
      p.style.cssText = 'padding:1em;border:2px solid #d62828';
      p.textContent = 'assets/typing_assets を読み込めませんでした。フォルダの場所と、サーバーから読める設定になっているかを確認してください。';
      document.body.insertBefore(p, document.body.firstChild);
      show();
      return;
    }
    script(BASES[i] + 'works.js', function () {
      if (window.WORKS) run(BASES[i]); else find(i + 1);
    });
  })(0);
}
