# PyStudio — Embeddable Python IDE & Public Execution Provider

**PyStudio** is a browser-based Python 3.12 IDE and execution engine designed for **learning platforms, student sandboxes, and embedded coding tutorials**.

Students can write and run Python directly inside any external website without logging in, backed by a **persistent shared Python environment** where libraries are installed once and reused across every student and every execution.

---

## How to Implement PyStudio on Your Website

### 1. The Drop-In Widget

Want to add runnable code to your HTML, PHP, WordPress, or LMS page? Just drop in this snippet:

```html
<div class="pystudio-example" data-title="Example">
  <pre><code>for i in range(1, 5):
    print("Square:", i * i)</code></pre>
</div>
<script src="http://127.0.0.1:3000/embed.js" data-runner="http://127.0.0.1:8100"></script>
```

This automatically transforms your raw code block into a styled card. Your users will see a **"Try it Yourself »"** button (which opens a live Monaco IDE modal) and a **"▶ Run Inline"** button that executes immediately right below the code block.

For more advanced control, this script also exposes a JavaScript API via `window.PyStudio`:
- `window.PyStudio.run({ code, files, entrypoint, stdin, packages })` — Execute Python via REST and receive `stdout`, `stderr`, `exit_code`, timing, and rendered Matplotlib/DataFrame outputs.
- `window.PyStudio.packages()` — List all libraries installed in the shared public environment.
- `window.PyStudio.installPackages(["sympy", "rich"])` — Install libraries once into the shared environment across all students.
- `window.PyStudio.open({ code, title, autorun, packages })` — Open the live IDE modal programmatically.
- `window.PyStudio.mount("#container", { code, title, height, autorun })` — Mount the interactive editor directly inside any container on your page.

> **Tip:** Replace `http://127.0.0.1:3000` and `http://127.0.0.1:8100` with your deployed domain URLs in production.

---

### 2. Direct `<iframe>` Student IDE

If you need a full embedded editor for your students, you can iframe the IDE directly using this URL:

```html
<iframe
  src="http://127.0.0.1:3000/embed?title=Exercise+1&autorun=1"
  style="width:100%;height:540px;border:1px solid rgba(255,255,255,0.1);border-radius:12px;"
></iframe>
```

You can customize the environment on the fly using URL parameters:
- `?code=` — URL-encoded starter Python code
- `?b64=` — URL-safe Base64 starter Python code (recommended for multi-line scripts)
- `?title=` — Header title shown in the embed bar
- `?autorun=1` — Automatically runs the code as soon as the IDE loads
- `?packages=sympy,rich` — Ensures specified packages are installed once in the shared public environment
- `?hidePackages=1` — Hides the Libraries tab for a minimal editor + output view

It also supports **two-way communication** with your parent page via `postMessage`:
- **Host → IDE (`pystudio:setCode`)**: Push starter code or exercises into the iframe after it emits `pystudio:ready`:
  ```js
  iframe.contentWindow.postMessage({
    type: "pystudio:setCode",
    title: "Lesson 2: Loops",
    code: "for n in range(5):\n    print(n * n)",
    autorun: true
  }, "*");
  ```
- **IDE → Host (`pystudio:result`)**: Receive execution results (`status`, `exit_code`, `duration_ms`, `stdout`, `stderr`, `rich_outputs`) for automated grading or progress tracking.

---

### 3. Interactive Docs & Live Tester

Not sure where to start? Head over to:

