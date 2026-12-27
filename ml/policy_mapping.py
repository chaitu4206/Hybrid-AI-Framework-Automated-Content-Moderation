"""Classification and Policy Mapping Module (Figure 6.3).

Maps predicted NLP violation categories and sub-labels to structured platform
policy sections so every moderation output carries both a Violation Category
and a corresponding Policy Section reference.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any, Dict, List

from ml.classifiers.pipeline import PipelineInferenceResult


@dataclass(frozen=True)
class PolicyRuleEntry:
    policy_section: str
    policy_title: str
    violation_category: str
    description: str
    default_enforcement: str

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


POLICY_CATALOG: Dict[str, PolicyRuleEntry] = {
    "clean": PolicyRuleEntry(
        policy_section="Policy §0.0",
        policy_title="Compliant Community Discourse",
        violation_category="clean",
        description="Content does not breach platform safety, anti-abuse, spam, or violence guidelines.",
        default_enforcement="ALLOW",
    ),
    "toxicity:threat": PolicyRuleEntry(
        policy_section="Policy §1.2",
        policy_title="Direct Threats & Personal Intimidation",
        violation_category="toxicity:threat",
        description="Direct expressions of intent to inflict physical harm, stalking, or coercive intimidation.",
        default_enforcement="REMOVE / ESCALATE",
    ),
    "toxicity:severe_toxic": PolicyRuleEntry(
        policy_section="Policy §1.3",
        policy_title="Severe Harassment & Extreme Profanity",
        violation_category="toxicity:severe_toxic",
        description="Severe personal attacks, dehumanizing insults, or extreme abusive harassment.",
        default_enforcement="REMOVE",
    ),
    "toxicity:identity_hate": PolicyRuleEntry(
        policy_section="Policy §2.1",
        policy_title="Identity-Based Abuse & Protected-Group Harassment",
        violation_category="toxicity:identity_hate",
        description="Slurs or targeted hostility based on race, religion, gender, orientation, or disability.",
        default_enforcement="REMOVE / ESCALATE",
    ),
    "toxicity": PolicyRuleEntry(
        policy_section="Policy §1.1",
        policy_title="Toxic, Obscene & Insulting Behavior",
        violation_category="toxicity",
        description="Profanity, insults, or hostile remarks disrupting constructive participation.",
        default_enforcement="WARN / REMOVE",
    ),
    "hate_speech": PolicyRuleEntry(
        policy_section="Policy §2.1",
        policy_title="Hate Speech & Discriminatory Language",
        violation_category="hate_speech",
        description="Language promoting hatred, dehumanization, or discrimination against protected groups.",
        default_enforcement="REMOVE / ESCALATE",
    ),
    "offensive_language": PolicyRuleEntry(
        policy_section="Policy §1.1",
        policy_title="Offensive & Disrespectful Language",
        violation_category="offensive_language",
        description="Derogatory or offensive phrasing that falls short of severe hate speech.",
        default_enforcement="WARN",
    ),
    "spam": PolicyRuleEntry(
        policy_section="Policy §3.1",
        policy_title="Spam, Phishing & Commercial Manipulation",
        violation_category="spam",
        description="Unsolicited promotional links, scam lures, credential phishing, or repetitive messaging.",
        default_enforcement="WARN / REMOVE",
    ),
    "sensitive": PolicyRuleEntry(
        policy_section="Policy §4.1",
        policy_title="Sensitive, Disturbing or Restricted Content",
        violation_category="sensitive",
        description="Sensitive social topics, mature themes, or distressing references requiring nuance.",
        default_enforcement="ESCALATE / WARN",
    ),
    "violence": PolicyRuleEntry(
        policy_section="Policy §5.1",
        policy_title="Violence, Physical Harm & Incitement",
        violation_category="violence",
        description="Depictions, advocacy, or incitement of violence; educational/news contexts routed for human review.",
        default_enforcement="REMOVE / ESCALATE",
    ),
}


@dataclass
class PolicyMappingResult:
    primary_policy_section: str
    primary_policy_title: str
    primary_violation_category: str
    mapped_policies: List[Dict[str, Any]]

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


def get_policy_catalog() -> List[Dict[str, Any]]:
    return [entry.to_dict() for entry in POLICY_CATALOG.values()]


def map_classification_to_policies(pipeline_result: PipelineInferenceResult) -> PolicyMappingResult:
    """Assign structured Violation Category + Policy Section pairs (Figure 6.3)."""
    mapped: List[Dict[str, Any]] = []
    seen_sections: set[str] = set()

    preds = pipeline_result.predictions

    # Order from highest-risk / most specific sub-labels to general violations
    tox = preds.get("toxicity")
    if tox and tox.is_violation:
        for sub in tox.detected_sublabels:
            key = f"toxicity:{sub}" if f"toxicity:{sub}" in POLICY_CATALOG else "toxicity"
            rule = POLICY_CATALOG[key]
            conf = float(tox.probabilities.get(sub, tox.confidence))
            if rule.policy_section not in seen_sections:
                seen_sections.add(rule.policy_section)
                mapped.append({**rule.to_dict(), "confidence": round(conf, 4), "source_module": "toxicity"})
        if not tox.detected_sublabels:
            rule = POLICY_CATALOG["toxicity"]
            seen_sections.add(rule.policy_section)
            mapped.append({**rule.to_dict(), "confidence": round(tox.confidence, 4), "source_module": "toxicity"})

    hate = preds.get("hate_speech")
    if hate and hate.is_violation:
        key = "hate_speech" if hate.predicted_label == "HATE_SPEECH" else "offensive_language"
        rule = POLICY_CATALOG[key]
        if rule.policy_section not in seen_sections:
            seen_sections.add(rule.policy_section)
            mapped.append({**rule.to_dict(), "confidence": round(hate.confidence, 4), "source_module": "hate_speech"})

    for mod in ("violence", "sensitive", "spam"):
        pred = preds.get(mod)
        if pred and pred.is_violation and mod in pipeline_result.active_violations:
            rule = POLICY_CATALOG[mod]
            if rule.policy_section not in seen_sections:
                seen_sections.add(rule.policy_section)
                mapped.append({**rule.to_dict(), "confidence": round(pred.confidence, 4), "source_module": mod})

    if not mapped:
        clean = POLICY_CATALOG["clean"]
        return PolicyMappingResult(
            primary_policy_section=clean.policy_section,
            primary_policy_title=clean.policy_title,
            primary_violation_category="clean",
            mapped_policies=[{**clean.to_dict(), "confidence": round(pipeline_result.mean_confidence, 4), "source_module": "all"}],
        )

    mapped.sort(key=lambda x: x["confidence"], reverse=True)
    primary = mapped[0]
    return PolicyMappingResult(
        primary_policy_section=primary["policy_section"],
        primary_policy_title=primary["policy_title"],
        primary_violation_category=primary["violation_category"],
        mapped_policies=mapped,
    )
