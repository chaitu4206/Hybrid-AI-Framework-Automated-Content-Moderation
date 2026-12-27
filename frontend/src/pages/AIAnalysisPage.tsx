import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { ActionBadge, PolicyBadge, SeverityBadge, TrustScoreBadge } from '../components/Badges';
import { PipelineVisualizer, type SimpleClassifierData } from '../components/PipelineVisualizer';
import { useToast } from '../hooks/useToast';
import { api } from '../services/api';

const PRESETS = [
  {
    label: 'Clean Tutorial',
    text: 'Thank you for the clear tutorial on neural networks and Python programming!',
  },
  {
    label: 'Promotional Spam',
    text: 'Congratulations! You won a free voucher. Click http://promo-example.test now to claim!',
  },
  {
    label: 'Severe Threat',
    text: 'You are a pathetic idiot and I swear I am going to hurt you if you ever reply again.',
  },
  {
    label: 'Contextual Documentary',
    text: 'This historical documentary article discusses violent armed conflict and casualties in 1945.',
  },
];

export function AIAnalysisPage() {
  const { showToast } = useToast();
  const [text, setText] = useState(PRESETS[1].text);
  const [reportCount, setReportCount] = useState(1);
  const [credibility, setCredibility] = useState(0.5);
  const [result, setResult] = useState<{
    ingestion_context?: Record<string, unknown>;
    credibility?: Record<string, unknown>;
    pipeline: Record<string, unknown>;
    policy_mapping?: Record<string, unknown>;
    severity: Record<string, unknown>;
    decision: Record<string, unknown>;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.analyzeText({
        text,
        report_count: reportCount,
        reporter_credibility: credibility,
        repeated_reporting_pattern: Math.min(1, Math.max(0, (reportCount - 1) / 5)),
      });
      setResult(res);
      showToast('Hybrid AI analysis completed across all 5 BERT modules.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Analysis failed';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const preds = (result?.pipeline?.predictions as Record<string, Record<string, unknown>>) || {};
  const cred = (result?.credibility as Record<string, unknown>) || {};
  const pol = (result?.policy_mapping as Record<string, unknown>) || {};
  const sev = (result?.severity as Record<string, unknown>) || {};
  const dec = (result?.decision as Record<string, unknown>) || {};

  const visualizerItems: SimpleClassifierData[] = Object.entries(preds).map(([name, pred]) => ({
    classifier_name: name,
    predicted_label: String(pred.predicted_label),
    confidence: Number(pred.confidence || 0),
    is_violation: Boolean(pred.is_violation),
    probabilities: (pred.probabilities as Record<string, number>) || {},
    latency_ms: Number(pred.latency_ms || 0),
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Live Hybrid AI Analyzer</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Test any post or comment through all 5 BERT classifiers, Random Forest severity, and Decision Engine.
        </p>
      </div>

      <form
        onSubmit={handleAnalyze}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Quick Presets:</span>
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => setText(p.text)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              {p.label}
            </button>
          ))}
        </div>

        <textarea
          rows={4}
          required
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          placeholder="Enter social media text to analyze..."
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Contextual Report Count: {reportCount}
            </label>
            <input
              type="range"
              min="1"
              max="25"
              value={reportCount}
              onChange={(e) => setReportCount(Number(e.target.value))}
              className="w-full"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Reporter Credibility: {credibility.toFixed(2)}
            </label>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={credibility}
              onChange={(e) => setCredibility(Number(e.target.value))}
              className="w-full"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              {loading ? 'Running 5 BERT Models...' : 'Run Hybrid Inference'}
            </button>
          </div>
        </div>
      </form>

      {error && <div className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">{error}</div>}

      {result && (
        <div className="space-y-6">
          <PipelineVisualizer
            classifiers={visualizerItems}
            severityLevel={String(sev.severity_level)}
            severityScore={Number(sev.severity_score || 0)}
            recommendedAction={String(dec.recommended_action)}
            requiresHumanReview={Boolean(dec.requires_human_review)}
            explanation={String(dec.explanation_text)}
            reportTrustScore={cred.report_trust_score !== undefined ? Number(cred.report_trust_score) : null}
            credibilityTier={cred.credibility_tier ? String(cred.credibility_tier) : null}
            brigadingDetected={Boolean(cred.brigading_detected)}
            massReportDetected={Boolean(cred.mass_report_detected)}
            policySection={pol.primary_policy_section ? String(pol.primary_policy_section) : null}
            policyTitle={pol.primary_policy_title ? String(pol.primary_policy_title) : null}
          />

          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-medium uppercase text-slate-500 dark:text-slate-400">Credibility &amp; Policy</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <TrustScoreBadge score={cred.report_trust_score !== undefined ? Number(cred.report_trust_score) : null} />
                <PolicyBadge
                  section={pol.primary_policy_section ? String(pol.primary_policy_section) : null}
                  title={pol.primary_policy_title ? String(pol.primary_policy_title) : null}
                />
              </div>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
                {cred.summary ? String(cred.summary) : 'Pre-NLP trust evaluated.'}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-medium uppercase text-slate-500 dark:text-slate-400">Recommended Action</p>
              <div className="mt-2">
                <ActionBadge action={String(dec.recommended_action)} />
              </div>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
                Human Review Required: <strong>{dec.requires_human_review ? 'Yes' : 'No'}</strong>
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-medium uppercase text-slate-500 dark:text-slate-400">Random Forest Severity</p>
              <div className="mt-2 flex items-center gap-3">
                <SeverityBadge severity={String(sev.severity_level)} />
                <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Score: {Number(sev.severity_score || 0).toFixed(3)}
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Contextual Guard Applied: {sev.contextual_guard_applied ? 'Yes' : 'No'}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-medium uppercase text-slate-500 dark:text-slate-400">Decision Explanation</p>
              <p className="mt-2 text-xs text-slate-700 dark:text-slate-300">{String(dec.explanation_text)}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
            {Object.entries(preds).map(([name, pred]) => {
              const isViol = Boolean(pred.is_violation);
              const probs = (pred.probabilities as Record<string, number>) || {};
              return (
                <div
                  key={name}
                  className={`rounded-2xl border p-4 shadow-sm ${
                    isViol
                      ? 'border-rose-200 bg-rose-50/40 dark:border-rose-900 dark:bg-rose-950/30'
                      : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase text-slate-700 dark:text-slate-300">{name}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        isViol
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-300'
                          : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300'
                      }`}
                    >
                      {String(pred.predicted_label)}
                    </span>
                  </div>
                  <p className="mt-2 text-lg font-bold text-slate-900 dark:text-white">
                    {(Number(pred.confidence) * 100).toFixed(1)}%
                  </p>
                  <div className="mt-3 space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                    {Object.entries(probs).map(([k, v]) => (
                      <div key={k} className="flex justify-between">
                        <span>{k}</span>
                        <span>{(Number(v) * 100).toFixed(1)}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
