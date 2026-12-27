import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Download,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  Info,
  Layers,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  ActionBadge,
  PlatformBadge,
  PolicyBadge,
  SeverityBadge,
  StatusBadge,
  TrustScoreBadge,
} from '../components/Badges';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { api } from '../services/api';
import type { BulkImportResponse, ReportDetail, ReportSummary } from '../types';

const SAMPLE_CSV_CONTENT = `platform,external_content_id,content_text,report_reason
YouTube,yt-demo-101,"Thank you for this clear machine learning lecture!",
Reddit,rd-demo-102,"URGENT! Claim your FREE $5,000 crypto bonus at http://spam-gift.example.test now!",
X,x-demo-103,"You are a pathetic idiot and I swear I am going to hurt you if you reply again.",
Instagram,ig-demo-104,"This historical documentary discusses armed conflict and casualties in 1945.",
Discord,dc-demo-105,"Great community coding challenge this weekend, thanks everyone!",
TikTok,tt-demo-106,"Shut up you moron, nobody wants your trash advice here.",
`;

const SAMPLE_JSON_CONTENT = JSON.stringify(
  [
    {
      platform: 'Reddit',
      external_content_id: 'rd-json-201',
      content_text: 'Appreciate this open-source FastAPI and React tutorial series!',
    },
    {
      platform: 'Telegram',
      external_content_id: 'tg-json-202',
      content_text: 'FREE giveaway! Send 0.2 ETH to http://airdrop-promo.example.test and get 4 ETH!',
    },
    {
      platform: 'Facebook',
      external_content_id: 'fb-json-203',
      content_text: 'News article analyzing violent extremist threats and historical attacks.',
    },
    {
      platform: 'TikTok',
      external_content_id: 'tt-json-204',
      content_text: 'I swear I will find you and hurt you badly tonight.',
    },
  ],
  null,
  2,
);

interface PreviewRow {
  platform: string;
  external_content_id: string;
  content_text: string;
}

function parsePreviewRows(filename: string, text: string): PreviewRow[] {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.json')) {
    const parsed = JSON.parse(text);
    const list = Array.isArray(parsed) ? parsed : parsed.items || parsed.reports || parsed.data || [];
    return (list as Array<Record<string, unknown>>).slice(0, 100).map((row, idx) => ({
      platform: String(row.platform || row.source || 'Other'),
      external_content_id: String(row.external_content_id || row.content_id || row.id || `import-${idx + 1}`),
      content_text: String(row.content_text || row.text || row.content || row.comment || ''),
    }));
  }

  // Lightweight RFC-4180 CSV line parser for client-side preview
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const splitCsvLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const pIdx = headers.findIndex((h) => h === 'platform' || h === 'source');
  const idIdx = headers.findIndex((h) => ['external_content_id', 'content_id', 'post_id', 'id'].includes(h));
  const tIdx = headers.findIndex((h) =>
    ['content_text', 'text', 'content', 'comment', 'post', 'message'].includes(h),
  );

  return lines.slice(1, 101).map((line, idx) => {
    const cols = splitCsvLine(line);
    return {
      platform: pIdx >= 0 && cols[pIdx] ? cols[pIdx] : 'Other',
      external_content_id: idIdx >= 0 && cols[idIdx] ? cols[idIdx] : `import-${idx + 1}`,
      content_text: tIdx >= 0 ? cols[tIdx] || '' : cols[0] || '',
    };
  });
}

function readFileAsText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Failed to read file'));
    reader.readAsText(file);
  });
}

