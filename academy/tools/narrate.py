#!/usr/bin/env python3
"""Make interim narrated lesson videos: the instructor's photo on a branded slide plus a
synthetic male voice reading the lesson, with WebVTT captions timed to the audio.

Output: media/<COURSE>-<n>.mp4 and media/<COURSE>-<n>.vtt (served by GitHub Pages).
The lesson text in the database stays as the transcript under the video.

Needs: pip install kokoro-onnx soundfile pillow; ffmpeg; the Kokoro model files
(kokoro-v1.0.onnx, voices-v1.0.bin) and Montserrat TTFs. Paths are set with env vars below.
Usage: python3 tools/narrate.py [COURSE_NUMBER ...]
"""
import os, re, subprocess, sys, tempfile
from pathlib import Path

import numpy as np
import soundfile as sf
from PIL import Image, ImageDraw, ImageFont, ImageOps

sys.path.insert(0, str(Path(__file__).parent))
from build_courses import parse, reading  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
MODEL = os.environ.get("KOKORO_MODEL", "/home/claude/tts/kokoro.onnx")
VOICES = os.environ.get("KOKORO_VOICES", "/home/claude/tts/voices.bin")
FONTS = Path(os.environ.get("MONTSERRAT_DIR", "/home/claude/build/node_modules/@expo-google-fonts/montserrat"))
PHOTO = ROOT / "assets/img/travis-griffin.jpg"
VOICE = os.environ.get("NARRATOR_VOICE", "am_liam")   # chosen by Travis, Dec 2026


def font(weight, size):
    return ImageFont.truetype(str(FONTS / weight / f"Montserrat_{weight}.ttf"), size)


def spoken(body):
    """Lesson markdown -> list of sentences to speak (and caption)."""
    out = []
    for line in body.splitlines():
        line = line.strip()
        if not line:
            continue
        line = re.sub(r"^(## |- |> )", "", line).replace("**", "")
        line = line.replace("…", "...").replace("–", "-")
        if not re.search(r"[.!?:\"”]$", line):
            line += "."
        out += [s.strip() for s in re.split(r"(?<=[.!?])\s+(?=[A-Z\"“])", line) if s.strip()]
    return out


def slide(course, lesson_no, title, path):
    W, H = 1280, 720
    img = Image.new("RGB", (W, H), "#0E0E0E")
    d = ImageDraw.Draw(img)
    for y in range(H):  # soft vignette toward the center-left
        shade = int(27 - 13 * (y / H))
        d.line([(0, y), (W, y)], fill=(shade, shade, shade))
    photo = ImageOps.fit(Image.open(PHOTO).convert("RGB"), (460, 560), centering=(0.5, 0.3))
    img.paste(photo, (80, 80))
    d.rectangle([76, 76, 544, 644], outline="#C5A059", width=4)
    emblem = Image.open(ROOT / "assets/img/emblem.jpg").convert("RGB").resize((86, 96))
    img.paste(emblem, (610, 84))
    d.text((712, 100), "GRIFFIN ACADEMY", font=font("800ExtraBold", 30), fill="#D4AF37")
    d.text((712, 142), "BY GRIFFIN CONSULTING", font=font("600SemiBold", 14), fill="#F3E5AB")
    d.text((610, 230), f"{course['course_number']}  ·  LESSON {lesson_no}", font=font("600SemiBold", 18), fill="#C5A059")
    # wrap the lesson title
    f, words, lines, cur = font("800ExtraBold", 46), title.split(), [], ""
    for w in words:
        test = (cur + " " + w).strip()
        if d.textlength(test, font=f) > 600 and cur:
            lines.append(cur); cur = w
        else:
            cur = test
    lines.append(cur)
    y = 268
    for ln in lines:
        d.text((610, y), ln, font=f, fill="#F3E5AB"); y += 58
    d.rectangle([610, y + 18, 1190, y + 20], fill="#9A732C")
    d.text((610, y + 38), course["title"], font=font("400Regular", 20), fill="#E8E1CB")
    d.text((610, 600), "with Travis J Griffin", font=font("600SemiBold", 22), fill="#E6C97A")
    d.text((610, 632), "Principal Owner, Griffin Consulting", font=font("400Regular", 16), fill="#CFC4A6")
    img.save(path, quality=92)


def ts(t):
    h, rem = divmod(t, 3600)
    m, s = divmod(rem, 60)
    return f"{int(h):02d}:{int(m):02d}:{s:06.3f}"


INTRO_SECONDS = 5.6   # media/intro.mp4 is prepended to every lesson; captions start after it


def narrate(kokoro, sentences, wav_path, vtt_path):
    sr, chunks, cues, t = 24000, [], [], 0.6 + INTRO_SECONDS
    chunks.append(np.zeros(int(sr * 0.6), dtype=np.float32))
    for s in sentences:
        audio, sr = kokoro.create(s, voice=VOICE, speed=1.0, lang="en-us")
        dur = len(audio) / sr
        cues.append((t, t + dur, s))
        pause = 0.45
        chunks += [audio.astype(np.float32), np.zeros(int(sr * pause), dtype=np.float32)]
        t += dur + pause
    sf.write(wav_path, np.concatenate(chunks), sr)   # body audio; the intro supplies the first INTRO_SECONDS
    with open(vtt_path, "w", encoding="utf-8") as f:
        f.write("WEBVTT\n\n")
        for i, (a, b, text) in enumerate(cues, 1):
            f.write(f"{i}\n{ts(a)} --> {ts(b)}\n{text}\n\n")


def main(only):
    from kokoro_onnx import Kokoro
    kokoro = Kokoro(MODEL, VOICES)
    media = ROOT / "media"
    media.mkdir(exist_ok=True)
    for md in sorted((ROOT / "content").glob("*/*.md")):
        course, lessons = parse(md)
        lessons = reading(lessons)
        if only and course["course_number"] not in only:
            continue
        for n, lesson in enumerate(lessons, 1):
            stem = media / f"{course['course_number']}-{n}"
            if stem.with_suffix(".mp4").exists():
                print("skip", stem.name); continue
            with tempfile.TemporaryDirectory() as tmp:
                png, wav, body = Path(tmp) / "slide.jpg", Path(tmp) / "voice.wav", Path(tmp) / "body.mp4"
                slide(course, n, lesson["title"], png)
                narrate(kokoro, [f"Lesson {n}. {lesson['title']}."] + spoken(lesson["body"]), wav, stem.with_suffix(".vtt"))
                subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-loop", "1", "-framerate", "25", "-i", str(png), "-i", str(wav),
                                "-c:v", "libx264", "-preset", "veryfast", "-tune", "stillimage", "-crf", "28", "-pix_fmt", "yuv420p", "-r", "25",
                                "-c:a", "aac", "-b:a", "96k", "-ar", "24000", "-ac", "1", "-shortest", str(body)], check=True)
                # prepend the opener (logo flight, wings, roar)
                (Path(tmp) / "list.txt").write_text(f"file '{media / 'intro.mp4'}'\nfile '{body}'\n")
                subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(Path(tmp) / "list.txt"),
                                "-c", "copy", "-movflags", "+faststart", str(stem.with_suffix(".mp4"))], check=True)
            print("made", stem.name, flush=True)


if __name__ == "__main__":
    main(set(sys.argv[1:]))
