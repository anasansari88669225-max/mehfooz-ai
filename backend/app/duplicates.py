import math
from dataclasses import dataclass
from datetime import datetime

from .schemas import Analysis, ReportInput
from .semantics import classify, normalize, text_terms

MAX_DISTANCE_METERS = 400
HOURS_WINDOW = 48
GENERIC_LOCATIONS = {"karachi", "pakistan", "unknown", "unnamed location", "my location", "here"}


@dataclass(frozen=True)
class Match:
    tracking_id: str
    distance_m: int | None
    minutes_apart: int
    shared_tags: tuple[str, ...]
    rationale: str
    ranking: float


def haversine(lat_a: float, lng_a: float, lat_b: float, lng_b: float) -> float:
    lat_a, lng_a, lat_b, lng_b = (math.radians(v) for v in (lat_a, lng_a, lat_b, lng_b))
    base = (
        math.sin((lat_b - lat_a) / 2) ** 2
        + math.cos(lat_a) * math.cos(lat_b) * math.sin((lng_b - lng_a) / 2) ** 2
    )
    return 12_742_000 * math.asin(math.sqrt(min(1, base)))


def semantic_signals(analysis: Analysis, description: str) -> tuple[set[str], set[str]]:
    tags = {normalize(tag) for tag in analysis.semantic_tags}
    context = " ".join((description, analysis.title, analysis.summary, *analysis.semantic_tags))
    concepts = set(classify(context).concepts)
    labels = {tag for tag in tags | concepts if text_terms(tag)}
    return labels, text_terms(" ".join((description, *analysis.semantic_tags)))


def find_match(
    report: ReportInput, analysis: Analysis, now: datetime,
    candidate: dict, row_analysis: Analysis,
) -> Match | None:
    if analysis.category != row_analysis.category:
        return None
    minutes = int(abs((now - datetime.fromisoformat(candidate["created_at"])).total_seconds()) // 60)
    if minutes >= HOURS_WINDOW * 60:
        return None

    present = (report.latitude, report.longitude, candidate["latitude"], candidate["longitude"])
    distance = None
    if all(value is not None for value in present):
        distance = haversine(*present)
        if distance > MAX_DISTANCE_METERS:
            return None
    else:
        label = normalize(report.location_label)
        if len(label) < 6 or label in GENERIC_LOCATIONS or label != normalize(candidate["location_label"]):
            return None
        if minutes > 12 * 60:
            return None

    a_tags, a_words = semantic_signals(analysis, report.description)
    b_tags, b_words = semantic_signals(row_analysis, candidate["description"])
    shared_tags = a_tags & b_tags
    shared_words = a_words & b_words
    word_count = len(shared_words)
    lexical_ratio = word_count / max(1, len(a_words | b_words))
    specificity = len(shared_tags - {"road surface damage"})

    if distance is None or distance > 140:
        enough = specificity >= 2 or (specificity >= 1 and word_count >= 3) or (
            word_count >= 4 and lexical_ratio >= 0.38
        )
    else:
        enough = specificity >= 1 or (word_count >= 3 and lexical_ratio >= 0.35)
    if not enough:
        return None

    words = sorted(shared_tags) or sorted(shared_words)
    if distance is None:
        proximity = "Matching supplied place labels"
    else:
        proximity = f"Reported {round(distance)} m apart"
    evidence = ", ".join(words[:4])
    rationale = f"{proximity} and {minutes} min apart. Shared evidence: {evidence}."
    rank = specificity * 3 + lexical_ratio + (1 - (distance or 0) / MAX_DISTANCE_METERS)
    if distance is None:
        rank -= 1
    return Match(
        tracking_id=candidate["tracking_id"],
        distance_m=round(distance) if distance is not None else None,
        minutes_apart=minutes,
        shared_tags=tuple(words[:6]),
        rationale=rationale,
        ranking=rank - minutes / (HOURS_WINDOW * 60),
    )
