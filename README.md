ゼミでのアプリ開発に使うディレクトリです。

## 技術スタック（2026-10-21 に React から変更）

- 画面：HTML・CSS・JavaScript。ログイン関係は PHP のページ。機能画面は HTML/JS で、DB が要る機能は `fetch` で PHP の API を呼ぶ（例：時間割の `personal.php`）。Home の中に各画面を iframe で表示する
- サーバー：PHP（フレームワークなし）。`public/` だけ公開し、共通処理は `src/` に置く
- DB：PostgreSQL 18。各自の PC の中で動かす（Neon はやめる）。テーブル定義は `sql/`
- 発表：大学の Windows PC で、同じ Docker の設定を使って動かす

## アプリを動かす（Docker Compose）

必要なのは Docker Desktop だけ。PHP・PostgreSQL・ライブラリはコンテナ（アプリ用の小さな環境）の中に入る。各自の PC でも大学の PC でも同じ設定を使う。

### 最初の 1 回

1. [Docker Desktop](https://docs.docker.com/desktop/) を入れて起動する。Windows は WSL 2 とメモリ 8GB 以上が必要。
2. ターミナル（Windows は PowerShell）で、このリポジトリのフォルダに移る。
3. `.env` に DB のパスワードを書き足す。`DB_PASSWORD=` にもう値が入っている人は飛ばす。

   Mac：

   ```bash
   printf '\nDB_PASSWORD=%s\n' "$(openssl rand -hex 16)" >> .env
   ```

   Windows（PowerShell）：

   ```powershell
   Add-Content -Encoding ascii .env ("`nDB_PASSWORD=" + (-join ((48..57) + (97..122) | Get-Random -Count 24 | ForEach-Object { [char]$_ })))
   ```

4. 下の「開発するとき」のコマンドで起動する。
5. 別のターミナルを開き、表を作る。接続先が `db:5432` なのを見て `y` を押す。

   ```bash
   docker compose exec web php bin/migrate.php
   ```

6. http://localhost:8000 を開き、「新規登録」からアカウントを作る。

### 開発するとき

```bash
docker compose up --watch --build
```

- `public/`・`src/`・`sql/`・`bin/` の編集は、数秒でコンテナに反映される。ブラウザを再読み込みして確かめる。
- 止めるときは `Ctrl + C`。DB の中身は残る。
- `--build` は毎回付ける。付けないと、止めている間の編集や `git pull` の内容が反映されない。
- `sql/` にファイルが増えたら、上の 5 をもう一度実行する。
- 確認メールは送られない。起動したまま別のターミナルで `docker compose exec web tail -n 10 storage/mail.log` を実行し、表示されたリンクを途中で切らずに開く。
  - Mac では `open "$(docker compose exec -T web grep -o 'http[^ ]*' storage/mail.log | tail -n 1)"` で、最新のリンクをそのまま開ける。
  - 再送すると、前のリンクは使えなくなる。
  - 作業フォルダの `storage/mail.log` は Docker では更新されない。開くと古いリンクが出る。
- エラーの原因は、起動したターミナルに出る。
- DB の中を見るときは `docker compose exec db psql -U zemi -d zemi`。
- エディタに赤い波線が出るときは、起動中に `docker compose cp web:/var/www/html/vendor .` でライブラリを手元に写す。

### 発表で使うとき（大学の PC）

```bash
docker compose up -d --build
```

- 止めるときは `docker compose stop`、次に使うときは `docker compose start`。
- コードを更新したら、`git pull` の後にもう一度実行し、表を作る手順（上の 5）も実行する。

### スマホから開く

アプリは、動かしている PC 自身（`127.0.0.1`）にだけ公開している。スマホから使うときは、公開の範囲を変えずに、次のどちらかで https の URL を作る。先に PC で http://localhost:8000 が開けることを確かめる。

**VS Code のポート転送（すぐ試すとき）**

1. VS Code の「ポート」→「ポートの転送」で `8000` を入れ、GitHub にログインする。
2. 表示された `https://…devtunnels.ms` をスマホで開き、同じ GitHub アカウントでログインする。
3. 公開範囲は「Private」のままにする。「Public」は、URL を知っている人なら誰でも開ける。

通信は Microsoft の中継サーバーを通るので、試すときは架空のデータを使う（[公式の説明](https://code.visualstudio.com/docs/debugtest/port-forwarding)）。

**Tailscale（続けて使うとき）**

1. PC とスマホに [Tailscale](https://tailscale.com/download) を入れ、同じアカウントでログインする。
2. PC で `tailscale serve --bg 8000` を実行する。HTTPS を有効にする案内が出たら従う。
3. `tailscale serve status` に出る `https://…ts.net` をスマホで開く。

**QR と共有リンクもスマホ向けにする**

何もしないと、QR・共有リンク・確認メールのリンクは `localhost` のままになる。`.env` に、スマホで開いた URL を書いて起動し直す。やめるときは、この行を消して起動し直す。

```
PUBLIC_URL=https://…
```

```bash
docker compose up -d --build
```

### 気をつけること

- `docker compose down -v` は DB の中身も消すので、ふだんは使わない。
- `DB_PASSWORD` は、最初に起動した後で変えるとつながらなくなる。
- DB は PC ごとに別々になる。ほかの人が登録したアカウントや時間割は見えない。
- `.env` に Neon の `DATABASE_URL` が残っていても、Docker では使われない。
- 起動時に `port` や `8000` を含むエラーが出たら、8000 番を使っている `php -S` などを止める。
- `no configuration file provided` と出たら、開いているフォルダが違う。
- `--watch` で watch の設定がないと出たら、そのブランチが古い。main を取り込む。

## Docker が入らない PC で動かす

PHP 8.5・Composer・PostgreSQL 18 を PC に直接入れる。PHP は `pdo_pgsql`・`mbstring`・`curl`・`fileinfo`・`openssl` を有効にする。

 1. PostgreSQL で `CREATE ROLE zemi LOGIN PASSWORD 'zemi';` と `CREATE DATABASE zemi OWNER zemi;` を実行する
 2. `.env` に `DATABASE_URL=postgresql://zemi:zemi@localhost:5432/zemi?sslmode=disable`、`APP_URL=http://localhost:8000`、`APP_ENV=local` を書く。Neon の `DATABASE_URL` は消す
 3. `composer install` でライブラリを `vendor/` に入れる（最初と、`composer.lock` が変わったとき）
 4. `php bin/migrate.php` でテーブルを作る
 5. `php -S localhost:8000 -t public bin/router.php` で起動し、http://localhost:8000 を開く（`bin/router.php` は静的な `.html` にも Apache と同じ保護ヘッダーを付ける）

`public/` の中だけがブラウザから見える。`.env` や `src/` を `public/` に入れないこと。
確認メールはまだ送信されず、`storage/mail.log` に書き出される。

### 時間割の保存先

ログイン後の時間割はPHP経由でPostgreSQLに保存される。以前のブラウザ保存データがある場合は、DB側に年度がまだないアカウントで「このブラウザの時間割を取り込む」を選べる。

`DATABASE_URL` は `postgresql://ユーザー:パスワード@ホスト:ポート/DB名?sslmode=...&channel_binding=...` の形にする。URL の後ろに付けられるのは `sslmode` と `channel_binding` だけで、`sslrootcert` などほかの引数があると、Web アプリ（ログイン・時間割）も `migrate.php` も接続せずにエラーにする（読み飛ばして TLS の確認が弱まるのを防ぐため）。Neon の接続文字列はそのまま使える。ただし `channel_binding` を使うには、PHP の `pdo_pgsql` が使う libpq（PostgreSQL のクライアントライブラリ）が 13 以上である必要がある。`php --ri pdo_pgsql` の「PostgreSQL(libpq) Version」で確かめ、12 以下なら PHP の環境を更新する。Render などの公開環境の `DATABASE_URL` を変えたときや、この制限が入ったコードを初めて公開するときは、その接続文字列にほかの引数が付いていないことを先に確かめる。

大学のDBサーバーへ移す場合は PostgreSQL 15 以上と PHP の `pdo_pgsql` 拡張を使用する。PHPの実行環境からDBに接続できることを確認し、大学指定のホスト・ポート・DB名・ユーザー・TLS設定で `DATABASE_URL` を設定する。空のDBでは `php bin/migrate.php` でテーブルを作成する。Neonの既存データも引き継ぐ場合は、別途DBのエクスポート・復元が必要。

## データ転送を使う

Docker では、項目を `.env` に書いてから起動し直す。1 と 5 の準備はいらない。

1. `vendor/` にライブラリを入れる（`composer install`）。
2. `php bin/migrate.php` を実行する。転送の表は `006_data_transfer.sql` が作る。
3. `APP_URL` に、受取人がアクセスできるアプリの URL を設定する。`TRANSFER_CODE_KEY` は `php -r "echo bin2hex(random_bytes(32)), PHP_EOL;"`（Docker では頭に `docker compose exec web` を付ける）で生成し、サーバーの環境変数か `.env` に置く。鍵を変更すると発行済みのコードと受取リンクが無効になる。
4. ファイルの保存先。手元（`APP_ENV=local`。Docker を含む）で `.env` の R2 の4項目がすべて空なら、この PC の `storage/transfer/`（Docker では `storage` ボリューム）に置くので、準備はいらない。R2 を使う場合は非公開のバケットを用意する。対象バケットのオブジェクトを読み書きできる認証情報を `.env.example` の R2 の4項目に設定し、`items/` 配下をアップロードから8日後に削除するライフサイクルルールを付ける。文章は PostgreSQL に保存する。
5. ローカル起動時は `php.ini` の `upload_max_filesize` を `25M`、`post_max_size` を `26M` 以上にする。Docker では設定済み。受取人もアプリへのログインが必要。

1ファイル20 MiB、自分用データは保存から7日。共有は発行から24時間または元データの期限の早い方まで。一覧でチェックを入れると、複数の項目を1つのコードで渡せる（`008_transfer_share_items.sql` が必要）。共有コードは発行時に控える。再発行すると前のコードが使えなくなる。個人・全体の保存上限は `.env.example` に初期値を載せている。

## SQL を追加・変更するとき

デプロイしても SQL は自動では反映されない。`bin/migrate.php` は `sql/` のファイルを名前順に**毎回すべて**実行する（どこまで適用したかは記録しない）。

1. 新しい変更は、番号を付けた新しいファイル（例：`005_xxx.sql`）に書く。既存のファイルは書き換えない
2. 何度実行しても同じ結果になる書き方にする（`CREATE TABLE IF NOT EXISTS`、`ADD COLUMN IF NOT EXISTS` など）。列名の変更やデータの移し替えのように、2回目で壊れる処理は入れる前にチームで相談する
3. SQL をコミットして push し、下の「SQL を実行する手順」で、まず**開発用の DB（データが入っている状態）**に実行して、全ファイルが最後まで通ることを確かめる。`migrate.php` は毎回すべてのファイルを実行し、途中で失敗しても、それまでに成功した変更は残る。後から足した変更で前のファイルが通らなくなることもあるので、公開用の DB に入れる前に必ずここで確かめる
4. **main に取り込む前に**、同じ手順・同じコミットで公開用の DB にも実行する。先にコードが公開されると、まだないテーブルを読んでエラーになる

### 先に公開用 DB へ入れてよい変更

main に取り込む前に公開用 DB へ入れるのは、**今公開中のコードがそのまま動く変更だけ**にする。

- テーブルの追加は入れてよい
- 列の追加は、`NULL` を許す列か、`DEFAULT` が固定の値（`0`、`''`、`false` など）の列だけにする。既定値のない `NOT NULL` 列を足すと、公開中のコードの `INSERT` がその列に値を渡さず失敗する
- 既存の行を全部書き直す・全部確かめる変更は先に入れない。行ごとに値が変わる既定値（`DEFAULT clock_timestamp()`、`DEFAULT gen_random_uuid()` など）の列の追加、列の型の変更、`CHECK`・`NOT NULL`・外部キーの制約の追加がこれに当たる。その間はテーブルのロックが続き、公開中のアプリが待たされる（`lock_timeout` はロックを取るまでの待ち時間しか制限しない）
- `migrate.php` は**今までの SQL も毎回実行する**。今回の SQL がテーブルの追加だけでも、既存の `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`（`002`・`004`）が列があっても毎回テーブルのロックを取る。ロックは一瞬で済むが、そのテーブルを長く使っている処理があると待ちが出るので、利用者が少ない時間に実行する。`lock_timeout` の 5 秒は、ロックを 1 回取るごとに待つ上限
- 入れる前に、Render の管理画面（Events）で**今公開中のコミット**を確かめる。開発用の DB にその SQL を入れた状態で、そのコミットのコードを動かし、読み込みと保存ができることを確かめる（main と公開中の版がずれていることがあるため）

列やテーブルの**名前の変更・削除は、ここに書いた手順では入れない**。公開中のコードが古い名前を読んでいるので先に入れると公開版が止まり、利用者の更新を新しい列へ移す手順も別に要る。必要になったら、入れる前にチームで相談して手順を決める。

### SQL を実行する手順

開発用の DB にも公開用の DB にも、この手順で実行する。どちらも同じコミットから実行するので、試した SQL と公開用に入れる SQL が同じになる。

`.env` の値は、コマンドで渡した環境変数より優先される。開発用の `.env` を公開用に書き換えると、同じフォルダで動いている開発サーバーまで公開用 DB につながり、開発中の保存・削除が公開データに届く。そのため、`.env` を書き換えずに、`.env` のない別のフォルダから実行する。

1. SQL を入れたコミットを push し、そのコミットの番号（`git log -1 --format=%H` で出る40文字）を控える。まだコミットしていない変更は使わない（下の実行コマンドは、フォルダに未コミットの変更があると中止する）。**公開用の DB に実行するときは、そのコミットまでの PR のレビューが済んでいることを先に確かめる**（`migrate.php` や `src/` のコードにも公開用の接続文字列が渡るため、レビュー前のコードに渡さない）
2. 別のフォルダに取り出し、そのコミットに固定する。後で誰かがブランチを更新しても、確かめていないコードに接続文字列を渡さないため

```bash
git clone https://github.com/Cassia1225/zemi_webApp_A.git zemi-migrate
```

```bash
cd zemi-migrate && git checkout --detach 控えたコミット番号 && ls sql/
```

3. `ls` の結果に、今回足した SQL ファイルがあることを確かめる。`zemi-migrate` がすでにあって `git clone` が失敗したときは、そのフォルダを消してからやり直す（古い `.env` が残っていると、そちらの DB に実行されるため。`migrate.php` も、`.env` と入力した値が違えば中止する）
4. 接続文字列を画面に出さずに入力して実行する。下のコマンドの「控えたコミット番号」も 1 で控えた 40 文字に置き換える。2 の `git checkout` が失敗して別のコミットのままのときや、フォルダにコミットしていない変更・追加のファイル（`.gitignore` の対象も含む）があるときは、接続文字列を聞く前に中止する（レビューしていないコードや SQL に接続文字列を渡さないため）。`git status` 自体が失敗したときや、`core.ignoreStat` などで `git status` が編集を見落とす印（assume-unchanged・skip-worktree）の付いたファイルがあるときも中止する。コマンド全体の終了ステータスも、表示した終了コードと同じになる。Neon の接続文字列は、プール接続（ホスト名に `-pooler` が入る）ではなく**直接接続**のものを使う。プール接続では、ロック待ちの上限（下の 6）が効く保証がないので、`migrate.php` は中止する

```bash
set +x +e 2>/dev/null; if [ "$(git rev-parse HEAD 2>/dev/null)" != "控えたコミット番号" ]; then echo '今のコミットが 1 で控えたものと違うので中止しました'; rc=1; elif ! lf=$(git ls-files -v) || printf '%s\n' "$lf" | grep -q '^[a-zS]'; then echo 'git status が編集を見落とす印（assume-unchanged・skip-worktree）の付いたファイルがあるか、確かめられないので中止しました'; rc=1; elif ! st=$(git status --porcelain --untracked-files=all --ignored); then echo 'フォルダの状態を確かめられないので中止しました'; rc=1; elif [ -n "$st" ]; then echo 'コミットしていない変更や追加のファイルがあるので中止しました'; rc=1; else printf '接続文字列: '; if read -rs DATABASE_URL && [ -n "$DATABASE_URL" ]; then echo; export DATABASE_URL; if php bin/migrate.php; then rc=0; else rc=$?; fi; else echo; echo '入力がなかったので中止しました'; rc=1; fi; unset DATABASE_URL; fi; echo "終了コード: $rc"; (exit "$rc")
```

5. `migrate.php` はまず DB に接続し、SQL の作成先スキーマが `public` かを確かめる（この時点では DB を変更しない。接続できない・`public` でないときは中止）。そのあと「接続先: ホスト名:ポート/DB名（スキーマ: public）」を表示して確認を求める（端末からは `--yes` を付けても必ず聞く）。公開用に実行するときは、Neon の管理画面で公開用のブランチを開き、その直接接続のホスト名・ポート・DB名と同じであることを確かめてから `y` を押す。違えば何も押さずに Enter で中止する。確認できない形（入力をパイプで渡すなど）で実行すると、`--yes` を付けない限り中止する
6. `終了コード: 0` と、全ファイルの「実行しました」が出たことを確かめる。0 以外なら main に取り込まず、エラーの内容をチームに共有する。`lock timeout` のエラーは、公開中のアプリがテーブルを使っていて 5 秒待っても順番が来なかったという意味なので、時間をおいてやり直す

接続文字列はコマンドの文字列に書かないので、シェルの履歴に残らない。終わったら `zemi-migrate` のフォルダは消してよい。

## 公開（Render）

`Dockerfile` で動かす（Render の Web サービスで「Docker」を選ぶ）。`public/` だけを公開し、すべての応答（静的な `.html` も含む）に `X-Frame-Options`・`Content-Security-Policy: frame-ancestors 'self'`・`nosniff`・`Referrer-Policy` を付ける。アクセスログにはクエリ文字列を残さない（確認用トークンなどがログに入らないように）。

Render の Environment に設定する値：

| 名前 | 値 |
| --- | --- |
| `DATABASE_URL` | 公開用の Neon ブランチの接続文字列（Neon の画面に出るものをそのまま使う。付けられる引数は `sslmode` と `channel_binding` だけ） |
| `APP_URL` | 公開 URL（例：`https://xxxx.onrender.com`） |
| `APP_ENV` | `production`（Cookie を HTTPS 限定にする） |

**初めて公開する前に**、公開用の DB にテーブルを作る。空の DB のまま公開すると、ログイン画面は出ても、ログインや新規登録が 500 になる。上の「SQL を実行する手順」で、公開用の接続文字列を渡して `php bin/migrate.php` を実行する（`.env` のない別のフォルダから実行し、表示された接続先が公開用であることを確かめてから `y` を押す）。

**メールは送られない**：Render ではメールを送れないので、登録確認・パスワード再設定のリンクはコンテナ内の `storage/mail.log` に書くだけで、利用者には届かない。発表などで使うときは、確認済みのデモ用アカウントを事前に用意しておく。

手元で同じ環境を試すとき：`docker build -t zemi .` → `docker run --rm -p 127.0.0.1:8080:10000 --env-file .env -e APP_URL=http://localhost:8080 zemi` → http://localhost:8080 （`.env` の `APP_URL` は `php -S` 用の 8000 番なので、メールのリンクが 8080 番を指すよう `-e` で上書きする。`127.0.0.1:` を付けるのは、同じネットワークのほかの端末から開けないようにするため）。`--env-file` は値を囲む引用符を外さないので、`.env` の値は `DATABASE_URL=postgresql://...` のように引用符なしで書く（PHP の読み込みは引用符を外すが、Docker では引用符まで値になり、接続文字列の確認で止まる）

