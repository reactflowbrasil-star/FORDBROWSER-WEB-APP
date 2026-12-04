<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('Access-Control-Allow-Origin: *');

const UPSTREAM = 'https://ptbbu.k5ca.com';
const CACHE_TTL = 600;
const USER_AGENT = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Mobile Safari/537.36';

$DATA = __DIR__ . '/data';
$CACHE = $DATA . '/cache';

function respond(array $payload, int $status = 200): void
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function snapshot(string $name): ?array
{
    global $DATA;
    $file = $DATA . '/' . $name . '.json';
    if (!is_file($file)) {
        return null;
    }
    $value = json_decode((string) file_get_contents($file), true);
    return is_array($value) ? $value : null;
}

function fallback(string $name): array
{
    $value = snapshot($name);
    if ($value === null) {
        respond(['error' => 'snapshot unavailable'], 503);
    }
    $value['_source'] = 'snapshot';
    return $value;
}

function fetch_props(string $path, array $query = []): array
{
    $url = UPSTREAM . $path;
    if ($query) {
        $url .= '?' . http_build_query($query);
    }
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => 35,
        CURLOPT_USERAGENT => USER_AGENT,
        CURLOPT_HTTPHEADER => [
            'Accept: text/html,application/xhtml+xml',
            'Accept-Language: pt-BR,pt;q=0.9,en;q=0.8',
            'Referer: ' . UPSTREAM . '/',
        ],
    ]);
    $html = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $error = curl_error($ch);
    curl_close($ch);
    if (!is_string($html) || $status >= 400) {
        throw new RuntimeException($error ?: 'upstream HTTP ' . $status);
    }
    if (!preg_match('/<script[^>]*>(\{.*?\})<\/script>/s', $html, $match)) {
        throw new RuntimeException('pageProps not found');
    }
    $payload = json_decode($match[1], true);
    if (!is_array($payload) || !isset($payload['pageProps']) || !is_array($payload['pageProps'])) {
        throw new RuntimeException('empty pageProps');
    }
    return $payload['pageProps'];
}

function cached_json(string $key, callable $loader): array
{
    global $CACHE;
    $file = $CACHE . '/' . md5($key) . '.json';
    if (is_file($file) && time() - filemtime($file) < CACHE_TTL) {
        $cached = json_decode((string) file_get_contents($file), true);
        if (is_array($cached)) {
            return $cached;
        }
    }
    $value = $loader();
    $value['_source'] = 'live';
    if (!is_dir($CACHE)) {
        @mkdir($CACHE, 0775, true);
    }
    @file_put_contents($file, json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    return $value;
}

function collect_vods($value, array &$seen): void
{
    if (is_array($value)) {
        if (isset($value['vod_name'], $value['id']) && !isset($seen[(int) $value['id']])) {
            $seen[(int) $value['id']] = $value;
        }
        foreach ($value as $child) {
            collect_vods($child, $seen);
        }
    }
}

function local_search(string $keyword, int $typePid): array
{
    $needle = function_exists('mb_strtolower') ? mb_strtolower(trim($keyword), 'UTF-8') : strtolower(trim($keyword));
    if ($needle === '') {
        return [];
    }
    $seen = [];
    foreach (['home', 'streaming', 'classification', 'hot', 'topic'] as $name) {
        $snap = snapshot($name);
        if ($snap !== null) {
            collect_vods($snap, $seen);
        }
    }
    $details = snapshot('details');
    if ($details !== null) {
        foreach ($details as $detail) {
            collect_vods($detail, $seen);
        }
    }
    $results = [];
    foreach ($seen as $vod) {
        if ($typePid && (int) ($vod['type_pid'] ?? 0) !== $typePid) {
            continue;
        }
        $haystack = implode(' ', array_map(
            static fn ($field) => (string) ($vod[$field] ?? ''),
            ['vod_name', 'vod_en', 'vod_actor', 'vod_director', 'vod_tag']
        ));
        $haystack = function_exists('mb_strtolower') ? mb_strtolower($haystack, 'UTF-8') : strtolower($haystack);
        if (strpos($haystack, $needle) !== false) {
            $results[] = $vod;
        }
    }
    usort($results, static fn ($a, $b) => ((int) ($b['click_count'] ?? 0)) <=> ((int) ($a['click_count'] ?? 0)));
    return array_slice($results, 0, 60);
}

function fetch_trailer(string $title, string $year): array
{
    $query = trim($title . ' trailer oficial' . ($year !== '' ? ' ' . $year : ''));
    $url = 'https://www.youtube.com/results?' . http_build_query([
        'search_query' => $query,
        'hl' => 'pt',
        'gl' => 'BR',
    ]);
    $userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36';
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_CONNECTTIMEOUT => 10,
            CURLOPT_TIMEOUT => 25,
            CURLOPT_ENCODING => '',
            CURLOPT_USERAGENT => $userAgent,
            CURLOPT_HTTPHEADER => [
                'Accept-Language: pt-BR,pt;q=0.9,en;q=0.8',
            ],
        ]);
        $html = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $error = curl_error($ch);
        curl_close($ch);
        if (!is_string($html) || $status >= 400) {
            throw new RuntimeException($error ?: 'youtube HTTP ' . $status);
        }
    } else {
        $context = stream_context_create([
            'http' => [
                'method' => 'GET',
                'timeout' => 25,
                'header' => "User-Agent: {$userAgent}\r\nAccept-Language: pt-BR,pt;q=0.9,en;q=0.8\r\n",
            ],
        ]);
        $html = @file_get_contents($url, false, $context);
        if (!is_string($html)) {
            throw new RuntimeException('youtube request failed');
        }
    }
    if (!preg_match_all('/"videoId":"([A-Za-z0-9_-]{11})"/', $html, $matches) || !$matches[1]) {
        throw new RuntimeException('trailer not found');
    }
    $videoId = $matches[1][0];
    $videoTitle = $query;
    if (preg_match('/"title":\{"runs":\[\{"text":"((?:\\\\.|[^"\\\\])*)"/', $html, $titleMatch)) {
        $decoded = json_decode('"' . $titleMatch[1] . '"', true);
        if (is_string($decoded) && $decoded !== '') {
            $videoTitle = $decoded;
        }
    }
    return [
        'video_id' => $videoId,
        'title' => $videoTitle,
        'query' => $query,
        'embed_url' => 'https://www.youtube.com/embed/' . $videoId . '?autoplay=0&rel=0&modestbranding=1&playsinline=1&hl=pt-BR',
        'watch_url' => 'https://www.youtube.com/watch?v=' . $videoId,
        'thumbnail' => 'https://i.ytimg.com/vi/' . $videoId . '/hqdefault.jpg',
    ];
}

