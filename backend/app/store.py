import json
import secrets
import sqlite3
from collections import Counter, defaultdict
from contextlib import contextmanager
from datetime import datetime, time, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from .duplicates import HOURS_WINDOW, find_match
from .schemas import (
    Analysis,
    AnalysisSource,
    DEPARTMENTS,
    Incident,
    Modality,
    ReportInput,
    SEVERITIES,
    Status,
    TrackingResult,
)

PKT = ZoneInfo("Asia/Karachi")
TRANSITIONS: dict[Status, set[Status]] = {
    "reported": {"under_review", "in_progress", "resolved"},
    "under_review": {"in_progress", "resolved"},
    "in_progress": {"under_review", "resolved"},
    "resolved": {"under_review"},
}
STATUS_NOTES = {
    "under_review": "An operator is reviewing the report in the simulated command center.",
    "in_progress": "An operator marked the incident in progress in the simulation.",
    "resolved": "An operator marked the incident resolved in the simulation.",
}
REPORT_RECEIVED = "Report received by the Mehfooz AI prototype."
SCHEMA = """
CREATE TABLE IF NOT EXISTS incidents (
    tracking_id TEXT PRIMARY KEY,
    description TEXT NOT NULL,
    location_label TEXT NOT NULL,
    latitude REAL,
    longitude REAL,
    status TEXT NOT NULL CHECK (status IN ('reported','under_review','in_progress','resolved')),
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    severity TEXT NOT NULL,
    department TEXT NOT NULL,
    analysis TEXT NOT NULL,
    analysis_source TEXT NOT NULL,
    modalities TEXT NOT NULL,
    synthetic INTEGER NOT NULL CHECK (synthetic IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS incidents_created ON incidents(created_at DESC);
CREATE INDEX IF NOT EXISTS incidents_duplicate_window ON incidents(category, synthetic, created_at DESC);
CREATE TABLE IF NOT EXISTS timeline (
    event_id INTEGER PRIMARY KEY,
    tracking_id TEXT NOT NULL REFERENCES incidents(tracking_id) ON DELETE CASCADE,
    status TEXT NOT NULL,
    note TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS timeline_incident ON timeline (tracking_id, event_id);
CREATE TABLE IF NOT EXISTS duplicates (
    first_id TEXT NOT NULL REFERENCES incidents(tracking_id) ON DELETE CASCADE,
    second_id TEXT NOT NULL REFERENCES incidents(tracking_id) ON DELETE CASCADE,
    distance_m INTEGER,
    minutes_apart INTEGER NOT NULL,
    shared_tags TEXT NOT NULL,
    rationale TEXT NOT NULL,
    decision TEXT NOT NULL DEFAULT 'pending' CHECK (decision IN ('pending','confirmed','dismissed')),
    CHECK (first_id < second_id),
    PRIMARY KEY (first_id, second_id)
);
CREATE INDEX IF NOT EXISTS duplicates_second ON duplicates (second_id);
"""


class NotFound(Exception):
    pass


class InvalidTransition(Exception):
    pass


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def local_day_start(now: datetime) -> datetime:
    return datetime.combine(now.astimezone(PKT).date(), time.min, tzinfo=PKT).astimezone(timezone.utc)


