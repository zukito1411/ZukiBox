"""Refresh the bundled metadata from the publishers' public Atom feeds."""

import json
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parent.parent / "web"
FEEDS = json.loads((ROOT / "official-feeds.json").read_text(encoding="utf-8"))
TARGET = ROOT / "official-cache.json"
NS = {"atom": "http://www.w3.org/2005/Atom", "yt": "http://www.youtube.com/xml/schemas/2015"}


def download(feed):
    channel = feed["channel"]
    if not re.fullmatch(r"UC[\w-]{22}", channel, re.ASCII):
        raise ValueError("Invalid publisher channel ID")
    request = Request("https://www.youtube.com/feeds/videos.xml?channel_id=" + channel)
    with urlopen(request, timeout=12) as response:
        body = response.read(256_001)
    if len(body) > 256_000:
        raise ValueError("Feed exceeds its size limit")
    root = ElementTree.fromstring(body)
    entries = []
    for entry in root.findall("atom:entry", NS):
        if entry.findtext("yt:channelId", namespaces=NS) != channel:
            continue
        video = entry.findtext("yt:videoId", namespaces=NS)
        title = entry.findtext("atom:title", namespaces=NS)
        if video and title and re.fullmatch(r"[\w-]{11}", video, re.ASCII):
            entries.append({"id": video, "title": title[:200]})
    return entries


def main():
    prior = json.loads(TARGET.read_text(encoding="utf-8")) if TARGET.exists() else {}
    with ThreadPoolExecutor(max_workers=4) as workers:
        results = [(feed, workers.submit(download, feed)) for feed in FEEDS]
        snapshot = {}
        for feed, pending in results:
            try:
                entries = pending.result()
                print(feed["name"] + ": " + str(len(entries)) + " recent uploads")
            except (OSError, ElementTree.ParseError, ValueError) as error:
                entries = prior.get(feed["channel"], [])
                print(feed["name"] + ": using cached entries (" + str(error) + ")")
            snapshot[feed["channel"]] = entries
    TARGET.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