export function BulkImportPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewRows, setPreviewRows] = useState<PreviewRow[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<BulkImportResponse | null>(null);
  const [inspected, setInspected] = useState<ReportDetail | null>(null);

  const loadFileForPreview = async (file: File, knownText?: string) => {
    setParseError(null);
    setResult(null);
    setSelectedFile(file);
    try {
      const text = knownText ?? (await readFileAsText(file));
      const rows = parsePreviewRows(file.name, text);
      if (rows.length === 0) {
        setParseError('No valid report rows found. Ensure headers include platform and text/content_text.');
      }
      setPreviewRows(rows);
    } catch (err) {
      setPreviewRows([]);
      setParseError(err instanceof Error ? err.message : 'Unable to parse file preview.');
    }
  };

  const handleLoadDemo = (fmt: 'csv' | 'json') => {
    const content = fmt === 'csv' ? SAMPLE_CSV_CONTENT : SAMPLE_JSON_CONTENT;
    const mime = fmt === 'csv' ? 'text/csv' : 'application/json';
    const file = new File([content], `sample_multiplatform_reports.${fmt}`, { type: mime });
    void loadFileForPreview(file, content);
  };

  const handleDownloadSample = (fmt: 'csv' | 'json') => {
    const content = fmt === 'csv' ? SAMPLE_CSV_CONTENT : SAMPLE_JSON_CONTENT;
    const blob = new Blob([content], { type: fmt === 'csv' ? 'text/csv' : 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sample_reports_template.${fmt}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleRunImport = async () => {
    if (!selectedFile) return;
    setImporting(true);
    setParseError(null);
    try {
      const res = await api.importReportsFile(selectedFile);
      setResult(res);
      showToast(
        `Imported ${res.total_imported} reports (${res.escalated_count} escalated for human review).`,
        'success',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Bulk import failed';
      setParseError(msg);
      showToast(msg, 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleInspect = async (item: ReportSummary) => {
    try {
      const detail = await api.getReportById(item.id);
      setInspected(detail);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load report detail', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Bulk Import &amp; AI Review (.CSV / .JSON)
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Upload a multi-platform .csv or .json report batch (up to 100 items) to execute Pre-NLP Credibility Check,
            5× BERT classification, Policy Mapping, RF Severity, and Rule-Based Decision triage.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => handleDownloadSample('csv')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            <Download className="h-3.5 w-3.5" /> CSV Template
          </button>
          <button
            type="button"
            onClick={() => handleDownloadSample('json')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            <Download className="h-3.5 w-3.5" /> JSON Template
          </button>
        </div>
      </div>

      {/* Upload Dropzone Card */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">1. Choose .CSV or .JSON File</h2>

          <label
            htmlFor="bulk-file-input"
            className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-6 text-center transition hover:border-indigo-500 hover:bg-indigo-50/30 dark:border-slate-700 dark:bg-slate-950/60 dark:hover:border-indigo-400"
          >
            <Upload className="mb-2 h-8 w-8 text-indigo-600 dark:text-indigo-400" />
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              {selectedFile ? selectedFile.name : 'Click to select .csv or .json file'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Columns / keys: platform, content_text (or text), optional external_content_id
            </p>
            <input
              id="bulk-file-input"
              type="file"
              accept=".csv,.json,text/csv,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void loadFileForPreview(file);
              }}
            />
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Quick Sample Files:</span>
            <button
              type="button"
              onClick={() => handleLoadDemo('csv')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-indigo-500 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" /> Load Sample CSV (6 rows)
            </button>
            <button
              type="button"
              onClick={() => handleLoadDemo('json')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-indigo-500 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              <FileJson className="h-3.5 w-3.5 text-amber-600" /> Load Sample JSON (4 rows)
            </button>
          </div>

          {parseError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
              {parseError}
            </div>
          )}

          <button
            type="button"
            disabled={!selectedFile || importing || previewRows.length === 0}
            onClick={handleRunImport}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-600/20 transition hover:brightness-110 disabled:opacity-50"
          >
            <Layers className="h-4 w-4" />
            {importing ? 'Processing Batch through Hybrid AI...' : `Import & Run AI Review (${previewRows.length} rows)`}
          </button>
        </div>

        {/* Preview Pane */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">2. Parsed File Preview</h2>
          {previewRows.length === 0 ? (
            <div className="flex h-56 flex-col items-center justify-center text-center text-sm text-slate-400">
              <Info className="mb-2 h-8 w-8 text-slate-300 dark:text-slate-700" />
              <p>Select a .csv or .json file (or load a sample file) to preview parsed rows before running AI review.</p>
            </div>
          ) : (
            <div className="mt-3 max-h-64 overflow-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="min-w-full divide-y divide-slate-200 text-xs dark:divide-slate-800">
                <thead className="bg-slate-50 dark:bg-slate-950/60">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold text-slate-500">#</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-500">Platform</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-500">Content ID</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-500">Text Preview</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {previewRows.map((row, idx) => (
                    <tr key={`${row.external_content_id}-${idx}`}>
                      <td className="px-3 py-2 text-slate-400">{idx + 1}</td>
                      <td className="px-3 py-2"><PlatformBadge platform={row.platform} /></td>
                      <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-300">{row.external_content_id}</td>
                      <td className="max-w-md truncate px-3 py-2 text-slate-800 dark:text-slate-200">{row.content_text}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Bulk Review Outcomes */}
      {result && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] font-semibold uppercase text-slate-400">Imported</p>
              <p className="mt-1 text-xl font-bold text-slate-900 dark:text-white">{result.total_imported}</p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-800 dark:bg-emerald-950/40">
              <p className="text-[11px] font-semibold uppercase text-emerald-700 dark:text-emerald-300">Allow</p>
              <p className="mt-1 text-xl font-bold text-emerald-800 dark:text-emerald-200">{result.counts_by_action.ALLOW || 0}</p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-800 dark:bg-amber-950/40">
              <p className="text-[11px] font-semibold uppercase text-amber-700 dark:text-amber-300">Warn</p>
              <p className="mt-1 text-xl font-bold text-amber-800 dark:text-amber-200">{result.counts_by_action.WARN || 0}</p>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-4 dark:border-rose-800 dark:bg-rose-950/40">
              <p className="text-[11px] font-semibold uppercase text-rose-700 dark:text-rose-300">Remove</p>
              <p className="mt-1 text-xl font-bold text-rose-800 dark:text-rose-200">{result.counts_by_action.REMOVE || 0}</p>
            </div>
            <div className="rounded-xl border border-violet-200 bg-violet-50/70 p-4 dark:border-violet-800 dark:bg-violet-950/40">
              <p className="text-[11px] font-semibold uppercase text-violet-700 dark:text-violet-300">Escalated</p>
              <p className="mt-1 text-xl font-bold text-violet-800 dark:text-violet-200">{result.escalated_count}</p>
            </div>
            <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4 dark:border-teal-800 dark:bg-teal-950/40">
              <p className="text-[11px] font-semibold uppercase text-teal-700 dark:text-teal-300">Avg Trust</p>
              <p className="mt-1 text-xl font-bold text-teal-800 dark:text-teal-200">{result.avg_trust_score.toFixed(2)}</p>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3 dark:border-slate-800">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                3. AI Bulk Review Results — {result.filename}
              </h2>
              {result.escalated_count > 0 && user?.role !== 'user' && (
                <Link
                  to="/queue"
                  className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700"
                >
                  Review {result.escalated_count} Escalated in Queue
                </Link>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm dark:divide-slate-800">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950/60 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3 text-left">Report Code</th>
                    <th className="px-4 py-3 text-left">Platform</th>
                    <th className="px-4 py-3 text-left">Text</th>
                    <th className="px-4 py-3 text-left">Credibility</th>
                    <th className="px-4 py-3 text-left">Policy Section</th>
                    <th className="px-4 py-3 text-left">Severity</th>
                    <th className="px-4 py-3 text-left">AI Decision</th>
                    <th className="px-4 py-3 text-left">Status</th>
                    <th className="px-4 py-3 text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {result.items.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
                        {item.report_code}
                      </td>
                      <td className="px-4 py-3"><PlatformBadge platform={item.platform} /></td>
                      <td className="max-w-xs truncate px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
                        {item.content_text}
                      </td>
                      <td className="px-4 py-3"><TrustScoreBadge score={item.report_trust_score} /></td>
                      <td className="px-4 py-3"><PolicyBadge section={item.policy_section} title={item.policy_title} /></td>
                      <td className="px-4 py-3"><SeverityBadge severity={item.severity_level} /></td>
                      <td className="px-4 py-3"><ActionBadge action={item.final_action || item.recommended_action} /></td>
                      <td className="px-4 py-3"><StatusBadge status={item.status} /></td>
                      <td className="px-4 py-3 text-right">
                        {user?.role !== 'user' ? (
                          <Link
                            to={`/reports/${item.id}`}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                          >
                            Details <ExternalLink className="h-3 w-3" />
                          </Link>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleInspect(item)}
                            className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                          >
                            Inspect AI
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Detailed Modal for Reporter Inspect */}
      {inspected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-indigo-600" />
                <h3 className="font-mono text-base font-bold text-slate-900 dark:text-white">{inspected.report_code}</h3>
                <PlatformBadge platform={inspected.platform} />
              </div>
              <button
                type="button"
                onClick={() => setInspected(null)}
                className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                Close
              </button>
            </div>
            <p className="mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-800 dark:bg-slate-950/60 dark:text-slate-200">
              {inspected.content_text}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <TrustScoreBadge score={inspected.report_trust_score} />
              <PolicyBadge section={inspected.policy_section} title={inspected.policy_title} />
              <SeverityBadge severity={inspected.severity_level} />
              <ActionBadge action={inspected.final_action || inspected.recommended_action} />
              <StatusBadge status={inspected.status} />
            </div>
            {inspected.credibility_details_json && (
              <div className="mt-4 rounded-xl border border-teal-200 bg-teal-50/50 p-3 text-xs text-teal-900 dark:border-teal-900 dark:bg-teal-950/30 dark:text-teal-200">
                <p className="font-bold">Pre-NLP Report Credibility Evaluation (Figure 6.2)</p>
                <p className="mt-1">{inspected.credibility_details_json.summary}</p>
              </div>
            )}
            {inspected.moderation_decision && (
              <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                <p className="font-bold">Decision Engine Reasoning &amp; Policy Mapping</p>
                <p className="mt-1">{inspected.moderation_decision.explanation_text}</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
