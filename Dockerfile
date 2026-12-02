# Render で動かすための手順書。デプロイのたびに最新のコードをコピーしてビルドし直す。
# コードを変えても、このファイルは基本的に変えない（PHP の版や拡張を変えるときだけ直す）。
FROM php:8.3-apache

# PostgreSQL（Neon）に接続する拡張を入れる。ca-certificates は sslmode=verify-full で使う
RUN apt-get update \
 && apt-get install -y --no-install-recommends libpq-dev ca-certificates \
 && docker-php-ext-install pdo_pgsql \
 && apt-get clean \
 && rm -r /var/lib/apt/lists/*

# 保護ヘッダー（静的な .html にも付ける）と PHP の設定
RUN a2enmod headers
COPY docker/apache.conf /etc/apache2/conf-enabled/zemi.conf
COPY docker/php.ini /usr/local/etc/php/conf.d/zemi.ini

# 公開するのは public/ だけ。src/ や sql/ はブラウザから見えない場所に置く。
# Render は PORT（既定 10000）で待ち受けることを求めるので、Apache の待ち受けを PORT に合わせる
ENV APACHE_DOCUMENT_ROOT=/var/www/app/public
RUN sed -ri 's!/var/www/html!${APACHE_DOCUMENT_ROOT}!g' /etc/apache2/sites-available/*.conf \
 && sed -ri 's!^Listen 80$!Listen ${PORT}!' /etc/apache2/ports.conf \
 && sed -ri 's!<VirtualHost \*:80>!<VirtualHost *:${PORT}>!' /etc/apache2/sites-available/000-default.conf

WORKDIR /var/www/app
COPY . /var/www/app
# storage/ には確認メールのログを書く（Render では再起動で消える）
RUN mkdir -p storage && chown www-data:www-data storage

# 手元で試すときは docker run -e PORT=8080 -p 8080:8080 ... のように変えられる
ENV PORT=10000
EXPOSE 10000
