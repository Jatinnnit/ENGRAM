import base64
import binascii
from io import BytesIO
from threading import Lock

from PIL import Image, ImageOps, UnidentifiedImageError
import numpy as np

MAX_BYTES = 8 * 1024 * 1024
MAX_PIXELS = 16_000_000
MAX_INPUT = 4 * ((MAX_BYTES + 2) // 3) + 23


def decode(data: str) -> Image.Image:
    prefix, _, payload = data.partition(",")
    kind = {"data:image/png;base64": "PNG", "data:image/jpeg;base64": "JPEG"}.get(prefix)
    if not kind or len(data) > MAX_INPUT:
        raise ValueError("Use a PNG or JPEG up to 8 MiB.")
    try:
        raw = base64.b64decode(payload, validate=True)
        if len(raw) > MAX_BYTES:
            raise ValueError("Image exceeds 8 MiB.")
        with Image.open(BytesIO(raw), formats=["PNG", "JPEG"]) as src:
            if (src.format != kind or max(src.size) > 8192 or
                    src.width * src.height > MAX_PIXELS or getattr(src, "is_animated", False)):
                raise ValueError("Use a single PNG or JPEG up to 16 megapixels and 8192 px per side.")
            src.verify()
        with Image.open(BytesIO(raw), formats=["PNG", "JPEG"]) as src:
            image = ImageOps.exif_transpose(src)
            if "A" in image.getbands() or "transparency" in image.info:
                rgba = image.convert("RGBA")
                white = Image.new("RGB", image.size, "white")
                white.paste(rgba, mask=rgba.getchannel("A"))
                return white
            return image.convert("RGB")
    except (UnidentifiedImageError, OSError, binascii.Error, Image.DecompressionBombError, SyntaxError, OverflowError) as exc:
        raise ValueError("Invalid image data.") from exc


def jpeg(image: Image.Image) -> bytes:
    output = BytesIO()
    image.save(output, "JPEG", quality=92)
    if output.tell() > MAX_BYTES:
        raise ValueError("Encoded screenshot exceeds 8 MiB.")
    return output.getvalue()


class Vision:
    def __init__(self):
        self.lock = Lock()
        self.reader = None

    def load(self):
        from rapidocr_onnxruntime import RapidOCR
        self.reader = RapidOCR(intra_op_num_threads=2, inter_op_num_threads=1)

    def extract(self, image: Image.Image) -> str:
        if self.reader is None:
            raise RuntimeError("OCR is unavailable.")
        with self.lock:
            lines, _ = self.reader(np.asarray(image)[:, :, ::-1].copy(), use_cls=False)
        return "\n".join(line[1] for line in lines or [])[:50000]
