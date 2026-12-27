import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { ActionBadge, PlatformBadge, PolicyBadge, SeverityBadge, StatusBadge, TrustScoreBadge } from '../components/Badges';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PipelineVisualizer } from '../components/PipelineVisualizer';
import { TableSkeleton } from '../components/Skeletons';
import { useToast } from '../hooks/useToast';
import { api } from '../services/api';
import type { ActionType, AuditLog, ReportDetail } from '../types';

export function ReportDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { showToast } = useToast();
  const [report, setReport] = useState<ReportDetail | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [actionTaken, setActionTaken] = useState<ActionType>('ALLOW');
  const [justification, setJustification] = useState('');
  const [comment, setComment] = useState('');
  const [fbModule, setFbModule] = useState('');
  const [fbLabel, setFbLabel] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(() => {
    if (!id) return;
    setLoading(true);
    Promise.all([api.getReportById(id), api.getReportAudit(id)])
      .then(([rep, logs]) => {
        setReport(rep);
        setAuditLogs(logs);
        if (rep.moderation_decision) {
          setActionTaken(rep.moderation_decision.recommended_action);
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load report'))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSubmitDecision = async () => {
    if (!report) return;
    setBusy(true);
    try {
      await api.submitModeratorDecision(report.id, {
        action_taken: actionTaken,
        justification,
        moderator_comment: comment || undefined,
        feedback_target_module: fbModule || undefined,
        feedback_corrected_label: fbLabel || undefined,
      });
      setConfirmOpen(false);
      setJustification('');
      setComment('');
      showToast(`Decision ${actionTaken} saved for ${report.report_code}`, 'success');
      loadData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Decision submission failed';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRerunAI = async () => {
    if (!report) return;
    setBusy(true);
    try {
      await api.reclassifyReport(report.id);
      showToast('AI pipeline re-executed.', 'info');
      loadData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Reclassification failed';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <TableSkeleton rows={6} />;
  if (error || !report) {
    return <div className="rounded-xl bg-rose-50 p-6 text-sm text-rose-700">{error || 'Report not found'}</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            to="/reports"
            className="rounded-xl border border-slate-300 bg-white p-2 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
          >
            <ArrowLeft className="h-4 w-4 text-slate-700 dark:text-slate-300" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-mono text-xl font-bold text-slate-900 dark:text-white">{report.report_code}</h1>
              <PlatformBadge platform={report.platform} />
              <StatusBadge status={report.status} />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Content ID: {report.external_content_id} • Reports on item: {report.report_count} • Priority:{' '}
              {report.priority_score}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleRerunAI}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Re-run AI Analysis
        </button>
      </div>

      {/* Pipeline Visualizer + Radar */}
      {report.model_predictions.length > 0 && (
        <PipelineVisualizer
          classifiers={report.model_predictions.map((p) => ({
            classifier_name: p.classifier_name,
            predicted_label: p.predicted_label,
            confidence: p.confidence,
            is_violation: p.is_violation,
            probabilities: p.probabilities_json,
            latency_ms: p.latency_ms,
          }))}
          severityLevel={report.severity_prediction?.severity_level}
          severityScore={report.severity_prediction?.severity_score}
          recommendedAction={report.moderation_decision?.recommended_action}
          finalAction={report.moderation_decision?.final_action}
          requiresHumanReview={report.moderation_decision?.requires_human_review}
          explanation={report.moderation_decision?.explanation_text}
          reportTrustScore={report.report_trust_score}
          credibilityTier={report.credibility_details_json?.credibility_tier}
          brigadingDetected={report.credibility_details_json?.brigading_detected}
          massReportDetected={report.credibility_details_json?.mass_report_detected}
          policySection={report.policy_section}
          policyTitle={report.policy_title}
        />
      )}

      {/* Reported text + Decision summary */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Reported Text</h2>
          <p className="mt-3 rounded-xl bg-slate-50 p-4 text-sm leading-relaxed text-slate-800 dark:bg-slate-950/60 dark:text-slate-200">
            {report.content_text}
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3 text-xs text-slate-600 dark:text-slate-400 sm:grid-cols-4">
            <div>
              <span className="text-slate-400">Classification:</span>
              <p className="font-medium text-slate-800 dark:text-slate-200">{report.report_reason}</p>
            </div>
            <div>
              <span className="text-slate-400">Reporter Ref:</span>
              <p className="font-medium text-slate-800 dark:text-slate-200">{report.reporter_ref}</p>
            </div>
            <div>
              <span className="text-slate-400">Pre-NLP Trust Score:</span>
              <div className="mt-1 flex items-center gap-2">
                <TrustScoreBadge score={report.report_trust_score} />
                <PolicyBadge section={report.policy_section} title={report.policy_title} />
              </div>
            </div>
            <div>
              <span className="text-slate-400">Duplicate Report:</span>
              <p className="font-medium text-slate-800 dark:text-slate-200">{report.is_duplicate ? 'Yes' : 'No'}</p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Decision &amp; Severity</h2>
          {report.moderation_decision ? (
            <div className="mt-3 space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Recommended:</span>
                <ActionBadge action={report.moderation_decision.recommended_action} />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Final Action:</span>
                <ActionBadge action={report.moderation_decision.final_action} />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">RF Severity:</span>
                <SeverityBadge severity={report.severity_prediction?.severity_level} />
              </div>
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                <span>Severity Score:</span>
                <span className="font-semibold">{report.severity_prediction?.severity_score.toFixed(3)}</span>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-700 dark:bg-slate-950/60 dark:text-slate-300">
                <p className="font-semibold text-slate-900 dark:text-white">Rule Explanation</p>
                <p className="mt-1">{report.moderation_decision.explanation_text}</p>
              </div>
            </div>
          ) : (
            <p className="mt-3 text-xs text-slate-500">AI decision not yet generated.</p>
          )}
        </div>
      </div>

      {/* 5 BERT Classifiers */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
          Five Specialized BERT Classifier Outputs
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
          {report.model_predictions.map((pred) => (
            <div
              key={pred.id}
              className={`rounded-xl border p-4 ${
                pred.is_violation
                  ? 'border-rose-200 bg-rose-50/40 dark:border-rose-900 dark:bg-rose-950/30'
                  : 'border-slate-200 bg-slate-50/40 dark:border-slate-800 dark:bg-slate-950/40'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
                  {pred.classifier_name}
                </span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                    pred.is_violation ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  {pred.predicted_label}
                </span>
              </div>
              <p className="mt-2 text-lg font-bold text-slate-900 dark:text-white">
                {(pred.confidence * 100).toFixed(1)}%
              </p>
              <p className="text-[11px] text-slate-500">Confidence • {pred.latency_ms} ms</p>

              <div className="mt-3 space-y-1">
                {Object.entries(pred.probabilities_json).map(([k, v]) => (
                  <div key={k} className="text-[11px]">
                    <div className="flex justify-between text-slate-600 dark:text-slate-400">
                      <span>{k}</span>
                      <span>{(Number(v) * 100).toFixed(1)}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded bg-slate-200 dark:bg-slate-800">
                      <div
                        className={`h-1.5 rounded ${pred.is_violation ? 'bg-rose-500' : 'bg-blue-500'}`}
                        style={{ width: `${Math.min(100, Number(v) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Human Moderator Review + Audit Trail */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Human Moderator Decision / Override
          </h2>
          <div className="mt-4 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Action</label>
              <div className="grid grid-cols-4 gap-2">
                {(['ALLOW', 'WARN', 'REMOVE', 'ESCALATE'] as ActionType[]).map((act) => (
                  <button
                    key={act}
                    type="button"
                    onClick={() => setActionTaken(act)}
                    className={`rounded-xl border py-2 text-xs font-semibold ${
                      actionTaken === act
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                    }`}
                  >
                    {act}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Justification (required)
              </label>
              <textarea
                rows={2}
                value={justification}
                onChange={(e) => setJustification(e.target.value)}
                placeholder="Explain your moderation decision or override reasoning..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Moderator Comment
              </label>
              <input
                type="text"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Optional internal review note"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Feedback Module (optional)
                </label>
                <select
                  value={fbModule}
                  onChange={(e) => setFbModule(e.target.value)}
                  className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  <option value="">None</option>
                  <option value="severity">severity</option>
                  <option value="toxicity">toxicity</option>
                  <option value="hate_speech">hate_speech</option>
                  <option value="spam">spam</option>
                  <option value="sensitive">sensitive</option>
                  <option value="violence">violence</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Corrected Label (optional)
                </label>
                <input
                  type="text"
                  value={fbLabel}
                  onChange={(e) => setFbLabel(e.target.value)}
                  placeholder="e.g. Low, Medium, High, HAM"
                  className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={justification.trim().length < 3 || busy}
              onClick={() => setConfirmOpen(true)}
              className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-blue-600 dark:hover:bg-blue-700"
            >
              Submit Moderator Decision
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Moderator Reviews ({report.reviews.length}) &amp; Audit Trail
          </h2>
          {report.reviews.length > 0 && (
            <div className="mt-3 space-y-2 border-b border-slate-200 pb-3 dark:border-slate-800">
              {report.reviews.map((rv) => (
                <div
                  key={rv.id}
                  className="rounded-xl border border-blue-100 bg-blue-50/50 p-3 text-xs dark:border-blue-900 dark:bg-blue-950/30"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      Action: {rv.action_taken}{' '}
                      {rv.is_override ? `(Override from ${rv.previous_recommended_action})` : '(Approved)'}
                    </span>
                    <span className="text-slate-400">{new Date(rv.reviewed_at).toLocaleString()}</span>
                  </div>
                  <p className="mt-1 text-slate-700 dark:text-slate-300">Justification: {rv.justification}</p>
                  {rv.moderator_comment && (
                    <p className="mt-0.5 text-slate-500">Comment: {rv.moderator_comment}</p>
                  )}
                </div>
              ))}
            </div>
          )}
          <div className="mt-4 max-h-96 space-y-3 overflow-y-auto pr-1">
            {auditLogs.map((log) => (
              <div
                key={log.id}
                className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/50"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900 dark:text-white">{log.event_type}</span>
                  <span className="text-slate-400">{new Date(log.created_at).toLocaleString()}</span>
                </div>
                <p className="mt-1 text-slate-600 dark:text-slate-400">
                  Actor: <strong>{log.actor_name}</strong>
                  {log.previous_status || log.new_status
                    ? ` • ${log.previous_status || '—'} → ${log.new_status || '—'}`
                    : ''}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Confirm Moderator Decision"
        message={`Apply final action "${actionTaken}" to ${report.report_code}? This updates the audit log and decision record.`}
        confirmLabel="Apply Decision"
        onConfirm={handleSubmitDecision}
        onCancel={() => setConfirmOpen(false)}
        busy={busy}
      />
    </div>
  );
}
