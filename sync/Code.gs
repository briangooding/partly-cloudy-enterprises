// Atmos Outreach: Google Sheet sync
// Paste into Extensions > Apps Script of a Google Sheet you own, then
// Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone).
// The app's Google Sheet tab gives you this script with your own key filled in.
const SECRET = '__SECRET__';

const TABS = {
  Campaign: ['id', 'Outlet', 'Audience', 'Sent on', 'Status', 'Follow up', 'Updated'],
  Track: ['Field', 'Value'],
  Projects: ['id', 'Project', 'Themes', 'Calm to tense (0-100)', 'Dark to luminous (0-100)'],
  Plan: ['Date', 'Step', 'Done', 'Key']
};
const SECTIONS = { Track: 'track', Projects: 'projects', Plan: 'plan', Campaign: 'campaign' };
const TRACK_FIELDS = [
  ['title', 'Track title'], ['artist', 'Artist'], ['len', 'Length'], ['bpm', 'Tempo (BPM)'], ['key', 'Key'],
  ['lufs', 'Integrated loudness (LUFS)'], ['peak', 'True peak (dBTP)'], ['lra', 'Loudness range (LU)'],
  ['date', 'Release date (YYYY-MM-DD)'],
  ['link', 'Listening link'], ['mood', 'Mood keywords'], ['x', 'Calm to tense (0-100)'],
  ['y', 'Dark to luminous (0-100)'], ['tags', 'Sound tags'], ['inst', 'Instruments and textures'],
  ['fans', 'For fans of'], ['story', 'Story']
];
const STATUSES = ['Drafted', 'Sent', 'Replied', 'Placed', 'Passed'];

function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }

function tab_(name) {
  const ss = ss_();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, TABS[name].length).setValues([TABS[name]]).setFontWeight('bold');
    sh.setFrozenRows(1);
    const def = ss.getSheetByName('Sheet1');
    if (def && def.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(def);
  }
  return sh;
}

function meta_() {
  let sh = ss_().getSheetByName('_sync');
  if (!sh) {
    sh = ss_().insertSheet('_sync');
    sh.getRange(1, 1, 4, 2).setValues([['track', 0], ['projects', 0], ['plan', 0], ['campaign', 0]]);
    sh.hideSheet();
  }
  return sh;
}

function getU_() {
  const o = {};
  meta_().getRange(1, 1, 4, 2).getValues().forEach(function (r) { o[r[0]] = Number(r[1]) || 0; });
  return o;
}

function setU_(sec, t) {
  const sh = meta_();
  const names = sh.getRange(1, 1, 4, 1).getValues().map(function (r) { return r[0]; });
  sh.getRange(names.indexOf(sec) + 1, 2).setValue(t);
}

function rows_(name) {
  const sh = tab_(name);
  const n = sh.getLastRow() - 1;
  return n > 0 ? sh.getRange(2, 1, n, TABS[name].length).getDisplayValues() : [];
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function read_() {
  const track = {};
  rows_('Track').forEach(function (r) {
    const f = TRACK_FIELDS.filter(function (f) { return f[1] === r[0]; })[0];
    if (f) track[f[0]] = r[1];
  });
  const projects = rows_('Projects').filter(function (r) { return r[1]; }).map(function (r) {
    return { id: r[0], name: r[1], themes: r[2], x: r[3], y: r[4] };
  });
  const plan = {};
  rows_('Plan').forEach(function (r) { if (r[3]) plan[r[3]] = r[2] === 'TRUE'; });
  const rows = rows_('Campaign').filter(function (r) { return r[1]; }).map(function (r) {
    return { id: r[0], o: r[1], c: r[2], d: r[3], s: r[4], u: Number(r[6]) || 0 };
  });
  return { track: track, projects: projects, plan: plan, rows: rows, u: getU_(), now: Date.now() };
}

function write_(name, vals, textCols) {
  const sh = tab_(name);
  const w = TABS[name].length;
  const last = sh.getLastRow();
  if (last > 1) {
    const old = sh.getRange(2, 1, last - 1, w);
    old.clearContent();
    old.clearDataValidations();
  }
  if (!vals.length) return;
  textCols.forEach(function (c) { sh.getRange(2, c, vals.length, 1).setNumberFormat('@'); });
  sh.getRange(2, 1, vals.length, w).setValues(vals.map(function (r) {
    return r.map(function (v) { return v === null || v === undefined ? '' : v; });
  }));
}

function decorate_(audiences) {
  const c = tab_('Campaign');
  c.getRange(2, 5, 500, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).setAllowInvalid(false).build());
  if (audiences && audiences.length) {
    c.getRange(2, 3, 500, 1).setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(audiences, true).setAllowInvalid(true).build());
  }
  c.hideColumns(1); c.hideColumns(7);
  c.setColumnWidth(2, 260); c.setColumnWidth(3, 240);
  const p = tab_('Projects'); p.hideColumns(1); p.setColumnWidth(2, 200); p.setColumnWidth(3, 320);
  const t = tab_('Track'); t.setColumnWidth(1, 220); t.setColumnWidth(2, 460);
  const pl = tab_('Plan'); pl.hideColumns(4); pl.setColumnWidth(2, 360);
  const n = pl.getLastRow() - 1;
  if (n > 0) pl.getRange(2, 3, n, 1).insertCheckboxes();
}

function doGet(e) {
  if (!e || !e.parameter || e.parameter.key !== SECRET) return out_({ error: 'bad key' });
  return out_(read_());
}

function doPost(e) {
  let b;
  try { b = JSON.parse(e.postData.contents); } catch (x) { return out_({ error: 'bad json' }); }
  if (b.key !== SECRET) return out_({ error: 'bad key' });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const d = b.data, now = Date.now();
    write_('Track', TRACK_FIELDS.map(function (f) {
      const v = d.track[f[0]];
      return [f[1], Array.isArray(v) ? v.join(', ') : String(v === undefined || v === null ? '' : v)];
    }), [2]);
    write_('Projects', d.projects.map(function (p) { return [p.id, p.name, p.themes, p.x, p.y]; }), [1, 2, 3]);
    write_('Plan', d.plan.map(function (p) { return [p.date, p.step, p.done, p.key]; }), [1, 2, 4]);
    write_('Campaign', d.rows.map(function (r) { return [r.id, r.o, r.c, r.d, r.s, r.f, r.u]; }), [1, 2, 3, 4, 6]);
    ['track', 'projects', 'plan', 'campaign'].forEach(function (s) { setU_(s, now); });
    decorate_(d.audiences);
    return out_({ ok: true, now: now });
  } finally {
    lock.releaseLock();
  }
}

// Runs automatically when you edit the sheet by hand, so the app knows what changed.
function onEdit(e) {
  const sh = e.range.getSheet();
  const sec = SECTIONS[sh.getName()];
  if (!sec || e.range.getRow() < 2) return;
  const now = Date.now();
  if (sec === 'campaign') {
    for (let r = e.range.getRow(); r <= e.range.getLastRow(); r++) sh.getRange(r, 7).setValue(now);
  }
  setU_(sec, now);
}
