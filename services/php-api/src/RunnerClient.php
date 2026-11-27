<?php
declare(strict_types=1);

namespace App;

final class RunnerClient
{
    public static function request(string $method, string $path, ?array $payload = null, int $timeoutSec = 120): array
    {
        $cfg = load_app_env();
        $url = $cfg['PYTHON_RUNNER_URL'] . $path;

        $ch = curl_init($url);
        if ($ch === false) {
            Http::error('Failed to initialize HTTP client for Python runner', 500);
        }

        $headers = [
            'Accept: application/json',
            'X-Internal-Secret: ' . $cfg['INTERNAL_RUNNER_SECRET'],
        ];

        $opts = [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CUSTOMREQUEST => strtoupper($method),
            CURLOPT_TIMEOUT => $timeoutSec,
            CURLOPT_CONNECTTIMEOUT => 5,
        ];

        if ($payload !== null) {
            $json = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            $headers[] = 'Content-Type: application/json';
            $opts[CURLOPT_POSTFIELDS] = $json;
        }

        $opts[CURLOPT_HTTPHEADER] = $headers;
        curl_setopt_array($ch, $opts);

        $raw = curl_exec($ch);
        $err = curl_error($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        if ($raw === false) {
            Http::error('Python execution service is unreachable: ' . $err, 502, ['code' => 'RUNNER_UNREACHABLE']);
        }

        $decoded = json_decode($raw, true);
        if (!is_array($decoded)) {
            $decoded = ['raw' => $raw];
        }

        if ($status >= 400) {
            $msg = (string)($decoded['detail'] ?? $decoded['error'] ?? ('Runner error HTTP ' . $status));
            Http::error($msg, $status >= 500 ? 502 : $status, $decoded);
        }

        return $decoded;
    }

    public static function signTicket(array $claims): string
    {
        $cfg = load_app_env();
        $header = self::b64Url(json_encode(['alg' => 'HS256', 'typ' => 'PYRUN'], JSON_UNESCAPED_SLASHES));
        $payload = self::b64Url(json_encode($claims, JSON_UNESCAPED_SLASHES));
        $sig = self::b64Url(hash_hmac('sha256', $header . '.' . $payload, $cfg['INTERNAL_RUNNER_SECRET'], true));
        return $header . '.' . $payload . '.' . $sig;
    }

    private static function b64Url(string $data): string
    {
        return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
    }
}

