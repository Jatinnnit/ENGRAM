"""Evaluate one model per process on the same OCR-backed demo corpus."""
import argparse
import ctypes
from pathlib import Path
from statistics import median
from tempfile import TemporaryDirectory
from time import perf_counter

from .embeddings import Encoder, MODELS
from .fixtures import SCREENS, seed
from .store import Store
from .test_engine import QUERIES
from .vision import Vision


def memory_mib():
    """Report resident and peak working set measured by Windows."""
    from ctypes import wintypes

    class Counters(ctypes.Structure):
        _fields_ = [("size", wintypes.DWORD), ("faults", wintypes.DWORD)] + [
            (key, ctypes.c_size_t) for key in
            ("peak", "resident", "paged_peak", "paged", "nonpaged_peak",
             "nonpaged", "pagefile", "pagefile_peak")
        ]

    counters = Counters(size=ctypes.sizeof(Counters))
    process = ctypes.windll.kernel32.GetCurrentProcess
    process.restype = wintypes.HANDLE
    get_info = ctypes.windll.psapi.GetProcessMemoryInfo
    get_info.argtypes = (wintypes.HANDLE, ctypes.POINTER(Counters), wintypes.DWORD)
    if not get_info(process(), ctypes.byref(counters), counters.size):
        raise ctypes.WinError()
    return counters.resident / 2**20, counters.peak / 2**20


def run(profile):
    encoder = Encoder(profile)
    vision = Vision()
    vision.load()
    with TemporaryDirectory() as root:
        store = Store(Path(root), encoder)
        try:
            t = perf_counter()
            seed(store, vision)
            print(f"OCR + fixture storage: {perf_counter()-t:.2f} s")
            before, _ = memory_mib()
            t = perf_counter()
            encoder.load()
            load_ms = (perf_counter()-t)*1000
            t = perf_counter()
            store.reindex()
            index_ms = (perf_counter()-t)*1000
            titles = {r["id"]: r["title"] for r, _ in store.index(True)}
            cases = QUERIES + [
                ("What broke while my React component was rendering?", 3),
                ("ModuleNotFoundError", 1),
                ("HTTP 401", 0),
            ]
            store.search(cases[0][0], True)
            p1 = recall = extras = 0
            latencies = []
            for query, expected in cases:
                title = SCREENS[expected][0]
                for _ in range(5):
                    t = perf_counter()
                    results = store.search(query, True)[:3]
                    latencies.append((perf_counter()-t)*1000)
                found = [titles[r["id"]] for r in results]
                p1 += bool(found and found[0] == title)
                recall += title in found
                extras += sum(item != title for item in found)
                print(f"{query} -> {found}")
            for query in ["How do I bake a chocolate cake?", "train timetable for the airport"]:
                print(f"Unrelated: {query} -> {[titles[r['id']] for r in store.search(query, True)[:3]]}")
            resident, peak = memory_mib()
            print(f"{profile}: top-1 {p1}/{len(cases)}, top-3 {recall}/{len(cases)}, "
                  f"non-target top-3 items {extras}, median search {median(latencies):.1f} ms, "
                  f"load {load_ms:.0f} ms, fixture index {index_ms:.1f} ms, "
                  f"resident {resident:.0f} MiB (baseline {before:.0f}), peak {peak:.0f} MiB")
        finally:
            store.db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("profile", choices=MODELS)
    run(parser.parse_args().profile)
