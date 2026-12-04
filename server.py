#!/usr/bin/env python3
"""FordBrowser / Freecine web app backend.

The Android app is a thin shell around the Freecine catalogue.  The public
Freecine site renders the same catalogue server-side, so this server reads the
`pageProps` JSON that Nuxt embeds in each page.  Responses are cached in memory
and every endpoint has a local snapshot fallback so the UI keeps working when
the upstream is unavailable.
"""

from __future__ import annotations

import json
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PUBLIC = ROOT / "public"
DATA = ROOT / "data"
UPSTREAM = "https://ptbbu.k5ca.com"
CACHE_TTL = 600
USER_AGENT = (
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/122.0 Mobile Safari/537.36"
)

_cache: dict[str, tuple[float, dict]] = {}
_lock = threading.Lock()


def load_snapshot(name: str):
    path = DATA / name
    if not path.exists():
        return None
    with path.open(encoding="utf-8") as fh:
        return json.load(fh)


SNAPSHOTS = {
    "home": load_snapshot("home.json"),
    "streaming": load_snapshot("streaming.json"),
    "classification": load_snapshot("classification.json"),
    "hot": load_snapshot("hot.json"),
    "topic": load_snapshot("topic.json"),
    "details": load_snapshot("details.json") or {},
}


def fetch_trailer(title: str, year: str = "") -> dict:
    query = f"{title} trailer oficial"
    if year:
        query += f" {year}"
    url = "https://www.youtube.com/results?" + urllib.parse.urlencode(
        {"search_query": query, "hl": "pt", "gl": "BR"}
    )
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                "(KHTML, like Gecko) Chrome/122.0 Safari/537.36"
            ),
            "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
        },
    )
    with urllib.request.urlopen(req, timeout=25) as resp:
        html = resp.read().decode("utf-8", "replace")
    ids = re.findall(r'"videoId":"([A-Za-z0-9_-]{11})"', html)
    if not ids:
        raise ValueError("trailer not found")
    match = re.search(r'"title":\{"runs":\[\{"text":"((?:\\.|[^"\\])*)"', html)
    video_title = query
    if match:
        try:
            video_title = json.loads(f'"{match.group(1)}"')
        except ValueError:
            video_title = match.group(1)
    video_id = ids[0]
    return {
        "video_id": video_id,
        "title": video_title,
        "query": query,
        "embed_url": f"https://www.youtube.com/embed/{video_id}?autoplay=0&rel=0&modestbranding=1&playsinline=1&hl=pt-BR",
        "watch_url": f"https://www.youtube.com/watch?v={video_id}",
        "thumbnail": f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg",
    }


def fetch_page_props(path: str, query: dict | None = None) -> dict:
    url = UPSTREAM + path
    if query:
        url += "?" + urllib.parse.urlencode(query, doseq=True)
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "text/html,application/xhtml+xml",
            "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
            "Referer": UPSTREAM + "/",
        },
    )
    with urllib.request.urlopen(req, timeout=35) as resp:
        html = resp.read().decode("utf-8", "replace")
    matches = re.findall(r"<script[^>]*>(\{.*?\})</script>", html, flags=re.S)
    if not matches:
        raise ValueError("pageProps not found")
    payload = json.loads(matches[0])
    props = payload.get("pageProps")
    if not isinstance(props, dict):
        raise ValueError("empty pageProps")
    return props


def cached(key: str, loader):
    now = time.time()
    with _lock:
        hit = _cache.get(key)
        if hit and now - hit[0] < CACHE_TTL:
            return hit[1]
    try:
        value = loader()
        value = dict(value)
        value["_source"] = "live"
    except Exception as exc:  # noqa: BLE001 - upstream is best effort
        sys.stderr.write(f"[upstream] {key}: {exc}\n")
        raise
    with _lock:
        _cache[key] = (now, value)
    return value


def fallback(name: str):
    snap = SNAPSHOTS.get(name)
    if snap is None:
        raise RuntimeError(f"no snapshot for {name}")
    value = dict(snap)
    value["_source"] = "snapshot"
    return value


def all_catalogue_vods():
    seen: dict[int, dict] = {}

    def walk(value):
        if isinstance(value, dict):
            if "vod_name" in value and "id" in value:
                seen.setdefault(int(value["id"]), value)
            for child in value.values():
                walk(child)
        elif isinstance(value, list):
            for child in value:
                walk(child)

    for key in ("home", "streaming", "classification", "hot", "topic"):
        walk(SNAPSHOTS.get(key))
    for detail in SNAPSHOTS.get("details", {}).values():
        walk(detail)
    return list(seen.values())


