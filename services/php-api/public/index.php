<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/config/env.php';

spl_autoload_register(static function (string $class): void {
    if (!str_starts_with($class, 'App\\')) {
        return;
    }
    $rel = str_replace('\\', '/', substr($class, 4));
    $file = dirname(__DIR__) . '/src/' . $rel . '.php';
    if (is_file($file)) {
        require_once $file;
    }
});

use App\Controllers\AuthController;
use App\Controllers\ExecutionController;
use App\Controllers\FileController;
use App\Controllers\PackageController;
use App\Controllers\ProjectController;
use App\Controllers\PublicProviderController;
use App\Database;
use App\Http;

Http::sendCors();
load_app_env();

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$path = '/' . trim($uriPath, '/');

try {
    if ($method === 'GET' && $path === '/api/health') {
        $dbOk = false;
        $dbErr = null;
        try {
            Database::pdo()->query('SELECT 1');
            $dbOk = true;
        } catch (\Throwable $e) {
            $dbErr = $e->getMessage();
        }
        Http::json([
            'status' => $dbOk ? 'ok' : 'degraded',
            'service' => 'php-api',
            'php_version' => PHP_VERSION,
            'database' => $dbOk ? 'connected' : ('error: ' . $dbErr),
        ], $dbOk ? 200 : 503);
    }

    // Auth
    if ($method === 'POST' && $path === '/api/auth/register') {
        AuthController::register();
    }
    if ($method === 'POST' && $path === '/api/auth/login') {
        AuthController::login();
    }
    if ($method === 'POST' && $path === '/api/auth/logout') {
        AuthController::logout();
    }
    if ($method === 'GET' && $path === '/api/auth/me') {
        AuthController::me();
    }

    // Templates & Guest
    if ($method === 'GET' && $path === '/api/templates') {
        ProjectController::templates();
    }
    if ($method === 'POST' && $path === '/api/guest/bootstrap') {
        ProjectController::guestBootstrap();
    }

    // Zero-Auth Public Python Provider & Shared Environment API
    if ($method === 'GET' && $path === '/api/public/health') {
        PublicProviderController::health();
    }
    if ($method === 'GET' && $path === '/api/public/packages') {
        PublicProviderController::listPackages();
    }
    if ($method === 'POST' && $path === '/api/public/packages/install') {
        PublicProviderController::installPackages();
    }
    if ($method === 'POST' && $path === '/api/public/packages/uninstall') {
        PublicProviderController::uninstallPackage();
    }
    if ($method === 'POST' && ($path === '/api/public/run' || $path === '/api/v1/run')) {
        PublicProviderController::run();
    }

    // Public Share
    if ($method === 'GET' && preg_match('#^/api/share/([A-Za-z0-9_-]{8,48})$#', $path, $m)) {
        ProjectController::getShared($m[1]);
    }

    // Internal Runner Callback
    if ($method === 'POST' && $path === '/api/internal/runs/complete') {
        ExecutionController::completeRun();
    }

    // Projects
    if ($method === 'GET' && $path === '/api/projects') {
        ProjectController::list();
    }
    if ($method === 'POST' && $path === '/api/projects') {
        ProjectController::create();
    }
    if (preg_match('#^/api/projects/([A-Za-z0-9]{8,32})$#', $path, $m)) {
        $pub = $m[1];
        if ($method === 'GET') {
            ProjectController::get($pub);
        } elseif ($method === 'PATCH') {
            ProjectController::update($pub);
        } elseif ($method === 'DELETE') {
            ProjectController::delete($pub);
        }
    }
    if ($method === 'POST' && preg_match('#^/api/projects/([A-Za-z0-9]{8,32})/fork$#', $path, $m)) {
        ProjectController::fork($m[1]);
    }
    if ($method === 'POST' && preg_match('#^/api/projects/([A-Za-z0-9]{8,32})/apply-template$#', $path, $m)) {
        ProjectController::applyTemplate($m[1]);
    }

    // Files
    if (preg_match('#^/api/projects/([A-Za-z0-9]{8,32})/files$#', $path, $m)) {
        if ($method === 'PUT') {
            FileController::upsert($m[1]);
        } elseif ($method === 'DELETE') {
            FileController::delete($m[1]);
        }
    }
    if ($method === 'POST' && preg_match('#^/api/projects/([A-Za-z0-9]{8,32})/files/rename$#', $path, $m)) {
        FileController::rename($m[1]);
    }

    // Packages
    if ($method === 'GET' && preg_match('#^/api/projects/([A-Za-z0-9]{8,32})/packages$#', $path, $m)) {
        PackageController::list($m[1]);
    }
    if ($method === 'POST' && preg_match('#^/api/projects/([A-Za-z0-9]{8,32})/packages/install$#', $path, $m)) {
        PackageController::install($m[1]);
    }
    if ($method === 'POST' && preg_match('#^/api/projects/([A-Za-z0-9]{8,32})/packages/sync-requirements$#', $path, $m)) {
        PackageController::syncRequirements($m[1]);
    }
    if ($method === 'POST' && preg_match('#^/api/projects/([A-Za-z0-9]{8,32})/packages/uninstall$#', $path, $m)) {
        PackageController::uninstall($m[1]);
    }

    // Execution & Terminal
    if ($method === 'POST' && preg_match('#^/api/projects/([A-Za-z0-9]{8,32})/runs/prepare$#', $path, $m)) {
        ExecutionController::prepareRun($m[1]);
    }
    if ($method === 'GET' && preg_match('#^/api/projects/([A-Za-z0-9]{8,32})/runs$#', $path, $m)) {
        ExecutionController::listRuns($m[1]);
    }
    if ($method === 'POST' && preg_match('#^/api/projects/([A-Za-z0-9]{8,32})/terminal/prepare$#', $path, $m)) {
        ExecutionController::prepareTerminal($m[1]);
    }

    Http::error('Route not found: ' . $method . ' ' . $path, 404);
} catch (\Throwable $e) {
    Http::error('Server error: ' . $e->getMessage(), 500);
}

