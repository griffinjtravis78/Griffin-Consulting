#!/usr/bin/env python3
"""Build the Griffin Academy video opener (media/intro.mp4): the griffin emblem flies across the
screen with wing beats, lands center, a lion roars, and the Academy name and motto appear.

Sounds are synthesized placeholders. To use real effects, put files at media/sfx/wings.mp3 and
media/sfx/roar.mp3 (for example from ElevenLabs Sound Effects) and run this again.
Usage: python3 tools/intro.py
"""
import os, subprocess, tempfile
from pathlib import Path

import numpy as np
import soundfile as sf
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy.signal import butter, sosfilt

ROOT = Path(__file__).resolve().parent.parent
FONTS = Path(os.environ.get("MONTSERRAT_DIR", "/home/claude/build/node_modules/@expo-google-fonts/montserrat"))
EMBLEM_SRC = ROOT.parent / "logo.jpeg"          # the Griffin Consulting logo in the website repo
W, H, FPS, DUR = 1280, 720, 25, 5.6
SR = 24000
FLY_END, LAND_END, ROAR_AT = 2.5, 3.0, 2.85
BG = (14, 14, 14)


def font(weight, size):
    return ImageFont.truetype(str(FONTS / weight / f"Montserrat_{weight}.ttf"), size)


def emblem_rgba():
    im = Image.open(EMBLEM_SRC).convert("RGB")
    s = im.size[0] / 2576
    im = im.crop(tuple(int(v * s) for v in (415, 310, 1075, 1045)))
    a = np.asarray(im).astype(np.float32)
    lum = a @ np.array([0.299, 0.587, 0.114])
    alpha = np.clip((lum - 30) / 35, 0, 1) * 255         # dark background drops out
    rgba = np.dstack([a, alpha]).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


def flap(img, phase, strength):
    """Wing beat: the upper body squashes and stretches, the whole bird tilts slightly."""
    w, h = img.size
    k = 1 - strength * (0.5 + 0.5 * np.sin(phase))      # 1 -> (1 - strength)
    top = img.crop((0, 0, w, int(h * 0.55))).resize((w, max(1, int(h * 0.55 * k))))
    bottom = img.crop((0, int(h * 0.55), w, h))
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    y0 = int(h * 0.55) - top.size[1]
    out.alpha_composite(top, (0, y0))
    out.alpha_composite(bottom, (0, int(h * 0.55)))
    return out.rotate(4 * np.sin(phase + 1.2), resample=Image.BICUBIC, expand=False)


def ease(t):
    return 1 - (1 - t) ** 3


def frames(tmp):
    base = emblem_rgba()
    names = [font("800ExtraBold", 64), font("600SemiBold", 18), font("600SemiBold", 20)]
    particles = []
    rng = np.random.default_rng(7)
    n = int(DUR * FPS)
    for i in range(n):
        t = i / FPS
        frame = Image.new("RGBA", (W, H), BG + (255,))
        # soft vignette
        glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        gd = ImageDraw.Draw(glow)
        if t < FLY_END:
            p = ease(t / FLY_END)
            x = -260 + p * (W / 2 + 260)
            y = H * 0.62 - np.sin(p * np.pi) * 170 + 10 * np.sin(t * 9)
            size, strength, phase = 200 + 60 * p, 0.32, t * 2 * np.pi * 4.2
        elif t < LAND_END:
            p = (t - FLY_END) / (LAND_END - FLY_END)
            x, y = W / 2, H * 0.62 - (H * 0.62 - H * 0.36) * ease(p)
            size, strength, phase = 260 + 40 * ease(p), 0.32 * (1 - p), t * 2 * np.pi * 3
        else:
            x, y, size, strength, phase = W / 2, H * 0.36, 300, 0.0, 0.0
        bird = flap(base.resize((int(size * 0.9), int(size))), phase, strength)
        # gold trail while flying
        if t < LAND_END:
            for _ in range(3):
                particles.append([x + rng.normal(0, 18), y + rng.normal(0, 18), rng.uniform(1.5, 4), 1.0])
        for pt in particles:
            pt[3] -= 0.045
        particles = [pt for pt in particles if pt[3] > 0]
        for px, py, r, life in particles:
            gd.ellipse([px - r, py - r, px + r, py + r], fill=(212, 175, 55, int(200 * life)))
        # landing burst
        if LAND_END - 0.15 < t < LAND_END + 0.9:
            q = (t - (LAND_END - 0.15)) / 1.05
            rad = 140 + 260 * q
            gd.ellipse([W / 2 - rad, H * 0.36 - rad, W / 2 + rad, H * 0.36 + rad], outline=(212, 175, 55, int(160 * (1 - q))), width=4)
        frame.alpha_composite(glow.filter(ImageFilter.GaussianBlur(1.2)))
        frame.alpha_composite(bird, (int(x - bird.size[0] / 2), int(y - bird.size[1] / 2)))
        # titles
        if t > LAND_END:
            a = min(1, (t - LAND_END) / 0.6)
            d = ImageDraw.Draw(frame)
            lines = [("GRIFFIN ACADEMY", names[0], (212, 175, 55), 452), ("BY GRIFFIN CONSULTING", names[1], (243, 229, 171), 548),
                     ("EAGLE VISION.  LION RESOLVE.", names[2], (197, 160, 89), 590)]
            for k, (txt, f, col, yy) in enumerate(lines):
                ak = max(0, min(1, a * 1.6 - k * 0.3))
                tw = d.textlength(txt, font=f)
                d.text(((W - tw) / 2, yy + (1 - ak) * 12), txt, font=f, fill=col + (int(255 * ak),))
            if a > 0.3:
                d.rectangle([W / 2 - 240, 534, W / 2 + 240, 535], fill=(154, 115, 44, int(255 * min(1, (a - 0.3) * 2))))
        # fade out to black at the end
        if t > DUR - 0.4:
            frame.alpha_composite(Image.new("RGBA", (W, H), (0, 0, 0, int(255 * (t - (DUR - 0.4)) / 0.4))))
        frame.convert("RGB").save(tmp / f"f{i:04d}.png")


