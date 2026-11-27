<?php
declare(strict_types=1);

/**
 * Loads environment variables from the repository root .env file (without overwriting real OS env vars).
 */
function load_app_env(): array
{
    static $loaded = null;
    if ($loaded !== null) {
        return $loaded;
    }

    $rootDir = dirname(__DIR__, 3);
    $envPath = $rootDir . DIRECTORY_SEPARATOR . '.env';
    $vars = [];

    if (is_file($envPath)) {
        $lines = file($envPath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [];
        foreach ($lines as $line) {
            $trimmed = trim($line);
            if ($trimmed === '' || str_starts_with($trimmed, '#')) {
                continue;
            }
            $eqPos = strpos($trimmed, '=');
            if ($eqPos === false) {
                continue;
            }
            $key = trim(substr($trimmed, 0, $eqPos));
            $val = trim(substr($trimmed, $eqPos + 1));
            if (
                (str_starts_with($val, '"') && str_ends_with($val, '"')) ||
                (str_starts_with($val, "'") && str_ends_with($val, "'"))
            ) {
                $val = substr($val, 1, -1);
            }
            $vars[$key] = $val;
            if (getenv($key) === false) {
                putenv("$key=$val");
                $_ENV[$key] = $val;
            }
        }
    }

    $loaded = [
        'ROOT_DIR' => $rootDir,
        'DB_HOST' => env_get('DB_HOST', '127.0.0.1'),
        'DB_PORT' => env_get('DB_PORT', '3306'),
        'DB_NAME' => env_get('DB_NAME', 'pyprovider'),
        'DB_USER' => env_get('DB_USER', 'root'),
        'DB_PASS' => env_get('DB_PASS', ''),
        'PYTHON_RUNNER_URL' => rtrim(env_get('PYTHON_RUNNER_URL', 'http://127.0.0.1:' . env_get('PYTHON_RUNNER_PORT', '8100')), '/'),
        'NEXT_PUBLIC_RUNNER_WS_URL' => rtrim(env_get('NEXT_PUBLIC_RUNNER_WS_URL', 'ws://127.0.0.1:' . env_get('PYTHON_RUNNER_PORT', '8100')), '/'),
        'INTERNAL_RUNNER_SECRET' => env_get('INTERNAL_RUNNER_SECRET', 'dev-internal-runner-secret-change-in-prod'),
        'WORKSPACES_ROOT' => resolve_workspaces_root($rootDir, env_get('WORKSPACES_ROOT', './workspaces')),
    ];

    return $loaded;
}

function env_get(string $key, string $default = ''): string
{
    $val = getenv($key);
    if ($val !== false) {
        return $val;
    }
    return $_ENV[$key] ?? $default;
}

function resolve_workspaces_root(string $rootDir, string $configured): string
{
    if (preg_match('/^([A-Za-z]:[\\\\\\/]|\/)/', $configured)) {
        return rtrim($configured, "\\/");
    }
    $clean = ltrim($configured, './\\');
    return $rootDir . DIRECTORY_SEPARATOR . str_replace(['/', '\\'], DIRECTORY_SEPARATOR, $clean);
}

