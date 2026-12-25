/** Audit rows older than 180 days are removed by the hourly encode-worker retention pass. */
export const AUDIT_LOG_RETENTION_DAYS = 180
export const AUDIT_LOG_RETENTION_MS = AUDIT_LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000
