from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from tempfile import TemporaryDirectory
from threading import Event
from unittest import TestCase
from unittest.mock import patch
from time import perf_counter
from uuid import uuid4

from fastapi.testclient import TestClient
from .api import create_app, ORIGIN
from .fixtures import picture
from .focus import Focus
from .vision import decode, jpeg


class FocusTests(TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = TemporaryDirectory()
        cls.addClassCleanup(cls.temp.cleanup)
        cls.app = create_app(Path(cls.temp.name), "test", initialize=False)
        cls.store = cls.app.state.store
        cls.focus = cls.app.state.focus
        cls.addClassCleanup(cls.store.db.close)
        cls.app.state.vision.load()
        cls.app.state.encoder.load()
        cls.focus.reindex()
        cls.client = TestClient(cls.app, base_url="http://127.0.0.1:8766",
                                headers={"Origin":ORIGIN, "X-Engram-Token":"test"})
        cls.addClassCleanup(cls.client.close)

    def tearDown(self):
        for s in self.focus.list():
            self.focus.remove(s["id"])

    def start(self):
        r = self.client.post("/focus", json=dict(title="Synthetic", duration=5, interval=10))
        self.assertEqual(r.status_code,200)
        return "/focus/"+r.json()["id"]

    def test_capture_lifecycle(self):
        url = self.start()
        img = picture(["HTTP 401 Unauthorized"])
        frame = dict(img=img,time=1)
        a = self.client.post(url+"/frame",json=frame).json()
        self.assertIn("401", a["frames"][0]["ocr"])
        self.assertTrue(a["frames"][0]["errors"])
        t = perf_counter()
        b = self.client.post(url+"/frame",json=frame).json()
        skip_ms = (perf_counter()-t)*1000
        self.assertEqual((b["examined"],b["skipped"],len(b["frames"])),(2,1,1))
        c = self.client.post(url+"/frame",json=dict(img=picture(["Database connection refused"]),time=2)).json()
        self.assertEqual(len(c["frames"]),2)
        print("Focus sample:", c["examined"],"examined,",c["skipped"],"skipped,",
              sum(f["bytes"] for f in c["frames"]),"bytes, OCR ms:",[f["ms"] for f in c["frames"]],
              "duplicate request ms:",round(skip_ms,1))
        self.assertEqual(self.client.post("/recall",json={"query":"HTTP 401"}).json(),[])
        self.client.post(url+"/stop",json={}).raise_for_status()
        self.client.post(url+"/retain",json={"next":"Inspect cookies","urls":["https://example.org"]}).raise_for_status()
        hits = self.client.post("/recall",json={"query":"HTTP 401"}).json()
        self.assertEqual(hits[0]["id"], c["frames"][0]["id"])
        self.assertEqual(self.focus.index(False)[0][1].shape[1],384)
        self.assertFalse(any(h["id"]==hits[0]["id"] for h in self.client.post("/recall",json={"query":"HTTP 401","demo":True}).json()))
        image = "/capture/"+hits[0]["id"]
        self.assertGreater(len(self.client.get(image).content),len(self.client.get(image+"?thumb=true").content))
        self.client.delete(url+"/"+hits[0]["id"])
        self.assertEqual(self.client.get(image).status_code,404)
        self.client.delete(url)
        self.assertFalse(list(self.focus.dir.iterdir()))
        self.assertEqual(self.focus.index(False),[])

    def test_storage_failure(self):
        url = self.start()
        image = picture(["Test"])
        with patch("backend.focus.MAX_SESSION_BYTES",len(jpeg(decode(image)))), \
                patch.object(self.focus.vision, "extract") as extract:
            r = self.client.post(url+"/frame",json=dict(img=image,time=1))
            extract.assert_not_called()
            self.assertEqual(r.status_code,507)
        self.assertEqual(self.focus.list()[0]["status"],"review")
        self.assertFalse(list(self.focus.dir.iterdir()))

    def test_expiry(self):
        url = self.start()
        with patch("backend.focus.now", return_value=self.focus.list()[0]["start"]+300001):
            r = self.client.post(url+"/frame",json=dict(img=picture(["Expired"]),time=1))
            self.assertEqual(r.status_code,409)
            s = self.focus.list()[0]
            self.assertEqual(s["end"]-s["start"],300000)
            self.assertEqual(s["status"],"review")

    def test_demo_isolation(self):
        self.assertEqual(len(self.focus.index(True)),5)
        self.assertEqual(self.focus.index(False),[])
        self.assertEqual(self.client.get("/focus").json(),[])
        self.assertTrue(self.client.post("/recall",json={"query":"SameSite","demo":True}).json())
        self.assertFalse(self.client.post("/recall",json={"query":"SameSite"}).json())

    def test_rejects_data_root_in_public_assets(self):
        with TemporaryDirectory() as temp, patch("backend.api.PUBLIC",Path(temp).resolve()):
            destination = Path(temp) / "personal"
            with self.assertRaisesRegex(ValueError, "public assets"):
                create_app(destination, "test", initialize=False)
            self.assertFalse(destination.exists())

    def test_inflight_capture_expires_and_rejects_overlap(self):
        url = self.start()
        deadline = self.focus.list()[0]["start"] + 300000
        clock = deadline - 1
        entered, release = Event(), Event()

        def extract(_):
            entered.set()
            if not release.wait(5):
                raise AssertionError("Test did not release OCR")
            return "HTTP 401"

        body = dict(img=picture(["HTTP 401"]),time=clock)
        with patch("backend.focus.now", side_effect=lambda: clock), \
                patch.object(self.focus.vision, "extract", side_effect=extract), ThreadPoolExecutor(1) as pool:
            request = pool.submit(self.client.post,url+"/frame",json=body)
            try:
                self.assertTrue(entered.wait(5))
                self.assertEqual(self.client.post(url+"/frame",json=body).status_code,409)
                clock = deadline
            finally:
                release.set()
            self.assertEqual(request.result(timeout=5).status_code,409)
        session = self.focus.list()[0]
        self.assertEqual((session["status"],session["end"],session["frames"]),("review",deadline,[]))
        self.assertFalse(list(self.focus.dir.iterdir()))
        self.start()

    def test_expired_session_allows_new_start_without_listing(self):
        self.start()
        deadline = self.focus.list()[0]["start"] + 300000
        with patch("backend.focus.now", return_value=deadline):
            self.start()
        self.assertCountEqual([s["status"] for s in self.focus.list()],["active","review"])

    def test_restart_recovers_review_and_cleans_orphans(self):
        url = self.start()
        result = self.client.post(url+"/frame",json=dict(img=picture(["HTTP 401"]),time=1))
        result.raise_for_status()
        frame = result.json()["frames"][0]["id"]
        orphan = str(uuid4())
        for suffix in (".jpg","-thumb.jpg"):
            (self.focus.dir / (orphan+suffix)).write_bytes(b"interrupted write")
        restarted = Focus(self.store,self.focus.vision)
        self.assertEqual(restarted.list()[0]["status"],"review")
        self.assertCountEqual([p.name for p in self.focus.dir.iterdir()],[frame+".jpg",frame+"-thumb.jpg"])
