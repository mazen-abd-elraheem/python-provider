<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Auth;
use App\Database;
use App\Http;
use App\WorkspaceSync;

final class FileController
{
    public static function upsert(string $publicId): void
    {
        $user = Auth::currentUser();
        $guestToken = Http::guestToken();
        $pdo = Database::pdo();

        $project = WorkspaceSync::loadAuthorizedProject($pdo, $publicId, $user, $guestToken);
        $body = Http::jsonBody();

        $path = Http::sanitizeRelativePath((string)($body['path'] ?? ''));
        $content = (string)($body['content'] ?? '');
        if (strlen($content) > 2 * 1024 * 1024) {
            Http::error('File exceeds 2 MB editor limit', 413);
        }

        $language = isset($body['language']) ? (string)$body['language'] : Http::inferLanguage($path);
        $size = strlen($content);

        $stmt = $pdo->prepare(
            'INSERT INTO project_files (project_id, path, language, size_bytes, content)
             VALUES (:pid, :path, :lang, :size, :content)
             ON DUPLICATE KEY UPDATE language = VALUES(language), size_bytes = VALUES(size_bytes), content = VALUES(content)'
        );
        $stmt->execute([
            'pid' => $project['id'],
            'path' => $path,
            'lang' => $language,
            'size' => $size,
            'content' => $content,
        ]);

        WorkspaceSync::writeFileToDisk($project, $path, $content);
        $pdo->prepare('UPDATE projects SET updated_at = CURRENT_TIMESTAMP WHERE id = :id')->execute(['id' => $project['id']]);

        Http::json([
            'file' => [
                'path' => $path,
                'language' => $language,
                'size_bytes' => $size,
                'content' => $content,
            ],
        ]);
    }

    public static function rename(string $publicId): void
    {
        $user = Auth::currentUser();
        $guestToken = Http::guestToken();
        $pdo = Database::pdo();

        $project = WorkspaceSync::loadAuthorizedProject($pdo, $publicId, $user, $guestToken);
        $body = Http::jsonBody();

        $oldPath = Http::sanitizeRelativePath((string)($body['old_path'] ?? ''));
        $newPath = Http::sanitizeRelativePath((string)($body['new_path'] ?? ''));
        if ($oldPath === $newPath) {
            Http::json(['ok' => true, 'path' => $newPath]);
        }

        $conflict = $pdo->prepare('SELECT id FROM project_files WHERE project_id = :pid AND path = :np LIMIT 1');
        $conflict->execute(['pid' => $project['id'], 'np' => $newPath]);
        if ($conflict->fetch()) {
            Http::error('A file with that target path already exists', 409);
        }

        $upd = $pdo->prepare(
            'UPDATE project_files SET path = :np, language = :lang WHERE project_id = :pid AND path = :op'
        );
        $upd->execute([
            'np' => $newPath,
            'lang' => Http::inferLanguage($newPath),
            'pid' => $project['id'],
            'op' => $oldPath,
        ]);

        if ($upd->rowCount() === 0) {
            Http::error('Source file not found', 404);
        }

        if ($project['entrypoint'] === $oldPath) {
            $pdo->prepare('UPDATE projects SET entrypoint = :ep WHERE id = :id')->execute([
                'ep' => $newPath,
                'id' => $project['id'],
            ]);
        }

        WorkspaceSync::renameFileOnDisk($project, $oldPath, $newPath);
        Http::json(['ok' => true, 'old_path' => $oldPath, 'new_path' => $newPath]);
    }

    public static function delete(string $publicId): void
    {
        $user = Auth::currentUser();
        $guestToken = Http::guestToken();
        $pdo = Database::pdo();

        $project = WorkspaceSync::loadAuthorizedProject($pdo, $publicId, $user, $guestToken);
        $path = Http::sanitizeRelativePath((string)($_GET['path'] ?? ''));

        $countStmt = $pdo->prepare('SELECT COUNT(*) FROM project_files WHERE project_id = :pid');
        $countStmt->execute(['pid' => $project['id']]);
        if ((int)$countStmt->fetchColumn() <= 1) {
            Http::error('Cannot delete the last file in the project', 400);
        }

        $del = $pdo->prepare('DELETE FROM project_files WHERE project_id = :pid AND path = :path');
        $del->execute(['pid' => $project['id'], 'path' => $path]);
        if ($del->rowCount() === 0) {
            Http::error('File not found', 404);
        }

        WorkspaceSync::deleteFileFromDisk($project, $path);
        Http::json(['ok' => true, 'deleted' => $path]);
    }
}

