# Pencraft demo videos

Generators for the six demo videos on the website (`public/videos/*.mp4` and
`public/videos/posters/*.jpg`). The videos match the live-assistant workflow:
type in any app, see underlines and the count pill, hover a fix, click Accept.

## Files

- `scenes.json` – narration, scene order, chapters, and poster frame for each video.
- `narrate.py` – creates voiceover audio and word timings with `edge-tts`.
  Audio is written outside the repo (`PENCRAFT_VIDEO_AUDIO`, default
  `/tmp/pencraft-video/audio`) so only final videos live in git.
- `render.cjs` – draws every frame with `@napi-rs/canvas` and encodes
  H.264/AAC MP4s plus JPEG posters with ffmpeg.
- `fonts/` – Manrope, Instrument Serif, and JetBrains Mono (SIL Open Font
  License 1.1), used only for rendering.

## Regenerate

```bash
# 1. voiceover (needs edge-tts; PENCRAFT_VIDEO_AUDIO defaults to /tmp/pencraft-video/audio)
PYTHONPATH=/path/to/edge-tts python3 scripts/videos/narrate.py --force

# 2. video (needs @napi-rs/canvas and ffmpeg-static under /tmp/video-tools/node_modules,
#    or point PENCRAFT_VIDEO_TOOLS at your own node_modules and PENCRAFT_FFMPEG at ffmpeg)
node scripts/videos/render.cjs                    # all videos
node scripts/videos/render.cjs explainer install  # selected videos

# preview a single scene frame without encoding
node scripts/videos/render.cjs --still liveType 3.2
```

`render.cjs` reads `scenes.json`, pulls audio + word timings, and updates the
duration, chapters, and `generatedAt` fields in `public/videos/videos.json`.
