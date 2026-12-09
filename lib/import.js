/* Atmos Outreach: spreadsheet import.
   Reads CSV, TSV, pasted cells and .xlsx in the browser, with no library and no upload,
   finds the header row, matches column names to track-sheet fields and cleans the values.
   Works in Node too (for tests): module.exports holds the same functions. */
(function (root) {
  "use strict";

  // The app's built-in sound tags (keep in step with TAGS in index.html). Genres that aren't
  // among them are kept as they are, and the app adds them as custom sound options.
  const TAGS = ["ambient", "cinematic", "neoclassical", "post-rock", "drone", "dark ambient", "piano", "orchestral", "electronic", "lo-fi",
    "world", "folk", "acoustic", "classical", "jazz", "experimental", "minimalist", "soundtrack", "new age", "downtempo", "indie", "singer-songwriter"];

  // ---------- column names ----------
  // Headers are compared lowercased with everything but letters and digits removed,
  // so "Integrated (LUFS)", "integrated_lufs" and "Integrated LUFS" are all "integratedlufs".
  const norm = s => String(s == null ? "" : s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");
  const EXACT = {
    title: ["title", "tracktitle", "track", "trackname", "name", "song", "songtitle", "songname", "tracktitles"],
    artist: ["artist", "artists", "artistname", "performer", "mainartist", "primaryartist", "albumartist"],
    bpm: ["bpm", "tempo", "tempobpm", "beatsperminute", "bpms"],
    key: ["key", "musicalkey", "initialkey", "camelot", "keycamelot", "tonality", "scale"],
    lufs: ["lufs", "lufsi", "integrated", "integratedlufs", "integratedloudness", "loudness", "loudnesslufs", "il", "programloudness", "lufsintegrated", "intlufs"],
    peak: ["truepeak", "truepeakdbtp", "dbtp", "tp", "maxtruepeak", "truepeakmax", "peak", "peakdbtp", "peakdbfs", "samplepeak", "maxpeak"],
    lra: ["lra", "loudnessrange", "lralu", "loudnessrangelu"],
    len: ["length", "duration", "time", "runtime", "len", "tracklength", "playtime"],
    date: ["releasedate", "release", "date", "released", "releaseday", "outon"],
    link: ["link", "url", "listeninglink", "privatelink", "privatelisteninglink", "streamlink", "listen", "soundcloud", "dropbox"],
    mood: ["mood", "moods", "moodkeywords", "feel", "feeling", "vibe", "vibes", "keywords", "atmosphere"],
    tags: ["genre", "genres", "tags", "soundtags", "sound", "style", "styles", "subgenre"],
    inst: ["instruments", "instrumentation", "instrumentsandtextures", "textures", "instrument"],
    fans: ["forfansof", "fansof", "similarartists", "references", "referenceartists", "soundslike", "ffo", "rias"],
    story: ["story", "storybehindit", "description", "about", "backstory", "notes", "inspiration", "thestoryorimagebehindit"]
  };
  // Fallback: a header that contains one of these (checked in this order). "Short-term"/"momentary"
  // loudness and "range" columns are excluded from the loudness match, because only integrated
  // loudness is what streaming services normalise to.
  const LOOSE = [
    ["peak", /truepeak|dbtp/],
    ["lra", /loudnessrange|^lra/],
    ["lufs", h => /lufs|integrated|loudness/.test(h) && !/short|momentary|max|range|lra|target/.test(h)],
    ["bpm", /bpm|tempo/],
    ["key", /key$|^key|camelot/],
    ["len", /duration|length|runtime/],
    ["date", /release/],
    ["title", /title|trackname|songname/],
    ["artist", /artist/],
    ["mood", /mood/],
    ["tags", /genre|tags/],
    ["inst", /instrument/],
    ["fans", /fansof|similar/],
    ["link", /link|url/]
  ];
  const fieldFor = h => {
    const n = norm(h);
    if (!n) return null;
    for (const f in EXACT) if (EXACT[f].includes(n)) return f;
    for (const [f, t] of LOOSE) if (typeof t === "function" ? t(n) : t.test(n)) return f;
    return null;
  };

  // ---------- value cleaning ----------
  const num = v => {
    if (typeof v === "number") return v;
    const s = String(v == null ? "" : v).replace(/[−‒–]/g, "-").replace(/\s/g, "");
    // "−14,2" (decimal comma) but not "1,234.5" (thousands)
    const m = (s.includes(".") ? s : s.replace(/(\d),(\d)/, "$1.$2")).match(/-?\d+(\.\d+)?/);
    return m ? parseFloat(m[0]) : NaN;
  };
  const round1 = n => Math.round(n * 10) / 10;
  const CLEAN = {
    bpm: v => { const n = num(v); return n >= 20 && n <= 320 ? String(round1(n)) : ""; },
    // Integrated loudness is always negative. A bare "14" in a LUFS column almost always means -14.
    lufs: v => { let n = num(v); if (n > 0 && n <= 60) n = -n; return n < 0 && n >= -70 ? String(round1(n)) : ""; },
    peak: v => { const n = num(v); return n >= -30 && n <= 6 ? String(round1(n)) : ""; },
    lra: v => { const n = num(v); return n >= 0 && n <= 50 ? String(round1(n)) : ""; },
    len: v => {
      if (typeof v === "number") {
        // .xlsx stores a time-formatted cell as a fraction of a day; a plain number is seconds
        const sec = v < 1 ? v * 86400 : v;
        return sec > 0 && sec < 86400 ? mmss(sec) : "";
      }
      const s = String(v).trim();
      const p = s.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?(?:[.,]\d+)?$/);
      if (p) return p[3] != null ? mmss(+p[1] * 3600 + +p[2] * 60 + +p[3]) : mmss(+p[1] * 60 + +p[2]);
      const ms = s.match(/^(\d+)\s*m(?:in)?\s*(\d+)\s*s/i);
      if (ms) return mmss(+ms[1] * 60 + +ms[2]);
      const n = num(s);
      return n > 0 && n < 86400 && /^\d+([.,]\d+)?\s*(s|sec|seconds)?$/i.test(s) ? mmss(n) : "";
    },
    date: v => toIso(v),
    key: v => String(v).trim().replace(/\s+/g, " ").replace(/\bmaj(or)?\b/i, "major").replace(/\bmin(or)?\b/i, "minor"),
    tags: v => toTags(v).join(", "),
    link: v => { const s = String(v).trim(); return /^https?:\/\/\S+$/i.test(s) ? s : ""; }
  };
  const mmss = sec => { const t = Math.round(sec), h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = String(t % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`; };
  const pad = n => String(n).padStart(2, "0");
  const isoOf = (y, m, d) => (y > 1900 && m >= 1 && m <= 12 && d >= 1 && d <= 31) ? `${y}-${pad(m)}-${pad(d)}` : "";
  // Day-first unless the browser's language puts the month first (en-US and a few others).
  let monthFirst = false;
  try { monthFirst = /^en-(US|PH|CA)$|^(fil|en)$/.test((root.navigator && root.navigator.language) || ""); } catch (e) { /* not in a browser */ }
  const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  function toIso(v) {
    if (typeof v === "number") {
      // an Excel date serial: days since 30 Dec 1899
      if (v > 20000 && v < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5); return isoOf(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); }
      return "";
    }
    const s = String(v).trim();
    let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (m) return isoOf(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
    if (m) {
      let a = +m[1], b = +m[2], y = +m[3];
      if (y < 100) y += 2000;
      const [d, mo] = a > 12 ? [a, b] : b > 12 ? [b, a] : monthFirst ? [b, a] : [a, b];
      return isoOf(y, mo, d);
    }
    m = s.toLowerCase().match(/^(\d{1,2})\s+([a-z]{3})[a-z]*\.?,?\s+(\d{4})$/) || null;
    if (m) return isoOf(+m[3], MON.indexOf(m[2]) + 1, +m[1]);
    m = s.toLowerCase().match(/^([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})$/);
    if (m) return isoOf(+m[3], MON.indexOf(m[1]) + 1, +m[2]);
    return "";
  }
  const TAG_ALIAS = {
    neoclassical: "neoclassical", "neo-classical": "neoclassical", modernclassical: "neoclassical", contemporaryclassical: "neoclassical",
    postrock: "post-rock", darkambient: "dark ambient", lofi: "lo-fi", lofihiphop: "lo-fi", chillhop: "lo-fi",
    score: "soundtrack", filmscore: "soundtrack", film: "soundtrack", ost: "soundtrack", originalsoundtrack: "soundtrack", trailer: "cinematic", epic: "cinematic",
    orchestra: "orchestral", strings: "orchestral", electronica: "electronic", idm: "electronic", synth: "electronic", chillout: "downtempo",
    solopiano: "piano", pianoambient: "piano", drones: "drone", ambientdrone: "drone", meditation: "new age", minimal: "minimalist",
    worldmusic: "world", indiefolk: "folk", singersongwriter: "singer-songwriter", avantgarde: "experimental"
  };
  function toTags(v) {
    const out = [];
    for (const raw of String(v).split(/[,;/|&+\n]+/)) {
      const n = norm(raw);
      if (!n) continue;
      const t = TAGS.find(t => norm(t) === n) || TAG_ALIAS[n] || raw.toLowerCase().replace(/\s+/g, " ").trim().slice(0, 30);
      if (!out.includes(t)) out.push(t);
    }
    return out;
  }

  // ---------- CSV / TSV / pasted cells ----------
  function parseDelimited(text) {
    text = String(text).replace(/^﻿/, "");
    const first = (text.match(/^[^\r\n]*/) || [""])[0];
    const count = ch => first.split(ch).length - 1;
    const sep = ["\t", ";", ","].map(c => [c, count(c)]).sort((a, b) => b[1] - a[1])[0];
    const d = sep[1] ? sep[0] : ",";
    const rows = [];
    let row = [], cell = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"' && cell === "") q = true;
      else if (c === d) { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(cell); rows.push(row); row = []; cell = "";
      } else cell += c;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(c => String(c).trim() !== ""));
  }

  // Text files: UTF-8 normally, but rekordbox and some Windows tools write UTF-16.
  function decodeText(buf) {
    const b = new Uint8Array(buf);
    if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder("utf-16le").decode(b.subarray(2));
    if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder("utf-16be").decode(b.subarray(2));
    // UTF-16 without a BOM: every other byte of ASCII text is zero
    if (b.length > 3 && b[1] === 0 && b[3] === 0 && b[0] !== 0) return new TextDecoder("utf-16le").decode(b);
    return new TextDecoder("utf-8").decode(b);
  }

  // ---------- .xlsx ----------
  // An .xlsx file is a zip of XML files. Read the zip's central directory, inflate the parts we
  // need with the browser's built-in DecompressionStream, then read the sheets' cells.
  async function unzip(buf, want) {
    const v = new DataView(buf), u8 = new Uint8Array(buf), out = {};
    let e = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error("This file isn't a readable .xlsx workbook.");
    const n = v.getUint16(e + 10, true);
    let p = v.getUint32(e + 16, true);
    const dec = new TextDecoder();
    for (let k = 0; k < n; k++) {
      if (v.getUint32(p, true) !== 0x02014b50) break;
      const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true);
      const nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + xl + cl;
      if (!want(name)) continue;
      const start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true);
      const data = u8.subarray(start, start + csize);
      if (method === 0) out[name] = dec.decode(data);
      else if (method === 8) {
        if (typeof DecompressionStream === "undefined") throw new Error("This browser can't open .xlsx files. Save the sheet as CSV and import that.");
        const s = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
        out[name] = await new Response(s).text();
      }
    }
    return out;
  }
  // A light XML reader: the parts of an .xlsx we need are regular enough for this,
  // and it also runs in Node, where there is no DOMParser.
  const unXml = s => s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-f]+);/gi, (m, x) => ({ lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" })[x.toLowerCase()] || String.fromCodePoint(x[1] === "x" || x[1] === "X" ? parseInt(x.slice(2), 16) : +x.slice(1)));
  const attr = (tag, a) => { const m = tag.match(new RegExp("\\s" + a + "=\"([^\"]*)\"")); return m ? unXml(m[1]) : null; };
  const texts = xml => (xml.match(/<t(?:\s[^>]*)?>[\s\S]*?<\/t>/g) || []).map(t => unXml(t.replace(/^<t[^>]*>|<\/t>$/g, ""))).join("");
  const colIdx = ref => { let n = 0; for (const ch of ref.replace(/\d+/g, "")) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  async function readXlsx(buf) {
    const z = await unzip(buf, n => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(n));
    const shared = (z["xl/sharedStrings.xml"] || "").match(/<si>[\s\S]*?<\/si>/g) || [];
    const strings = shared.map(texts);
    const rels = {};
    for (const r of (z["xl/_rels/workbook.xml.rels"] || "").match(/<Relationship\b[^>]*>/g) || []) rels[attr(r, "Id")] = attr(r, "Target");
    const sheets = [];
    for (const s of (z["xl/workbook.xml"] || "").match(/<sheet\b[^>]*>/g) || []) {
      const target = (rels[attr(s, "r:id")] || "").replace(/^\/?(xl\/)?/, "xl/");
      const xml = z[target];
      if (!xml) continue;
      const rows = [];
      for (const r of xml.match(/<row\b[\s\S]*?(<\/row>|\/>)/g) || []) {
        const row = [];
        for (const c of r.match(/<c\b[^>]*?(\/>|>[\s\S]*?<\/c>)/g) || []) {
          const open = c.match(/^<c\b[^>]*>/)[0], t = attr(open, "t"), ref = attr(open, "r");
          const vm = c.match(/<v>([\s\S]*?)<\/v>/), raw = vm ? unXml(vm[1]) : "";
          let val;
          if (t === "s") val = strings[+raw] || "";
          else if (t === "inlineStr") val = texts(c);
          else if (t === "str" || t === "e") val = raw;
          else if (t === "b") val = raw === "1" ? "TRUE" : "FALSE";
          else val = raw === "" ? "" : Number(raw);
          row[ref ? colIdx(ref) : row.length] = val;
        }
        rows.push(Array.from(row, x => x === undefined ? "" : x));
      }
      sheets.push({ name: attr(s, "name") || "Sheet", rows: rows.filter(r => r.some(c => String(c).trim() !== "")) });
    }
    if (!sheets.length) throw new Error("No sheets with data were found in this workbook.");
    return sheets;
  }

  async function readFile(file) {
    const buf = await file.arrayBuffer();
    const b = new Uint8Array(buf, 0, Math.min(8, buf.byteLength));
    if (b[0] === 0x50 && b[1] === 0x4B) {
      if (/\.(ods|numbers)$/i.test(file.name || "")) throw new Error("That format can't be read here. Export it as .xlsx or CSV first.");
      return readXlsx(buf);
    }
    if (b[0] === 0xD0 && b[1] === 0xCF) throw new Error("Old .xls files can't be read here. Save it as .xlsx or CSV first.");
    return [{ name: file.name || "File", rows: parseDelimited(decodeText(buf)) }];
  }

  // ---------- rows to tracks ----------
  // The header is the first of the top 15 rows that names at least two known fields,
  // so title rows or notes above the table are skipped. The best sheet is the one whose
  // header matches the most fields.
  function extractSheet(sheet) {
    let best = null;
    sheet.rows.slice(0, 15).forEach((row, i) => {
      const map = row.map(fieldFor), seen = new Set();
      // keep only the first column for each field ("Title" before a later "Title (original)")
      const uniq = map.map(f => f && !seen.has(f) ? (seen.add(f), f) : null);
      const score = seen.size + (seen.has("title") ? 1 : 0);
      if (seen.size >= 2 && (!best || score > best.score)) best = { i, map: uniq, score };
    });
    if (!best) return null;
    const head = sheet.rows[best.i];
    const matched = [], ignored = [];
    head.forEach((h, c) => { if (String(h).trim() === "") return; if (best.map[c]) matched.push([best.map[c], String(h).trim()]); else ignored.push(String(h).trim()); });
    const tracks = [];
    let skipped = 0;
    for (const row of sheet.rows.slice(best.i + 1)) {
      const t = {};
      best.map.forEach((f, c) => {
        if (!f) return;
        const v = row[c];
        if (v === undefined || v === null || String(v).trim() === "") return;
        const clean = CLEAN[f] ? CLEAN[f](v) : String(v).trim();
        if (clean !== "") t[f] = clean;
      });
      if (!t.title && !t.bpm && !t.lufs) { skipped++; continue; }
      tracks.push(t);
    }
    return { sheet: sheet.name, matched, ignored, tracks, skipped, score: best.score };
  }
  function extract(sheets) {
    const all = sheets.map(extractSheet).filter(Boolean);
    if (!all.length) return null;
    return all.sort((a, b) => b.score - a.score || b.tracks.length - a.tracks.length)[0];
  }

  // ---------- loudness advice ----------
  // What the main services do on playback: Spotify and YouTube aim near -14 LUFS and turn louder
  // masters down. Spotify also turns quieter ones up, but only as far as the true peak allows
  // (it stops at about -1 dBTP); YouTube never turns a track up.
  function loudnessNote(lufs, peak) {
    const L = parseFloat(lufs), P = parseFloat(peak);
    if (isNaN(L)) return "";
    const d = round1(L + 14), parts = [];
    if (d > 0.5) parts.push(`Spotify and YouTube will turn it down about ${d} dB to -14 LUFS, so it won't sound louder than other tracks there.`);
    else if (d < -0.5) {
      const room = isNaN(P) ? null : round1(Math.max(0, -1 - P));
      const up = room === null ? -d : Math.min(-d, room);
      parts.push(`Quieter than Spotify's -14 LUFS reference by ${-d} dB. ` + (room === null ? "Spotify raises quiet tracks only as far as the true peak allows; YouTube leaves them as they are." : up >= -d - 0.05 ? `Spotify can raise it the full ${-d} dB; YouTube leaves it as it is.` : `Spotify can raise it only about ${up} dB before the peak reaches -1 dBTP; YouTube leaves it as it is.`) + " For quiet ambient music that's usually fine, and it keeps the dynamics.");
    } else parts.push("Right at the -14 LUFS streaming reference, so it plays back at its mastered level on Spotify and YouTube.");
    if (!isNaN(P) && P > -1) parts.push(`True peak ${P} dBTP is above -1: encoding to MP3 or AAC can clip, so leave 1 dB of headroom for distribution.`);
    return parts.join(" ");
  }

  const api = { TAGS, fieldFor, parseDelimited, decodeText, readXlsx, readFile, extract, extractSheet, loudnessNote, toIso, toTags, CLEAN, num };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TrackImport = api;
})(typeof window !== "undefined" ? window : globalThis);
