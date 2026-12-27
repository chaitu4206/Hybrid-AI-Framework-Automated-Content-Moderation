import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Keyboard } from 'lucide-react';
import { ActionBadge, PlatformBadge, PolicyBadge, SeverityBadge, StatusBadge, TrustScoreBadge } from '../components/Badges';
import { TableSkeleton } from '../components/Skeletons';
import { useToast } from '../hooks/useToast';
import { api } from '../services/api';
import type { ActionType, ReportDetail, ReportSummary } from '../types';

const TABS = [
  { key: 'escalated', label: 'Escalated (AI → Human)' },
  { key: '', label: 'All Actionable' },
  { key: 'high_severity', label: 'High Severity' },
  { key: 'low_confidence', label: 'Low Confidence' },
  { key: 'pending', label: 'Pending' },
];

const QUICK_JUSTIFICATIONS = [
  'Confirmed safe educational / news reporting context.',
  'Confirmed deceptive spam or promotional abuse.',
  'Confirmed abusive harassment / threat policy violation.',
];

export function ModerationQueuePage() {
  const { showToast } = useToast();
  const [filterType, setFilterType] = useState('escalated');
  const [items, setItems] = useState<ReportSummary[]>([]);
  const [selected, setSelected] = useState<ReportDetail | null>(null);
  const [actionTaken, setActionTaken] = useState<ActionType>('ALLOW');
  const [justification, setJustification] = useState('');
  const [fbModule, setFbModule] = useState('');
  const [fbLabel, setFbLabel] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadQueue = useCallback(() => {
    setLoading(true);
    api
      .getModerationQueue({ filter_type: filterType || undefined, page: 1, page_size: 25 })
      .then((res) => {
        setItems(res.items);
        if (res.items.length > 0) {
          return api.getReportById(res.items[0].id).then((d) => {
            setSelected(d);
            if (d.moderation_decision) setActionTaken(d.moderation_decision.recommended_action);
          });
        }
        setSelected(null);
        return undefined;
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load queue'))
      .finally(() => setLoading(false));
  }, [filterType]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  // Keyboard shortcuts (1=ALLOW, 2=WARN, 3=REMOVE, 4=ESCALATE) when not typing in inputs
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === '1') setActionTaken('ALLOW');
      if (e.key === '2') setActionTaken('WARN');
      if (e.key === '3') setActionTaken('REMOVE');
      if (e.key === '4') setActionTaken('ESCALATE');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const selectItem = async (id: number) => {
    try {
      const detail = await api.getReportById(id);
      setSelected(detail);
      if (detail.moderation_decision) {
        setActionTaken(detail.moderation_decision.recommended_action);
      }
      setJustification('');
      setFbModule('');
      setFbLabel('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load item');
    }
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      await api.submitModeratorDecision(selected.id, {
        action_taken: actionTaken,
        justification,
        feedback_target_module: fbModule || undefined,
        feedback_corrected_label: fbLabel || undefined,
      });
      showToast(`Review recorded for ${selected.report_code}: ${actionTaken}`, 'success');
      setJustification('');
      loadQueue();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to submit decision';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Human-in-the-Loop Moderation Queue
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Review escalated, high-severity, low-confidence, and conflicting classifier cases.
          </p>
        </div>
        <div className="hidden items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 sm:flex">
          <Keyboard className="h-3.5 w-3.5" />
          <span>Shortcuts: 1 Allow • 2 Warn • 3 Remove • 4 Escalate</span>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setFilterType(t.key)}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              filterType === t.key
                ? 'bg-slate-900 text-white dark:bg-blue-600'
                : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Queue List */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          {loading ? (
            <TableSkeleton rows={4} />
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-10 text-center">
              <CheckCircle2 className="mb-2 h-8 w-8 text-emerald-500" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">Queue Clear</p>
              <p className="mt-1 text-xs text-slate-500">No reports require human review under this filter.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectItem(item.id)}
                  className={`w-full p-4 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                    selected?.id === item.id ? 'bg-blue-50/70 dark:bg-blue-950/40' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                      {item.report_code}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <PlatformBadge platform={item.platform} />
                      <SeverityBadge severity={item.severity_level} />
                      <StatusBadge status={item.status} />
                    </div>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-sm text-slate-800 dark:text-slate-200">
                    {item.content_text}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Priority {item.priority_score} • Suggested: {item.recommended_action || '—'}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Review Workspace */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          {!selected ? (
            <p className="py-16 text-center text-sm text-slate-400">Select a report from the queue to review.</p>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-mono text-lg font-bold text-slate-900 dark:text-white">{selected.report_code}</h2>
                    <TrustScoreBadge score={selected.report_trust_score} />
                    <PolicyBadge section={selected.policy_section} title={selected.policy_title} />
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{selected.report_reason}</p>
                </div>
                <Link to={`/reports/${selected.id}`} className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400">
                  Full Report Page →
                </Link>
              </div>

              <div className="rounded-xl bg-slate-50 p-4 text-sm text-slate-800 dark:bg-slate-950/60 dark:text-slate-200">
                {selected.content_text}
              </div>

              {selected.moderation_decision && (
                <div className="rounded-xl border border-slate-200 p-3.5 text-xs dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      AI First-Level Recommendation vs Your Selection
                    </span>
                    <div className="flex items-center gap-2">
                      <ActionBadge action={selected.moderation_decision.recommended_action} />
                      <span>→</span>
                      <ActionBadge action={actionTaken} />
                    </div>
                  </div>
                  <p className="mt-2 text-slate-600 dark:text-slate-400">
                    {selected.moderation_decision.explanation_text}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {selected.model_predictions.map((p) => (
                  <div key={p.id} className="rounded-xl border border-slate-200 p-2.5 text-xs dark:border-slate-800">
                    <p className="font-bold uppercase text-slate-600 dark:text-slate-400">{p.classifier_name}</p>
                    <p className={`mt-1 font-semibold ${p.is_violation ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                      {p.predicted_label}
                    </p>
                    <p className="text-[11px] text-slate-500">{(p.confidence * 100).toFixed(1)}%</p>
                  </div>
                ))}
              </div>

              <form onSubmit={submitReview} className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
                <div className="grid grid-cols-4 gap-2">
                  {(['ALLOW', 'WARN', 'REMOVE', 'ESCALATE'] as ActionType[]).map((act, idx) => (
                    <button
                      key={act}
                      type="button"
                      onClick={() => setActionTaken(act)}
                      className={`rounded-xl border py-2 text-xs font-semibold transition ${
                        actionTaken === act
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      {idx + 1}. {act}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {QUICK_JUSTIFICATIONS.map((txt) => (
                    <button
                      key={txt}
                      type="button"
                      onClick={() => setJustification(txt)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-600 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {txt}
                    </button>
                  ))}
                </div>

                <textarea
                  rows={2}
                  required
                  value={justification}
                  onChange={(e) => setJustification(e.target.value)}
                  placeholder="Enter review justification (required for audit & override tracking)..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <div className="grid grid-cols-2 gap-3">
                  <select
                    value={fbModule}
                    onChange={(e) => setFbModule(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  >
                    <option value="">Optional Feedback Module</option>
                    <option value="severity">severity</option>
                    <option value="toxicity">toxicity</option>
                    <option value="hate_speech">hate_speech</option>
                    <option value="spam">spam</option>
                    <option value="sensitive">sensitive</option>
                    <option value="violence">violence</option>
                  </select>
                  <input
                    type="text"
                    value={fbLabel}
                    onChange={(e) => setFbLabel(e.target.value)}
                    placeholder="Corrected label (e.g. Low, HAM)"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || justification.trim().length < 3}
                  className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-blue-600 dark:hover:bg-blue-700"
                >
                  {busy ? 'Saving Review...' : 'Confirm & Record Decision'}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
