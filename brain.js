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
  /* Each trigger looks for a buy when up is true. Sells reuse the same logic with prices flipped. */
  function flip(up) { return { s: up ? 1 : -1, low: function (b) { return up ? b.l : -b.h; }, high: function (b) { return up ? b.h : -b.l; } }; }
  /* Same steps as analyse_gold in the bot. */
  function sweep(up, m5, m1) {
    var f = flip(up), s = f.s, low = f.low, high = f.high, pts = swings(m5, up), last = m1[m1.length - 1];
    var view = { levels: pts.slice(-3).map(function (p) { return s * p.level; }), seen: null, setup: null };
    for (var i = m1.length - 2; i > Math.max(0, m1.length - 2 - RULES.sweepBars); i--) {
      var bar = m1[i];
      for (var j = pts.length - 1; j >= 0; j--) {
        var p = pts[j];
        if (p.known > bar.t || !(low(bar) < p.level && p.level < s * bar.c)) continue;
        if (m5.some(function (b) { return p.formed < b.t && b.t + 300 <= bar.t && low(b) <= p.level; })) continue;
        if (m1.slice(0, i).some(function (b) { return b.t >= p.known && low(b) <= p.level; })) continue;
        view.seen = s * p.level;
        var early = m1.slice(i + 1, -1).some(function (b) { return s * b.c > high(bar); });
        if (s * last.c <= high(bar) || early) return view;
        var extreme = Math.min.apply(null, m1.slice(i).map(low));
        view.setup = { id: "gold:" + bar.t, entry: last.c, stop: s * (extreme - 0.2 * atr(m1)), level: s * p.level, t: last.t + 60 };
        return view;
      }
    }
    return view;
  }
  /* A 5-minute candle dips to the 20 average and closes back on the trend side. */
  function pullback(up, m5) {
    var f = flip(up), s = f.s, c = m5.map(function (b) { return s * b.c; }), fast = ema(c, 20), slow = ema(c, 50), b = m5[m5.length - 1];
    var view = { levels: [s * fast], seen: null, setup: null };
    if (fast > slow && f.low(b) <= fast && s * b.c > fast && s * b.c > s * b.o)
      view.setup = { id: "pull:" + b.t, entry: b.c, stop: s * (Math.min.apply(null, m5.slice(-3).map(f.low)) - 0.2 * atr(m5)), level: s * fast, t: b.t + 300 };
    return view;
  }
  /* First 5-minute close beyond the highest or lowest price of the 20 candles before it. */
  function breakout(up, m5) {
    var f = flip(up), s = f.s, n = m5.length, b = m5[n - 1];
    var top = function (end) { return Math.max.apply(null, m5.slice(end - 20, end).map(f.high)); };
    var level = top(n - 1), view = { levels: [s * level], seen: null, setup: null };
    if (s * b.c > level && s * m5[n - 2].c <= top(n - 2))
      view.setup = { id: "break:" + b.t, entry: b.c, stop: b.c - s * 1.5 * atr(m5), level: s * level, t: b.t + 300 };
    return view;
  }
  var TRIGGERS = { sweep: sweep, pullback: pullback, breakout: breakout };
  var PLANS = {
    sweep: { name: "Sweep", trigger: "sweep", trend: true, stop: 1, r: 2 },
    pullback: { name: "Pullback", trigger: "pullback", trend: true, stop: 1, r: 2 },
    breakout: { name: "Breakout", trigger: "breakout", trend: true, stop: 1, r: 2 }
  };
  /* plan: {trigger, trend: only trade with the 1-hour trend, stop: stop distance multiplier, r: reward per 1 risk} */
  function analyse(h1, m5, m1, plan) {
    plan = plan || PLANS.sweep;
    var tr = trend(h1), ways = plan.trend ? (tr.way === "none" ? [] : [tr.way]) : tr.way === "down" ? ["down", "up"] : ["up", "down"];
    var out = null;
    for (var i = 0; i < ways.length; i++) {
      var up = ways[i] === "up", v = TRIGGERS[plan.trigger](up, m5, m1), x = v.setup;
      v.way = ways[i];
      if (x) { x.side = up ? "buy" : "sell"; x.stop = x.entry - (x.entry - x.stop) * plan.stop; x.r = plan.r; }
      if (!out || x && !out.setup || v.seen !== null && out.seen === null && !out.setup) out = v;
    }
    out = out || { levels: [], seen: null, setup: null, way: "none" };
    out.trend = tr;
    return out;
  }
  /* A person needs longer than the bot, so a setup stays open for a few candles if its stop is untouched. */
  function findIdea(h1, m5, m1, plan) {
    plan = plan || PLANS.sweep;
    var now = analyse(h1, m5, m1, plan), fast = plan.trigger === "sweep", tries = fast ? RULES.ideaBars : 2;
    for (var back = 0; back < tries; back++) {
      var view = !back ? now : fast ? analyse(h1, m5, m1.slice(0, -back), plan) : analyse(h1, m5.slice(0, -back), m1, plan), x = view.setup;
      if (!x) continue;
      var hit = function (b) { return b.t >= x.t && (x.side === "buy" ? b.l <= x.stop : b.h >= x.stop); };
      return m1.some(hit) || m5.some(hit) ? now : view;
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
    return { ok: true, why: "The setup is valid, and nothing in the news check blocks it." };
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
  return { RULES: RULES, PLANS: PLANS, TRIGGERS: Object.keys(TRIGGERS), trend: trend, analyse: analyse, findIdea: findIdea, judge: judge, guard: guard, weekend: weekend,
    score: score, ageDays: ageDays, sourceProblem: sourceProblem, applyChecks: applyChecks, biasOf: biasOf };
})();
if (typeof module !== "undefined") module.exports = Brain;
