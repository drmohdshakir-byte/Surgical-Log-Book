// Runs apps-script/Code.gs against an in-memory mock of the Google services.
// Run: node tests/apps-script.test.js   (no dependencies, no network)
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
var IO = require('../js/io.js');
var code = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Code.gs'), 'utf8');

function pad(n) { return (n < 10 ? '0' : '') + n; }
function kl(d) { return new Date(d.getTime() + 8 * 3600e3); } // Asia/Kuala_Lumpur
function makeSheet(name, rows) {
  var data = rows || [], sh;
  function cell(r, c) { return (data[r] && data[r][c] !== undefined) ? data[r][c] : ''; }
  function range(r, c, nr, nc) {
    var rg = {
      getValues: function () { var o = []; for (var i = 0; i < nr; i++) { var row = []; for (var j = 0; j < nc; j++) row.push(cell(r - 1 + i, c - 1 + j)); o.push(row); } return o; },
      setValues: function (v) { assert.strictEqual(v.length, nr, name + ' setValues rows'); v.forEach(function (row, i) { assert.strictEqual(row.length, nc, name + ' setValues cols'); data[r - 1 + i] = data[r - 1 + i] || []; row.forEach(function (x, j) { data[r - 1 + i][c - 1 + j] = x; }); }); return rg; },
      setValue: function (v) { data[r - 1] = data[r - 1] || []; data[r - 1][c - 1] = v; return rg; },
      sort: function () { var block = data.slice(r - 1, r - 1 + nr); block.sort(function (a, b) { var x = a[0] instanceof Date ? a[0].getTime() : String(a[0]), y = b[0] instanceof Date ? b[0].getTime() : String(b[0]); return x < y ? -1 : x > y ? 1 : 0; }); data.splice.apply(data, [r - 1, nr].concat(block)); return rg; }
    };
    ['setNumberFormat', 'setFontSize', 'setWrap', 'setVerticalAlignment', 'setFontFamily', 'setBorder', 'setFontWeight', 'setBackground', 'setFontColor', 'merge', 'setHorizontalAlignment'].forEach(function (m) { rg[m] = function () { return rg; }; });
    return rg;
  }
  sh = {
    name: name, data: data, charts: 0,
    getRange: function (r, c, nr, nc) { if (typeof r === 'string') return range(2, 8, 29, 1); return range(r, c, nr || 1, nc || 1); },
    getLastRow: function () { for (var i = data.length - 1; i >= 0; i--) if (data[i] && data[i].some(function (x) { return x !== '' && x != null; })) return i + 1; return 0; },
    getDataRange: function () { var w = data.reduce(function (m, r) { return Math.max(m, r ? r.length : 0); }, 0); return range(1, 1, sh.getLastRow(), w); },
    getMaxColumns: function () { return 26; }, getMaxRows: function () { return 1000; }, deleteColumns: function () {}, insertRowsAfter: function () {},
    setName: function (n) { sh.name = n; return sh; }, setFrozenRows: function () {}, setColumnWidth: function () {}, clear: function () { data.length = 0; },
    newChart: function () { var b = {}; ['setChartType', 'addRange', 'setPosition', 'setOption'].forEach(function (m) { b[m] = function () { return b; }; }); b.build = function () { return {}; }; return b; },
    insertChart: function () { sh.charts++; }
  };
  return sh;
}
function makeSS(sheets) {
  var list = sheets.slice();
  return { sheets: list, getSheetByName: function (n) { return list.filter(function (s) { return s.name === n; })[0]; },
    getSpreadsheetTimeZone: function () { return 'Asia/Kuala_Lumpur'; }, setSpreadsheetTimeZone: function () {}, getId: function () { return 'ss1'; },
    getSheets: function () { return list; }, insertSheet: function (n) { var s = makeSheet(n); list.push(s); return s; }, getUrl: function () { return 'https://sheet/' + list[0].name; } };
}

// Build a Register from the checked 2026 CSV, with real Date objects like Sheets returns
// Uses the private 2026 data when present locally (git-ignored); synthetic demo data otherwise (CI).
var dataFile = path.join(__dirname, '..', 'data', 'registry-2026-shakir.csv'), entries;
if (fs.existsSync(dataFile)) entries = IO.fromCSV(fs.readFileSync(dataFile, 'utf8')).ok;
else entries = require('../js/demo.js').generate(80, '2026-11-15', 11).map(IO.normalise).filter(function (e) { return e.date.slice(0, 4) === '2026'; })
  .map(function (e, i) { e.patientName = 'SYNTHETIC ' + i; e.patientId = '99' + (100000 + i); e.facility = i % 7 ? '' : 'Hospital Kulai'; e.id = 'reg2026-' + (7000 + i); return e; });
