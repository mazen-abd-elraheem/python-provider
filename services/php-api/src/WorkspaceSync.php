<?php
declare(strict_types=1);

namespace App;

use PDO;

final class WorkspaceSync
{
    public static function workspaceRelativePath(array $project): string
    {
        if (!empty($project['user_id'])) {
            return 'users/' . (int)$project['user_id'] . '/projects/' . $project['public_id'];
        }
        $guest = (string)($project['guest_token'] ?? 'anon');
        return 'guests/' . $guest . '/' . $project['public_id'];
    }

    public static function workspaceAbsolutePath(array $project): string
    {
        $cfg = load_app_env();
        $rel = str_replace('/', DIRECTORY_SEPARATOR, self::workspaceRelativePath($project));
        return $cfg['WORKSPACES_ROOT'] . DIRECTORY_SEPARATOR . $rel;
    }

    public static function ensureWorkspaceDir(array $project): string
    {
        $dir = self::workspaceAbsolutePath($project);
        if (!is_dir($dir)) {
            mkdir($dir, 0775, true);
        }
        return $dir;
    }

    public static function writeFileToDisk(array $project, string $relPath, string $content): void
    {
        $base = self::ensureWorkspaceDir($project);
        $full = $base . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $relPath);
        $parent = dirname($full);
        if (!is_dir($parent)) {
            mkdir($parent, 0775, true);
        }
        file_put_contents($full, $content);
    }

    public static function deleteFileFromDisk(array $project, string $relPath): void
    {
        $base = self::workspaceAbsolutePath($project);
        $full = $base . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $relPath);
        if (is_file($full)) {
            @unlink($full);
        }
    }

    public static function renameFileOnDisk(array $project, string $oldRel, string $newRel): void
    {
        $base = self::ensureWorkspaceDir($project);
        $oldFull = $base . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $oldRel);
        $newFull = $base . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $newRel);
        $parent = dirname($newFull);
        if (!is_dir($parent)) {
            mkdir($parent, 0775, true);
        }
        if (is_file($oldFull)) {
            rename($oldFull, $newFull);
        }
    }

    public static function syncAllFilesToDisk(PDO $pdo, array $project): void
    {
        self::ensureWorkspaceDir($project);
        $stmt = $pdo->prepare('SELECT path, content FROM project_files WHERE project_id = :pid');
        $stmt->execute(['pid' => $project['id']]);
        foreach ($stmt->fetchAll() as $file) {
            self::writeFileToDisk($project, $file['path'], (string)$file['content']);
        }
    }

    public static function deleteDirectoryRecursive(string $dir): void
    {
        if (!is_dir($dir)) {
            return;
        }
        $items = scandir($dir) ?: [];
        foreach ($items as $item) {
            if ($item === '.' || $item === '..') {
                continue;
            }
            $path = $dir . DIRECTORY_SEPARATOR . $item;
            if (is_dir($path) && !is_link($path)) {
                self::deleteDirectoryRecursive($path);
            } else {
                @unlink($path);
            }
        }
        @rmdir($dir);
    }

    public static function copyDirectoryRecursive(string $src, string $dst): void
    {
        if (!is_dir($src)) {
            return;
        }
        if (!is_dir($dst)) {
            mkdir($dst, 0775, true);
        }
        $items = scandir($src) ?: [];
        foreach ($items as $item) {
            if ($item === '.' || $item === '..' || $item === '.venv' || $item === '__pycache__') {
                continue;
            }
            $s = $src . DIRECTORY_SEPARATOR . $item;
            $d = $dst . DIRECTORY_SEPARATOR . $item;
            if (is_dir($s)) {
                self::copyDirectoryRecursive($s, $d);
            } else {
                copy($s, $d);
            }
        }
    }

    /**
     * Authorizes access to a project by public_id for either its owning user or matching guest_token.
     */
    public static function loadAuthorizedProject(PDO $pdo, string $publicId, ?array $user, ?string $guestToken, bool $requireRegisteredOwner = false): array
    {
        $stmt = $pdo->prepare('SELECT * FROM projects WHERE public_id = :pid LIMIT 1');
        $stmt->execute(['pid' => $publicId]);
        $project = $stmt->fetch();
        if (!$project) {
            Http::error('Project not found', 404);
        }

        if ($user !== null && (int)$project['user_id'] === (int)$user['id']) {
            return $project;
        }

        if (!$requireRegisteredOwner && $project['user_id'] === null && $guestToken !== null && hash_equals((string)$project['guest_token'], $guestToken)) {
            return $project;
        }

        if ($requireRegisteredOwner && $project['user_id'] === null) {
            Http::error('Sign in to unlock persistent .venv packages and project sharing.', 403, ['code' => 'AUTH_REQUIRED_FOR_FEATURE']);
        }

        Http::error('Forbidden: you do not have access to this project', 403);
    }

    /**
     * Promotes anonymous guest projects matching $guestToken into $userId's account upon login/registration.
     */
    public static function claimGuestProjects(PDO $pdo, string $guestToken, int $userId): array
    {
        if ($guestToken === '') {
            return [];
        }

        $stmt = $pdo->prepare('SELECT * FROM projects WHERE guest_token = :gt AND user_id IS NULL');
        $stmt->execute(['gt' => $guestToken]);
        $guestProjects = $stmt->fetchAll();
        if (!$guestProjects) {
            return [];
        }

        $claimedIds = [];
        foreach ($guestProjects as $proj) {
            $oldDir = self::workspaceAbsolutePath($proj);

            $upd = $pdo->prepare(
                'UPDATE projects SET user_id = :uid, guest_token = NULL, venv_status = "ready" WHERE id = :id'
            );
            $upd->execute(['uid' => $userId, 'id' => $proj['id']]);

            $proj['user_id'] = $userId;
            $proj['guest_token'] = null;
            $newDir = self::ensureWorkspaceDir($proj);

            if (is_dir($oldDir)) {
                self::copyDirectoryRecursive($oldDir, $newDir);
                self::deleteDirectoryRecursive($oldDir);
            }
            self::syncAllFilesToDisk($pdo, $proj);

            // Best-effort provision of dedicated persistent .venv on runner
            try {
                RunnerClient::request('POST', '/internal/envs/provision', [
                    'workspace_rel' => self::workspaceRelativePath($proj),
                ], 30);
            } catch (\Throwable) {
                // Runner may provision lazily on first package install/run
            }

            $claimedIds[] = $proj['public_id'];
        }

        return $claimedIds;
    }
}

