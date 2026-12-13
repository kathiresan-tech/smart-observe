export type PageId =
  | 'overview'
  | 'infrastructure'
  | 'collectors'
  | 'ai-insights'
  | 'incidents'
  | 'privacy'
  | 'data-protection'
  | 'activity-audit'
  | 'organizations'
  | 'settings'
  | 'admin';

export type DataMode = 'production' | 'demo';

export type TimeRange = '15m' | '1h' | '24h' | '7d' | '30d';

export type UserRole = 'owner' | 'admin' | 'analyst' | 'viewer';

export type ApiStatus =
  | 'idle'
  | 'loading'
  | 'success'
  | 'empty'
  | 'unauthorized'
  | 'unavailable'
  | 'error';

export interface ApiState<T> {
  status: ApiStatus;
  data: T | null;
  error?: string;
  statusCode?: number;
  lastUpdated?: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  organizationId: string | null;
  authProvider: 'firebase' | 'backend' | 'token' | 'demo';
  mfaEnabled?: boolean;
  lastLoginAt?: string;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  plan: string;
  status: 'active' | 'suspended' | 'trial';
  memberCount: number;
  collectorCount?: number;
  createdAt: string;
}

export interface TelemetryPoint {
  timestamp: string;
  label: string;
  cpuAvg: number;
  memoryAvg: number;
  diskAvg: number;
  networkInMbps: number;
  networkOutMbps: number;
  healthScore: number | null;
}

export interface OverviewSummary {
  hasTelemetry: boolean;
  monitoredServersCount: number;
  infrastructureHealthPct: number | null;
  activeIncidentsCount: number;
  criticalIncidentsCount: number;
  connectedCollectorsCount: number;
  totalCollectorsCount: number;
  avgCpuPct: number | null;
  avgMemoryPct: number | null;
  avgDiskPct: number | null;
  lastTelemetryAt: string | null;
  healthTrend: TelemetryPoint[];
}

export type NodeStatus = 'healthy' | 'degraded' | 'critical' | 'offline';

export interface ServerNode {
  id: string;
  hostname: string;
  ipAddress: string;
  os: string;
  architecture: string;
  region: string;
  environment: 'production' | 'staging' | 'edge' | 'development';
  status: NodeStatus;
  cpuUsage: number;
  memoryUsage: number;
  diskUsage: number;
  networkInMbps: number;
  networkOutMbps: number;
  uptimeSeconds: number;
  lastHeartbeat: string;
  collectorId: string;
  organizationId: string;
}

export type CollectorStatus = 'connected' | 'disconnected' | 'degraded' | 'pending';

export interface Collector {
  id: string;
  name: string;
  hostname: string;
  version: string;
  platform: string;
  ipAddress: string;
  status: CollectorStatus;
  metricsIntervalSec: number;
  enrolledAt: string;
  lastSeenAt: string | null;
  organizationId: string;
}

export interface EnrollmentToken {
  id: string;
  label: string;
  tokenPreview: string;
  tokenValue?: string;
  createdAt: string;
  expiresAt: string | null;
  usedCount: number;
  maxUses: number | null;
  status: 'active' | 'revoked' | 'expired';
}

export type InsightSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info';
export type InsightCategory = 'anomaly' | 'capacity' | 'security' | 'optimization';

export interface AiInsight {
  id: string;
  title: string;
  summary: string;
  category: InsightCategory;
  severity: InsightSeverity;
  confidencePct: number;
  affectedNode: string;
  detectedAt: string;
  recommendation: string;
  status: 'new' | 'acknowledged' | 'dismissed';
}

export type IncidentSeverity = 'critical' | 'high' | 'medium' | 'low';
export type IncidentStatus = 'open' | 'acknowledged' | 'resolved';

export interface Incident {
  id: string;
  title: string;
  description: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  source: string;
  affectedAsset: string;
  assignedTo: string | null;
  createdAt: string;
  updatedAt: string;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
}

export interface PrivacyConfig {
  piiRedactionEnabled: boolean;
  anonymizeIpAddresses: boolean;
  redactHostnames: boolean;
  logPayloadScrubbing: boolean;
  gdprComplianceMode: boolean;
  hipaaComplianceMode: boolean;
  telemetryRetentionDays: number;
  redactedFieldPatterns: string[];
  updatedAt: string | null;
}

export interface DlpPolicyRule {
  id: string;
  name: string;
  patternType: string;
  action: 'redact' | 'hash' | 'block' | 'alert';
  enabled: boolean;
  scope: string;
}

export interface DataProtectionConfig {
  encryptionAtRest: string;
  encryptionInTransit: string;
  kmsKeyId: string | null;
  lastKeyRotationAt: string | null;
  backupEnabled: boolean;
  backupSchedule: string;
  backupRetentionDays: number;
  dlpPolicies: DlpPolicyRule[];
  updatedAt: string | null;
}

export interface AuditEvent {
  id: string;
  timestamp: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  ipAddress: string;
  outcome: 'success' | 'denied' | 'failure';
  details: string;
}

export interface WorkspaceSettings {
  alertEmailEnabled: boolean;
  alertEmailRecipients: string;
  slackWebhookUrl: string;
  pagerDutyEnabled: boolean;
  defaultTimeRange: TimeRange;
  heartbeatTimeoutSec: number;
  sessionTimeoutMinutes: number;
  updatedAt: string | null;
}

export interface AdminUserRecord {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  organizationName: string;
  status: 'active' | 'invited' | 'disabled';
  lastLoginAt: string | null;
}

export interface AdminOverview {
  totalUsers: number;
  totalOrganizations: number;
  totalCollectors: number;
  apiStatus: string;
  backendVersion: string;
  users: AdminUserRecord[];
}