**[http://127.0.0.1:3000/docs](http://127.0.0.1:3000/docs)** (or click **Embed & API** in the top navigation bar of the main IDE).

This is a live playground where you can:
- Test the W3Schools-style **"Try it Yourself »"** widget live
- Explore and test `POST /api/public/run` with custom code and `stdin`
- Install and inspect libraries in the **Public Shared Environment** without logging in
- Copy ready-to-use HTML, PHP, and JavaScript integration snippets for your own site

---

### 4. Zero-Auth Public REST & WebSocket API

If you are building your own UI or grading backend, you can call the Python Execution Provider directly (on port `:8100`, or proxied through PHP on `:8080`) with **no authentication or API keys required**:

#### Run Python Code (`POST /api/public/run`)
```js
const res = await fetch("http://127.0.0.1:8100/api/public/run", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    code: "name = input().strip()\nprint(f'Hello, {name}!')",
    stdin: "Sara\n",
    packages: ["rich"] // optional: installed once and reused by future runs
  })
});
const data = await res.json();
// { ok, status, exit_code, duration_ms, stdout, stderr, rich_outputs }
```

#### PHP Integration Example (`POST /api/public/run`)
```php
<?php
$ch = curl_init("http://127.0.0.1:8080/api/public/run");
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_POST => true,
    CURLOPT_HTTPHEADER => ["Content-Type: application/json"],
    CURLOPT_POSTFIELDS => json_encode([
        "code" => "import numpy as np\nprint(np.mean([10, 20, 30]))",
        "stdin" => ""
    ]),
]);
$result = json_decode(curl_exec($ch), true);
echo $result["stdout"];
```

#### Shared Public Environment Endpoints
- `GET /api/public/health` — Runner status and count of installed public packages
- `GET /api/public/packages` — List installed libraries and shared pip wheel cache telemetry
- `POST /api/public/packages/install` — Body: `{ "packages": ["sympy", "faker"] }`
- `POST /api/public/packages/uninstall` — Body: `{ "package": "faker" }`
- `WebSocket ws://127.0.0.1:8100/ws/public/run` — Real-time streaming `stdout`/`stderr`, interactive `stdin`, and live Matplotlib/DataFrame output capture

---

## Architecture

| Service | Directory | Port | Purpose |
| --- | --- | --- | --- |
| **Next.js IDE & Embed UI** | `apps/web` | `3000` | Monaco Editor workbench (`/`), embeddable student IDE (`/embed`), live API docs (`/docs`), drop-in widget SDK (`/embed.js`), optional project dashboard (`/dashboard`) & share links (`/s/[token]`) |
| **Python Execution Runner** | `services/python-runner` | `8100` | FastAPI + WebSocket engine managing the persistent public `base_venv`, shared pip wheel cache (`workspaces/shared_cache/pip`), Matplotlib/Pandas rich output hooks, and local/Docker execution |
| **PHP 8 REST API** | `services/php-api` | `8080` | Core PHP 8 API proxying `/api/public/*` and optionally managing MySQL projects, files, and execution history |
| **MySQL / MariaDB** | `database/schema.sql` | `3306` / `3307` | Optional persistence for saved multi-file projects and execution logs |

### Install Once, Reuse Everywhere
1. Common scientific libraries (`numpy`, `pandas`, `matplotlib`, `scipy`, `requests`, `tabulate`, `pillow`) are pre-installed in `workspaces/base_venv`.
2. Any library installed via `/docs`, `/embed`, `/`, or `POST /api/public/packages/install` uses `workspaces/shared_cache/pip` and saves permanently into `workspaces/base_venv` (tracked in `workspaces/public_requirements.txt`).
3. Every student run executes directly against that persistent environment without reinstalling dependencies.

---

## Running Locally (Manual Setup)

1. **Configure environment**
   ```bash
   cp .env.example .env
   ```
   *(Update `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASS` in `.env` if using MySQL-backed saved projects.)*

2. **Start the Python Execution Runner (`:8100`)**
   ```bash
   cd services/python-runner
   pip install -r requirements.txt
   python -m uvicorn app.main:app --host 127.0.0.1 --port 8100
   ```
   > **Note:** On the first startup, `workspaces/base_venv` is created automatically. To pre-install core data-science libraries once:
   > `workspaces/base_venv/Scripts/python -m pip install numpy pandas matplotlib scipy requests tabulate pillow` (Linux/macOS: `workspaces/base_venv/bin/python`).

3. **Start the Next.js Frontend (`:3000`)**
   ```bash
   cd apps/web
   npm install
   npm run dev -- --turbopack --port 3000
   ```
   > `/embed`, `/docs`, and `/embed.js` work immediately with just the Python Runner + Next.js running!

4. *(Optional)* **Start MySQL + PHP 8 API (`:8080`)** for saved projects & PHP proxy routes:
   - Import `database/schema.sql` into MySQL/MariaDB.
   - Start PHP:
     ```bash
     php -S 127.0.0.1:8080 -t services/php-api/public services/php-api/public/index.php
     ```

---

## Production Deployment (Docker)

For untrusted public student traffic on a Linux host, run with `EXECUTION_MODE=docker` via the included Docker Compose stack (`--network=none` during execution, non-root `10001:10001`, CPU/RAM/PID limits, and execution timeouts):

```bash
docker compose -f docker/docker-compose.yml up --build
```
