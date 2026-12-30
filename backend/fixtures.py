"""Synthetic screens for local OCR and retrieval demonstrations."""
from io import BytesIO
from pathlib import Path
from time import time
from uuid import NAMESPACE_URL, uuid5
import base64
import json

from PIL import Image, ImageDraw, ImageFont
from .models import Memory

SCREENS = [
    ("Authentication failure", "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/401",
     ["Sign in to the developer portal", "HTTP 401 Unauthorized", "Login failed. Session cookie missing."]),
    ("Python dependency", "https://docs.python.org/3/library/exceptions.html",
     ["Python traceback (most recent call last):", "import pandas", "ModuleNotFoundError: No module named pandas"]),
    ("Database connection", "https://www.postgresql.org/docs/current/runtime-config-connection.html",
     ["PostgreSQL connection failed", "Connection refused on localhost:5432", "Could not connect to the database server."]),
    ("React rendering", "https://react.dev/reference/react/Component",
     ["React rendering error", "TypeError: Cannot read properties of undefined", "at ProductList.render"]),
    ("Classification evaluation", "https://scikit-learn.org/stable/modules/model_evaluation.html",
     ["Machine learning classifier evaluation", "Confusion matrix", "True positives: 86   False positives: 14", "Recall: 0.91   Precision: 0.86"])
]


def picture(lines):
    image = Image.new("RGB", (1160, 340), "#fafafa")
    draw = ImageDraw.Draw(image)
    path = Path("C:/Windows/Fonts/arial.ttf")
    font = ImageFont.truetype(str(path), 40) if path.exists() else ImageFont.load_default(size=40)
    for i, line in enumerate(lines):
        draw.text((38, 35+i*68), line, fill="#161616", font=font)
    stream = BytesIO()
    image.save(stream, "PNG")
    return "data:image/png;base64," + base64.b64encode(stream.getvalue()).decode()


def seed(store, vision):
    from .vision import decode
    if store.index(True):
        return
    for i, (title, url, lines) in enumerate(SCREENS):
        img = picture(lines)
        text = vision.extract(decode(img))
        store.save([Memory(id=str(uuid5(NAMESPACE_URL,url)), title=title, time=int(time()*1000)-i*3600000,
                           img=img, ocr=text, urls=[url])], demo=True)


def export_demo():
    """Generate only public synthetic assets. Run with python -m backend.fixtures."""
    from .search import errors
    from .vision import Vision, decode, jpeg

    project = Path(__file__).resolve().parents[1]
    assets = project / "public" / "demo"
    assets.mkdir(parents=True, exist_ok=True)
    vision = Vision()
    vision.load()
    rows = []
    for i, (title, url, lines) in enumerate(SCREENS):
        image = decode(picture(lines))
        name = f"workspace-{i}.jpg"
        (assets / name).write_bytes(jpeg(image))
        row = dict(id=str(uuid5(NAMESPACE_URL,url)), title=title, urls=[url],
                   ocr=vision.extract(image), note="", next="", tags=[])
        rows.append(dict(row, errors=errors(row), asset=name))
    (project / "src/services/demoWorkspaces.json").write_text(
        json.dumps(rows, indent=2, ensure_ascii=False) + "\n", encoding="utf8")


if __name__ == "__main__":
    export_demo()
