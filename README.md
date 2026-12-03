ゼミでのアプリ開発に使うディレクトリです。

#技術スタック

##フロントエンドの技術と、行うこと
 - javascript・typescript / React

###行うこと
 - 画面表示

##バックエンドの技術と、行うこと
 - php
 - javascript
 - typescript

###行うこと
 - ログイン機能
 - SQLによるCRUD処理
 -

## 起動方法（ログイン・時間割）

 1. `.env.example` をコピーして `.env` を作り、`DATABASE_URL` にNeonの開発用ブランチの接続文字列を入れる。
 2. `php bin/migrate.php` でテーブルを作る
 3. `php -S localhost:8000 -t public` で起動し、http://localhost:8000 を開く

`public/` の中だけがブラウザから見える。`.env` や `src/` を `public/` に入れないこと。
確認メールはまだ送信されず、`storage/mail.log` に書き出される。

### 時間割の保存先

ログイン後の時間割はPHP経由でPostgreSQLに保存される。以前のブラウザ保存データがある場合は、DB側に年度がまだないアカウントで「このブラウザの時間割を取り込む」を選べる。

大学のDBサーバーへ移す場合は PostgreSQL 15 以上と PHP の `pdo_pgsql` 拡張を使用する。PHPの実行環境からDBに接続できることを確認し、大学指定のホスト・ポート・DB名・ユーザー・TLS設定で `DATABASE_URL` を設定する。空のDBでは `php bin/migrate.php` でテーブルを作成する。Neonの既存データも引き継ぐ場合は、別途DBのエクスポート・復元が必要。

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

