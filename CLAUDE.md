# Animated cuts: Cut Count vegetable videos

This repo makes "[Vegetable] vs 10,000 cuts" Shorts. For any vegetable, fruit or food the user names, use the project skill **`cut-count-video`** (`.claude/skills/cut-count-video/SKILL.md`) and follow it exactly. `videos/sweet-potato-cuts/` is the approved v5 reference (purple sweet potato, 2026-12-05). Don't change it; copy the skill's template for each new vegetable.

## Rules
- One video folder per vegetable: `videos/<veg>-cuts/`. Never overwrite a render; new versions are `-v2`, `-v3`, ...
- Only change what the skill says to change for a new vegetable (shape, skin, flesh, text tint), unless the user asks for more.
- One heavy job at a time (render, ffmpeg, mixing). Render with `--workers 1`. Use ffmpeg `-threads 2`.
- Never print, paste or commit API keys. Use the sounds bundled in the template. Only if a new sound is needed and `SOUNDZA_API_KEY` isn't set, follow "Getting a Soundza key" in the skill (the user approves a sign-in code in their browser; the key goes in a git-ignored `.env`).
- Report each video's path, length, size, format (1080x1920, 30 fps, H.264, AAC 48 kHz) and loudness, and say what wasn't checked.

## Cloud sessions
- Tools needed: Node 18+, Python 3 with numpy, ffmpeg/ffprobe, and Chrome/Chromium for `npx hyperframes@0.10.10`. Install whatever is missing, then run `npx hyperframes@0.10.10 doctor`.
- The user can only see what you push. When a video is done and verified, commit `videos/<veg>-cuts/` (source, `output/<veg>-26s-vN.mp4` and `output/caption-26s.txt`) to the session's branch and push it. Skip `assets/audio/*.wav` and render logs.
