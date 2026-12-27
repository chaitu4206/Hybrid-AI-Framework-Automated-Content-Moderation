import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, FileSpreadsheet, Send, ShieldAlert, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ActionBadge, PlatformBadge, PolicyBadge, SeverityBadge, StatusBadge, TrustScoreBadge } from '../components/Badges';
import { PipelineVisualizer } from '../components/PipelineVisualizer';
import { TableSkeleton } from '../components/Skeletons';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { api } from '../services/api';
import { SUPPORTED_PLATFORMS, type Platform, type ReportDetail, type ReportSummary } from '../types';

const DEMO_PRESETS = [
  {
    label: 'Clean Tutorial',
    platform: 'YouTube' as Platform,
    text: 'Thank you for the clear tutorial on neural networks and Python programming!',
  },
  {
    label: 'Promotional Spam',
    platform: 'Reddit' as Platform,
    text: 'URGENT! You won a FREE $5,000 cash reward! Click http://free-gift.example.test and text 9988776655 now!',
  },
  {
    label: 'Severe Threat',
    platform: 'Instagram' as Platform,
    text: 'You are a pathetic idiot and I swear I am going to hurt you if you ever reply again.',
  },
  {
    label: 'Contextual Documentary',
    platform: 'X' as Platform,
    text: 'This historical documentary article discusses violent armed conflict and casualties in 1945.',
  },
];

