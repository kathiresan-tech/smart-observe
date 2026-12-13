import type {
  AdminOverview,
  AiInsight,
  ApiState,
  AuditEvent,
  Collector,
  DataProtectionConfig,
  EnrollmentToken,
  Incident,
  Organization,
  OverviewSummary,
  PrivacyConfig,
  ServerNode,
  TimeRange,
  UserProfile,
  UserRole,
  WorkspaceSettings,
} from '../types/veilops';

export const DEFAULT_API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') ||
  'http://127.0.0.1:8002';

export interface RequestContext {
  token: string | null;
  organizationId: string | null;
}

const REQUEST_TIMEOUT_MS = 12000;

async function apiRequest<T>(
  path: string,
  ctx: RequestContext,
  options: RequestInit = {}
): Promise<ApiState<T>> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (ctx.token) {
    headers.set('Authorization', `Bearer ${ctx.token}`);
  }
  if (ctx.organizationId) {
    headers.set('X-Organization-Id', ctx.organizationId);
  }

  try {
    const response = await fetch(`${DEFAULT_API_BASE_URL}${path}`, {
      ...options,
      headers,
      signal: controller.signal,
    });

    window.clearTimeout(timer);
    const nowIso = new Date().toISOString();

    if (response.status === 401 || response.status === 403) {
      let message =
        response.status === 401
          ? 'Authentication required to access this VEILOPS resource.'
          : 'You do not have permission to view or modify this resource.';
      try {
        const errBody = await response.json();
        if (errBody?.message || errBody?.error) {
          message = errBody.message || errBody.error;
        }
      } catch {
        // ignore non-JSON error body
      }
      return {
        status: 'unauthorized',
        data: null,
        statusCode: response.status,
        error: message,
        lastUpdated: nowIso,
      };
    }

    if (response.status === 404 || response.status === 405 || response.status === 501) {
      return {
        status: 'unavailable',
        data: null,
        statusCode: response.status,
        error: `Endpoint ${path} is unavailable on the backend (${response.status}).`,
        lastUpdated: nowIso,
      };
    }

    if (!response.ok) {
      let message = `Backend returned HTTP ${response.status}.`;
      try {
        const errBody = await response.json();
        if (errBody?.message || errBody?.error) {
          message = errBody.message || errBody.error;
        }
      } catch {
        // ignore parse failure
      }
      return {
        status: 'error',
        data: null,
        statusCode: response.status,
        error: message,
        lastUpdated: nowIso,
      };
    }

    if (response.status === 204) {
      return {
        status: 'empty',
        data: null,
        statusCode: 204,
        lastUpdated: nowIso,
      };
    }

    const payload = (await response.json()) as T;
    return {
      status: 'success',
      data: payload,
      statusCode: response.status,
      lastUpdated: nowIso,
    };
  } catch (err) {
    window.clearTimeout(timer);
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    return {
      status: 'error',
      data: null,
      error: isAbort
        ? `Request to ${DEFAULT_API_BASE_URL}${path} timed out after ${REQUEST_TIMEOUT_MS / 1000}s.`
        : `Unable to reach VEILOPS backend at ${DEFAULT_API_BASE_URL}. Verify network access, CORS policy, and server availability.`,
      lastUpdated: new Date().toISOString(),
    };
  }
}

function normalizeArray<T>(raw: unknown): T[] {
  if (Array.isArray(raw)) return raw as T[];
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.items)) return obj.items as T[];
    if (Array.isArray(obj.data)) return obj.data as T[];
    if (Array.isArray(obj.results)) return obj.results as T[];
    if (Array.isArray(obj.records)) return obj.records as T[];
  }
  return [];
}

function toArrayState<T>(res: ApiState<unknown>): ApiState<T[]> {
  if (res.status !== 'success') {
    return {
      status: res.status,
      data: null,
      error: res.error,
      statusCode: res.statusCode,
      lastUpdated: res.lastUpdated,
    };
  }
  const list = normalizeArray<T>(res.data);
  if (list.length === 0) {
    return {
      status: 'empty',
      data: [],
      statusCode: res.statusCode,
      lastUpdated: res.lastUpdated,
    };
  }
  return {
    status: 'success',
    data: list,
    statusCode: res.statusCode,
    lastUpdated: res.lastUpdated,
  };
}

