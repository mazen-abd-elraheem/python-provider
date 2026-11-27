<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Auth;
use App\Database;
use App\Http;
use App\RunnerClient;
use App\Templates;
use App\WorkspaceSync;
use PDO;

final class ProjectController
{
    public static function templates(): void
    {
        $list = array_map(static fn(array $t) => [
            'key' => $t['key'],
            'name' => $t['name'],
            'description' => $t['description'],
            'entrypoint' => $t['entrypoint'],
            'file_count' => count($t['files']),
        ], array_values(Templates::all()));

        Http::json(['templates' => $list]);
    }

    public static function guestBootstrap(): void
    {
        $body = Http::jsonBody();
        $guestToken = trim((string)($body['guest_token'] ?? (Http::guestToken() ?? '')));
        if ($guestToken === '' || !preg_match('/^[A-Za-z0-9_\-]{12,64}$/', $guestToken)) {
            $guestToken = 'guest_' . bin2hex(random_bytes(10));
        }
        $templateKey = (string)($body['template_key'] ?? 'signal-plotter');

        $pdo = Database::pdo();
        $stmt = $pdo->prepare('SELECT * FROM projects WHERE guest_token = :gt AND user_id IS NULL ORDER BY updated_at DESC LIMIT 1');
        $stmt->execute(['gt' => $guestToken]);
        $existing = $stmt->fetch();

        if ($existing) {
            WorkspaceSync::syncAllFilesToDisk($pdo, $existing);
            Http::json([
                'guest_token' => $guestToken,
                'project' => self::hydrateProjectPayload($pdo, $existing),
            ]);
        }

        $tpl = Templates::get($templateKey);
        $project = self::createProjectFromTemplate($pdo, null, $guestToken, $tpl['name'], $tpl['description'], $tpl['key']);

        Http::json([
            'guest_token' => $guestToken,
            'project' => self::hydrateProjectPayload($pdo, $project),
        ], 201);
    }

    public static function list(): void
    {
        $user = Auth::requireUser();
        $pdo = Database::pdo();

        $stmt = $pdo->prepare(
            'SELECT p.*,
                (SELECT COUNT(*) FROM project_files f WHERE f.project_id = p.id) AS file_count,
                (SELECT COUNT(*) FROM project_packages pk WHERE pk.project_id = p.id AND pk.source != "base") AS custom_package_count,
                (SELECT COUNT(*) FROM execution_runs r WHERE r.project_id = p.id) AS run_count
             FROM projects p
             WHERE p.user_id = :uid
             ORDER BY p.updated_at DESC'
        );
        $stmt->execute(['uid' => $user['id']]);
        $rows = $stmt->fetchAll();

        $projects = array_map(static fn(array $r) => self::serializeProjectSummary($r), $rows);
        Http::json(['projects' => $projects]);
    }

    public static function create(): void
    {
        $user = Auth::requireUser();
        $body = Http::jsonBody();
        $templateKey = (string)($body['template_key'] ?? 'signal-plotter');
        $tpl = Templates::get($templateKey);

        $name = trim((string)($body['name'] ?? $tpl['name']));
        if ($name === '') {
            $name = $tpl['name'];
        }
        $desc = trim((string)($body['description'] ?? $tpl['description']));

        $pdo = Database::pdo();
        $project = self::createProjectFromTemplate($pdo, (int)$user['id'], null, substr($name, 0, 140), substr($desc, 0, 500), $tpl['key']);

        // Provision isolated persistent .venv for registered user's project
        try {
            RunnerClient::request('POST', '/internal/envs/provision', [
                'workspace_rel' => WorkspaceSync::workspaceRelativePath($project),
            ], 30);
            $pdo->prepare('UPDATE projects SET venv_status = "ready" WHERE id = :id')->execute(['id' => $project['id']]);
            $project['venv_status'] = 'ready';
        } catch (\Throwable) {
            // Keep working; runner provisions lazily if needed
        }

        Http::json(['project' => self::hydrateProjectPayload($pdo, $project)], 201);
    }

    public static function get(string $publicId): void
    {
        $user = Auth::currentUser();
        $guestToken = Http::guestToken();
        $pdo = Database::pdo();

        $project = WorkspaceSync::loadAuthorizedProject($pdo, $publicId, $user, $guestToken);
        WorkspaceSync::syncAllFilesToDisk($pdo, $project);

        Http::json(['project' => self::hydrateProjectPayload($pdo, $project)]);
    }

