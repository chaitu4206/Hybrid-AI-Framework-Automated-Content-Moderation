import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CardSkeleton, TableSkeleton } from '../components/Skeletons';
import { api } from '../services/api';
import type { DashboardAnalytics } from '../types';

interface PerClassRow {
  label: string;
  precision: number;
  recall: number;
  f1_score: number;
  support: number;
}

export function AnalyticsPage() {
  const [stats, setStats] = useState<DashboardAnalytics | null>(null);
  const [trends, setTrends] = useState<Array<Record<string, string | number>>>([]);
  const [evalSummary, setEvalSummary] = useState<Record<string, unknown> | null>(null);
  const [selectedModule, setSelectedModule] = useState('toxicity');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.getDashboardAnalytics(),
      api.getModerationTrends(),
      api.getEvaluationSummary(),
    ])
      .then(([s, t, e]) => {
        setStats(s);
        setTrends(t.daily_trends);
        setEvalSummary(e);
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <CardSkeleton count={4} />
        <TableSkeleton rows={5} />
      </div>
    );
  }

  const classifiers = (evalSummary?.classifiers as Record<string, Record<string, unknown>>) || {};
  const severity = (evalSummary?.severity as Record<string, unknown>) || {};
  const featImp = (severity?.feature_importance as Record<string, number>) || {};

  const classifierChartData = Object.entries(classifiers)
    .filter(([, v]) => Boolean(v.available))
    .map(([name, v]) => ({
      module: name,
      macro_f1: Number(v.macro_f1 || 0) * 100,
      accuracy_or_micro_f1: Number((v.accuracy ?? v.micro_f1) || 0) * 100,
    }));

  const featureChartData = Object.entries(featImp)
    .slice(0, 8)
    .map(([feature, importance]) => ({
      feature,
      importance: Number((importance * 100).toFixed(2)),
    }));

  const activeEval = classifiers[selectedModule] || {};
  const perClass = (activeEval.per_class as PerClassRow[]) || [];
  const rfMatrix = (severity.confusion_matrix as number[][]) || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Analytics &amp; Real Model Evaluation</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Live database moderation trends paired with verified evaluation metrics from saved model artifacts.
        </p>
      </div>

      {/* Live Daily Violation Trends */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Daily Violation Trends by Category</h2>
        {trends.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">No trend records yet.</p>
        ) : (
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="toxicity" stroke="#ef4444" strokeWidth={2} />
                <Line type="monotone" dataKey="hate_speech" stroke="#8b5cf6" strokeWidth={2} />
                <Line type="monotone" dataKey="spam" stroke="#f59e0b" strokeWidth={2} />
                <Line type="monotone" dataKey="sensitive" stroke="#0ea5e9" strokeWidth={2} />
                <Line type="monotone" dataKey="violence" stroke="#be123c" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Real Model Performance & RF Feature Importance */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            BERT Classifier Benchmark Metrics (% from Saved Reports)
          </h2>
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={classifierChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                <XAxis dataKey="module" tick={{ fontSize: 12 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="accuracy_or_micro_f1" name="Accuracy / Micro F1 (%)" fill="#2563eb" radius={[4, 4, 0, 0]} />
                <Bar dataKey="macro_f1" name="Macro F1 (%)" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Random Forest Severity — Top Feature Importances (%)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Test Accuracy: {severity.accuracy ? `${(Number(severity.accuracy) * 100).toFixed(2)}%` : 'N/A'} • Macro F1:{' '}
            {severity.macro_f1 ? `${(Number(severity.macro_f1) * 100).toFixed(2)}%` : 'N/A'}
          </p>
          <div className="mt-3 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={featureChartData} layout="vertical" margin={{ left: 40 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="feature" width={150} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="importance" fill="#2563eb" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Interactive Per-Class Evaluation Table */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Per-Class Classifier Evaluation Report
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {String(activeEval.dataset || '')} • Test Samples: {String(activeEval.test_samples || '—')}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {Object.keys(classifiers).map((mod) => (
              <button
                key={mod}
                type="button"
                onClick={() => setSelectedModule(mod)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  selectedModule === mod
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                {mod}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Class Label</th>
                <th className="px-4 py-2.5">Precision</th>
                <th className="px-4 py-2.5">Recall</th>
                <th className="px-4 py-2.5">F1-Score</th>
                <th className="px-4 py-2.5">Support</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {perClass.map((row) => (
                <tr key={row.label}>
                  <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white">{row.label}</td>
                  <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">{(row.precision * 100).toFixed(2)}%</td>
                  <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">{(row.recall * 100).toFixed(2)}%</td>
                  <td className="px-4 py-2.5 font-semibold text-blue-600 dark:text-blue-400">
                    {(row.f1_score * 100).toFixed(2)}%
                  </td>
                  <td className="px-4 py-2.5 text-slate-600 dark:text-slate-400">{row.support}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Platform breakdown + RF Confusion Matrix + Saved Artifacts */}
      {stats && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Reports by Social Media Source</h2>
            <div className="space-y-2 text-sm">
              {stats.platform_distribution.map((p) => (
                <div
                  key={p.platform}
                  className="flex justify-between rounded-xl bg-slate-50 px-4 py-2.5 dark:bg-slate-950/60"
                >
                  <span className="font-medium text-slate-700 dark:text-slate-300">{p.platform}</span>
                  <span className="font-bold text-slate-900 dark:text-white">{p.count}</span>
                </div>
              ))}
            </div>

            {rfMatrix.length === 3 && (
              <div className="pt-2">
                <h3 className="text-xs font-bold uppercase text-slate-500 dark:text-slate-400">
                  Random Forest Severity Confusion Matrix (Test n=600)
                </h3>
                <table className="mt-2 w-full border-collapse text-center text-xs">
                  <thead>
                    <tr className="text-slate-500">
                      <th className="p-2 text-left">Actual \ Pred</th>
                      <th className="p-2">Low</th>
                      <th className="p-2">Medium</th>
                      <th className="p-2">High</th>
                    </tr>
                  </thead>
                  <tbody>
                    {['Low', 'Medium', 'High'].map((lbl, rIdx) => (
                      <tr key={lbl} className="border-t border-slate-200 dark:border-slate-800">
                        <td className="p-2 text-left font-semibold text-slate-800 dark:text-slate-200">{lbl}</td>
                        {rfMatrix[rIdx].map((val, cIdx) => (
                          <td
                            key={cIdx}
                            className={`p-2 font-mono font-bold ${
                              rIdx === cIdx
                                ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                                : 'text-slate-500'
                            }`}
                          >
                            {val}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Saved Evaluation Artifacts</h2>
            <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
              <img
                src="/static/severity/feature_importance.png"
                alt="Random Forest Feature Importance"
                className="rounded-xl border border-slate-200 bg-white object-contain dark:border-slate-700"
              />
              <img
                src="/static/severity/confusion_matrix.png"
                alt="Random Forest Confusion Matrix"
                className="rounded-xl border border-slate-200 bg-white object-contain dark:border-slate-700"
              />
              <img
                src="/static/evaluation/hate_speech_confusion_matrix.png"
                alt="Hate Speech Confusion Matrix"
                className="rounded-xl border border-slate-200 bg-white object-contain dark:border-slate-700"
              />
              <img
                src="/static/evaluation/spam_confusion_matrix.png"
                alt="Spam Confusion Matrix"
                className="rounded-xl border border-slate-200 bg-white object-contain dark:border-slate-700"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
