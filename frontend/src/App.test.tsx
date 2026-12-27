import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActionBadge, PlatformBadge, PolicyBadge, SeverityBadge, StatusBadge, TrustScoreBadge } from './components/Badges';
import { ConfirmDialog } from './components/ConfirmDialog';
import { PipelineVisualizer } from './components/PipelineVisualizer';
import { CardSkeleton } from './components/Skeletons';
import { AuthProvider } from './hooks/useAuth';
import { ThemeProvider } from './hooks/useTheme';
import { ToastProvider } from './hooks/useToast';
import { AIAnalysisPage } from './pages/AIAnalysisPage';
import { BulkImportPage } from './pages/BulkImportPage';
import { DashboardPage } from './pages/DashboardPage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { ModelManagementPage } from './pages/ModelManagementPage';
import { PolicyGuidePage } from './pages/PolicyGuidePage';
import { SettingsPage } from './pages/SettingsPage';
import { UserPortalPage } from './pages/UserPortalPage';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Moderation UI Components & Pages', () => {
  it('renders action, severity, multi-platform, trust score, policy, and status badges', () => {
    render(
      <div>
        <ActionBadge action="REMOVE" />
        <SeverityBadge severity="High" />
        <StatusBadge status="ESCALATED" />
        <PlatformBadge platform="YouTube" />
        <PlatformBadge platform="Reddit" />
        <TrustScoreBadge score={0.85} />
        <PolicyBadge section="Policy §1.2" title="Direct Threats" />
      </div>,
    );
    expect(screen.getByText('REMOVE')).toBeInTheDocument();
    expect(screen.getByText('High')).toBeInTheDocument();
    expect(screen.getByText('ESCALATED')).toBeInTheDocument();
    expect(screen.getByText('YouTube')).toBeInTheDocument();
    expect(screen.getByText('Reddit')).toBeInTheDocument();
    expect(screen.getByText('Trust 0.85')).toBeInTheDocument();
    expect(screen.getByText('Policy §1.2')).toBeInTheDocument();
  });

  it('renders confirmation dialog when open', () => {
    render(
      <ConfirmDialog
        open={true}
        title="Confirm Override"
        message="Apply override?"
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(screen.getByText('Confirm Override')).toBeInTheDocument();
    expect(screen.getByText('Apply override?')).toBeInTheDocument();
  });

  it('renders LandingPage overview with architecture, AI modules, and Sign In link', () => {
    render(
      <ThemeProvider>
        <MemoryRouter>
          <LandingPage />
        </MemoryRouter>
      </ThemeProvider>,
    );
    expect(screen.getByRole('heading', { name: 'Pre-NLP Report Credibility Evaluation' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Violation & Policy Section Mapping' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Launch Platform/i })).toHaveAttribute('href', '/login');
  });

  it('renders login page without exposed credentials and with working dark/light mode toggle', () => {
    localStorage.clear();
    document.documentElement.classList.remove('dark');
    render(
      <ThemeProvider>
        <MemoryRouter>
          <AuthProvider>
            <LoginPage />
          </AuthProvider>
        </MemoryRouter>
      </ThemeProvider>,
    );
    expect(screen.getByText('Hybrid AI Framework for Automated Content Moderation')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sign In to Dashboard/i })).toBeInTheDocument();
    expect(screen.queryByText(/Auto-Fill Credentials/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/User@123/i)).not.toBeInTheDocument();

    const toggle = screen.getByRole('button', { name: /Toggle dark mode/i });
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    fireEvent.click(toggle);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    fireEvent.click(toggle);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('renders AIAnalysisPage form and controls', () => {
    render(<AIAnalysisPage />);
    expect(screen.getByText('Live Hybrid AI Analyzer')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Run Hybrid Inference/i })).toBeInTheDocument();
  });

  it('renders DashboardPage KPIs from API response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/analytics/dashboard')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              totals: {
                total_reports: 4,
                pending_reports: 0,
                processed_reports: 3,
                escalated_reports: 1,
                reviewed_reports: 1,
                high_severity_reports: 1,
                override_count: 0,
              },
              platform_distribution: [{ platform: 'X', count: 2 }],
              violation_distribution: [{ category: 'spam', count: 1 }],
              severity_distribution: [{ severity: 'Low', count: 3 }],
              decision_distribution: [{ action: 'ALLOW', count: 2 }],
            }),
          });
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({ items: [], total: 0, page: 1, page_size: 6 }),
        });
      }),
    );

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Moderation Overview')).toBeInTheDocument());
    expect(screen.getByText('Total Reports')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
  });

  it('renders SettingsPage thresholds from API', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          json: async () => ({
            low_confidence_threshold: 0.65,
            warn_confidence_threshold: 0.65,
            auto_remove_confidence_threshold: 0.85,
            disagreement_escalation_threshold: 0.55,
            high_report_volume_escalation: 5,
            contextual_review_categories: ['violence'],
            severe_auto_remove_categories: ['threat'],
          }),
        }),
      ),
    );

    render(<SettingsPage />);
    await waitFor(() => expect(screen.getByText('Decision Engine Policy Settings')).toBeInTheDocument());
    expect(screen.getByText('0.85')).toBeInTheDocument();
  });

  it('renders UserPortalPage for reporter workflow', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          json: async () => ({ items: [], total: 0, page: 1, page_size: 25 }),
        }),
      ),
    );

    render(
      <MemoryRouter>
        <AuthProvider>
          <UserPortalPage />
        </AuthProvider>
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText('Report Harmful Content')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /Submit Text for AI Moderation/i })).toBeInTheDocument();
  });

  it('renders Explainable PipelineVisualizer and CardSkeleton cleanly', () => {
    render(
      <ThemeProvider>
        <ToastProvider>
          <CardSkeleton count={2} />
          <PipelineVisualizer
            classifiers={[
              {
                classifier_name: 'spam',
                predicted_label: 'SPAM',
                confidence: 0.99,
                is_violation: true,
                probabilities: { ham: 0.01, spam: 0.99 },
                latency_ms: 15,
              },
            ]}
            severityLevel="Medium"
            severityScore={0.55}
            recommendedAction="WARN"
            finalAction="WARN"
            requiresHumanReview={false}
            explanation="Detected spam signal."
          />
        </ToastProvider>
      </ThemeProvider>,
    );
    expect(screen.getByText('Explainable Hybrid AI Execution Flow')).toBeInTheDocument();
    expect(screen.getByText('Detected spam signal.')).toBeInTheDocument();
  });

  it('renders ModelManagementPage versions and weight status', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/retraining/versions')) {
          return Promise.resolve({
            ok: true,
            json: async () => [
              {
                id: 1,
                module_name: 'severity',
                version_tag: 'severity-rf-v1',
                artifact_path: 'ml/severity/artifacts/severity_rf.joblib',
                metrics_json: {},
                dataset_version: 'baseline-v1',
                is_production: true,
                validation_status: 'APPROVED',
                trained_at: new Date().toISOString(),
              },
            ],
          });
        }
        if (url.includes('/retraining/feedback')) {
          return Promise.resolve({ ok: true, json: async () => [] });
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({
            severity_available: true,
            model_status: { spam: { available: true, version: 'spam-bert-v1' } },
          }),
        });
      }),
    );

    render(<ModelManagementPage />);
    await waitFor(() =>
      expect(screen.getByText(/Model Registry & Controlled Retraining/i)).toBeInTheDocument(),
    );
    expect(screen.getByText('severity-rf-v1')).toBeInTheDocument();
  });

  it('renders BulkImportPage and loads sample CSV preview rows', async () => {
    render(
      <ThemeProvider>
        <ToastProvider>
          <MemoryRouter>
            <AuthProvider>
              <BulkImportPage />
            </AuthProvider>
          </MemoryRouter>
        </ToastProvider>
      </ThemeProvider>,
    );
    expect(screen.getByText(/Bulk Import & AI Review/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Load Sample CSV/i }));
    await waitFor(() => expect(screen.getByText(/yt-demo-101/i)).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /Import & Run AI Review \(6 rows\)/i })).toBeInTheDocument();
  });

  it('renders PolicyGuidePage catalog from API', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          json: async () => [
            {
              policy_section: 'Policy §3.1',
              policy_title: 'Spam, Phishing & Commercial Manipulation',
              violation_category: 'spam',
              description: 'Unsolicited promotional links.',
              default_enforcement: 'WARN / REMOVE',
            },
          ],
        }),
      ),
    );
    render(<PolicyGuidePage />);
    await waitFor(() => expect(screen.getByText('Policy §3.1')).toBeInTheDocument());
    expect(screen.getByText('Spam, Phishing & Commercial Manipulation')).toBeInTheDocument();
  });
});
