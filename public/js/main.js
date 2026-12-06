/* KLIEO QUANTUM — page interactions (classic script; the 3D temple loads as a module) */
(function () {
  "use strict";
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---------------- INTRO ---------------- */
  var intro = $("#intro");
  var word = $("[data-split]", intro);
  word.innerHTML = word.textContent.split("").map(function (c, i) {
    return '<span class="ch" style="animation-delay:' + (0.9 + i * 0.16) + "s, " + (2.4 + i * 0.05) + 's">' + c + "</span>";
  }).join("");

  // drifting dust like the intro film
  (function dust() {
    var c = $("#intro-dust"), ctx = c.getContext("2d"), dpr = Math.min(devicePixelRatio || 1, 2), P = [];
    function size() { c.width = innerWidth * dpr; c.height = innerHeight * dpr; }
    size(); addEventListener("resize", size);
    for (var i = 0; i < 90; i++) P.push({ x: Math.random(), y: Math.random(), r: Math.random() * 1.6 + .3, v: Math.random() * .00025 + .00005, a: Math.random() * .5 + .15 });
    (function tick() {
      if (intro.classList.contains("gone")) return;
      ctx.clearRect(0, 0, c.width, c.height);
      P.forEach(function (p) {
        p.y -= p.v; p.x += Math.sin(p.y * 20) * .0002; if (p.y < 0) p.y = 1;
        ctx.beginPath(); ctx.fillStyle = "rgba(120,100,60," + p.a + ")";
        ctx.arc(p.x * c.width, p.y * c.height, p.r * dpr, 0, 6.283); ctx.fill();
      });
      requestAnimationFrame(tick);
    })();
  })();

  var introClosed = false;
  function closeIntro() {
    if (introClosed) return; introClosed = true;
    intro.classList.add("done");
    document.body.classList.remove("is-loading");
    setTimeout(function () { intro.classList.add("gone"); intro.remove(); }, 1500);
    window.dispatchEvent(new Event("klieo:enter"));
  }
  $(".intro-skip").addEventListener("click", closeIntro);
  addEventListener("keydown", function (e) { if (!introClosed && (e.key === "Enter" || e.key === "Escape")) closeIntro(); });
  setTimeout(closeIntro, reduced ? 600 : 5200);
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  scrollTo(0, 0);

  /* ---------------- 3D TEMPLE ---------------- */
  import(new URL("js/temple.js", document.baseURI).href).then(function (m) { m.start(); }).catch(function (err) {
    console.warn("Temple scene unavailable, using still fallback.", err);
    document.documentElement.classList.add("no-webgl");
  });

  /* ---------------- NAV ---------------- */
  var nav = $("#nav");
  var heroCopy = $("#hero-copy"), hint = $("#scroll-hint"), white = $("#whiteout"), hero = $("#hero");
  function onScroll() {
    var y = scrollY;
    nav.classList.toggle("scrolled", y > innerHeight * 2.2);
    var span = hero.offsetHeight - innerHeight;
    var p = Math.max(0, Math.min(1, y / span));
    window.__klieoProgress = p;
    heroCopy.style.opacity = String(Math.max(0, 1 - p * 3.2));
    heroCopy.style.transform = "translateY(" + (-p * 120) + "px) scale(" + (1 + p * .25) + ")";
    hint.style.opacity = String(Math.max(0, 1 - p * 8));
    white.style.opacity = String(Math.max(0, Math.min(1, (p - .72) / .26)));
    scrub();
    cinema();
  }
  addEventListener("scroll", onScroll, { passive: true });

  /* ---------------- REVEAL ---------------- */
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (e.isIntersecting) {
        var el = e.target, sib = $$(".reveal", el.parentElement), idx = sib.indexOf(el);
        el.style.transitionDelay = Math.min(idx, 6) * 0.08 + "s";
        el.classList.add("in"); io.unobserve(el);
      }
    });
  }, { threshold: 0.18, rootMargin: "0px 0px -6% 0px" });
  $$(".reveal").forEach(function (el) { io.observe(el); });

  function countUp(el) {
    var to = parseFloat(el.dataset.count), dec = +(el.dataset.decimals || 0), suf = el.dataset.suffix || "", t0 = performance.now(), dur = 1800;
    (function f(t) {
      var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = (to * e).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec }) + suf;
      if (k < 1) requestAnimationFrame(f);
    })(t0);
  }

  /* ---------------- SCROLL-LIT TEXT ---------------- */
  var scrubEl = $("#scrub-text");
  var golden = ["KLIEO", "QUANTUM", "muse", "Elysium,", "Elysium", "Model", "Context", "Protocol."];
  scrubEl.innerHTML = scrubEl.textContent.trim().split(/\s+/).map(function (w) {
    return '<span class="w' + (golden.indexOf(w) > -1 ? " gold" : "") + '">' + w + "</span>";
  }).join(" ");
  var words = $$(".w", scrubEl);
  function scrub() {
    var r = scrubEl.getBoundingClientRect();
    var k = (innerHeight * 0.85 - r.top) / (r.height + innerHeight * 0.35);
    var n = Math.floor(Math.max(0, Math.min(1, k)) * words.length * 1.05);
    for (var i = 0; i < words.length; i++) words[i].classList.toggle("lit", i < n);
  }

  /* ---------------- CINEMA PARALLAX + PETALS ---------------- */
  var cinemaSec = $("#introducing"), vid = $(".cinema-video");
  function cinema() {
    var r = cinemaSec.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) return;
    var k = (r.top + r.height / 2 - innerHeight / 2) / innerHeight;
    vid.style.transform = "scale(1.12) translateY(" + (k * 6) + "%)";
  }
  if (!reduced) {
    var petals = $(".petals");
    for (var i = 0; i < 26; i++) {
      var s = document.createElement("i");
      s.className = "petal";
      s.style.left = Math.random() * 100 + "%";
      s.style.setProperty("--dx", (Math.random() * 260 - 60) + "px");
      s.style.animationDuration = 9 + Math.random() * 10 + "s";
      s.style.animationDelay = -Math.random() * 18 + "s";
      s.style.transform = "scale(" + (0.6 + Math.random() * 0.9) + ")";
      petals.appendChild(s);
    }
  }

  /* ---------------- API ---------------- */
  var SITE = window.KLIEO_SITE || {};
  var API = (SITE.apiBase || "").replace(/\/$/, "");
  function api(path, opts) {
    return fetch(API + path, opts).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    });
  }

  /* ---------------- LIVE STATS ---------------- */
  var statEls = {};
  $$("[data-stat]").forEach(function (el) { statEls[el.dataset.stat] = el; });
  var netLive = $("#net-live");
  var statsShown = false;
  function setStat(key, val, animate) {
    var el = statEls[key]; if (!el) return;
    if (typeof val !== "number") { el.textContent = val; return; }
    if (animate) { el.dataset.count = val; countUp(el); } else el.textContent = val.toLocaleString("en-US");
  }
  function loadStats() {
    return api("/api/stats").then(function (st) {
      var first = !statsShown; statsShown = true;
      setStat("tools", st.tools, first);
      setStat("chronicles", st.chronicles, first);
      if (st.network.ok) {
        setStat("block", st.network.block, first);
        netLive.className = "net-live ok";
        netLive.lastElementChild.textContent = st.network.name + " · chain " + st.network.chainId + " · block " + st.network.block.toLocaleString("en-US");
      } else {
        setStat("block", "offline");
        netLive.className = "net-live down";
        netLive.lastElementChild.textContent = st.network.name + " RPC unreachable";
      }
      return st;
    }).catch(function () {
      ["tools", "chronicles", "block"].forEach(function (k) { setStat(k, "—"); });
      netLive.className = "net-live down";
      netLive.lastElementChild.textContent = "KLIEO server offline";
      return null;
    });
  }
  var statsPromise = loadStats();
  setInterval(loadStats, 15000);

  /* ---------------- TERMINAL (live) ---------------- */
  var body = $("#term-body"), form = $("#term-form"), input = $("#term-in"), badge = $("#term-badge");
  var busy = false, chatHistory = [], past = [], pastIdx = 0;
  function line(text, cls) { var d = document.createElement("div"); d.className = "ln " + (cls || ""); d.textContent = text; body.appendChild(d); body.scrollTop = body.scrollHeight; return d; }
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
  function run(q) {
    q = (q || "").trim();
    if (busy || !q) return;
    if (q.toLowerCase() === "clear") { body.textContent = ""; return; }
    busy = true; input.disabled = true;
    past.push(q); pastIdx = past.length;
    line("❯ " + q, "u");
    var pending = line("  …", "sys");
    api("/api/terminal", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input: q, history: chatHistory.slice(-8) }) })
      .then(function (res) {
        body.removeChild(pending);
        var p = Promise.resolve();
        (res.lines || []).forEach(function (l, i) {
          p = p.then(function () { return wait(i ? 90 : 0); }).then(function () { line(l.text, l.cls); });
        });
        return p.then(function () {
          if (res.muse) {
            chatHistory.push({ role: "user", content: q }, { role: "assistant", content: res.muse });
            return type("“" + res.muse + "”", "muse");
          }
        }).then(function () { if (/^remember\b/i.test(q)) loadStats(); });
      })
      .catch(function () {
        if (pending.parentNode) body.removeChild(pending);
        line("✗ The KLIEO server did not answer (" + (API || location.origin) + "/api). Check the deployment and reload.", "err");
      })
      .then(function () { line(""); busy = false; input.disabled = false; input.focus({ preventScroll: true }); });
  }
  form.addEventListener("submit", function (e) { e.preventDefault(); var q = input.value; input.value = ""; run(q); });
  input.addEventListener("keydown", function (e) {
    if (e.key === "ArrowUp" && pastIdx > 0) { pastIdx--; input.value = past[pastIdx]; e.preventDefault(); }
    else if (e.key === "ArrowDown") { pastIdx = Math.min(past.length, pastIdx + 1); input.value = past[pastIdx] || ""; e.preventDefault(); }
  });
  $$(".term-chips button").forEach(function (b) {
    b.addEventListener("click", function () {
      if (b.dataset.fill) { input.value = b.dataset.fill; input.focus(); }
      else run(b.textContent);
    });
  });
  line("KLIEO QUANTUM · MCP console", "sys");
  statsPromise.then(function (st) {
    if (st) {
      badge.textContent = "live"; badge.className = "term-badge live";
      line("bound to " + st.network.name + (st.network.ok ? " · block " + st.network.block.toLocaleString("en-US") : " · RPC unreachable") + " · oracle " + (st.oracle ? "ready" : "not configured") + " · memory " + (st.memory || "file"), "sys");
      if (st.memory === "ephemeral") line("note: no Redis configured — chronicle memory resets when the server sleeps", "sys");
    } else {
      badge.textContent = "offline"; badge.className = "term-badge off";
      line("server unreachable — the /api backend is not running on this host", "err");
    }
    line("type `help` to begin.", "sys");
    line("");
  });

  /* ---------------- CONNECT / LINKS / NAV ---------------- */
  var origin = API || (location.protocol.indexOf("http") === 0 ? location.origin : "http://localhost:8787");
  $("#mcp-url").textContent = JSON.stringify(origin + "/mcp");
  if (SITE.xUrl) { var x = $("#x-link"); x.href = SITE.xUrl; x.hidden = false; }
  var toggle = $("#nav-toggle");
  toggle.addEventListener("click", function () {
    var open = !nav.classList.contains("open");
    nav.classList.toggle("open", open); toggle.setAttribute("aria-expanded", String(open));
  });
  $$("#nav-links a").forEach(function (a) { a.addEventListener("click", function () { nav.classList.remove("open"); toggle.setAttribute("aria-expanded", "false"); }); });

  /* ---------------- COPY ---------------- */
  $("#copy-btn").addEventListener("click", function () {
    var b = this;
    var text = $("#mcp-config").innerText;
    var done = function () { b.textContent = "Copied ✓"; setTimeout(function () { b.textContent = "Copy"; }, 1600); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done);
    else { var t = document.createElement("textarea"); t.value = text; document.body.appendChild(t); t.select(); document.execCommand("copy"); document.body.removeChild(t); done(); }
  });

  onScroll();
})();