    public static function update(string $publicId): void
    {
        $user = Auth::currentUser();
        $guestToken = Http::guestToken();
        $pdo = Database::pdo();

        $project = WorkspaceSync::loadAuthorizedProject($pdo, $publicId, $user, $guestToken);
        $body = Http::jsonBody();

        $fields = [];
        $params = ['id' => $project['id']];

        if (isset($body['name'])) {
            $name = trim((string)$body['name']);
            if ($name === '' || strlen($name) > 140) {
                Http::error('Project name must be 1 to 140 characters', 422);
            }
            $fields[] = 'name = :name';
            $params['name'] = $name;
        }

        if (isset($body['description'])) {
            $fields[] = 'description = :description';
            $params['description'] = substr(trim((string)$body['description']), 0, 500);
        }

        if (isset($body['entrypoint'])) {
            $ep = Http::sanitizeRelativePath((string)$body['entrypoint']);
            $fields[] = 'entrypoint = :entrypoint';
            $params['entrypoint'] = $ep;
        }

        if (isset($body['is_public'])) {
            if ($user === null || (int)$project['user_id'] !== (int)$user['id']) {
                Http::error('Sign in to publish and share projects', 403, ['code' => 'AUTH_REQUIRED_FOR_FEATURE']);
            }
            $isPublic = (bool)$body['is_public'] ? 1 : 0;
            $fields[] = 'is_public = :is_public';
            $params['is_public'] = $isPublic;
            if ($isPublic === 1 && empty($project['share_token'])) {
                $fields[] = 'share_token = :share_token';
                $params['share_token'] = Http::randomPublicId(12);
            }
        }

        if ($fields) {
            $sql = 'UPDATE projects SET ' . implode(', ', $fields) . ' WHERE id = :id';
            $pdo->prepare($sql)->execute($params);
        }

        $stmt = $pdo->prepare('SELECT * FROM projects WHERE id = :id');
        $stmt->execute(['id' => $project['id']]);
        $updated = $stmt->fetch();

        Http::json(['project' => self::hydrateProjectPayload($pdo, $updated)]);
    }

    public static function delete(string $publicId): void
    {
        $user = Auth::requireUser();
        $pdo = Database::pdo();
        $project = WorkspaceSync::loadAuthorizedProject($pdo, $publicId, $user, null, true);

        WorkspaceSync::deleteDirectoryRecursive(WorkspaceSync::workspaceAbsolutePath($project));
        $pdo->prepare('DELETE FROM projects WHERE id = :id')->execute(['id' => $project['id']]);

        Http::json(['ok' => true]);
    }

    public static function applyTemplate(string $publicId): void
    {
        $user = Auth::currentUser();
        $guestToken = Http::guestToken();
        $pdo = Database::pdo();

        $project = WorkspaceSync::loadAuthorizedProject($pdo, $publicId, $user, $guestToken);
        $body = Http::jsonBody();
        $templateKey = (string)($body['template_key'] ?? 'signal-plotter');
        $tpl = Templates::get($templateKey);

        // Remove existing project files (keep .venv intact!)
        $existingStmt = $pdo->prepare('SELECT path FROM project_files WHERE project_id = :pid');
        $existingStmt->execute(['pid' => $project['id']]);
        foreach ($existingStmt->fetchAll() as $f) {
            WorkspaceSync::deleteFileFromDisk($project, $f['path']);
        }
        $pdo->prepare('DELETE FROM project_files WHERE project_id = :pid')->execute(['pid' => $project['id']]);

        $ins = $pdo->prepare(
            'INSERT INTO project_files (project_id, path, language, size_bytes, content)
             VALUES (:pid, :path, :lang, :size, :content)'
        );
        foreach ($tpl['files'] as $f) {
            $path = Http::sanitizeRelativePath($f['path']);
            $content = (string)$f['content'];
            $ins->execute([
                'pid' => $project['id'],
                'path' => $path,
                'lang' => Http::inferLanguage($path),
                'size' => strlen($content),
                'content' => $content,
            ]);
            WorkspaceSync::writeFileToDisk($project, $path, $content);
        }

        $pdo->prepare(
            'UPDATE projects SET name = :name, description = :desc, template_key = :tpl, entrypoint = :ep WHERE id = :id'
        )->execute([
            'name' => $tpl['name'],
            'desc' => $tpl['description'],
            'tpl' => $tpl['key'],
            'ep' => $tpl['entrypoint'],
            'id' => $project['id'],
        ]);

        $stmt = $pdo->prepare('SELECT * FROM projects WHERE id = :id');
        $stmt->execute(['id' => $project['id']]);
        Http::json(['project' => self::hydrateProjectPayload($pdo, $stmt->fetch())]);
    }

