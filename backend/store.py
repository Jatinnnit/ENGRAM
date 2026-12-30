import base64
import json
import sqlite3
from pathlib import Path
from threading import RLock
from uuid import uuid4

import numpy as np

from .search import chunks, errors, rank, related
from .vision import decode, jpeg


class Store:
    def __init__(self, root: Path, encoder):
        self.encoder = encoder
        self.images = root / "screenshots"
        self.images.mkdir(parents=True, exist_ok=True)
        self.lock = RLock()
        self.db = sqlite3.connect(root / "memory.sqlite3", check_same_thread=False)
        self.db.execute("PRAGMA secure_delete=ON")
        self.db.execute("""CREATE TABLE IF NOT EXISTS memories(
            id TEXT PRIMARY KEY, demo INTEGER NOT NULL, time INTEGER NOT NULL,
            content TEXT NOT NULL, screenshot TEXT, vectors BLOB)""")

    def save(self, items, demo=False, replace=False):
        created, old = [], []
        with self.lock:
            try:
                with self.db:
                    for item in items:
                        key = item.id or str(uuid4())
                        entry = self.db.execute("SELECT demo,screenshot FROM memories WHERE id=?", (key,)).fetchone()
                        if entry:
                            if entry[0] or demo:
                                raise ValueError("Demo records are read-only.")
                            if not replace:
                                continue
                            if entry[1]:
                                old.append(entry[1])
                        elif replace:
                            raise KeyError(key)
                        row = item.model_dump(exclude={"img"})
                        row["id"] = key
                        name = None
                        if item.img:
                            raw = jpeg(decode(item.img))
                            name = str(uuid4()) + ".jpg"
                            created.append(name)
                            (self.images / name).write_bytes(raw)
                        vectors = self.embed(row)
                        self.db.execute("INSERT OR REPLACE INTO memories VALUES(?,?,?,?,?,?)",
                                        (key, demo, item.time, json.dumps(row), name, vectors))
            except Exception:
                self.unlink(created)
                raise
            self.unlink(old)
            return self.list(demo)

    def embed(self, row):
        if self.encoder.model is None:
            return None
        return self.encoder.encode([text for _, text in chunks(row)]).tobytes()

    def reindex(self):
        with self.lock, self.db:
            for key, content in self.db.execute("SELECT id,content FROM memories WHERE vectors IS NULL"):
                self.db.execute("UPDATE memories SET vectors=? WHERE id=?", (self.embed(json.loads(content)), key))

    def unlink(self, names):
        for name in names:
            (self.images / name).unlink(missing_ok=True)

    def remove(self, key=None):
        with self.lock:
            where = "demo=0" + (" AND id=?" if key else "")
            params = (key,) if key else ()
            with self.db:
                names = [r[0] for r in self.db.execute("SELECT screenshot FROM memories WHERE "+where, params) if r[0]]
                self.db.execute("DELETE FROM memories WHERE "+where, params)
            self.unlink(names)
            return self.list(False)

    def list(self, demo=False):
        with self.lock:
            rows = []
            for content, name, indexed in self.db.execute(
                    "SELECT content,screenshot,vectors IS NOT NULL FROM memories WHERE demo=? ORDER BY time DESC", (demo,)):
                row = json.loads(content)
                row["status"] = "indexed" if indexed else "keyword"
                row["errors"] = errors(row)
                if name:
                    row["img"] = "data:image/jpeg;base64," + base64.b64encode((self.images/name).read_bytes()).decode()
                rows.append(row)
            return rows

    def index(self, demo):
        with self.lock:
            rows = []
            for content, raw in self.db.execute("SELECT content,vectors FROM memories WHERE demo=?", (demo,)):
                row = json.loads(content)
                matrix = np.frombuffer(raw, dtype="<f4").reshape(-1, 384) if raw else None
                rows.append((row, matrix))
            return rows

    def search(self, query, demo=False):
        return rank(query, self.index(demo), self.encoder)

    def recovery(self, key, demo):
        rows = self.index(demo)
        for item in rows:
            if item[0]["id"] == key:
                return related(item, rows)
        raise KeyError(key)
