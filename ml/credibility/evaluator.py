"""Report Credibility Evaluation Module (Pre-NLP Trust Scoring).

Implements Figure 6.2: Evaluates reporter accuracy, mass-report patterns, and
sudden reporting spikes (brigading) BEFORE running NLP inference, producing a
bounded report_trust_score in [0, 1].
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any, Dict, List


@dataclass
class CredibilityEvaluationResult:
    report_trust_score: float
    credibility_tier: str
    reporter_past_accuracy: float
    report_count: int
    recent_spike_count: int
    reporter_recent_burst_count: int
    mass_report_detected: bool
    brigading_detected: bool
    signals: List[str]
    summary: str

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


class ReportCredibilityEvaluator:
    """Evaluates report trust prior to NLP inference (Figure 6.2)."""

    def __init__(
        self,
        mass_report_threshold: int = 5,
        brigading_spike_threshold: int = 4,
        reporter_burst_threshold: int = 5,
    ) -> None:
        self.mass_report_threshold = mass_report_threshold
        self.brigading_spike_threshold = brigading_spike_threshold
        self.reporter_burst_threshold = reporter_burst_threshold

    def evaluate(
        self,
        *,
        reporter_past_accuracy: float = 0.65,
        report_count: int = 1,
        recent_spike_count: int = 1,
        reporter_recent_burst_count: int = 1,
    ) -> CredibilityEvaluationResult:
        accuracy = max(0.0, min(1.0, float(reporter_past_accuracy)))
        count = max(1, int(report_count))
        spike = max(1, int(recent_spike_count))
        burst = max(1, int(reporter_recent_burst_count))

        signals: List[str] = []
        score = 0.40 + 0.55 * accuracy

        mass_report_detected = count >= self.mass_report_threshold
        if mass_report_detected:
            # High repetition on a single item lowers individual report independence slightly
            # without discarding the content.
            mass_penalty = min(0.22, 0.08 + 0.02 * (count - self.mass_report_threshold))
            score -= mass_penalty
            signals.append(f"Mass-report pattern detected ({count} total reports on target content)")

        brigading_detected = (
            spike >= self.brigading_spike_threshold
            or burst >= self.reporter_burst_threshold
        )
        if spike >= self.brigading_spike_threshold:
            spike_penalty = min(0.28, 0.14 + 0.03 * (spike - self.brigading_spike_threshold))
            score -= spike_penalty
            signals.append(f"Sudden spike / potential brigading ({spike} reports in short window)")

        if burst >= self.reporter_burst_threshold:
            burst_penalty = min(0.20, 0.10 + 0.02 * (burst - self.reporter_burst_threshold))
            score -= burst_penalty
            signals.append(f"Rapid repeat submissions by same reporter ({burst} recent reports)")

        if accuracy >= 0.75 and not signals:
            score += 0.05
            signals.append(f"Strong reporter historical accuracy ({accuracy:.2f})")
        elif accuracy < 0.40:
            score -= 0.10
            signals.append(f"Low reporter historical accuracy ({accuracy:.2f})")

        bounded_score = round(max(0.0, min(1.0, score)), 4)

        if brigading_detected or bounded_score < 0.45:
            tier = "Low Trust / Potential Brigading"
        elif mass_report_detected or bounded_score < 0.70:
            tier = "Moderate Trust"
        else:
            tier = "High Trust"

        if not signals:
            signals.append(f"Baseline reporter credibility ({accuracy:.2f}); normal single-report cadence")

        summary = (
            f"Pre-NLP Credibility Check: report_trust_score={bounded_score:.2f} ({tier}). "
            + "; ".join(signals)
            + "."
        )

        return CredibilityEvaluationResult(
            report_trust_score=bounded_score,
            credibility_tier=tier,
            reporter_past_accuracy=round(accuracy, 4),
            report_count=count,
            recent_spike_count=spike,
            reporter_recent_burst_count=burst,
            mass_report_detected=mass_report_detected,
            brigading_detected=brigading_detected,
            signals=signals,
            summary=summary,
        )
