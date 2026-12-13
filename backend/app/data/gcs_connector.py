"""GCS Data Lake connector for gs://gail-midstream-ge-demo-datalake/ with local fixture fallback."""

from __future__ import annotations

import io
import json
import logging
from pathlib import Path
from typing import Any, Dict, Optional

import pandas as pd

from app.config import GAIL_MARKET_OFFLINE, GCS_DATALAKE_BUCKET

logger = logging.getLogger("gail.gcs_connector")

BACKEND_DIR = Path(__file__).resolve().parent.parent.parent
LOCAL_FIXTURES_DIR = BACKEND_DIR / "fixtures"
LOCAL_ARTIFACTS_DIR = BACKEND_DIR / "output_artifacts"


def load_scada_telemetry(filename: str = "gail_hvj_scada_telemetry_72h.csv") -> pd.DataFrame:
    if not GAIL_MARKET_OFFLINE:
        try:
            from google.cloud import storage

            blob = storage.Client().bucket(GCS_DATALAKE_BUCKET).blob(f"raw/scada/{filename}")
            if blob.exists():
                return pd.read_csv(io.BytesIO(blob.download_as_bytes()))
        except Exception as e:
            logger.debug("Falling back to local SCADA fixture (%s): %s", filename, e)
    return pd.read_csv(LOCAL_FIXTURES_DIR / filename)


def load_nominations(filename: str = "customer_nominations_24h.json") -> Dict[str, Any]:
    if not GAIL_MARKET_OFFLINE:
        try:
            from google.cloud import storage

            blob = storage.Client().bucket(GCS_DATALAKE_BUCKET).blob(f"raw/customer_nominations/{filename}")
            if blob.exists():
                return json.loads(blob.download_as_text())
        except Exception as e:
            logger.debug("Falling back to local nominations fixture (%s): %s", filename, e)
    with open(LOCAL_FIXTURES_DIR / filename, "r", encoding="utf-8") as f:
        return json.load(f)


def publish_executive_report_to_gcs(html_content: str, filename: str) -> Optional[str]:
    """Publish approval memo HTML to gs://<bucket>/curated/executive_reports/<filename>."""
    if GAIL_MARKET_OFFLINE:
        return None
    web_url = f"https://storage.cloud.google.com/{GCS_DATALAKE_BUCKET}/curated/executive_reports/{filename}"
    try:
        from google.cloud import storage

        blob = storage.Client().bucket(GCS_DATALAKE_BUCKET).blob(f"curated/executive_reports/{filename}")
        blob.upload_from_string(html_content, content_type="text/html")
        logger.info("Published approval memo to GCS: %s", web_url)
        return web_url
    except Exception as e:
        logger.warning("Could not publish memo to GCS (%s): %s", filename, e)
        return None
