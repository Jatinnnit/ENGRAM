"""Generate only the synthetic replay assets. Run with python -m backend.demo."""
import json
from pathlib import Path
from time import perf_counter
from PIL import Image, ImageDraw, ImageFont

from .vision import Vision, jpeg
from .search import errors

SCREENS = [
    ("Authentication documentation", "Sign-in flow", "Send the session cookie with the callback request."),
    ("Network inspector", "GET /auth/callback", "HTTP 401 Unauthorized"),
    ("Cookie configuration", "Set-Cookie: session; Path=/; Secure", "Current policy: SameSite=Strict"),
    ("SameSite settings", "SameSite=Lax and SameSite=Strict", "Check the cross-site redirect and request method."),
    ("Debugging notes", "Next action", "Inspect the cookie on the callback in DevTools.")
]
OUT = Path(__file__).resolve().parents[1] / "public" / "demo"


def screen(i, lines):
    image = Image.new("RGB", (1100, 530), "#191919")
    draw = ImageDraw.Draw(image)
    def text(x, y, value, size, color="#F2F0EB"):
        font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", size)
        draw.text((x, y), value, font=font, fill=color)
    draw.rectangle((0, 0, 1100, 70), fill="#292929")
    for j, color in enumerate(("#ff6835", "#a6a5a1", "#666666")):
        draw.ellipse((25+j*24, 28, 39+j*24, 42), fill=color)
    text(130, 19, "Developer workspace", 28)
    text(835, 20, "Synthetic demo", 26, "#ff926b")
    draw.rounded_rectangle((42, 112, 1058, 480), radius=18, fill="#fafafa")
    text(84, 150, lines[0], 42, "#171717")
    draw.line((84, 230, 1010, 230), fill="#d5d5d5", width=2)
    text(84, 274, lines[1], 35, "#333333")
    text(84, 368, lines[2], 32, "#a53610" if i == 1 else "#323232")
    return image


def generate():
    OUT.mkdir(parents=True, exist_ok=True)
    vision = Vision()
    vision.load()
    frames = []
    for i, lines in enumerate(SCREENS):
        image = screen(i, lines)
        raw = jpeg(image)
        (OUT / f"{i}.jpg").write_bytes(raw)
        image.thumbnail((240, 140))
        (OUT / f"{i}-thumb.jpg").write_bytes(jpeg(image))
        start = perf_counter()
        text = vision.extract(screen(i, lines))
        ms = round((perf_counter()-start)*1000)
        print(i, ms, text)
        record = dict(ocr=text, title="", note="", next="", urls=[], tags=[])
        frames.append(dict(id=str(i), offset=i*15000, ocr=text, errors=errors(record),
                           bytes=len(raw), ms=ms))
    metadata = OUT.parents[1] / "src/services/demoFocus.json"
    metadata.parent.mkdir(exist_ok=True)
    metadata.write_text(json.dumps(frames, indent=2), encoding="utf-8")


if __name__ == "__main__":
    generate()