def bandpass(x, lo, hi):
    return sosfilt(butter(4, [lo, hi], btype="band", fs=SR, output="sos"), x)


def wings_audio(n):
    rng = np.random.default_rng(3)
    out = np.zeros(n)
    t = 0.12
    while t < LAND_END:
        rate = 4.2 if t < FLY_END else 3.0
        i = int(t * SR)
        L = int(0.32 * SR)
        env = np.exp(-np.linspace(0, 6, L)) * (1 - np.exp(-np.linspace(0, 60, L)))
        whoosh = bandpass(rng.normal(0, 1, L), 180, 1400) * env
        thump = np.sin(2 * np.pi * 70 * np.arange(L) / SR) * np.exp(-np.linspace(0, 14, L))
        seg = 0.55 * whoosh + 0.45 * thump
        gain = 0.35 + 0.65 * min(1, t / 1.2)
        out[i:i + L] += seg[: max(0, min(L, n - i))] * gain
        t += 1 / rate
    return out / (np.abs(out).max() + 1e-9) * 0.55


def roar_audio(n):
    rng = np.random.default_rng(11)
    L = int(2.4 * SR)
    tt = np.arange(L) / SR
    f0 = 95 * np.exp(-tt * 0.35) + 6 * rng.standard_normal(L).cumsum() / np.sqrt(np.arange(1, L + 1)) * 0.2
    phase = 2 * np.pi * np.cumsum(f0) / SR
    src = sum(np.sin(k * phase) / k for k in range(1, 30)) + 0.6 * rng.normal(0, 1, L)
    src *= 1 + 0.35 * np.sin(2 * np.pi * 23 * tt)                          # growl flutter
    formants = bandpass(src, 250, 700) * 1.0 + bandpass(src, 800, 1500) * 0.6 + bandpass(src, 60, 220) * 0.9
    env = np.clip(tt / 0.25, 0, 1) * np.exp(-np.clip(tt - 0.9, 0, None) * 2.2)
    roar = np.tanh(2.2 * formants / (np.abs(formants).max() + 1e-9)) * env
    out = np.zeros(n)
    i = int(ROAR_AT * SR)
    out[i:i + L] = roar[: n - i]
    return out / (np.abs(out).max() + 1e-9) * 0.9


def load_sfx(path, n, at):
    data, sr = sf.read(path, always_2d=True)
    mono = data.mean(axis=1)
    if sr != SR:
        mono = np.interp(np.arange(0, len(mono), sr / SR), np.arange(len(mono)), mono)
    out = np.zeros(n)
    i = int(at * SR)
    out[i:i + len(mono)] = mono[: n - i]
    return out


def main():
    media = ROOT / "media"
    sfx = media / "sfx"
    n = int(DUR * SR)
    wings = load_sfx(sfx / "wings.mp3", n, 0.1) if (sfx / "wings.mp3").exists() else wings_audio(n)
    roar = load_sfx(sfx / "roar.mp3", n, ROAR_AT) if (sfx / "roar.mp3").exists() else roar_audio(n)
    mix = wings + roar
    mix[int((DUR - 0.4) * SR):] *= np.linspace(1, 0, n - int((DUR - 0.4) * SR))
    mix = mix / (np.abs(mix).max() + 1e-9) * 0.45   # sits just above the narration level
    with tempfile.TemporaryDirectory() as d:
        tmp = Path(d)
        frames(tmp)
        sf.write(tmp / "a.wav", mix, SR)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", str(tmp / "f%04d.png"), "-i", str(tmp / "a.wav"),
                        "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-r", str(FPS),
                        "-c:a", "aac", "-b:a", "96k", "-ar", str(SR), "-ac", "1", "-shortest", "-movflags", "+faststart",
                        str(media / "intro.mp4")], check=True)
    print("made media/intro.mp4")


if __name__ == "__main__":
    main()
