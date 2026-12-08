import "server-only";

import { createRetentionClient, retentionGatewayConfig } from "./log-retention";

/** The retention routes through the API gateway: the read key for reading and downloading, the retention key for deleting. */
export const retentionClient = createRetentionClient(
  retentionGatewayConfig({
    API_GATEWAY_URL: process.env.API_GATEWAY_URL,
    API_GATEWAY_AUDIT_READ_KEY: process.env.API_GATEWAY_AUDIT_READ_KEY,
    API_GATEWAY_AUDIT_RETENTION_KEY: process.env.API_GATEWAY_AUDIT_RETENTION_KEY,
  }),
);
