# Multi-stage Cloud Run build: Vite React frontend + Python 3.11 FastAPI/Gemini Live backend

FROM node:20-slim AS frontend-builder
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json* ./
# Rewrite any Corp Airlock proxy URLs in lockfile to public npmjs registry for Cloud Build
RUN if [ -f package-lock.json ]; then \
      sed -i -E 's#"resolved": "https?://airlock-proxy\.uplink\.goog(:[0-9]+)?/npm/[^/]+/[^/]+/#"resolved": "https://registry.npmjs.org/#' package-lock.json; \
      sed -i -E 's#(registry\.npmjs\.org/@[^/]+/[^/]+/-/)@[^/]+/#\1#' package-lock.json; \
      npm config set registry https://registry.npmjs.org/ && npm ci --no-audit --no-fund; \
    else \
      npm config set registry https://registry.npmjs.org/ && npm install --no-audit --no-fund; \
    fi
COPY frontend/ ./
RUN npm run build && test -f dist/index.html

FROM python:3.11-slim AS runtime
WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8080

RUN apt-get update && apt-get install -y --no-install-recommends build-essential && rm -rf /var/lib/apt/lists/*

COPY backend/pyproject.toml ./
COPY backend/app ./app
COPY backend/fixtures ./fixtures
RUN pip install --no-cache-dir --upgrade pip && pip install --no-cache-dir .

COPY --from=frontend-builder /frontend/dist ./static

EXPOSE 8080
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8080} --ws-ping-interval 20 --proxy-headers --forwarded-allow-ips '*'"]
