#!/usr/bin/env python3
"""Fetch real-time official berth schedules from Busan New Port container terminals
(PNIT Terminal 1, PNC Terminal 2, HPNT Terminal 4) at zero cost (no API key)
and save a normalized fallback snapshot to public/scenes/busan-new-port/data/sample-berths.json."""
import datetime
import json
import re
import ssl
import urllib.request
from pathlib import Path

CTX = ssl._create_unverified_context()
UA = "LiveDiorama/0.3 (https://diorama24.live; open-source)"
KST = datetime.timezone(datetime.timedelta(hours=9))

# Exact quay-side water coordinates aligned to OSM way 1322801379 + 44413419
BERTH_COORDS = {
    # PNIT (Terminal 1, North Quay West, lat 35.07763 wall -> water 35.07715)
    "PNIT": {
        "T1": (128.7876, 35.07712, 90),
        "T2": (128.7918, 35.07712, 90),
        "T3": (128.7960, 35.07712, 90),
    },
    # PNC (Terminal 2, North Quay Center, 6 mega berths B4..B9)
    "PNC": {
        "B4": (128.8006, 35.07712, 90),
        "B5": (128.8040, 35.07712, 90),
        "B6": (128.8074, 35.07712, 90),
        "B7": (128.8108, 35.07712, 90),
        "B8": (128.8142, 35.07712, 90),
        "B9": (128.8176, 35.07712, 90),
        "B1": (128.8006, 35.07712, 90),
        "B2": (128.8040, 35.07712, 90),
        "B3": (128.8074, 35.07712, 90),
    },
    # HPNT (Terminal 4, South Quay East, angled 79 deg ENE facing north into basin)
    "HPNT": {
        "T1": (128.8294, 35.07135, 79),
        "T2": (128.8258, 35.07072, 79),
        "T3": (128.8222, 35.07010, 79),
        "T4": (128.8186, 35.06948, 79),
    },
    # BNCT (Terminal 5, South Quay West, angled 79 deg ENE facing north into basin)
    "BNCT": {
        "B1": (128.8154, 35.06893, 79),
        "B2": (128.8124, 35.06841, 79),
        "B3": (128.8094, 35.06789, 79),
        "B4": (128.8064, 35.06737, 79),
    },
}


def fetch_html(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=15, context=CTX) as r:
        return r.read().decode("utf-8", "ignore")


def extract_rows(html):
    rows = []
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", html, re.S | re.I):
        cells = [
            re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", c)).strip()
            for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", tr, re.S | re.I)
        ]
        if len(cells) >= 8:
            rows.append(cells)
    return rows


def parse_kst_iso(s):
    m = re.search(r"(\d{4})[-/](\d{2})[-/](\d{2})\s+(\d{2}:\d{2})", s or "")
    if not m:
        return None
    return f"{m.group(1)}-{m.group(2)}-{m.group(3)}T{m.group(4)}:00+09:00"


def estimate_length_from_bays(bay_str, carrier):
    m = re.search(r"(\d+)\s*\(\d+\)\s*(\d+)", bay_str or "")
    if m:
        span = abs(int(m.group(2)) - int(m.group(1)))
        if span >= 6:
            return min(400, max(120, int(span * 13.5)))
    # Typical container ship size by major deep-sea vs feeder carrier
    if carrier in ("MSC", "MAE", "MSK", "HLC", "CMA", "ONE", "HMM", "EMC", "COS", "ZIM", "OOC"):
        return 295
    return 175


def parse_berth_key(raw):
    m = re.match(r"([A-Z]+\d+)", (raw or "").upper().strip())
    return m.group(1) if m else ""


def parse_side(raw):
    u = (raw or "").upper()
    if "(S)" in u or "STAR" in u:
        return "S"
    return "P"


