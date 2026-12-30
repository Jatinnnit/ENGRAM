"""Local focus captures. Only metadata and OCR text travel in session lists."""
import json
import logging
from pathlib import Path
from shutil import disk_usage
from threading import Condition
from time import time, perf_counter
from typing import Literal
from uuid import UUID, uuid4

import numpy as np
from fastapi import HTTPException, Response
from pydantic import Field, field_validator

from .models import Input, Memory, Picture
from .search import errors, related
from .vision import decode, jpeg

MAX_SESSION_BYTES = 256 * 1024 * 1024


def now():
    return int(time()*1000)


class Start(Input):
    title: str = Field(min_length=1, max_length=200)
    note: str = Field(default="", max_length=4000)
    duration: Literal[5, 15, 30, 60]
    interval: Literal[10, 15, 30]

    @field_validator("title")
    @classmethod
    def title_required(cls, value):
        if not value.strip():
            raise ValueError("Enter a title.")
        return value.strip()


class Frame(Picture):
    time: int = Field(ge=0)


class Review(Input):
    next: str = Field(max_length=10000)
    urls: list[str] = Field(max_length=30)

    @field_validator("urls")
    @classmethod
    def valid_urls(cls, urls):
        return Memory.check_urls(urls)


def similar(previous, current):
    if previous is None:
        return False
    diff = np.abs(current.astype(np.int16) - previous)
    # A small, high-contrast text change can matter even when most pixels agree.
    return diff.mean() < 2 and np.mean(diff > 24) < .003


