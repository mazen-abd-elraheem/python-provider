<?php
declare(strict_types=1);

namespace App;

use PDO;

final class Auth
{
    public static function currentUser(): ?array
    {
        $token = Http::bearerToken();
        if ($token === null) {
            return null;
        }

        $pdo = Database::pdo();
        $tokenHash = hash('sha256', $token);
        $stmt = $pdo->prepare(
            'SELECT u.id, u.name, u.email, u.role, u.storage_quota_mb, u.created_at
             FROM auth_tokens t
             JOIN users u ON u.id = t.user_id
             WHERE t.token_hash = :hash AND t.expires_at > NOW()
             LIMIT 1'
        );
        $stmt->execute(['hash' => $tokenHash]);
        $user = $stmt->fetch();
        return $user ?: null;
    }

    public static function requireUser(): array
    {
        $user = self::currentUser();
        if ($user === null) {
            Http::error('Authentication required', 401, ['code' => 'AUTH_REQUIRED']);
        }
        return $user;
    }

    public static function issueToken(int $userId): string
    {
        $raw = bin2hex(random_bytes(32));
        $hash = hash('sha256', $raw);
        $pdo = Database::pdo();
        $stmt = $pdo->prepare(
            'INSERT INTO auth_tokens (user_id, token_hash, expires_at)
             VALUES (:uid, :hash, DATE_ADD(NOW(), INTERVAL 30 DAY))'
        );
        $stmt->execute(['uid' => $userId, 'hash' => $hash]);
        return $raw;
    }

    public static function revokeCurrentToken(): void
    {
        $token = Http::bearerToken();
        if ($token === null) {
            return;
        }
        $pdo = Database::pdo();
        $stmt = $pdo->prepare('DELETE FROM auth_tokens WHERE token_hash = :hash');
        $stmt->execute(['hash' => hash('sha256', $token)]);
    }

    public static function verifyInternalSecret(): void
    {
        $cfg = load_app_env();
        $provided = (string)($_SERVER['HTTP_X_INTERNAL_SECRET'] ?? '');
        if ($provided === '' || !hash_equals($cfg['INTERNAL_RUNNER_SECRET'], $provided)) {
            Http::error('Forbidden internal request', 403);
        }
    }
}

