# Atmos Outreach

A single-page app for getting cinematic, ambient and atmospheric music in front of the people most likely to love it.

Open `index.html` in any browser. There's no server, no account and no build step.

## What it does

- **Track sheet**: title, length, BPM, key, loudness (integrated LUFS, true peak, loudness range), release date, mood keywords (e.g. "foggy, melancholy, hopeful": Recalculate places the track on the map from them), mood sliders (calm↔tense, dark↔luminous), sound tags, instruments, "for fans of" and the story behind the track.
- **For fans of suggestions**: "Suggest artists" offers reference artists for your sound tags, and looks up similar artists on Deezer for the names already in the field. It uses Deezer's free public API inside a sandboxed frame that can't see your saved data.
- **Audiences**: a mood map with 17 audience types (editorial, curators, sync libraries, filmmakers, game devs, wellness creators, press, radio, Reddit communities, visual-artist collaborations). Each one gets a fit score from tag overlap and mood distance, plus advice on how to approach it.
- **Pitch writer**: writes a pitch for each audience from your track sheet (email, community post, Spotify editorial text, or caption with hashtags). It has a copy button.
- **Photo reels**: ranks your photo projects by how well their mood matches the track, then plans a 9:16 reel: a cut timeline (paced by mood, or on the beat if you give the BPM), a shot list and a caption.
- **Campaign**: logs submissions, shows reply rate and placements, and marks follow-ups as due 7 days after sending.
- **Release plan**: a checklist from four weeks before release to one month after, with dates worked out from your release date.

It opens in light mode; switch with the sun and moon icons in the top-right corner.

Data is kept in your browser's localStorage. Use **Copy my data** for a backup.

## Importing from a spreadsheet

**Import from spreadsheet** (top of the track sheet) loads a track from your own catalogue: an Excel `.xlsx` file, a CSV or TSV, a rekordbox or loudness-meter export, or cells copied straight out of Google Sheets, Excel or Numbers. Everything is read in the browser by [`lib/import.js`](lib/import.js); nothing is uploaded.

- **Columns are matched by name, in any order.** For example *Title*/*Track name*, *Artist*, *BPM*/*Tempo*, *Key*/*Camelot*, *Integrated LUFS*/*Loudness*, *True peak*/*dBTP*, *LRA*/*Loudness range*, *Duration*/*Length*/*Time*, *Release date*, *Genre*/*Tags*, *Mood*, *Instruments*, *For fans of*, *Story*/*Notes* and *Link*. Title rows or notes above the header are skipped, and with several sheets in a workbook the best-matching one is used. Short-term and momentary loudness columns are ignored on purpose: streaming services normalise to integrated loudness.
- **Values are cleaned.** Decimal commas and the typographic minus are understood (`−14,2 LUFS` → `-14.2`), a positive number in a LUFS column is read as negative, durations in seconds, `mm:ss` or Excel time cells become `m:ss`, Excel date cells and common date formats become dates, and genres are matched to the app's sound tags, spelling variants included (e.g. *Neo-Classical* → neoclassical, *Film score* → soundtrack). A genre that isn't one of them, such as *Gamelan*, is added as your own sound option rather than dropped.
- **What the numbers do.** BPM sets the photo reel's cut timing (cuts land on bar lines) unless you type a different tempo there. Loudness gets a note on how Spotify and YouTube will treat the master, with a warning if the true peak is above -1 dBTP. BPM, key and loudness are added as a *Tech* line to sync, game, podcast and radio pitches, because libraries and supervisors search by them.

[`samples/track-catalogue-template.csv`](samples/track-catalogue-template.csv) shows every column the importer reads. Old binary `.xls`, `.ods` and `.numbers` files need saving as `.xlsx` or CSV first.

## Google Sheet sync

The **Google Sheet** tab links the app to a Google Sheet you own, and both stay in sync. Changes in the app reach the sheet within seconds. Edits in the sheet come back when the app opens, regains focus, or once a minute. The sheet gets four tabs: Campaign, Track, Projects and Plan. The Track tab includes BPM, key and loudness; a sheet linked before those were added needs the current script pasted in and deployed as a new version to sync them.

How it works: a small Apps Script ([`sync/Code.gs`](sync/Code.gs)) runs inside your sheet as a web app under your own Google account. The app gives you a copy with a private key that it generated, which only your browser stores. Campaign rows are merged one at a time (the newest edit wins, and a deletion on either side carries over). For the track sheet, projects and plan, the newer version of each wins as a whole.

Setup takes about two minutes on a computer. Follow the steps in the app's Google Sheet tab. Google's Apps Script editor doesn't work on phones, so a phone links differently: once a computer is linked, the Google Sheet tab shows a QR code (and a **Copy phone link** button). Scanning it opens the app on the phone already linked to the same sheet. The link carries the sheet's key after the `#`, which browsers never send to a server, and the app removes it from the address bar as soon as it has read it.

`vendor/qrcode.js` is [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 1.4.4 by Kazuhiko Arase (MIT licence).

Platform names and links are starting points. Submission rules change, so check each outlet's current guidelines before you pitch.
