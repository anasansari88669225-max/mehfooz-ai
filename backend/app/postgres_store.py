"""Use the incident store operations with a transaction-pooled PostgreSQL database."""
import ssl
from contextlib import contextmanager
from urllib.parse import parse_qs, unquote, urlsplit

import pg8000.dbapi

from .store import IncidentStore


class QueryResult:
    def __init__(self, cursor):
        self.rowcount = cursor.rowcount
        names = [column[0] for column in cursor.description] if cursor.description else []
        self.rows = [dict(zip(names, row)) for row in cursor.fetchall()] if names else []

    def __iter__(self):
        return iter(self.rows)

    def fetchone(self):
        return self.rows[0] if self.rows else None

    def fetchall(self):
        return self.rows


class PostgresConnection:
    def __init__(self, connection):
        self.connection = connection

    def execute(self, query, params=()):
        cursor = self.connection.cursor()
        try:
            cursor.execute(query.replace("?", "%s"), params)
            return QueryResult(cursor)
        finally:
            cursor.close()


class PostgresIncidentStore(IncidentStore):
    def __init__(self, database_url: str):
        location = urlsplit(database_url)
        options = parse_qs(location.query)
        ssl_mode = options.get("sslmode", ["verify-full"])
        if location.scheme not in ("postgres", "postgresql") or not location.hostname or not location.username:
            raise ValueError("DATABASE_URL must be a PostgreSQL connection URL.")
        if ssl_mode == ["disable"] and location.hostname in ("localhost", "127.0.0.1", "::1"):
            tls = False
        elif ssl_mode == ["verify-full"]:
            tls = ssl.create_default_context()
        else:
            raise ValueError("Use sslmode=verify-full for hosted PostgreSQL.")
        self.connection_options = {
            "host": location.hostname,
            "port": location.port or 5432,
            "database": unquote(location.path.lstrip("/")) or "postgres",
            "user": unquote(location.username),
            "password": unquote(location.password or ""),
            "ssl_context": tls,
            "timeout": 10,
        }

    @contextmanager
    def connect(self, write: bool = False):
        connection = pg8000.dbapi.connect(**self.connection_options)
        try:
            adapter = PostgresConnection(connection)
            if not write:
                adapter.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
            adapter.execute("SET LOCAL search_path TO mehfooz, pg_catalog")
            adapter.execute("SET LOCAL statement_timeout = '8s'")
            if write:
                # Preserve SQLite writer ordering for duplicate matching and status transitions.
                adapter.execute("SELECT pg_advisory_xact_lock(1397179905)")
            yield adapter
            connection.commit()
        except BaseException:
            connection.rollback()
            raise
        finally:
            connection.close()

    def initialize(self):
        with self.connect() as conn:
            role = conn.execute("""
                SELECT pg_has_role(current_user, 'mehfooz_api', 'USAGE') AS can_write,
                       has_schema_privilege(current_user, 'mehfooz', 'CREATE') AS can_manage_schema
            """).fetchone()
            if not role["can_write"] or role["can_manage_schema"]:
                raise ValueError("Use a restricted PostgreSQL login with the mehfooz_api role.")
            conn.execute("SELECT tracking_id FROM incidents LIMIT 0")
            conn.execute("SELECT event_id FROM timeline LIMIT 0")
            conn.execute("SELECT first_id FROM duplicates LIMIT 0")
            conn.execute("SELECT id FROM upload_tickets LIMIT 0")
