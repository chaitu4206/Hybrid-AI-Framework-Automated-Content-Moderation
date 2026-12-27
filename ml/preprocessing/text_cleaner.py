"""Unified and per-classifier text preprocessing utilities.

Each specialized BERT classifier retains the exact cleaning contract used during
its original training so inference inputs match training-time normalization.
"""

from __future__ import annotations

import html
import re


_CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_URL_RE = re.compile(r"https?://\S+|www\.\S+", re.IGNORECASE)
_TOXIC_URL_RE = re.compile(r"http\S+|www\S+|https\S+", re.IGNORECASE)
_HTML_TAG_RE = re.compile(r"<.*?>")
_MENTION_RE = re.compile(r"@\w+")
_EMAIL_RE = re.compile(r"\S+@\S+")
_PHONE_RE = re.compile(r"\+?\d[\d\s\-]{7,}\d")
_WHITESPACE_RE = re.compile(r"\s+")


def sanitize_report_text(text: str) -> str:
    """Validate and lightly normalize user-submitted report text without altering meaning."""
    if not isinstance(text, str):
        raise ValueError("Content text must be a string.")
    cleaned = _CONTROL_CHARS_RE.sub("", text)
    cleaned = _WHITESPACE_RE.sub(" ", cleaned).strip()
    if not cleaned:
        raise ValueError("Content text must not be empty.")
    return cleaned


def clean_toxicity(text: str) -> str:
    """Preprocessing matching BERT-Toxic-Content-Moderation."""
    value = str(text).lower()
    value = _TOXIC_URL_RE.sub(" ", value)
    value = _HTML_TAG_RE.sub(" ", value)
    value = _MENTION_RE.sub(" ", value)
    return _WHITESPACE_RE.sub(" ", value).strip()


def clean_hate_speech(text: str) -> str:
    """Preprocessing matching Hate-Speech-Detection."""
    if not isinstance(text, str):
        return ""
    value = html.unescape(text)
    value = _MENTION_RE.sub("@USER", value)
    value = _URL_RE.sub("HTTPURL", value)
    return _WHITESPACE_RE.sub(" ", value).strip()


def clean_spam(text: str) -> str:
    """Preprocessing matching Spam-Detection."""
    if not isinstance(text, str):
        return ""
    value = html.unescape(text)
    value = _URL_RE.sub("HTTPURL", value)
    value = _EMAIL_RE.sub("EMAIL", value)
    value = _PHONE_RE.sub("PHONE", value)
    return _WHITESPACE_RE.sub(" ", value).strip()


def clean_sensitive(text: str) -> str:
    """Preprocessing matching Sensitive-Content-Detection."""
    if not isinstance(text, str):
        return ""
    return _WHITESPACE_RE.sub(" ", text).strip()


def clean_violence(text: str) -> str:
    """Preprocessing matching Violence-Detection."""
    value = str(text)
    value = re.sub(r"http\S+|www\S+", "", value, flags=re.IGNORECASE)
    return _WHITESPACE_RE.sub(" ", value).strip()
