#!/usr/bin/env bash
# Shared by normal deployment and manual rollback.
set -euo pipefail

revision="$CONTAINER_APP--$REVISION_SUFFIX"
# Azure marks the revision Healthy a moment before it reports it as the app's latest
# ready revision, so wait for both rather than checking the second once.
ready=false
latest=""
for attempt in $(seq 1 200); do
  state=$(az containerapp revision show -g "$RESOURCE_GROUP" -n "$CONTAINER_APP" --revision "$revision" --query properties.healthState -o tsv)
  if [ "$state" = Healthy ]; then
    latest=$(az containerapp show -g "$RESOURCE_GROUP" -n "$CONTAINER_APP" --query properties.latestReadyRevisionName -o tsv)
    if [ "$latest" = "$revision" ]; then ready=true; break; fi
  fi
  sleep 3
done
if [ "$ready" != true ]; then
  echo "::error::Revision $revision did not become healthy and latest-ready within ten minutes (health: ${state:-unknown}, latest ready: ${latest:-unknown})"
  exit 1
fi
fqdn=$(az containerapp show -g "$RESOURCE_GROUP" -n "$CONTAINER_APP" --query properties.configuration.ingress.fqdn -o tsv)
curl --fail --silent --show-error --retry 6 --retry-all-errors "https://$fqdn/api/health"
bound=$(az containerapp show -g "$RESOURCE_GROUP" -n "$CONTAINER_APP" \
  --query "properties.configuration.ingress.customDomains[?name=='$PORTAL_CUSTOM_DOMAIN' && bindingType=='SniEnabled'] | length(@)" -o tsv)
if [ "$bound" != 1 ]; then
  echo "::error::$PORTAL_CUSTOM_DOMAIN is not bound (SniEnabled) to $CONTAINER_APP after the deploy"
  exit 1
fi
curl --fail --silent --show-error --retry 6 --retry-all-errors "https://$PORTAL_CUSTOM_DOMAIN/api/health"
{
  echo '### Portal deployment'
  echo "- Default address: https://$fqdn"
  echo "- Healthy revision: $revision"
  live_image=$(az containerapp revision show -g "$RESOURCE_GROUP" -n "$CONTAINER_APP" --revision "$revision" --query 'properties.template.containers[0].image' -o tsv)
  if [ "$live_image" != "$PORTAL_IMAGE" ]; then
    echo "::error::Revision $revision runs $live_image, expected $PORTAL_IMAGE"
    exit 1
  fi
  echo "- Image: $live_image"
  echo '- Replicas: min 1, max 2; 0.5 vCPU / 1 GiB'
  echo '- Previous revisions retained inactive for rollback (up to 10).'
} >> "$GITHUB_STEP_SUMMARY"
