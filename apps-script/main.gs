/* ======================================================================
 * Surgical Log Book — Google Sheets automation (Apps Script)
 * Menu: Surgical Log Book → Generate report… / Import pasted hospital registry /
 *       Set up phone entry form / Turn on automatic half-yearly reports
 * Contains NO patient data. Reads/writes only the spreadsheet it is bound to
 * and the Reports folder named in Settings.
 * ====================================================================== */

var SLB_REG = 'Register', SLB_SET = 'Settings', SLB_LISTS = 'Lists', SLB_IMPORT = 'Registry import';
// Register layout (2026-12): 21 columns. Column numbers used below: NRIC 3, HRN 4, Age 5, Case ref 16, Entry ID 21.
var SLB_HEADERS = ['Date of operation', 'Name', 'NRIC / ID', 'HRN / MRN', 'Age (e.g. 45, 8m, 12d)', 'Sex', 'Diagnosis', 'Procedure',
  'Domain', 'Complexity', 'Role', 'Urgency', 'Anaesthesia', 'Remark (outcome / complication)', 'Facility', 'Case ref', 'Team',
  'Duration (min)', 'Notes', 'Source', 'Entry ID'];
var SLB_COL_ID = 21;
var SLB_AGE_PATTERN = '^\\s*\\d+(\\.\\d+)?\\s*([yYmMwWdD][a-zA-Z]*)?(\\s*\\d+(\\.\\d+)?\\s*[yYmMwWdD][a-zA-Z]*)*\\s*$';
var SLB_PERIODS = { 'Full year': [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 'Jan–Jun': [0, 1, 2, 3, 4, 5], 'Jul–Dec': [6, 7, 8, 9, 10, 11] };
var SLB_FORM = { date: 'Date of operation', name: 'Patient name (CAPITAL LETTERS)', nric: 'NRIC / ID', hrn: 'HRN / MRN',
  age: 'Age', sex: 'Sex', dx: 'Diagnosis', proc: 'Procedure', domain: 'Domain (tick all that apply)', cx: 'Complexity',
  role: 'Your role', urg: 'Urgency', an: 'Anaesthesia', remark: 'Remark (outcome / complication)', fac: 'Facility' };

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Surgical Log Book')
    .addItem('Generate report… (A4 PDF)', 'showReportDialog')
    .addItem('Import pasted hospital registry', 'importRegistryFromTab')
    .addSeparator()
    .addItem('Set up / update phone entry form', 'setupForm')
    .addItem('Show phone form link', 'showFormLink')
    .addItem('Turn on automatic half-yearly reports', 'installSchedule')
    .addSeparator()
    .addItem('Sort Register by date of operation', 'slbSortRegister')
    .addToUi();
}

// ---------------------------------------------------------------- pure helpers
function slbIsDate_(v) { return v != null && typeof v === 'object' && typeof v.getTime === 'function' && !isNaN(v.getTime()); }
function slbDomainName_(code) { return SLB.taxonomy.domainNames(code); }
function slbComplexityLabel_(code) { return SLB.taxonomy.complexityLabel(code) || ''; }

function slbRowToEntry_(row, fmtDate) {
  var d = row[0];
  var date = slbIsDate_(d) ? fmtDate(d) : SLB.io.parseDate(String(d || ''));
  var raw = {
    date: date, patientName: row[1], patientId: row[2], mrn: row[3], age: row[4], sex: row[5], diagnosis: row[6], procedure: row[7],
    domain: row[8], complexity: row[9], role: row[10], urgency: row[11], anaesthesia: row[12], remark: row[13],
    facility: row[14], patientRef: row[15], supervisorTrainee: row[16], durationMin: row[17],
    notes: row[18], tags: row[19], id: row[20]
  };
  var e = SLB.io.normalise(raw);
  if (!row[20]) e.id = ''; // keep "no id" visible to caller
  return e;
}

