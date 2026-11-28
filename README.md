# JS SPEC // TUNE

> Front grip. Rear problems.

A local tuning calculator for Forza-style racing games. Put in the car's numbers and it gives you a starting tune in the game's menu order. Every value comes with a range to try and a one-line reason. It has three styles (JS Spec, Balanced, Stable), Track feel buttons that fix what you felt on track, and a garage of saved builds you can copy out as text. It's part of **JS Spec**, a family of small local apps by [Jessplayz2021](https://github.com/Jessplayz2021). It can borrow car names from a JS SPEC // MATSUMI lap-time board if you have one, and needs only plain Node: no npm install, no account, and your data stays on your PC.

**These are starting points, not answers.** The numbers come from well-known community rules of thumb. They get you to a sensible base quickly. Then you drive it and refine it on track.

![Tune a car: the car and its parts on the left, the tune in menu order in the middle, style and Track feel on the right](docs/screenshots/tune.png)

## Features

- A full starting tune in the game's menu order: tyres, gearing, alignment, anti-roll bars, springs, damping, aero, brakes and differential.
- Every value comes with a "try" window, its position on the slider and a one-line reason.
- Three styles (JS Spec, Balanced, Stable) and seven Track feel fixes you can stack and undo.
- Metric or imperial, matching the game's setting.
- A garage of saved builds: load, duplicate, copy out as text or download as `.txt`.
- Optional car-name suggestions from a Matsumi board (read-only).
- Works at phone width, with optional private remote access over Tailscale.
- Plain Node, no dependencies, no build step, no telemetry.

## Run it

