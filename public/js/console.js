/* KLIEO console — shared by the home page terminal and the full terminal page.
   KlieoConsole.mount({ body, form, input, badge, chips, persist, onStats, onResult }) */
(function () {
  "use strict";
  var SITE = window.KLIEO_SITE || {};
  var API = (SITE.apiBase || "").replace(/\/$/, "");
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function api(path, opts) {
    return fetch(API + path, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error(j.error || "HTTP " + r.status);
        return j;
      });
    });
  }
  function store(kind, key, val) {
    try {
      var s = window[kind];
      if (val === undefined) return JSON.parse(s.getItem(key) || "null");
      s.setItem(key, JSON.stringify(val));
    } catch (e) { return null; }
  }

  function mount(o) {
    var body = o.body, form = o.form, input = o.input, badge = o.badge;
    var busy = false;
    var chatHistory = (o.persist && store("sessionStorage", "klieo:chat")) || [];
    var past = (o.persist && store("localStorage", "klieo:past")) || [];
    var pastIdx = past.length;

    function line(text, cls) {
      var d = document.createElement("div");
      d.className = "ln " + (cls || "");
      d.textContent = text;
      body.appendChild(d);
      body.scrollTop = body.scrollHeight;
      return d;
    }
    function wait(ms) { return new Promise(function (r) { setTimeout(r, reduced ? 0 : ms); }); }
    function type(text, cls) {
      var d = line("", (cls || "") + " caret"), i = 0, step = Math.max(1, Math.round(text.length / 400));
      return new Promise(function (res) {
        (function tick() {
          if (reduced) i = text.length;
          d.textContent = text.slice(0, i); body.scrollTop = body.scrollHeight;
          if (i < text.length) { i += step; setTimeout(tick, 12 + Math.random() * 14); } else { d.classList.remove("caret"); res(); }
        })();
      });
    }
    function clear() { while (body.firstChild) body.removeChild(body.firstChild); }

    function run(q) {
      q = (q || "").trim();
      if (busy || !q) return Promise.resolve();
      past.push(q); past = past.slice(-100); pastIdx = past.length;
      if (o.persist) store("localStorage", "klieo:past", past);
      var low = q.toLowerCase();
      if (low === "clear" || low === "cls") { clear(); return Promise.resolve(); }
      if (low === "forget") {
        chatHistory = []; if (o.persist) store("sessionStorage", "klieo:chat", chatHistory);
        line("❯ " + q, "u"); line("conversation context cleared (the chronicle is untouched).", "sys"); line("");
        return Promise.resolve();
      }
      busy = true; input.disabled = true;
      line("❯ " + q, "u");
      var pending = line("  …", "sys pending");
      return api("/api/terminal", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input: q, history: chatHistory.slice(-8) }) })
        .then(function (res) {
          body.removeChild(pending);
          var p = Promise.resolve();
          (res.lines || []).forEach(function (l, i) {
            p = p.then(function () { return wait(i ? 60 : 0); }).then(function () { line(l.text, l.cls); });
          });
          return p.then(function () {
            if (res.muse) {
              chatHistory.push({ role: "user", content: q }, { role: "assistant", content: res.muse });
              chatHistory = chatHistory.slice(-16);
              if (o.persist) store("sessionStorage", "klieo:chat", chatHistory);
              return type("“" + res.muse + "”", "muse");
            }
          }).then(function () { if (o.onResult) o.onResult(q, res); });
        })
        .catch(function (err) {
          if (pending.parentNode) body.removeChild(pending);
          line(/fetch|network/i.test(err.message)
            ? "✗ The KLIEO server did not answer (" + (API || location.origin) + "/api). Check the deployment and reload."
            : "✗ " + err.message, "err");
        })
        .then(function () { line(""); busy = false; input.disabled = false; input.focus({ preventScroll: true }); });
    }

    form.addEventListener("submit", function (e) { e.preventDefault(); var q = input.value; input.value = ""; run(q); });
    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowUp" && pastIdx > 0) { pastIdx--; input.value = past[pastIdx]; e.preventDefault(); }
      else if (e.key === "ArrowDown") { pastIdx = Math.min(past.length, pastIdx + 1); input.value = past[pastIdx] || ""; e.preventDefault(); }
      else if (e.key === "l" && e.ctrlKey) { e.preventDefault(); clear(); }
    });
    (o.chips || []).forEach(function (b) {
      b.addEventListener("click", function () {
        if (b.dataset.fill != null) { input.value = b.dataset.fill; input.focus(); }
        else run(b.dataset.cmd || b.textContent);
      });
    });

    line("KLIEO QUANTUM · MCP console", "sys");
    var ready = api("/api/stats").then(function (st) {
      if (badge) { badge.textContent = "live"; badge.className = "term-badge live"; }
      line("bound to " + st.network.name + (st.network.ok ? " · block " + st.network.block.toLocaleString("en-US") : " · RPC unreachable") + " · oracle " + (st.oracle ? "ready" : "not configured") + " · memory " + (st.memory || "file"), "sys");
      if (st.memory === "ephemeral") line("note: no Redis configured — chronicle memory resets when the server sleeps", "sys");
      return st;
    }, function () {
      if (badge) { badge.textContent = "offline"; badge.className = "term-badge off"; }
      line("server unreachable — the /api backend is not running on this host", "err");
      return null;
    }).then(function (st) {
      line("type `help` to begin" + (o.persist ? " · ↑/↓ history · ctrl+L clear · `forget` resets the conversation" : "") + ".", "sys");
      line("");
      if (o.onStats) o.onStats(st);
      return st;
    });

    return { run: run, clear: clear, line: line, ready: ready, transcript: function () { return Array.prototype.map.call(body.children, function (n) { return n.textContent; }).join("\n"); } };
  }

  window.KlieoConsole = { mount: mount, api: api, API: API };
})();
