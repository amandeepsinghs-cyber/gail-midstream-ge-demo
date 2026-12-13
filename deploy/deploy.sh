#!/usr/bin/env bash
set -euo pipefail

PROJECT_ID="${GCP_PROJECT:-og-agentic-ecosystem}"
REGION="${CLOUD_RUN_REGION:-asia-south1}"
SERVICE_NAME="${CLOUD_RUN_SERVICE:-gail-decision-intelligence}"
SERVICE_ACCOUNT="${SERVICE_ACCOUNT:-gail-grid-agent@og-agentic-ecosystem.iam.gserviceaccount.com}"
GCS_BUCKET="${GCS_DATALAKE_BUCKET:-gail-midstream-ge-demo-datalake}"
LIVE_LOCATION="${VERTEX_LIVE_LOCATION:-asia-south1}"
DEMO_AS_OF_DATE="${DEMO_AS_OF_DATE:-2026-09-24}"

CMD="${1:-plan}"

case "$CMD" in
  plan)
    cat <<EOF
Cloud Run Deployment Plan
-------------------------
  Project         : $PROJECT_ID
  Region          : $REGION
  Service         : $SERVICE_NAME
  Service Account : $SERVICE_ACCOUNT
  GCS Data Lake   : gs://$GCS_BUCKET
  Vertex Live Loc : $LIVE_LOCATION
  Demo As-Of Date : $DEMO_AS_OF_DATE
  Resources       : 2 vCPU / 2Gi RAM / timeout 3600s / session-affinity / min-instances 1
EOF
    ;;
  deploy)
    gcloud run deploy "$SERVICE_NAME" \
      --project "$PROJECT_ID" \
      --region "$REGION" \
      --source . \
      --service-account "$SERVICE_ACCOUNT" \
      --labels "app=gail-decision-intelligence,env=demo,owner=amandeepsinghs" \
      --memory 2Gi \
      --cpu 2 \
      --timeout 3600 \
      --session-affinity \
      --min-instances 1 \
      --max-instances 5 \
      --allow-unauthenticated \
      --quiet \
      --set-env-vars "GCP_PROJECT=${PROJECT_ID},GCS_DATALAKE_BUCKET=${GCS_BUCKET},VERTEX_LIVE_LOCATION=${LIVE_LOCATION},DEMO_AS_OF_DATE=${DEMO_AS_OF_DATE}"
    ;;
  smoke)
    URL="$(gcloud run services describe "$SERVICE_NAME" --project "$PROJECT_ID" --region "$REGION" --format='value(status.url)')"
    echo "Smoke testing: $URL"
    curl -fsS "${URL}/health" | python3 -m json.tool
    ;;
  *)
    echo "Usage: $0 {plan|deploy|smoke}"
    exit 1
    ;;
esac
