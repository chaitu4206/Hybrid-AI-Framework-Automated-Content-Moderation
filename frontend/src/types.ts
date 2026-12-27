export const SUPPORTED_PLATFORMS = [
  'X',
  'YouTube',
  'Reddit',
  'Instagram',
  'Facebook',
  'TikTok',
  'Discord',
  'Telegram',
  'Other',
] as const;

export type Platform = (typeof SUPPORTED_PLATFORMS)[number];
export type ActionType = 'ALLOW' | 'WARN' | 'REMOVE' | 'ESCALATE';
export type ReportStatus = 'PENDING' | 'PROCESSED' | 'ESCALATED' | 'REVIEWED' | 'DISMISSED';

export interface User {
  id: number;
  username: string;
  email: string;
  full_name: string;
  role: 'user' | 'admin' | 'moderator' | 'analyst';
  is_active: boolean;
  created_at: string;
}

export interface ModelPrediction {
  id: number;
  classifier_name: string;
  predicted_label: string;
  confidence: number;
  is_violation: boolean;
  probabilities_json: Record<string, number>;
  detected_sublabels_json: string[];
  thresholds_json?: Record<string, number> | null;
  model_version: string;
  latency_ms: number;
  created_at: string;
}

export interface SeverityPrediction {
  id: number;
  severity_level: 'Low' | 'Medium' | 'High';
  severity_score: number;
  probabilities_json: Record<string, number>;
  feature_vector_json: Record<string, number>;
  contextual_guard_applied: boolean;
  model_version: string;
  created_at: string;
}

export interface CredibilityDetails {
  report_trust_score: number;
  credibility_tier: string;
  reporter_past_accuracy: number;
  report_count: number;
  recent_spike_count: number;
  reporter_recent_burst_count: number;
  mass_report_detected: boolean;
  brigading_detected: boolean;
  signals: string[];
  summary: string;
}

export interface PolicyCatalogEntry {
  policy_section: string;
  policy_title: string;
  violation_category: string;
  description: string;
  default_enforcement: string;
  confidence?: number;
  source_module?: string;
}

export interface ModerationDecision {
  id: number;
  recommended_action: ActionType;
  final_action: ActionType;
  confidence_summary: number;
  requires_human_review: boolean;
  review_triggers_json: string[];
  reasons_json: string[];
  explanation_text: string;
  thresholds_snapshot_json: Record<string, unknown>;
  policy_section?: string | null;
  policy_title?: string | null;
  mapped_policies_json?: PolicyCatalogEntry[] | null;
  is_overridden: boolean;
  decided_at: string;
  updated_at: string;
}

export interface ModeratorReview {
  id: number;
  report_id: number;
  reviewer_id: number;
  action_taken: ActionType;
  previous_recommended_action: ActionType;
  is_override: boolean;
  corrected_category?: string | null;
  moderator_comment?: string | null;
  justification: string;
  reviewed_at: string;
}

export interface ReportSummary {
  id: number;
  report_code: string;
  content_id: number;
  platform: Platform;
  external_content_id: string;
  content_text: string;
  report_reason: string;
  reporter_ref: string;
  reporter_credibility?: number | null;
  report_count: number;
  status: ReportStatus;
  priority_score: number;
  is_duplicate: boolean;
  report_trust_score?: number | null;
  credibility_details_json?: CredibilityDetails | null;
  created_at: string;
  updated_at: string;
  severity_level?: 'Low' | 'Medium' | 'High' | null;
  severity_score?: number | null;
  recommended_action?: ActionType | null;
  final_action?: ActionType | null;
  requires_human_review: boolean;
  violation_categories: string[];
  policy_section?: string | null;
  policy_title?: string | null;
  max_confidence?: number | null;
}

export interface BulkImportResponse {
  filename: string;
  file_format: 'csv' | 'json' | 'batch';
  total_imported: number;
  escalated_count: number;
  avg_trust_score: number;
  counts_by_action: Record<string, number>;
  counts_by_platform: Record<string, number>;
  items: ReportSummary[];
}

export interface ReportDetail extends ReportSummary {
  model_predictions: ModelPrediction[];
  severity_prediction?: SeverityPrediction | null;
  moderation_decision?: ModerationDecision | null;
  reviews: ModeratorReview[];
}

export interface PaginatedReports {
  items: ReportSummary[];
  total: number;
  page: number;
  page_size: number;
}

export interface AuditLog {
  id: number;
  report_id?: number | null;
  entity_type: string;
  entity_id: string;
  actor_id?: number | null;
  actor_name: string;
  event_type: string;
  previous_status?: string | null;
  new_status?: string | null;
  details_json: Record<string, unknown>;
  created_at: string;
}

export interface FeedbackRecord {
  id: number;
  review_id: number;
  report_id: number;
  content_text: string;
  target_module: string;
  original_label: string;
  corrected_label: string;
  is_reviewed: boolean;
  is_validated: boolean;
  dataset_version?: string | null;
  used_in_retraining: boolean;
  created_at: string;
}

export interface ModelVersion {
  id: number;
  module_name: string;
  version_tag: string;
  artifact_path: string;
  metrics_json: Record<string, unknown>;
  dataset_version?: string | null;
  is_production: boolean;
  validation_status: string;
  approved_by?: number | null;
  notes?: string | null;
  trained_at: string;
}

export interface DashboardAnalytics {
  totals: {
    total_reports: number;
    pending_reports: number;
    processed_reports: number;
    escalated_reports: number;
    reviewed_reports: number;
    high_severity_reports: number;
    override_count: number;
  };
  platform_distribution: Array<{ platform: string; count: number }>;
  violation_distribution: Array<{ category: string; count: number }>;
  severity_distribution: Array<{ severity: string; count: number }>;
  decision_distribution: Array<{ action: string; count: number }>;
}

export interface DecisionThresholds {
  low_confidence_threshold: number;
  warn_confidence_threshold: number;
  auto_remove_confidence_threshold: number;
  disagreement_escalation_threshold: number;
  high_report_volume_escalation: number;
  contextual_review_categories: string[];
  severe_auto_remove_categories: string[];
}