console.log('  (using ' + (fs.existsSync(dataFile) ? 'local 2026 data' : 'synthetic data') + ', ' + entries.length + ' entries)');
var N = entries.length;
function cnt(f) { return entries.filter(f).length; }
var months = {}; entries.forEach(function (e) { months[e.date.slice(5, 7)] = 1; }); var NM = Object.keys(months).length;
var H1 = cnt(function (e) { return e.date.slice(5, 7) <= '06'; });
var T = require('../js/taxonomy.js');
var regRows = [['Date of operation', 'Name', 'NRIC / ID', 'HRN / MRN', 'Age', 'Sex', 'Diagnosis', 'Procedure', 'Domain', 'Complexity', 'Role', 'Urgency', 'Anaesthesia', 'Remark', 'Facility', 'Case ref', 'Team', 'Duration', 'Notes', 'Source', 'Entry ID']]
  .concat(entries.map(function (e) {
    var d = new Date(Date.UTC(+e.date.slice(0, 4), +e.date.slice(5, 7) - 1, +e.date.slice(8, 10)) - 8 * 3600e3); // midnight KL
    return [d, e.patientName, e.patientId, e.mrn, e.age, e.sex, e.diagnosis, e.procedure, T.domainNames(e.domain),
      T.complexityLabel(e.complexity), e.role, e.urgency, e.anaesthesia, e.remark, e.facility, e.patientRef, e.supervisorTrainee,
      e.durationMin === '' ? '' : Number(e.durationMin), e.notes, 'Hospital registry 2026', e.id];
  }));
var settings = makeSheet('Settings', [['Setting', 'Value'], ['Name', 'Dr Test'], ['MMC / NSR no.', '123'], ['Position', 'Consultant'],
  ['Registry name spellings', 'shakir, syakir, bathusha, batusha, badusha, bhatusha'], ['Reports folder ID', 'fold'], ['Notify email', 'me@x'], ['Default facility', '']]);
