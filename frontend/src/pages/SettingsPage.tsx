import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { TableSkeleton } from '../components/Skeletons';
import { useToast } from '../hooks/useToast';
import { api } from '../services/api';
import type { DecisionThresholds } from '../types';

export function SettingsPage() {
  const { showToast } = useToast();
  const [thresholds, setThresholds] = useState<DecisionThresholds | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getThresholds()
      .then(setThresholds)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load thresholds'));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!thresholds) return;
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const updated = await api.updateThresholds({
        low_confidence_threshold: thresholds.low_confidence_threshold,
        warn_confidence_threshold: thresholds.warn_confidence_threshold,
        auto_remove_confidence_threshold: thresholds.auto_remove_confidence_threshold,
        disagreement_escalation_threshold: thresholds.disagreement_escalation_threshold,
        high_report_volume_escalation: thresholds.high_report_volume_escalation,
      });
      setThresholds(updated);
      setMessage('Decision Engine policy thresholds updated and audited.');
      showToast('Policy thresholds saved and audited.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save thresholds';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!thresholds) return <TableSkeleton rows={5} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Decision Engine Policy Settings</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Configure confidence thresholds governing automated WARN/REMOVE actions vs Human-in-the-Loop ESCALATE rules.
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

      <form
        onSubmit={handleSave}
        className="max-w-2xl space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <div>
          <label className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span>Low Confidence Escalation Threshold</span>
            <span className="font-mono text-indigo-600 dark:text-indigo-400">
              {thresholds.low_confidence_threshold.toFixed(2)}
            </span>
          </label>
          <input
            type="range"
            min="0.40"
            max="0.85"
            step="0.01"
            value={thresholds.low_confidence_threshold}
            onChange={(e) =>
              setThresholds({ ...thresholds, low_confidence_threshold: Number(e.target.value) })
            }
            className="mt-2 w-full accent-indigo-600"
          />
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Predictions below this confidence never trigger automated removal and are escalated for human review.
          </p>
        </div>

        <div>
          <label className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span>Warning Threshold</span>
            <span className="font-mono text-indigo-600 dark:text-indigo-400">
              {thresholds.warn_confidence_threshold.toFixed(2)}
            </span>
          </label>
          <input
            type="range"
            min="0.45"
            max="0.90"
            step="0.01"
            value={thresholds.warn_confidence_threshold}
            onChange={(e) =>
              setThresholds({ ...thresholds, warn_confidence_threshold: Number(e.target.value) })
            }
            className="mt-2 w-full accent-indigo-600"
          />
        </div>

        <div>
          <label className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span>Auto-Remove High-Confidence Threshold</span>
            <span className="font-mono text-indigo-600 dark:text-indigo-400">
              {thresholds.auto_remove_confidence_threshold.toFixed(2)}
            </span>
          </label>
          <input
            type="range"
            min="0.70"
            max="0.98"
            step="0.01"
            value={thresholds.auto_remove_confidence_threshold}
            onChange={(e) =>
              setThresholds({ ...thresholds, auto_remove_confidence_threshold: Number(e.target.value) })
            }
            className="mt-2 w-full accent-indigo-600"
          />
        </div>

        <div>
          <label className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span>Cross-Classifier Disagreement Escalation</span>
            <span className="font-mono text-indigo-600 dark:text-indigo-400">
              {thresholds.disagreement_escalation_threshold.toFixed(2)}
            </span>
          </label>
          <input
            type="range"
            min="0.20"
            max="0.90"
            step="0.01"
            value={thresholds.disagreement_escalation_threshold}
            onChange={(e) =>
              setThresholds({ ...thresholds, disagreement_escalation_threshold: Number(e.target.value) })
            }
            className="mt-2 w-full accent-indigo-600"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
            High Report Volume Contextual Escalation Count
          </label>
          <input
            type="number"
            min={2}
            max={100}
            value={thresholds.high_report_volume_escalation}
            onChange={(e) =>
              setThresholds({ ...thresholds, high_report_volume_escalation: Number(e.target.value) })
            }
            className="w-36 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:from-indigo-700 hover:to-blue-700 disabled:opacity-50"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Saving...' : 'Save Policy Thresholds'}
        </button>
      </form>
    </div>
  );
}
