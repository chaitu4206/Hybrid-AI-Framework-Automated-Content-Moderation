import type {
  AuditLog,
  BulkImportResponse,
  DashboardAnalytics,
  DecisionThresholds,
  FeedbackRecord,
  ModelVersion,
  PaginatedReports,
  Platform,
  PolicyCatalogEntry,
  ReportDetail,
  User,
} from '../types';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1';

const TOKEN_KEY = 'hybrid_moderation_auth_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let detail = `Request failed with status ${res.status}`;
    try {
      const errBody = await res.json();
      if (errBody?.detail) {
        detail = typeof errBody.detail === 'string' ? errBody.detail : JSON.stringify(errBody.detail);
      }
    } catch {
      // keep default detail
    }
    if (res.status === 401 && path !== '/auth/login') {
      setStoredToken(null);
    }
    throw new Error(detail);
  }

  return res.json() as Promise<T>;
}

export const api = {
  login: (username: string, password: string) =>
    request<{ access_token: string; token_type: string; user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  register: (payload: { username: string; email: string; full_name: string; password: string }) =>
    request<{ access_token: string; token_type: string; user: User }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: () => request<{ message: string }>('/auth/logout', { method: 'POST' }),
  me: () => request<User>('/auth/me'),

  getDashboardAnalytics: () => request<DashboardAnalytics>('/analytics/dashboard'),
  getModerationTrends: () =>
    request<{ daily_trends: Array<Record<string, string | number>> }>('/analytics/trends'),

  getReports: (params: Record<string, string | number | undefined>) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    return request<PaginatedReports>(`/reports?${qs.toString()}`);
  },
  batchCreateReports: (items: Array<{ platform: Platform; external_content_id?: string; content_text: string }>) =>
    request<import('../types').ReportSummary[]>('/reports/batch', {
      method: 'POST',
      body: JSON.stringify({ items }),
    }),
  importReportsFile: async (file: File): Promise<BulkImportResponse> => {
    const token = getStoredToken();
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch(`${API_BASE}/reports/import`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    });
    if (!res.ok) {
      let detail = `Import failed with status ${res.status}`;
      try {
        const errBody = await res.json();
        if (errBody?.detail) {
          detail = typeof errBody.detail === 'string' ? errBody.detail : JSON.stringify(errBody.detail);
        }
      } catch {
        // keep default detail
      }
      throw new Error(detail);
    }
    return res.json() as Promise<BulkImportResponse>;
  },
  downloadExport: async (endpoint: string, filename: string) => {
    const token = getStoredToken();
    const res = await fetch(`${API_BASE}${endpoint}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error(`Export failed (${res.status})`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
  getReportById: (id: number | string) => request<ReportDetail>(`/reports/${id}`),
  createReport: (payload: {
    platform: Platform;
    external_content_id: string;
    content_text: string;
    report_reason?: string;
    reporter_ref: string;
    reporter_credibility?: number | null;
    auto_analyze?: boolean;
  }) =>
    request<ReportDetail>('/reports', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateReportStatus: (id: number, status: string, reason?: string) =>
    request<ReportDetail>(`/reports/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reason }),
    }),
  getReportAudit: (id: number | string) => request<AuditLog[]>(`/reports/${id}/audit`),

  analyzeText: (payload: {
    text: string;
    report_count: number;
    reporter_credibility: number;
    repeated_reporting_pattern: number;
    recent_spike_count?: number;
    reporter_recent_burst_count?: number;
    platform?: string;
    report_reason?: string;
  }) =>
    request<{
      ingestion_context?: Record<string, unknown>;
      credibility?: Record<string, unknown>;
      pipeline: Record<string, unknown>;
      policy_mapping?: Record<string, unknown>;
      severity: Record<string, unknown>;
      decision: Record<string, unknown>;
    }>('/ai/analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getPolicies: () => request<PolicyCatalogEntry[]>('/ai/policies'),
  reclassifyReport: (id: number) =>
    request<Record<string, unknown>>(`/ai/classify/${id}`, { method: 'POST' }),
  getEvaluationSummary: () => request<Record<string, unknown>>('/ai/evaluation'),

  getModerationQueue: (params: { filter_type?: string; page?: number; page_size?: number }) => {
    const qs = new URLSearchParams();
    if (params.filter_type) qs.set('filter_type', params.filter_type);
    if (params.page) qs.set('page', String(params.page));
    if (params.page_size) qs.set('page_size', String(params.page_size));
    return request<PaginatedReports>(`/moderation/queue?${qs.toString()}`);
  },
  submitModeratorDecision: (
    reportId: number,
    payload: {
      action_taken: string;
      justification: string;
      moderator_comment?: string;
      corrected_category?: string;
      feedback_target_module?: string;
      feedback_corrected_label?: string;
    },
  ) =>
    request<ReportDetail>(`/moderation/reports/${reportId}/decision`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getAuditLogs: (params: { event_type?: string; report_id?: string; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params.event_type) qs.set('event_type', params.event_type);
    if (params.report_id) qs.set('report_id', params.report_id);
    if (params.limit) qs.set('limit', String(params.limit));
    return request<AuditLog[]>(`/auditing/logs?${qs.toString()}`);
  },

  getFeedback: (targetModule?: string) => {
    const qs = targetModule ? `?target_module=${encodeURIComponent(targetModule)}` : '';
    return request<FeedbackRecord[]>(`/retraining/feedback${qs}`);
  },
  getModelVersions: (moduleName?: string) => {
    const qs = moduleName ? `?module_name=${encodeURIComponent(moduleName)}` : '';
    return request<ModelVersion[]>(`/retraining/versions${qs}`);
  },
  startRetraining: (payload: {
    target_module: string;
    dataset_version?: string;
    auto_promote_if_better?: boolean;
  }) =>
    request<{ model_version: ModelVersion; retraining_report: Record<string, unknown> }>(
      '/retraining/start',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),
  promoteVersion: (versionId: number) =>
    request<ModelVersion>(`/retraining/versions/${versionId}/promote`, { method: 'POST' }),

  getThresholds: () => request<DecisionThresholds>('/settings/thresholds'),
  updateThresholds: (updates: Partial<DecisionThresholds>) =>
    request<DecisionThresholds>('/settings/thresholds', {
      method: 'PUT',
      body: JSON.stringify(updates),
    }),
};
