/* $KLIEO token page: live market data, DexScreener chart and on-chain holders. */
(function () {
  "use strict";
  var SITE = window.KLIEO_SITE || {};
  var API = (SITE.apiBase || "").replace(/\/$/, "");
  var $ = function (id) { return document.getElementById(id); };
  var chartPair = null, chartChain = "robinhood";
  var DOT = { solana: "#9945FF", base: "#0052FF", bsc: "#F0B90B", arbitrum: "#28A0F0", optimism: "#FF0420", polygon: "#8247E5", robinhood: "#CCFF00", elysium: "#6fbf8a", starknet: "#EC796B" };

  function usd(n) {
    if (n == null || isNaN(n)) return "—";
    n = Number(n);
    if (n >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
    if (n >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
    if (n >= 1e3) return "$" + (n / 1e3).toFixed(2) + "K";
    return "$" + n.toFixed(2);
  }
  function price(n) {
    if (n == null) return "—";
    n = Number(n);
    if (n >= 1) return "$" + n.toFixed(4);
    // 0.000003531 -> $0.0₅3531
    var s = n.toFixed(20).replace(/0+$/, ""), m = s.match(/^0\.(0*)(\d{1,4})/);
    if (!m) return "$" + n.toPrecision(4);
    var z = m[1].length;
    return z >= 4 ? "$0.0" + String(z).split("").map(function (d) { return "₀₁₂₃₄₅₆₇₈₉"[d]; }).join("") + m[2] : "$" + n.toPrecision(4);
  }
  function num(n) {
    n = Number(n);
    if (n >= 1e9) return (n / 1e9).toFixed(2) + "B";
    if (n >= 1e6) return (n / 1e6).toFixed(2) + "M";
    if (n >= 1e3) return (n / 1e3).toFixed(1) + "K";
    return String(Math.round(n));
  }
  function age(ms) {
    if (!ms) return "";
    var h = (Date.now() - ms) / 36e5;
    return h < 1 ? Math.max(1, Math.round(h * 60)) + "m old" : h < 48 ? Math.round(h) + "h old" : Math.round(h / 24) + "d old";
  }
  function short(a) { return a.slice(0, 6) + "…" + a.slice(-4); }
  function pct(v) { return (v > 0 ? "+" : "") + Number(v).toFixed(2) + "%"; }

  function chart(m) {
    if (!m || !m.pairAddress || chartPair === m.pairAddress) return;
    chartPair = m.pairAddress;
    var src = "https://dexscreener.com/" + chartChain + "/" + m.pairAddress +
      "?embed=1&loadChartSettings=0&trades=0&tabs=0&info=0&chartLeftToolbar=0&chartTheme=dark&theme=dark&chartStyle=1&chartType=usd&interval=5";
    $("tk-frame").innerHTML = '<iframe title="$KLIEO chart" loading="lazy" src="' + src + '"></iframe>';
  }

  function render(d) {
    var t = d.token, m = d.market, h = d.holders;
    $("tk-sym").textContent = "$" + t.symbol;
    $("tk-name").textContent = t.name;
    $("tk-chain").textContent = t.chainName;
    chartChain = t.chain;
    $("tk-chain").style.setProperty("--dot", DOT[t.chain] || "#d9bd7c");
    $("tk-src").textContent = t.chainName;
    $("tk-ca").textContent = t.address;
    $("tk-exp").href = t.explorer;
    $("tk-scan").href = "terminal?ca=" + t.address;
    $("s-supply").textContent = t.totalSupply ? num(t.totalSupply) : "—";
    if (m) {
      if (m.image) $("tk-logo").src = m.image;
      $("tk-dex").textContent = (m.dex || "dex").replace(/^./, function (c) { return c.toUpperCase(); }) + " · " + (m.quote || "");
      $("tk-age").textContent = age(m.pairCreatedAt);
      $("tk-price").textContent = price(m.priceUsd);
      var c = m.change.h24 != null ? m.change.h24 : m.change.h6;
      $("tk-chg").textContent = c != null ? pct(c) + " · 24h" : "";
      $("tk-chg").className = "tk-chg " + (c >= 0 ? "up" : "down");
      $("s-mcap").textContent = usd(m.marketCap);
      $("s-fdv").textContent = usd(m.fdv);
      $("s-liq").textContent = usd(m.liquidityUsd);
      $("s-vol").textContent = usd(m.volume.h24);
      var tx = m.txns.h24 || {};
      $("s-txns").innerHTML = '<span class="up">' + (tx.buys || 0) + "</span> / " + '<span class="down">' + (tx.sells || 0) + "</span>";
      var t5 = m.txns.m5 || {};
      $("tx5").innerHTML = '<span class="up">' + (t5.buys || 0) + " buys</span> · " + '<span class="down">' + (t5.sells || 0) + " sells</span>";
      $("tk-trade").href = m.url;
      chart(m);
    } else {
      $("tk-frame").innerHTML = '<p class="tk-wait">No trading pair found yet.</p>';
    }
    $("s-holders").textContent = num(h.count);
    $("s-top10").textContent = h.top10WalletsPct.toFixed(2) + "%";
    $("h-count").textContent = h.count + " holders";
    var base = t.explorer.replace(/token\/.*$/, "address/");
    $("h-list").innerHTML = h.top.map(function (x, i) {
      var tag = x.pool ? '<span class="tk-tag">LP</span>' : x.contract ? '<span class="tk-tag tk-tag--c">contract</span>' : "";
      return '<li class="h"><span class="r">' + (i + 1) + '</span><span><a href="' + base + x.address + '" target="_blank" rel="noopener">' + short(x.address) + "</a>" + tag +
        '</span><span class="p">' + (x.pct != null ? x.pct.toFixed(2) + "%" : "—") + '</span><span class="bar"><i style="width:' + Math.min(100, x.pct || 0) + '%"></i></span></li>';
    }).join("");
    $("tk-upd").textContent = "updated " + new Date(d.updatedAt).toLocaleTimeString();
  }

  function load() {
    fetch(API + "/api/token").then(function (r) { return r.json(); }).then(function (d) {
      if (d.error) throw new Error(d.error);
      render(d);
    }).catch(function (e) {
      $("tk-upd").textContent = "could not refresh (" + e.message + ")";
    });
  }

  $("tk-copy").addEventListener("click", function () {
    var b = this;
    navigator.clipboard.writeText($("tk-ca").textContent).then(function () { b.textContent = "Copied"; setTimeout(function () { b.textContent = "Copy"; }, 1500); });
  });
  load();
  setInterval(load, 20000);
})();
