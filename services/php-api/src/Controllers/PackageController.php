<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Auth;
use App\Database;
use App\Http;
use App\RunnerClient;
use App\WorkspaceSync;

final class PackageController
{
    public static function list(string $publicId): void
    {
        $user = Auth::currentUser();
        $guestToken = Http::guestToken();
        $pdo = Database::pdo();

        $project = WorkspaceSync::loadAuthorizedProject($pdo, $publicId, $user, $guestToken);
        $isGuest = $project['user_id'] === null;

        $res = RunnerClient::request('POST', '/internal/envs/packages', [
            'workspace_rel' => WorkspaceSync::workspaceRelativePath($project),
            'is_guest' => $isGuest,
        ], 30);

        if (!$isGuest && isset($res['project_packages']) && is_array($res['project_packages'])) {
            self::syncPackageRows($pdo, (int)$project['id'], $res['project_packages']);
        }

        Http::json([
            'is_guest' => $isGuest,
            'venv_status' => $project['venv_status'],
            'base_packages' => $res['base_packages'] ?? [],
            'project_packages' => $res['project_packages'] ?? [],
            'cache_stats' => $res['cache_stats'] ?? null,
        ]);
    }

    public static function install(string $publicId): void
    {
        $user = Auth::currentUser();
        if ($user === null) {
            Http::error(
                'Sign in to create a persistent .venv and install custom PyPI packages once across all future runs.',
                403,
                ['code' => 'AUTH_REQUIRED_FOR_VENV']
            );
        }

        $pdo = Database::pdo();
        $project = WorkspaceSync::loadAuthorizedProject($pdo, $publicId, $user, null, true);
        $body = Http::jsonBody();

        $packages = $body['packages'] ?? [];
        if (is_string($packages)) {
            $packages = preg_split('/[\s,]+/', trim($packages)) ?: [];
        }
        $packages = array_values(array_filter(array_map('trim', (array)$packages), static fn($s) => $s !== ''));
        if (empty($packages)) {
            Http::error('Provide at least one package name (e.g. requests or httpx==0.28.1)', 422);
        }

        $pdo->prepare('UPDATE projects SET venv_status = "installing" WHERE id = :id')->execute(['id' => $project['id']]);

        try {
            $res = RunnerClient::request('POST', '/internal/envs/install', [
                'workspace_rel' => WorkspaceSync::workspaceRelativePath($project),
                'packages' => $packages,
            ], 180);

            $pdo->prepare('UPDATE projects SET venv_status = "ready" WHERE id = :id')->execute(['id' => $project['id']]);
            self::syncPackageRows($pdo, (int)$project['id'], $res['project_packages'] ?? []);
            self::syncRequirementsFile($pdo, $project, (string)($res['requirements_txt'] ?? ''));

            Http::json($res);
        } catch (\Throwable $e) {
            $pdo->prepare('UPDATE projects SET venv_status = "error" WHERE id = :id')->execute(['id' => $project['id']]);
            throw $e;
        }
    }

    public static function syncRequirements(string $publicId): void
    {
        $user = Auth::currentUser();
        if ($user === null) {
            Http::error('Sign in to sync custom packages into a persistent .venv.', 403, ['code' => 'AUTH_REQUIRED_FOR_VENV']);
        }

        $pdo = Database::pdo();
        $project = WorkspaceSync::loadAuthorizedProject($pdo, $publicId, $user, null, true);
        WorkspaceSync::syncAllFilesToDisk($pdo, $project);

        $pdo->prepare('UPDATE projects SET venv_status = "installing" WHERE id = :id')->execute(['id' => $project['id']]);
        $res = RunnerClient::request('POST', '/internal/envs/sync-requirements', [
            'workspace_rel' => WorkspaceSync::workspaceRelativePath($project),
        ], 180);

        $pdo->prepare('UPDATE projects SET venv_status = "ready" WHERE id = :id')->execute(['id' => $project['id']]);
        self::syncPackageRows($pdo, (int)$project['id'], $res['project_packages'] ?? []);

        Http::json($res);
    }

    public static function uninstall(string $publicId): void
    {
        $user = Auth::requireUser();
        $pdo = Database::pdo();
        $project = WorkspaceSync::loadAuthorizedProject($pdo, $publicId, $user, null, true);
        $body = Http::jsonBody();

        $pkg = trim((string)($body['package'] ?? ''));
        if ($pkg === '') {
            Http::error('Package name is required', 422);
        }

        $res = RunnerClient::request('POST', '/internal/envs/uninstall', [
            'workspace_rel' => WorkspaceSync::workspaceRelativePath($project),
            'package' => $pkg,
        ], 60);

        self::syncPackageRows($pdo, (int)$project['id'], $res['project_packages'] ?? []);
        self::syncRequirementsFile($pdo, $project, (string)($res['requirements_txt'] ?? ''));

        Http::json($res);
    }

    private static function syncPackageRows($pdo, int $projectId, array $packages): void
    {
        $pdo->prepare('DELETE FROM project_packages WHERE project_id = :pid')->execute(['pid' => $projectId]);
        $ins = $pdo->prepare(
            'INSERT INTO project_packages (project_id, package_name, version_spec, installed_version, source, status)
             VALUES (:pid, :name, :spec, :ver, "pip", "installed")'
        );
        foreach ($packages as $pkg) {
            $name = (string)($pkg['name'] ?? '');
            $ver = (string)($pkg['version'] ?? '');
            if ($name === '') {
                continue;
            }
            $ins->execute([
                'pid' => $projectId,
                'name' => substr($name, 0, 120),
                'spec' => $ver !== '' ? '==' . $ver : '',
                'ver' => substr($ver, 0, 64),
            ]);
        }
    }

    private static function syncRequirementsFile($pdo, array $project, string $reqContent): void
    {
        if ($reqContent === '' && !is_file(WorkspaceSync::workspaceAbsolutePath($project) . DIRECTORY_SEPARATOR . 'requirements.txt')) {
            return;
        }
        $stmt = $pdo->prepare(
            'INSERT INTO project_files (project_id, path, language, size_bytes, content)
             VALUES (:pid, "requirements.txt", "plaintext", :size, :content)
             ON DUPLICATE KEY UPDATE size_bytes = VALUES(size_bytes), content = VALUES(content)'
        );
        $stmt->execute([
            'pid' => $project['id'],
            'size' => strlen($reqContent),
            'content' => $reqContent,
        ]);
    }
}

