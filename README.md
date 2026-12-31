# JS SPEC // TUNE

> Front grip. Rear problems.

**Use it online: https://tune.jsspec.uk** (nothing to install, your builds stay in your browser). Or run it on your own PC, below.

A tuning calculator for Forza-style racing games. Put in the car's numbers and it gives you a starting tune in the game's menu order. Every value comes with a range to try and a one-line reason. It has three styles (JS Spec, Balanced, Stable), Track feel buttons that fix what you felt on track, and a garage of saved builds you can copy out as text. It's part of **JS Spec**, a family of small apps by [Jessplayz2021](https://github.com/Jessplayz2021). The local edition can borrow car names from a JS SPEC // MATSUMI lap-time board if you have one, and needs only plain Node: no npm install, no account, and your data stays on your PC.

**These are starting points, not answers.** The numbers come from well-known community rules of thumb. They get you to a sensible base quickly. Then you drive it and refine it on track.

![Tune a car: the car on the left with its style and Track feel, and the tune in the drawers of a tool chest on the right](docs/screenshots/tune.png)

## Features

- A full starting tune in the game's menu order: tyres, gearing, alignment, anti-roll bars, springs, damping, aero, brakes and differential.
- Every value comes with a "try" window, its position on the slider and a one-line reason.
- Three styles (JS Spec, Balanced, Stable) and seven Track feel fixes you can stack and undo.
- Metric or imperial, matching the game's setting.
- A garage of saved builds: load, duplicate, copy out as text or download as `.txt`.
- **Share link:** send a mate a link that opens your tune (the car, style and feel tweaks) on [tune.jsspec.uk](https://tune.jsspec.uk). Nothing is uploaded: the whole tune is in the link, and your build name, lap time and notes stay out of it.
- Two editions from one codebase: a **website** (builds in your browser, with Export/Import) and a **local app** (builds in a file on your PC).
- Optional car-name suggestions from a Matsumi board (read-only, local edition only).
- Works at phone width and with the keyboard, with optional private remote access over Tailscale.
- Plain Node, no dependencies, no telemetry. The local app has no build step; the website is the same files copied by `npm run build:web`.

## Web edition vs local edition

The calculator is the same in both: the same page, the same `lib/tune.mjs` maths, the same look. What differs is where your saved builds live.

| | **Web edition** ([tune.jsspec.uk](https://tune.jsspec.uk)) | **Local edition** (`node server.mjs`) |
|---|---|---|
| Install | Nothing. Open the page. | Node 22+, then `npm start` |
| Saved builds | In this browser's `localStorage`, on this device only | `data/builds.json` on your PC, with daily backups |
| Move or back up builds | **Export builds** (a `.json` file) and **Import builds** on the Saved builds page | Copy `data/builds.json` (it's readable JSON) |
| Matsumi car suggestions | Not available (see below) | Yes, if you have a Matsumi board |
| Phone access | Any browser | Over your own Tailscale tailnet (optional) |
| Network | Static files from GitHub Pages; the page itself never sends anything anywhere | None at all: it only listens on `127.0.0.1` |

**Why no Matsumi in the web edition?** Matsumi suggestions read a `runs.json` file from your PC. A website can't read files on your computer (browsers rightly stop that), and putting anyone's lap-time board on the public site would publish their data. So the web edition hides the feature, and the build script never copies `lib/matsumi.mjs` or any data. The optional time you can attach when you save a build is just a note, so it still works: the website calls it a **lap time** (in the save box, on the build card and in the text export) rather than a Matsumi time.

**Things to know about browser storage.** Builds saved on the website stay in that one browser on that one device. Clearing your browsing data for the site deletes them, and a private window forgets them when it closes. Use **Export builds** now and then as a backup, and **Import builds** to move them to another browser. Import accepts an export file, or a `data/builds.json` from the local edition, so you can move from one edition to the other. If a browser blocks storage completely, the calculator still works and Tune tells you why saving is off.

**Importing is safe to try.** An import file is treated as untrusted: it's capped at 1 MB and 500 builds, every build goes through the same checks as saving one (`normaliseBuild` in `lib/builds.mjs`), the tune is worked out again from the car's numbers rather than taken from the file, ids are always new, unknown fields are dropped, and builds you already have aren't added twice. Bad entries are skipped and reported; a broken file changes nothing.

## Run it

1. Needs [Node.js](https://nodejs.org/) 22 or newer (`node --version`). There's nothing to install: no `npm install`, no dependencies.
2. Clone or download this repo.
3. On Windows, double-click **`START-TUNE.bat`**. Anywhere else (or from a terminal), run `npm start` (or `node server.mjs`) and open **http://127.0.0.1:4181**.
4. Keep the terminal window open while you use it. Ctrl+C stops it.

`npm run dev` auto-restarts when you edit server code. `npm test` runs the test suite. `npm run build:web` builds the website edition into `site/` (see [Development](#development)).

## What's in it

| Page | What it does |
|---|---|
| **Tune a car** | **Left:** the car, shown as a short summary until you press **Change the car** (name, weight, front weight %, power, optional torque, drivetrain, PI class, use), the parts (tyre compound, optional tyre widths, adjustable aero, optional aspiration, stock final drive) and the **slider ranges** from the car's tuning screen. Below it, the style picker, with an explanation of its bias, and the Track feel buttons. **Right:** the tune, in the drawers of a tool chest, in the game's menu order (tyres → gearing → alignment → anti-roll bars → springs → damping → aero → brakes → differential). Each value shows a "try" window, where it sits on the slider, and why it's set that way. Each drawer shows its main numbers on the front and slides open for the rest; **Open all** opens the lot, and a Track feel fix opens the drawers it changed. |
| **Saved builds** | Every saved build with its key numbers, style, feel tweaks and linked time (Matsumi time locally, lap time on the website). Load, duplicate, copy out as text, share a link, or delete. A search that finds nothing has a **Clear search** button. On the website, **Export builds** and **Import builds** are here too. |
| **How it works** | The formulas, the style biases and what every Track feel button changes. |

![Track feel: two fixes applied, changed values listed with their old and new numbers](docs/screenshots/track-feel.png)

- **Matsumi cars (optional, local edition):** the car name box suggests cars from your Matsumi board, if you have one. Picking one fills in its class and drivetrain. The board is only ever read, never written.
- **Units:** one toggle switches between kg · bar · kgf/mm · cm · kgf and lb · psi · lb/in · in · lb, matching the game's setting. Switching converts the numbers you've already typed.
- **Track feel:** *Understeer on entry*, *Understeer on exit*, *Oversteer on entry*, *Oversteer on exit*, *Bouncy over bumps*, *Won't put power down* and *Twitchy at high speed*. Each click applies a documented fix on top of the current tune. Changed values light up with their old value, and the log lists every change. You can undo the last fix or clear them all.
- **Copy as text:** a plain-text sheet in menu order, ready to read off while you set the sliders in game. You can copy it or download it as `.txt`.
- **Share link:** on the tune page (the tune on screen, saved or not) and on every saved build (**Link**). It shows a link you can copy, or on a phone hand straight to another app with **Send…**. Whoever opens it gets the same car, style and feel tweaks, so the same tune, as a fresh unsaved tune of their own. The link holds the car's numbers (its name included), the style and the feel tweaks in order, never your build's name, linked time or notes. The website's links open the website; the local edition's links open https://tune.jsspec.uk too, because `127.0.0.1` only works on your own PC. Making one never sends anything anywhere. See [Open it with a car filled in](#open-it-with-a-car-filled-in) for the format.
- **Save build:** saves a build with a name, an optional linked time (e.g. `2:19.990`; a Matsumi time in the local edition, a lap time on the website) and notes. Builds you load can be updated in place or saved as a new build.
- **Keyboard shortcuts:** `/` searches your saved builds, `N` starts a new tune (asking first if this one has unsaved changes), `C` copies the tune on screen as text, and `?` lists them. They stay quiet while you're typing in a box, while a dialog is open, and when Ctrl, Alt or Cmd is held.

Your unsaved tune is kept in the browser between reloads. That's a convenience only: saved builds are what count. When the tune on screen has changes you haven't saved (any number, the style, a feel tweak), an **Unsaved** tag shows next to its name, and **New tune** or loading another build asks before throwing those changes away.

| Saved builds | On a phone |
|---|---|
| ![The garage of saved builds](docs/screenshots/saved-builds.png) | ![Tune a car at phone width](docs/screenshots/phone.png) |

The *How it works* page lists every formula ([screenshot](docs/screenshots/how-it-works.png)).

## Open it with a car filled in

Another app (JS SPEC // GARAGE DRAFT, for one) can open Tune with a car already typed in. Add `?car=` with the car as URI-encoded JSON, in the same shape `lib/tune.mjs` takes:

```js
const car = { name: 'Alfa Romeo Giulia QV', units: 'metric', weight: 1585, frontPct: 54, powerHp: 560,
  drivetrain: 'RWD', piClass: 'S1', compound: 'semi', aero: 'both', aspiration: 'turbo', tyreWidthF: 255, tyreWidthR: 285 };
const href = `https://tune.jsspec.uk/?car=${encodeURIComponent(JSON.stringify(car))}#tune`; // or http://127.0.0.1:4181/?car=...
```

| Field | Needed | Accepts |
|---|---|---|
| `weight`, `frontPct`, `powerHp` | yes | numbers (or numeric strings): 400–4,000 kg (880–8,800 lb), 25–75 %, 30–3,000 hp |
| `drivetrain`, `piClass` | yes | `FWD` `RWD` `AWD`; `D` `C` `B` `A` `S1` `S2` `R` `X` |
| `name` | no | up to 120 characters |
| `units` | no | `metric` (default) or `imperial`: what `weight`, `torque` and `ranges` are in |
| `compound`, `aero`, `aspiration`, `use` | no | the ids in `lib/tune.mjs` (`street` `sport` `semi` `slick` `rally` `drift` `drag`; `both` `front` `rear` `none`; `na` `turbo` `twinturbo` `supercharged` `electric`; `road` `drift` `rally` `drag` `topspeed`). Anything else falls back to the default |
| `torque`, `tyreWidthF`, `tyreWidthR`, `stockFinal` | no | 20–4,000; 100–450 mm; 1.50–7.00 (default 3.50) |
| `ranges` | no | `{ "arb": [1, 65], ... }`: any of `springsF` `springsR` `heightF` `heightR` `aeroF` `aeroR` `arb` `rebound` `bump` `final`, as `[min, max]`. Missing ones use the defaults |

Two more optional parameters, next to `car` rather than inside it, carry the rest of a tune. **Share link** writes them; another app can too:

| Parameter | Accepts |
|---|---|
| `style` | `js` (default), `balanced` or `stable` |
| `feels` | feel tweak ids, comma-separated, in the order they were applied (repeats allowed, 40 at most): `entry-understeer` `exit-understeer` `entry-oversteer` `exit-oversteer` `bumpy` `traction` `high-speed` |

For example, `https://tune.jsspec.uk/?car=...&style=stable&feels=entry-understeer,bumpy#tune`.

The link is treated as untrusted. The JSON is capped at 2,048 characters and checked exactly like typing the car in (`normaliseCar`); unknown fields are dropped. A link that can't be used shows a warning and changes nothing. An unknown style or feel tweak is refused the same way. A good one opens as a fresh tune (JS Spec style and no feel tweaks unless the link says otherwise, not linked to a saved build), then `?car=`, `style` and `feels` are taken out of the address so a reload doesn't open it again. If the tune on screen has unsaved changes, Tune asks first. Nothing is saved until you press **Save build**. It works the same on the website and the local edition.

## How the numbers are worked out

Everything lives in [`lib/tune.mjs`](lib/tune.mjs). It's pure functions with no I/O, shared by the browser and the server, and covered by tests.

**Slider ranges are inputs.** Min and max for springs, ride height and aero change with the car and its parts. ARBs (1–65), rebound and bump (1–20) and final drive (2.20–6.10) are the usual Forza ranges, and you can still change them. Copy them from the tuning screen for the best result. Most values are placed as a *position* along the slider, so they work in any unit.

| Setting | Formula |
|---|---|
| **Springs, ARBs** | `min + (max − min) × axle share × class × compound × use × style`. The axle share is that axle's share of the weight. With 54% front, the front starts 54% up its slider. Class: D 0.86 · C 0.90 · B 0.95 · A 1.00 · S1 1.05 · S2 1.10 · R 1.15 · X 1.18. Compound: street 0.92 · sport 1.00 · semi 1.05 · slick 1.10 · rally 0.85. Use: rally ≈ 0.55–0.6, drift stiffens the front and softens the rear, drag softens the rear so it squats. Wider rear tyres add up to 8% rear stiffness. Positions stay between 4% and 96%. |
| **Rebound** | `min + (max − min) × (0.10 + 0.85 × spring position) × use`. Stiffer springs need more control. Rally × 0.7. |
| **Bump** | `rebound × 0.50–0.70`: road 62%, drift 60%, rally 50%, top speed 65%, drag 70% front / 50% rear. Bump is never left stiffer than rebound. |
| **Tyre pressure (cold)** | Base by compound: street 30, sport 29, semi 28.5, slick 28, rally 26, drift 30/34, drag 40/18 psi. Add ±0.1 psi per 1% of weight above or below 50% on that axle, and −1 to +1.5 psi for light or heavy cars (around 1,400 kg is neutral). Rally on non-rally tyres −2, top speed +3. Limits 15–55 psi (shown in bar if you use metric). |
| **Final drive** | `stock × use × power-to-weight × small tweaks`. Use: rally 1.08, drift 1.04, road 1.00, drag 0.97, top speed 0.86. Power-to-weight: `1 − (hp/t − 200) × 0.00025`, clamped 0.92–1.05. AWD × 1.02, RWD over 300 hp/t × 0.98, turbo × 1.01, over 450 N·m/t × 0.98. A higher number means shorter gears. Plain guidance on spreading the gears comes with it. |
| **Camber** | Road front `−(1.0 + 0.12 × class step)`, rear `−(0.6 + 0.08 × class step)`, a bit more on semis and slicks. Drift −5.0/−1.0, rally −1.0/−0.5, drag 0, top speed −0.5/−0.3. |
| **Toe** | Starts at zero (+ is toe-out, − is toe-in). Big-power RWD gets 0.1° rear toe-in. Drift +0.5 front / −0.2 rear. |
| **Caster** | Road `5.0 + 0.15 × class step`, drift 7.0, others 5.0–5.5. |
| **Ride height** | Positions: road 15% front / 20% rear (a little rake), drift 30/35, rally 75/80, drag 35/25, top speed 5/5. Road with adjustable aero −5%, low-class road cars on street tyres +10%. |
| **Aero** | Road: `20% + 9% × class step` of the slider, rear 6% higher. Drift 35/15, rally 50/60, drag and top speed at minimum. Shown as n/a when the car's aero isn't adjustable. |
| **Brakes** | Balance `50% + (front share − 50%) × 0.4`, clamped 44–60% front. Drift 4% rearward. Pressure about 100% (110% for S2 and up, +5% on slicks, lower for rally and drift). |
| **Differential** | Accel/decel. RWD: road 55/20, drift 100/45, rally 45/15, drag 100/0, top speed 60/10, with 6% less accel over 350 hp/t. FWD: road 30/10. AWD: front 25/5, rear 60/25, centre 65% rear (85% for drift). |

**Styles.** These only apply to road, drift and rally. Drag and top speed stay neutral.

- **JS Spec** (default): front ARB ×0.85, rear ARB ×1.08, front springs ×0.92, front camber −0.3°, front toe-out +0.1°, caster +0.2°, accel diff +8% (FWD +4%, AWD centre +5% rear), rear aero −8% of the slider, brake balance 1% rearward. Safe limits: road RWD accel diff is capped at 75%, front camber never goes below −3.0°, and from S1 up the rear wing never drops below the front wing's slider position.
- **Balanced:** the formulas as written.
- **Stable:** front ARB ×1.08, rear ARB ×0.88, rear springs ×0.94, rear toe-in +0.1°, accel diff −8% (FWD −4%, AWD centre −5%), rear aero +8%, brake balance 1% forward.

**Track feel fixes** ("% of the slider" means a share of that setting's min-to-max range):

| Button | Change |
|---|---|
| Understeer on entry | Front ARB −8% of the slider, decel diff −8%, brake balance −2% |
| Understeer on exit | Front ARB −4%, rear ARB +5%. RWD accel +6%, FWD accel −6%, AWD centre +5% rear |
| Oversteer on entry | Decel diff +8%, brake balance +2%, rear ARB −6% |
| Oversteer on exit | Accel diff −8% (AWD also centre −5%), rear ARB −8%, rear springs −5%. FWD: rear ARB −8%, rear toe-in +0.1° |
| Bouncy over bumps | Springs −8%, bump −1, rebound +0.5, ride height +8% |
| Won't put power down | Drive-axle ARB −8% and springs −5%, accel diff −8% (FWD +8%), final drive −0.10 (longer), drive tyres −0.5 psi |
| Twitchy at high speed | Rear downforce +10% of the slider, rear toe-in +0.1°, rebound +1, rear ARB −4% |

Every result is rounded to the slider's step and clamped inside its limits. When a setting is already at its limit, the log says so.

## Your data

**Web edition:** saved builds are one readable JSON value under the key `js-spec-tune:builds` in this site's `localStorage` (the same `{ version: 1, builds: [...] }` shape as `data/builds.json`). Every change re-reads it, applies the change and writes it back, and nothing changes unless that write succeeds, so a full or blocked storage never half-saves. If the stored value is ever damaged, Tune copies it aside under `js-spec-tune:damaged:<time>` before starting again, rather than overwriting it. Your unsaved tune is kept in the browser too, as in the local edition.

**Local edition:**

- Saved builds: `data/builds.json`. It's readable JSON. Writes are atomic (temp file, then rename) and queued. Memory only changes once the file is safely on disk, and a broken file is refused rather than overwritten.
- Backups: `data/backups/`. One is taken before the first change each day, and the newest 30 are kept.
- `data/`, `config.local.json` and any `*.local.*` file are git-ignored, so your builds and personal settings don't end up on GitHub by accident. Screenshots from browser checks go in `.local-screens/`, which is git-ignored too.
- Each saved build stores the car inputs, style and feel tweaks, plus a snapshot of the tune. The text export always matches what you saved.
- **Matsumi:** car names are read from a Matsumi `runs.json` (either an array or `{ runs: [...] }`, using `car`, `class`, `pi` and `drivetrain`). By default Tune uses the first of these that exists:
  1. `%APPDATA%\JS Spec Matsumi\runs.json`, where Matsumi 1.1 and later keep the live board (`~/.config/JS Spec Matsumi/runs.json` on a system with no `APPDATA`, the same rule Matsumi uses).
  2. `../js-spec-matsumi/data/runs.json`, next to this folder, where older versions of Matsumi kept it. Matsumi 1.1 leaves a stale copy here, so the app-data board always wins when both exist.

  Point it anywhere else with `config.local.json` or `TUNE_MATSUMI_RUNS`; either one wins over both defaults. The startup window shows which file it read and why (for example `via Matsumi's app data folder`). That file is only ever read. If there's none, you just type the name.

## Configuration

Everything works with no configuration. Personal settings go in **`config.local.json`** next to `server.mjs`. It's git-ignored, so it stays on your PC. Copy [`config.example.json`](config.example.json) to start, and change the path to your own:

```json
{ "matsumiRuns": "D:/Racing/JS Spec Matsumi/runs.json" }
```

| Key | Default | Purpose |
|---|---|---|
| `matsumiRuns` | Matsumi's app-data board, then the sibling folder (see [Your data](#your-data)) | The Matsumi runs file to read car names from (read-only). Relative paths start from the app folder. Only set it if your board is somewhere else: once set, Tune stops looking in the default places. |

If an older `config.local.json` still says `../js-spec-matsumi/data/runs.json`, delete that line: with Matsumi 1.1 and later that's a stale copy, and the setting stops Tune finding the live board.

Restart Tune after editing it. Environment variables win over the file:

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `4181` | Port |
| `TUNE_DATA` | `data/builds.json` | Where saved builds live |
| `TUNE_MATSUMI_RUNS` | `matsumiRuns`, then Matsumi's app-data board, then the sibling folder | The Matsumi runs file to read car names from (read-only) |
| `TUNE_CONFIG` | `config.local.json` | Where the personal settings file lives |
| `JSSPEC_REMOTE` | `%USERPROFILE%\.jsspec\remote.json` | Remote-access settings (see below) |

## Remote access (optional, Tailscale)

Skip this unless you want it. If you use [Tailscale](https://tailscale.com/), you can open the calculator from your phone over your own tailnet. It's private: only the Tailscale logins you list get in, and nothing is put on the public internet.

1. **Settings.** All JS Spec apps share one file, `%USERPROFILE%\.jsspec\remote.json` (the `JSSPEC_REMOTE` variable can point somewhere else):

   ```json
   { "hosts": ["your-pc.your-tailnet.ts.net"], "allowedLogins": ["you@example.com"] }
   ```

   It's read at startup, so restart Tune after editing. If the file is missing or broken, remote access is simply off and nothing changes. The startup banner says which.
2. **Serve it on the tailnet** (once; it survives restarts). Use `serve`, never `funnel`, which would make it public:

   ```text
   tailscale serve --bg --https=4181 http://127.0.0.1:4181
   ```

3. On the phone (signed in to Tailscale), open **https://your-pc.your-tailnet.ts.net:4181/** (your PC's MagicDNS name).

**How it decides.** Tune still only listens on `127.0.0.1`. Tailscale Serve forwards to it, keeps the original `Host` header and adds `Tailscale-User-Login`, the tailnet user who made the request. Serve removes any copy the client sent.
- `Host: 127.0.0.1:4181` or `localhost:4181` with no proxy headers: allowed, as before (this PC).
- A loopback `Host` that arrives with proxy headers (`Tailscale-*`, `X-Forwarded-*`, `Forwarded`, `Forwarded-For`, `Via`, `X-Real-IP`, `X-Client-IP`, `True-Client-IP`, `Client-IP`, `X-Original-Host`, `X-Host`, `CF-Connecting-IP`, `X-ProxyUser-Ip`, `X-Cluster-Client-IP`, `Fastly-Client-IP`, `X-Original-Forwarded-For`, or their underscore spellings): **421**. Serve passes the client's `Host` through untouched, so without this any tailnet device could send `Host: 127.0.0.1:4181` and be treated as this PC. Serve always adds `X-Forwarded-For`, so this can't be dodged through Serve.
- A request target that isn't a plain `/path` (the absolute form such as `GET http://evil.example/`, `*`, or one starting `//` or `/\`): **421**, whatever the Host says (IDM #117).
- `Host: your-pc.your-tailnet.ts.net:4181` with a login from `allowedLogins` (case doesn't matter): allowed.
- That same host with any other login, or none: **403** "This app is private."
- Anything else, including the tailnet name on the wrong port: **421**, as before.
- Changes still need the `x-tune: 1` header. The page sends it, so saving builds from the phone works.

The page only uses relative URLs and a `'self'` Content-Security-Policy, so it works the same over `https://`. To turn it off: `tailscale serve --https=4181 off`, or delete `remote.json` and restart.

## Privacy and security

- **No network calls.** Tune never talks to the internet: no analytics, no update checks, no fonts or scripts from a CDN.
- **Your data stays local.** Builds live in `data/` and personal settings in `config.local.json`, both git-ignored.
- The Matsumi file is opened read-only, and only if you have one.

**Web edition.** The site is plain static files on GitHub Pages: no cookies, no analytics, no tracking, no account. Your builds never leave your browser. (GitHub, like any web host, sees the request for the page itself.) GitHub Pages can't send security headers, so the page carries its Content-Security-Policy in a `<meta>` tag instead. It is stricter than the local server's: `default-src 'none'`, scripts and styles only from the site itself, no `'unsafe-inline'`, and `connect-src 'none'` because the web edition never fetches anything. One thing a meta tag can't do is `frame-ancestors` (stopping other sites showing Tune in a frame), so the web edition goes without it; there's nothing private to the site that framing could reach. The 404 page has its own policy that allows its one inline style block by its SHA-256 hash, and no script at all.

**Local edition.** It only listens on `127.0.0.1`. Requests with any other `Host` header are refused, which stops DNS-rebinding tricks. The one exception is this PC's tailnet name, for the logins in `remote.json` (see [Remote access](#remote-access-optional-tailscale)). Changes need an `x-tune: 1` header that other websites can't send without a CORS preflight, and this server never approves one. It serves a fixed list of files and nothing else on disk. The page never uses `innerHTML`: everything, including your car names and notes, is put on the page as plain text.

## Development

```text
server.mjs                 HTTP server + JSON API (local edition)
lib/tune.mjs               the tune maths, styles and feel fixes (browser and server)
lib/builds.mjs             build validation, text export, ?car= links + Share link (browser and server)
lib/garage.mjs             add / update / duplicate / delete rules (browser and server)
lib/transfer.mjs           export / import files, with the import checks (browser)
lib/shortcuts.mjs          which key does what, and when keys are left alone (browser)
lib/storage-api.mjs        local edition storage: talks to server.mjs (browser)
lib/storage-browser.mjs    web edition storage: localStorage (browser)
lib/store.mjs              JSON file store, atomic writes, daily backups (server)
lib/matsumi.mjs            read-only Matsumi car list (server)
lib/settings.mjs           config.local.json and the Matsumi path (server)
lib/summary.mjs            the counts behind GET /api/summary, for the hub (server)
lib/remote.mjs             Tailscale remote-access rule, shared by every JS Spec app (server)
public/                    index.html, app.css, app.js - no framework
public/edition.js          the local edition: which storage, plus a few sentences
public/edition-web.js      the web edition: shipped as edition.js by the build
site-assets/               web-only pieces: <head>, sidebar note, footer, 404 page, preview images
scripts/build-web.mjs      npm run build:web -> site/
scripts/preview-web.mjs    npm run preview:web -> http://127.0.0.1:4321
.github/workflows/pages.yml  test, build and deploy to GitHub Pages on every push to main
tests/                     node:test suite
```

**How the two editions share one codebase.** `app.js` never asks "am I the website?". It imports `./edition.js` and uses whatever that gives it: a `storage` object with the same methods either way (`list`, `add`, `update`, `duplicate`, `remove`, plus `exportBuilds`/`importBuilds` when `canTransfer` is true), an optional Matsumi loader, and a few sentences. The local server serves `public/edition.js`; the build ships `public/edition-web.js` under that name. Both kinds of storage apply the same rules from `lib/garage.mjs`, which the server's `Store` uses too. All paths in the page are relative, so the same files work at `http://127.0.0.1:4181/` and `https://tune.jsspec.uk/`.

**Building the website.** `npm run build:web` copies a fixed list of files into `site/` (git-ignored), swaps the web `<head>`, sidebar note and footer from `site-assets/` into `index.html` between its `<!-- edition:... -->` markers, and adds `CNAME`, `404.html` and the preview images. Only listed files are copied, so `data/`, `config.local.json` and the server code can't end up online. The build fails if any page or module asks for a file that isn't on the site, or uses a path that isn't relative. To try the result, run `npm run preview:web` and open http://127.0.0.1:4321 (browsers won't run modules from `file://`, so double-clicking `site/index.html` doesn't work).

### API

| Route | |
|---|---|
| `GET /health` | `{ ok: true, app: "js-spec-tune" }` |
| `GET /api/builds` | All builds |
| `POST /api/builds` | Save `{ name?, car, style, feels?, linkedTime?, notes? }`. The tune is recomputed on the server. |
| `GET` / `PUT` / `DELETE /api/builds/:id` | Read / update / delete |
| `POST /api/builds/:id/duplicate` | Copy a build |
| `GET /api/builds/:id/export[?download=1]` | The tune as plain text |
| `GET /api/matsumi/cars` | Cars from the Matsumi board (read-only) |
| `GET /api/summary` | A few counts for JS SPEC // HUB's live widget (kind `generic`): `{ app: "js-spec-tune", builds: 12, headline: "12 builds · latest: Supra drift (S2 RWD)", items: [{ label: "Builds", value: "12" }, { label: "Cars", value: "9" }, { label: "With a time", value: "4" }, { label: "Latest", value: "30 Nov" }] }`. Read-only: counts and the latest build's name, never notes, times or tune values. Local edition only (the website has no server). |

Every request except `GET` needs the header `x-tune: 1`.

## Deploying your own copy

The website is free to host on GitHub Pages, and it redeploys itself on every push to `main`.

1. **Fork** this repo (or push your copy to your own GitHub account).
2. **Choose the address.** The build defaults to `https://tune.jsspec.uk/`. For your own, set `SITE_URL` in `.github/workflows/pages.yml` on the build step, for example:

   ```yaml
   - name: Build the web edition into site/
     run: npm run build:web
     env:
       SITE_URL: https://your-name.github.io/js-spec-tune/
   ```

   With a `*.github.io` address the build writes no `CNAME` and sets the canonical URL, link-preview images and 404 links to match. With your own domain (`https://tune.example.com/`) it also writes a `CNAME` file, but when Pages deploys from GitHub Actions it ignores that file: the domain only takes effect once you enter it in **Settings → Pages** (step 4). Also change `REPO_URL` at the top of `scripts/build-web.mjs` so the footer links to your copy.
3. **Turn on Pages:** in the repo, **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. **Custom domain only:** at your DNS provider, add a `CNAME` record from your subdomain (e.g. `tune`) to `your-name.github.io`. Then in **Settings → Pages**, enter the domain and tick **Enforce HTTPS** once the certificate is ready. GitHub's guide: [Managing a custom domain](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site).
5. **Push to `main`** (or run the workflow by hand from the **Actions** tab). The workflow ([`.github/workflows/pages.yml`](.github/workflows/pages.yml)) checks out the code, sets up Node 22, runs `npm test`, runs `npm run build:web`, then uploads `site/` and deploys it with the official `actions/upload-pages-artifact` and `actions/deploy-pages`. If a test fails, nothing is deployed.

The workflow only has the permissions it needs: the build job can read the repo, and only the deploy job may write to Pages (`pages: write`, plus `id-token: write` so Pages can check the upload really came from this workflow). One deployment runs at a time.

To check a build before pushing: `npm run build:web`, then `npm run preview:web` and open http://127.0.0.1:4321.

## Licence

[MIT](LICENSE) © 2026 Jess Bradford.
