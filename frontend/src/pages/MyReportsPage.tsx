import React, { useCallback, useEffect, useState } from 'react';
import { Clock, Search, ShieldCheck } from 'lucide-react';
import {
  ActionBadge,
  PlatformBadge,
  PolicyBadge,
  SeverityBadge,
  StatusBadge,
  TrustScoreBadge,
} from '../components/Badges';
import { PipelineVisualizer } from '../components/PipelineVisualizer';
import { TableSkeleton } from '../components/Skeletons';
import { useToast } from '../hooks/useToast';
import { api } from '../services/api';
import { SUPPORTED_PLATFORMS, type AuditLog, type ReportDetail, type ReportSummary } from '../types';

export function MyReportsPage() {
  const { showToast } = useToast();
  const [reports, setReports] = useState<ReportSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [platform, setPlatform] = useState('');
  const [status, setStatus] = useState('');
  const [severity, setSeverity] = useState('');
  const [loading, setLoading] = useState(true);

  const [selected, setSelected] = useState<ReportDetail | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const loadReports = useCallback(() => {
    setLoading(true);
    api
      .getReports({
        search: search || undefined,
        platform: platform || undefined,
        status: status || undefined,
        severity: severity || undefined,
        page,
        page_size: 10,
      })
      .then((res) => {
        setReports(res.items);
        setTotal(res.total);
      })
      .catch((err) => showToast(err instanceof Error ? err.message : 'Failed to load reports', 'error'))
      .finally(() => setLoading(false));
  }, [search, platform, status, severity, page, showToast]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleSelectReport = async (id: number) => {
    setLoadingDetail(true);
    try {
      const [detail, logs] = await Promise.all([api.getReportById(id), api.getReportAudit(id)]);
      setSelected(detail);
      setAuditLogs(logs);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load report details', 'error');
    } finally {
      setLoadingDetail(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">My Submitted Reports</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Search, filter, and inspect every report you submitted—including Pre-NLP trust score, Policy Section, AI probabilities, and moderator outcomes.
        </p>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search report code or content text..."
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
        </div>
        <select
          value={platform}
          onChange={(e) => {
            setPage(1);
            setPlatform(e.target.value);
          }}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
        >
          <option value="">All Platforms</option>
          {SUPPORTED_PLATFORMS.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <select
          value={severity}
          onChange={(e) => {
            setPage(1);
            setSeverity(e.target.value);
          }}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
        >
          <option value="">All Severities</option>
          <option value="Low">Low</option>
          <option value="Medium">Medium</option>
          <option value="High">High</option>
        </select>
        <select
          value={status}
          onChange={(e) => {
            setPage(1);
            setStatus(e.target.value);
          }}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
        >
          <option value="">All Statuses</option>
          <option value="PROCESSED">PROCESSED</option>
          <option value="ESCALATED">ESCALATED</option>
          <option value="REVIEWED">REVIEWED</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="p-4">
            <TableSkeleton rows={5} />
          </div>
        ) : reports.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            No matching reports found. Try adjusting filters or submitting/importing reports.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm dark:divide-slate-800">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 text-left">Report Code</th>
                  <th className="px-4 py-3 text-left">Platform</th>
                  <th className="px-4 py-3 text-left">Reported Content</th>
                  <th className="px-4 py-3 text-left">Credibility</th>
                  <th className="px-4 py-3 text-left">Policy</th>
                  <th className="px-4 py-3 text-left">Severity</th>
                  <th className="px-4 py-3 text-left">Decision</th>
                  <th className="px-4 py-3 text-left">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {reports.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => void handleSelectReport(r.id)}
                    className={`cursor-pointer transition hover:bg-indigo-50/40 dark:hover:bg-slate-800/50 ${
                      selected?.id === r.id ? 'bg-indigo-50/70 dark:bg-indigo-950/30' : ''
                    }`}
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                      {r.report_code}
                    </td>
                    <td className="px-4 py-3"><PlatformBadge platform={r.platform} /></td>
                    <td className="max-w-xs truncate px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
                      {r.content_text}
                    </td>
                    <td className="px-4 py-3"><TrustScoreBadge score={r.report_trust_score} /></td>
                    <td className="px-4 py-3"><PolicyBadge section={r.policy_section} title={r.policy_title} /></td>
                    <td className="px-4 py-3"><SeverityBadge severity={r.severity_level} /></td>
                    <td className="px-4 py-3"><ActionBadge action={r.final_action || r.recommended_action} /></td>
                    <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-500 dark:border-slate-800">
          <span>Showing {reports.length} of {total} submitted reports</span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="rounded-lg border border-slate-300 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={page * 10 >= total}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-slate-300 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Selected Report Deep-Dive */}
      {loadingDetail && <TableSkeleton rows={3} />}
      {selected && !loadingDetail && (
        <div className="space-y-4">
          <PipelineVisualizer
            classifiers={selected.model_predictions.map((p) => ({
              classifier_name: p.classifier_name,
              predicted_label: p.predicted_label,
              confidence: p.confidence,
              is_violation: p.is_violation,
              probabilities: p.probabilities_json,
              latency_ms: p.latency_ms,
            }))}
            severityLevel={selected.severity_prediction?.severity_level}
            severityScore={selected.severity_prediction?.severity_score}
            recommendedAction={selected.moderation_decision?.recommended_action}
            finalAction={selected.moderation_decision?.final_action}
            requiresHumanReview={selected.moderation_decision?.requires_human_review}
            explanation={selected.moderation_decision?.explanation_text}
            reportTrustScore={selected.report_trust_score}
            credibilityTier={selected.credibility_details_json?.credibility_tier}
            brigadingDetected={selected.credibility_details_json?.brigading_detected}
            massReportDetected={selected.credibility_details_json?.mass_report_detected}
            policySection={selected.policy_section}
            policyTitle={selected.policy_title}
          />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <ShieldCheck className="h-4 w-4 text-teal-600" />
                <span>Pre-NLP Credibility &amp; Policy Details</span>
              </div>
              {selected.credibility_details_json ? (
                <div className="mt-3 space-y-2 text-xs text-slate-700 dark:text-slate-300">
                  <p>{selected.credibility_details_json.summary}</p>
                  <div className="flex flex-wrap gap-2">
                    <span className="rounded-md bg-slate-100 px-2 py-1 dark:bg-slate-800">
                      Past Accuracy: {(selected.credibility_details_json.reporter_past_accuracy * 100).toFixed(0)}%
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-1 dark:bg-slate-800">
                      Spike Window: {selected.credibility_details_json.recent_spike_count} report(s)
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-1 dark:bg-slate-800">
                      Mass Report: {selected.credibility_details_json.mass_report_detected ? 'Yes' : 'No'}
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-1 dark:bg-slate-800">
                      Brigading: {selected.credibility_details_json.brigading_detected ? 'Suspected' : 'None'}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-400">Credibility metadata unavailable for legacy report.</p>
              )}
              {selected.reviews.length > 0 && (
                <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                  <p className="font-bold">Human Moderator Final Review</p>
                  <p className="mt-1">
                    Action: <strong>{selected.reviews[0].action_taken}</strong> — {selected.reviews[0].justification}
                  </p>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Clock className="h-4 w-4 text-indigo-600" />
                <span>Report Audit Timeline</span>
              </div>
              <div className="mt-3 max-h-48 space-y-2 overflow-y-auto text-xs">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/60"
                  >
                    <div>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">{log.event_type}</span>
                      <span className="ml-2 text-slate-400">by {log.actor_name}</span>
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {new Date(log.created_at).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
