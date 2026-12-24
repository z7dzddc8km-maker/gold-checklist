/* The bot's gold rules, with no page or network code. Bars are {t,o,h,l,c}: t in seconds, closed bars, oldest first. */
var Brain = (function () {
  "use strict";
  var RULES = { targetR: 2, sweepBars: 10, chaseR: 0.3, blackoutMin: 15, ideaBars: 5, researchMin: 90 };

  function ema(v, n) {
    var k = 2 / (n + 1), out = 0, i;
    for (i = 0; i < n; i++) out += v[i] / n;
    for (; i < v.length; i++) out += k * (v[i] - out);
    return out;
  }
  function atr(bars) {
    var n = Math.min(14, bars.length - 1), sum = 0;
    for (var i = bars.length - n; i < bars.length; i++)
      sum += Math.max(bars[i].h, bars[i - 1].c) - Math.min(bars[i].l, bars[i - 1].c);
    return sum / n;
  }
  function trend(h1) {
    var c = h1.map(function (b) { return b.c; }), last = c[c.length - 1], fast = ema(c, 50), slow = ema(c, 200);
    return { way: last > fast && fast > slow ? "up" : last < fast && fast < slow ? "down" : "none", last: last, fast: fast, slow: slow };
  }
  /* Swing points with two higher lows (or lower highs) on each side. */
  function swings(m5, up) {
    var get = function (b) { return up ? b.l : -b.h; }, out = [];
    for (var i = 2; i < m5.length - 2; i++) {
      var v = get(m5[i]);
      if ([i - 2, i - 1, i + 1, i + 2].every(function (j) { return v < get(m5[j]); }))
        out.push({ known: m5[i + 2].t + 300, level: v, formed: m5[i].t });
    }
    return out;
  }
  /* Same five steps as analyse_gold in the bot. Sells reuse the buy logic with prices flipped. */
  function analyse(h1, m5, m1) {
    var tr = trend(h1), view = { trend: tr, levels: [], sweep: null, setup: null };
    if (tr.way === "none") return view;
    var up = tr.way === "up", s = up ? 1 : -1;
    var low = function (b) { return up ? b.l : -b.h; }, high = function (b) { return up ? b.h : -b.l; };
    var pts = swings(m5, up), last = m1[m1.length - 1];
    view.levels = pts.slice(-3).map(function (p) { return s * p.level; });
    for (var i = m1.length - 2; i > Math.max(0, m1.length - 2 - RULES.sweepBars); i--) {
      var bar = m1[i];
      for (var j = pts.length - 1; j >= 0; j--) {
        var p = pts[j];
        if (p.known > bar.t || !(low(bar) < p.level && p.level < s * bar.c)) continue;
        if (m5.some(function (b) { return p.formed < b.t && b.t + 300 <= bar.t && low(b) <= p.level; })) continue;
        if (m1.slice(0, i).some(function (b) { return b.t >= p.known && low(b) <= p.level; })) continue;
        view.sweep = { t: bar.t, level: s * p.level };
        var early = m1.slice(i + 1, -1).some(function (b) { return s * b.c > high(bar); });
        if (s * last.c <= high(bar) || early) return view;
        var extreme = Math.min.apply(null, m1.slice(i).map(low));
        view.setup = { id: "gold:" + bar.t, side: up ? "buy" : "sell", entry: last.c, stop: s * (extreme - 0.2 * atr(m1)),
          level: s * p.level, extreme: s * extreme, t: last.t };
        return view;
      }
    }
    return view;
  }
  /* A person needs longer than the bot, so a setup stays open for a few candles if its stop is untouched. */
  function findIdea(h1, m5, m1) {
    var now = analyse(h1, m5, m1);
    for (var back = 0; back < RULES.ideaBars; back++) {
      var cut = m1.length - back, view = back ? analyse(h1, m5, m1.slice(0, cut)) : now, x = view.setup;
      if (!x) continue;
      var buy = x.side === "buy";
      if (m1.slice(cut).some(function (b) { return buy ? b.l <= x.stop : b.h >= x.stop; })) return now;
      return view;
    }
    return now;
  }
  /* Judge: strategy, news and driver conflicts. research is null when only checked by the person. */
  function judge(x, price, research, now) {
    var s = x.side === "buy" ? 1 : -1;
    if (s * (price - x.stop) <= 0) return { ok: false, why: "Price is past the stop. The idea is dead." };
    if (s * (price - x.entry) > RULES.chaseR * Math.abs(x.entry - x.stop)) return { ok: false, why: "Too late. Price has already run away from the entry. Don't chase." };
    if (research) {
      var e = research.events.find(function (e) { return Math.abs(e.time - now) <= RULES.blackoutMin * 60; });
      if (e) return { ok: false, why: "Too close to big news: " + e.title + "." };
      if (research.bias === (s > 0 ? "down" : "up")) return { ok: false, why: "The checked news pushes gold " + research.bias + ", against this idea." };
    }
    return { ok: true, why: "The idea follows all five steps, and nothing in the news check blocks it." };
  }
  /* Guard: risk rules, using the journal in place of the broker account. */
  function guard(risk, log, limits, now) {
    if (log.some(function (t) { return t.outcome === "open"; })) return { ok: false, why: "You already have an open trade in your journal. One at a time." };
    if (!(limits.trade > 0 && limits.day > 0)) return { ok: false, why: "Set your loss limits in Setup first." };
    if (!(risk > 0)) return { ok: false, why: "Finish your lot size and currency first." };
    if (risk > limits.trade) return { ok: false, why: "This risks more than your limit for one trade. Use a smaller lot or skip it." };
    var day = new Date(now * 1000).toDateString(), lost = 0;
    log.forEach(function (t) {
      if (new Date(t.t).toDateString() !== day) return;
      lost += t.outcome === "loss" ? t.value : t.outcome === "win" ? -t.value : 0;
    });
    if (lost + risk > limits.day) return { ok: false, why: "Losing this one could break your daily limit. Stop for today." };
    return { ok: true, why: "The loss fits your limits and you have no open trade." };
  }
  function weekend(d) {
    var day = d.getUTCDay(), h = d.getUTCHours();
    return day === 6 || (day === 5 && h >= 22) || (day === 0 && h < 21);
  }
  /* XP rewards discipline, never winning or trading more. Only three entries a day count. */
  function score(log) {
    var days = {}, xp = 0, streak = 0, broken = false;
    log.slice().sort(function (a, b) { return a.t - b.t; }).forEach(function (t) {
      var d = new Date(t.t).toDateString(); days[d] = (days[d] || 0) + 1;
      if (days[d] > 3) return;
      if (t.outcome === "skip") xp += 25; else if (!t.missed.length) xp += 25;
      if (t.note.trim()) xp += 10;
    });
    log.slice().sort(function (a, b) { return b.t - a.t; }).forEach(function (t) {
      if (broken) return;
      if (t.outcome === "skip" || !t.missed.length) streak++; else broken = true;
    });
    var level = Math.floor(Math.sqrt(xp / 50)) + 1, from = 50 * (level - 1) * (level - 1), to = 50 * level * level;
    return { xp: xp, level: level, streak: streak, part: (xp - from) / (to - from), left: to - xp };
  }

  /* ---- checks on web research ---- */
  function ageDays(text, now) {
    text = String(text || "").trim();
    var m = /^(\d+)\s+(minute|hour|day|week)s?\s+ago/i.exec(text);
    if (m) return m[1] * { minute: 1 / 1440, hour: 1 / 24, day: 1, week: 7 }[m[2].toLowerCase()];
    if (!/\d{4}/.test(text)) return null;
    var when = Date.parse(/^[A-Za-z]+ \d{1,2}, \d{4}$/.test(text) ? text + " UTC" : text);
    if (isNaN(when)) return null;
    var age = (now - when / 1000) / 86400;
    return age > -1.5 ? age : null;
  }
  function site(url) {
    try { return new URL(url).hostname.toLowerCase().replace(/^www\./, "").split(".").slice(-2).join("."); } catch (e) { return ""; }
  }
  function sourceProblem(url, seen, now) {
    if (!Object.prototype.hasOwnProperty.call(seen, url)) return "source was not in the search results";
    var age = ageDays(seen[url], now);
    return age === null ? "source has no clear date" : age > 2 ? "source is too old" : "";
  }
  function applyChecks(claims, checks, seen, now) {
    return claims.map(function (c, i) {
      if (c.why) return c;
      var k = checks.find(function (x) { return x.id === i; }), why;
      if (!k || k.confirmed !== true) why = k ? k.reason : "not checked";
      else if (site(k.source_url) === site(c.source_url)) why = "second source is the same website";
      else why = sourceProblem(k.source_url, seen, now);
      return Object.assign({}, c, why ? { why: why } : { ok: true, why: "also reported by " + site(k.source_url) });
    });
  }
  function biasOf(claims) {
    var ways = {};
    claims.forEach(function (c) { if (c.ok && c.direction !== "neutral") ways[c.direction] = 1; });
    var k = Object.keys(ways);
    return k.length === 1 ? k[0] : "neutral";
  }
  return { RULES: RULES, trend: trend, analyse: analyse, findIdea: findIdea, judge: judge, guard: guard, weekend: weekend,
    score: score, ageDays: ageDays, sourceProblem: sourceProblem, applyChecks: applyChecks, biasOf: biasOf };
})();
if (typeof module !== "undefined") module.exports = Brain;
