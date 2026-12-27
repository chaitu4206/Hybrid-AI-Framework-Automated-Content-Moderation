import React from 'react';
import { ArrowRight, BookOpenCheck, Cpu, FileCheck2, Gauge, Scale, ShieldAlert, ShieldCheck } from 'lucide-react';
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import { ActionBadge, PolicyBadge, SeverityBadge, TrustScoreBadge } from './Badges';

export interface SimpleClassifierData {
  classifier_name: string;
  predicted_label: string;
  confidence: number;
  is_violation: boolean;
  probabilities: Record<string, number>;
  latency_ms?: number;
}

function getViolationScorePercent(item: SimpleClassifierData): number {
  const p = item.probabilities || {};
  if (item.classifier_name === 'toxicity') {
    const vals = Object.values(p).map(Number);
    return vals.length ? Math.round(Math.max(...vals) * 100) : 0;
  }
  if (item.classifier_name === 'hate_speech') {
    return Math.round(Math.max(Number(p.hate_speech || 0), Number(p.offensive_language || 0)) * 100);
  }
  if (item.classifier_name === 'spam') return Math.round(Number(p.spam || 0) * 100);
  if (item.classifier_name === 'sensitive') return Math.round(Number(p.sensitive || 0) * 100);
  if (item.classifier_name === 'violence') return Math.round(Number(p.violence || 0) * 100);
  return Math.round(item.confidence * 100);
}

const MODULE_LABELS: Record<string, string> = {
  toxicity: 'Toxicity',
  hate_speech: 'Hate Speech',
  spam: 'Spam',
  sensitive: 'Sensitive',
  violence: 'Violence',
};

export function PipelineVisualizer({
  classifiers,
  severityLevel,
  severityScore,
  recommendedAction,
  finalAction,
  requiresHumanReview,
  explanation,
  reportTrustScore,
  credibilityTier,
  brigadingDetected,
  massReportDetected,
  policySection,
  policyTitle,
}: {
  classifiers: SimpleClassifierData[];
  severityLevel?: string | null;
  severityScore?: number | null;
  recommendedAction?: string | null;
  finalAction?: string | null;
  requiresHumanReview?: boolean;
  explanation?: string | null;
  reportTrustScore?: number | null;
  credibilityTier?: string | null;
  brigadingDetected?: boolean;
  massReportDetected?: boolean;
  policySection?: string | null;
  policyTitle?: string | null;
}) {
  const activeViolations = classifiers.filter((c) => c.is_violation).map((c) => MODULE_LABELS[c.classifier_name] || c.classifier_name);
  const totalLatency = classifiers.reduce((acc, c) => acc + (c.latency_ms || 0), 0);

  const radarData = classifiers.map((c) => ({
    category: MODULE_LABELS[c.classifier_name] || c.classifier_name,
    risk: getViolationScorePercent(c),
  }));

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Explainable Hybrid AI Execution Flow
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ingestion → Pre-NLP Credibility Check → 5× BERT → Policy Mapping → RF Severity → Rule Decision
            {totalLatency > 0 ? ` • ${totalLatency.toFixed(0)} ms total inference` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <TrustScoreBadge score={reportTrustScore} />
          <PolicyBadge section={policySection} title={policyTitle} />
          <SeverityBadge severity={severityLevel} />
          <ActionBadge action={finalAction || recommendedAction} />
        </div>
      </div>

      {/* 6-Stage Visual Pipeline (Figures 6.1, 6.2, 6.3) */}
      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex items-center justify-between text-xs font-semibold text-blue-600 dark:text-blue-400">
            <span className="flex items-center gap-1.5">
              <FileCheck2 className="h-3.5 w-3.5" /> 1. Ingestion
            </span>
            <ArrowRight className="hidden h-3.5 w-3.5 text-slate-400 lg:block" />
          </div>
          <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-400">
            Platform context, timestamp &amp; text sanitized.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex items-center justify-between text-xs font-semibold text-teal-600 dark:text-teal-400">
            <span className="flex items-center gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5" /> 2. Credibility
            </span>
            <ArrowRight className="hidden h-3.5 w-3.5 text-slate-400 lg:block" />
          </div>
          <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-400">
            {reportTrustScore !== null && reportTrustScore !== undefined
              ? `Trust ${reportTrustScore.toFixed(2)} (${credibilityTier || 'Evaluated'})`
              : 'Pre-NLP trust evaluated'}
            {brigadingDetected ? ' • Brigading spike' : massReportDetected ? ' • Mass report' : ''}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex items-center justify-between text-xs font-semibold text-indigo-600 dark:text-indigo-400">
            <span className="flex items-center gap-1.5">
              <Cpu className="h-3.5 w-3.5" /> 3. 5× BERT
            </span>
            <ArrowRight className="hidden h-3.5 w-3.5 text-slate-400 lg:block" />
          </div>
          <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-400">
            {activeViolations.length > 0
              ? `Flagged: ${activeViolations.join(', ')}`
              : 'All modules clean'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex items-center justify-between text-xs font-semibold text-purple-600 dark:text-purple-400">
            <span className="flex items-center gap-1.5">
              <BookOpenCheck className="h-3.5 w-3.5" /> 4. Policy Map
            </span>
            <ArrowRight className="hidden h-3.5 w-3.5 text-slate-400 lg:block" />
          </div>
          <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-400">
            {policySection ? `${policySection}: ${policyTitle || ''}` : 'Policy §0.0 / Assigned'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex items-center justify-between text-xs font-semibold text-amber-600 dark:text-amber-400">
            <span className="flex items-center gap-1.5">
              <Gauge className="h-3.5 w-3.5" /> 5. RF Severity
            </span>
            <ArrowRight className="hidden h-3.5 w-3.5 text-slate-400 lg:block" />
          </div>
          <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-400">
            {severityLevel || '—'} ({severityScore !== null && severityScore !== undefined ? severityScore.toFixed(3) : '—'})
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            <ShieldCheck className="h-3.5 w-3.5" /> 6. Rule &amp; Review
          </div>
          <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-400">
            {requiresHumanReview
              ? `AI=${recommendedAction || 'ESCALATE'} → Human Queue`
              : `Finalized (${finalAction || recommendedAction || '—'})`}
          </p>
        </div>
      </div>

      {/* Radar Chart + Rule Explanation */}
      <div className="mt-5 grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
        <div className="h-56 lg:col-span-5">
          <ResponsiveContainer width="100%" height="100%">
            <RadarChart data={radarData}>
              <PolarGrid stroke="#cbd5e1" />
              <PolarAngleAxis dataKey="category" tick={{ fontSize: 11, fill: '#64748b' }} />
              <PolarRadiusAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
              <Radar
                name="Violation Risk (%)"
                dataKey="risk"
                stroke="#2563eb"
                fill="#3b82f6"
                fillOpacity={0.35}
              />
              <Tooltip />
            </RadarChart>
          </ResponsiveContainer>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300 lg:col-span-7">
          <p className="font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Rule-Based Explainability
          </p>
          <p className="mt-2">{explanation || 'Decision reasoning pending.'}</p>
        </div>
      </div>
    </div>
  );
}
