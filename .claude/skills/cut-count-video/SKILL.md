---
name: cut-count-video
description: Make a 26-second "[Vegetable] vs 10,000 cuts" satisfying-cutting Short (Cut Count format) from the proven purple-sweet-potato v5 template - a three.js raymarched object on a board, a knife cutting in four rounds (10, 100, 1,000, 10,000), a small cut counter, the cube count at the bottom, knife ASMR only. Use when the user names a vegetable, fruit or food to cut ("do a carrot", "make the beet video", "next one: dragon fruit"), or asks for another cut-count video.
---

# Cut Count video (template = purple sweet potato v5, approved 2026-12-05)

The template in `template/` is the exact project that rendered the approved video. A new vegetable is a copy of it with three things changed: the **shape**, the **skin**, and the **flesh**. Everything else (rounds, knife, cut order, collapse, counter, sound, mix, render) stays as is unless the user asks.

Always follow the computer-care rules in the folder's `CLAUDE.md` (one heavy job at a time, idle priority, `-threads 2`, "pause" stops everything) and never overwrite an earlier version (v1, v2, ... in `output/`).

## What the finished video is

- 26.0 s, 1080x1920, 30 fps, H.264 yuv420p + AAC 48 kHz stereo, about -14 LUFS / -1.5 dBTP.
- Four rounds: 10 cuts (5.8 s), 100 (6.0 s), 1,000 (6.2 s), 10,000 (8.0 s). Each round: the whole vegetable drops onto the board with a thud, the knife chops faster and faster, then the pieces collapse into a pile.
- Cut order every round: **crosswise slices (X) → horizontal cuts (Y) → front-to-back cuts (Z)**, with a 0.24 s pause between directions.
- Rounds 1–3: the pile collapses all at once after the last chop. **Round 4 only**: each front-to-back strip falls as soon as the chop frees it, so the pile spreads behind the knife while it keeps cutting (`R.finale`, `P.colCutTime`).
- On screen: a small white counter (Poppins 900, 84 px, top 250 px), "/ N CUTS" under it (Poppins 800, 36 px, cream #ffe9a8, top 344 px), and from each round's collapse the cube count at the bottom (Poppins 900, 76 px, top 1420 px): "33 CUBES", "13,491 CUBES", "12.3 MILLION CUBES", "12.1 BILLION CUBES". No round labels, no "=" sign, no title card.
- Sound: knife ASMR only, no music, no voice. Per chop: a crunchy cut + a blade swish + a board knock (pitch rises each round); a wooden thud when the vegetable lands; dice-on-wood plus sand pouring for each collapse (round 4: one quieter pour per strip, the last a bit louder).
- The cube counts come from the shape's volume (`R.cubes` in `plan.js`), so they change with the vegetable.

## Steps

1. **Copy the template** to `videos/<veg>-cuts/` (next to `.claude/`), e.g. `cp -r .claude/skills/cut-count-video/template videos/carrot-cuts`. Create `assets/audio/` and `output/` if missing.
2. **Ask only what the user hasn't said**: skin colour/texture and inside colour (the user describes these, e.g. "outside slightly brownish purple, inside deep purple violet, with skin texture"). Pick sensible colours yourself otherwise.
3. **Change the vegetable** (see "Making a new vegetable" below). Then load the page headless or run `npx hyperframes@0.10.10 snapshot --at 1.0,3.0,10.0,16.0,23.4,25.5 --no-end -o snaps` and **look at the frames**: shape sits on the board, skin reads as skin, inside colour shows on the cut faces, text doesn't overlap the vegetable.
4. **Build the audio**: `sh tools/build-audio.sh` (writes `assets/audio/events-short.json`, `mix-raw.wav`, `mix.wav`; prints I ≈ -14 LUFS). Re-run it whenever `plan.js` timing changes.
5. **Check**: `npx hyperframes@0.10.10 check` must show 0 errors. These warnings are expected and harmless: shader X4122/X3595 console warnings, "#hud into a sub-composition", canvas touching the frame edge, and the bottom cube count near the safe-zone edge.
6. **Render** (one at a time). Run it from Bash with `run_in_background` (a PowerShell `Start-Process` render gets cancelled when its parent exits):
   `npx -y hyperframes@0.10.10 render --workers 1 --sdr -q delivery -o output/<veg>-26s-v1.mp4 > output/render-v1.log 2>&1`
   then ~15 s later lower the new node/chrome/ffmpeg processes to idle priority (PowerShell `PriorityClass = 'Idle'` on Windows, `renice 19` on Linux). On the home PC, ask the user to close other apps first (low RAM). A render takes about 3.5–4 min. If the user says "continue" after an interruption, never delete partial work and restart on your own; ask first.
7. **Verify**: `ffprobe` (h264, yuv420p, 1080x1920, 30/1, aac 48000 2ch, 26.0 s), `ffmpeg -i out.mp4 -vn -af ebur128=peak=true -f null -` (≈ -14 LUFS, peak ≤ -1.5), and a frame strip of the finale: `ffmpeg -ss 23.2 -i out.mp4 -vf "fps=5,scale=270:-1,tile=4x1" -frames:v 1 strip.jpg` and look at it.
8. **Caption**: write `output/caption-26s.txt` with the formula below and the round-4 cube count from `assets/audio/events-short.json` (`rounds[3].cubes`).
9. **Report**: path, length, size, format, loudness, and what wasn't checked (e.g. no full watch-through with sound).

If only the sound changes, don't re-render: swap the new `mix.wav` into the existing MP4 (`-c:v copy`, AAC 48 kHz) as a new version.

## Making a new vegetable

The vegetable is a signed distance function (SDF), raymarched inside each piece's box, so every cut face is exact. **The shape exists twice and the two copies must match exactly**: in JS (`assets/plan.js`, used for the cut grid, cube count, collapse and sound timing) and in GLSL (`COMMON` at the top of `assets/scene.js`, used for drawing).

### 1. Shape (`plan.js` top + `scene.js` COMMON)
- The vegetable lies **along the x axis**, centred at the origin; the template is about 4.1 long (x ±2.1) and 1.5 tall/deep. Keep a similar size so the camera framing and text placement still work; `measure()` samples x ±2.2, y ±1.1, z ±1.3 (widen it if the shape is bigger).
- JS: `SH = { L, R, EY, K }`, `prof(x)` (radius along the length), `cyOf`/`czOf` (bend of the centre line), `lump` (bumps), `potatoSDF`.
- GLSL: `uOf` (uses L = 2.1), `profR`, `cyOf`, `czOf`, `lumpF`, `potatoBase` (uses EY 0.86, L 2.1, K 0.7). Hard-coded numbers must equal the JS `SH` values. If you change K, also change the two `/0.7` in `SDF_FS` and `CUBE_FS` (`depth=max(-potatoBase(...)/0.7,0.)`).
- Examples: carrot = taper `prof` from thick to a point (e.g. `R*(1-u)^0.8`-like toward one end), little bend; beet/onion = short and round (small L, R≈EY); cucumber = long even cylinder with rounded ends; eggplant = bulb at one end.
- Keep the SDF a lower bound (scale by K ≤ 1) or the raymarch will miss surfaces.

### 2. Skin (`scene.js`)
- Relief: `skinDetail(p)` (positive pushes the surface in): long wrinkles along x plus pits. Change frequencies/amounts for the vegetable (carrot rings across, beet fine roughness, cucumber bumps).
- Colour: `skinColor(p)` mixes `uSkinA`/`uSkinB` with dust, dark streaks and spots. Colour uniforms are in the material uniform block (`uSkinA`, `uSkinB`, `uSkinDark`, `uSkinDust`, `uSkinInner` = thin layer just under the skin).
- Sweet potato v5 values: skin A #5a3242, B #6b4552, dark #2b1424, dust #86686c, inner #3d1636.

### 3. Flesh / inside (`scene.js`)
- `fleshColor(p)` uses `radialRho(p)` (0 at the centre line, 1 at the skin) for core → ring → light-ring layering, marbling and specks. Uniforms `uFleshCore`, `uFleshRing`, `uFleshLight`.
- Sweet potato v5 values: core #4c0f80, ring #621a96, light #9354c6.
- For seeds, cores or patterns (cucumber seeds, beet rings, kiwi rays) add them here as functions of `radialRho` and `p.x`.

### 4. Text colours (`index.html`)
- The text outline `#2a0a3c` and the bottom cube count colour `#e7c8ff` are tinted to the purple flesh. Retint both to suit the new vegetable (dark outline + light tint of the flesh colour). Keep the white counter and cream "/ N CUTS".

### Leave as is
Rounds/timing (`VARIANTS.short`), cut order, knife, board, counter top, lighting, camera (target (0, 1.5, 0.35), which keeps the vegetable below the text), tone mapping, collapse, sound files and mix levels.

## Rules that keep it working
- GLSL must compile on Windows ANGLE/D3D: write every number in a `vec3(...)` as a float (`vec3(1.,0.,0.)`, never `vec3(1,0,0)`), and keep loops bounded by uniforms (`uSteps`, `uOne`) as they are.
- Use `hyperframes@0.10.10`. The composition is a paused GSAP timeline in `window.__timelines["main"]` that calls `renderAt(t)`; everything on screen is a pure function of time.
- `tools/events.mjs` prints to stdout; always go through `tools/build-audio.sh` so the events file actually updates.
- The 65 s six-round variant (`VARIANTS.long`) exists but was never rendered; only use it if asked (the index.html and build-audio.sh would need the 65 s duration and `long`).

## Sounds
In `template/assets/sfx/` (from Soundza): apple_cut_1/2 (crunch), knife_slice_1/2 (swish), chop (board knock), knife_1, wood_bowl_put (landing thud), dice_rolling_wood + sand_pouring (collapse). To fetch a different sound (e.g. a juicier cut for tomato), use the Soundza API with the key `SOUNDZA_API_KEY` (from the environment, or `animatedvideos/.env` on the home PC; never print, paste or commit it): `GET https://api.soundza.com/v1/sounds/search?q=<words>` with `Authorization: Bearer $SOUNDZA_API_KEY`, then download `GET https://api.soundza.com/v1/sounds/{id}/file`, save as `assets/sfx/soundza_<name>.wav`, and use it in `tools/mix.py`.

### Getting a Soundza key (only when a new sound is needed)
The bundled sounds need no key. Searching works without one, but downloading needs `SOUNDZA_API_KEY`. If it isn't set (and on the home PC isn't in `animatedvideos/.env`), get one with Soundza's sign-in. The user approves a code in their browser; nobody types or pastes a key:
1. `POST https://api.soundza.com/v1/auth/device` with JSON `{"client_name":"Cut Count video pipeline","project_kind":"video_tool","project":"Satisfying cutting Shorts built in HyperFrames"}`. The reply has `verification_uri_complete`, `user_code`, `device_code`, `expires_in` and `interval`.
2. Give the user the `verification_uri_complete` link and the `user_code`, and ask them to approve it. Keep `device_code` to yourself.
3. Every 5 s, `POST https://api.soundza.com/v1/auth/token` with `{"device_code":"..."}`. A 400 with `"error":"authorization_pending"` means keep waiting; `slow_down` means wait 10 s; anything else means stop and tell the user. Success returns `access_token`, which is the API key.
4. Save it as `SOUNDZA_API_KEY=<token>` in a `.env` file next to `.claude/`, check that `.env` is in `.gitignore`, and load it from there. Never print it, put it in chat, or commit it.

Alternative: if the Soundza connector is added in claude.ai (Customize → Connectors, `https://mcp.soundza.com/mcp/oauth`), use its tools to search and download instead.

## Caption formula (write in your own words; don't copy Cut Count's)
```
<Vegetable> vs 10,000 cuts 🔪<colour emoji> satisfying, oddly satisfying, asmr

10 cuts → 100 → 1,000 → 10,000. Four rounds, one knife, and by the last round this <vegetable> is about <N> billion tiny cubes.

Requested by @<commenter handle - ask the user>

Original 3D animation: every cut and every cube is computer generated.

What should the knife take on next? Drop it in the comments. The most-liked idea becomes the next video 👇

#satisfying #cutting #<vegetable> #asmr #3danimation #reels
```
Breakout objects are food with a colour surprise inside (sweet potato, grapes, chilli). Suggest that when the user asks what to cut next.