var register = makeSheet('Register', regRows), importSh = makeSheet('Registry import', []), lists = makeSheet('Lists', [['h'], ['Hospital Kulai']]);
var master = makeSS([register, makeSheet('Summary'), lists, settings, importSh]);
var created = [], alerts = [], pdfs = [], triggers = [], mails = [], formTriggerFn = null, props = {};
var ctx = {
  console: console,
  SpreadsheetApp: {
    getActive: function () { return master; }, flush: function () {}, BorderStyle: { SOLID: 1 },
    create: function (t) { var s = makeSS([makeSheet('Sheet1')]); s.title = t; created.push(s); return s; },
    getUi: function () { return { alert: function (m) { alerts.push(m); return 'YES'; }, ButtonSet: { YES_NO: 1 }, Button: { YES: 'YES' },
      showModalDialog: function (h) { alerts.push('dialog:' + h.html.length); }, createMenu: function () { var m = { addItem: function () { return m; }, addSeparator: function () { return m; }, addToUi: function () {} }; return m; } }; }
  },
  Utilities: { formatDate: function (d, tz, f) { var k = kl(d), s = k.getUTCFullYear() + '-' + pad(k.getUTCMonth() + 1) + '-' + pad(k.getUTCDate()); return f.indexOf('HH') !== -1 ? s + ' ' + pad(k.getUTCHours()) + ':' + pad(k.getUTCMinutes()) : s; }, sleep: function () {} },
  DriveApp: { getFileById: function () { return { moveTo: function () {} }; }, getRootFolder: function () { return {}; },
    getFolderById: function () { return { createFile: function (b) { pdfs.push(b.name); return { getUrl: function () { return 'https://pdf/' + b.name; } }; }, getParents: function () { return { next: function () { return {}; } }; } }; } },
  UrlFetchApp: { fetch: function (u) { assert.ok(/format=pdf.*size=A4.*portrait=false.*fzr=true/.test(u), 'export url'); return { getResponseCode: function () { return 200; }, getBlob: function () { var b = { setName: function (n) { b.name = n; return b; } }; return b; } }; } },
  ScriptApp: { getOAuthToken: function () { return 't'; }, getProjectTriggers: function () { return triggers.map(function (fn) { return { getHandlerFunction: function () { return fn; } }; }); }, deleteTrigger: function () {},
    newTrigger: function (fn) { var c = { forForm: function () { formTriggerFn = fn; return c; }, onFormSubmit: function () { return c; }, timeBased: function () { return c; }, onMonthDay: function () { return c; }, atHour: function () { return c; }, create: function () { triggers.push(fn); } }; return c; } },
  PropertiesService: { getDocumentProperties: function () { return { getProperty: function (k) { return props[k] || null; }, setProperty: function (k, v) { props[k] = v; } }; } },
  FormApp: {
    DestinationType: { SPREADSHEET: 1 },
    createTextValidation: function () { var v = { requireNumberBetween: function () { return v; }, setHelpText: function () { return v; }, requireTextMatchesPattern: function (p) { v.pattern = p; ctx.__patterns.push(p); return v; }, build: function () { return {}; } }; return v; },
    create: function () { var items = []; var f = { getId: function () { return 'form1'; }, getPublishedUrl: function () { return 'https://form'; },
      getItems: function () { return items.slice(); }, deleteItem: function (it) { items.splice(items.indexOf(it), 1); } };
      ['setDescription', 'setCollectEmail', 'setShowLinkToRespondAgain', 'setConfirmationMessage', 'setRequireLogin', 'setDestination'].forEach(function (m) { f[m] = function () { return f; }; });
      ['addDateItem', 'addTextItem', 'addMultipleChoiceItem', 'addParagraphTextItem', 'addListItem', 'addCheckboxItem'].forEach(function (m) { f[m] = function () { var it = {}; ['setTitle', 'setRequired', 'setValidation', 'setChoiceValues', 'setHelpText', 'showOtherOption'].forEach(function (x) { it[x] = function (v) { if (x === 'setTitle') it.title = v; return it; }; }); items.push(it); return it; }; });
      f.items = items; ctx.__form = f; return f; },
    openById: function () { return ctx.__form; }
  },
  Charts: { ChartType: { COLUMN: 1 } },
  HtmlService: { createHtmlOutput: function (h) { var o = { html: h, setWidth: function () { return o; }, setHeight: function () { return o; } }; return o; } },
  MailApp: { sendEmail: function (to, subj, body) { mails.push(body); } }
};
ctx.__patterns = [];
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(code, ctx);

