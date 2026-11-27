<?php
declare(strict_types=1);

namespace App;

final class Http
{
    public static function sendCors(): void
    {
        $origin = $_SERVER['HTTP_ORIGIN'] ?? '*';
        header('Access-Control-Allow-Origin: ' . ($origin !== '' ? $origin : '*'));
        header('Vary: Origin');
        header('Access-Control-Allow-Credentials: true');
        header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Guest-Token, X-Internal-Secret');

        if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
            http_response_code(204);
            exit;
        }
    }

    public static function json(mixed $data, int $status = 200): never
    {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    public static function error(string $message, int $status = 400, array $extra = []): never
    {
        self::json(array_merge(['error' => $message], $extra), $status);
    }

    public static function jsonBody(): array
    {
        $raw = file_get_contents('php://input');
        if ($raw === false || trim($raw) === '') {
            return [];
        }
        $decoded = json_decode($raw, true);
        if (!is_array($decoded)) {
            self::error('Invalid JSON request body', 400);
        }
        return $decoded;
    }

    public static function bearerToken(): ?string
    {
        $header = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
        if ($header === '' && function_exists('apache_request_headers')) {
            $headers = apache_request_headers();
            $header = $headers['Authorization'] ?? $headers['authorization'] ?? '';
        }
        if (preg_match('/^Bearer\s+([A-Za-z0-9._\-]{16,256})$/i', trim($header), $m)) {
            return $m[1];
        }
        return null;
    }

    public static function guestToken(): ?string
    {
        $token = trim((string)($_SERVER['HTTP_X_GUEST_TOKEN'] ?? ''));
        if ($token === '') {
            return null;
        }
        if (!preg_match('/^[A-Za-z0-9_\-]{12,64}$/', $token)) {
            self::error('Invalid guest token format', 400);
        }
        return $token;
    }

    /**
     * Normalizes a relative project file path and rejects traversal or reserved runtime directories.
     */
    public static function sanitizeRelativePath(string $path): string
    {
        $normalized = str_replace('\\', '/', trim($path));
        $normalized = ltrim($normalized, '/');
        if ($normalized === '' || str_contains($normalized, "\0")) {
            self::error('Invalid file path', 400);
        }

        $segments = explode('/', $normalized);
        $clean = [];
        foreach ($segments as $seg) {
            if ($seg === '' || $seg === '.' || $seg === '..') {
                self::error('Invalid path segment', 400);
            }
            if (preg_match('/[:*?"<>|]/', $seg)) {
                self::error('Path contains unsupported characters', 400);
            }
            $clean[] = $seg;
        }

        $first = strtolower($clean[0]);
        if (in_array($first, ['.venv', 'venv', '.pyrunner_outputs', '__pycache__', '.git'], true)) {
            self::error('Access to reserved environment directory is not allowed', 403);
        }

        $result = implode('/', $clean);
        if (strlen($result) > 240) {
            self::error('File path too long', 400);
        }
        return $result;
    }

    public static function inferLanguage(string $path): string
    {
        $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));
        return match ($ext) {
            'py', 'pyw' => 'python',
            'txt' => 'plaintext',
            'md' => 'markdown',
            'json' => 'json',
            'csv' => 'csv',
            'yaml', 'yml' => 'yaml',
            'toml' => 'toml',
            'sql' => 'sql',
            'html', 'htm' => 'html',
            'css' => 'css',
            'js' => 'javascript',
            'sh' => 'shell',
            default => 'plaintext',
        };
    }

    public static function randomPublicId(int $bytes = 12): string
    {
        return bin2hex(random_bytes($bytes));
    }
}

