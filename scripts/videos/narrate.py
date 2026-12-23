#!/usr/bin/env python3
"""Generate voiceover audio and word timings for the Pencraft videos.

Requires edge-tts (pip install edge-tts). Audio and word boundaries are written
to an external build folder (default /tmp/pencraft-video/audio) so the repo
holds only final video assets and generator code.

Usage:
    PYTHONPATH=/path/to/edge-tts python3 scripts/videos/narrate.py [--force] [video-id ...]
"""
import asyncio
import json
import os
import sys
import time

import edge_tts

ROOT = os.path.dirname(os.path.abspath(__file__))
CFG_PATH = os.path.join(ROOT, "scenes.json")
OUT_DIR = os.environ.get("PENCRAFT_VIDEO_AUDIO", "/tmp/pencraft-video/audio")


async def synth(text: str, voice: str, rate: str, mp3_path: str, json_path: str) -> None:
    last_error = None
    for attempt in range(4):
        try:
            communicate = edge_tts.Communicate(text, voice, rate=rate, boundary="WordBoundary")
            words = []
            chunks = []
            async for chunk in communicate.stream():
                if chunk["type"] == "audio":
                    chunks.append(chunk["data"])
                elif chunk["type"] == "WordBoundary":
                    words.append(
                        {
                            "t": round(chunk["offset"] / 1e7, 4),
                            "d": round(chunk["duration"] / 1e7, 4),
                            "text": chunk["text"],
                        }
                    )
            if not chunks or not words:
                raise RuntimeError("empty audio or word boundaries")
            with open(mp3_path, "wb") as handle:
                for data in chunks:
                    handle.write(data)
            with open(json_path, "w", encoding="utf-8") as handle:
                json.dump({"voice": voice, "rate": rate, "words": words}, handle, ensure_ascii=False)
            return
        except Exception as error:  # network hiccups: retry with backoff
            last_error = error
            await asyncio.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"TTS failed for {mp3_path}: {last_error}")


async def main() -> None:
    force = "--force" in sys.argv
    only = [arg for arg in sys.argv[1:] if not arg.startswith("--")]
    with open(CFG_PATH, encoding="utf-8") as handle:
        cfg = json.load(handle)
    for video in cfg["videos"]:
        if only and video["id"] not in only:
            continue
        folder = os.path.join(OUT_DIR, video["id"])
        os.makedirs(folder, exist_ok=True)
        for scene in video["scenes"]:
            mp3 = os.path.join(folder, scene["id"] + ".mp3")
            meta = os.path.join(folder, scene["id"] + ".json")
            if force or not os.path.exists(mp3) or not os.path.exists(meta):
                await synth(
                    scene["narration"],
                    video.get("voice", cfg["voice"]),
                    video.get("rate", cfg["rate"]),
                    mp3,
                    meta,
                )
                print(f"synth {video['id']}/{scene['id']}", flush=True)
                time.sleep(0.25)
            else:
                print(f"cached {video['id']}/{scene['id']}", flush=True)


if __name__ == "__main__":
    asyncio.run(main())