export function UserPortalPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [platform, setPlatform] = useState<Platform>('X');
  const [externalId, setExternalId] = useState('');
  const [contentText, setContentText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latestResult, setLatestResult] = useState<ReportDetail | null>(null);

  const [myReports, setMyReports] = useState<ReportSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);

  const loadMyReports = useCallback(() => {
    setLoadingList(true);
    api
      .getReports({ page: 1, page_size: 25 })
      .then((res) => setMyReports(res.items))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load your reports'))
      .finally(() => setLoadingList(false));
  }, []);

  useEffect(() => {
    loadMyReports();
  }, [loadMyReports]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const created = await api.createReport({
        platform,
        external_content_id: externalId.trim() || `${platform.toLowerCase()}-${Date.now()}`,
        content_text: contentText,
        reporter_ref: user?.username || 'user',
        reporter_credibility: 0.75,
        auto_analyze: true,
      });
      setLatestResult(created);
      setExternalId('');
      setContentText('');
      showToast(`Report ${created.report_code} classified: ${created.recommended_action}`, 'success');
      loadMyReports();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to submit report';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Report Harmful Content</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Submit reported social media text across any supported platform. Pre-NLP Credibility Check, 5 BERT classifiers, Policy Mapping, and Random Forest severity decide ALLOW, WARN, REMOVE, or ESCALATE.
          </p>
        </div>
        <Link
          to="/bulk-import"
          className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
        >
          <FileSpreadsheet className="h-4 w-4" /> Bulk Import (.CSV / .JSON)
        </Link>
      </div>

      {/* Workflow Stepper */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-4">
        <div className="flex items-center gap-2 font-semibold text-blue-700 dark:text-blue-400">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white">1</span>
          <span>User Submits Text</span>
          <ArrowRight className="ml-auto hidden h-4 w-4 text-slate-300 sm:block" />
        </div>
        <div className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-300">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-white dark:bg-slate-700">2</span>
          <span>AI Classifies &amp; Decides</span>
          <ArrowRight className="ml-auto hidden h-4 w-4 text-slate-300 sm:block" />
        </div>
        <div className="flex items-center gap-2 font-semibold text-violet-700 dark:text-violet-400">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-600 text-white">3</span>
          <span>ESCALATE → Human Moderator</span>
          <ArrowRight className="ml-auto hidden h-4 w-4 text-slate-300 sm:block" />
        </div>
        <div className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-400">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">4</span>
          <span>Final Outcome Tracked</span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Submit Form */}
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Submit Reported Text</h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 dark:bg-blue-950 dark:text-blue-300">
              <Sparkles className="h-3 w-3" /> Auto-Classified
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {DEMO_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setPlatform(preset.platform);
                  setContentText(preset.text);
                }}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                {preset.label}
              </button>
            ))}
          </div>

          {error && (
            <div className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Source Platform</label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value as Platform)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                {SUPPORTED_PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {p === 'X' ? 'X (Twitter)' : p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Post / Comment ID</label>
              <input
                type="text"
                value={externalId}
                onChange={(e) => setExternalId(e.target.value)}
                placeholder="e.g. post-1024 (optional)"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Reported Post / Comment Text
            </label>
            <textarea
              rows={5}
              required
              value={contentText}
              onChange={(e) => setContentText(e.target.value)}
              placeholder="Paste the reported post or comment text here — the AI automatically classifies violation categories and decides the action..."
              className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            {submitting ? 'Running AI Classification & Decision...' : 'Submit Text for AI Moderation'}
          </button>
        </form>

        {/* Immediate AI First-Level Triage Outcome */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">AI Classification &amp; Decision Result</h2>
          {!latestResult ? (
            <div className="flex h-72 flex-col items-center justify-center text-center text-sm text-slate-400">
              <ShieldAlert className="mb-2 h-9 w-9 text-slate-300 dark:text-slate-700" />
              <p>Select a preset or paste reported text on the left to inspect live AI classification.</p>
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
                <div>
                  <p className="font-mono text-xs font-semibold text-slate-500">{latestResult.report_code}</p>
                  <p className="text-xs font-medium text-slate-800 dark:text-slate-200">{latestResult.report_reason}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <TrustScoreBadge score={latestResult.report_trust_score} />
                  <PolicyBadge section={latestResult.policy_section} title={latestResult.policy_title} />
                  <SeverityBadge severity={latestResult.severity_level} />
                  <ActionBadge action={latestResult.recommended_action} />
                  <StatusBadge status={latestResult.status} />
                </div>
              </div>

              {latestResult.recommended_action === 'ESCALATE' ? (
                <div className="rounded-xl border border-violet-200 bg-violet-50 p-4 text-xs text-violet-900 dark:border-violet-800 dark:bg-violet-950/50 dark:text-violet-200">
                  <p className="font-bold">Escalated to Human Moderator Queue</p>
                  <p className="mt-1">{latestResult.moderation_decision?.explanation_text}</p>
                </div>
              ) : (
                <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-bold">Decided by AI ({latestResult.recommended_action})</p>
                    <p className="mt-1">{latestResult.moderation_decision?.explanation_text}</p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {latestResult.model_predictions.map((p) => (
                  <div key={p.id} className="rounded-xl border border-slate-200 p-2.5 text-xs dark:border-slate-800">
                    <p className="font-bold uppercase text-slate-600 dark:text-slate-400">{p.classifier_name}</p>
                    <p className={`mt-1 font-semibold ${p.is_violation ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                      {p.predicted_label}
                    </p>
                    <p className="text-[11px] text-slate-400">{(p.confidence * 100).toFixed(1)}%</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {latestResult && (
        <PipelineVisualizer
          classifiers={latestResult.model_predictions.map((p) => ({
            classifier_name: p.classifier_name,
            predicted_label: p.predicted_label,
            confidence: p.confidence,
            is_violation: p.is_violation,
            probabilities: p.probabilities_json,
            latency_ms: p.latency_ms,
          }))}
          severityLevel={latestResult.severity_level}
          severityScore={latestResult.severity_score}
          recommendedAction={latestResult.recommended_action}
          finalAction={latestResult.final_action}
          requiresHumanReview={latestResult.requires_human_review}
          explanation={latestResult.moderation_decision?.explanation_text}
          reportTrustScore={latestResult.report_trust_score}
          credibilityTier={latestResult.credibility_details_json?.credibility_tier}
          brigadingDetected={latestResult.credibility_details_json?.brigading_detected}
          massReportDetected={latestResult.credibility_details_json?.mass_report_detected}
          policySection={latestResult.policy_section}
          policyTitle={latestResult.policy_title}
        />
      )}

      {/* User's Own Submitted Reports */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            My Submitted Reports ({myReports.length})
          </h2>
        </div>
        {loadingList ? (
          <TableSkeleton rows={4} />
        ) : myReports.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">You have not submitted any reports yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Report ID</th>
                  <th className="px-4 py-3">Platform</th>
                  <th className="px-4 py-3">Reported Text</th>
                  <th className="px-4 py-3">AI Classification</th>
                  <th className="px-4 py-3">AI Decision</th>
                  <th className="px-4 py-3">Final Decision</th>
                  <th className="px-4 py-3">Severity</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {myReports.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 dark:text-white">{r.report_code}</td>
                    <td className="px-4 py-3"><PlatformBadge platform={r.platform} /></td>
                    <td className="max-w-xs truncate px-4 py-3 text-slate-700 dark:text-slate-300">{r.content_text}</td>
                    <td className="max-w-xs truncate px-4 py-3 text-xs text-slate-600 dark:text-slate-400">{r.report_reason}</td>
                    <td className="px-4 py-3"><ActionBadge action={r.recommended_action} /></td>
                    <td className="px-4 py-3"><ActionBadge action={r.final_action} /></td>
                    <td className="px-4 py-3"><SeverityBadge severity={r.severity_level} /></td>
                    <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
