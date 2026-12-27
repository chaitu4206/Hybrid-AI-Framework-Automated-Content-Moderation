import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import { TableSkeleton } from '../components/Skeletons';
import { useToast } from '../hooks/useToast';
import { api } from '../services/api';
import type { AuditLog } from '../types';

export function AuditLogsPage() {
  const { showToast } = useToast();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [eventType, setEventType] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api
      .getAuditLogs({ event_type: eventType || undefined, limit: 150 })
      .then(setLogs)
      .finally(() => setLoading(false));
  }, [eventType]);

  const handleExport = async (fmt: 'csv' | 'json') => {
    try {
      const qs = new URLSearchParams({ fmt });
      if (eventType) qs.set('event_type', eventType);
      await api.downloadExport(`/auditing/export?${qs.toString()}`, `audit_logs.${fmt}`);
      showToast(`Exported audit logs as ${fmt.toUpperCase()}`, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Audit Logs &amp; Explainability</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Immutable operational record of report submissions, model inferences, decisions, and overrides.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() => handleExport('json')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            <Download className="h-3.5 w-3.5" /> JSON
          </button>
          <select
            value={eventType}
            onChange={(e) => setEventType(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-white"
          >
            <option value="">All Event Types</option>
            <option value="REPORT_CREATED">REPORT_CREATED</option>
            <option value="AI_CLASSIFICATION_COMPLETED">AI_CLASSIFICATION_COMPLETED</option>
            <option value="SEVERITY_PREDICTED">SEVERITY_PREDICTED</option>
            <option value="DECISION_GENERATED">DECISION_GENERATED</option>
            <option value="MODERATOR_APPROVED">MODERATOR_APPROVED</option>
            <option value="AI_DECISION_OVERRIDDEN">AI_DECISION_OVERRIDDEN</option>
            <option value="FEEDBACK_RECORDED">FEEDBACK_RECORDED</option>
            <option value="MODEL_RETRAINED">MODEL_RETRAINED</option>
            <option value="MODEL_PROMOTED">MODEL_PROMOTED</option>
          </select>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <TableSkeleton rows={6} />
        ) : logs.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">No audit records found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Event</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Entity</th>
                  <th className="px-4 py-3">Transition</th>
                  <th className="px-4 py-3">Details (click to expand)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {logs.map((log) => {
                  const isOpen = expandedId === log.id;
                  return (
                    <tr
                      key={log.id}
                      onClick={() => setExpandedId(isOpen ? null : log.id)}
                      className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <td className="whitespace-nowrap px-4 py-3 text-slate-500 dark:text-slate-400">
                        {new Date(log.created_at).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">{log.event_type}</td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{log.actor_name}</td>
                      <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                        {log.report_id ? (
                          <Link
                            to={`/reports/${log.report_id}`}
                            className="font-mono font-medium text-blue-600 hover:underline dark:text-blue-400"
                          >
                            {log.entity_id}
                          </Link>
                        ) : (
                          <span>{log.entity_id}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                        {log.previous_status || '—'} → {log.new_status || '—'}
                      </td>
                      <td className="max-w-md px-4 py-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {isOpen ? (
                          <pre className="whitespace-pre-wrap rounded-lg bg-slate-100 p-2 dark:bg-slate-950">
                            {JSON.stringify(log.details_json, null, 2)}
                          </pre>
                        ) : (
                          <span className="block truncate">{JSON.stringify(log.details_json)}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