$path = '/api/' . ltrim((string) ($_GET['__path'] ?? ''), '/');
$query = $_GET;
unset($query['__path']);

try {
    switch ($path) {
        case '/api/health':
            respond(['ok' => true, 'time' => time()]);

        case '/api/home':
            $channelId = (string) ($query['channel_id'] ?? '467');
            try {
                respond(cached_json('home:' . $channelId, static fn () => fetch_props('/', ['channel_id' => $channelId])));
            } catch (Throwable $e) {
                respond(fallback('home'));
            }
            break;

        case '/api/streaming':
            try {
                respond(cached_json('streaming', static fn () => fetch_props('/streaming')));
            } catch (Throwable $e) {
                respond(fallback('streaming'));
            }
            break;

        case '/api/classification':
            $params = [
                'type_id' => (string) ($query['type_id'] ?? '1'),
                'type' => (string) ($query['type'] ?? 'Tudo'),
                'year' => (string) ($query['year'] ?? 'Tudo'),
                'sort' => (string) ($query['sort'] ?? 'Popularidade'),
            ];
            try {
                respond(cached_json('classification:' . json_encode($params), static fn () => fetch_props('/classification', $params)));
            } catch (Throwable $e) {
                respond(fallback('classification'));
            }
            break;

        case '/api/search':
            $kw = trim((string) ($query['kw'] ?? ''));
            $typePid = (int) ($query['type_pid'] ?? 0);
            if ($kw === '') {
                respond(['search_result' => [], 'kw' => '', 'type_pid' => $typePid, '_source' => 'local']);
            }
            try {
                respond(cached_json('search:' . $kw . ':' . $typePid, static fn () => fetch_props('/searchResult', ['kw' => $kw, 'type_pid' => $typePid])));
            } catch (Throwable $e) {
                respond(['search_result' => local_search($kw, $typePid), 'kw' => $kw, 'type_pid' => $typePid, '_source' => 'snapshot']);
            }
            break;

        case '/api/hot':
            try {
                respond(cached_json('hot', static fn () => fetch_props('/hotSearch')));
            } catch (Throwable $e) {
                respond(fallback('hot'));
            }
            break;

        case '/api/topic':
            $topicId = (string) ($query['topic_id'] ?? '421');
            try {
                respond(cached_json('topic:' . $topicId, static fn () => fetch_props('/topic', ['topic_id' => $topicId])));
            } catch (Throwable $e) {
                respond(fallback('topic'));
            }
            break;

        case '/api/trailer':
            $title = substr(trim((string) ($query['title'] ?? '')), 0, 120);
            $year = preg_replace('/\D+/', '', (string) ($query['year'] ?? ''));
            if ($title === '') {
                respond(['error' => 'title required'], 400);
            }
            try {
                respond(cached_json('trailer:' . $title . ':' . $year, static fn () => fetch_trailer($title, $year)));
            } catch (Throwable $e) {
                respond(['error' => 'trailer unavailable'], 502);
            }
            break;

        case '/api/detail':
            $vodId = (string) ($query['vod_id'] ?? '');
            if ($vodId === '') {
                respond(['error' => 'vod_id required'], 400);
            }
            try {
                respond(cached_json('detail:' . $vodId, static fn () => fetch_props('/play', ['vod_id' => $vodId])));
            } catch (Throwable $e) {
                $details = snapshot('details') ?? [];
                if (!isset($details[$vodId])) {
                    respond(['error' => 'detail unavailable'], 404);
                }
                $detail = $details[$vodId];
                $detail['_source'] = 'snapshot';
                respond($detail);
            }
            break;
    }
    respond(['error' => 'not found'], 404);
} catch (Throwable $e) {
    respond(['error' => $e->getMessage()], 500);
}
