"""Versioned, local-only backups of one completed focus session."""
from base64 import b64encode
from io import BufferedIOBase
import json
import logging
from shutil import disk_usage
from tempfile import TemporaryFile, gettempdir
from typing import Annotated, Literal
from zipfile import BadZipFile, ZIP_STORED, ZipFile

from fastapi import HTTPException
from pydantic import Field, ValidationError, field_validator, model_validator

from .focus import MAX_SESSION_BYTES, Review, Start
from .models import Input, Memory
from .search import errors
from .vision import MAX_BYTES, decode


MAX_MANIFEST = 112 * 1024 * 1024
MAX_ARCHIVE = MAX_SESSION_BYTES + MAX_MANIFEST + 1024 * 1024
DISK_RESERVE = 512 * 1024 * 1024
MANIFEST = "manifest.json"
Timestamp = Annotated[int, Field(ge=0, le=8640000000000000)]


class Capture(Input):
    id: str
    time: Timestamp
    ocr: str = Field(max_length=50000)
    ms: int = Field(ge=0, le=8640000000000000)

    @field_validator("id")
    @classmethod
    def canonical_id(cls, value):
        return Memory.check_id(value)

    @property
    def image(self):
        return f"captures/{self.id}.jpg"

    @property
    def thumbnail(self):
        return f"captures/{self.id}-thumb.jpg"


class SessionBackup(Start, Review):
    id: str
    start: Timestamp
    end: Timestamp
    status: Literal["review", "saved"]
    examined: int = Field(ge=0, le=2147483647)
    skipped: int = Field(ge=0, le=2147483647)
    frames: list[Capture] = Field(max_length=360)

    @field_validator("id")
    @classmethod
    def canonical_id(cls, value):
        return Memory.check_id(value)

    @model_validator(mode="after")
    def metadata(self):
        if not self.start <= self.end <= self.start + self.duration * 60000:
            raise ValueError("Invalid session times.")
        if len({frame.id for frame in self.frames}) != len(self.frames):
            raise ValueError("Duplicate capture IDs.")
        if self.skipped + len(self.frames) > self.examined:
            raise ValueError("Invalid capture counts.")
        if any(not self.start <= frame.time <= self.end for frame in self.frames):
            raise ValueError("Capture is outside the session.")
        return self


class Archive(Input):
    format: Literal["engram-focus"]
    version: Literal[1]
    session: SessionBackup


def export_session(focus, key):
    archive_file = TemporaryFile()
    try:
        with focus.lock, ZipFile(archive_file, "w", compression=ZIP_STORED) as archive:
            session = focus.get(key)
            if session["status"] == "active":
                raise HTTPException(409, "Stop the session before exporting it.")
            screenshot_bytes = sum(frame["bytes"] for frame in session["frames"])
            for frame in session["frames"]:
                del frame["bytes"], frame["errors"]
            manifest = Archive(format="engram-focus", version=1, session=SessionBackup(**session))
            payload = manifest.model_dump_json().encode("utf8")
            if len(payload) > MAX_MANIFEST:
                raise HTTPException(413, "Focus backup metadata exceeds the archive limit.")
            if disk_usage(gettempdir()).free < DISK_RESERVE + screenshot_bytes + len(payload) + 1024*1024:
                raise HTTPException(507, "Free temporary disk space before exporting.")
            for frame in session["frames"]:
                for suffix in (".jpg","-thumb.jpg"):
                    filename = frame["id"] + suffix
                    archive.write(focus.dir / filename, f"captures/{filename}")
            archive.writestr(MANIFEST, payload)
        archive_file.seek(0)
        return archive_file
    except Exception:
        archive_file.close()
        raise


