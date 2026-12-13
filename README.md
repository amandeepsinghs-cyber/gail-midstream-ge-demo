# GAIL Gas Supply Decision Intelligence (Cloud Run + Voice)

Voice-first executive decision intelligence web application for **GAIL (India) Limited**, built on **Cloud Run** + **Vertex AI Gemini Live API** (`en-IN` / `hi-IN` / Hinglish).

> **GAIL internal data (🏢) + live outside market & news (🌐) → risk-checked Monte Carlo decision → human-approved SAP action**

- **Feature specification:** [FEATURE.md](FEATURE.md)
- **Step-by-step build plan:** [BUILD.md](BUILD.md)
- **GCP Project:** `og-agentic-ecosystem` (`asia-south1` Cloud Run · `us-central1` Vertex AI Gemini Live)
- **Shared Data Lake:** `gs://gail-midstream-ge-demo-datalake`

## Local Quickstart (once Steps 1–3 are implemented)

```bash
./run_local.sh
```

- Backend API & WebSocket: `http://localhost:8000` (`/docs`, `/health`, `/ws/live`)
- Frontend dev server: `http://localhost:5173`

## Deployment

```bash
./deploy/deploy.sh plan     # review Cloud Run deployment configuration
./deploy/deploy.sh deploy   # build & deploy single container to Cloud Run
./deploy/deploy.sh smoke    # verify /health and core endpoints
```
