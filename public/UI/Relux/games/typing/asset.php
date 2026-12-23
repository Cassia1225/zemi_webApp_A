<?php
/*
 * public の外にある assets/typing_assets のファイルを返す。
 * 返せるのは下の一覧にあるファイルだけ。
 */
$types = [
    'style.css'  => 'text/css',
    'icon.svg'   => 'image/svg+xml',
    'works.js'   => 'text/javascript',
    'common.js'  => 'text/javascript',
    'history.js' => 'text/javascript',
    'home.js'    => 'text/javascript',
    'list.js'    => 'text/javascript',
    'play.js'    => 'text/javascript',
    'game.js'    => 'text/javascript',
];
$name = $_GET['f'] ?? '';
$path = dirname(__DIR__, 5) . '/assets/typing_assets/';

if (!is_string($name) || !isset($types[$name]) || !is_file($path . $name)) {
    http_response_code(404);
    header('Content-Type: text/plain; charset=UTF-8');
    exit('not found');
}
header('Content-Type: ' . $types[$name] . '; charset=UTF-8');
header('Cache-Control: no-cache');
readfile($path . $name);