def read_manifest(archive):
    members = archive.infolist()
    names = {member.filename for member in members}
    if len(members) > 721 or len(names) != len(members) or MANIFEST not in names:
        raise ValueError("Invalid archive entries.")
    total = 0
    for member in members:
        limit = MAX_MANIFEST if member.filename == MANIFEST else MAX_BYTES
        if (member.compress_type != ZIP_STORED or member.flag_bits & 1 or
                not 0 < member.file_size <= limit or member.compress_size != member.file_size):
            raise ValueError("Invalid archive entry size or encoding.")
        if member.filename != MANIFEST:
            total += member.file_size
    if total > MAX_SESSION_BYTES:
        raise ValueError("Backed-up screenshots exceed the session limit.")
    data = Archive.model_validate_json(archive.read(MANIFEST))
    if names != {MANIFEST, *(name for frame in data.session.frames for name in (frame.image,frame.thumbnail))}:
        raise ValueError("Archive screenshots do not match the manifest.")
    return data.session


def restore_session(focus, archive_file: BufferedIOBase):
    try:
        with ZipFile(archive_file) as archive:
            session = read_manifest(archive)
            return restore(focus, archive, session)
    except (ValidationError, ValueError, BadZipFile, EOFError, NotImplementedError):
        raise HTTPException(422, "Invalid or unsupported Focus Session backup.") from None
    except OSError:
        raise HTTPException(507, "Could not write Focus Session backup data.") from None


def restore(focus, archive, session):
    paths = []
    size = 0
    with focus.lock:
        if focus.db.execute("SELECT 1 FROM sessions WHERE id=?", (session.id,)).fetchone():
            return {"imported": False, "session": focus.get(session.id)}
        if any(focus.db.execute("SELECT 1 FROM captures WHERE id=?", (frame.id,)).fetchone()
               for frame in session.frames):
            raise HTTPException(409, "A capture ID already belongs to another session.")
        try:
            with focus.db:
                focus.db.execute("""INSERT INTO sessions
                    (id,title,note,start,end,duration,interval,next,urls,status,examined,skipped)
                    VALUES(?,?,?,?,?,?,?,?,?,?,?,?)""",
                    (session.id,session.title,session.note,session.start,session.end,session.duration,
                     session.interval,session.next,json.dumps(session.urls),session.status,session.examined,session.skipped))
                for frame in session.frames:
                    raw = archive.read(frame.image)
                    decode_jpeg(raw)
                    thumb = archive.read(frame.thumbnail)
                    thumbnail = decode_jpeg(thumb)
                    if thumbnail.width > 240 or thumbnail.height > 140:
                        raise ValueError("Invalid thumbnail dimensions.")
                    frame_bytes = len(raw) + len(thumb)
                    size += frame_bytes
                    if size > MAX_SESSION_BYTES or disk_usage(focus.dir).free < DISK_RESERVE + frame_bytes:
                        raise HTTPException(507, "Focus storage limit reached.")
                    for name, content in ((f"{frame.id}.jpg",raw),(f"{frame.id}-thumb.jpg",thumb)):
                        path = focus.dir / name
                        with path.open("xb") as output:
                            paths.append(path)
                            output.write(content)
                    record = dict(title="",note="",next="",urls=[],tags=[],ocr=frame.ocr)
                    vectors = focus.store.embed(record) if frame.ocr.strip() else None
                    model = focus.store.encoder.spec.index_key if vectors else None
                    focus.db.execute("INSERT INTO captures VALUES(?,?,?,?,?,?,?,?,?)",
                                     (frame.id,session.id,frame.time,frame.ocr,json.dumps(errors(record)),
                                      frame.ms,frame_bytes,vectors,model))
        except Exception:
            for path in paths:
                try:
                    path.unlink(missing_ok=True)
                except OSError:
                    logging.exception("Could not remove an incomplete backup restore file")
            raise
        return {"imported": True, "session": focus.get(session.id)}


def decode_jpeg(raw):
    # Use the same byte, signature, pixel and dimension checks as normal captures.
    return decode("data:image/jpeg;base64," + b64encode(raw).decode("ascii"))
