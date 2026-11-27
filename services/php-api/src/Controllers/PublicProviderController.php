<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Http;
use App\RunnerClient;

final class PublicProviderController
{
    public static function health(): void
    {
        $res = RunnerClient::request('GET', '/api/public/health', null, 15);
        Http::json($res);
    }

    public static function listPackages(): void
    {
        $res = RunnerClient::request('GET', '/api/public/packages', null, 30);
        Http::json($res);
    }

    public static function installPackages(): void
    {
        $body = Http::jsonBody();
        $packages = $body['packages'] ?? [];
        if (is_string($packages)) {
            $packages = preg_split('/[\s,]+/', trim($packages)) ?: [];
        }
        $packages = array_values(array_filter(array_map('trim', (array)$packages), static fn($s) => $s !== ''));
        if (empty($packages)) {
            Http::error('Provide at least one package name', 422);
        }

        $res = RunnerClient::request('POST', '/api/public/packages/install', [
            'packages' => $packages,
        ], 180);
        Http::json($res);
    }

    public static function uninstallPackage(): void
    {
        $body = Http::jsonBody();
        $pkg = trim((string)($body['package'] ?? ''));
        if ($pkg === '') {
            Http::error('Package name is required', 422);
        }

        $res = RunnerClient::request('POST', '/api/public/packages/uninstall', [
            'package' => $pkg,
        ], 60);
        Http::json($res);
    }

    public static function run(): void
    {
        $body = Http::jsonBody();
        $res = RunnerClient::request('POST', '/api/public/run', $body, 60);
        Http::json($res);
    }
}