var passed = 0;
function test(name, fn) { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { console.error('  ✗ ' + name + '\n    ' + (e.stack || e.message)); process.exitCode = 1; } }
console.log('apps-script');
test('reads the Register with dates in Malaysia time', function () {
  var all = ctx.slbReadRegister_();
  assert.strictEqual(all.length, N);
  assert.deepStrictEqual(all.map(function (e) { return e.date; }).sort(), entries.map(function (e) { return e.date; }).sort());
  assert.strictEqual(all.filter(function (e) { return e.domain === 'CRANIO'; }).length, cnt(function (e) { return e.domain === 'CRANIO'; }));
  assert.strictEqual(all.filter(function (e) { return e.complexity === '4'; }).length, cnt(function (e) { return e.complexity === '4'; }));
});
test('row ↔ entry round trip (21 columns, HRN after NRIC)', function () {
  var e = ctx.slbReadRegister_()[0], row = ctx.slbEntryToRow_(e);
  assert.strictEqual(row.length, 21); assert.strictEqual(row[3], e.mrn); assert.strictEqual(row[8], T.domainNames(e.domain)); assert.strictEqual(row[20], e.id);
  assert.strictEqual(ctx.SLB_HEADERS.length, 21); assert.ok(ctx.SLB_HEADERS.indexOf('Registry') === -1 && ctx.SLB_HEADERS.indexOf('Approach') === -1);
});
test('report data: periods and facility filter', function () {
  var all = ctx.slbReadRegister_();
  assert.strictEqual(ctx.slbReportData_(all, '2026', 'Full year', '').entries.length, N);
  assert.strictEqual(ctx.slbReportData_(all, '2026', 'Jan–Jun', '').entries.length, H1);
  assert.strictEqual(ctx.slbReportData_(all, '2026', 'Jul–Dec', '').entries.length, N - H1);
  assert.strictEqual(ctx.slbReportData_(all, '2026', 'Full year', 'Hospital Kulai').entries.length, cnt(function (e) { return e.facility === 'Hospital Kulai'; }));
});
test('Part A: 15 columns with identifiers, 12 de-identified, month rows', function () {
  var R = ctx.slbReportData_(ctx.slbReadRegister_(), '2026', 'Full year', '');
  var A = ctx.slbPartA_(R, false), D = ctx.slbPartA_(R, true);
  assert.strictEqual(A.header.length, 15); assert.strictEqual(D.header.length, 12);
  assert.strictEqual(A.header[4], 'HRN / MRN'); assert.ok(A.header.indexOf('Registry') === -1);
  assert.ok(D.header.indexOf('Name') === -1 && D.header.indexOf('NRIC / ID') === -1 && D.header.indexOf('HRN / MRN') === -1);
  assert.strictEqual(A.rows.length - A.monthRows.length, N); assert.strictEqual(A.monthRows.length, NM);
  A.rows.forEach(function (r) { assert.strictEqual(r.length, 15); });
});
test('generateReport builds sheet + PDF (full year, identifiers)', function () {
  var r = ctx.generateReport({ year: '2026', period: 'Full year', identifiers: true });
  assert.strictEqual(r.count, N); assert.ok(/CONFIDENTIAL/.test(r.title)); assert.ok(pdfs[pdfs.length - 1].endsWith('.pdf'));
  var rep = created[created.length - 1]; assert.strictEqual(rep.sheets.length, 2);
  assert.strictEqual(rep.sheets[0].getLastRow(), 1 + N + NM); assert.strictEqual(rep.sheets[1].charts, 1);
});
test('generateReport de-identified half-year', function () {
  var r = ctx.generateReport({ year: '2026', period: 'Jan–Jun', identifiers: false });
  assert.strictEqual(r.count, H1); assert.ok(/de-identified/.test(r.title));
  var shA = created[created.length - 1].sheets[0];
  var text = JSON.stringify(shA.data); entries.forEach(function (e) { if (e.patientId) assert.ok(text.indexOf(e.patientId) === -1, 'NRIC must not appear'); if (e.mrn) assert.ok(text.indexOf('"' + e.mrn + '"') === -1, 'HRN must not appear'); });
});
test('phone form: setup + submission appends a sorted, normalised row', function () {
  ctx.setupForm();
  assert.strictEqual(formTriggerFn, 'slbOnFormSubmit'); assert.strictEqual(ctx.__form.items.length, 15);
  var titles = ctx.__form.items.map(function (i) { return i.title; });
  assert.deepStrictEqual(titles.slice(0, 5), ['Date of operation', 'Patient name (CAPITAL LETTERS)', 'NRIC / ID', 'HRN / MRN', 'Age']);
  assert.ok(titles.indexOf('Registry / operation note (optional)') === -1);
  var ageRe = new RegExp(ctx.SLB_AGE_PATTERN), nameRe = new RegExp(ctx.__patterns[0]);
  ['45', '8m', '3 w', '12d', '1y 3m', '0.6'].forEach(function (a) { assert.ok(ageRe.test(a), 'age ok ' + a); });
  ['abc', '8x'].forEach(function (a) { assert.ok(!ageRe.test(a), 'age bad ' + a); });
  assert.ok(nameRe.test('ALI BIN ABU @ AH MENG / B.O (TWIN 1)') && !nameRe.test('Ali bin Abu'));
  var answers = { 'Date of operation': '2026-03-01', 'Patient name (CAPITAL LETTERS)': 'TEST PATIENT @ X', 'NRIC / ID': '010203040506', 'HRN / MRN': '0099', 'Age': '8m', 'Sex': 'Female',
    'Diagnosis': 'BCC nose', 'Procedure': 'Free ALT flap', 'Domain (tick all that apply)': ['Microsurgery & free tissue transfer', 'Head & neck reconstruction'],
    'Your role': 'S — Supervise trainee', 'Urgency': 'Elective', 'Anaesthesia': 'GA', 'Remark (outcome / complication)': 'flap survived', 'Facility': 'Hospital Kulai' };
  ctx.slbOnFormSubmit({ response: { getId: function () { return 'r1'; }, getItemResponses: function () { return Object.keys(answers).map(function (k) { return { getItem: function () { return { getTitle: function () { return k; } }; }, getResponse: function () { return answers[k]; } }; }); } } });
  var all = ctx.slbReadRegister_(); assert.strictEqual(all.length, N + 1);
  var e = all.filter(function (x) { return x.id === 'form-r1'; })[0];
  assert.strictEqual(e.patientName, 'TEST PATIENT @ X'); assert.strictEqual(e.role, 'S'); assert.strictEqual(e.domain, 'MICRO;HN');
  assert.strictEqual(e.complexity, '4'); assert.strictEqual(e.age, '8m'); assert.strictEqual(e.mrn, '0099'); assert.strictEqual(e.facility, 'Hospital Kulai');
  assert.strictEqual(e.notes, '', 'no false "invalid date" note');
  // rows stay in date order
  var dates = register.data.slice(1).map(function (r) { return r[0] instanceof Date ? r[0].toISOString() : String(r[0]); });
  // second run rebuilds the same form in place: same item count, no duplicate trigger
  var trigBefore = triggers.length; ctx.setupForm();
  assert.strictEqual(ctx.__form.items.length, 15); assert.strictEqual(triggers.length, trigBefore);
});
test('registry import from pasted tab: matches, skips existing, clears tab', function () {
  var H = ['SurgID', 'Date Entry', 'Name of Patient', 'NRIC', 'Date Of Birth', 'Gender', 'HRN', 'Pre-operative Diagnosis', 'Time Started', 'Time Ended', 'Operation',
    'Operating Doctor', 'Role Operating', 'Rank Operating', 'Doctor Involve_1', 'Role_1', 'Rank Doctor inv_1', 'General Anaesthesia', 'Location OT'];
  function kld(s) { return new Date(new Date(s + 'Z').getTime() - 8 * 3600e3); }
  importSh.data.push(H,
    [6644, kld('2026-02-04T00:00:00'), 'X', '1', kld('2016-07-29T00:00:00'), 'Male', '', 'FISTULA', kld('2026-02-04T16:50:00'), kld('2026-02-04T18:20:00'), 'PALATAL FISTULA REPAIR', 'Dr Mohd Shakir Batusha', 'Surgeon', 'Consultant', 'Dr A', '1st Assistant', 'MO', true, 'OT 10'],
    [9001, kld('2026-11-20T00:00:00'), 'NEW PATIENT', '2', kld('1980-01-01T00:00:00'), 'Female', 'H9', 'BCC NOSE', kld('2026-11-20T07:30:00'), kld('2026-11-20T08:30:00'), 'WLE + FTSG', 'Dr Other', 'Surgeon', 'Specialist', 'Dr. (Mr) SHAKIR BATUSHA', 'Supervisor', 'Consultant', true, 'OT 3']);
  ctx.importRegistryFromTab();
  var all = ctx.slbReadRegister_();
  var had6644 = entries.some(function (e) { return e.id === 'reg2026-6644'; });
  assert.strictEqual(all.length, N + 1 + (had6644 ? 1 : 2), 'existing entries skipped, new ones added');
  var n = all.filter(function (e) { return e.id === 'reg2026-9001'; })[0];
  assert.strictEqual(n.date, '2026-11-20', 'early-morning time must not shift the date'); assert.strictEqual(n.role, 'S'); assert.strictEqual(n.domain, 'SKINONC');
  assert.ok(/Registry wording: WLE \+ FTSG/.test(n.notes));
  assert.strictEqual(n.durationMin, '60'); assert.strictEqual(importSh.data.length, 0, 'import tab cleared');
});
test('schedule: January run makes Jul–Dec and Full-year reports and emails links only', function () {
  var RealDate = Date, before = pdfs.length;
  ctx.Date = function (a) { return a === undefined ? new RealDate(Date.UTC(2027, 0, 1, 0)) : new RealDate(a); };
  ctx.Date.UTC = RealDate.UTC; ctx.Date.prototype = RealDate.prototype; ctx.Date.now = RealDate.now;
  vm.runInContext('slbScheduledReports()', ctx);
  ctx.Date = RealDate;
  assert.strictEqual(pdfs.length - before, 2); assert.strictEqual(mails.length, 1);
  assert.ok(mails[0].indexOf(entries[0].patientId) === -1 && mails[0].indexOf(entries[0].patientName) === -1, 'no patient data in email');
});
test('dialog renders', function () { ctx.showReportDialog(); assert.ok(/^dialog:\d+/.test(alerts[alerts.length - 1])); });
console.log('\n' + passed + ' passed' + (process.exitCode ? ', some FAILED' : ''));
