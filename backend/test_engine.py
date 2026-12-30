from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter
import unittest

from fastapi.testclient import TestClient
from .api import create_app, ORIGIN
from .fixtures import SCREENS, picture, seed
from .embeddings import Encoder
from .store import Store
from .vision import Vision

QUERIES = [
    ("Where was I having trouble signing in?", 0),
    ("Find the issue with connecting to my database.", 2),
    ("Where was Python unable to find a package?", 1),
    ("Show me the classification evaluation I was studying.", 4),
]


class EngineTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.encoder = Encoder()
        cls.vision = Vision()
        cls.vision.load()
        cls.encoder.load()

    def setUp(self):
        self.temp = TemporaryDirectory()
        root = Path(self.temp.name)
        app = create_app(root, "testing", initialize=False)
        self.store = app.state.store
        self.store.encoder = self.encoder
        app.state.vision.reader = self.vision.reader
        app.state.encoder.model = self.encoder.model
        self.client = TestClient(app, base_url="http://127.0.0.1:8766",
                                 headers={"Origin": ORIGIN, "X-Engram-Token": "testing"})
        self.addCleanup(self.temp.cleanup)
        self.addCleanup(self.store.db.close)
        self.addCleanup(self.client.close)

    def test_security(self):
        for header in [{"Origin":"https://example.org"}, {"X-Engram-Token":"invalid"}, {"Host":"localhost"}]:
            self.assertEqual(self.client.get("/memories", headers=header).status_code, 403)
        for url in ["javascript:alert(1)", "https://a:b@example.org", "file:///c:/"]:
            self.assertEqual(self.client.post("/memories",json=dict(title="test",time=1,urls=[url])).status_code,422)

    def test_invalid_images(self):
        for img in ["data:image/svg+xml;base64,AAAA", "data:image/png;base64,AAAA",
                    picture(["x"]).replace("image/png","image/jpeg")]:
            self.assertEqual(self.client.post("/ocr",json={"img":img}).status_code,422)

    def test_lifecycle(self):
        img = picture(["HTTP 401 Unauthorized"])
        text = self.client.post("/ocr", json={"img":img}).json()["text"]
        self.assertIn("401",text)
        row = self.client.post("/memories",json=dict(title="Screen",img=img,ocr=text,time=10)).json()[0]
        self.assertEqual(row["status"],"indexed")
        self.assertIn("401",row["errors"][0])
        self.assertEqual(self.store.index(False)[0][1].shape[1],384)
        key = row["id"]
        other = Store(Path(self.temp.name),self.encoder)
        self.assertEqual(other.list()[0],row)
        other.db.close()
        self.assertEqual(self.client.delete("/memories/"+key).json(),[])
        self.assertFalse(list(self.store.images.iterdir()))
        self.assertEqual(self.store.index(False),[])

    def test_keyword_fallback(self):
        self.store.encoder = Encoder()
        self.client.post("/memories",json=dict(title="Local query",time=1,urls=["https://example.org"]))
        self.assertEqual(self.store.search("local query")[0]["reason"],"Keywords")
        self.assertEqual(self.store.search("unrelated"),[])

    def test_import_retry_and_model_boundary(self):
        item = dict(id="a239dbeb-fde0-41b0-bcbd-7238a2b6134c", title="Browser memory",
                    time=1, urls=["https://example.org"])
        for _ in range(2):
            response = self.client.post("/import", json={"rows": [item]})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(len(response.json()), 1)
        alternate = Store(Path(self.temp.name), Encoder("bge"))
        try:
            self.assertIsNone(alternate.index(False)[0][1])
            self.assertEqual(alternate.list()[0]["status"], "keyword")
        finally:
            alternate.db.close()

    def test_long_ocr_and_related(self):
        item = dict(title="Notebook",time=1,urls=["https://example.org"],img=picture(["trace"]),
                    ocr="log entry "*400 + "ModuleNotFoundError: package missing")
        self.client.post("/memories",json=item)
        rows = self.client.post("/memories",json=dict(title="Help",time=2,urls=item["urls"])).json()
        self.assertEqual(self.store.search("ModuleNotFoundError")[0]["source"],"Screenshot text")
        self.assertEqual(self.store.recovery(rows[0]["id"],False)[0]["reason"],"Shared link")

    def test_demo(self):
        start = perf_counter()
        seed(self.store, self.vision)
        print("Demo seed seconds", round(perf_counter()-start,3))
        rows = self.store.list(True)
        self.assertEqual(len(rows),5)
        for row, expected in zip(rows,["401","ModuleNotFoundError","refused","TypeError","matrix"]):
            print(row["title"], row["ocr"])
            self.assertIn(expected.lower(), row["ocr"].lower())
        for query, index in QUERIES:
            start = perf_counter()
            results = self.store.search(query,True)
            print(query, [r["id"] for r in results], round((perf_counter()-start)*1000,1),"ms")
            self.assertIn(rows[index]["id"],[r["id"] for r in results[:3]])
        self.assertEqual(self.store.search("HTTP 401"),[])
        self.client.delete("/memories")
        self.assertEqual(len(self.store.list(True)),5)