    public static function getShared(string $shareToken): void
    {
        $pdo = Database::pdo();
        $stmt = $pdo->prepare(
            'SELECT p.*, u.name AS author_name
             FROM projects p
             LEFT JOIN users u ON u.id = p.user_id
             WHERE p.share_token = :token AND p.is_public = 1
             LIMIT 1'
        );
        $stmt->execute(['token' => $shareToken]);
        $project = $stmt->fetch();
        if (!$project) {
            Http::error('Shared project not found or no longer public', 404);
        }

        $payload = self::hydrateProjectPayload($pdo, $project);
        $payload['author_name'] = $project['author_name'] ?? 'PyStudio Developer';
        Http::json(['project' => $payload]);
    }

    public static function fork(string $publicId): void
    {
        $user = Auth::currentUser();
        $guestToken = Http::guestToken();
        $pdo = Database::pdo();

        $stmt = $pdo->prepare('SELECT * FROM projects WHERE public_id = :pid LIMIT 1');
        $stmt->execute(['pid' => $publicId]);
        $source = $stmt->fetch();
        if (!$source) {
            Http::error('Source project not found', 404);
        }

        $isOwner = $user !== null && (int)$source['user_id'] === (int)$user['id'];
        $isPublic = (int)$source['is_public'] === 1;
        if (!$isOwner && !$isPublic) {
            Http::error('Cannot fork private project', 403);
        }

        if ($user === null && ($guestToken === null || $guestToken === '')) {
            $guestToken = 'guest_' . bin2hex(random_bytes(10));
        }

        $newPublicId = Http::randomPublicId(12);
        $venvStatus = $user !== null ? 'ready' : 'base';

        $ins = $pdo->prepare(
            'INSERT INTO projects (public_id, user_id, guest_token, name, description, template_key, entrypoint, python_version, venv_status)
             VALUES (:pub, :uid, :gt, :name, :desc, :tpl, :ep, :py, :vs)'
        );
        $ins->execute([
            'pub' => $newPublicId,
            'uid' => $user !== null ? (int)$user['id'] : null,
            'gt' => $user !== null ? null : $guestToken,
            'name' => substr($source['name'] . ' (Fork)', 0, 140),
            'desc' => $source['description'],
            'tpl' => $source['template_key'],
            'ep' => $source['entrypoint'],
            'py' => $source['python_version'],
            'vs' => $venvStatus,
        ]);
        $newId = (int)$pdo->lastInsertId();

        $newProjectStmt = $pdo->prepare('SELECT * FROM projects WHERE id = :id');
        $newProjectStmt->execute(['id' => $newId]);
        $newProject = $newProjectStmt->fetch();

        $filesStmt = $pdo->prepare('SELECT path, language, size_bytes, content FROM project_files WHERE project_id = :pid');
        $filesStmt->execute(['pid' => $source['id']]);
        $fileIns = $pdo->prepare(
            'INSERT INTO project_files (project_id, path, language, size_bytes, content)
             VALUES (:pid, :path, :lang, :size, :content)'
        );
        foreach ($filesStmt->fetchAll() as $f) {
            $fileIns->execute([
                'pid' => $newId,
                'path' => $f['path'],
                'lang' => $f['language'],
                'size' => $f['size_bytes'],
                'content' => $f['content'],
            ]);
            WorkspaceSync::writeFileToDisk($newProject, $f['path'], (string)$f['content']);
        }

        if ($user !== null) {
            try {
                RunnerClient::request('POST', '/internal/envs/provision', [
                    'workspace_rel' => WorkspaceSync::workspaceRelativePath($newProject),
                ], 30);
            } catch (\Throwable) {
            }
        }

        Http::json([
            'guest_token' => $user === null ? $guestToken : null,
            'project' => self::hydrateProjectPayload($pdo, $newProject),
        ], 201);
    }

