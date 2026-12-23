import os
import sys
import tempfile
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
_tmp = tempfile.mkdtemp(prefix="pmis-test-")
os.environ["PMIS_DB"] = os.path.join(_tmp, "test.db")
os.environ["PMIS_SECRET_KEY"] = "test-key"

import db  # noqa: E402
from app import app as flask_app  # noqa: E402
from werkzeug.security import generate_password_hash  # noqa: E402


@pytest.fixture()
def fresh_db():
    path = os.environ["PMIS_DB"]
    conn = db.get_connection()
    for t in ("applications", "internships", "seeker_profiles", "users"):
        conn.execute(f"DELETE FROM {t}")
    conn.execute("INSERT INTO users (role, email, password) VALUES ('admin', 'admin@test.in', ?)", (generate_password_hash("admin123"),))
    conn.commit()
    conn.close()
    return path


@pytest.fixture()
def client_factory(fresh_db):
    def make():
        return flask_app.test_client()
    return make
