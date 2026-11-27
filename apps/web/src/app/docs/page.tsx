"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Script from "next/script";
import {
  ArrowLeft,
  Box,
  Check,
  Code2,
  Copy,
  Database,
  Loader2,
  Play,
  Terminal,
} from "lucide-react";
import { api, PHP_API_URL, RUNNER_URL } from "@/lib/api";
import type { CacheStats, PackageEntry } from "@/lib/types";
import { useToast } from "@/components/ui/Toast";

declare global {
  interface Window {
    PyStudio?: {
      scan: () => void;
      open: (opts: { code: string; title?: string; autorun?: boolean; packages?: string[] }) => void;
      run: (opts: { code: string; stdin?: string; packages?: string[] }) => Promise<unknown>;
    };
  }
}

const SAMPLE_STUDENT_SNIPPET = `import math
import numpy as np

angles = [0, 30, 45, 60, 90]
for deg in angles:
    rad = math.radians(deg)
    print(f"sin({deg:2d} deg) = {np.sin(rad):.4f}")`;

export default function DocsPlaygroundPage() {
  const { pushToast } = useToast();
  const [origin, setOrigin] = useState("http://127.0.0.1:3000");

  // Public Environment Packages
  const [packages, setPackages] = useState<PackageEntry[]>([]);
  const [cacheStats, setCacheStats] = useState<CacheStats | null>(null);
  const [pkgInput, setPkgInput] = useState("");
  const [installing, setInstalling] = useState(false);

  // Live REST API tester
  const [apiCode, setApiCode] = useState(
    `name = input().strip() or "Student"\nprint(f"Hello, {name}! 2 + 2 = {2 + 2}")`
  );
  const [apiStdin, setApiStdin] = useState("Sara");
  const [apiRunning, setApiRunning] = useState(false);
  const [apiResponse, setApiResponse] = useState<string>("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadPublicEnv = async () => {
    try {
      const res = await api.publicPackages();
      setPackages(res.packages);
      setCacheStats(res.cache_stats);
    } catch {
      // ignore if runner offline
    }
  };

  useEffect(() => {
    setOrigin(window.location.origin);
    void loadPublicEnv();
  }, []);

  const copySnippet = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    pushToast("Snippet copied", { variant: "success" });
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleInstall = async (e: React.FormEvent) => {
    e.preventDefault();
    const specs = pkgInput.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
    if (!specs.length) return;
    setInstalling(true);
    try {
      const res = await api.publicInstallPackages(specs);
      setPackages(res.packages);
      setCacheStats(res.cache_stats);
      setPkgInput("");
      pushToast(`Installed ${specs.join(", ")} in Public Environment`, { variant: "success" });
    } catch (err) {
      pushToast("Install failed", {
        description: err instanceof Error ? err.message : undefined,
        variant: "error",
      });
    } finally {
      setInstalling(false);
    }
  };

  const handleTestApi = async () => {
    setApiRunning(true);
    try {
      const res = await api.publicRun({ code: apiCode, stdin: apiStdin });
      setApiResponse(JSON.stringify(res, null, 2));
    } catch (err) {
      setApiResponse(
        JSON.stringify({ error: err instanceof Error ? err.message : "Request failed" }, null, 2)
      );
    } finally {
      setApiRunning(false);
    }
  };

  const htmlWidgetSnippet = `<!-- Drop into any website, WordPress post, PHP page, or LMS -->
<div class="pystudio-example" data-title="Python Loops Example">
  <pre><code>for i in range(1, 6):
    print(f"Square of {i} is {i ** 2}")</code></pre>
</div>
<script src="${origin}/embed.js" data-runner="${RUNNER_URL}"></script>`;

  const iframeSnippet = `<iframe
  src="${origin}/embed?title=Exercise+1&autorun=1"
  style="width:100%;height:520px;border:1px solid rgba(255,255,255,0.1);border-radius:12px;"
></iframe>`;

  const jsFetchSnippet = `const res = await fetch("${RUNNER_URL}/api/public/run", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    code: 'import numpy as np\\nprint(np.array([10, 20, 30]).mean())',
    stdin: "",
    packages: [] // optional: auto-installed once in the public environment
  })
});
const data = await res.json();
console.log(data.stdout, data.rich_outputs);`;

  const phpCurlSnippet = `<?php
$ch = curl_init("${PHP_API_URL}/api/public/run");
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_POST => true,
    CURLOPT_HTTPHEADER => ["Content-Type: application/json"],
    CURLOPT_POSTFIELDS => json_encode([
        "code" => "print('Hello from PHP website!')",
        "stdin" => ""
    ]),
]);
$result = json_decode(curl_exec($ch), true);
echo $result["stdout"];`;

  return (
    <div className="min-h-screen bg-[#090D16] text-slate-100">
      <Script
        src="/embed.js"
        data-runner={RUNNER_URL}
        strategy="afterInteractive"
        onLoad={() => window.PyStudio?.scan()}
      />

      <header className="border-b border-white/[0.08] bg-[#0F172A]/85 backdrop-blur-[12px]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="studio-btn flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#1E293B]/60 px-3 py-1.5 text-xs font-medium text-slate-200"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Workbench
            </Link>
            <div>
              <h1 className="text-base font-semibold text-white">
                Public Python Provider API & Student Embed SDK
              </h1>
              <p className="text-xs text-slate-400">
                Zero auth required · Shared persistent library environment across all students
              </p>
            </div>
          </div>

          <Link
            href="/embed"
            className="studio-btn flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
          >
            <Code2 className="h-3.5 w-3.5" />
            Open /embed Route
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
        {/* Live W3Schools-style Demo Widget */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#0F172A]/60 p-6">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">
                1. Live &ldquo;Try it Yourself »&rdquo; Widget Preview
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Any <code className="text-emerald-300">.pystudio-example</code> block on another
                website automatically renders like this via <code className="text-slate-200">/embed.js</code>.
              </p>
            </div>
          </div>

          <div className="pystudio-example" data-title="Example — Trigonometry with NumPy">
            <pre>
              <code>{SAMPLE_STUDENT_SNIPPET}</code>
            </pre>
          </div>
        </section>

        {/* Public Environment Manager + Live API Tester */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Shared Public Environment */}
          <div className="flex flex-col rounded-2xl border border-white/[0.08] bg-[#0F172A]/75 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                2. Public Shared Environment (Install Once)
              </h2>
              {cacheStats && (
                <span className="flex items-center gap-1.5 font-mono text-[11px] text-indigo-300">
                  <Database className="h-3.5 w-3.5" />
                  {cacheStats.files} cached · {cacheStats.size_mb} MB
                </span>
              )}
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              Install libraries here once (no login needed). Every student running code through the
              API, <code className="text-slate-200">/embed</code>, or{" "}
              <code className="text-slate-200">embed.js</code> shares these saved packages.
            </p>

            <form onSubmit={handleInstall} className="mt-4 flex gap-2">
              <input
                value={pkgInput}
                onChange={(e) => setPkgInput(e.target.value)}
                disabled={installing}
                placeholder="e.g. sympy, rich, faker"
                className="studio-input h-9 min-w-0 flex-1 rounded-xl px-3 font-mono text-xs"
              />
              <button
                type="submit"
                disabled={installing || !pkgInput.trim()}
                className="studio-btn flex h-9 items-center gap-1.5 rounded-xl bg-indigo-500 px-3.5 text-xs font-semibold text-white hover:bg-indigo-400"
              >
                {installing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Install Globally
              </button>
            </form>

            <div className="mt-4 grid max-h-64 grid-cols-2 gap-1.5 overflow-y-auto pr-1">
              {packages.map((p) => (
                <div
                  key={p.name}
                  className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#090D16]/75 px-2.5 py-1.5 text-xs"
                >
                  <span className="flex items-center gap-1.5 truncate font-mono text-slate-200">
                    <Box className="h-3 w-3 shrink-0 text-emerald-400" />
                    {p.name}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">{p.version}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Live POST /api/public/run Tester */}
          <div className="flex flex-col rounded-2xl border border-white/[0.08] bg-[#0F172A]/75 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                3. Live REST API Tester (<code className="text-emerald-300">POST /api/public/run</code>)
              </h2>
              <button
                type="button"
                disabled={apiRunning}
                onClick={handleTestApi}
                className="studio-btn flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                {apiRunning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                Send Request
              </button>
            </div>

            <div className="mt-3 space-y-2.5">
              <textarea
                rows={4}
                value={apiCode}
                onChange={(e) => setApiCode(e.target.value)}
                className="studio-input w-full rounded-xl p-3 font-mono text-xs"
              />
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-slate-400">stdin:</span>
                <input
                  value={apiStdin}
                  onChange={(e) => setApiStdin(e.target.value)}
                  className="studio-input h-8 flex-1 rounded-lg px-2.5 font-mono text-xs"
                />
              </div>
              <pre className="max-h-44 overflow-auto rounded-xl border border-white/[0.08] bg-[#090D16] p-3 font-mono text-[11px] text-slate-300">
                {apiResponse || "// Click 'Send Request' to see the live JSON response"}
              </pre>
            </div>
          </div>
        </section>

        {/* Copyable Snippets */}
        <section className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {[
            { key: "html", title: "HTML / WordPress / LMS Widget (Try it Yourself)", code: htmlWidgetSnippet },
            { key: "iframe", title: "Direct <iframe> Embed + Auto-Run", code: iframeSnippet },
            { key: "js", title: "JavaScript Fetch API (No Auth)", code: jsFetchSnippet },
            { key: "php", title: "PHP Backend Integration (No Auth)", code: phpCurlSnippet },
          ].map((item) => (
            <div
              key={item.key}
              className="flex flex-col rounded-2xl border border-white/[0.08] bg-[#0F172A]/75 p-4"
            >
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-xs font-semibold text-slate-100">
                  <Terminal className="h-3.5 w-3.5 text-indigo-400" />
                  {item.title}
                </h3>
                <button
                  type="button"
                  onClick={() => void copySnippet(item.key, item.code)}
                  className="studio-btn flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#1E293B] px-2.5 py-1 text-[11px] text-slate-200"
                >
                  {copiedKey === item.key ? (
                    <Check className="h-3 w-3 text-emerald-400" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  Copy
                </button>
              </div>
              <pre className="flex-1 overflow-x-auto rounded-xl border border-white/[0.08] bg-[#090D16] p-3 font-mono text-[11px] leading-relaxed text-slate-300">
                {item.code}
              </pre>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}

