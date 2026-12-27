import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, FileSpreadsheet, Layers, Plus, Search } from 'lucide-react';
import { ActionBadge, PlatformBadge, PolicyBadge, SeverityBadge, StatusBadge, TrustScoreBadge } from '../components/Badges';
import { TableSkeleton } from '../components/Skeletons';
import { useToast } from '../hooks/useToast';
import { api } from '../services/api';
import { SUPPORTED_PLATFORMS, type Platform, type ReportSummary } from '../types';

export function ReportsPage() {
  const { showToast } = useToast();
  const [reports, setReports] = useState<ReportSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [platform, setPlatform] = useState('');
  const [category, setCategory] = useState('');
  const [severity, setSeverity] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [formPlatform, setFormPlatform] = useState<Platform>('X');
  const [extId, setExtId] = useState('');
  const [contentText, setContentText] = useState('');
  const [reason, setReason] = useState('');
  const [reporterRef, setReporterRef] = useState('user-report-01');
  const [credibility, setCredibility] = useState('0.75');
  const [submitting, setSubmitting] = useState(false);
  const [submitErr, setSubmitErr] = useState<string | null>(null);

  const [batchOpen, setBatchOpen] = useState(false);
  const [batchPlatform, setBatchPlatform] = useState<Platform>('X');
  const [batchLines, setBatchLines] = useState(
    'Thank you for this helpful video!\nURGENT! Claim your FREE cash prize at http://promo.test!\nYou are a worthless idiot and I will hurt you!',
  );
  const [batchBusy, setBatchBusy] = useState(false);

  const fetchReports = useCallback(() => {
    setLoading(true);
    setError(null);
    api
      .getReports({
        search: search || undefined,
        platform: platform || undefined,
        category: category || undefined,
        severity: severity || undefined,
        status: status || undefined,
        page,
        page_size: 12,
      })
      .then((res) => {
        setReports(res.items);
        setTotal(res.total);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to fetch reports'))
      .finally(() => setLoading(false));
  }, [search, platform, category, severity, status, page]);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitErr(null);
    try {
      const created = await api.createReport({
        platform: formPlatform,
        external_content_id: extId || `${formPlatform.toLowerCase()}-${Date.now()}`,
        content_text: contentText,
        report_reason: reason.trim() || undefined,
        reporter_ref: reporterRef,
        reporter_credibility: credibility ? Number(credibility) : null,
        auto_analyze: true,
      });
      setModalOpen(false);
      setExtId('');
      setContentText('');
      setReason('');
      setPage(1);
      showToast(`Report ${created.report_code} analyzed: ${created.recommended_action}`, 'success');
      fetchReports();
    } catch (err) {
      setSubmitErr(err instanceof Error ? err.message : 'Failed to submit report');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBatchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = batchLines
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 25);
    if (lines.length === 0) return;

    setBatchBusy(true);
    try {
      const created = await api.batchCreateReports(
        lines.map((line, i) => ({
          platform: batchPlatform,
          external_content_id: `${batchPlatform.toLowerCase()}-batch-${Date.now()}-${i + 1}`,
          content_text: line,
        })),
      );
      setBatchOpen(false);
      showToast(`Batch processed ${created.length} reports through the Hybrid AI pipeline.`, 'success');
      fetchReports();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Batch failed', 'error');
    } finally {
      setBatchBusy(false);
    }
  };

  const handleExport = async (fmt: 'csv' | 'json') => {
    try {
      const qs = new URLSearchParams({ fmt });
      if (platform) qs.set('platform', platform);
      if (severity) qs.set('severity', severity);
      if (status) qs.set('status', status);
      await api.downloadExport(`/reports/export?${qs.toString()}`, `moderation_reports.${fmt}`);
      showToast(`Exported reports as ${fmt.toUpperCase()}`, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Reports Management</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Submit, import (.csv/.json), batch-analyze, filter, and export multi-platform reports processed by the hybrid AI pipeline.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/bulk-import"
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> Import CSV/JSON
          </Link>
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
          <button
            type="button"
            onClick={() => setBatchOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            <Layers className="h-3.5 w-3.5" /> Batch Analyze
          </button>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Submit New Report
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search code, text, content ID..."
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
        </div>
        <select
          value={platform}
          onChange={(e) => {
            setPage(1);
            setPlatform(e.target.value);
          }}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
        >
          <option value="">All Platforms</option>
          {SUPPORTED_PLATFORMS.map((p) => (
            <option key={p} value={p}>
              {p === 'X' ? 'X (Twitter)' : p}
            </option>
          ))}
        </select>
        <select
          value={category}
          onChange={(e) => {
            setPage(1);
            setCategory(e.target.value);
          }}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
        >
          <option value="">All Categories</option>
          <option value="toxicity">Toxicity</option>
          <option value="hate_speech">Hate Speech</option>
          <option value="spam">Spam</option>
          <option value="sensitive">Sensitive</option>
          <option value="violence">Violence</option>
        </select>
        <select
          value={severity}
          onChange={(e) => {
            setPage(1);
            setSeverity(e.target.value);
          }}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
        >
          <option value="">All Severities</option>
          <option value="Low">Low</option>
          <option value="Medium">Medium</option>
          <option value="High">High</option>
        </select>
        <select
          value={status}
          onChange={(e) => {
            setPage(1);
            setStatus(e.target.value);
          }}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
        >
          <option value="">All Statuses</option>
          <option value="PENDING">PENDING</option>
          <option value="PROCESSED">PROCESSED</option>
          <option value="ESCALATED">ESCALATED</option>
          <option value="REVIEWED">REVIEWED</option>
        </select>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <TableSkeleton rows={6} />
        ) : reports.length === 0 ? (
          <p className="p-10 text-center text-sm text-slate-500">No reports match the current filters.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Report ID</th>
                  <th className="px-4 py-3">Platform</th>
                  <th className="px-4 py-3">Reported Content</th>
                  <th className="px-4 py-3">Violations &amp; Policy</th>
                  <th className="px-4 py-3">Credibility</th>
                  <th className="px-4 py-3">Severity</th>
                  <th className="px-4 py-3">Decision</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Reports</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {reports.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono text-xs font-semibold">
                      <Link to={`/reports/${r.id}`} className="text-blue-600 hover:underline dark:text-blue-400">
                        {r.report_code}
                      </Link>
                    </td>
                    <td className="px-4 py-3"><PlatformBadge platform={r.platform} /></td>
                    <td className="max-w-sm px-4 py-3">
                      <p className="truncate text-slate-800 dark:text-slate-200">{r.content_text}</p>
                      <p className="text-xs text-slate-400">ID: {r.external_content_id}</p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        <PolicyBadge section={r.policy_section} title={r.policy_title} />
                        {r.violation_categories.map((cat) => (
                          <span
                            key={cat}
                            className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                          >
                            {cat}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3"><TrustScoreBadge score={r.report_trust_score} /></td>
                    <td className="px-4 py-3"><SeverityBadge severity={r.severity_level} /></td>
                    <td className="px-4 py-3"><ActionBadge action={r.final_action} /></td>
                    <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{r.report_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
          <span>Total: {total} report(s)</span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="rounded border border-slate-300 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              Previous
            </button>
            <span className="px-2 py-1">Page {page}</span>
            <button
              type="button"
              disabled={page * 12 >= total}
              onClick={() => setPage((p) => p + 1)}
              className="rounded border border-slate-300 px-3 py-1 disabled:opacity-40 dark:border-slate-700"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Submit Report Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Submit Social Media Report</h2>
            <p className="mt-1 text-xs text-slate-500">
              Submitted content is analyzed by all 5 BERT modules, Random Forest severity, and Decision Engine.
            </p>
            {submitErr && <div className="mt-3 rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{submitErr}</div>}
            <form onSubmit={handleSubmitReport} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Platform</label>
                  <select
                    value={formPlatform}
                    onChange={(e) => setFormPlatform(e.target.value as Platform)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  >
                    {SUPPORTED_PLATFORMS.map((p) => (
                      <option key={p} value={p}>
                        {p === 'X' ? 'X (Twitter)' : p}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    External Content ID
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. tweet-90210"
                    value={extId}
                    onChange={(e) => setExtId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Reported Text</label>
                <textarea
                  rows={4}
                  required
                  value={contentText}
                  onChange={(e) => setContentText(e.target.value)}
                  placeholder="Paste the reported post or comment text..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Report Reason (optional — auto-classified by AI if blank)
                </label>
                <input
                  type="text"
                  value={reason}
                  placeholder="Leave blank for automatic AI classification"
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Reporter Ref</label>
                  <input
                    type="text"
                    required
                    value={reporterRef}
                    onChange={(e) => setReporterRef(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Credibility (0–1)</label>
                  <input
                    type="number"
                    min="0"
                    max="1"
                    step="0.05"
                    value={credibility}
                    onChange={(e) => setCredibility(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {submitting ? 'Running AI Pipeline...' : 'Submit & Analyze'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Batch Analyze Modal */}
      {batchOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Batch Report Analysis</h2>
            <p className="mt-1 text-xs text-slate-500">
              Enter one post/comment per line (up to 25 lines) to classify all entries through the 5-BERT + RF pipeline.
            </p>
            <form onSubmit={handleBatchSubmit} className="mt-4 space-y-3">
              <select
                value={batchPlatform}
                onChange={(e) => setBatchPlatform(e.target.value as Platform)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                {SUPPORTED_PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {p === 'X' ? 'X (Twitter)' : p}
                  </option>
                ))}
              </select>
              <textarea
                rows={6}
                value={batchLines}
                onChange={(e) => setBatchLines(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white p-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBatchOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={batchBusy}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {batchBusy ? 'Processing Batch...' : 'Run Batch Moderation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