function slbEntryToRow_(e) {
  return [e.date, e.patientName, e.patientId, e.mrn, e.age, e.sex, e.diagnosis, e.procedure,
    slbDomainName_(e.domain), slbComplexityLabel_(e.complexity), e.role, e.urgency, e.anaesthesia, e.remark,
    e.facility, e.patientRef, e.supervisorTrainee, e.durationMin === '' ? '' : Number(e.durationMin),
    e.notes, e.tags, e.id];
}

function slbPeriodLabel_(year, period) { return period === 'Full year' ? 'Year ' + year : period + ' ' + year; }

// Builds the data for a report: entries filtered by period/facility + analysis
function slbReportData_(all, year, period, facility) {
  var months = SLB_PERIODS[period] || SLB_PERIODS['Full year'];
  var pool = facility ? all.filter(function (e) { return e.facility === facility; }) : all;
  var R = SLB.analytics.yearReport(pool, year, { months: months, label: slbPeriodLabel_(year, period),
    prevLabel: slbPeriodLabel_(Number(year) - 1, period), coreFields: SLB.io.CORE });
  return R;
}

// Part A rows: header + data with month separator rows. deid = drop Name, NRIC and HRN.
function slbPartA_(R, deid) {
  var cols = SLB.io.CORE.filter(function (c) { return !(deid && (c[0] === 'patientName' || c[0] === 'patientId' || c[0] === 'mrn')); });
  var header = ['#'].concat(cols.map(function (c) { return c[1]; }));
  var rows = [], monthRows = [], cur = '', n = 0;
  R.entries.forEach(function (e) {
    var m = e.date.slice(5, 7);
    if (m !== cur) {
      cur = m;
      var count = R.entries.filter(function (x) { return x.date.slice(5, 7) === m; }).length;
      var r = [SLB.analytics.MONTHS[Number(m) - 1] + ' ' + R.year + ' — ' + count + ' case' + (count === 1 ? '' : 's')];
      while (r.length < header.length) r.push('');
      monthRows.push(rows.length); rows.push(r);
    }
    n++;
    rows.push([n].concat(cols.map(function (c) {
      var f = c[0];
      if (f === 'domain') return slbDomainName_(e.domain);
      if (f === 'complexity') return slbComplexityLabel_(e.complexity);
      if (f === 'remark') return SLB.analytics.remarkText(e);
      return e[f] == null ? '' : String(e[f]);
    })));
  });
  return { header: header, rows: rows, monthRows: monthRows };
}

