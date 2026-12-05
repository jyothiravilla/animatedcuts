# Task: six Cut Count videos (grapes → durian)

Read `CLAUDE.md` and `.claude/skills/cut-count-video/SKILL.md` first; its `template/` is the exact approved purple sweet potato v5 build. Check the tools first: Node, Python 3 + numpy, ffmpeg/ffprobe, and Chrome for `npx hyperframes@0.10.10` (run `doctor`). Install whatever is missing.

## The user's request (verbatim)

Using the same sweet potato cut count build in this folder (same scene, knife, board, camera, counter, and sound setup), generate six more videos, one per object, in this order:

1. Grapes (a bunch, purple, bursting juice when cut)
2. Chilli Pepper (red, seeds visible inside)
3. Lime (green flesh inside)
4. Carrot (orange, round slices)
5. Banana (peeled, pale yellow)
6. Durian (spiky shell, cream colored flesh inside)

Each video: 26 seconds, 1080x1920, 30fps. Four rounds: 10 cuts, 100 cuts, 1,000 cuts, 10,000 cuts. Cut counter on screen counting up to each round total, round label shown. Knife cuts in a grid, pieces get smaller each round, last round is a pile of fine cubes that collapses and settles. Instanced cubes for the pile. The inside color must show from round 1, that contrast is the hook.

Sound: same as the sweet potato video. One real knife slice per cut, pitch rising as pieces shrink, soft collapse rustle at the end of each round. No music, no voice.

For each video, also write the caption in this formula with your own words: [Object] vs 10,000 Cuts, satisfying hashtags, four rounds line with the final cube count computed from the object volume, a line saying original 3D animation and every cut is computer generated, a comment call to action asking which object to cut next, and six hashtags: satisfying, cutting, the object name, asmr, 3danimation, reels.

Deliver six MP4s named grapes, chilli-pepper, lime, carrot, banana, durian, plus one text file with all six captions.

Export each MP4 compressed for upload: H.264, target under 10 MB per file (about 3 Mbps video bitrate at 26 seconds), keeping 1080x1920 and 30fps. The sweet potato file was 43 MB and TikTok uploads of it failed three times in the browser, while earlier 2.4 to 4.4 MB videos went through, so do not deliver another 40 MB file.

## Where this differs from v5, keep v5
- No round labels (the user removed them). Small counter at the top. Cube count at the bottom, no "=" sign.
- Rounds 1–3 collapse after cutting; in round 4 the cubes fall strip by strip as the front-to-back chops free them.
- Same bundled sounds and mix. No Soundza key in the cloud; if a new sound is truly needed, use the skill's sign-in steps (the user approves a code in their browser). Never print or commit a key.

## Per object, in order
1. Copy the template to `videos/<name>-cuts/` and customise the shape, skin, flesh and text tint per the skill.
   - Grapes: a bunch is one cluster SDF along x (overlapping spheres); a juice burst can be a short, deterministic flesh-coloured droplet effect.
   - Show each interior in `fleshColor`: chilli seeds, lime segments, carrot core ring, banana centre, durian pods.
   - Show each skin in `skinColor`/`skinDetail`: grape bloom, chilli gloss, lime pores, carrot rings, banana, durian spikes.
2. Snapshot and look at the frames. Round 1 must show the inside colour.
3. `sh tools/build-audio.sh`, then `npx hyperframes@0.10.10 check` (0 errors).
4. Render the master with `--workers 1 --sdr -q delivery`.
5. Make the upload file `output/<name>.mp4`: ffmpeg two-pass libx264 at about 3 Mbps, yuv420p, 1080x1920, 30 fps, AAC 48 kHz 128k, `-movflags +faststart`. It must be under 10 MB.
6. Verify it with ffprobe, ebur128 (≈ -14 LUFS) and a frame strip of 23.2–25.5 s.
7. Add the caption to `captions.txt` at the repo root.
8. Commit and push `videos/<name>-cuts/` (source, upload MP4, caption; not the ~40 MB master or `assets/audio/*.wav`) to your branch, so each video is downloadable as it finishes.

At the end, report each file's path, size, length, format and loudness, and say what wasn't checked.
