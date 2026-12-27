import React, { useEffect, useState } from 'react';
import { BookOpenCheck, Cpu, ShieldAlert, ShieldCheck } from 'lucide-react';
import { PolicyBadge } from '../components/Badges';
import { TableSkeleton } from '../components/Skeletons';
import { api } from '../services/api';
import { SUPPORTED_PLATFORMS, type PolicyCatalogEntry } from '../types';

export function PolicyGuidePage() {
  const [policies, setPolicies] = useState<PolicyCatalogEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .getPolicies()
      .then(setPolicies)
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          Policy Mapping &amp; Hybrid AI Architecture Guide
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Reference guide detailing the end-to-end moderation workflow, Pre-NLP Report Credibility Evaluation, and structured Policy Sections.
        </p>
      </div>

      {/* Three Architecture Pillars */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-sm font-bold text-indigo-600 dark:text-indigo-400">
            <Cpu className="h-4 w-4" />
            <span>1. Report Ingestion &amp; Multi-Platform</span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Ingests reported content, optional context/reason, reporter history, and timestamps across supported social platforms:{' '}
            <strong>{SUPPORTED_PLATFORMS.join(', ')}</strong>, both individually and via <strong>.csv / .json bulk import</strong>.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-sm font-bold text-teal-600 dark:text-teal-400">
            <ShieldAlert className="h-4 w-4" />
            <span>2. Pre-NLP Report Credibility Check</span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Before running BERT classifiers, the Credibility Evaluator examines reporter historical accuracy, mass-report counts,
            and sudden 15-minute brigading spikes to output a bounded <code className="font-mono">report_trust_score</code> in{' '}
            <strong>[0, 1]</strong>.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-sm font-bold text-purple-600 dark:text-purple-400">
            <BookOpenCheck className="h-4 w-4" />
            <span>3. Policy Mapping &amp; Decision Engine</span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Outputs from all five fine-tuned BERT transformers are mapped to explicit <strong>Violation Categories</strong> and{' '}
            <strong>Policy Sections</strong>, scored by Random Forest severity, and routed to ALLOW, WARN, REMOVE, or ESCALATE.
          </p>
        </div>
      </div>

      {/* Policy Catalog Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <ShieldCheck className="h-4 w-4 text-indigo-600" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Automated Violation Category → Policy Section Mapping Table
          </h2>
        </div>

        {loading ? (
          <div className="p-4">
            <TableSkeleton rows={6} />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm dark:divide-slate-800">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 text-left">Policy Section</th>
                  <th className="px-4 py-3 text-left">Policy Title</th>
                  <th className="px-4 py-3 text-left">AI Violation Category</th>
                  <th className="px-4 py-3 text-left">Description</th>
                  <th className="px-4 py-3 text-left">Default Policy Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {policies.map((p) => (
                  <tr key={p.violation_category}>
                    <td className="whitespace-nowrap px-4 py-3">
                      <PolicyBadge section={p.policy_section} title={p.policy_title} />
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">{p.policy_title}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-300">
                      {p.violation_category}
                    </td>
                    <td className="max-w-md px-4 py-3 text-xs text-slate-600 dark:text-slate-300">{p.description}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                      {p.default_enforcement}
                    </td>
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
