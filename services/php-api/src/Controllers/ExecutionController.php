<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Auth;
use App\Database;
use App\Http;
use App\RunnerClient;
use App\WorkspaceSync;

final class ExecutionController
{
    public static function prepareRun(string $publicId): void
    {
        $user = Auth::currentUser();
        $guestToken = Http::guestToken();
        $pdo = Database::pdo();

        $project = WorkspaceSync::loadAuthorizedProject($pdo, $publicId, $user, $guestToken);
        WorkspaceSync::syncAllFilesToDisk($pdo, $project);

        $body = Http::jsonBody();
        $entrypoint = isset($body['entrypoint'])
            ? Http::sanitizeRelativePath((string)$body['entrypoint'])
            : (string)$project['entrypoint'];

        $runUid = Http::randomPublicId(12);
        $isGuest = $project['user_id'] === null;

        $ins = $pdo->prepare(
            'INSERT INTO execution_runs (run_uid, project_id, user_id, entrypoint, status)
             VALUES (:uid, :pid, :user_id, :ep, "running")'
        );
        $ins->execute([
            'uid' => $runUid,
            'pid' => $project['id'],
            'user_id' => $user !== null ? (int)$user['id'] : null,
            'ep' => $entrypoint,
        ]);

        $cfg = load_app_env();
        $ticket = RunnerClient::signTicket([
            'kind' => 'run',
            'run_uid' => $runUid,
            'project_public_id' => $project['public_id'],
            'workspace_rel' => WorkspaceSync::workspaceRelativePath($project),
            'entrypoint' => $entrypoint,
            'is_guest' => $isGuest,
            'exp' => time() + 120,
        ]);

        Http::json([
            'run_uid' => $runUid,
            'entrypoint' => $entrypoint,
            'is_guest' => $isGuest,
            'ticket' => $ticket,
            'ws_url' => $cfg['NEXT_PUBLIC_RUNNER_WS_URL'] . '/ws/run',
        ]);
    }

    public static function prepareTerminal(string $publicId): void
    {
        $user = Auth::currentUser();
        $guestToken = Http::guestToken();
        $pdo = Database::pdo();

        $project = WorkspaceSync::loadAuthorizedProject($pdo, $publicId, $user, $guestToken);
        WorkspaceSync::syncAllFilesToDisk($pdo, $project);

        $isGuest = $project['user_id'] === null;
        $cfg = load_app_env();
        $ticket = RunnerClient::signTicket([
            'kind' => 'terminal',
            'project_public_id' => $project['public_id'],
            'workspace_rel' => WorkspaceSync::workspaceRelativePath($project),
            'is_guest' => $isGuest,
            'exp' => time() + 300,
        ]);

        Http::json([
            'is_guest' => $isGuest,
            'ticket' => $ticket,
            'ws_url' => $cfg['NEXT_PUBLIC_RUNNER_WS_URL'] . '/ws/terminal',
        ]);
    }

    public static function completeRun(): void
    {
        Auth::verifyInternalSecret();
        $body = Http::jsonBody();

        $runUid = trim((string)($body['run_uid'] ?? ''));
        if ($runUid === '') {
            Http::error('run_uid required', 422);
        }

        $status = (string)($body['status'] ?? 'completed');
        if (!in_array($status, ['completed', 'failed', 'timeout', 'stopped'], true)) {
            $status = 'failed';
        }

        $exitCode = isset($body['exit_code']) ? (int)$body['exit_code'] : null;
        $durationMs = isset($body['duration_ms']) ? max(0, (int)$body['duration_ms']) : 0;
        $stdout = substr((string)($body['stdout_excerpt'] ?? ''), 0, 65000);
        $stderr = substr((string)($body['stderr_excerpt'] ?? ''), 0, 65000);
        $richOutputs = isset($body['rich_outputs']) ? json_encode($body['rich_outputs'], JSON_UNESCAPED_SLASHES) : null;

        $pdo = Database::pdo();
        $upd = $pdo->prepare(
            'UPDATE execution_runs
             SET status = :status, exit_code = :exit_code, duration_ms = :dur,
                 stdout_excerpt = :stdout, stderr_excerpt = :stderr,
                 rich_outputs_json = :rich, finished_at = NOW()
             WHERE run_uid = :uid'
        );
        $upd->execute([
            'status' => $status,
            'exit_code' => $exitCode,
            'dur' => $durationMs,
            'stdout' => $stdout,
            'stderr' => $stderr,
            'rich' => $richOutputs,
            'uid' => $runUid,
        ]);

        $pdo->prepare(
            'UPDATE projects p
             JOIN execution_runs r ON r.project_id = p.id
             SET p.last_run_at = NOW()
             WHERE r.run_uid = :uid'
        )->execute(['uid' => $runUid]);

        Http::json(['ok' => true]);
    }

    public static function listRuns(string $publicId): void
    {
        $user = Auth::currentUser();
        $guestToken = Http::guestToken();
        $pdo = Database::pdo();

        $project = WorkspaceSync::loadAuthorizedProject($pdo, $publicId, $user, $guestToken);
        $stmt = $pdo->prepare(
            'SELECT run_uid, entrypoint, status, exit_code, duration_ms, stdout_excerpt, stderr_excerpt, rich_outputs_json, created_at, finished_at
             FROM execution_runs WHERE project_id = :pid ORDER BY created_at DESC LIMIT 25'
        );
        $stmt->execute(['pid' => $project['id']]);
        $runs = array_map(static function (array $r): array {
            $r['rich_outputs'] = $r['rich_outputs_json'] ? json_decode((string)$r['rich_outputs_json'], true) : [];
            unset($r['rich_outputs_json']);
            return $r;
        }, $stmt->fetchAll());

        Http::json(['runs' => $runs]);
    }
}