// Part B as a list of blocks: {title, header, rows} or {text:[...]} or {kv:[[k,v]]}
function slbPartB_(R, meta) {
  var o = R.overview, n = o.total;
  function pc(x) { return n ? (x / n * 100).toFixed(1) + '%' : '—'; }
  var B = [];
  B.push({ kv: [['Name', meta.name || '—'], ['MMC / NSR no.', meta.regNo || '—'], ['Position', meta.position || '—'],
    ['Period', R.label + (meta.facility ? ' — ' + meta.facility : ' — all facilities')], ['Generated', meta.generated], ['Total cases', n]] });
  B.push({ title: 'B1. Key figures', header: ['Measure', 'n', '%'], rows: [
    ['Performed (P + PS)', o.performed, pc(o.performed)], ['Supervised trainee (ST + SU)', o.supervised, pc(o.supervised)],
    ['Assisted (A)', o.assisted, pc(o.assisted)], ['Observed (O)', o.observed, pc(o.observed)],
    ['Major / complex major', o.majorPlus, pc(o.majorPlus)], ['Emergency', o.emergency, pc(o.emergency)],
    ['Domains covered', o.domains + ' / ' + SLB.taxonomy.DOMAINS.length, ''], ['Median age', R.ageMedianText, ''],
    ['Median duration (min)', o.medianDuration == null ? '—' : o.medianDuration, '']] });
  B.push({ title: 'B2. Analysis', text: R.narrative.length ? R.narrative : ['No cases in this period.'] });
  B.push({ title: 'B3. Monthly activity', header: ['Month', 'Performed', 'Supervised', 'Assisted', 'Observed', 'Total'], chart: true,
    rows: R.monthly.map(function (m) { return [m.month, m.Performed, m.Supervised, m.Assisted, m.Observed, m.total]; })
      .concat([['Total', o.performed, o.supervised, o.assisted, o.observed, n]]) });
  B.push({ title: 'B4. Case mix by domain and role', header: ['Domain', 'Performed', 'Supervised', 'Assisted', 'Observed', 'Total', '% of period'],
    rows: R.domains.rows.map(function (r) { return [r.key].concat(r.cells, [r.total, pc(r.total)]); })
      .concat([['Total (case–domain entries)'].concat(R.domains.colTotals, [R.domains.grand, ''])]),
    note: 'A case listed under several domains is counted once in each of them, so domain totals can exceed the ' + n + ' cases' +
      (R.multiDomain ? ' (' + R.multiDomain + ' case' + (R.multiDomain === 1 ? '' : 's') + ' with more than one domain).' : '.') });
  B.push({ title: 'B5. Complexity', header: ['Complexity', 'n', '%'], rows: R.complexity.map(function (x) { return [x.key, x.count, pc(x.count)]; }) });
  B.push({ title: 'B6. Urgency', header: ['Urgency', 'n', '%'], rows: R.urgency.map(function (x) { return [x.key, x.count, pc(x.count)]; }) });
  B.push({ title: 'B7. Anaesthesia', header: ['Anaesthesia', 'n', '%'], rows: R.anaesthesia.map(function (x) { return [x.key, x.count, pc(x.count)]; }) });
  B.push({ title: 'B8. Patients', header: ['Group', 'n', '%'], rows: R.sex.map(function (x) { return ['Sex: ' + x.key, x.count, pc(x.count)]; })
    .concat(R.ageBands.map(function (x) { return ['Age ' + x.key + ' y', x.count, pc(x.count)]; })) });
  B.push({ title: 'B9. Ten most frequent procedures', header: ['Procedure', 'n', '%'], rows: R.top.map(function (x, i) { return [(i + 1) + '. ' + x.key, x.count, pc(x.count)]; }) });
  B.push({ title: 'B10. Outcomes', header: ['Measure', 'n', ''], rows: [['Cases with a remark recorded', R.complications.withRemark, pc(R.complications.withRemark)],
    ['Cases without a remark', n - R.complications.withRemark, pc(n - R.complications.withRemark)]],
    note: 'Self-recorded outcomes under-count compared with prospective audit; not suitable for benchmarking against published series.' });
  var k = 11;
  if (R.previous) {
    B.push({ title: 'B' + (k++) + '. Comparison with ' + R.previous.year, header: ['Domain', R.previous.year, R.label, 'Change'],
      rows: R.previous.domains.map(function (d) { return [d.key, d.prev, d.cur, (d.cur - d.prev >= 0 ? '+' : '') + (d.cur - d.prev)]; })
        .concat([['Total', R.previous.total, n, (n - R.previous.total >= 0 ? '+' : '') + (n - R.previous.total)]]) });
  }
  B.push({ title: 'B' + (k++) + '. Data completeness', header: ['Field', 'Filled', 'Missing', '% complete'],
    rows: R.completeness.map(function (c) { return [c.field, c.filled, c.missing, pc(c.filled)]; }) });
  B.push({ title: 'Declaration', text: ['I declare that the above is a true record of my surgical and procedural activity for ' + R.label + '.',
    '', 'Signature: ______________________________          Date: ________________', '',
    'Verified by (Head of Department): ______________________________          Date: ________________'] });
  return B;
}

// ---------------------------------------------------------------- sheet access
function slbTz_() { return SpreadsheetApp.getActive().getSpreadsheetTimeZone(); }
function slbFmt_(d) { return Utilities.formatDate(d, slbTz_(), 'yyyy-MM-dd'); }

function slbSettings_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(SLB_SET), vals = sh.getRange(2, 1, Math.max(1, sh.getLastRow() - 1), 2).getValues(), s = {};
  vals.forEach(function (r) { s[String(r[0]).trim()] = String(r[1]).trim(); });
  return { name: s['Name'], regNo: s['MMC / NSR no.'], position: s['Position'], nameVariants: s['Registry name spellings'],
    folderId: s['Reports folder ID'], email: s['Notify email'], defaultFacility: s['Default facility'] };
}

