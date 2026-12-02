/*
 * Surgical Log Book — analytics (pure functions, no DOM).
 * Tested by tests/analytics.test.js (run: node tests/analytics.test.js)
 */
(function (root) {
  'use strict';
  var T = (root.SLB && root.SLB.taxonomy) || (typeof require !== 'undefined' ? require('./taxonomy.js') : null);

  var PERFORMED = { P: 1 };
  var SUPERVISED = { S: 1 };
  var ROLE_CODES = ['P', 'S', 'A', 'O'];

  // A case may list several domains (codes joined by ';'). For per-domain tables the case is counted
  // once in each of its domains; totals of such tables can therefore exceed the number of cases.
  function domainsOf(e) { var d = T.domainList(e.domain); return d.length ? d : ['OTHER']; }
  function explode(list) {
    var out = [];
    list.forEach(function (e) {
      var ds = domainsOf(e);
      if (ds.length === 1 && e.domain === ds[0]) { out.push(e); return; }
      ds.forEach(function (d) { var c = Object.assign({}, e); c.domain = d; out.push(c); });
    });
    return out;
  }
  function ageYrs(v) {
    var IO = (root.SLB && root.SLB.io) || (typeof require !== 'undefined' ? require('./io.js') : null);
    return IO.ageYears(v);
  }
  function fmtAge(y) {
    if (y === null || y === undefined) return '—';
    if (y < 1 / 12) return Math.round(y * 365.25) + ' days';
    if (y < 1) return Math.round(y * 12) + ' months';
    return (Math.round(y * 10) / 10) + ' years';
  }
  var MAJOR_COMPLICATION = { 'CD-IIIa': 1, 'CD-IIIb': 1, 'CD-IVa': 1, 'CD-IVb': 1, 'CD-V': 1 };

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function ym(date) { return String(date || '').slice(0, 7); }
  function yr(date) { return String(date || '').slice(0, 4); }

  function addMonths(ymStr, k) {
    var y = Number(ymStr.slice(0, 4)), m = Number(ymStr.slice(5, 7)) - 1 + k;
    y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    return y + '-' + pad2(m + 1);
  }
  function monthsBetween(a, b) { // inclusive list a..b of 'YYYY-MM'
    var out = []; if (!a || !b || a > b) return out;
    for (var cur = a; cur <= b; cur = addMonths(cur, 1)) out.push(cur);
    return out;
  }
  function isoDate(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function shiftDate(iso, months) { // same day-of-month, clamped
    var y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7)) - 1 + months, d = Number(iso.slice(8, 10));
    var dt = new Date(y, m, 1); var last = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate();
    dt.setDate(Math.min(d, last)); return isoDate(dt);
  }

  function applyFilter(entries, f) {
    f = f || {};
    var text = (f.text || '').trim().toLowerCase();
    return entries.filter(function (e) {
      if (f.from && e.date < f.from) return false;
      if (f.to && e.date > f.to) return false;
      if (f.facility && e.facility !== f.facility) return false;
      if (f.domain && T.domainList(e.domain).indexOf(f.domain) === -1) return false;
      if (f.urgency && e.urgency !== f.urgency) return false;
      if (f.role) {
        if (f.role.indexOf('group:') === 0) { if (T.roleGroup(e.role) !== f.role.slice(6)) return false; }
        else if (e.role !== f.role) return false;
      }
      if (text) {
        var hay = [e.procedure, e.additional, e.diagnosis, e.icd10, e.tags, e.notes, e.patientRef, e.patientName, e.patientId, e.mrn, e.facility, e.supervisorTrainee].join(' ').toLowerCase();
        if (hay.indexOf(text) === -1) return false;
      }
      return true;
    });
  }

  function countBy(entries, keyFn) {
    var m = {};
    entries.forEach(function (e) { var k = keyFn(e); if (k === undefined || k === null || k === '') k = '(blank)'; m[k] = (m[k] || 0) + 1; });
    return Object.keys(m).map(function (k) { return { key: k, count: m[k] }; })
      .sort(function (a, b) { return b.count - a.count || (a.key < b.key ? -1 : 1); });
  }

  function series(entries, period, opts) {
    opts = opts || {};
    var keyFn = period === 'year' ? function (e) { return yr(e.date); } : function (e) { return ym(e.date); };
    var m = {}; entries.forEach(function (e) { if (e.date) { var k = keyFn(e); m[k] = (m[k] || 0) + 1; } });
    var keys = Object.keys(m).sort(); if (!keys.length) return [];
    var first = opts.from ? keyFn({ date: opts.from }) : keys[0];
    var last = opts.to ? keyFn({ date: opts.to }) : keys[keys.length - 1];
    var periods;
    if (period === 'year') { periods = []; for (var y = Number(first); y <= Number(last); y++) periods.push(String(y)); }
    else periods = monthsBetween(first, last);
    var cum = 0;
    return periods.map(function (p) { var c = m[p] || 0; cum += c; return { period: p, count: c, cumulative: cum }; });
  }

  function crossTab(entries, rowFn, colFn, colOrder) {
    var rows = {}, colsSeen = {};
    entries.forEach(function (e) {
      var r = rowFn(e) || '(blank)', c = colFn(e) || '(blank)';
      rows[r] = rows[r] || {}; rows[r][c] = (rows[r][c] || 0) + 1; colsSeen[c] = 1;
    });
    var cols = colOrder ? colOrder.filter(function (c) { return colsSeen[c]; }).concat(Object.keys(colsSeen).filter(function (c) { return colOrder.indexOf(c) === -1; }).sort())
      : Object.keys(colsSeen).sort();
    var out = Object.keys(rows).map(function (r) {
      var cells = cols.map(function (c) { return rows[r][c] || 0; });
      return { key: r, cells: cells, total: cells.reduce(function (a, b) { return a + b; }, 0) };
    }).sort(function (a, b) { return b.total - a.total; });
    var colTotals = cols.map(function (_, i) { return out.reduce(function (s, r) { return s + r.cells[i]; }, 0); });
    return { cols: cols, rows: out, colTotals: colTotals, grand: colTotals.reduce(function (a, b) { return a + b; }, 0) };
  }

  // Ordinary least-squares slope of y over x = 0..n-1
  function slope(ys) {
    var n = ys.length; if (n < 2) return 0;
    var mx = (n - 1) / 2, my = ys.reduce(function (a, b) { return a + b; }, 0) / n, num = 0, den = 0;
    for (var i = 0; i < n; i++) { num += (i - mx) * (ys[i] - my); den += (i - mx) * (i - mx); }
    return den ? num / den : 0;
  }

  // Wilson score interval for a binomial proportion (95% default)
  function wilson(x, n, z) {
    z = z || 1.959964;
    if (!n) return { p: null, lo: null, hi: null };
    var p = x / n, z2 = z * z, den = 1 + z2 / n;
    var centre = (p + z2 / (2 * n)) / den;
    var half = (z * Math.sqrt(p * (1 - p) / n + z2 / (4 * n * n))) / den;
    return { p: p, lo: Math.max(0, centre - half), hi: Math.min(1, centre + half) };
  }

  /*
   * Domain trend: compares the last `windowMonths` up to refDate with the
   * preceding window of equal length, plus an OLS slope across both windows
   * (cases per month, per month). Labels are descriptive only — with small
   * counts, apparent changes may be noise; `n` is shown so it can be judged.
   */
  function domainTrends(entries, refDate, windowMonths) {
    windowMonths = windowMonths || 12;
    var endYm = ym(refDate), startCur = addMonths(endYm, -windowMonths + 1), startPrev = addMonths(endYm, -2 * windowMonths + 1);
    var months = monthsBetween(startPrev, endYm);
    entries = explode(entries);
    var byDomain = {};
    entries.forEach(function (e) {
      var k = ym(e.date); if (k < startPrev || k > endYm) return;
      var d = e.domain || 'OTHER';
      byDomain[d] = byDomain[d] || {}; byDomain[d][k] = (byDomain[d][k] || 0) + 1;
    });
    return Object.keys(byDomain).map(function (d) {
      var ys = months.map(function (m) { return byDomain[d][m] || 0; });
      var prev = ys.slice(0, windowMonths).reduce(function (a, b) { return a + b; }, 0);
      var cur = ys.slice(windowMonths).reduce(function (a, b) { return a + b; }, 0);
      var pct = prev ? (cur - prev) / prev * 100 : null;
      var label;
      if (cur + prev < 10) label = 'Too few to judge';
      else if (pct === null) label = 'New';
      else if (pct >= 20) label = 'Rising';
      else if (pct <= -20) label = 'Falling';
      else label = 'Stable';
      return { domain: d, name: T.domainName(d), current: cur, previous: prev, changePct: pct, slope: slope(ys), monthly: ys, label: label };
    }).sort(function (a, b) { return b.current - a.current; });
  }

  function complicationSummary(entries) {
    var groups = {};
    entries = explode(entries);
    entries.forEach(function (e) {
      var d = e.domain || 'OTHER'; groups[d] = groups[d] || { n: 0, known: 0, any: 0, major: 0 };
      var g = groups[d]; g.n++;
      if (e.complication && e.complication !== 'UNK') {
        g.known++;
        if (e.complication !== 'NONE') g.any++;
        if (MAJOR_COMPLICATION[e.complication]) g.major++;
      }
    });
    return Object.keys(groups).map(function (d) {
      var g = groups[d];
      return { domain: d, name: T.domainName(d), n: g.n, known: g.known, any: g.any, major: g.major,
        anyRate: wilson(g.any, g.known), majorRate: wilson(g.major, g.known) };
    }).sort(function (a, b) { return b.n - a.n; });
  }

  /*
   * Privileging summary: per domain and procedure, counts split by role,
   * within an optional date window, with the most recent date per procedure.
   */
  function privilegingSummary(entries, opts) {
    opts = opts || {};
    var list = explode(applyFilter(entries, { from: opts.from, to: opts.to }));
    var dom = {};
    list.forEach(function (e) {
      var d = e.domain || 'OTHER', p = (e.procedure || '(unspecified)').trim();
      dom[d] = dom[d] || {}; var r = dom[d][p] = dom[d][p] || { procedure: p, P: 0, S: 0, A: 0, O: 0, total: 0, last: '', complications: 0, known: 0 };
      if (r[e.role] !== undefined) r[e.role]++;
      r.total++;
      if (e.date > r.last) r.last = e.date;
      if (e.complication && e.complication !== 'UNK') { r.known++; if (MAJOR_COMPLICATION[e.complication]) r.complications++; }
    });
    return Object.keys(dom).map(function (d) {
      var procs = Object.keys(dom[d]).map(function (k) {
        var r = dom[d][k];
        r.performed = r.P; r.supervised = r.S;
        return r;
      }).sort(function (a, b) { return b.total - a.total; });
      var tot = procs.reduce(function (acc, r) {
        acc.P += r.P; acc.S += r.S; acc.A += r.A; acc.O += r.O; acc.total += r.total; return acc;
      }, { P: 0, S: 0, A: 0, O: 0, total: 0 });
      tot.performed = tot.P; tot.supervised = tot.S;
      return { domain: d, name: T.domainName(d), procedures: procs, totals: tot };
    }).sort(function (a, b) { return b.totals.total - a.totals.total; });
  }

  function median(nums) {
    var a = nums.filter(function (x) { return typeof x === 'number' && !isNaN(x); }).sort(function (x, y) { return x - y; });
    if (!a.length) return null; var m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }

  function overview(entries) {
    var dates = entries.map(function (e) { return e.date; }).filter(Boolean).sort();
    var role = countBy(entries, function (e) { return T.roleGroup(e.role); });
    function g(name) { for (var i = 0; i < role.length; i++) if (role[i].key === name) return role[i].count; return 0; }
    return {
      total: entries.length,
      first: dates[0] || null, last: dates[dates.length - 1] || null,
      performed: g('Performed'), supervised: g('Supervised'), assisted: g('Assisted'), observed: g('Observed'),
      domains: countBy(explode(entries), function (e) { return e.domain; }).length,
      facilities: countBy(entries, function (e) { return e.facility; }).filter(function (x) { return x.key !== '(blank)'; }).length,
      emergency: entries.filter(function (e) { return e.urgency === 'Emergency'; }).length,
      majorPlus: entries.filter(function (e) { return Number(e.complexity) >= 3; }).length,
      medianDuration: median(entries.map(function (e) { return e.durationMin === '' || e.durationMin == null ? NaN : Number(e.durationMin); }))
    };
  }

  // Plain-text CV / portfolio summary
  function cvSummary(entries, opts) {
    opts = opts || {};
    var list = applyFilter(entries, { from: opts.from, to: opts.to });
    var o = overview(list), lines = [];
    lines.push('OPERATIVE & PROCEDURAL EXPERIENCE' + (opts.name ? ' — ' + opts.name : ''));
    lines.push('Period: ' + (opts.from || o.first || '—') + ' to ' + (opts.to || o.last || '—'));
    lines.push('Total procedures logged: ' + o.total + ' (performed ' + o.performed + ', supervised trainee ' + o.supervised + ', assisted ' + o.assisted + (o.observed ? ', observed ' + o.observed : '') + ')');
    lines.push('Major / complex-major cases: ' + o.majorPlus + '; emergency cases: ' + o.emergency);
    lines.push('');
    lines.push('By domain (performed / supervised / assisted / total):');
    privilegingSummary(list).forEach(function (d) {
      var t = d.totals;
      lines.push('  • ' + d.name + ': ' + t.performed + ' / ' + t.supervised + ' / ' + t.A + ' / ' + t.total);
      d.procedures.slice(0, opts.topPerDomain || 5).forEach(function (p) {
        lines.push('      – ' + p.procedure + ': ' + p.total + ' (P ' + p.P + ', S ' + p.S + ', A ' + p.A + (p.O ? ', O ' + p.O : '') + ')');
      });
    });
    lines.push('');
    lines.push('A case listed under several domains is counted in each of them.');
    lines.push('');
    lines.push('Source: personal electronic surgical log book; counts are self-reported and should be verified against hospital operating records where required.');
    return lines.join('\n');
  }


  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var ROLE_GROUPS = ['Performed', 'Supervised', 'Assisted', 'Observed'];

  // Text shown in the "Remark (outcome / complication)" column
  function remarkText(e) {
    var parts = [];
    if (e.remark) parts.push(e.remark);
    if (e.complication && e.complication !== 'UNK' && e.complication !== 'NONE') {
      var lbl = e.complication.replace('CD-', 'Clavien–Dindo ');
      if (!e.remark || e.remark.indexOf(lbl) === -1) parts.push(lbl);
    }
    return parts.join('; ');
  }

  function yearsIn(entries) {
    var y = {}; entries.forEach(function (e) { if (e.date) y[e.date.slice(0, 4)] = 1; });
    return Object.keys(y).sort();
  }

  function pctStr(n, d) { return d ? (n / d * 100).toFixed(1) + '%' : '—'; }

  /*
   * Everything the yearly report needs, from the full entry list and a year ('2026').
   * Narrative sentences state counts only; no causal claims.
   */
  function yearReport(all, year, opts) {
    opts = opts || {};
    year = String(year);
    // Optional period: opts.months = [0..5] (Jan–Jun) or [6..11] (Jul–Dec); labels for text
    var months = opts.months || [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    var label = opts.label || year, prevLabel = opts.prevLabel || String(Number(year) - 1);
    function inMonths(e) { return months.indexOf(Number(e.date.slice(5, 7)) - 1) !== -1; }
    var list = all.filter(function (e) { return e.date && e.date.slice(0, 4) === year && inMonths(e); })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.createdAt < b.createdAt ? -1 : 1); });
    var prevList = all.filter(function (e) { return e.date && e.date.slice(0, 4) === String(Number(year) - 1) && inMonths(e); });
    var o = overview(list), n = list.length;

    var monthly = months.map(function (i) {
      var m = MONTHS[i], mm = year + '-' + pad2(i + 1), row = { month: m, total: 0 };
      ROLE_GROUPS.forEach(function (g) { row[g] = 0; });
      list.forEach(function (e) { if (e.date.slice(0, 7) === mm) { row.total++; row[T.roleGroup(e.role)] = (row[T.roleGroup(e.role)] || 0) + 1; } });
      return row;
    });

    var domains = crossTab(explode(list), function (e) { return T.domainName(e.domain); }, function (e) { return T.roleGroup(e.role); }, ROLE_GROUPS);
    // keep all four role columns even when a group is absent
    domains.cols.length !== ROLE_GROUPS.length && (function () {
      var rows = domains.rows.map(function (r) {
        var cells = ROLE_GROUPS.map(function (g) { var i = domains.cols.indexOf(g); return i === -1 ? 0 : r.cells[i]; });
        return { key: r.key, cells: cells, total: r.total };
      });
      domains = { cols: ROLE_GROUPS.slice(), rows: rows, colTotals: ROLE_GROUPS.map(function (_, i) { return rows.reduce(function (s, r) { return s + r.cells[i]; }, 0); }), grand: rows.reduce(function (s, r) { return s + r.total; }, 0) };
    })();

    var complexity = T.COMPLEXITY.map(function (c) { return { key: c.label, count: list.filter(function (e) { return Number(e.complexity) === c.code; }).length }; });
    var cxBlank = list.filter(function (e) { return !e.complexity; }).length;
    if (cxBlank) complexity.push({ key: 'Not graded', count: cxBlank });

    var urgency = countBy(list, function (e) { return e.urgency || 'Not recorded'; });
    var anaesthesia = countBy(list, function (e) { return e.anaesthesia || 'Not recorded'; });
    var sex = countBy(list, function (e) { return e.sex === 'M' ? 'Male' : e.sex === 'F' ? 'Female' : 'Not recorded'; });
    var ages = list.map(function (e) { var a = ageYrs(e.age); return a === null ? NaN : a; }).filter(function (a) { return !isNaN(a); }).sort(function (a, b) { return a - b; });
    var ageBands = [['< 1', 0, 1], ['1–12', 1, 13], ['13–17', 13, 18], ['18–39', 18, 40], ['40–59', 40, 60], ['60+', 60, 1000]].map(function (b) {
      return { key: b[0], count: ages.filter(function (a) { return a >= b[1] && a < b[2]; }).length };
    });
    var top = countBy(list, function (e) { return e.procedure; }).slice(0, 10);

    var comp = { known: 0, none: 0, minor: 0, major: 0, unknown: 0, withRemark: 0 };
    list.forEach(function (e) {
      if (e.remark) comp.withRemark++;
      if (!e.complication || e.complication === 'UNK') comp.unknown++;
      else { comp.known++; if (e.complication === 'NONE') comp.none++; else if (MAJOR_COMPLICATION[e.complication]) comp.major++; else comp.minor++; }
    });
    comp.majorRate = wilson(comp.major, comp.known);

    var completeness = (opts.coreFields || []).map(function (f) {
      var filled = list.filter(function (e) { return String(e[f[0]] || '').trim() !== ''; }).length;
      return { field: f[1], filled: filled, missing: n - filled };
    });

    var prev = null;
    if (prevList.length) {
      var pd = {}; explode(prevList).forEach(function (e) { var k = T.domainName(e.domain); pd[k] = (pd[k] || 0) + 1; });
      var cd = {}; explode(list).forEach(function (e) { var k = T.domainName(e.domain); cd[k] = (cd[k] || 0) + 1; });
      var keys = Object.keys(pd).concat(Object.keys(cd).filter(function (k) { return !pd[k]; }));
      prev = { year: prevLabel, total: prevList.length,
        domains: keys.map(function (k) { return { key: k, prev: pd[k] || 0, cur: cd[k] || 0 }; }).sort(function (a, b) { return b.cur - a.cur || b.prev - a.prev; }) };
    }

    // Factual narrative
    var text = [];
    if (n) {
      var active = monthly.filter(function (m) { return m.total; });
      var busiest = monthly.slice().sort(function (a, b) { return b.total - a.total; })[0];
      text.push(n + ' procedures were logged in ' + label + ' (' + o.first + ' to ' + o.last + '), across ' + o.domains + ' of ' + T.DOMAINS.length + ' domains and ' + active.length + ' active month' + (active.length === 1 ? '' : 's') + '.');
      text.push('Role: performed ' + o.performed + ' (' + pctStr(o.performed, n) + '), supervised trainee ' + o.supervised + ' (' + pctStr(o.supervised, n) + '), assisted ' + o.assisted + ' (' + pctStr(o.assisted, n) + ')' + (o.observed ? ', observed ' + o.observed : '') + '.');
      if (domains.rows.length) {
        var d1 = domains.rows[0];
        text.push('Largest domain: ' + d1.key + ' with ' + d1.total + ' cases (' + pctStr(d1.total, n) + ')' + (domains.rows[1] ? ', followed by ' + domains.rows[1].key + ' (' + domains.rows[1].total + ')' : '') + '.');
      }
      text.push('Busiest month: ' + busiest.month + ' ' + year + ' (' + busiest.total + ' cases); mean ' + (n / Math.max(1, active.length)).toFixed(1) + ' cases per active month.');
      text.push('Major or complex-major cases: ' + o.majorPlus + ' (' + pctStr(o.majorPlus, n) + ').' + (ages.length ? ' Patient age ' + fmtAge(ages[0]) + ' to ' + fmtAge(ages[ages.length - 1]) + ' (median ' + fmtAge(median(ages)) + ').' : ''));
      if (comp.known) text.push('Complication grade recorded for ' + comp.known + ' of ' + n + ' cases; Clavien–Dindo III or higher in ' + comp.major + ' (' + pctStr(comp.major, comp.known) + ', 95% CI ' + (comp.majorRate.lo * 100).toFixed(1) + '–' + (comp.majorRate.hi * 100).toFixed(1) + '%).');
      else text.push('No complication grades are recorded for this year, so no complication rate can be stated.');
      var urgNR = list.filter(function (e) { return !e.urgency; }).length;
      if (urgNR) text.push('Urgency is not recorded for ' + urgNR + ' cases; elective/emergency figures are incomplete.');
      if (prev) text.push('Compared with ' + prev.year + ' (' + prev.total + ' cases): ' + (n - prev.total >= 0 ? '+' : '') + (n - prev.total) + ' cases (' + (prev.total ? ((n - prev.total) / prev.total * 100).toFixed(0) + '%' : '—') + ').');
    }

    return { year: year, label: label, months: months, entries: list, overview: o, monthly: monthly, domains: domains, complexity: complexity, urgency: urgency,
      anaesthesia: anaesthesia, sex: sex, ageBands: ageBands, ageMedian: median(ages), ageMedianText: fmtAge(median(ages)),
      multiDomain: list.filter(function (e) { return T.domainList(e.domain).length > 1; }).length, top: top, complications: comp,
      completeness: completeness, previous: prev, narrative: text };
  }

  var api = {
    applyFilter: applyFilter, countBy: countBy, series: series, crossTab: crossTab, slope: slope, wilson: wilson,
    domainTrends: domainTrends, complicationSummary: complicationSummary, privilegingSummary: privilegingSummary,
    overview: overview, cvSummary: cvSummary, median: median, monthsBetween: monthsBetween, addMonths: addMonths,
    shiftDate: shiftDate, isoDate: isoDate, remarkText: remarkText, yearsIn: yearsIn, yearReport: yearReport, MONTHS: MONTHS, PERFORMED: PERFORMED, SUPERVISED: SUPERVISED, ROLE_CODES: ROLE_CODES, explode: explode, domainsOf: domainsOf, fmtAge: fmtAge, MAJOR_COMPLICATION: MAJOR_COMPLICATION
  };
  root.SLB = root.SLB || {};
  root.SLB.analytics = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
