# GAIL Gas Supply Decision Intelligence — Live Cloud Run Link

- **Service URL:** https://gail-decision-intelligence-349946979746.asia-south1.run.app
- **Stage Mode URL:** https://gail-decision-intelligence-349946979746.asia-south1.run.app/?stage=1
- **Project:** `og-agentic-ecosystem` (`349946979746`)
- **Region:** `asia-south1` (Mumbai) · **Vertex AI Live:** `us-central1`
- **Service Account:** `gail-grid-agent@og-agentic-ecosystem.iam.gserviceaccount.com`
- **Shared Data Lake:** `gs://gail-midstream-ge-demo-datalake`
- **Deployed Revision:** `gail-decision-intelligence-00002-wrp` (13 Dec 2026)

## Accessing in Browser (IAM-Protected Org Policy)
Because `og-agentic-ecosystem` restricts `allUsers` IAM binding by org policy, open locally with one command:

```bash
gcloud run services proxy gail-decision-intelligence \
  --project=og-agentic-ecosystem \
  --region=asia-south1 \
  --port=8080
```

Then open **http://localhost:8080** (or **http://localhost:8080/?stage=1** for Stage Mode) in Chrome.