def local_search(keyword: str, type_pid: int = 0):
    needle = keyword.strip().casefold()
    if not needle:
        return []
    results = []
    for vod in all_catalogue_vods():
        haystack = " ".join(
            str(vod.get(field, ""))
            for field in ("vod_name", "vod_en", "vod_actor", "vod_director", "vod_tag")
        ).casefold()
        if needle not in haystack:
            continue
        if type_pid and int(vod.get("type_pid") or 0) != int(type_pid):
            continue
        results.append(vod)
    results.sort(key=lambda v: int(v.get("click_count") or 0), reverse=True)
    return results[:60]


class Handler(SimpleHTTPRequestHandler):
    server_version = "FordBrowserWeb/1.0"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PUBLIC), **kwargs)

    def log_message(self, fmt, *args):
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    def send_json(self, payload, status=200):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):  # noqa: N802
        parsed = urllib.parse.urlparse(self.path)
        if not parsed.path.startswith("/api/"):
            return super().do_GET()
        query = {k: v[-1] for k, v in urllib.parse.parse_qs(parsed.query).items()}
        try:
            self.route_api(parsed.path, query)
        except Exception as exc:  # noqa: BLE001
            self.send_json({"error": str(exc)}, 500)

    def route_api(self, path: str, query: dict):
        if path == "/api/health":
            return self.send_json({"ok": True, "time": int(time.time())})

        if path == "/api/home":
            channel_id = query.get("channel_id") or "467"
            key = f"home:{channel_id}"
            try:
                data = cached(key, lambda: fetch_page_props("/", {"channel_id": channel_id}))
            except Exception:
                data = fallback("home")
            return self.send_json(data)

        if path == "/api/streaming":
            try:
                data = cached("streaming", lambda: fetch_page_props("/streaming"))
            except Exception:
                data = fallback("streaming")
            return self.send_json(data)

        if path == "/api/classification":
            params = {
                "type_id": query.get("type_id", "1"),
                "type": query.get("type", "Tudo"),
                "year": query.get("year", "Tudo"),
                "sort": query.get("sort", "Popularidade"),
            }
            key = "classification:" + json.dumps(params, sort_keys=True)
            try:
                data = cached(key, lambda: fetch_page_props("/classification", params))
            except Exception:
                data = fallback("classification")
            return self.send_json(data)

        if path == "/api/search":
            kw = query.get("kw", "").strip()
            type_pid = int(query.get("type_pid") or 0)
            if not kw:
                return self.send_json({"search_result": [], "kw": "", "type_pid": type_pid, "_source": "local"})
            key = f"search:{kw}:{type_pid}"
            try:
                data = cached(
                    key,
                    lambda: fetch_page_props(
                        "/searchResult", {"kw": kw, "type_pid": type_pid}
                    ),
                )
            except Exception:
                data = {
                    "search_result": local_search(kw, type_pid),
                    "kw": kw,
                    "type_pid": type_pid,
                    "_source": "snapshot",
                }
            return self.send_json(data)

        if path == "/api/hot":
            try:
                data = cached("hot", lambda: fetch_page_props("/hotSearch"))
            except Exception:
                data = fallback("hot")
            return self.send_json(data)

        if path == "/api/topic":
            topic_id = query.get("topic_id") or "421"
            key = f"topic:{topic_id}"
            try:
                data = cached(key, lambda: fetch_page_props("/topic", {"topic_id": topic_id}))
            except Exception:
                data = fallback("topic")
            return self.send_json(data)

        if path == "/api/trailer":
            title = str(query.get("title") or "").strip()[:120]
            year = re.sub(r"\D+", "", str(query.get("year") or ""))
            if not title:
                return self.send_json({"error": "title required"}, 400)
            key = f"trailer:{title}:{year}"
            try:
                data = cached(key, lambda: fetch_trailer(title, year))
            except Exception:
                return self.send_json({"error": "trailer unavailable"}, 502)
            return self.send_json(data)

        if path == "/api/detail":
            vod_id = str(query.get("vod_id") or "")
            if not vod_id:
                return self.send_json({"error": "vod_id required"}, 400)
            try:
                data = cached(f"detail:{vod_id}", lambda: fetch_page_props("/play", {"vod_id": vod_id}))
            except Exception:
                data = SNAPSHOTS["details"].get(vod_id)
                if data is None:
                    return self.send_json({"error": "detail unavailable"}, 404)
                data = dict(data)
                data["_source"] = "snapshot"
            return self.send_json(data)

        return self.send_json({"error": "not found"}, 404)


def main():
    port = int(os.environ.get("PORT", "12000"))
    server = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    print(f"FordBrowser web app listening on http://0.0.0.0:{port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
