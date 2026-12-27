import React from 'react';

const ACTION_COLORS: Record<string, string> = {
  ALLOW: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  WARN: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  REMOVE: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  ESCALATE: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800',
};

const SEVERITY_COLORS: Record<string, string> = {
  Low: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  Medium: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  High: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
};

const STATUS_COLORS: Record<string, string> = {
  PENDING: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  PROCESSED: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
  ESCALATED: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800',
  REVIEWED: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  DISMISSED: 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
};

export function ActionBadge({ action }: { action?: string | null }) {
  if (!action) return <span className="text-xs text-slate-400">—</span>;
  const cls = ACTION_COLORS[action] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cls}`}>
      {action}
    </span>
  );
}

export function SeverityBadge({ severity }: { severity?: string | null }) {
  if (!severity) return <span className="text-xs text-slate-400">—</span>;
  const cls = SEVERITY_COLORS[severity] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cls}`}>
      {severity}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const cls = STATUS_COLORS[status] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${cls}`}>
      {status}
    </span>
  );
}

const PLATFORM_COLORS: Record<string, string> = {
  X: 'bg-slate-900 text-white dark:bg-slate-700',
  YouTube: 'bg-red-600 text-white',
  Reddit: 'bg-orange-600 text-white',
  Instagram: 'bg-gradient-to-r from-pink-600 to-amber-500 text-white',
  Facebook: 'bg-blue-600 text-white',
  TikTok: 'bg-zinc-900 text-cyan-300 border border-cyan-500/40',
  Discord: 'bg-indigo-600 text-white',
  Telegram: 'bg-sky-500 text-white',
  Other: 'bg-slate-500 text-white',
};

export function PlatformBadge({ platform }: { platform: string }) {
  const cls = PLATFORM_COLORS[platform] || PLATFORM_COLORS.Other;
  return (
    <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold ${cls}`}>
      {platform}
    </span>
  );
}

export function TrustScoreBadge({ score }: { score?: number | null }) {
  if (score === null || score === undefined) return <span className="text-xs text-slate-400">—</span>;
  const cls =
    score >= 0.7
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
      : score >= 0.45
        ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
        : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800';
  return (
    <span
      title="Pre-NLP report_trust_score in [0, 1] (Figure 6.2)"
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${cls}`}
    >
      Trust {score.toFixed(2)}
    </span>
  );
}

export function PolicyBadge({ section, title }: { section?: string | null; title?: string | null }) {
  if (!section) return <span className="text-xs text-slate-400">—</span>;
  return (
    <span
      title={title || section}
      className="inline-flex items-center rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
    >
      {section}
    </span>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  accent = 'blue',
}: {
  label: string;
  value: number | string;
  hint?: string;
  icon: React.ReactNode;
  accent?: 'blue' | 'amber' | 'rose' | 'emerald' | 'violet';
}) {
  const iconBg = {
    blue: 'bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400',
    amber: 'bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400',
    rose: 'bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-400',
    emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400',
    violet: 'bg-violet-50 text-violet-600 dark:bg-violet-950 dark:text-violet-400',
  }[accent];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{value}</p>
          {hint && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
        </div>
        <div className={`rounded-xl p-2.5 ${iconBg}`}>{icon}</div>
      </div>
    </div>
  );
}
