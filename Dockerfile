# web コンテナの中身（Apache と PHP）。compose.yaml から使う
FROM php:8.5.12-apache

# PostgreSQL へ接続する拡張（pdo_pgsql）を入れる
RUN apt-get update \
    && apt-get install -y --no-install-recommends libpq-dev unzip \
    && docker-php-ext-install pdo_pgsql \
    && apt-get purge -y --auto-remove libpq-dev \
    && apt-get install -y --no-install-recommends libpq5 \
    && rm -rf /var/lib/apt/lists/*

# PHP の設定（アップロード上限・タイムゾーン・エラーを画面に出さない）
RUN cp "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini"
COPY docker/php.ini "$PHP_INI_DIR/conf.d/zz-app.ini"

# Apache：public/ だけを公開し、すべての応答に保護ヘッダーを付ける。待ち受けるポートは下の PORT
RUN a2enmod headers \
    && a2dissite 000-default \
    && : > /etc/apache2/ports.conf
COPY docker/apache.conf /etc/apache2/sites-available/app.conf
RUN a2ensite app

WORKDIR /var/www/html
COPY --from=composer:2 /usr/bin/composer /usr/local/bin/composer
COPY composer.json composer.lock ./
RUN COMPOSER_ALLOW_SUPERUSER=1 composer install --no-dev --prefer-dist --no-interaction --no-progress
COPY public ./public
# タイピングゲームの本体。public/ の外に置き、asset.php が許可した名前だけを返す
COPY assets/typing_assets ./assets/typing_assets
COPY src ./src
COPY sql ./sql
COPY bin ./bin
# 開発用のメールログ（storage/mail.log）を書けるようにする。compose.yaml のボリュームに残る
RUN mkdir -p storage && chown www-data:www-data storage

ENV PORT=10000
EXPOSE 10000
