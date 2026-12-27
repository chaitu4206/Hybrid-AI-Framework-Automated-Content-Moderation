import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  Cpu,
  Database,
  FileSpreadsheet,
  Flame,
  Gauge,
  GitBranch,
  Layers,
  Lock,
  MessageSquareWarning,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { ActionBadge, PlatformBadge, PolicyBadge } from '../components/Badges';
import { ThemeToggle } from '../components/ThemeToggle';
import { SUPPORTED_PLATFORMS } from '../types';

const AI_MODULES = [
  {
    name: '1. Toxicity Detection',
    policy: 'Policy §1.1 – §1.3',
    icon: MessageSquareWarning,
    accent: 'text-rose-600 bg-rose-50 dark:bg-rose-950/60 dark:text-rose-400',
    desc: 'Multi-label fine-tuned BERT classifier identifying toxic phrasing, severe toxicity, obscenity, insults, direct threats, and identity-based attacks.',
    dataset: 'Jigsaw Multi-Label Corpus',
  },
  {
    name: '2. Hate Speech Detection',
    policy: 'Policy §2.1',
    icon: ShieldAlert,
    accent: 'text-orange-600 bg-orange-50 dark:bg-orange-950/60 dark:text-orange-400',
    desc: 'Fine-tuned transformer distinguishing targeted hate speech and discriminatory harassment from general offensive language and benign dialogue.',
    dataset: 'Labeled Hate Speech Corpus',
  },
  {
    name: '3. Spam & Scam Detection',
    policy: 'Policy §3.1',
    icon: Layers,
    accent: 'text-amber-600 bg-amber-50 dark:bg-amber-950/60 dark:text-amber-400',
    desc: 'Detects promotional abuse, phishing lures, fake giveaways, suspicious shortened links, and repetitive commercial spam.',
    dataset: 'SMS / Comment Spam Corpus',
  },
  {
    name: '4. Sensitive Content',
    policy: 'Policy §4.1',
    icon: Sparkles,
    accent: 'text-purple-600 bg-purple-50 dark:bg-purple-950/60 dark:text-purple-400',
    desc: 'Flags mature, sensitive, or distressing textual material and routes nuanced context cleanly for human moderator verification.',
    dataset: 'Sensitive Content Dataset',
  },
  {
    name: '5. Violence Detection',
    policy: 'Policy §5.1',
    icon: Flame,
    accent: 'text-red-600 bg-red-50 dark:bg-red-950/60 dark:text-red-400',
    desc: 'Identifies physical harm and violent threats while separating news journalism, historical commentary, and educational discussions.',
    dataset: 'Contextual Violence Dataset',
  },
];

const PIPELINE_STEPS = [
  {
    step: '01',
    title: 'Report Ingestion Module',
    sub: 'Multi-platform single submission or .CSV / .JSON bulk batch with context & timestamps.',
    icon: FileSpreadsheet,
    color: 'text-blue-600 dark:text-blue-400',
  },
  {
    step: '02',
    title: 'Pre-NLP Credibility Check',
    sub: 'Evaluates reporter past accuracy, mass-report patterns & brigading spikes → trust [0, 1].',
    icon: ShieldCheck,
    color: 'text-teal-600 dark:text-teal-400',
  },
  {
    step: '03',
    title: '5× Specialized BERT Models',
    sub: 'Parallel transformer inference across toxicity, hate speech, spam, sensitive & violence.',
    icon: Cpu,
    color: 'text-indigo-600 dark:text-indigo-400',
  },
  {
    step: '04',
    title: 'Policy Mapping & RF Severity',
    sub: 'Maps violations to Policy §0.0–§5.1 and computes Random Forest severity (Low / Med / High).',
    icon: BookOpenCheck,
    color: 'text-purple-600 dark:text-purple-400',
  },
  {
    step: '05',
    title: 'Rule Engine & HITL Review',
    sub: 'Routes uncertain/contextual cases to human moderators and feeds validated retraining.',
    icon: Scale,
    color: 'text-emerald-600 dark:text-emerald-400',
  },
];

