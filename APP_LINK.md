# GAIL Gas Supply Decision Intelligence — Live Cloud Run Link

- **Service URL:** https://gail-decision-intelligence-349946979746.asia-south1.run.app
- **Stage Mode URL:** https://gail-decision-intelligence-349946979746.asia-south1.run.app/?stage=1
- **Project:** `og-agentic-ecosystem` (`349946979746`)
- **Region:** `asia-south1` (Mumbai) · **Vertex AI Live:** `asia-south1` (`gemini-3.8-live`)
- **Service Account:** `gail-grid-agent@og-agentic-ecosystem.iam.gserviceaccount.com`
- **Shared Data Lake:** `gs://gail-midstream-ge-demo-datalake`
- **Deployed Revision:** `gail-decision-intelligence-00005-9qp` (13 Dec 2026)

## Accessing in Browser (Cloud Run IAP Enabled)
Open directly in Chrome while signed in to **`admin@amandeepsinghs.altostrat.com`**:
- **App:** https://gail-decision-intelligence-349946979746.asia-south1.run.app
- **Stage Mode:** https://gail-decision-intelligence-349946979746.asia-south1.run.app/?stage=1

To grant another user access:
```bash
gcloud beta iap web add-iam-policy-binding \
  --resource-type=cloud-run --region=asia-south1 \
  --service=gail-decision-intelligence --project=og-agentic-ecosystem \
  --member="user:<email>" --role="roles/iap.httpsResourceAccessor"
```