    private static function createProjectFromTemplate(
        PDO $pdo,
        ?int $userId,
        ?string $guestToken,
        string $name,
        string $description,
        string $templateKey
    ): array {
        $tpl = Templates::get($templateKey);
        $publicId = Http::randomPublicId(12);
        $venvStatus = $userId !== null ? 'ready' : 'base';

        $ins = $pdo->prepare(
            'INSERT INTO projects (public_id, user_id, guest_token, name, description, template_key, entrypoint, python_version, venv_status)
             VALUES (:pub, :uid, :gt, :name, :desc, :tpl, :ep, "3.12", :vs)'
        );
        $ins->execute([
            'pub' => $publicId,
            'uid' => $userId,
            'gt' => $guestToken,
            'name' => $name,
            'desc' => $description,
            'tpl' => $tpl['key'],
            'ep' => $tpl['entrypoint'],
            'vs' => $venvStatus,
        ]);
        $projectId = (int)$pdo->lastInsertId();

        $stmt = $pdo->prepare('SELECT * FROM projects WHERE id = :id');
        $stmt->execute(['id' => $projectId]);
        $project = $stmt->fetch();

        $fileIns = $pdo->prepare(
            'INSERT INTO project_files (project_id, path, language, size_bytes, content)
             VALUES (:pid, :path, :lang, :size, :content)'
        );
        foreach ($tpl['files'] as $f) {
            $path = Http::sanitizeRelativePath($f['path']);
            $content = (string)$f['content'];
            $fileIns->execute([
                'pid' => $projectId,
                'path' => $path,
                'lang' => Http::inferLanguage($path),
                'size' => strlen($content),
                'content' => $content,
            ]);
            WorkspaceSync::writeFileToDisk($project, $path, $content);
        }

        return $project;
    }

    private static function hydrateProjectPayload(PDO $pdo, array $project): array
    {
        $filesStmt = $pdo->prepare(
            'SELECT path, language, size_bytes, content, updated_at
             FROM project_files WHERE project_id = :pid ORDER BY path ASC'
        );
        $filesStmt->execute(['pid' => $project['id']]);

        $runsStmt = $pdo->prepare(
            'SELECT run_uid, entrypoint, status, exit_code, duration_ms, stdout_excerpt, stderr_excerpt, rich_outputs_json, created_at, finished_at
             FROM execution_runs WHERE project_id = :pid ORDER BY created_at DESC LIMIT 20'
        );
        $runsStmt->execute(['pid' => $project['id']]);
        $runs = array_map(static function (array $r): array {
            $r['rich_outputs'] = $r['rich_outputs_json'] ? json_decode((string)$r['rich_outputs_json'], true) : [];
            unset($r['rich_outputs_json']);
            return $r;
        }, $runsStmt->fetchAll());

        $pkgStmt = $pdo->prepare(
            'SELECT package_name, version_spec, installed_version, source, status, installed_at
             FROM project_packages WHERE project_id = :pid ORDER BY package_name ASC'
        );
        $pkgStmt->execute(['pid' => $project['id']]);

        return [
            'public_id' => $project['public_id'],
            'name' => $project['name'],
            'description' => $project['description'],
            'template_key' => $project['template_key'],
            'entrypoint' => $project['entrypoint'],
            'python_version' => $project['python_version'],
            'venv_status' => $project['venv_status'],
            'is_guest' => $project['user_id'] === null,
            'is_public' => (bool)$project['is_public'],
            'share_token' => $project['share_token'],
            'last_run_at' => $project['last_run_at'],
            'created_at' => $project['created_at'],
            'updated_at' => $project['updated_at'],
            'files' => $filesStmt->fetchAll(),
            'packages' => $pkgStmt->fetchAll(),
            'runs' => $runs,
        ];
    }

    private static function serializeProjectSummary(array $r): array
    {
        return [
            'public_id' => $r['public_id'],
            'name' => $r['name'],
            'description' => $r['description'],
            'template_key' => $r['template_key'],
            'entrypoint' => $r['entrypoint'],
            'python_version' => $r['python_version'],
            'venv_status' => $r['venv_status'],
            'is_public' => (bool)$r['is_public'],
            'share_token' => $r['share_token'],
            'file_count' => (int)($r['file_count'] ?? 0),
            'custom_package_count' => (int)($r['custom_package_count'] ?? 0),
            'run_count' => (int)($r['run_count'] ?? 0),
            'last_run_at' => $r['last_run_at'],
            'updated_at' => $r['updated_at'],
            'created_at' => $r['created_at'],
        ];
    }
}

