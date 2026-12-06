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
        var b = $("[data-count]", el) || (el.matches("[data-count]") ? el : null);
        if (b) countUp(b);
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

  /* ---------------- TERMINAL (simulated) ---------------- */
  var body = $("#term-body"), form = $("#term-form"), input = $("#term-in");
  var busy = false, block = 1284031 + Math.floor((Date.now() / 6000) % 5000);
  function line(text, cls) { var d = document.createElement("div"); d.className = "ln " + (cls || ""); d.textContent = text; body.appendChild(d); body.scrollTop = body.scrollHeight; return d; }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, reduced ? 0 : ms); }); }
  function type(text, cls) {
    var d = line("", (cls || "") + " caret"), i = 0;
    return new Promise(function (res) {
      (function step() {
        if (reduced) { d.textContent = text; i = text.length; }
        d.textContent = text.slice(0, i); body.scrollTop = body.scrollHeight;
        if (i++ < text.length) setTimeout(step, 14 + Math.random() * 18); else { d.classList.remove("caret"); res(); }
      })();
    });
  }
  var scripts = {
    help: [
      ["sys", "available invocations:"],
      ["", "  tools        — list the muse's MCP tools"],
      ["", "  status       — read Elysium network state"],
      ["", "  recall       — recall a chronicle from memory"],
      ["", "  council      — convene specialist sub-agents"],
      ["", "  …or ask anything in plain words."]
    ],
    tools: [
      ["tool", "→ tools/list"],
      ["ok", "✓ 6 tools bound from klieo-quantum"],
      ["", "  klieo.chronicle.recall   klieo.oracle.reason"],
      ["", "  klieo.mcp.bind           klieo.council.convene"],
      ["", "  elysium.tx.simulate      elysium.attest.write"],
      ["muse", "“Six gifts, and all of them yours to call.”"]
    ],
    status: function () {
      block += 3 + Math.floor(Math.random() * 6);
      return [
        ["tool", "→ tools/call elysium.network.status"],
        ["ok", "✓ { network: \"elysium\", block: " + block.toLocaleString("en-US") + ", finality: \"sealed\", peers: " + (96 + Math.floor(Math.random() * 30)) + " }"],
        ["muse", "“The fields of Elysium are calm. Every block is sealed.”"]
      ];
    },
    recall: [
      ["tool", "→ tools/call klieo.chronicle.recall { query: \"last ritual\" }"],
      ["ok", "✓ chronicle #0x7a3…e91 · attested on Elysium"],
      ["", "  intent: rebalance treasury · outcome: simulated, awaiting consent"],
      ["muse", "“I remember. You asked me to wait for your word before acting.”"]
    ],
    council: [
      ["tool", "→ tools/call klieo.council.convene { agents: 3 }"],
      ["sys", "  ◆ Historian  — gathering context…"],
      ["sys", "  ◆ Strategist — reasoning across 12 paths…"],
      ["sys", "  ◆ Guardian   — checking risk & consent…"],
      ["ok", "✓ council verdict reached in 3 rounds"],
      ["muse", "“Three voices, one answer. Shall I write it to the chronicle?”"]
    ]
  };
  var aliases = { "tools/list": "tools", "list tools": "tools", "elysium status": "status", "recall chronicle": "recall", "convene council": "council" };
  function respond(q) {
    var key = aliases[q.toLowerCase()] || q.toLowerCase().split(" ")[0];
    var s = scripts[key];
    if (typeof s === "function") s = s();
    if (!s) s = [
      ["tool", "→ tools/call klieo.oracle.reason { prompt: " + JSON.stringify(q.slice(0, 60)) + " }"],
      ["sys", "  collapsing " + (6 + Math.floor(Math.random() * 10)) + " reasoning paths…"],
      ["muse", "“This is a preview of my voice. Bind me to your MCP client and I will answer in full.”"]
    ];
    return s;
  }
  function run(q) {
    if (busy || !q) return; busy = true;
    line("❯ " + q, "u");
    var steps = respond(q.trim());
    var p = Promise.resolve();
    steps.forEach(function (s, i) {
      p = p.then(function () { return wait(i === 0 ? 220 : 380); }).then(function () { return s[0] === "muse" ? type(s[1], "muse") : line(s[1], s[0]); });
    });
    p.then(function () { line(""); busy = false; });
  }
  form.addEventListener("submit", function (e) { e.preventDefault(); var q = input.value.trim(); input.value = ""; run(q); });
  $$(".term-chips button").forEach(function (b) { b.addEventListener("click", function () { run(b.textContent); }); });
  line("KLIEO QUANTUM · MCP console · demo build", "sys");
  line("session bound to elysium · responses in this preview are simulated", "sys");
  line("type `help` to begin.", "sys");
  line("");

  /* ---------------- COPY ---------------- */
  $("#copy-btn").addEventListener("click", function () {
    var b = this;
    navigator.clipboard.writeText($("#mcp-config").innerText).then(function () {
      b.textContent = "Copied ✓"; setTimeout(function () { b.textContent = "Copy"; }, 1600);
    });
  });

  onScroll();
})();
