"""Live gas & oil market data from Yahoo Finance's public chart API with 3-tier safety net.

1. Live fetch (parallel, 8 s timeout), cached in-process (15 min live / 6 h history)
2. Last saved copy in GCS (gs://<bucket>/market/)
3. Bundled fixture (backend/fixtures/latest_snapshot.json & price_history_5y.json)

Calendar-drift fix: winter_months() aligns to the reference date (DEMO_AS_OF_DATE) so Dec-26/Jan-27/Feb-27
never roll prematurely to 2027-12 in December.
"""

from __future__ import annotations

import json
import logging
import math
import os
import threading
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from app.config import GCS_DATALAKE_BUCKET, get_reference_date

logger = logging.getLogger("gail.yahoo_feed")

FIXTURES_DIR = Path(__file__).resolve().parent.parent.parent / "fixtures"
GCS_PREFIX = "market"

TICKERS: Dict[str, str] = {
    "HENRY_HUB": "NG=F",
    "TTF": "TTF=F",
    "BRENT": "BZ=F",
    "USDINR": "INR=X",
    "EURUSD": "EURUSD=X",
}
MMBTU_PER_MWH = 3.412
MMBTU_PER_BBL = 5.8
IST = timezone(timedelta(hours=5, minutes=30))

LIVE_TTL_S = 15 * 60
HISTORY_TTL_S = 6 * 3600
HTTP_TIMEOUT_S = 8

_lock = threading.Lock()
_cache: Dict[str, Tuple[float, Dict[str, Any]]] = {}


def ttf_eur_mwh_to_usd_mmbtu(eur_mwh: float, eurusd: float) -> float:
    return eur_mwh * eurusd / MMBTU_PER_MWH


def brent_to_usd_mmbtu(usd_bbl: float) -> float:
    return usd_bbl / MMBTU_PER_BBL


def _now_ist() -> str:
    return datetime.now(IST).strftime("%d %b %Y %H:%M IST")


def _offline() -> bool:
    return os.getenv("GAIL_MARKET_OFFLINE", "0") == "1"


def _fetch_chart(ticker: str, rng: str, interval: str) -> Dict[str, Any]:
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{ticker}?range={rng}&interval={interval}"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT_S) as r:
        payload = json.load(r)
    return payload["chart"]["result"][0]


def _fetch_many(rng: str, interval: str) -> Dict[str, Dict[str, Any]]:
    with ThreadPoolExecutor(max_workers=len(TICKERS)) as ex:
        futures = {k: ex.submit(_fetch_chart, t, rng, interval) for k, t in TICKERS.items()}
        return {k: f.result() for k, f in futures.items()}


def _gcs_save(name: str, data: Dict[str, Any]) -> None:
    try:
        from google.cloud import storage

        storage.Client().bucket(GCS_DATALAKE_BUCKET).blob(f"{GCS_PREFIX}/{name}").upload_from_string(
            json.dumps(data), content_type="application/json"
        )
    except Exception as e:
        logger.info("market cache not saved to GCS (%s): %s", name, e)


def _gcs_load(name: str) -> Optional[Dict[str, Any]]:
    try:
        from google.cloud import storage

        blob = storage.Client().bucket(GCS_DATALAKE_BUCKET).blob(f"{GCS_PREFIX}/{name}")
        if blob.exists():
            return json.loads(blob.download_as_text())
    except Exception as e:
        logger.info("market cache not loaded from GCS (%s): %s", name, e)
    return None


def _fixture_load(name: str) -> Dict[str, Any]:
    with open(FIXTURES_DIR / name, "r", encoding="utf-8") as f:
        return json.load(f)


def source_label(data: Dict[str, Any]) -> str:
    mode = data.get("source_mode", "live")
    as_of = data.get("as_of_ist", "")
    if mode == "live":
        return f"Live · Yahoo Finance · {as_of}"
    if mode == "last_saved":
        return f"Last live prices (Yahoo Finance) as of {as_of}"
    return f"Saved market snapshot (Yahoo Finance) as of {as_of}"


def _cached(key: str, ttl: float, build, cache_name: str) -> Dict[str, Any]:
    with _lock:
        hit = _cache.get(key)
        if hit and time.time() - hit[0] < ttl:
            return hit[1]
    try:
        if _offline():
            raise RuntimeError("offline mode")
        data = build()
        data["source_mode"] = "live"
        threading.Thread(target=_gcs_save, args=(cache_name, data), daemon=True).start()
    except Exception as e:
        logger.warning("Yahoo fetch failed for %s, using fallback: %s", key, e)
        data = None if _offline() else _gcs_load(cache_name)
        if data:
            data["source_mode"] = "last_saved"
        else:
            data = _fixture_load(cache_name)
            data["source_mode"] = "bundled"
    data["source_label"] = source_label(data)
    with _lock:
        _cache[key] = (time.time(), data)
    return data


MONTH_CODES = "FGHJKMNQUVXZ"
FUTURES_ROOTS = {"TTF": "TTF", "HENRY_HUB": "NG", "BRENT": "BZ"}


def winter_months(today: Optional[date] = None) -> List[datetime]:
    """Dec, Jan, Feb of the active winter season (calendar-safe in December too)."""
    t = today or get_reference_date()
    # Dec belongs to the current winter (Dec year -> Jan/Feb year+1), Jan/Feb belong to year-1 winter.
    year = t.year - 1 if t.month <= 2 else t.year
    return [datetime(year, 12, 1), datetime(year + 1, 1, 1), datetime(year + 1, 2, 1)]


