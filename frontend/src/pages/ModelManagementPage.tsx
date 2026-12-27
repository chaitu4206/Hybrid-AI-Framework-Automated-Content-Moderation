import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Play, ShieldCheck } from 'lucide-react';
import { CardSkeleton, TableSkeleton } from '../components/Skeletons';
import { useToast } from '../hooks/useToast';
import { api } from '../services/api';
import type { FeedbackRecord, ModelVersion } from '../types';

export function ModelManagementPage() {
  const { showToast } = useToast();
  const [versions, setVersions] = useState<ModelVersion[]>([]);
  const [feedback, setFeedback] = useState<FeedbackRecord[]>([]);
  const [evalSummary, setEvalSummary] = useState<Record<string, unknown> | null>(null);
  const [targetModule, setTargetModule] = useState('severity');
  const [autoPromote, setAutoPromote] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(() => {
    setLoading(true);
    Promise.all([api.getModelVersions(), api.getFeedback(), api.getEvaluationSummary()])
      .then(([v, f, e]) => {
        setVersions(v);
        setFeedback(f);
        setEvalSummary(e);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load model registry'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleRetrain = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await api.startRetraining({
        target_module: targetModule,
        auto_promote_if_better: autoPromote,
      });
      const msg = `Retraining completed for ${res.model_version.module_name} (${res.model_version.version_tag}): status=${res.model_version.validation_status}`;
      setMessage(msg);
      showToast(msg, 'success');
      loadAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Retraining failed';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePromote = async (id: number) => {
    setBusy(true);
    setError(null);
    try {
      const promoted = await api.promoteVersion(id);
      const msg = `Promoted ${promoted.version_tag} to production.`;
      setMessage(msg);
      showToast(msg, 'success');
      loadAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Promotion failed';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <CardSkeleton count={4} />
        <TableSkeleton rows={5} />
      </div>
    );
  }

  const modelStatus = (evalSummary?.model_status as Record<string, Record<string, unknown>>) || {};

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          Model Registry &amp; Controlled Retraining
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Inspect live BERT &amp; Random Forest model weights, reviewed feedback datasets, and candidate validation gates.
        </p>
      </div>

      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Live Weight Availability */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {Object.entries(modelStatus).map(([name, info]) => (
          <div
            key={name}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            <p className="text-xs font-bold uppercase text-slate-600 dark:text-slate-400">{name}</p>
            <div className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <CheckCircle2 className={`h-4 w-4 ${info.available ? 'text-emerald-600' : 'text-rose-500'}`} />
              <span>{info.available ? 'Weights Ready' : 'Missing Weights'}</span>
            </div>
            <p className="mt-1 truncate text-[11px] text-slate-400">{String(info.version)}</p>
          </div>
        ))}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-bold uppercase text-slate-600 dark:text-slate-400">severity_rf</p>
          <div className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
            <CheckCircle2
              className={`h-4 w-4 ${evalSummary?.severity_available ? 'text-emerald-600' : 'text-rose-500'}`}
            />
            <span>{evalSummary?.severity_available ? 'Model Ready' : 'Not Trained'}</span>
          </div>
          <p className="mt-1 text-[11px] text-slate-400">Random Forest</p>
        </div>
      </div>

      {/* Controlled Retraining Panel */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Start Controlled Retraining</h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Only human-reviewed &amp; validated feedback records enter training snapshots. Candidates require validation pass before promotion.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <select
            value={targetModule}
            onChange={(e) => setTargetModule(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          >
            <option value="severity">Random Forest Severity</option>
            <option value="toxicity">BERT Toxicity</option>
            <option value="hate_speech">BERT Hate Speech</option>
            <option value="spam">BERT Spam</option>
            <option value="sensitive">BERT Sensitive</option>
            <option value="violence">BERT Violence</option>
          </select>
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={autoPromote}
              onChange={(e) => setAutoPromote(e.target.checked)}
              className="accent-indigo-600"
            />
            Auto-promote if validation gate passes
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={handleRetrain}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:from-indigo-700 hover:to-blue-700 disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            {busy ? 'Retraining...' : 'Run Controlled Retraining'}
          </button>
        </div>
      </div>

      {/* Model Versions Table */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">Registered Model Versions</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
              <tr>
                <th className="px-3 py-2.5">Module</th>
                <th className="px-3 py-2.5">Version</th>
                <th className="px-3 py-2.5">Validation</th>
                <th className="px-3 py-2.5">Dataset</th>
                <th className="px-3 py-2.5">Production</th>
                <th className="px-3 py-2.5">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {versions.map((v) => (
                <tr key={v.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-3 py-2.5 font-semibold text-slate-800 dark:text-slate-200">{v.module_name}</td>
                  <td className="px-3 py-2.5 font-mono text-slate-700 dark:text-slate-300">{v.version_tag}</td>
                  <td className="px-3 py-2.5">
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                      {v.validation_status}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400">{v.dataset_version || '—'}</td>
                  <td className="px-3 py-2.5">
                    {v.is_production ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                        <ShieldCheck className="h-3 w-3" /> Active
                      </span>
                    ) : (
                      <span className="text-slate-400">Candidate</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    {!v.is_production && v.validation_status !== 'REJECTED' && (
                      <button
                        type="button"
                        onClick={() => handlePromote(v.id)}
                        className="rounded-lg border border-slate-300 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        Promote
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Reviewed Feedback Dataset */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">
          Human-Reviewed Feedback Records ({feedback.length})
        </h2>
        {feedback.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No feedback records yet. Override or record corrections in the Moderation Queue to populate reviewed training data.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-3 py-2">Module</th>
                  <th className="px-3 py-2">Original → Corrected</th>
                  <th className="px-3 py-2">Reviewed</th>
                  <th className="px-3 py-2">Used</th>
                  <th className="px-3 py-2">Content</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {feedback.map((f) => (
                  <tr key={f.id}>
                    <td className="px-3 py-2 font-semibold text-slate-800 dark:text-slate-200">{f.target_module}</td>
                    <td className="px-3 py-2 text-slate-700 dark:text-slate-300">
                      {f.original_label} → <strong>{f.corrected_label}</strong>
                    </td>
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-400">{f.is_reviewed ? 'Yes' : 'No'}</td>
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-400">
                      {f.used_in_retraining ? f.dataset_version || 'Yes' : 'Pending'}
                    </td>
                    <td className="max-w-md truncate px-3 py-2 text-slate-600 dark:text-slate-400">{f.content_text}</td>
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
