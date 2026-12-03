ゼミでのアプリ開発に使うディレクトリです。

## 技術スタック（2026-10-21 に React から変更）

- 画面：HTML・CSS・JavaScript。ログイン関係は PHP のページ。機能画面は HTML/JS で、DB が要る機能は `fetch` で PHP の API を呼ぶ（例：時間割の `personal.php`）。Home の中に各画面を iframe で表示する
- サーバー：PHP（フレームワークなし）。`public/` だけ公開し、共通処理は `src/` に置く
- DB：PostgreSQL（Neon）。テーブル定義は `sql/`
- 公開：発表までは Render の予定

## 起動方法（ログイン・時間割）

 1. `.env.example` をコピーして `.env` を作り、`DATABASE_URL` にNeonの開発用ブランチの接続文字列を入れる。
 2. `php bin/migrate.php` でテーブルを作る
 3. `php -S localhost:8000 -t public bin/router.php` で起動し、http://localhost:8000 を開く（`bin/router.php` は静的な `.html` にも Render と同じ保護ヘッダーを付ける）

`public/` の中だけがブラウザから見える。`.env` や `src/` を `public/` に入れないこと。
確認メールはまだ送信されず、`storage/mail.log` に書き出される。

### 時間割の保存先

ログイン後の時間割はPHP経由でPostgreSQLに保存される。以前のブラウザ保存データがある場合は、DB側に年度がまだないアカウントで「このブラウザの時間割を取り込む」を選べる。

大学のDBサーバーへ移す場合は PostgreSQL 15 以上と PHP の `pdo_pgsql` 拡張を使用する。PHPの実行環境からDBに接続できることを確認し、大学指定のホスト・ポート・DB名・ユーザー・TLS設定で `DATABASE_URL` を設定する。空のDBでは `php bin/migrate.php` でテーブルを作成する。Neonの既存データも引き継ぐ場合は、別途DBのエクスポート・復元が必要。

## SQL を追加・変更するとき

デプロイしても SQL は自動では反映されない。`bin/migrate.php` は `sql/` のファイルを名前順に実行し、実行したファイル名を `schema_migrations` 表に記録する。次からはまだ記録のないファイルだけを実行する。記録の仕組みより前に作った DB では、最初の1回だけ全部をもう一度実行する。

1. 新しい変更は、番号を付けた新しいファイル（例：`005_xxx.sql`）に書く。既存のファイルは書き換えない
2. 何度実行しても同じ結果になる書き方にする（`CREATE TABLE IF NOT EXISTS`、`ADD COLUMN IF NOT EXISTS` など）。列名の変更やデータの移し替えのように、2回目で壊れる処理は入れる前にチームで相談する
3. 開発用の Neon ブランチで `php bin/migrate.php` を実行して確かめる
4. **main に取り込む前に**、公開用の DB にも SQL を実行する（手順は下）。先にコードが公開されると、まだないテーブルを読んでエラーになる

### 先に公開用 DB へ入れてよい変更

main に取り込む前に公開用 DB へ入れるのは、**今公開中のコードがそのまま動く変更だけ**にする。テーブル・列の追加はこれに当たる。

列やテーブルの名前の変更・削除は、公開中のコードがまだ古い名前を読んでいるので、先に入れると公開版が止まる（例：`timetable_years.display_name` を改名すると、時間割を読み込めなくなる）。次の順に分けて入れる。

1. 新しい列を足す SQL を入れ、新旧どちらでも動くコードを main に取り込む
2. 公開版が新しい列だけを使うようになってから、古い列を消す SQL を別のファイルで入れる

### 公開用 DB に実行する手順

`.env` の値は、コマンドで渡した環境変数より優先される。開発用の `.env` を公開用に書き換えると、同じフォルダで動いている開発サーバーまで公開用 DB につながり、開発中の保存・削除が公開データに届く。そのため、`.env` を書き換えずに、`.env` のない別のフォルダから実行する。

```bash
git clone https://github.com/Cassia1225/zemi_webApp_A.git zemi-migrate
cd zemi-migrate
DATABASE_URL='公開用の接続文字列' php bin/migrate.php
```

接続文字列はコマンドを実行したそのプロセスにだけ渡り、ファイルには残らない。終わったらこのフォルダは消してよい。

## 公開（Render）

`Dockerfile` で動かす（Render の Web サービスで「Docker」を選ぶ）。`public/` だけを公開し、すべての応答（静的な `.html` も含む）に `X-Frame-Options`・`Content-Security-Policy: frame-ancestors 'self'`・`nosniff`・`Referrer-Policy` を付ける。アクセスログにはクエリ文字列を残さない（確認用トークンなどがログに入らないように）。

Render の Environment に設定する値：

| 名前 | 値 |
| --- | --- |
| `DATABASE_URL` | 公開用の Neon ブランチの接続文字列。証明書まで確かめるなら末尾を `?sslmode=verify-full&sslrootcert=/etc/ssl/certs/ca-certificates.crt` にする |
| `APP_URL` | 公開 URL（例：`https://xxxx.onrender.com`） |
| `APP_ENV` | `production`（Cookie を HTTPS 限定にする） |

**初めて公開する前に**、公開用の DB にテーブルを作る。空の DB のまま公開すると、ログイン画面は出ても、ログインや新規登録が 500 になる。自分の PC で公開用の接続文字列を指定して実行する：

```sh
DATABASE_URL='（公開用 Neon の接続文字列）' php bin/migrate.php
```

手元で同じ環境を試すとき：`docker build -t zemi .` → `docker run --rm -p 8080:10000 --env-file .env -e APP_URL=http://localhost:8080 zemi` → http://localhost:8080 （`.env` の `APP_URL` は `php -S` 用の 8000 番なので、メールのリンクが 8080 番を指すよう `-e` で上書きする）

## 登録できる人を絞る・デモ用アカウント

- `INVITE_CODE` を設定すると、新規登録に招待コードが必要になる（ゼミのメンバーだけに配る）。空なら誰でも登録できる。Render でも Environment に設定する
- Render ではメールを送れない（確認メールは `storage/mail.log` に書くだけで、再起動で消える）。発表では、確認済みのデモ用アカウントを先に作っておく

```bash
php bin/create_user.php demo1@example.com デモ1   # パスワードは画面に出さずに入力する
```

公開用 DB に作るときは、上の「公開用 DB に実行する手順」と同じく `.env` のない別のフォルダから `DATABASE_URL='公開用の接続文字列' php bin/create_user.php …` で実行する。

