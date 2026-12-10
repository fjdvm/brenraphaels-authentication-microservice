"""Render an Azure CLI manifest to a private file; never print secret values."""
import json
import os
from pathlib import Path
import re
import sys

secrets = json.loads(os.environ['DEPLOY_SECRETS'])
keys = re.findall(r'^([A-Z_]+)=', Path('.env.production.example').read_text(), re.M)
keys.remove('NEXT_PUBLIC_APP_URL')
# Features that switch themselves off without their secret, so a deploy never waits on them:
# deleting System Logs (the manage:retention gateway key) and the retention recipients endpoint.
OPTIONAL = {'API_GATEWAY_AUDIT_RETENTION_KEY', 'RETENTION_RECIPIENTS_SECRET'}
missing = [key for key in keys + ['GHCR_PULL_TOKEN'] if key not in OPTIONAL and not secrets.get(key)]
if missing:
    sys.exit('Missing GitHub secrets: ' + ', '.join(missing))
keys = [key for key in keys if secrets.get(key)]
required = keys + ['GHCR_PULL_TOKEN']

# `az containerapp create --yaml` replaces the whole configuration, so the custom
# domain must be declared here or every deploy silently unbinds it (see #220).
custom_domain = os.environ.get('PORTAL_CUSTOM_DOMAIN', '')
certificate_id = os.environ.get('PORTAL_CERTIFICATE_ID', '')
if not custom_domain or not certificate_id:
    sys.exit('Missing PORTAL_CUSTOM_DOMAIN or PORTAL_CERTIFICATE_ID: refusing to deploy without the custom domain binding')
# Every other domain already bound to the app (the previous public domain during a
# cutover) is carried over unchanged, so a deploy never unbinds it.
try:
    existing_domains = json.loads(os.environ.get('EXISTING_CUSTOM_DOMAINS') or '[]')
except json.JSONDecodeError:
    existing_domains = None
if not isinstance(existing_domains, list):
    sys.exit('EXISTING_CUSTOM_DOMAINS must be a JSON list of the domains bound to the app')
custom_domains = [d for d in existing_domains if d.get('name') != custom_domain]
custom_domains.append({'name': custom_domain, 'bindingType': 'SniEnabled', 'certificateId': certificate_id})

def secret_name(key):
    return key.lower().replace('_', '-')

manifest = {
    'location': 'indonesiacentral',
    'properties': {
        'environmentId': os.environ['CONTAINER_ENVIRONMENT_ID'],
        'configuration': {
            'activeRevisionsMode': 'Single',
            'maxInactiveRevisions': 10,
            'secrets': [{'name': secret_name(k), 'value': secrets[k]} for k in required],
            'registries': [{'server': 'ghcr.io', 'username': os.environ['GHCR_USERNAME'],
                            'passwordSecretRef': 'ghcr-pull-token'}],
            'ingress': {'external': True, 'targetPort': 3000, 'transport': 'auto',
                        'allowInsecure': False,
                        'customDomains': custom_domains,
                        'traffic': [{'latestRevision': True, 'weight': 100}]},
        },
        'template': {
            'revisionSuffix': os.environ['REVISION_SUFFIX'],
            'containers': [{
                'name': 'portal', 'image': os.environ['PORTAL_IMAGE'],
                'resources': {'cpu': 0.5, 'memory': '1Gi'},
                'env': ([{'name': k, 'secretRef': secret_name(k)} for k in keys]
                        + [{'name': 'NEXT_PUBLIC_APP_URL', 'value': os.environ['PORTAL_PUBLIC_URL']}]),
                'probes': [{
                    'type': kind,
                    'httpGet': {'path': '/api/health', 'port': 3000, 'scheme': 'HTTP'},
                    'initialDelaySeconds': delay, 'periodSeconds': 10,
                    'timeoutSeconds': 5, 'failureThreshold': failures,
                } for kind, delay, failures in [('Startup', 5, 30), ('Readiness', 5, 3), ('Liveness', 30, 3)]],
            }],
            'scale': {'minReplicas': 1, 'maxReplicas': 2},
        },
    },
}
path = Path(sys.argv[1])
# O_EXCL prevents overwriting an existing file/symlink containing other data.
fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
with os.fdopen(fd, 'w') as output:
    json.dump(manifest, output)
