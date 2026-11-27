(function (global) {
  "use strict";

  var scriptEl = document.currentScript;
  var scriptUrl = scriptEl && scriptEl.src ? new URL(scriptEl.src) : new URL(window.location.href);
  var defaultIdeOrigin = scriptUrl.origin;
  var defaultRunnerUrl =
    (scriptEl && scriptEl.getAttribute("data-runner")) ||
    scriptUrl.protocol + "//" + scriptUrl.hostname + ":8100";

  var styleInjected = false;
  function injectStyles() {
    if (styleInjected) return;
    styleInjected = true;
    var css = [
      ".pystudio-card{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#0F172A;border:1px solid rgba(255,255,255,0.1);border-radius:12px;padding:18px 20px;margin:16px 0;color:#F8FAFC;box-shadow:0 10px 30px rgba(0,0,0,0.28)}",
      ".pystudio-card-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}",
      ".pystudio-card-title{font-size:16px;font-weight:600;color:#F8FAFC;margin:0}",
      ".pystudio-card-badge{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;color:#34D399;background:rgba(16,185,129,0.12);border:1px solid rgba(16,185,129,0.3);padding:3px 9px;border-radius:999px}",
      ".pystudio-code-box{background:#090D16;border:1px solid rgba(255,255,255,0.08);border-left:4px solid #10B981;border-radius:8px;padding:14px 16px;overflow-x:auto;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px;line-height:1.6;color:#E2E8F0;white-space:pre;margin:0}",
      ".pystudio-actions{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-top:14px}",
      ".pystudio-btn-try{background:#059669;color:#FFFFFF;border:none;border-radius:8px;padding:9px 16px;font-size:13px;font-weight:600;cursor:pointer;transition:transform .15s ease,background-color .15s ease}",
      ".pystudio-btn-try:hover{background:#10B981;transform:translateY(-1px)}",
      ".pystudio-btn-run{background:rgba(99,102,241,0.16);color:#C7D2FE;border:1px solid rgba(129,140,248,0.35);border-radius:8px;padding:8px 14px;font-size:13px;font-weight:600;cursor:pointer;transition:background-color .15s ease}",
      ".pystudio-btn-run:hover{background:rgba(99,102,241,0.28)}",
      ".pystudio-inline-out{margin-top:12px;background:#090D16;border:1px solid rgba(255,255,255,0.08);border-radius:8px;padding:12px 14px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;line-height:1.55;color:#CBD5E1;white-space:pre-wrap;display:none}",
      ".pystudio-modal-backdrop{position:fixed;inset:0;z-index:999999;background:rgba(9,13,22,0.82);backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;padding:16px}",
      ".pystudio-modal-shell{width:min(1200px,100%);height:min(86vh,820px);background:#090D16;border:1px solid rgba(255,255,255,0.14);border-radius:16px;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 24px 64px rgba(0,0,0,0.65)}",
      ".pystudio-modal-bar{display:flex;align-items:center;justify-content:space-between;padding:10px 16px;background:#0F172A;border-bottom:1px solid rgba(255,255,255,0.08);color:#E2E8F0;font-family:system-ui,sans-serif;font-size:13px;font-weight:600}",
      ".pystudio-modal-close{background:rgba(255,255,255,0.08);color:#CBD5E1;border:none;border-radius:8px;padding:5px 12px;font-size:12px;cursor:pointer}",
      ".pystudio-modal-close:hover{background:rgba(244,63,94,0.25);color:#FDA4AF}"
    ].join("");
    var st = document.createElement("style");
    st.textContent = css;
    document.head.appendChild(st);
  }

  function decodeHtmlEntities(str) {
    var txt = document.createElement("textarea");
    txt.innerHTML = str;
    return txt.value;
  }

  function encodeB64Utf8(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  var PyStudio = {
    ideOrigin: defaultIdeOrigin,
    runnerUrl: defaultRunnerUrl,

    run: async function (opts) {
      var res = await fetch(PyStudio.runnerUrl + "/api/public/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: opts && opts.code != null ? opts.code : undefined,
          files: opts && opts.files ? opts.files : undefined,
          entrypoint: (opts && opts.entrypoint) || "main.py",
          stdin: (opts && opts.stdin) || "",
          packages: opts && opts.packages ? opts.packages : undefined,
          timeout_sec: opts && opts.timeout_sec ? opts.timeout_sec : undefined
        })
      });
      var data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error || "Execution failed");
      return data;
    },

    packages: async function () {
      var res = await fetch(PyStudio.runnerUrl + "/api/public/packages");
      return await res.json();
    },

    installPackages: async function (packages) {
      var res = await fetch(PyStudio.runnerUrl + "/api/public/packages/install", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packages: Array.isArray(packages) ? packages : [packages] })
      });
      var data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.error || "Install failed");
      return data;
    },

    buildEmbedUrl: function (opts) {
      var params = new URLSearchParams();
      if (opts && opts.title) params.set("title", opts.title);
      if (opts && opts.autorun) params.set("autorun", "1");
      if (opts && opts.packages && opts.packages.length) {
        params.set("packages", opts.packages.join(","));
      }
      if (opts && opts.code && opts.code.length < 1800) {
        params.set("b64", encodeB64Utf8(opts.code));
      }
      return PyStudio.ideOrigin + "/embed?" + params.toString();
    },

    mount: function (target, opts) {
      var host = typeof target === "string" ? document.querySelector(target) : target;
      if (!host) throw new Error("PyStudio mount target not found");
      var iframe = document.createElement("iframe");
      iframe.src = PyStudio.buildEmbedUrl(opts || {});
      iframe.style.width = "100%";
      iframe.style.height = (opts && opts.height) || "540px";
      iframe.style.border = "1px solid rgba(255,255,255,0.1)";
      iframe.style.borderRadius = "12px";
      iframe.style.background = "#090D16";
      iframe.allow = "clipboard-write";

      if (opts && opts.code) {
        var onMsg = function (ev) {
          if (ev.source === iframe.contentWindow && ev.data && ev.data.type === "pystudio:ready") {
            iframe.contentWindow.postMessage(
              {
                type: "pystudio:setCode",
                code: opts.code,
                files: opts.files || null,
                title: opts.title || "Python Sandbox",
                autorun: Boolean(opts.autorun),
                packages: opts.packages || []
              },
              "*"
            );
            window.removeEventListener("message", onMsg);
          }
        };
        window.addEventListener("message", onMsg);
      }

      host.innerHTML = "";
      host.appendChild(iframe);
      return iframe;
    },

    open: function (opts) {
      injectStyles();
      var backdrop = document.createElement("div");
      backdrop.className = "pystudio-modal-backdrop";

      var shell = document.createElement("div");
      shell.className = "pystudio-modal-shell";

      var bar = document.createElement("div");
      bar.className = "pystudio-modal-bar";
      var label = document.createElement("span");
      label.textContent = (opts && opts.title) || "PyStudio — Try it Yourself";
      var closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "pystudio-modal-close";
      closeBtn.textContent = "Close ✕";
      bar.appendChild(label);
      bar.appendChild(closeBtn);

      var body = document.createElement("div");
      body.style.flex = "1";
      body.style.minHeight = "0";
      shell.appendChild(bar);
      shell.appendChild(body);
      backdrop.appendChild(shell);
      document.body.appendChild(backdrop);

      var close = function () {
        if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
        document.removeEventListener("keydown", onEsc);
      };
      var onEsc = function (e) {
        if (e.key === "Escape") close();
      };
      closeBtn.onclick = close;
      backdrop.onclick = function (e) {
        if (e.target === backdrop) close();
      };
      document.addEventListener("keydown", onEsc);

      PyStudio.mount(body, {
        code: (opts && opts.code) || "",
        files: (opts && opts.files) || null,
        title: (opts && opts.title) || "Python Sandbox",
        autorun: opts && opts.autorun !== false,
        packages: (opts && opts.packages) || [],
        height: "100%"
      });
    },

    scan: function (root) {
      injectStyles();
      var nodes = (root || document).querySelectorAll(".pystudio-example, [data-pystudio]");
      nodes.forEach(function (el) {
        if (el.getAttribute("data-pystudio-mounted") === "1") return;
        el.setAttribute("data-pystudio-mounted", "1");

        var codeEl = el.querySelector("code, pre") || el;
        var rawCode = decodeHtmlEntities(codeEl.textContent || "").replace(/^\n+|\n+$/g, "");
        var title = el.getAttribute("data-title") || "Example";
        var pkgsAttr = el.getAttribute("data-packages") || "";
        var packages = pkgsAttr
          ? pkgsAttr.split(",").map(function (s) { return s.trim(); }).filter(Boolean)
          : [];

        var card = document.createElement("div");
        card.className = "pystudio-card";

        var head = document.createElement("div");
        head.className = "pystudio-card-head";
        var hTitle = document.createElement("h3");
        hTitle.className = "pystudio-card-title";
        hTitle.textContent = title;
        var badge = document.createElement("span");
        badge.className = "pystudio-card-badge";
        badge.textContent = "Public Python 3.12";
        head.appendChild(hTitle);
        head.appendChild(badge);

        var pre = document.createElement("pre");
        pre.className = "pystudio-code-box";
        pre.textContent = rawCode;

        var actions = document.createElement("div");
        actions.className = "pystudio-actions";

        var tryBtn = document.createElement("button");
        tryBtn.type = "button";
        tryBtn.className = "pystudio-btn-try";
        tryBtn.textContent = "Try it Yourself \u00bb";
        tryBtn.onclick = function () {
          PyStudio.open({ code: rawCode, title: title, packages: packages, autorun: true });
        };

        var quickBtn = document.createElement("button");
        quickBtn.type = "button";
        quickBtn.className = "pystudio-btn-run";
        quickBtn.textContent = "\u25b6 Run Inline";

        var outBox = document.createElement("div");
        outBox.className = "pystudio-inline-out";

        quickBtn.onclick = async function () {
          outBox.style.display = "block";
          outBox.style.color = "#94A3B8";
          outBox.textContent = "Running in Public Python 3.12...";
          quickBtn.disabled = true;
          try {
            var res = await PyStudio.run({ code: rawCode, packages: packages });
            outBox.innerHTML = "";
            if (res.stdout) {
              var outTxt = document.createElement("div");
              outTxt.style.color = "#E2E8F0";
              outTxt.textContent = res.stdout;
              outBox.appendChild(outTxt);
            }
            if (res.stderr) {
              var errTxt = document.createElement("div");
              errTxt.style.color = "#FDA4AF";
              errTxt.textContent = res.stderr;
              outBox.appendChild(errTxt);
            }
            if (res.rich_outputs && res.rich_outputs.length) {
              res.rich_outputs.forEach(function (item) {
                if (item.type === "image" && item.data_url) {
                  var img = document.createElement("img");
                  img.src = item.data_url;
                  img.alt = item.title || "Plot";
                  img.style.maxWidth = "100%";
                  img.style.borderRadius = "8px";
                  img.style.marginTop = "10px";
                  outBox.appendChild(img);
                }
              });
            }
            if (!res.stdout && !res.stderr && (!res.rich_outputs || !res.rich_outputs.length)) {
              outBox.textContent = "(Finished with exit code " + res.exit_code + ")";
            }
          } catch (err) {
            outBox.style.color = "#FDA4AF";
            outBox.textContent = "Error: " + (err && err.message ? err.message : String(err));
          } finally {
            quickBtn.disabled = false;
          }
        };

        actions.appendChild(tryBtn);
        actions.appendChild(quickBtn);

        card.appendChild(head);
        card.appendChild(pre);
        card.appendChild(actions);
        card.appendChild(outBox);

        el.innerHTML = "";
        el.appendChild(card);
      });
    }
  };

  global.PyStudio = PyStudio;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { PyStudio.scan(); });
  } else {
    PyStudio.scan();
  }
})(window);

