from contextlib import asynccontextmanager
import logging
import os
from pathlib import Path
import secrets
from shutil import disk_usage
from tempfile import TemporaryFile, gettempdir
from threading import Thread
from time import perf_counter
from uuid import UUID

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from starlette.background import BackgroundTask
from starlette.concurrency import run_in_threadpool

from .fixtures import seed
from .models import Batch, Memory, Picture, Query
from .embeddings import Encoder
from .store import Store
from .vision import Vision, decode
from .focus import Focus, Start, Frame, Review
from .portable import DISK_RESERVE, MAX_ARCHIVE, export_session, restore_session
from .search import rank

ORIGIN = "http://127.0.0.1:8765"
ROOT = Path(os.getenv("ENGRAM_DATA") or Path(os.getenv("LOCALAPPDATA") or Path.home() / ".local/share") / "ENGRAM")
PUBLIC = Path(__file__).resolve().parents[1] / "public"


def create_app(root=ROOT, token=None, initialize=True):
    requested_root = Path(os.path.abspath(root))
    root = requested_root.resolve()
    if requested_root.is_relative_to(PUBLIC) or root.is_relative_to(PUBLIC.resolve()):
        raise ValueError("ENGRAM_DATA cannot be inside the public assets folder.")
    encoder, vision = Encoder(os.getenv("ENGRAM_EMBEDDINGS", "minilm")), Vision()
    store = Store(root, encoder)
    focus = Focus(store, vision)
    if token is None:
        path = root / "engine.token"
        token = secrets.token_hex(32)
        try:
            with path.open("x", encoding="ascii") as file:
                file.write(token)
        except FileExistsError:
            token = path.read_text(encoding="ascii").strip()
        if len(token) != 64 or any(c not in "0123456789abcdef" for c in token):
            raise ValueError("Invalid local engine token file.")
    token_bytes = token.encode("ascii")

    def start():
        try:
            vision.load()
            seed(store, vision)
        except Exception:
            logging.exception("OCR initialization failed")
        try:
            encoder.load()
            store.reindex()
            focus.reindex()
        except Exception:
            encoder.model = None
            encoder.status = "unavailable"
            logging.exception("Semantic model unavailable")

    @asynccontextmanager
    async def lifespan(_):
        if initialize:
            Thread(target=start, daemon=True).start()
        yield

    app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    app.state.store = store
    app.state.encoder = encoder
    app.state.vision = vision
    app.state.focus = focus

    @app.middleware("http")
    async def guard(request: Request, call_next):
        headers = request.headers
        if (headers.get("host") != "127.0.0.1:8766" or headers.get("origin") != ORIGIN or
                not secrets.compare_digest(headers.get("x-engram-token", "").encode("latin1"), token_bytes)):
            return JSONResponse({"detail": "Access denied"}, 403)
        backup = request.method == "POST" and request.url.path == "/focus/backup"
        content_type = "application/zip" if backup else "application/json"
        if request.method == "POST" and headers.get("content-type") != content_type:
            return JSONResponse({"detail": f"Expected {content_type}"}, 415)
        length = int(headers.get("content-length", 0))
        if length > (MAX_ARCHIVE if backup else 32*1024*1024):
            return JSONResponse({"detail": "Request too large"}, 413)
        if backup and length <= 0:
            return JSONResponse({"detail": "An archive file is required"}, 411)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        return response

    app.add_middleware(CORSMiddleware, allow_origins=[ORIGIN], allow_methods=["GET","POST","DELETE"],
                       allow_headers=["Content-Type","X-Engram-Token"])

    @app.exception_handler(RequestValidationError)
    async def invalid(_, exc):
        return JSONResponse({"detail": "Invalid memory, image or query."}, 422)

    @app.exception_handler(ValueError)
    async def bad_value(_, exc):
        return JSONResponse({"detail": str(exc)}, 422)

    @app.exception_handler(KeyError)
    async def missing(_, exc):
        return JSONResponse({"detail": "Workspace unavailable."}, 404)

    @app.get("/health")
    def health():
        return {"ocr": vision.reader is not None, "semantic": encoder.status}

    @app.get("/memories")
    def memories():
        return {"rows": store.list(), "demo": store.list(True)}

    @app.post("/ocr")
    def ocr(body: Picture):
        image = decode(body.img)
        if not vision.reader:
            raise HTTPException(503, "OCR is still loading or unavailable.")
        start = perf_counter()
        text = vision.extract(image)
        return {"text": text, "ms": round((perf_counter()-start)*1000)}

    @app.post("/memories")
    def save(body: Memory):
        return store.save([body], replace=body.id is not None)

    @app.post("/import")
    def import_rows(body: Batch):
        return store.save(body.rows)

    @app.delete("/memories/{key}")
    def delete(key: UUID):
        return store.remove(str(key))

    @app.delete("/memories")
    def clear():
        with store.lock:
            for session in focus.list():
                focus.remove(session["id"])
            return store.remove()

    @app.post("/search")
    def search(body: Query):
        return store.search(body.query, body.demo)

    @app.get("/related/{key}")
    def recover(key: UUID, demo: bool = False):
        return store.recovery(str(key), demo)

    @app.get("/focus")
    def sessions():
        return focus.list()

    @app.post("/focus")
    def start_session(body: Start):
        if not vision.reader:
            raise HTTPException(503, "OCR is unavailable.")
        return focus.start(body)

    @app.get("/focus/{key}/backup")
    def download_backup(key: UUID):
        try:
            archive = export_session(focus, str(key))
        except OSError:
            raise HTTPException(507, "Could not read screenshots or write the Focus Session backup.") from None
        return StreamingResponse(iter(lambda: archive.read(1024*1024), b""), media_type="application/zip",
                                 background=BackgroundTask(archive.close))

    @app.post("/focus/backup")
    async def upload_backup(request: Request):
        length = int(request.headers["content-length"])
        if disk_usage(gettempdir()).free < DISK_RESERVE + length:
            raise HTTPException(507, "Free temporary disk space before importing.")
        with TemporaryFile() as archive:
            received = 0
            async for chunk in request.stream():
                received += len(chunk)
                if received > length:
                    raise HTTPException(413, "Archive exceeds its declared size.")
                await run_in_threadpool(archive.write, chunk)
            if received != length:
                raise HTTPException(422, "Incomplete backup upload.")
            archive.seek(0)
            return await run_in_threadpool(restore_session, focus, archive)

    @app.post("/focus/{key}/frame")
    def capture(key: UUID, body: Frame):
        return focus.capture(str(key),body)

    @app.post("/focus/{key}/stop")
    def stop(key: UUID):
        return focus.stop(str(key))

    @app.post("/focus/{key}/retain")
    def retain(key: UUID, body: Review):
        return focus.retain(str(key),body)

    @app.delete("/focus/{key}")
    def discard(key: UUID):
        return focus.remove(str(key))

    @app.delete("/focus/{key}/{frame}")
    def remove_frame(key: UUID, frame: UUID):
        return focus.remove(str(key),str(frame))

    @app.get("/capture/{key}")
    def picture(key: UUID, thumb: bool = False):
        return focus.picture(str(key),thumb)

    @app.get("/focus/{key}/related")
    def related_workspaces(key: UUID):
        return focus.related(str(key))

    @app.post("/recall")
    def recall(body: Query):
        return rank(body.query,store.index(body.demo)+focus.index(body.demo),encoder)

    return app