function slbReadRegister_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(SLB_REG), last = sh.getLastRow();
  if (last < 2) return [];
  var tz = slbTz_();
  return sh.getRange(2, 1, last - 1, SLB_HEADERS.length).getValues()
    .filter(function (r) { return r[0] !== '' && r[0] !== null; })
    .map(function (r) { return slbRowToEntry_(r, function (d) { return Utilities.formatDate(d, tz, 'yyyy-MM-dd'); }); });
}

function slbExistingIds_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(SLB_REG), last = sh.getLastRow(), ids = {};
  if (last < 2) return ids;
  sh.getRange(2, SLB_COL_ID, last - 1, 1).getValues().forEach(function (r) { if (r[0]) ids[String(r[0])] = true; });
  return ids;
}

function slbAppendEntries_(entries) {
  if (!entries.length) return;
  var sh = SpreadsheetApp.getActive().getSheetByName(SLB_REG);
  var rows = entries.map(slbEntryToRow_).map(function (r) {
    return r.map(function (v, i) { return (typeof v === 'string' && /^[=+\-@]/.test(v)) ? "'" + v : v; });
  });
  var start = sh.getLastRow() + 1;
  sh.getRange(start, 3, rows.length, 3).setNumberFormat('@');   // NRIC, HRN, Age kept as typed
  sh.getRange(start, 16, rows.length, 1).setNumberFormat('@');  // Case ref
  sh.getRange(start, SLB_COL_ID, rows.length, 1).setNumberFormat('@');
  sh.getRange(start, 1, rows.length, SLB_HEADERS.length).setValues(rows);
  slbSortRegister();
}

// Keeps the Register in order of date of operation (oldest first)
function slbSortRegister() {
  var sh = SpreadsheetApp.getActive().getSheetByName(SLB_REG), last = sh.getLastRow();
  if (last > 2) sh.getRange(2, 1, last - 1, SLB_HEADERS.length).sort({ column: 1, ascending: true });
}

