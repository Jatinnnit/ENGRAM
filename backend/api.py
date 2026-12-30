from contextlib import asynccontextmanager
import logging
import os
from pathlib import Path
import secrets
from threading import Thread
from time import perf_counter
from uuid import UUID

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .fixtures import seed
from .models import Batch, Memory, Picture, Query
from .search import Encoder
from .store import Store
from .vision import Vision, decode

ORIGIN = "http://127.0.0.1:8765"
ROOT = Path(os.getenv("ENGRAM_DATA", Path(os.environ["LOCALAPPDATA"]) / "ENGRAM"))


def create_app(root=ROOT, token=None, initialize=True):
    encoder, vision = Encoder(), Vision()
    store = Store(root, encoder)
    if token is None:
        token = secrets.token_hex(32)
        (root / "engine.token").write_text(token, encoding="ascii")

    def start():
        try:
            vision.load()
            seed(store, vision)
        except Exception:
            logging.exception("OCR initialization failed")
        try:
            encoder.load()
            store.reindex()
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

    @app.middleware("http")
    async def guard(request: Request, call_next):
        headers = request.headers
        if (headers.get("host") != "127.0.0.1:8766" or headers.get("origin") != ORIGIN or
                not secrets.compare_digest(headers.get("x-engram-token", ""), token)):
            return JSONResponse({"detail": "Access denied"}, 403)
        if request.method == "POST" and headers.get("content-type") != "application/json":
            return JSONResponse({"detail": "Expected JSON"}, 415)
        if int(headers.get("content-length", 0)) > 32*1024*1024:
            return JSONResponse({"detail": "Request too large"}, 413)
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
        return store.remove()

    @app.post("/search")
    def search(body: Query):
        return store.search(body.query, body.demo)

    @app.get("/related/{key}")
    def recover(key: UUID, demo: bool = False):
        return store.recovery(str(key), demo)

    return app
