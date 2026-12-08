/* Token Oracle — calls /api/scan (the same klieo_token_scan MCP tool) and renders the report. */
(function () {
  var SITE = window.KLIEO_SITE || {};
  var API = (SITE.apiBase || "").replace(/\/$/, "");
  var form = document.getElementById("scan-form");
  if (!form) return;
  var out = document.getElementById("scan-out"), btn = document.getElementById("scan-btn");

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function usd(n) {
    if (n == null || isNaN(n)) return "—";
    n = Number(n);
    if (n >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
    if (n >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
    if (n >= 1e3) return "$" + (n / 1e3).toFixed(1) + "K";
    if (n >= 1) return "$" + n.toFixed(2);
    return "$" + Number(n.toPrecision(3));
  }
  function age(h) { if (h == null) return "—"; return h < 48 ? h + "h" : Math.round(h / 24) + "d"; }
  function pct(n) { return n == null ? "—" : n + "%"; }
  function short(a) { return a && a.length > 14 ? a.slice(0, 5) + "…" + a.slice(-5) : a; }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  var tone = function (score) { return score >= 80 ? "safe" : score >= 60 ? "caution" : score >= 40 ? "risky" : "danger"; };

  function gauge(score) {
    var NS = "http://www.w3.org/2000/svg", r = 52, c = 2 * Math.PI * r;
    var svg = document.createElementNS(NS, "svg"); svg.setAttribute("viewBox", "0 0 128 128"); svg.setAttribute("class", "gauge");
    var bg = document.createElementNS(NS, "circle"), fg = document.createElementNS(NS, "circle");
    [bg, fg].forEach(function (k) { k.setAttribute("cx", 64); k.setAttribute("cy", 64); k.setAttribute("r", r); });
    bg.setAttribute("class", "g-bg"); fg.setAttribute("class", "g-fg");
    fg.setAttribute("stroke-dasharray", c); fg.setAttribute("stroke-dashoffset", c);
    svg.appendChild(bg); svg.appendChild(fg);
    requestAnimationFrame(function () { requestAnimationFrame(function () { fg.setAttribute("stroke-dashoffset", c * (1 - score / 100)); }); });
    var wrap = el("div", "gauge-wrap"); wrap.appendChild(svg);
    var num = el("div", "gauge-num"); num.appendChild(el("b", "", String(score))); num.appendChild(el("span", "", "/ 100"));
    wrap.appendChild(num);
    return wrap;
  }

  function stat(label, value) { var d = el("div", "sstat"); d.appendChild(el("span", "", label)); d.appendChild(el("b", "", value)); return d; }
  function card(title, cls) { var c = el("div", "scan-card" + (cls ? " " + cls : "")); c.appendChild(el("h4", "", title)); return c; }

  function render(r) {
    clear(out);
    var t = tone(r.score), m = r.market || {};
    var head = el("div", "scan-head scan--" + t);
    head.appendChild(gauge(r.score));
    var id = el("div", "scan-id");
    var nameRow = el("div", "scan-name");
    if (r.token.image) { var img = el("img"); img.src = r.token.image; img.alt = ""; img.width = 40; img.height = 40; img.onerror = function () { img.style.display = "none"; }; nameRow.appendChild(img); }
    nameRow.appendChild(el("h3", "", (r.token.name || "Unknown token") + (r.token.symbol ? " · $" + r.token.symbol : "")));
    id.appendChild(nameRow);
    id.appendChild(el("span", "verdict", r.verdict));
    var meta = el("p", "scan-meta", (r.token.chainName || r.token.chain) + (r.token.launchpad ? " · " + r.token.launchpad : "") + " · " + r.token.address);
    id.appendChild(meta);
    var stats = el("div", "sstats");
    stats.appendChild(stat("Price", m.priceUsd != null ? usd(m.priceUsd) : "—"));
    stats.appendChild(stat("Liquidity", usd(m.liquidityUsd != null ? m.liquidityUsd : r.liquidity && r.liquidity.usd)));
    stats.appendChild(stat("Market cap", usd(m.marketCap || m.fdv)));
    stats.appendChild(stat("24h volume", usd(m.volume24h)));
    stats.appendChild(stat("Pair age", age(m.pairAgeHours)));
    stats.appendChild(stat("Holders", r.holders && r.holders.count != null ? Number(r.holders.count).toLocaleString("en-US") : "—"));
    id.appendChild(stats);
    head.appendChild(id);
    out.appendChild(head);

    var grid = el("div", "scan-grid");

    // Warnings
    var wc = card("Warnings");
    var ws = r.warnings || [];
    if (!ws.length) wc.appendChild(el("p", "muted", "No warnings raised."));
    ws.forEach(function (w) { var li = el("div", "warn warn--" + w.level); li.appendChild(el("i", "", w.level === "danger" ? "⚠" : w.level === "warn" ? "!" : "i")); li.appendChild(el("span", "", w.text)); wc.appendChild(li); });
    grid.appendChild(wc);

    // Bundle
    var b = r.bundle;
    var bc = card("Bundle analysis", b && b.status === "detected" ? "bad" : "");
    if (!b) bc.appendChild(el("p", "muted", "Not available for this chain."));
    else {
      var bs = el("div", "bundle-status bs--" + b.status, b.status === "detected" ? "BUNDLE DETECTED" : b.status === "suspected" ? "SUSPECTED CLUSTER" : b.status === "none" ? "NO BUNDLE" : "UNAVAILABLE");
      bc.appendChild(bs);
      bc.appendChild(el("p", "", b.detail));
      var bst = el("div", "sstats sstats--sm");
      if (b.wallets != null) bst.appendChild(stat("Wallets", String(b.wallets)));
      if (b.sameSlotWallets != null) bst.appendChild(stat("Same slot", String(b.sameSlotWallets)));
      if (b.boughtPct != null) bst.appendChild(stat("Bought", pct(b.boughtPct)));
      if (b.holdingPct != null) bst.appendChild(stat("Still hold", pct(b.holdingPct)));
      if (b.devBuyPct != null) bst.appendChild(stat("Dev bought", pct(b.devBuyPct)));
      if (b.devHoldingPct != null) bst.appendChild(stat("Dev holds", pct(b.devHoldingPct)));
      if (bst.childNodes.length) bc.appendChild(bst);
      if (b.top && b.top.length) {
        var tb = el("table", "mini");
        b.top.forEach(function (w) { var tr = el("tr"); tr.appendChild(el("td", "mono", short(w.address))); tr.appendChild(el("td", "", w.boughtPct != null ? "bought " + w.boughtPct + "%" : (w.pct != null ? w.pct + "%" : ""))); tr.appendChild(el("td", "", w.holdingPct != null ? "holds " + w.holdingPct + "%" : "")); tb.appendChild(tr); });
        bc.appendChild(tb);
      }
      if (b.method) bc.appendChild(el("p", "muted small", "method: " + b.method));
    }
    grid.appendChild(bc);

    // Checks
    var cc = card("Safety checks");
    var icon = { pass: "✓", warn: "!", fail: "✗", info: "·", unknown: "?" };
    (r.checks || []).forEach(function (c) {
      var row = el("div", "check ck--" + c.status);
      row.appendChild(el("i", "", icon[c.status] || "·"));
      var tx = el("div"); tx.appendChild(el("b", "", c.label)); tx.appendChild(el("span", "", c.detail)); row.appendChild(tx);
      cc.appendChild(row);
    });
    grid.appendChild(cc);

    // Holders
    var h = r.holders;
    var hc = card("Top holders");
    if (!h || !h.top || !h.top.length) hc.appendChild(el("p", "muted", "Holder list unavailable."));
    else {
      if (h.top10Pct != null) hc.appendChild(el("p", "", "Top 10 hold " + h.top10Pct + "% of supply."));
      h.top.slice(0, 10).forEach(function (x) {
        var row = el("div", "holder");
        row.appendChild(el("span", "mono", short(x.address)));
        var bar = el("div", "bar"); var fill = el("i"); fill.style.width = Math.min(100, x.pct * 2) + "%"; bar.appendChild(fill); row.appendChild(bar);
        row.appendChild(el("b", "", x.pct + "%" + (x.label ? " · " + x.label : "")));
        hc.appendChild(row);
      });
    }
    grid.appendChild(hc);
    out.appendChild(grid);

    var foot = el("p", "scan-foot");
    if (m.url) { var a = el("a", "", "Open on DexScreener ↗"); a.href = m.url; a.target = "_blank"; a.rel = "noopener"; foot.appendChild(a); foot.appendChild(document.createTextNode(" · ")); }
    foot.appendChild(document.createTextNode(r.disclaimer));
    out.appendChild(foot);
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var ca = document.getElementById("scan-ca").value.trim(), chain = document.getElementById("scan-chain").value;
    if (!ca) return;
    btn.disabled = true; btn.textContent = "Scanning…";
    clear(out);
    var load = el("div", "scan-loading"); load.appendChild(el("i")); load.appendChild(el("span", "", "Klieo is reading the chain — market, contract, holders, launch bundle… (up to ~20 s)"));
    out.appendChild(load);
    var url = API + "/api/scan?address=" + encodeURIComponent(ca) + (chain ? "&chain=" + encodeURIComponent(chain) : "");
    fetch(url).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (j) { if (!res.ok) throw new Error(j.error || ("HTTP " + res.status)); return j; });
    }).then(render).catch(function (err) {
      clear(out);
      out.appendChild(el("p", "scan-err", "Scan failed: " + (err.message === "Failed to fetch" ? "the KLIEO server is offline." : err.message)));
    }).then(function () { btn.disabled = false; btn.textContent = "Scan Token"; });
  });

  // ?ca=… deep link
  var q = new URLSearchParams(location.search).get("ca");
  if (q) { document.getElementById("scan-ca").value = q; form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event("submit")); }
})();
