ゼミでのアプリ開発に使うディレクトリです。

## 技術スタック（2026-10-21 に React から変更）

- 画面：HTML・CSS・JavaScript。ログイン関係は PHP のページ、各機能は HTML/JS から `fetch` で PHP を呼ぶ。Home の中に各画面を iframe で表示する
- サーバー：PHP（フレームワークなし）。`public/` だけ公開し、共通処理は `src/` に置く
- DB：PostgreSQL（Neon）。テーブル定義は `sql/`
- 公開：発表までは Render の予定

## 起動方法（ログイン・時間割）

 1. `.env.example` をコピーして `.env` を作り、`DATABASE_URL` にNeonの開発用ブランチの接続文字列を入れる。
 2. `php bin/migrate.php` でテーブルを作る
 3. `php -S localhost:8000 -t public` で起動し、http://localhost:8000 を開く

`public/` の中だけがブラウザから見える。`.env` や `src/` を `public/` に入れないこと。
確認メールはまだ送信されず、`storage/mail.log` に書き出される。

### 時間割の保存先

ログイン後の時間割はPHP経由でPostgreSQLに保存される。以前のブラウザ保存データがある場合は、DB側に年度がまだないアカウントで「このブラウザの時間割を取り込む」を選べる。

大学のDBサーバーへ移す場合は PostgreSQL 15 以上と PHP の `pdo_pgsql` 拡張を使用する。PHPの実行環境からDBに接続できることを確認し、大学指定のホスト・ポート・DB名・ユーザー・TLS設定で `DATABASE_URL` を設定する。空のDBでは `php bin/migrate.php` でテーブルを作成する。Neonの既存データも引き継ぐ場合は、別途DBのエクスポート・復元が必要。

## SQL を追加・変更するとき

デプロイしても SQL は自動では反映されない。`bin/migrate.php` は `sql/` のファイルを名前順に**毎回すべて**実行する（どこまで適用したかは記録しない）。

1. 新しい変更は、番号を付けた新しいファイル（例：`005_xxx.sql`）に書く。既存のファイルは書き換えない
2. 何度実行しても同じ結果になる書き方にする（`CREATE TABLE IF NOT EXISTS`、`ADD COLUMN IF NOT EXISTS` など）。列名の変更やデータの移し替えのように、2回目で壊れる処理は入れる前にチームで相談する
3. 開発用の Neon ブランチで `php bin/migrate.php` を実行して確かめる
4. **main に取り込む前に**、公開用の DB にも `php bin/migrate.php` を実行する。先にコードが公開されると、まだないテーブルを読んでエラーになる

`.env` があるとその値が優先される。公開用の DB に実行するときは、`.env` の `DATABASE_URL` を公開用に変えて実行し、終わったら開発用に戻す。