def parse_pnit():
    html = fetch_html("https://www.pnitl.com/infoservice/vessel/vslScheduleList.jsp")
    out = []
    for c in extract_rows(html):
        if "선석" in c[0] or not re.match(r"^T\d", c[0]):
            continue
        berth = parse_berth_key(c[0])
        side = parse_side(c[0])
        carrier = c[1].strip()
        name = c[5].strip()
        route = c[6].strip()
        atb = parse_kst_iso(c[8])
        atd = parse_kst_iso(c[9])
        coord = BERTH_COORDS["PNIT"].get(berth)
        if not coord or not name or not atb:
            continue
        lon, lat, base_hdg = coord
        hdg = base_hdg if side == "P" else (base_hdg + 180) % 360
        length = estimate_length_from_bays(c[4], carrier)
        out.append({
            "id": f"berth-PNIT-{berth}-{re.sub(r'[^A-Z0-9]', '', name.upper())[:14]}",
            "terminal": "PNIT",
            "berth": berth,
            "side": side,
            "name": name,
            "carrier": carrier,
            "route": route,
            "length": length,
            "beam": round(length * 0.15),
            "lon": lon,
            "lat": lat,
            "heading": hdg,
            "atb": atb,
            "atd": atd,
        })
    return out


def parse_pnc():
    html = fetch_html("https://svc.pncport.com/info/CMS/Ship/Info.pnc?mCode=MN014")
    out = []
    for c in extract_rows(html):
        if not c[0].isdigit() or len(c) < 10:
            continue
        name = c[1].strip()
        carrier = c[4].strip()
        route = c[5].strip()
        side = parse_side(c[6])
        atb = parse_kst_iso(c[7])
        atd = parse_kst_iso(c[8])
        berth = parse_berth_key(c[9])
        coord = BERTH_COORDS["PNC"].get(berth)
        if not coord or not name or not atb:
            continue
        lon, lat, base_hdg = coord
        hdg = base_hdg if side == "P" else (base_hdg + 180) % 360
        length = estimate_length_from_bays("", carrier)
        out.append({
            "id": f"berth-PNC-{berth}-{re.sub(r'[^A-Z0-9]', '', name.upper())[:14]}",
            "terminal": "PNC",
            "berth": berth,
            "side": side,
            "name": name,
            "carrier": carrier,
            "route": route,
            "length": length,
            "beam": round(length * 0.15),
            "lon": lon,
            "lat": lat,
            "heading": hdg,
            "atb": atb,
            "atd": atd,
        })
    return out


def parse_hpnt():
    html = fetch_html("https://www.hpnt.co.kr/infoservice/vessel/vslScheduleList.jsp")
    out = []
    for c in extract_rows(html):
        if "선석" in c[0] or not re.match(r"^T\d", c[0]) or len(c) < 10:
            continue
        berth = parse_berth_key(c[0])
        side = parse_side(c[0])
        carrier = c[1].strip()
        name = c[4].strip()
        route = c[5].strip()
        atb = parse_kst_iso(c[8])
        atd = parse_kst_iso(c[9])
        coord = BERTH_COORDS["HPNT"].get(berth)
        if not coord or not name or not atb:
            continue
        lon, lat, base_hdg = coord
        # South quay faces North, so Starboard (S) faces South quay -> bow ENE (79)
        hdg = base_hdg if side == "S" else (base_hdg + 180) % 360
        length = estimate_length_from_bays("", carrier)
        out.append({
            "id": f"berth-HPNT-{berth}-{re.sub(r'[^A-Z0-9]', '', name.upper())[:14]}",
            "terminal": "HPNT",
            "berth": berth,
            "side": side,
            "name": name,
            "carrier": carrier,
            "route": route,
            "length": length,
            "beam": round(length * 0.15),
            "lon": lon,
            "lat": lat,
            "heading": hdg,
            "atb": atb,
            "atd": atd,
        })
    return out