class Focus:
    def __init__(self, store, vision):
        self.store = store
        self.db = store.db
        self.vision = vision
        self.lock = store.lock
        self.dir = store.images.parent / "focus"
        self.dir.mkdir(exist_ok=True)
        self.db.execute("PRAGMA foreign_keys=ON")
        self.db.executescript("""
            CREATE TABLE IF NOT EXISTS sessions(
                id TEXT PRIMARY KEY, title TEXT, note TEXT, start INTEGER, end INTEGER,
                duration INTEGER, interval INTEGER, next TEXT DEFAULT '', urls TEXT DEFAULT '[]',
                status TEXT DEFAULT 'active', examined INTEGER DEFAULT 0, skipped INTEGER DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS captures(
                id TEXT PRIMARY KEY, session TEXT REFERENCES sessions(id) ON DELETE CASCADE,
                time INTEGER, ocr TEXT, errors TEXT, ms INTEGER, bytes INTEGER,
                vectors BLOB, model TEXT
            );
            CREATE INDEX IF NOT EXISTS captures_session ON captures(session,time);
        """)
        self.previous = {}
        self.processing = set()
        self.idle = Condition(self.lock)
        self.demo_index = None
        with self.db:
            self.db.execute("""UPDATE sessions SET status='review', end=min(start+duration*60000,?)
                               WHERE status='active'""", (now(),))
        referenced = {row[0] for row in self.db.execute("SELECT id FROM captures")}
        for image in self.dir.glob("*.jpg"):
            key = image.stem.removesuffix("-thumb")
            try:
                if str(UUID(key)) == key and key not in referenced:
                    image.unlink(missing_ok=True)
            except ValueError:
                continue
            except OSError:
                logging.exception("Could not remove an unreferenced focus screenshot")

    def expire(self):
        # Call under the store lock and inside a transaction.
        expired = self.db.execute("""UPDATE sessions SET status='review',end=start+duration*60000
                                     WHERE status='active' AND start+duration*60000<=?
                                     RETURNING id""", (now(),))
        for key, in expired:
            self.previous.pop(key, None)

    def start(self, body):
        key = str(uuid4())
        with self.idle:
            with self.db:
                self.expire()
            if self.db.execute("SELECT 1 FROM sessions WHERE status='active'").fetchone():
                raise HTTPException(409, "Stop the active session first.")
            if not self.idle.wait_for(lambda: not self.processing, timeout=30):
                raise HTTPException(503, "Previous capture is still finishing. Try again.")
            with self.db:
                if self.db.execute("SELECT 1 FROM sessions WHERE status='active'").fetchone():
                    raise HTTPException(409, "Stop the active session first.")
                self.db.execute("INSERT INTO sessions(id,title,note,start,duration,interval) VALUES(?,?,?,?,?,?)",
                                (key, body.title, body.note, now(), body.duration, body.interval))
        return self.get(key)

    def get(self, key):
        with self.lock:
            row = self.db.execute("""SELECT id,title,note,start,end,duration,interval,next,urls,status,examined,skipped
                                     FROM sessions WHERE id=?""", (key,)).fetchone()
            if not row:
                raise KeyError(key)
            result = dict(zip("id title note start end duration interval next urls status examined skipped".split(), row))
            result["urls"] = json.loads(result["urls"])
            result["frames"] = [dict(id=f[0], time=f[1], ocr=f[2], errors=json.loads(f[3]), ms=f[4], bytes=f[5])
                                for f in self.db.execute("""SELECT id,time,ocr,errors,ms,bytes FROM captures
                                                         WHERE session=? ORDER BY time,rowid""", (key,))]
            return result

    def list(self):
        with self.lock:
            with self.db:
                self.expire()
            keys = [row[0] for row in self.db.execute("SELECT id FROM sessions ORDER BY start DESC")]
            return [self.get(key) for key in keys]

    def stop(self, key):
        with self.lock, self.db:
            self.db.execute("""UPDATE sessions SET end=min(?,start+duration*60000), status='review'
                               WHERE id=? AND status='active'""", (now(),key))
            self.previous.pop(key,None)
        return self.get(key)

    def capture(self, key, body):
        with self.lock:
            session = self.get(key)
            if session["status"] != "active" or self.processing:
                raise HTTPException(409, "Session stopped or processing another frame.")
            if now() >= session["start"]+session["duration"]*60000:
                self.stop(key)
                raise HTTPException(409, "Session expired.")
            self.processing.add(key)
        try:
            image = decode(body.img)
            reduced = np.asarray(image.convert("L").resize((192,108)))
            with self.lock, self.db:
                self.db.execute("UPDATE sessions SET examined=examined+1 WHERE id=?", (key,))
                if similar(self.previous.get(key), reduced):
                    self.db.execute("UPDATE sessions SET skipped=skipped+1 WHERE id=?", (key,))
                    return self.get(key)
            raw = jpeg(image)
            thumbnail = image.copy()
            thumbnail.thumbnail((240,140))
            thumb = jpeg(thumbnail)
            size = len(raw) + len(thumb)
            if (sum(f["bytes"] for f in session["frames"])+size>MAX_SESSION_BYTES or
                    disk_usage(self.dir).free < 512*1024*1024+size or len(session["frames"])>=360):
                raise HTTPException(507, "Focus storage limit reached.")
            t = perf_counter()
            text = self.vision.extract(image)
            ms = round((perf_counter()-t)*1000)
            record = dict(title="",note="",next="",urls=[],tags=[],ocr=text)
            vectors = self.store.embed(record) if text.strip() else None
            model = self.store.encoder.spec.index_key if vectors else None
            frame_id = str(uuid4())
            with self.lock:
                if now() >= session["start"]+session["duration"]*60000:
                    raise HTTPException(409, "Session expired during processing.")
                if self.get(key)["status"] != "active":
                    raise HTTPException(409, "Session ended during processing.")
                try:
                    with self.db:
                        (self.dir / (frame_id+".jpg")).write_bytes(raw)
                        (self.dir / (frame_id+"-thumb.jpg")).write_bytes(thumb)
                        stamp = max(session["start"],min(body.time,now()))
                        self.db.execute("INSERT INTO captures VALUES(?,?,?,?,?,?,?,?,?)",
                                        (frame_id,key,stamp,text,json.dumps(errors(record)),ms,size,vectors,model))
                except Exception:
                    self.unlink(frame_id)
                    raise
                self.previous[key] = reduced
                return self.get(key)
        except Exception:
            with self.lock:
                if self.db.execute("SELECT 1 FROM sessions WHERE id=?", (key,)).fetchone():
                    self.stop(key)
            raise
        finally:
            with self.idle:
                self.processing.discard(key)
                self.idle.notify_all()

    def unlink(self, key):
        for suffix in (".jpg","-thumb.jpg"):
            (self.dir / (key+suffix)).unlink(missing_ok=True)

    def remove(self, key, frame=None):
        with self.lock:
            session = self.get(key)
            if frame and session["status"] == "active":
                raise HTTPException(409, "Stop before removing captures.")
            targets = [f["id"] for f in session["frames"] if not frame or f["id"]==frame]
            with self.db:
                if frame:
                    self.db.execute("DELETE FROM captures WHERE session=? AND id=?", (key,frame))
                else:
                    self.db.execute("DELETE FROM sessions WHERE id=?", (key,))
                    self.previous.pop(key,None)
            for target in targets:
                self.unlink(target)
            return self.get(key) if frame else self.list()

    def retain(self, key, body):
        with self.lock, self.db:
            if self.get(key)["status"] == "active":
                raise HTTPException(409, "Stop before retaining the session.")
            self.db.execute("UPDATE sessions SET status='saved', next=?,urls=? WHERE id=?",
                            (body.next,json.dumps(body.urls),key))
            return self.get(key)

    def picture(self, key, thumbnail):
        with self.lock:
            if not self.db.execute("SELECT 1 FROM captures WHERE id=?", (key,)).fetchone():
                raise KeyError(key)
            return Response((self.dir / (key+("-thumb.jpg" if thumbnail else ".jpg"))).read_bytes(),
                            media_type="image/jpeg")

    def reindex(self):
        model = self.store.encoder.spec
        with self.lock, self.db:
            for key,text in self.db.execute("SELECT id,ocr FROM captures WHERE model IS NOT ? AND ocr<>''",(model.index_key,)):
                record = dict(title="",note="",next="",urls=[],tags=[],ocr=text)
                self.db.execute("UPDATE captures SET vectors=?,model=? WHERE id=?",
                                (self.store.embed(record),model.index_key,key))
        self.index(True)

    def index(self, demo):
        model = self.store.encoder.spec
        rows = []
        with self.lock:
            if demo:
                if self.demo_index is not None:
                    return self.demo_index
                frames = json.loads((Path(__file__).parents[1]/"src/services/demoFocus.json").read_text(encoding="utf8"))
                for frame in frames:
                    row = dict(id="demo:"+frame["id"],title="",note="",next="",urls=[],tags=[],ocr=frame["ocr"])
                    vec = self.store.embed(row) if frame["ocr"].strip() else None
                    rows.append((row,np.frombuffer(vec,dtype="<f4").reshape(-1,model.dimensions) if vec else None))
                if self.store.encoder.ready:
                    self.demo_index = rows
            else:
                for key, text, data in self.db.execute("""SELECT c.id,c.ocr,CASE WHEN c.model=? THEN c.vectors END
                    FROM captures c JOIN sessions s ON c.session=s.id WHERE s.status='saved'""",(model.index_key,)):
                    if text.strip():
                        row = dict(id=key,title="",note="",next="",urls=[],tags=[],ocr=text)
                        rows.append((row,np.frombuffer(data,dtype="<f4").reshape(-1,model.dimensions) if data else None))
        return rows

    def related(self, key):
        session = self.get(key)
        frames = set(f["id"] for f in session["frames"])
        workspaces = self.store.index(False)
        found = {}
        for target in self.index(False):
            if target[0]["id"] in frames:
                target[0]["urls"] = session["urls"]
                for item in related(target,workspaces,self.store.encoder.spec.related_minimum):
                    found[item["id"]] = item
        return list(found.values())[:3]