export const veilopsApi = {
  async checkHealth(): Promise<{
    reachable: boolean;
    latencyMs: number | null;
    statusCode?: number;
    message: string;
  }> {
    const started = performance.now();
    try {
      const res = await fetch(`${DEFAULT_API_BASE_URL}/health`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      const latencyMs = Math.round(performance.now() - started);
      if (res.ok) {
        return {
          reachable: true,
          latencyMs,
          statusCode: res.status,
          message: `Connected (${res.status})`,
        };
      }
      return {
        reachable: true,
        latencyMs,
        statusCode: res.status,
        message: `Backend responded with HTTP ${res.status}`,
      };
    } catch {
      return {
        reachable: false,
        latencyMs: null,
        message: `Unable to connect to ${DEFAULT_API_BASE_URL}`,
      };
    }
  },

  async loginWithCredentials(
    email: string,
    password: string
  ): Promise<ApiState<{ token: string; user: UserProfile }>> {
    return apiRequest<{ token: string; user: UserProfile }>(
      '/api/auth/login',
      { token: null, organizationId: null },
      {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }
    );
  },

  async getCurrentUser(ctx: RequestContext): Promise<ApiState<UserProfile>> {
    return apiRequest<UserProfile>('/api/auth/me', ctx);
  },

  async getOverview(
    ctx: RequestContext,
    timeRange: TimeRange
  ): Promise<ApiState<OverviewSummary>> {
    const res = await apiRequest<OverviewSummary>(
      `/api/overview?range=${encodeURIComponent(timeRange)}`,
      ctx
    );
    if (res.status !== 'success' || !res.data) return res;

    const d = res.data;
    const hasRealMonitoring =
      Boolean(d.hasTelemetry) ||
      d.monitoredServersCount > 0 ||
      d.connectedCollectorsCount > 0 ||
      d.totalCollectorsCount > 0 ||
      (Array.isArray(d.healthTrend) && d.healthTrend.length > 0);

    if (!hasRealMonitoring) {
      return {
        status: 'empty',
        data: d,
        statusCode: res.statusCode,
        lastUpdated: res.lastUpdated,
      };
    }
    return res;
  },

  async getInfrastructure(ctx: RequestContext): Promise<ApiState<ServerNode[]>> {
    const res = await apiRequest<unknown>('/api/infrastructure', ctx);
    return toArrayState<ServerNode>(res);
  },

  async getCollectors(ctx: RequestContext): Promise<ApiState<Collector[]>> {
    const res = await apiRequest<unknown>('/api/collectors', ctx);
    return toArrayState<Collector>(res);
  },

  async getEnrollmentTokens(
    ctx: RequestContext
  ): Promise<ApiState<EnrollmentToken[]>> {
    const res = await apiRequest<unknown>('/api/collectors/tokens', ctx);
    return toArrayState<EnrollmentToken>(res);
  },

  async createEnrollmentToken(
    ctx: RequestContext,
    payload: { label: string; expiresInHours: number; maxUses: number | null }
  ): Promise<ApiState<EnrollmentToken>> {
    return apiRequest<EnrollmentToken>('/api/collectors/tokens', ctx, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async revokeEnrollmentToken(
    ctx: RequestContext,
    tokenId: string
  ): Promise<ApiState<void>> {
    return apiRequest<void>(
      `/api/collectors/tokens/${encodeURIComponent(tokenId)}`,
      ctx,
      { method: 'DELETE' }
    );
  },

  async removeCollector(
    ctx: RequestContext,
    collectorId: string
  ): Promise<ApiState<void>> {
    return apiRequest<void>(
      `/api/collectors/${encodeURIComponent(collectorId)}`,
      ctx,
      { method: 'DELETE' }
    );
  },

  async getAiInsights(
    ctx: RequestContext,
    timeRange: TimeRange
  ): Promise<ApiState<AiInsight[]>> {
    const res = await apiRequest<unknown>(
      `/api/ai-insights?range=${encodeURIComponent(timeRange)}`,
      ctx
    );
    return toArrayState<AiInsight>(res);
  },

  async updateAiInsightStatus(
    ctx: RequestContext,
    insightId: string,
    status: 'acknowledged' | 'dismissed'
  ): Promise<ApiState<AiInsight>> {
    return apiRequest<AiInsight>(
      `/api/ai-insights/${encodeURIComponent(insightId)}`,
      ctx,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }
    );
  },

  async getIncidents(ctx: RequestContext): Promise<ApiState<Incident[]>> {
    const res = await apiRequest<unknown>('/api/incidents', ctx);
    return toArrayState<Incident>(res);
  },

  async createIncident(
    ctx: RequestContext,
    payload: {
      title: string;
      description: string;
      severity: Incident['severity'];
      affectedAsset: string;
    }
  ): Promise<ApiState<Incident>> {
    return apiRequest<Incident>('/api/incidents', ctx, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateIncident(
    ctx: RequestContext,
    incidentId: string,
    patch: Partial<Pick<Incident, 'status' | 'assignedTo'>>
  ): Promise<ApiState<Incident>> {
    return apiRequest<Incident>(
      `/api/incidents/${encodeURIComponent(incidentId)}`,
      ctx,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    );
  },

  async getPrivacyConfig(ctx: RequestContext): Promise<ApiState<PrivacyConfig>> {
    return apiRequest<PrivacyConfig>('/api/privacy', ctx);
  },

  async updatePrivacyConfig(
    ctx: RequestContext,
    config: PrivacyConfig
  ): Promise<ApiState<PrivacyConfig>> {
    return apiRequest<PrivacyConfig>('/api/privacy', ctx, {
      method: 'PUT',
      body: JSON.stringify(config),
    });
  },

  async getDataProtectionConfig(
    ctx: RequestContext
  ): Promise<ApiState<DataProtectionConfig>> {
    return apiRequest<DataProtectionConfig>('/api/data-protection', ctx);
  },

  async updateDataProtectionConfig(
    ctx: RequestContext,
    config: DataProtectionConfig
  ): Promise<ApiState<DataProtectionConfig>> {
    return apiRequest<DataProtectionConfig>('/api/data-protection', ctx, {
      method: 'PUT',
      body: JSON.stringify(config),
    });
  },

  async rotateEncryptionKey(
    ctx: RequestContext
  ): Promise<ApiState<DataProtectionConfig>> {
    return apiRequest<DataProtectionConfig>(
      '/api/data-protection/rotate-key',
      ctx,
      { method: 'POST' }
    );
  },

  async getAuditEvents(
    ctx: RequestContext,
    timeRange: TimeRange
  ): Promise<ApiState<AuditEvent[]>> {
    const res = await apiRequest<unknown>(
      `/api/audit-logs?range=${encodeURIComponent(timeRange)}`,
      ctx
    );
    return toArrayState<AuditEvent>(res);
  },

  async getOrganizations(
    ctx: RequestContext
  ): Promise<ApiState<Organization[]>> {
    const res = await apiRequest<unknown>('/api/organizations', ctx);
    return toArrayState<Organization>(res);
  },

  async createOrganization(
    ctx: RequestContext,
    payload: { name: string; slug: string }
  ): Promise<ApiState<Organization>> {
    return apiRequest<Organization>('/api/organizations', ctx, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getSettings(ctx: RequestContext): Promise<ApiState<WorkspaceSettings>> {
    return apiRequest<WorkspaceSettings>('/api/settings', ctx);
  },

  async updateSettings(
    ctx: RequestContext,
    settings: WorkspaceSettings
  ): Promise<ApiState<WorkspaceSettings>> {
    return apiRequest<WorkspaceSettings>('/api/settings', ctx, {
      method: 'PUT',
      body: JSON.stringify(settings),
    });
  },

  async getAdminOverview(ctx: RequestContext): Promise<ApiState<AdminOverview>> {
    return apiRequest<AdminOverview>('/api/admin/overview', ctx);
  },

  async updateAdminUserRole(
    ctx: RequestContext,
    userId: string,
    role: UserRole
  ): Promise<ApiState<void>> {
    return apiRequest<void>(
      `/api/admin/users/${encodeURIComponent(userId)}/role`,
      ctx,
      {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      }
    );
  },
};