1. Needs [Node.js](https://nodejs.org/) 22 or newer (`node --version`). There's nothing to install: no `npm install`, no dependencies.
2. Clone or download this repo.
3. On Windows, double-click **`START-TUNE.bat`**. Anywhere else (or from a terminal), run `npm start` (or `node server.mjs`) and open **http://127.0.0.1:4181**.
4. Keep the terminal window open while you use it. Ctrl+C stops it.

`npm run dev` auto-restarts when you edit server code. `npm test` runs the test suite.

## What's in it

| Page | What it does |
|---|---|
| **Tune a car** | **Left:** the car (name, weight, front weight %, power, optional torque, drivetrain, PI class, use), the parts (tyre compound, optional tyre widths, adjustable aero, optional aspiration, stock final drive) and the **slider ranges** from the car's tuning screen. **Middle:** the tune in the game's menu order (tyres → gearing → alignment → anti-roll bars → springs → damping → aero → brakes → differential). Each value shows a "try" window, where it sits on the slider, and why it's set that way. **Right:** the style picker, with an explanation of its bias, and the Track feel buttons. |
| **Saved builds** | Every saved build with its key numbers, style, feel tweaks and linked Matsumi time. Load, duplicate, copy out as text, or delete. |
| **How it works** | The formulas, the style biases and what every Track feel button changes. |

![Track feel: two fixes applied, changed values listed with their old and new numbers](docs/screenshots/track-feel.png)

- **Matsumi cars (optional):** the car name box suggests cars from your Matsumi board, if you have one. Picking one fills in its class and drivetrain. The board is only ever read, never written.
- **Units:** one toggle switches between kg · bar · kgf/mm · cm · kgf and lb · psi · lb/in · in · lb, matching the game's setting. Switching converts the numbers you've already typed.
- **Track feel:** *Understeer on entry*, *Understeer on exit*, *Oversteer on entry*, *Oversteer on exit*, *Bouncy over bumps*, *Won't put power down* and *Twitchy at high speed*. Each click applies a documented fix on top of the current tune. Changed values light up with their old value, and the log lists every change. You can undo the last fix or clear them all.
- **Copy as text:** a plain-text sheet in menu order, ready to read off while you set the sliders in game. You can copy it or download it as `.txt`.
- **Save build:** saves a build with a name, an optional linked Matsumi time (e.g. `2:19.990`) and notes. Builds you load can be updated in place or saved as a new build.

Your unsaved tune is kept in the browser between reloads. That's a convenience only: saved builds are what count.

| Saved builds | On a phone |
|---|---|
| ![The garage of saved builds](docs/screenshots/saved-builds.png) | ![Tune a car at phone width](docs/screenshots/phone.png) |

The *How it works* page lists every formula ([screenshot](docs/screenshots/how-it-works.png)).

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

- Saved builds: `data/builds.json`. It's readable JSON. Writes are atomic (temp file, then rename) and queued. Memory only changes once the file is safely on disk, and a broken file is refused rather than overwritten.
- Backups: `data/backups/`. One is taken before the first change each day, and the newest 30 are kept.
- `data/`, `config.local.json` and any `*.local.*` file are git-ignored, so your builds and personal settings don't end up on GitHub by accident. Screenshots from browser checks go in `.local-screens/`, which is git-ignored too.
- Each saved build stores the car inputs, style and feel tweaks, plus a snapshot of the tune. The text export always matches what you saved.
- **Matsumi:** car names are read from a Matsumi `runs.json` (either an array or `{ runs: [...] }`, using `car`, `class`, `pi` and `drivetrain`). By default Tune looks for `../js-spec-matsumi/data/runs.json`, next to this folder. Point it anywhere else with `config.local.json` or `TUNE_MATSUMI_RUNS`. That file is only ever read. If it's missing, you just type the name.

## Configuration

Everything works with no configuration. Personal settings go in **`config.local.json`** next to `server.mjs`. It's git-ignored, so it stays on your PC. Copy [`config.example.json`](config.example.json) to start:

```json
{ "matsumiRuns": "../js-spec-matsumi/data/runs.json" }
```

| Key | Default | Purpose |
|---|---|---|
| `matsumiRuns` | `../js-spec-matsumi/data/runs.json` | The Matsumi runs file to read car names from (read-only). Relative paths start from the app folder. |

Restart Tune after editing it. Environment variables win over the file:

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `4181` | Port |
| `TUNE_DATA` | `data/builds.json` | Where saved builds live |
| `TUNE_MATSUMI_RUNS` | `matsumiRuns`, then the sibling folder | The Matsumi runs file to read car names from (read-only) |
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
- A loopback `Host` that arrives with proxy headers (`Tailscale-*`, `X-Forwarded-*`, `Forwarded`, `Via`, `X-Real-IP`, or their underscore spellings): **421**. Serve passes the client's `Host` through untouched, so without this any tailnet device could send `Host: 127.0.0.1:4181` and be treated as this PC. Serve always adds `X-Forwarded-For`, so this can't be dodged through Serve.
- `Host: your-pc.your-tailnet.ts.net:4181` with a login from `allowedLogins` (case doesn't matter): allowed.
- That same host with any other login, or none: **403** "This app is private."
- Anything else, including the tailnet name on the wrong port: **421**, as before.
- Changes still need the `x-tune: 1` header. The page sends it, so saving builds from the phone works.

The page only uses relative URLs and a `'self'` Content-Security-Policy, so it works the same over `https://`. To turn it off: `tailscale serve --https=4181 off`, or delete `remote.json` and restart.

## Privacy and security

- **No network calls.** Tune never talks to the internet: no analytics, no update checks, no fonts or scripts from a CDN.
- **Your data stays local.** Builds live in `data/` and personal settings in `config.local.json`, both git-ignored.
- The Matsumi file is opened read-only, and only if you have one.

It only listens on `127.0.0.1`. Requests with any other `Host` header are refused, which stops DNS-rebinding tricks. The one exception is this PC's tailnet name, for the logins in `remote.json` (see [Remote access](#remote-access-optional-tailscale)). Changes need an `x-tune: 1` header that other websites can't send without a CORS preflight, and this server never approves one. It serves a fixed list of files and nothing else on disk. The page never uses `innerHTML`: everything, including your car names and notes, is put on the page as plain text.

## Development

```text
server.mjs           HTTP server + JSON API
lib/tune.mjs         the tune maths, styles and feel fixes (shared with the browser)
lib/builds.mjs       build validation + text export (shared with the browser)
lib/store.mjs        JSON file store, atomic writes, daily backups
lib/matsumi.mjs      read-only Matsumi car list
lib/settings.mjs     config.local.json and the Matsumi path
lib/remote.mjs       Tailscale remote-access rule (shared by every JS Spec app)
public/              index.html, app.css, app.js - no framework, no build step
tests/               node:test suite
```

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

Every request except `GET` needs the header `x-tune: 1`.

## Licence

[MIT](LICENSE) © 2026 Jess Bradford.
