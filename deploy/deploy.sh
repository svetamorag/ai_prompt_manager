#!/bin/bash

# Exit immediately if a command exits with a non-zero status
set -e

# Variables (Update these as needed)
PROJECT_ID="YOUR_GOOGLE_CLOUD_PROJECT_ID"
REGION="us-central1"
SERVICE_NAME="prompt-manager"
IMAGE_NAME="gcr.io/$PROJECT_ID/$SERVICE_NAME"
# Set to 'all' for testing, or 'internal-and-cloud-load-balancing' for IAP security
INGRESS="all"

# TODO: Setting ingress to 'all' makes the Cloud Run service publicly reachable on its *.run.app URL,
# potentially bypassing IAP if accessed directly. For production, change ingress to 'internal-and-cloud-load-balancing'
# and route through a GCP Load Balancer with IAP attached.

echo "🚀 Starting deployment for $SERVICE_NAME in project $PROJECT_ID..."

# Step 0: Ensure Firestore database exists
echo "📦 Checking Firestore database..."
if gcloud firestore databases list --project=$PROJECT_ID | grep -q "prompts-db"; then
  echo "Database prompts-db already exists."
else
  echo "Creating database prompts-db..."
  gcloud firestore databases create --database=prompts-db --location=$REGION --type=firestore-native --project=$PROJECT_ID
fi

# Step 1: Build the image using Cloud Build
echo "📦 Building and pushing image..."
gcloud builds submit --tag $IMAGE_NAME . --project $PROJECT_ID

# Step 2: Deploy to Cloud Run
echo "🌐 Deploying to Cloud Run..."
gcloud run deploy $SERVICE_NAME \
  --image $IMAGE_NAME \
  --platform managed \
  --region $REGION \
  --no-allow-unauthenticated \
  --project $PROJECT_ID \
  --set-env-vars PROJECT_ID=$PROJECT_ID,DEBUG_LOGS=TRUE


# Step 3: Configure Ingress
echo "🔒 Configuring ingress to $INGRESS..."
gcloud run services update $SERVICE_NAME \
  --ingress $INGRESS \
  --region $REGION \
  --project $PROJECT_ID

echo "✅ Deployment completed successfully!"
echo "Service URL: $(gcloud run services describe $SERVICE_NAME --region $REGION --project $PROJECT_ID --format='value(status.url)')"
