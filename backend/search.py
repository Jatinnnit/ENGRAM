import re
from urllib.parse import urlsplit
import numpy as np

SKIP = set("where was i having trouble with the my a an is to in find show me unable issue what did it were of for on studying".split())
ERROR = re.compile(
    r"Traceback \(most recent call last\):|ModuleNotFoundError[^\n]*|"
    r"\b(?:HTTP\s*(?:401|404|500)(?!\d)|(?:401|404|500)\b)[^\n]*|"
    r"(?:connection refused|ECONNREFUSED|could not connect to (?:server|database)|"
    r"database connection (?:failed|error)|(?:Type|Reference|Syntax|Range|Uncaught)Error:)[^\n]*",
    re.I
)


def sections(row):
    yield "Task", row["title"]
    yield "Notes", row["note"]
    yield "Next step", row["next"]
    yield "Tags", " ".join(row["tags"])
    yield "Screenshot text", row["ocr"]
    for url in row["urls"]:
        site = urlsplit(url)
        yield "Website", f"{site.hostname} {site.path.replace('/', ' ')}"


def chunks(row):
    for source, value in sections(row):
        words = value.split()
        for start in range(0, len(words), 70):
            yield source, " ".join(words[start:start+90])[:1000]


def errors(row):
    return list(dict.fromkeys(m.group()[:240] for _, text in sections(row)
                              for m in ERROR.finditer(text)))[:10]


def rank(query, rows, encoder):
    words = set(re.findall(r"\w+", query.lower())) - SKIP
    codes = set(re.findall(r"\b(?:[1-5]\d\d|[a-z]+error|econnrefused)\b", query.lower()))
    if not words:
        return []
    vector = encoder.encode([query], query=True)[0] if encoder.ready else None
    results = []
    for row, vectors in rows:
        parts = list(chunks(row))
        text = " ".join(s for _, s in parts).lower()
        hits = {word for word in words if word in text}
        exact = hits == words
        code = any(re.search(r"(?<!\d)" + item + r"(?!\d)" if item.isdigit()
                             else r"\b" + item + r"\b", text) for item in codes)
        similarity = 0.
        index = 0
        if vector is not None and vectors is not None:
            scores = vectors @ vector
            index = int(scores.argmax())
            similarity = float(scores[index])
        if not exact and not code and similarity < encoder.spec.minimum:
            continue
        if exact or code:
            index = max(range(len(parts)), key=lambda i: sum(w in parts[i][1].lower() for w in hits))
        source, excerpt = parts[index]
        pos = min((excerpt.lower().find(w) for w in hits if w in excerpt.lower()), default=0)
        start = max(0, pos-55)
        excerpt = ("…" if start else "") + excerpt[start:start+200]
        reason = "Error code" if code else "Keywords" if exact else "Semantic match"
        score = similarity + .25*len(hits)/len(words) + .35*exact + .65*code
        results.append((score, dict(id=row["id"], reason=reason, source=source, excerpt=excerpt)))
    return [item for _, item in sorted(results, key=lambda x: -x[0])]


def related(target, rows, minimum):
    row, vector = target
    found = []
    for other, vectors in rows:
        if other["id"] == row["id"]:
            continue
        shared = set(row["urls"]) & set(other["urls"])
        similarity = float((vector @ vectors.T).max()) if vector is not None and vectors is not None else 0
        if shared or similarity >= minimum:
            found.append((bool(shared), similarity, other["id"]))
    return [dict(id=key, reason="Shared link" if shared else "Similar content")
            for shared, _, key in sorted(found, reverse=True)[:3]]