// ---------------------------------------------------------------- phone form
function setupForm() {
  var ui = SpreadsheetApp.getUi(), props = PropertiesService.getDocumentProperties(), ss = SpreadsheetApp.getActive();
  var T = SLB.taxonomy, s = slbSettings_(), form = null, isNew = false, existing = props.getProperty('SLB_FORM_ID');
  if (existing) { try { form = FormApp.openById(existing); } catch (err) { form = null; } }
  if (form) { form.getItems().forEach(function (it) { form.deleteItem(it); }); }   // rebuild in place: same link, same trigger
  else { form = FormApp.create('Surgical Log — new case'); isNew = true; }
  form.setDescription('CONFIDENTIAL — patient identifiers. For the surgeon\'s personal log book only; entries go straight into the Master Register.')
    .setCollectEmail(false).setShowLinkToRespondAgain(true).setConfirmationMessage('Saved to your Surgical Log Book. ✔');
  try { form.setRequireLogin(true); } catch (err) { /* not available on all accounts */ }
  form.addDateItem().setTitle(SLB_FORM.date).setRequired(true);
  form.addTextItem().setTitle(SLB_FORM.name).setHelpText('CAPITAL LETTERS only. Symbols such as @ / . , \' ( ) - are allowed, e.g. ALI BIN ABU @ AH MENG, B/O SITI')
    .setValidation(FormApp.createTextValidation().setHelpText('Please type the name in CAPITAL LETTERS').requireTextMatchesPattern('^[^a-z]*$').build());
  form.addTextItem().setTitle(SLB_FORM.nric);
  form.addTextItem().setTitle(SLB_FORM.hrn);
  form.addTextItem().setTitle(SLB_FORM.age).setHelpText('Years as a number (45), or with units: 8m = 8 months, 3w = 3 weeks, 12d = 12 days, 1y 3m')
    .setValidation(FormApp.createTextValidation().setHelpText('Use e.g. 45, 8m, 3w, 12d or 1y 3m').requireTextMatchesPattern(SLB_AGE_PATTERN).build());
  form.addMultipleChoiceItem().setTitle(SLB_FORM.sex).setChoiceValues(['Male', 'Female']);
  form.addParagraphTextItem().setTitle(SLB_FORM.dx);
  form.addTextItem().setTitle(SLB_FORM.proc).setRequired(true).setHelpText('e.g. Free ALT flap, Cleft palate repair, Surgical debridement');
  form.addCheckboxItem().setTitle(SLB_FORM.domain).setRequired(true).setChoiceValues(T.DOMAINS.map(function (d) { return d.name; }));
  form.addListItem().setTitle(SLB_FORM.cx).setChoiceValues(T.COMPLEXITY.map(function (c) { return c.label; }));
  form.addListItem().setTitle(SLB_FORM.role).setRequired(true).setChoiceValues(T.ROLES.map(function (r) { return r.code + ' — ' + r.label; }));
  form.addListItem().setTitle(SLB_FORM.urg).setChoiceValues(T.URGENCY);
  form.addListItem().setTitle(SLB_FORM.an).setChoiceValues(T.ANAESTHESIA);
  form.addParagraphTextItem().setTitle(SLB_FORM.remark);
  var facs = ss.getSheetByName(SLB_LISTS).getRange('H2:H51').getValues().map(function (r) { return String(r[0]).trim(); }).filter(String);
  if (facs.length) form.addListItem().setTitle(SLB_FORM.fac).setChoiceValues(facs).setHelpText('To add a hospital: type it in the Lists tab (column H), then run "Set up / update phone entry form" again');
  else form.addTextItem().setTitle(SLB_FORM.fac);
  if (isNew) {
    form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
    if (s.folderId) { try { DriveApp.getFileById(form.getId()).moveTo(DriveApp.getFolderById(s.folderId).getParents().next()); } catch (err) { /* leave in My Drive */ } }
    props.setProperty('SLB_FORM_ID', form.getId());
  }
  var hasTrigger = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'slbOnFormSubmit'; });
  if (!hasTrigger) ScriptApp.newTrigger('slbOnFormSubmit').forForm(form).onFormSubmit().create();
  ui.alert((isNew ? 'Phone form created.' : 'Phone form updated with the new fields — the link stays the same.') +
    '\n\n' + form.getPublishedUrl() + '\n\nEach submission is added to the Register automatically, in date order. Keep the link private.');
}

function showFormLink() {
  var id = PropertiesService.getDocumentProperties().getProperty('SLB_FORM_ID'), ui = SpreadsheetApp.getUi();
  if (!id) { ui.alert('No phone form yet. Use "Set up phone entry form" first.'); return; }
  ui.alert('Phone form link:\n\n' + FormApp.openById(id).getPublishedUrl());
}

function slbOnFormSubmit(e) {
  var a = {};
  e.response.getItemResponses().forEach(function (ir) { a[ir.getItem().getTitle()] = ir.getResponse(); });
  var s = slbSettings_();
  var raw = {
    date: a[SLB_FORM.date], patientName: String(a[SLB_FORM.name] || '').toUpperCase(), patientId: a[SLB_FORM.nric], mrn: a[SLB_FORM.hrn], age: a[SLB_FORM.age],
    sex: a[SLB_FORM.sex] === 'Male' ? 'M' : a[SLB_FORM.sex] === 'Female' ? 'F' : '', diagnosis: a[SLB_FORM.dx], procedure: a[SLB_FORM.proc],
    domain: [].concat(a[SLB_FORM.domain] || []).join(', '), complexity: a[SLB_FORM.cx],
    role: String(a[SLB_FORM.role] || '').split(' — ')[0], urgency: a[SLB_FORM.urg], anaesthesia: a[SLB_FORM.an], remark: a[SLB_FORM.remark],
    facility: a[SLB_FORM.fac] || s.defaultFacility, tags: 'Phone form',
    id: 'form-' + e.response.getId()
  };
  var entry = SLB.io.normalise(raw);
  var errs = SLB.io.validate(entry);
  if (errs.length) entry.notes = 'Check entry: ' + errs.join('; ');
  slbAppendEntries_([entry]);
}

