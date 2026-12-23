/* スタート画面: 履歴の表示と、スペースキーでの開始 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  function draw() { PlayHistory.draw($('best'), $('history'), $('nohistory')); }
  draw();
  window.addEventListener('pageshow', draw); // 「戻る」で帰ってきたときも最新にする
  document.addEventListener('keydown', function (e) {
    if (e.key !== ' ' || e.repeat || e.target.closest('a, button')) return;
    e.preventDefault();
    location.href = $('go').href;
  });
})();
