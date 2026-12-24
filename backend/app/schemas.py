import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

Category = Literal["road", "fire", "electrical", "flooding", "medical", "public_safety", "other"]
Severity = Literal["critical", "high", "medium", "low"]
Language = Literal["english", "urdu", "roman_urdu", "mixed", "unknown"]
Status = Literal["reported", "under_review", "in_progress", "resolved"]
Decision = Literal["pending", "confirmed", "dismissed"]
AnalysisSource = Literal["offline", "gemini", "synthetic"]
Modality = Literal["text", "image", "audio"]

DEPARTMENTS = {
    "road": "Roads & Infrastructure",
    "fire": "Fire & Rescue",
    "electrical": "Electric Utility",
    "flooding": "Water & Drainage",
    "medical": "Health Services",
    "public_safety": "Public Safety",
    "other": "Municipal Control",
}
SEVERITIES = ("critical", "high", "medium", "low")
MAX_DESCRIPTION = 2000
MAX_LOCATION_LABEL = 120

EMAIL = re.compile(r"[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}", re.IGNORECASE)
PHONE = re.compile(r"(?<!\w)(?:\+?92[ .-]?|0)3\d{2}[ .-]?\d{3}[ .-]?\d{4}(?!\w)")
CNIC = re.compile(r"(?<!\d)\d{5}[ -]?\d{7}[ -]?\d(?!\d)")


def redact_contact_details(text: str) -> str:
    for pattern in (EMAIL, PHONE, CNIC):
        text = pattern.sub("[redacted]", text)
    return text


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class ReportInput(StrictModel):
    description: str = Field(default="", max_length=MAX_DESCRIPTION)
    location_label: str = Field(default="", max_length=MAX_LOCATION_LABEL)
    latitude: float | None = Field(default=None, ge=-90, le=90, allow_inf_nan=False)
    longitude: float | None = Field(default=None, ge=-180, le=180, allow_inf_nan=False)
    consent: bool = False
    synthetic: bool = False

    @field_validator("description", "location_label")
    @classmethod
    def redact(cls, text: str) -> str:
        return redact_contact_details(text)

    @model_validator(mode="after")
    def check_coordinate_pair(self) -> "ReportInput":
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Provide both latitude and longitude, or leave both blank.")
        if self.latitude is not None and self.longitude is not None:
            self.latitude = round(self.latitude, 4)
            self.longitude = round(self.longitude, 4)
        return self


class ModelAnalysis(StrictModel):
    title: str = Field(min_length=3, max_length=110)
    summary: str = Field(min_length=8, max_length=650)
    language: Language
    category: Category
    severity: Severity
    risk_reason: str = Field(min_length=5, max_length=550)
    visual_findings: list[str] = Field(max_length=6)
    audio_summary: str = Field(max_length=500)
    semantic_tags: list[str] = Field(max_length=10)


class Analysis(ModelAnalysis):
    department: str


class DailyNarrative(StrictModel):
    summary: str = Field(min_length=8, max_length=800)
    highlights: list[str] = Field(max_length=5)


class StatusUpdate(StrictModel):
    status: Status
    note: str = Field(default="", max_length=500)

    @field_validator("note")
    @classmethod
    def redact(cls, note: str) -> str:
        return redact_contact_details(note)


class DuplicateReview(StrictModel):
    decision: Literal["confirmed", "dismissed"]


class TimelineEntry(StrictModel):
    status: Status
    note: str
    created_at: datetime


class TrackingResult(StrictModel):
    tracking_id: str
    status: Status
    created_at: datetime
    updated_at: datetime
    analysis_source: AnalysisSource
    synthetic: bool
    title: str
    timeline: list[TimelineEntry]


class SubmissionResult(TrackingResult):
    language: Language
    category: Category


class DuplicateCandidate(StrictModel):
    tracking_id: str
    title: str
    location_label: str
    distance_m: int | None
    minutes_apart: int
    shared_tags: list[str]
    rationale: str
    decision: Decision


class Incident(TrackingResult):
    description: str
    location_label: str
    latitude: float | None
    longitude: float | None
    analysis: Analysis
    modalities: list[Modality]
    duplicates: list[DuplicateCandidate]


class IncidentList(StrictModel):
    incidents: list[Incident]


class HealthResult(StrictModel):
    mode: Literal["offline", "gemini"]
    model: str | None
    synthetic_data: bool
    demo_admin: bool
    direct_uploads: bool | None = None


class IntelligenceResult(DailyNarrative):
    date: str
    generated_at: datetime
    source: Literal["offline", "gemini"]
    incident_count: int
    active_count: int
    pending_duplicates: int
    severity_counts: dict[str, int]
    department_counts: dict[str, int]