// ---------------------------------------------------------------- registry import
function importRegistryFromTab() {
  var ui = SpreadsheetApp.getUi(), ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(SLB_IMPORT), tz = slbTz_();
  var rows = sh.getDataRange().getValues();
  if (rows.length < 2) { ui.alert('Paste the whole hospital registry sheet (including the header row) into cell A1 of the "' + SLB_IMPORT + '" tab first.'); return; }
  rows = rows.map(function (r) { return r.map(function (v) { return slbIsDate_(v) ? Utilities.formatDate(v, tz, 'yyyy-MM-dd HH:mm') : v; }); });
  var res;
  try { res = SLB.registry.registryToEntries(rows, slbSettings_().nameVariants); }
  catch (err) { ui.alert('Could not import: ' + err.message); return; }
  var ids = slbExistingIds_(), fresh = [], skipped = 0, bad = [];
  res.entries.forEach(function (raw) {
    var e = SLB.io.normalise(raw), errs = SLB.io.validate(e);
    if (errs.length) bad.push(e.patientRef + ': ' + errs.join('; '));
    else if (ids[e.id]) skipped++;
    else fresh.push(e);
  });
  var coSurg = fresh.filter(function (e) { return /review|change to ST/.test(e.notes); }).length;
  var msg = (rows.length - 1) + ' registry rows read; ' + res.entries.length + ' involve you.\n' + fresh.length + ' new · ' + skipped +
    ' already in the Register (skipped, your edits kept) · ' + bad.length + ' rejected.\n' + coSurg + ' new entries need a role check (co-surgeon listed).' +
    (bad.length ? '\n\nRejected:\n' + bad.slice(0, 15).join('\n') : '');
  if (!fresh.length) { ui.alert(msg); return; }
  if (ui.alert(msg + '\n\nAdd the ' + fresh.length + ' new entries now?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  slbAppendEntries_(fresh);
  if (ui.alert('Added. The import tab still holds the full hospital registry (other surgeons\' patients). Clear it now?', ui.ButtonSet.YES_NO) === ui.Button.YES) sh.clear();
}

// ---------------------------------------------------------------- reports
function showReportDialog() {
  var all = slbReadRegister_(), years = SLB.analytics.yearsIn(all), cur = String(new Date().getFullYear());
  if (years.indexOf(cur) === -1) years.push(cur);
  years.sort().reverse();
  var facs = {}; all.forEach(function (e) { if (e.facility) facs[e.facility] = 1; });
  function esc(x) { return String(x).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var html = '<style>body{font:13px Arial,sans-serif}label{display:block;margin:10px 0 3px}select{width:100%;padding:5px}' +
    'button{margin-top:16px;padding:9px 16px;background:#0f6b74;color:#fff;border:0;border-radius:5px;font-weight:bold}#out{margin-top:14px;line-height:1.6}</style>' +
    '<label>Year</label><select id="y">' + years.map(function (y) { return '<option>' + y + '</option>'; }).join('') + '</select>' +
    '<label>Period</label><select id="p"><option>Full year</option><option>Jan–Jun</option><option>Jul–Dec</option></select>' +
    '<label>Facility</label><select id="f"><option value="">All facilities</option>' + Object.keys(facs).sort().map(function (f) { return '<option value="' + esc(f) + '">' + esc(f) + '</option>'; }).join('') + '</select>' +
    '<label><input type="checkbox" id="i" checked> Include patient name and NRIC (credentialing version)</label>' +
    '<button onclick="go()">Generate A4 report</button><div id="out"></div>' +
    '<script>function go(){var o=document.getElementById("out");o.textContent="Generating… this can take up to a minute.";' +
    'google.script.run.withSuccessHandler(function(r){o.innerHTML="Done — "+r.count+" cases.<br><a target=_blank href=\\""+r.pdfUrl+"\\">Open PDF</a> · <a target=_blank href=\\""+r.sheetUrl+"\\">Open report sheet</a>";})' +
    '.withFailureHandler(function(e){o.textContent="Error: "+e.message;}).generateReport({year:document.getElementById("y").value,period:document.getElementById("p").value,' +
    'facility:document.getElementById("f").value,identifiers:document.getElementById("i").checked});}</script>';
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(380).setHeight(400), 'Generate report');
}

function generateReport(opts) {
  opts = opts || {};
  var s = slbSettings_(), year = String(opts.year || new Date().getFullYear()), period = opts.period || 'Full year';
  var R = slbReportData_(slbReadRegister_(), year, period, opts.facility || '');
  var deid = opts.identifiers === false;
  var title = 'Surgical Log Book — ' + (s.name || '') + ' — ' + R.label + (opts.facility ? ' — ' + opts.facility : '') + (deid ? ' — de-identified' : ' — CONFIDENTIAL');
  var rep = SpreadsheetApp.create(title), file = DriveApp.getFileById(rep.getId());
  var folder = s.folderId ? DriveApp.getFolderById(s.folderId) : DriveApp.getRootFolder();
  file.moveTo(folder);
  rep.setSpreadsheetTimeZone(slbTz_());

  // Part A
  var A = slbPartA_(R, deid), shA = rep.getSheets()[0];
  shA.setName('Part A — Case register');
  var W = A.header.length, nRows = A.rows.length + 1;
  if (shA.getMaxColumns() > W) shA.deleteColumns(W + 1, shA.getMaxColumns() - W);
  if (shA.getMaxRows() < nRows) shA.insertRowsAfter(shA.getMaxRows(), nRows - shA.getMaxRows());
  var all = shA.getRange(1, 1, nRows, W);
  all.setNumberFormat('@');
  shA.getRange(1, 1, 1, W).setValues([A.header]);
  if (A.rows.length) shA.getRange(2, 1, A.rows.length, W).setValues(A.rows);
  all.setFontSize(8).setWrap(true).setVerticalAlignment('top').setFontFamily('Arial')
    .setBorder(true, true, true, true, true, true, '#999999', SpreadsheetApp.BorderStyle.SOLID);
  shA.getRange(1, 1, 1, W).setFontWeight('bold').setBackground('#0f6b74').setFontColor('#ffffff');
  A.monthRows.forEach(function (i) { shA.getRange(i + 2, 1, 1, W).merge().setFontWeight('bold').setBackground('#e3eff0'); });
  shA.setFrozenRows(1);
  var widths = { '#': 26, 'Date of operation': 66, 'Name': 130, 'NRIC / ID': 92, 'HRN / MRN': 66, 'Age': 40, 'Sex': 28, 'Diagnosis': 160,
    'Procedure': 150, 'Domain': 110, 'Complexity': 68, 'Role': 30, 'Urgency': 62, 'Anaesthesia': 68, 'Remark (outcome / complication)': 120 };
  A.header.forEach(function (h, i) { shA.setColumnWidth(i + 1, widths[h] || 80); });

  // Part B
  var shB = rep.insertSheet('Part B — Summary & analysis'), row = 1, chartAt = null;
  shB.setColumnWidth(1, 300); for (var c = 2; c <= 7; c++) shB.setColumnWidth(c, 90);
  shB.getRange(row, 1).setValue('Summary & analysis — ' + R.label + (opts.facility ? ' — ' + opts.facility : '')).setFontSize(14).setFontWeight('bold'); row += 2;
  slbPartB_(R, { name: s.name, regNo: s.regNo, position: s.position, facility: opts.facility, generated: slbFmt_(new Date()) }).forEach(function (b) {
    if (b.title) { shB.getRange(row, 1).setValue(b.title).setFontWeight('bold').setFontSize(11); row++; }
    if (b.kv) { shB.getRange(row, 1, b.kv.length, 2).setValues(b.kv.map(function (r) { return [r[0], String(r[1])]; })); shB.getRange(row, 1, b.kv.length, 1).setFontColor('#555555'); row += b.kv.length + 1; return; }
    if (b.text) { b.text.forEach(function (t) { shB.getRange(row, 1, 1, 7).merge().setValue(t ? (b.title === 'Declaration' ? t : '• ' + t) : '').setWrap(true); row++; }); row++; return; }
    var w = b.header.length, h = b.rows.length + 1;
    var rg = shB.getRange(row, 1, h, w);
    rg.setValues([b.header].concat(b.rows.map(function (r) { return r.map(function (v) { return v; }); })));
    rg.setBorder(true, true, true, true, true, true, '#bbbbbb', SpreadsheetApp.BorderStyle.SOLID).setFontSize(9);
    shB.getRange(row, 1, 1, w).setFontWeight('bold').setBackground('#e3eff0');
    if (w > 1) shB.getRange(row, 2, h, w - 1).setHorizontalAlignment('right');
    if (b.chart) chartAt = { row: row, rows: b.rows.length - 1 };
    row += h;
    if (b.note) { shB.getRange(row, 1, 1, 7).merge().setValue(b.note).setFontSize(8).setFontColor('#555555').setWrap(true); row++; }
    row++;
  });
  if (chartAt && chartAt.rows > 0) {
    shB.insertChart(shB.newChart().setChartType(Charts.ChartType.COLUMN)
      .addRange(shB.getRange(chartAt.row, 1, chartAt.rows + 1, 1)).addRange(shB.getRange(chartAt.row, 6, chartAt.rows + 1, 1))
      .setPosition(1, 9, 0, 0).setOption('title', 'Cases per month').setOption('legend', { position: 'none' }).setOption('width', 520).setOption('height', 280).build());
  }
  SpreadsheetApp.flush();

  var pdf = slbExportPdf_(rep.getId(), title);
  var pdfFile = folder.createFile(pdf);
  return { pdfUrl: pdfFile.getUrl(), sheetUrl: rep.getUrl(), count: R.entries.length, title: title };
}

function slbExportPdf_(id, title) {
  var url = 'https://docs.google.com/spreadsheets/d/' + id + '/export?format=pdf&size=A4&portrait=false&fitw=true&gridlines=false' +
    '&printtitle=true&sheetnames=true&pagenum=CENTER&fzr=true&top_margin=0.45&bottom_margin=0.5&left_margin=0.35&right_margin=0.35';
  var params = { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true };
  for (var attempt = 0; attempt < 4; attempt++) {
    var resp = UrlFetchApp.fetch(url, params);
    if (resp.getResponseCode() === 200) return resp.getBlob().setName(title + '.pdf');
    Utilities.sleep(3000 * (attempt + 1));
  }
  throw new Error('PDF export failed (HTTP ' + resp.getResponseCode() + '). Try again in a minute.');
}

// ---------------------------------------------------------------- schedule
function installSchedule() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'slbScheduledReports') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('slbScheduledReports').timeBased().onMonthDay(1).atHour(7).create();
  SpreadsheetApp.getUi().alert('Automatic reports are on.\n\n• 1 July: Jan–Jun report of that year\n• 1 January: Jul–Dec and Full-year reports of the previous year\n\nPDFs are saved in the Reports folder and a link (no patient data) is emailed to the Notify email in Settings.');
}

function slbScheduledReports() {
  var now = new Date(), m = now.getMonth(), y = now.getFullYear(), made = [];
  if (m === 6) made.push(generateReport({ year: y, period: 'Jan–Jun', identifiers: true }));
  if (m === 0) { made.push(generateReport({ year: y - 1, period: 'Jul–Dec', identifiers: true })); made.push(generateReport({ year: y - 1, period: 'Full year', identifiers: true })); }
  if (!made.length) return;
  var s = slbSettings_();
  if (s.email) MailApp.sendEmail(s.email, 'Surgical Log Book — reports ready',
    'Your scheduled log book reports are ready (open with your institutional account):\n\n' +
    made.map(function (r) { return r.title.replace(/ — CONFIDENTIAL$/, '') + ' (' + r.count + ' cases)\n' + r.pdfUrl; }).join('\n\n'));
}