export function LandingPage() {
  return (
    <div className="min-h-screen bg-white text-slate-900 transition-colors dark:bg-[#070b14] dark:text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#070b14]/85">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 via-blue-600 to-violet-600 text-white shadow-md shadow-indigo-600/25">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                Hybrid AI Framework
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Automated Content Moderation
              </p>
            </div>
          </div>

          <nav className="hidden items-center gap-7 text-xs font-semibold text-slate-600 dark:text-slate-300 md:flex">
            <a href="#architecture" className="transition hover:text-indigo-600 dark:hover:text-indigo-400">
              Architecture
            </a>
            <a href="#modules" className="transition hover:text-indigo-600 dark:hover:text-indigo-400">
              5 AI Modules
            </a>
            <a href="#platforms" className="transition hover:text-indigo-600 dark:hover:text-indigo-400">
              Platforms &amp; Bulk Import
            </a>
            <a href="#governance" className="transition hover:text-indigo-600 dark:hover:text-indigo-400">
              Audit &amp; Retraining
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 via-blue-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-indigo-600/20 transition hover:brightness-110"
            >
              <span>Sign In</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-200/80 bg-gradient-to-b from-slate-50 via-white to-white py-16 dark:border-slate-800/80 dark:from-[#0b1120] dark:via-[#070b14] dark:to-[#070b14] sm:py-24">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="space-y-6 lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50/80 px-3.5 py-1 text-xs font-semibold text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
              <Sparkles className="h-3.5 w-3.5" />
              <span>B.E. Computer Science Major Project • Multi-Model NLP + HITL</span>
            </div>

            <h1 className="text-4xl font-extrabold leading-tight tracking-tight text-slate-900 dark:text-white sm:text-5xl">
              Hybrid AI Framework for{' '}
              <span className="bg-gradient-to-r from-indigo-600 via-blue-600 to-violet-600 bg-clip-text text-transparent">
                Automated Content Moderation
              </span>
            </h1>

            <p className="max-w-2xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
              An end-to-end, report-driven moderation platform combining{' '}
              <strong className="font-semibold text-slate-900 dark:text-white">Pre-NLP Report Credibility Evaluation</strong>,{' '}
              <strong className="font-semibold text-slate-900 dark:text-white">five specialized fine-tuned BERT classifiers</strong>,{' '}
              <strong className="font-semibold text-slate-900 dark:text-white">structured Policy Section mapping</strong>,{' '}
              <strong className="font-semibold text-slate-900 dark:text-white">Random Forest severity estimation</strong>, and{' '}
              <strong className="font-semibold text-slate-900 dark:text-white">Human-in-the-Loop governance</strong> across social platforms and bulk CSV/JSON batches.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/login"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 via-blue-600 to-violet-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:brightness-110"
              >
                <span>Launch Platform</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#architecture"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Explore Pipeline Architecture
              </a>
            </div>

            <div className="grid grid-cols-2 gap-4 pt-4 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-900/70">
                <p className="text-lg font-extrabold text-indigo-600 dark:text-indigo-400">5× BERT</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Fine-Tuned Transformers</p>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-900/70">
                <p className="text-lg font-extrabold text-teal-600 dark:text-teal-400">[0, 1]</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Pre-NLP Trust Score</p>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-900/70">
                <p className="text-lg font-extrabold text-purple-600 dark:text-purple-400">RF + Rules</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Explainable Decisions</p>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-900/70">
                <p className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400">CSV / JSON</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Bulk Batch Triage</p>
              </div>
            </div>
          </div>

          {/* Right Architecture Blueprint Card */}
          <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-2xl shadow-indigo-950/10 dark:border-slate-800 dark:bg-slate-900/90 dark:shadow-none lg:col-span-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  Live Hybrid Inference Blueprint
                </p>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Multi-Stage Moderation Execution Flow
                </h2>
              </div>
              <div className="flex gap-1.5">
                <ActionBadge action="ALLOW" />
                <ActionBadge action="WARN" />
                <ActionBadge action="REMOVE" />
                <ActionBadge action="ESCALATE" />
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {PIPELINE_STEPS.map(({ step, title, sub, icon: Icon, color }) => (
                <div
                  key={step}
                  className="flex items-start gap-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white shadow-sm dark:bg-slate-900">
                    <Icon className={`h-4 w-4 ${color}`} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">{title}</p>
                      <span className="font-mono text-[10px] font-bold text-slate-400">STAGE {step}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">{sub}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Architecture Deep Dive Section (Figures 6.1, 6.2, 6.3) */}
      <section id="architecture" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            System Architecture
          </p>
          <h2 className="mt-2 text-3xl font-extrabold text-slate-900 dark:text-white">
            Engineered Beyond Single-Model Classifiers
          </h2>
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
            Every submitted report moves through three verifiable AI verification gates before an enforcement decision is finalized.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="inline-flex rounded-xl bg-teal-50 p-3 text-teal-600 dark:bg-teal-950/60 dark:text-teal-400">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-base font-bold text-slate-900 dark:text-white">
              Pre-NLP Report Credibility Evaluation
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Evaluates <strong className="font-semibold">reporter past accuracy</strong>,{' '}
              <strong className="font-semibold">mass-report accumulation</strong>, and{' '}
              <strong className="font-semibold">sudden 15-minute brigading spikes</strong> before running transformer inference, producing a bounded{' '}
              <code className="font-mono">report_trust_score</code> in <code className="font-mono">[0, 1]</code>. Report volume alone is never treated as proof of harm.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="inline-flex rounded-xl bg-purple-50 p-3 text-purple-600 dark:bg-purple-950/60 dark:text-purple-400">
              <BookOpenCheck className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-base font-bold text-slate-900 dark:text-white">
              Violation &amp; Policy Section Mapping
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Maps active BERT predictions and sublabels to explicit violation categories and official Policy Sections (<code className="font-mono">Policy §0.0</code> through <code className="font-mono">Policy §5.1</code>), giving reporters and moderators deterministic regulatory traceability.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="inline-flex rounded-xl bg-amber-50 p-3 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
              <Gauge className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-base font-bold text-slate-900 dark:text-white">
              Random Forest Severity &amp; Rule Engine
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              A 16-feature Random Forest estimates harm severity (<code className="font-mono">Low</code>, <code className="font-mono">Medium</code>, <code className="font-mono">High</code>), while the configurable Rule-Based Decision Engine outputs <code className="font-mono">ALLOW</code>, <code className="font-mono">WARN</code>, <code className="font-mono">REMOVE</code>, or routes uncertain/contextual cases to <code className="font-mono">ESCALATE</code>.
            </p>
          </div>
        </div>
      </section>

      {/* 5 AI Modules */}
      <section id="modules" className="border-y border-slate-200/80 bg-slate-50/70 py-16 dark:border-slate-800/80 dark:bg-[#0b1120]/60">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Five Specialized BERT Classifiers
              </p>
              <h2 className="mt-1 text-3xl font-extrabold text-slate-900 dark:text-white">
                Multi-Domain NLP Safety Coverage
              </h2>
            </div>
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Test Live AI Analyzer <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {AI_MODULES.map(({ name, policy, icon: Icon, accent, desc, dataset }) => (
              <div
                key={name}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className={`inline-flex rounded-xl p-2.5 ${accent}`}>
                      <Icon className="h-5 w-5" />
                    </div>
                    <PolicyBadge section={policy} title={name} />
                  </div>
                  <h3 className="mt-4 text-base font-bold text-slate-900 dark:text-white">{name}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{desc}</p>
                </div>
                <p className="mt-4 border-t border-slate-100 pt-3 text-[11px] font-semibold text-slate-400 dark:border-slate-800">
                  Dataset Contract: {dataset}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Platforms & Bulk Import Section */}
      <section id="platforms" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-6">
            <p className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              Cross-Platform Ingestion &amp; Batch Import
            </p>
            <h2 className="text-3xl font-extrabold text-slate-900 dark:text-white">
              Multi-Platform Support &amp; <code className="font-mono">.CSV</code> / <code className="font-mono">.JSON</code> Batch Review
            </h2>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Reporters and moderation teams can submit individual reports or upload <code className="font-mono">.csv</code> and <code className="font-mono">.json</code> batches (up to 100 items at once) across all major social ecosystems—automatically receiving Pre-NLP trust scores, policy mappings, and AI/Human outcomes.
            </p>
            <div className="flex flex-wrap gap-2 pt-2">
              {SUPPORTED_PLATFORMS.map((p) => (
                <PlatformBadge key={p} platform={p} />
              ))}
            </div>
          </div>

          <div id="governance" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <Scale className="h-5 w-5 text-violet-600 dark:text-violet-400" />
              <h3 className="mt-3 text-sm font-bold text-slate-900 dark:text-white">Human-in-the-Loop Queue</h3>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                Low-confidence, conflicting, or contextual cases escalate cleanly to human moderators with full AI explanations and decision override justifications.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <Database className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              <h3 className="mt-3 text-sm font-bold text-slate-900 dark:text-white">Immutable Audit Trails</h3>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                10-table normalized relational schema recording report creation, credibility checks, predictions, decisions, and overrides with CSV/JSON exports.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <RefreshCw className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              <h3 className="mt-3 text-sm font-bold text-slate-900 dark:text-white">Governed Retraining</h3>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                Only validated human feedback enters versioned datasets; candidate models are evaluated against active production baselines before promotion.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <Lock className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
              <h3 className="mt-3 text-sm font-bold text-slate-900 dark:text-white">Role-Based Access Control</h3>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                Dedicated workspaces for Community Reporters, Human Moderators, Analysts, and System Administrators with JWT authentication.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom CTA & Footer */}
      <footer className="border-t border-slate-200/80 bg-slate-50 py-12 dark:border-slate-800 dark:bg-[#0b1120]">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-6 px-4 text-center sm:flex-row sm:px-6 sm:text-left lg:px-8">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Hybrid AI Framework for Automated Content Moderation
            </h3>
            <p className="mt-1 flex flex-wrap items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400 sm:justify-start">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              <span>FastAPI • PyTorch • Hugging Face BERT • Scikit-learn RF • React • TypeScript • PostgreSQL</span>
            </p>
          </div>
          <div className="flex items-center gap-3">
            <GitBranch className="hidden h-4 w-4 text-slate-400 sm:block" />
            <Link
              to="/login"
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 px-5 py-2.5 text-xs font-semibold text-white shadow-md shadow-indigo-600/20 hover:brightness-110"
            >
              Sign In to Platform <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