def _series(raw: Dict[str, Any]) -> Dict[str, float]:
    ts = raw.get("timestamp") or []
    closes = raw["indicators"]["quote"][0]["close"]
    out: Dict[str, float] = {}
    for t, c in zip(ts, closes):
        if c is None or (isinstance(c, float) and math.isnan(c)):
            continue
        out[datetime.fromtimestamp(t, timezone.utc).strftime("%Y-%m-%d")] = float(c)
    return out


def _last_settlement(ticker: str) -> Optional[Tuple[float, str]]:
    try:
        raw = _fetch_chart(ticker, "1mo", "1d")
        s = _series(raw)
        if not s:
            return None
        d = max(s)
        return s[d], d
    except Exception:
        return None


def _winter_futures(front: Dict[str, float], eurusd: float) -> List[Dict[str, Any]]:
    months = winter_months()
    jobs = {
        (b, m.strftime("%Y-%m")): f"{root}{MONTH_CODES[m.month - 1]}{m.strftime('%y')}.NYM"
        for b, root in FUTURES_ROOTS.items()
        for m in months
    }
    with ThreadPoolExecutor(max_workers=len(jobs)) as ex:
        got = dict(zip(jobs, ex.map(_last_settlement, jobs.values())))
    out: List[Dict[str, Any]] = []
    for m in months:
        key = m.strftime("%Y-%m")
        row: Dict[str, Any] = {"month": key, "label": m.strftime("%b-%y")}
        for b in FUTURES_ROOTS:
            hit = got.get((b, key))
            if hit:
                row[b] = round(hit[0], 3)
                row[f"{b}_source"] = f"{jobs[(b, key)]} settle {hit[1]}"
            else:
                carry = out[-1].get(b) if out else None
                row[b] = round(carry if carry is not None else front[b], 3)
                row[f"{b}_source"] = "previous month carried (not on free feed)" if carry is not None else "front month"
        row["TTF_usd_mmbtu"] = round(ttf_eur_mwh_to_usd_mmbtu(row["TTF"], eurusd), 3)
        out.append(row)
    return out


def _build_live() -> Dict[str, Any]:
    raw = _fetch_many("5d", "1d")
    meta = {k: v["meta"] for k, v in raw.items()}

    def px(k: str) -> float:
        p = meta[k].get("regularMarketPrice")
        if p is None:
            closes = [c for c in raw[k]["indicators"]["quote"][0]["close"] if c is not None]
            p = closes[-1]
        return float(p)

    def prev(k: str) -> Optional[float]:
        closes = [c for c in raw[k]["indicators"]["quote"][0]["close"] if c is not None]
        return float(closes[-2]) if len(closes) >= 2 else None

    hh, ttf_eur, brent, inr, eur = px("HENRY_HUB"), px("TTF"), px("BRENT"), px("USDINR"), px("EURUSD")
    ttf_usd = ttf_eur_mwh_to_usd_mmbtu(ttf_eur, eur)

    def chg(k: str, now: float) -> Optional[float]:
        p = prev(k)
        return round((now / p - 1) * 100, 2) if p else None

    return {
        "as_of_ist": _now_ist(),
        "henry_hub_usd_mmbtu": round(hh, 3),
        "ttf_eur_mwh": round(ttf_eur, 3),
        "ttf_usd_mmbtu": round(ttf_usd, 3),
        "brent_usd_bbl": round(brent, 2),
        "brent_usd_mmbtu": round(brent_to_usd_mmbtu(brent), 3),
        "usdinr": round(inr, 3),
        "eurusd": round(eur, 4),
        "day_change_pct": {
            "HENRY_HUB": chg("HENRY_HUB", hh),
            "TTF": chg("TTF", ttf_eur),
            "BRENT": chg("BRENT", brent),
            "USDINR": chg("USDINR", inr),
        },
        "contracts": {k: (meta[k].get("shortName") or meta[k].get("longName") or TICKERS[k]) for k in TICKERS},
        "tickers": dict(TICKERS),
        "winter_futures": _winter_futures(front={"TTF": ttf_eur, "HENRY_HUB": hh, "BRENT": brent}, eurusd=eur),
    }


def live_snapshot() -> Dict[str, Any]:
    return dict(_cached("live", LIVE_TTL_S, _build_live, "latest_snapshot.json"))


def _build_history(years: int = 5) -> Dict[str, Any]:
    raw = _fetch_many(f"{years}y", "1wk")
    s = {k: _series(v) for k, v in raw.items()}
    eur_last = None
    rows: List[Dict[str, Any]] = []
    for d in sorted(set(s["HENRY_HUB"]) & set(s["TTF"]) & set(s["BRENT"])):
        eur_last = s["EURUSD"].get(d, eur_last)
        if eur_last is None:
            continue
        rows.append(
            {
                "date": d,
                "henry_hub": round(s["HENRY_HUB"][d], 3),
                "ttf_eur_mwh": round(s["TTF"][d], 3),
                "ttf_usd_mmbtu": round(ttf_eur_mwh_to_usd_mmbtu(s["TTF"][d], eur_last), 3),
                "brent_usd_bbl": round(s["BRENT"][d], 2),
                "brent_usd_mmbtu": round(brent_to_usd_mmbtu(s["BRENT"][d]), 3),
            }
        )
    if len(rows) < 52:
        raise ValueError(f"history too short: {len(rows)} weeks")
    return {"as_of_ist": _now_ist(), "years": years, "interval": "weekly", "rows": rows}


def price_history(years: int = 5) -> Dict[str, Any]:
    return dict(_cached(f"history_{years}", HISTORY_TTL_S, lambda: _build_history(years), "price_history_5y.json"))
