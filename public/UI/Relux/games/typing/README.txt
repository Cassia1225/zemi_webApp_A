文豪タイピング（PHPなし版）

置き場所
  public/UI/Relux/games/typing/   画面（HTML）
  assets/typing_assets/           CSS・JavaScript・アイコン（assets は zemi_webApp の直下）

game_select.html からのリンク
  <a href="games/typing/index.html">文豪タイピング</a>

index.html を直接開くか、zemi_webApp を公開フォルダにすれば PHP なしで動く。
公開フォルダが public のときは、assets を読むために asset.php（PHP）を使う。
記録は遊んだブラウザの中（localStorage）に残り、ほかの人とは共有されない。

ファイル
  index.html        タイトル画面（スタート、ランクの基準）
  play.html         書く画面・結果・記録一覧（random=1 でランダム出題）
  list.html         作品を選ぶ画面
  loader.js         typing_assets の読み込み
  asset.php         公開フォルダが public のとき、loader.js から使う
  typing_assets/works.js   作品と出題文（作品を足すときはここ）
  typing_assets/common.js  共通の処理、ランクの基準、記録の保存、「ゲーム選択へ戻る」の移動先
  typing_assets/play.js    出題の決定、作品名や出典の表示、記録一覧
  typing_assets/game.js    1打ごとの判定と計時
  typing_assets/home.js    スタート画面
  typing_assets/history.js 自分のベスト記録とプレイ履歴（ブラウザ内に保存）
  typing_assets/list.js    作品を選ぶ画面の一覧
  typing_assets/style.css  見た目（画面サイズごとの調整は末尾）

出典
  本文は青空文庫（https://www.aozora.gr.jp/）の公開テキストからの一部抜粋。
  読みがなは一部、独自に補っている。底本は各作品の画面に表示。
