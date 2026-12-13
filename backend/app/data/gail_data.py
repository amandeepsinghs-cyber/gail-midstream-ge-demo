"""GAIL internal data loader (contract book, winter supply plan, procurement policy, SAP open POs).

Reads from gs://<GCS_DATALAKE_BUCKET>/raw/gail_internal/ and falls back to bundled sample fixtures.
Returns fresh deep copies so What-If overrides never mutate cached base state.
"""

from __future__ import annotations

import copy
import json
import logging
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict

from app.config import GAIL_MARKET_OFFLINE, GCS_DATALAKE_BUCKET

logger = logging.getLogger("gail.data")

LOCAL_DIR = Path(__file__).resolve().parent.parent.parent / "fixtures" / "gail_internal"
GCS_PREFIX = "raw/gail_internal"


@lru_cache(maxsize=8)
def _load_cached(name: str) -> Dict[str, Any]:
    if not GAIL_MARKET_OFFLINE:
        try:
            from google.cloud import storage

            blob = storage.Client().bucket(GCS_DATALAKE_BUCKET).blob(f"{GCS_PREFIX}/{name}")
            if blob.exists():
                data = json.loads(blob.download_as_text())
                data["_loaded_from"] = f"gs://{GCS_DATALAKE_BUCKET}/{GCS_PREFIX}/{name}"
                return data
        except Exception as e:
            logger.debug("Internal data %s from local sample: %s", name, e)
    with open(LOCAL_DIR / name, "r", encoding="utf-8") as f:
        data = json.load(f)
    data["_loaded_from"] = f"sample data ({name})"
    return data


def load_internal(name: str) -> Dict[str, Any]:
    return copy.deepcopy(_load_cached(name))


def contract_book() -> Dict[str, Any]:
    return load_internal("contract_book.json")


def supply_plan() -> Dict[str, Any]:
    return load_internal("winter_supply_plan.json")


def policy() -> Dict[str, Any]:
    return load_internal("procurement_policy.json")


def sap_position() -> Dict[str, Any]:
    return load_internal("sap_open_position.json")