class IncidentStore:
    def __init__(self, path: Path):
        self.path = path

    @contextmanager
    def connect(self, write: bool = False):
        connection = sqlite3.connect(self.path, timeout=5)
        connection.row_factory = sqlite3.Row
        try:
            connection.execute("PRAGMA foreign_keys = ON")
            connection.execute("BEGIN IMMEDIATE" if write else "BEGIN")
            yield connection
            connection.commit()
        except BaseException:
            connection.rollback()
            raise
        finally:
            connection.close()

    def initialize(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        connection = sqlite3.connect(self.path, timeout=5)
        try:
            connection.execute("PRAGMA journal_mode = WAL")
            connection.executescript(SCHEMA)
        finally:
            connection.close()

    def _insert(
        self, conn: sqlite3.Connection, tracking_id: str, report: ReportInput, analysis: Analysis,
        source: AnalysisSource, modalities: list[Modality], timestamp: datetime,
    ) -> None:
        written = timestamp.isoformat()
        conn.execute(
            """
            INSERT INTO incidents (
                tracking_id, description, location_label, latitude, longitude,
                status, title, category, severity, department, analysis, analysis_source,
                modalities, synthetic, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, 'reported', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                tracking_id, report.description, report.location_label, report.latitude, report.longitude,
                analysis.title, analysis.category, analysis.severity, analysis.department,
                analysis.model_dump_json(), source, json.dumps(modalities), int(report.synthetic),
                written, written,
            ),
        )
        note = "Synthetic demonstration report loaded." if source == "synthetic" else REPORT_RECEIVED
        self._append_timeline(conn, tracking_id, "reported", note, written)

    @staticmethod
    def _append_timeline(
        conn: sqlite3.Connection, tracking_id: str, status: Status, note: str, written: str,
    ) -> None:
        conn.execute(
            "INSERT INTO timeline (tracking_id, status, note, created_at) VALUES (?, ?, ?, ?)",
            (tracking_id, status, note, written),
        )

    def add(
        self, report: ReportInput, analysis: Analysis, source: AnalysisSource, modalities: list[Modality],
    ) -> TrackingResult:
        tracking_id = f"MFZ-{secrets.token_hex(12).upper()}"
        with self.connect(write=True) as conn:
            timestamp = now_utc()
            candidates = conn.execute(
                """
                SELECT tracking_id, description, location_label, latitude, longitude, analysis, created_at
                FROM incidents
                WHERE category = ? AND synthetic = ? AND created_at >= ?
                  AND status != 'resolved'
                ORDER BY created_at DESC LIMIT 250
                """,
                (
                    analysis.category, int(report.synthetic),
                    (timestamp - timedelta(hours=HOURS_WINDOW)).isoformat(),
                ),
            )
            matches = []
            for candidate in candidates:
                candidate_analysis = Analysis.model_validate_json(candidate["analysis"])
                match = find_match(report, analysis, timestamp, dict(candidate), candidate_analysis)
                if match:
                    matches.append(match)

            self._insert(conn, tracking_id, report, analysis, source, modalities, timestamp)
            for match in sorted(matches, key=lambda m: m.ranking, reverse=True)[:5]:
                left, right = sorted((tracking_id, match.tracking_id))
                conn.execute(
                    """
                    INSERT INTO duplicates
                    (first_id, second_id, distance_m, minutes_apart, shared_tags, rationale)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        left, right, match.distance_m, match.minutes_apart,
                        json.dumps(match.shared_tags), match.rationale,
                    ),
                )
            return self._tracking(self._row(conn, tracking_id), self._history(conn, [tracking_id])[tracking_id])

    @staticmethod
    def _row(conn: sqlite3.Connection, tracking_id: str) -> sqlite3.Row:
        row = conn.execute("SELECT * FROM incidents WHERE tracking_id = ?", (tracking_id,)).fetchone()
        if row is None:
            raise NotFound
        return row

    @staticmethod
    def _history(conn: sqlite3.Connection, ids: list[str]) -> dict[str, list[dict]]:
        timelines = defaultdict(list)
        if not ids:
            return timelines
        placeholders = ", ".join("?" for _ in ids)
        for row in conn.execute(
            f"""SELECT tracking_id, status, note, created_at FROM timeline
                WHERE tracking_id IN ({placeholders}) ORDER BY event_id""",
            ids,
        ):
            timelines[row["tracking_id"]].append(
                {"status": row["status"], "note": row["note"], "created_at": row["created_at"]}
            )
        return timelines

    @staticmethod
    def _tracking(row: sqlite3.Row, timeline: list[dict]) -> TrackingResult:
        return TrackingResult(
            tracking_id=row["tracking_id"], status=row["status"], created_at=row["created_at"],
            updated_at=row["updated_at"], synthetic=bool(row["synthetic"]), title=row["title"],
            analysis_source=row["analysis_source"], timeline=timeline,
        )

    @staticmethod
    def _related(conn: sqlite3.Connection, ids: list[str]) -> dict[str, list[dict]]:
        related = defaultdict(list)
        if not ids:
            return related
        placeholders = ", ".join("?" for _ in ids)
        rows = conn.execute(
            f"""
            SELECT p.*, a.title AS first_title, a.location_label AS first_label,
                        b.title AS second_title, b.location_label AS second_label
            FROM duplicates AS p JOIN incidents AS a ON a.tracking_id = p.first_id
                                JOIN incidents AS b ON b.tracking_id = p.second_id
            WHERE p.first_id IN ({placeholders}) OR p.second_id IN ({placeholders})
            ORDER BY p.decision != 'pending', p.distance_m IS NULL, p.distance_m, p.minutes_apart
            """,
            ids + ids,
        )
        wanted = set(ids)
        for row in rows:
            baseline = {
                "distance_m": row["distance_m"],
                "minutes_apart": row["minutes_apart"],
                "shared_tags": json.loads(row["shared_tags"]),
                "rationale": row["rationale"],
                "decision": row["decision"],
            }
            for key, peer in (("first", "second"), ("second", "first")):
                if row[f"{key}_id"] in wanted:
                    related[row[f"{key}_id"]].append({
                        **baseline,
                        "tracking_id": row[f"{peer}_id"],
                        "title": row[f"{peer}_title"],
                        "location_label": row[f"{peer}_label"],
                    })
        return related

    def _incidents(self, conn: sqlite3.Connection, rows: list[sqlite3.Row]) -> list[Incident]:
        ids = [row["tracking_id"] for row in rows]
        histories = self._history(conn, ids)
        related = self._related(conn, ids)
        return [
            Incident(
                **self._tracking(row, histories[tracking_id]).model_dump(),
                description=row["description"], location_label=row["location_label"],
                latitude=row["latitude"], longitude=row["longitude"],
                analysis=Analysis.model_validate_json(row["analysis"]),
                modalities=json.loads(row["modalities"]), duplicates=related[tracking_id],
            )
            for tracking_id, row in zip(ids, rows)
        ]

    def track(self, tracking_id: str) -> TrackingResult:
        with self.connect() as conn:
            return self._tracking(self._row(conn, tracking_id), self._history(conn, [tracking_id])[tracking_id])

    def list_incidents(self, limit: int) -> list[Incident]:
        with self.connect() as conn:
            rows = conn.execute(
                "SELECT * FROM incidents ORDER BY created_at DESC, tracking_id DESC LIMIT ?", (limit,)
            ).fetchall()
            return self._incidents(conn, rows)

    def get(self, tracking_id: str) -> Incident:
        with self.connect() as conn:
            return self._incidents(conn, [self._row(conn, tracking_id)])[0]

    def update_status(self, tracking_id: str, requested: Status, note: str) -> Incident:
        with self.connect(write=True) as conn:
            row = self._row(conn, tracking_id)
            if requested == row["status"]:
                return self._incidents(conn, [row])[0]
            if requested not in TRANSITIONS[row["status"]]:
                raise InvalidTransition
            written = now_utc().isoformat()
            conn.execute(
                "UPDATE incidents SET status = ?, updated_at = ? WHERE tracking_id = ?",
                (requested, written, tracking_id),
            )
            self._append_timeline(conn, tracking_id, requested, note or STATUS_NOTES[requested], written)
            return self._incidents(conn, [self._row(conn, tracking_id)])[0]

    def review_duplicate(self, tracking_id: str, candidate_id: str, decision: str) -> Incident:
        left, right = sorted((tracking_id, candidate_id))
        with self.connect(write=True) as conn:
            row = self._row(conn, tracking_id)
            cursor = conn.execute(
                "UPDATE duplicates SET decision = ? WHERE first_id = ? AND second_id = ?",
                (decision, left, right),
            )
            if not cursor.rowcount:
                raise NotFound
            return self._incidents(conn, [row])[0]

    def includes_synthetic(self) -> bool:
        with self.connect() as conn:
            return conn.execute("SELECT EXISTS (SELECT 1 FROM incidents WHERE synthetic = 1) AS present").fetchone()["present"] == 1

    def daily_metrics(self) -> dict:
        timestamp = now_utc()
        start = local_day_start(timestamp).isoformat()
        with self.connect() as conn:
            rows = conn.execute(
                """
                SELECT severity, department, status, COUNT(*) AS count FROM incidents
                WHERE created_at >= ? GROUP BY severity, department, status
                """,
                (start,),
            ).fetchall()
            pending = conn.execute(
                """
                SELECT COUNT(*) AS total FROM duplicates AS d
                JOIN incidents AS a ON a.tracking_id = d.first_id
                JOIN incidents AS b ON b.tracking_id = d.second_id
                WHERE d.decision = 'pending' AND (a.created_at >= ? OR b.created_at >= ?)
                """,
                (start, start),
            ).fetchone()["total"]
        severity = Counter(dict.fromkeys(SEVERITIES, 0))
        departments = Counter(dict.fromkeys(DEPARTMENTS.values(), 0))
        active = 0
        for row in rows:
            severity[row["severity"]] += row["count"]
            departments[row["department"]] += row["count"]
            if row["status"] != "resolved":
                active += row["count"]
        return {
            "date": timestamp.astimezone(PKT).date().isoformat(),
            "incident_count": sum(severity.values()),
            "active_count": active,
            "pending_duplicates": pending,
            "severity_counts": dict(severity),
            "department_counts": dict(departments),
        }

    def seed(self, incidents: list[tuple[ReportInput, Analysis, Status]]) -> None:
        now = now_utc()
        today = local_day_start(now)
        spacing = min(timedelta(minutes=48), (now - today) / (len(incidents) + 2))
        with self.connect(write=True) as conn:
            if conn.execute("SELECT 1 FROM incidents LIMIT 1").fetchone():
                return
            for index, (report, analysis, status) in enumerate(incidents, start=1):
                tracking_id = f"MFZ-DEMO-{index:04}"
                timestamp = now - spacing * index
                self._insert(conn, tracking_id, report, analysis, "synthetic", ["text"], timestamp)
                if status != "reported":
                    written = (timestamp + spacing / 2).isoformat()
                    conn.execute(
                        "UPDATE incidents SET status = ?, updated_at = ? WHERE tracking_id = ?",
                        (status, written, tracking_id),
                    )
                    self._append_timeline(conn, tracking_id, status, STATUS_NOTES[status], written)
