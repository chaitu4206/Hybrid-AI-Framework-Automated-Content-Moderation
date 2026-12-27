import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileWarning,
  Scale,
  ShieldAlert,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ActionBadge, PlatformBadge, SeverityBadge, StatCard, StatusBadge } from '../components/Badges';
import { CardSkeleton, TableSkeleton } from '../components/Skeletons';
import { api } from '../services/api';
import type { DashboardAnalytics, ReportSummary } from '../types';

const PIE_COLORS = ['#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];
const SEV_COLORS = ['#64748b', '#f59e0b', '#e11d48'];

export function DashboardPage() {
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [recentReports, setRecentReports] = useState<ReportSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      api.getDashboardAnalytics(),
      api.getReports({ page: 1, page_size: 6 }),
    ])
      .then(([stats, reports]) => {
        setAnalytics(stats);
        setRecentReports(reports.items);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load dashboard'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <CardSkeleton count={6} />
        <TableSkeleton rows={5} />
      </div>
    );
  }

  if (error || !analytics) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
        {error || 'Unable to load analytics.'}
      </div>
    );
  }

  const t = analytics.totals;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Moderation Overview</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Live telemetry from report-driven hybrid AI inference and human reviews.
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            to="/reports"
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Submit / View Reports
          </Link>
          <Link
            to="/queue"
            className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Open Review Queue ({t.escalated_reports})
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-6">
        <StatCard label="Total Reports" value={t.total_reports} icon={<FileWarning className="h-5 w-5" />} accent="blue" />
        <StatCard label="Pending" value={t.pending_reports} icon={<Clock className="h-5 w-5" />} accent="amber" />
        <StatCard label="Processed" value={t.processed_reports} icon={<CheckCircle2 className="h-5 w-5" />} accent="emerald" />
        <StatCard label="Escalated" value={t.escalated_reports} icon={<Scale className="h-5 w-5" />} accent="violet" />
        <StatCard label="High Severity" value={t.high_severity_reports} icon={<ShieldAlert className="h-5 w-5" />} accent="rose" />
        <StatCard label="AI Overrides" value={t.override_count} icon={<AlertTriangle className="h-5 w-5" />} accent="amber" />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Violation Distribution Across 5 BERT Modules
          </h2>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.violation_distribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                <XAxis dataKey="category" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#2563eb" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Severity Breakdown</h2>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={analytics.severity_distribution}
                  dataKey="count"
                  nameKey="severity"
                  cx="50%"
                  cy="50%"
                  innerRadius={45}
                  outerRadius={78}
                  label
                >
                  {analytics.severity_distribution.map((_, idx) => (
                    <Cell key={idx} fill={SEV_COLORS[idx % SEV_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Decision distribution + Recent reports */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Decision Actions</h2>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={analytics.decision_distribution}
                  dataKey="count"
                  nameKey="action"
                  cx="50%"
                  cy="50%"
                  outerRadius={75}
                  label
                >
                  {analytics.decision_distribution.map((_, idx) => (
                    <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Priority Reports</h2>
            <Link to="/reports" className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400">
              View all
            </Link>
          </div>
          {recentReports.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No reports submitted yet. Submit a social media report in Reports Management to run the AI pipeline.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Report</th>
                    <th className="py-2 pr-3">Platform</th>
                    <th className="py-2 pr-3">Severity</th>
                    <th className="py-2 pr-3">Action</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {recentReports.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="py-2.5 pr-3">
                        <Link to={`/reports/${r.id}`} className="font-medium text-blue-600 hover:underline dark:text-blue-400">
                          {r.report_code}
                        </Link>
                        <p className="max-w-xs truncate text-xs text-slate-500 dark:text-slate-400">{r.content_text}</p>
                      </td>
                      <td className="py-2.5 pr-3"><PlatformBadge platform={r.platform} /></td>
                      <td className="py-2.5 pr-3"><SeverityBadge severity={r.severity_level} /></td>
                      <td className="py-2.5 pr-3"><ActionBadge action={r.final_action} /></td>
                      <td className="py-2.5"><StatusBadge status={r.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
