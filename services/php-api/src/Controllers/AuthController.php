<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Auth;
use App\Database;
use App\Http;
use App\WorkspaceSync;

final class AuthController
{
    public static function register(): void
    {
        $body = Http::jsonBody();
        $name = trim((string)($body['name'] ?? ''));
        $email = strtolower(trim((string)($body['email'] ?? '')));
        $password = (string)($body['password'] ?? '');
        $guestToken = trim((string)($body['guest_token'] ?? (Http::guestToken() ?? '')));

        if (strlen($name) < 2 || strlen($name) > 120) {
            Http::error('Name must be between 2 and 120 characters', 422);
        }
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            Http::error('Please enter a valid email address', 422);
        }
        if (strlen($password) < 8) {
            Http::error('Password must be at least 8 characters', 422);
        }

        $pdo = Database::pdo();
        $exists = $pdo->prepare('SELECT id FROM users WHERE email = :email LIMIT 1');
        $exists->execute(['email' => $email]);
        if ($exists->fetch()) {
            Http::error('An account with that email already exists', 409);
        }

        $hash = password_hash($password, PASSWORD_BCRYPT);
        $ins = $pdo->prepare(
            'INSERT INTO users (name, email, password_hash) VALUES (:name, :email, :hash)'
        );
        $ins->execute(['name' => $name, 'email' => $email, 'hash' => $hash]);
        $userId = (int)$pdo->lastInsertId();

        $token = Auth::issueToken($userId);
        $claimed = $guestToken !== '' ? WorkspaceSync::claimGuestProjects($pdo, $guestToken, $userId) : [];

        Http::json([
            'token' => $token,
            'user' => [
                'id' => $userId,
                'name' => $name,
                'email' => $email,
                'role' => 'user',
                'storage_quota_mb' => 512,
            ],
            'claimed_projects' => $claimed,
        ], 201);
    }

    public static function login(): void
    {
        $body = Http::jsonBody();
        $email = strtolower(trim((string)($body['email'] ?? '')));
        $password = (string)($body['password'] ?? '');
        $guestToken = trim((string)($body['guest_token'] ?? (Http::guestToken() ?? '')));

        if ($email === '' || $password === '') {
            Http::error('Email and password are required', 422);
        }

        $pdo = Database::pdo();
        $stmt = $pdo->prepare('SELECT * FROM users WHERE email = :email LIMIT 1');
        $stmt->execute(['email' => $email]);
        $user = $stmt->fetch();

        if (!$user || !password_verify($password, $user['password_hash'])) {
            Http::error('Invalid email or password', 401);
        }

        $token = Auth::issueToken((int)$user['id']);
        $claimed = $guestToken !== '' ? WorkspaceSync::claimGuestProjects($pdo, $guestToken, (int)$user['id']) : [];

        Http::json([
            'token' => $token,
            'user' => [
                'id' => (int)$user['id'],
                'name' => $user['name'],
                'email' => $user['email'],
                'role' => $user['role'],
                'storage_quota_mb' => (int)$user['storage_quota_mb'],
            ],
            'claimed_projects' => $claimed,
        ]);
    }

    public static function logout(): void
    {
        Auth::revokeCurrentToken();
        Http::json(['ok' => true]);
    }

    public static function me(): void
    {
        $user = Auth::requireUser();
        $pdo = Database::pdo();

        $projCount = $pdo->prepare('SELECT COUNT(*) FROM projects WHERE user_id = :uid');
        $projCount->execute(['uid' => $user['id']]);
        $runCount = $pdo->prepare('SELECT COUNT(*) FROM execution_runs WHERE user_id = :uid');
        $runCount->execute(['uid' => $user['id']]);

        Http::json([
            'user' => [
                'id' => (int)$user['id'],
                'name' => $user['name'],
                'email' => $user['email'],
                'role' => $user['role'],
                'storage_quota_mb' => (int)$user['storage_quota_mb'],
                'created_at' => $user['created_at'],
            ],
            'stats' => [
                'projects' => (int)$projCount->fetchColumn(),
                'runs' => (int)$runCount->fetchColumn(),
            ],
        ]);
    }
}