def parse_bnct():
    now = datetime.datetime.now(KST)
    start = (now - datetime.timedelta(days=2)).strftime("%Y-%m-%d")
    end = (now + datetime.timedelta(days=2)).strftime("%Y-%m-%d")
    url = f"https://info.bnctkorea.com/esvc/vessel/berthScheduleT/list?VVD=&StrDate={start}&EndDate={end}"
    req = urllib.request.Request(url, headers={"User-Agent": UA, "X-Requested-With": "XMLHttpRequest"})
    with urllib.request.urlopen(req, timeout=15, context=CTX) as r:
        rows = json.loads(r.read().decode("utf-8", "ignore"))
    out = []
    for r in rows if isinstance(rows, list) else []:
        bnum = str(r.get("BERTHNO") or "").strip()
        berth = f"B{bnum}" if bnum else ""
        coord = BERTH_COORDS["BNCT"].get(berth)
        name = str(r.get("VSLNAME") or "").strip()
        atb = parse_kst_iso(r.get("ATBDATE") or r.get("ETBDATE"))
        if not coord or not name or not atb:
            continue
        side = "P" if str(r.get("BERTHSIDE") or "S").upper().startswith("P") else "S"
        carrier = str(r.get("OPERATOR") or "").strip()
        raw_len = int(float(r.get("VSLLENGTH") or 0))
        length = min(400, round(raw_len / 100)) if raw_len > 5000 else estimate_length_from_bays("", carrier)
        lon, lat, base_hdg = coord
        hdg = base_hdg if side == "S" else (base_hdg + 180) % 360
        out.append({
            "id": f"berth-BNCT-{berth}-{re.sub(r'[^A-Z0-9]', '', name.upper())[:14]}",
            "terminal": "BNCT",
            "berth": berth,
            "side": side,
            "name": name,
            "carrier": carrier,
            "route": str(r.get("ROUTE") or "").strip(),
            "length": length,
            "beam": round(length * 0.15),
            "lon": lon,
            "lat": lat,
            "heading": hdg,
            "atb": atb,
            "atd": parse_kst_iso(r.get("ATDDATE") or r.get("ETDDATE")),
        })
    return out


def select_active_berth_slots(calls, now_dt):
    """Keep at most one active/nearest vessel per physical berth so ships never stack on top of each other."""
    by_slot = {}
    for item in calls:
        slot = f"{item['terminal']}:{item['berth']}"
        atb = datetime.datetime.fromisoformat(item["atb"])
        atd = datetime.datetime.fromisoformat(item["atd"]) if item.get("atd") else atb + datetime.timedelta(hours=18)
        # Rank: 0 = currently berthed, 1 = arriving within 24h, 2 = recently departed within 12h
        if atb <= now_dt <= atd:
            status = "berthed"
            score = (0, abs((now_dt - atb).total_seconds()))
        elif now_dt < atb <= now_dt + datetime.timedelta(hours=36):
            status = "scheduled"
            score = (1, (atb - now_dt).total_seconds())
        elif now_dt - datetime.timedelta(hours=18) <= atd < now_dt:
            status = "departed"
            score = (2, (now_dt - atd).total_seconds())
        else:
            continue
        cand = {**item, "berthStatus": status, "_score": score}
        if slot not in by_slot or score < by_slot[slot]["_score"]:
            by_slot[slot] = cand

    result = []
    for v in by_slot.values():
        v.pop("_score", None)
        result.append(v)
    result.sort(key=lambda x: (x["terminal"], x["berth"]))
    return result


if __name__ == "__main__":
    now = datetime.datetime.now(KST)
    all_calls = []
    for label, fn in [("PNIT", parse_pnit), ("PNC", parse_pnc), ("HPNT", parse_hpnt), ("BNCT", parse_bnct)]:
        try:
            items = fn()
            print(f"{label}: parsed {len(items)} schedule rows")
            all_calls.extend(items)
        except Exception as e:
            print(f"{label}: ERROR {e}")

    active = select_active_berth_slots(all_calls, now)
    out = {
        "scene": "busan-new-port",
        "recordedAt": now.isoformat(),
        "attribution": "Official Busan New Port Terminal Berth Schedules (PNIT, PNC, HPNT, BNCT)",
        "berths": active,
    }
    out_path = Path(__file__).resolve().parent.parent / "public/scenes/busan-new-port/data/sample-berths.json"
    out_path.write_text(json.dumps(out, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Wrote {out_path} ({len(active)} active berth slots):")
    for b in active:
        print(f"  {b['terminal']:4s} {b['berth']:3s} [{b['berthStatus']:9s}] {b['name']} ({b['carrier']} / {b['route']}, {b['length']}m) {b['atb'][5:16]} -> {str(b['atd'])[5:16]}")
