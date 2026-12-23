"""PMIS Smart Allocation - Flask JSON API + the web app (web/dist).

The flow:
  student applies -> admin allocates (one student, Gale-Shapley for one internship, or for all of them)
  -> company schedules an interview -> verifies or rejects (a rejected seat is re-allocated at once)
  -> company sends the final offer -> student accepts ONE offer (every other application closes and the
  seats it held are re-allocated) or declines it (that seat is re-allocated).
A student may hold several allocations and offers at the same time, but can accept only one.
"""
import json
import os
import re
import secrets
import threading
import uuid
from datetime import datetime
from functools import wraps
from pathlib import Path

from flask import Flask, abort, jsonify, request, send_from_directory, session
from werkzeug.security import check_password_hash, generate_password_hash

from db import DB_NAME, get_connection, initialize_database
from matching import (
    RESEARCH_CHARTS,
    STATUS_META,
    allocate_candidate,
    bulk_allocate_for_internship,
    candidate_is_eligible,
    get_embedding_model,
    get_ranked_candidates,
    load_research_snapshot,
    normalize_student_preferences,
    now_text,
    refresh_application_scoring,
    score_pair,
)

ROOT = Path(__file__).resolve().parent
WEB_DIST = ROOT / "web" / "dist"
LIVE_STATUSES = ("allocated", "interview_scheduled", "verified", "successful", "accepted")
LIVE_IN = "('allocated','interview_scheduled','verified','successful','accepted')"
HOLDING_IN = "('allocated','interview_scheduled','verified','successful')"

# Choices shown in the forms. The scorer reads these exact values.
OPTIONS = {
    "qualification": [["12th", "12th"], ["Diploma", "Diploma"], ["UG", "UG (Bachelor)"], ["ITI", "ITI"]],
    "degree": [[d, d] for d in ["B.Tech", "B.E", "B.Sc", "BCA", "BA", "B.Com"]],
    "college_type": [[c, c] for c in [
        "Government College", "Private College", "Government-Aided College", "Deemed University",
        "State University", "Central University", "Autonomous College", "Other",
    ]],
    "experience_level": [["none", "No prior exposure"], ["beginner", "Projects only"], ["intermediate", "Projects + prior internship"]],
    "sector": [[s, s] for s in ["IT", "Finance", "Manufacturing", "Healthcare", "Education"]],
    "mode": [["remote", "Remote"], ["hybrid", "Hybrid"], ["onsite", "Onsite"]],
    "caste_category": [[c, c] for c in ["General", "OBC", "SC", "ST", "EWS"]],
    "rural_urban": [["urban", "Urban"], ["rural", "Rural"]],
    "yes_no": [["no", "No"], ["yes", "Yes"]],
    "income_bracket": [[i, i] for i in ["Below 1L", "1L-3L", "3L-5L", "Above 5L"]],
}
MASTERS_DEGREES = {"M.Tech", "M.Sc", "MBA", "MCA"}
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


# ------------------------------------------------------------------ app setup
def _secret_key():
    key = os.environ.get("PMIS_SECRET_KEY")
    if key:
        return key
    path = ROOT / "instance" / "secret_key"
    if path.exists():
        return path.read_text().strip()
    path.parent.mkdir(exist_ok=True)
    key = secrets.token_hex(32)
    path.write_text(key)
    return key


initialize_database()
# Load the sentence-embedding model in the background at start-up (~3 s), so the first page that scores
# internships does not wait for it. Without sentence-transformers installed, scoring falls back to TF-IDF.
threading.Thread(target=get_embedding_model, daemon=True, name="load-embeddings").start()
app = Flask(__name__, static_folder=None)
app.secret_key = _secret_key()
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.environ.get("PMIS_COOKIE_SECURE") == "1",
)
app.json.sort_keys = False


class ApiError(Exception):
    def __init__(self, message, status=400, field=None):
        super().__init__(message)
        self.message, self.status, self.field = message, status, field


@app.errorhandler(ApiError)
def _api_error(err):
    payload = {"error": err.message}
    if err.field:
        payload["field"] = err.field
    return jsonify(payload), err.status


@app.before_request
def _json_only_writes():
    # Writes must be JSON: a plain HTML form on another site cannot send that, which blocks CSRF.
    if request.path.startswith("/api/") and request.method in {"POST", "PUT", "DELETE"}:
        if not request.is_json:
            raise ApiError("Requests must be sent as JSON.", 415)


def body():
    return request.get_json(silent=True) or {}


def role_required(role):
    def deco(fn):
        @wraps(fn)
        def inner(*args, **kwargs):
            if "user_id" not in session:
                raise ApiError("Please log in again.", 401)
            if session.get("role") != role:
                raise ApiError("This page is not available for your account.", 403)
            return fn(*args, **kwargs)
        return inner
    return deco


def db():
    conn = get_connection()
    return conn, conn.cursor()


def badge(status):
    meta = STATUS_META.get(status, {"label": (status or "").replace("_", " ").title(), "class": "pending"})
    return {"status": status, "label": meta["label"], "tone": meta["class"]}


def text(value, field, label, required=True, max_len=200):
    value = (value if isinstance(value, str) else ("" if value is None else str(value))).strip()
    if required and not value:
        raise ApiError(f"{label} is required.", field=field)
    if len(value) > max_len:
        raise ApiError(f"{label} is too long.", field=field)
    return value


def number(value, field, label, lo, hi, integer=False, required=True):
    if value is None or (isinstance(value, str) and not value.strip()):
        if required:
            raise ApiError(f"{label} is required.", field=field)
        return None
    try:
        num = float(value)
    except (TypeError, ValueError):
        raise ApiError(f"{label} must be a number.", field=field)
    if integer:
        if num != int(num):
            raise ApiError(f"{label} must be a whole number.", field=field)
        num = int(num)
    if num < lo or num > hi:
        raise ApiError(f"{label} must be between {lo:g} and {hi:g}.", field=field)
    return num


def choice(value, field, label, options_key):
    if value not in [v for v, _ in OPTIONS[options_key]]:
        raise ApiError(f"Choose a valid {label.lower()}.", field=field)
    return value


def batch_names(cur, batch):
    """First names of the students a re-allocation batch gave seats to (shown in the seat hand-off animation)."""
    cur.execute(
        "SELECT s.name FROM applications a JOIN seeker_profiles s ON s.user_id=a.seeker_user_id WHERE a.allocation_batch=?",
        (batch,),
    )
    return [r["name"] for r in cur.fetchall()]


def with_badges(rows):
    out = []
    for row in rows:
        item = dict(row)
        item["badge"] = badge(item["status"])
        out.append(item)
    return out


# ------------------------------------------------------------------ auth
@app.get("/api/me")
def me():
    if "user_id" not in session:
        return jsonify({"user": None})
    conn, cur = db()
    cur.execute("SELECT id, role, email, display_name FROM users WHERE id=?", (session["user_id"],))
    user = cur.fetchone()
    name = None
    if user and user["role"] == "seeker":
        cur.execute("SELECT name FROM seeker_profiles WHERE user_id=?", (user["id"],))
        r = cur.fetchone()
        name = r["name"] if r else None
    conn.close()
    if not user:
        session.clear()
        return jsonify({"user": None})
    return jsonify({"user": {"id": user["id"], "role": user["role"], "email": user["email"], "name": name or user["display_name"]}})


@app.get("/api/health")
def health():
    """Used by the start scripts: is PMIS running, and on which database file (name only)?"""
    return jsonify({"ok": True, "database": os.path.basename(DB_NAME)})


@app.get("/api/options")
def options():
    return jsonify(OPTIONS)


@app.post("/api/auth/signup")
def signup():
    data = body()
    role = data.get("role")
    if role not in {"seeker", "company"}:
        raise ApiError("Choose whether you are a student or a company.", field="role")
    email = text(data.get("email"), "email", "Email").lower()
    if not EMAIL_RE.match(email):
        raise ApiError("Enter a valid email address.", field="email")
    password = data.get("password") or ""
    if len(password) < 6:
        raise ApiError("Password must have at least 6 characters.", field="password")
    display_name = None
    if role == "company":
        display_name = text(data.get("company_name"), "company_name", "Company name", max_len=120)
    conn, cur = db()
    try:
        cur.execute("SELECT 1 FROM users WHERE email=?", (email,))
        if cur.fetchone():
            raise ApiError("An account with this email already exists. Try logging in.", 409, "email")
        cur.execute(
            "INSERT INTO users (role, email, password, display_name, created_at) VALUES (?, ?, ?, ?, ?)",
            (role, email, generate_password_hash(password), display_name, now_text()),
        )
        conn.commit()
        user_id = cur.lastrowid
    finally:
        conn.close()
    session.clear()
    session.update(user_id=user_id, role=role, email=email)
    return jsonify({"ok": True, "role": role})


@app.post("/api/auth/login")
def login():
    data = body()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    conn, cur = db()
    cur.execute("SELECT * FROM users WHERE email=?", (email,))
    user = cur.fetchone()
    conn.close()
    if not user or not check_password_hash(user["password"], password):
        raise ApiError("Email or password is wrong.", 401)
    session.clear()
    session.update(user_id=user["id"], role=user["role"], email=user["email"])
    return jsonify({"ok": True, "role": user["role"]})


@app.post("/api/auth/logout")
def logout():
    session.clear()
    return jsonify({"ok": True})


# ------------------------------------------------------------------ student (seeker)
PROFILE_FIELDS = [
    "name", "phone", "age", "marks10", "marks12", "gpa", "qualification", "degree", "branch",
    "college_name", "college_type", "skills", "experience_level", "sector_interest", "preferred_mode",
    "preferred_location", "caste_category", "rural_urban", "aspirational_district", "lor_available",
    "first_time_intern", "pwd", "income_bracket", "employed_fulltime", "student_fulltime",
    "distance_online_student",
]
YES_NO_FIELDS = [
    ("aspirational_district", "Aspirational district"), ("lor_available", "LOR answer"),
    ("first_time_intern", "First-time intern answer"), ("pwd", "PwD answer"),
    ("employed_fulltime", "Employment answer"), ("student_fulltime", "Regular student answer"),
    ("distance_online_student", "Distance/online answer"),
]


def validate_profile(data):
    if data.get("degree") in MASTERS_DEGREES:
        raise ApiError("Master's students are not eligible under the scheme.", field="degree")
    phone = text(data.get("phone"), "phone", "Phone number", max_len=20)
    if not re.fullmatch(r"\+?[\d\s-]{8,18}", phone):
        raise ApiError("Enter a valid phone number.", field="phone")
    profile = {
        "name": text(data.get("name"), "name", "Full name", max_len=120),
        "phone": phone,
        "age": number(data.get("age"), "age", "Age", 21, 24, integer=True),
        "marks10": number(data.get("marks10"), "marks10", "10th marks", 0, 100),
        "marks12": number(data.get("marks12"), "marks12", "12th marks", 0, 100),
        "gpa": number(data.get("gpa"), "gpa", "CGPA", 0, 10),
        "qualification": choice(data.get("qualification"), "qualification", "Qualification", "qualification"),
        "degree": choice(data.get("degree"), "degree", "Degree", "degree"),
        "branch": text(data.get("branch"), "branch", "Branch", max_len=120),
        "college_name": text(data.get("college_name"), "college_name", "College name", max_len=160),
        "college_type": choice(data.get("college_type"), "college_type", "College type", "college_type"),
        "skills": text(data.get("skills"), "skills", "Skills", max_len=600),
        "experience_level": choice(data.get("experience_level"), "experience_level", "Exposure", "experience_level"),
        "sector_interest": choice(data.get("sector_interest"), "sector_interest", "Sector", "sector"),
        "preferred_mode": choice(data.get("preferred_mode"), "preferred_mode", "Mode", "mode"),
        "preferred_location": text(data.get("preferred_location"), "preferred_location", "Preferred location", max_len=120),
        "caste_category": choice(data.get("caste_category"), "caste_category", "Category", "caste_category"),
        "rural_urban": choice(data.get("rural_urban"), "rural_urban", "Area", "rural_urban"),
        "income_bracket": choice(data.get("income_bracket"), "income_bracket", "Income bracket", "income_bracket"),
    }
    for key, label in YES_NO_FIELDS:
        profile[key] = choice(data.get(key), key, label, "yes_no")
    return profile


@app.get("/api/student/dashboard")
@role_required("seeker")
def student_dashboard():
    user_id = session["user_id"]
    conn, cur = db()
    cur.execute("SELECT * FROM seeker_profiles WHERE user_id=?", (user_id,))
    seeker = cur.fetchone()
    cur.execute(
        """
        SELECT a.id, a.status, a.match_score, a.internship_id, a.interview_status, a.interview_date,
               a.company_verification, a.company_feedback, a.created_at, a.updated_at, a.verified_at,
               a.offer_sent_at, a.student_preference_rank, a.admin_decision_note,
               i.role_title, i.company_name, i.location, i.mode, i.sector, i.stipend
        FROM applications a
        JOIN internships i ON a.internship_id = i.id
        WHERE a.seeker_user_id = ?
        ORDER BY COALESCE(a.student_preference_rank, 999), a.id DESC
        """,
        (user_id,),
    )
    applications = with_badges(cur.fetchall())
    applied = {a["internship_id"] for a in applications}
    accepted = next((a for a in applications if a["status"] == "accepted"), None)

    recommendations = []
    eligibility = {"eligible": True, "notes": []}
    if seeker:
        ok, notes = candidate_is_eligible(seeker)
        eligibility = {"eligible": ok, "notes": notes}
        cur.execute("SELECT * FROM internships WHERE status IN ('active','reapproval') AND seats > 0 ORDER BY id DESC")
        for internship in cur.fetchall():
            score, reasons, breakdown, research = score_pair(seeker, internship)
            recommendations.append({
                **dict(internship),
                "score": score,
                "reasons": reasons,
                "breakdown": breakdown,
                "matched_skills": research["matched_skills"],
                "applied": internship["id"] in applied,
            })
        recommendations.sort(key=lambda item: item["score"], reverse=True)
    conn.close()
    return jsonify({
        "profile": dict(seeker) if seeker else None,
        "eligibility": eligibility,
        "recommendations": recommendations,
        "applications": applications,
        "accepted_application_id": accepted["id"] if accepted else None,
    })


@app.put("/api/student/profile")
@role_required("seeker")
def student_save_profile():
    profile = validate_profile(body())
    columns = ["user_id"] + PROFILE_FIELDS
    values = [session["user_id"]] + [profile[f] for f in PROFILE_FIELDS]
    updates = ", ".join(f"{f}=excluded.{f}" for f in PROFILE_FIELDS)
    conn, cur = db()
    cur.execute(
        f"INSERT INTO seeker_profiles ({', '.join(columns)}) VALUES ({', '.join('?' for _ in columns)}) "
        f"ON CONFLICT(user_id) DO UPDATE SET {updates}",
        values,
    )
    conn.commit()
    conn.close()
    return jsonify({"ok": True})


@app.post("/api/student/apply")
@role_required("seeker")
def student_apply():
    seeker_user_id = session["user_id"]
    internship_id = number(body().get("internship_id"), "internship_id", "Internship", 1, 10**9, integer=True)
    conn, cur = db()
    cur.execute("BEGIN IMMEDIATE")
    try:
        cur.execute("SELECT * FROM seeker_profiles WHERE user_id=?", (seeker_user_id,))
        seeker = cur.fetchone()
        if not seeker:
            raise ApiError("Please complete your profile before applying.", 409)
        cur.execute("SELECT 1 FROM applications WHERE seeker_user_id=? AND status='accepted'", (seeker_user_id,))
        if cur.fetchone():
            raise ApiError("You have already accepted an internship offer, so you cannot apply to more.", 409)
        cur.execute("SELECT * FROM internships WHERE id=?", (internship_id,))
        internship = cur.fetchone()
        if not internship:
            raise ApiError("Internship not found.", 404)
        if (internship["seats"] or 0) <= 0 or internship["status"] not in ("active", "reapproval"):
            raise ApiError("This internship has no seats left.", 409)
        cur.execute("SELECT 1 FROM applications WHERE seeker_user_id=? AND internship_id=?", (seeker_user_id, internship_id))
        if cur.fetchone():
            raise ApiError("You already applied for this internship.", 409)

        cur.execute("SELECT COUNT(*) FROM applications WHERE seeker_user_id=?", (seeker_user_id,))
        preference_rank = cur.fetchone()[0] + 1
        score, reasons, breakdown, research = score_pair(seeker, internship, preference_rank)
        timestamp = now_text()
        cur.execute(
            """
            INSERT INTO applications (
                seeker_user_id, internship_id, match_score, match_reason, status,
                created_at, updated_at, interview_status, company_verification,
                skill_similarity, semantic_similarity, success_probability,
                offer_acceptance_probability, opportunity_gap_score, policy_priority_score,
                ai_rank_score, explanation, score_breakdown, student_preference_rank
            )
            VALUES (?, ?, ?, ?, 'pending', ?, ?, 'not_scheduled', 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                seeker_user_id, internship_id, score, "; ".join(reasons[:4]), timestamp, timestamp,
                research["skill_similarity"], research["semantic_similarity"], research["ml_completion_probability"],
                research["offer_acceptance_probability_rule"], research["opportunity_gap_score"],
                research["policy_priority_score"], research["ai_rank_score"],
                json.dumps(research["explanations"]), json.dumps(breakdown), preference_rank,
            ),
        )
        normalize_student_preferences(cur, seeker_user_id)
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
    return jsonify({"ok": True, "preference_rank": preference_rank})


@app.put("/api/student/preferences")
@role_required("seeker")
def student_preferences():
    order = body().get("order")
    if not isinstance(order, list) or not all(isinstance(x, int) for x in order):
        raise ApiError("Send the new order as a list of application ids.")
    seeker_user_id = session["user_id"]
    conn, cur = db()
    cur.execute("BEGIN IMMEDIATE")
    try:
        cur.execute(
            "SELECT id, status FROM applications WHERE seeker_user_id=? ORDER BY COALESCE(student_preference_rank, 999), id",
            (seeker_user_id,),
        )
        rows = cur.fetchall()
        active = [r["id"] for r in rows if r["status"] not in ("accepted", "rejected")]
        closed = [r["id"] for r in rows if r["status"] in ("accepted", "rejected")]
        if sorted(order) != sorted(active):
            raise ApiError("Your applications changed meanwhile. Reload the page and try again.", 409)
        timestamp = now_text()
        for index, application_id in enumerate(order + closed, start=1):
            cur.execute("UPDATE applications SET student_preference_rank=?, updated_at=? WHERE id=?", (index, timestamp, application_id))
        for application_id in order:
            refresh_application_scoring(cur, application_id)
        normalize_student_preferences(cur, seeker_user_id)
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
    return jsonify({"ok": True})


@app.post("/api/student/accept")
@role_required("seeker")
def student_accept():
    seeker_user_id = session["user_id"]
    internship_id = number(body().get("internship_id"), "internship_id", "Internship", 1, 10**9, integer=True)
    conn, cur = db()
    cur.execute("BEGIN IMMEDIATE")
    try:
        cur.execute("SELECT COUNT(*) FROM applications WHERE seeker_user_id=? AND status='accepted'", (seeker_user_id,))
        if cur.fetchone()[0]:
            raise ApiError("You already accepted one offer.", 409)
        cur.execute(
            "UPDATE applications SET status='accepted', updated_at=? WHERE seeker_user_id=? AND internship_id=? AND status='successful'",
            (now_text(), seeker_user_id, internship_id),
        )
        if not cur.rowcount:
            raise ApiError("Only a final offer from the company can be accepted.", 409)
        cur.execute(
            f"SELECT internship_id FROM applications WHERE seeker_user_id=? AND internship_id != ? AND status IN {HOLDING_IN}",
            (seeker_user_id, internship_id),
        )
        other_live = [r["internship_id"] for r in cur.fetchall()]
        cur.execute(
            """
            UPDATE applications SET status='rejected', updated_at=?,
                   admin_decision_note='Closed because the student accepted another offer.'
            WHERE seeker_user_id=? AND internship_id != ?
              AND status IN ('allocated','interview_scheduled','verified','successful','pending')
            """,
            (now_text(), seeker_user_id, internship_id),
        )
        reallocated = 0
        for other in other_live:
            cur.execute("UPDATE internships SET seats = seats + 1, status = 'reapproval' WHERE id=?", (other,))
            count, _ = bulk_allocate_for_internship(cur, other, allocation_batch=f"choice-realloc-{uuid.uuid4().hex[:8]}")
            reallocated += count
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
    return jsonify({"ok": True, "released": len(other_live), "reallocated": reallocated})


DECLINED_NOTE = "Declined by the student."


@app.post("/api/student/decline")
@role_required("seeker")
def student_decline():
    """Student gives up a seat they hold (an allocation or a final offer). The seat is released and
    re-allocated at once to the next ranked applicant, exactly as when a company rejects a candidate."""
    seeker_user_id = session["user_id"]
    internship_id = number(body().get("internship_id"), "internship_id", "Internship", 1, 10**9, integer=True)
    conn, cur = db()
    cur.execute("BEGIN IMMEDIATE")
    try:
        cur.execute(
            f"""UPDATE applications SET status='rejected', admin_decision_note=?, updated_at=?
                WHERE seeker_user_id=? AND internship_id=? AND status IN {HOLDING_IN}""",
            (DECLINED_NOTE, now_text(), seeker_user_id, internship_id),
        )
        if not cur.rowcount:
            raise ApiError("You can decline only an allocation or offer you currently hold.", 409)
        cur.execute("UPDATE internships SET seats = seats + 1, status = 'reapproval' WHERE id=?", (internship_id,))
        batch = f"decline-realloc-{uuid.uuid4().hex[:8]}"
        reallocated, _ = bulk_allocate_for_internship(cur, internship_id, allocation_batch=batch)
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
    return jsonify({"ok": True, "reallocated": reallocated})


# ------------------------------------------------------------------ company
def owned_internship(cur, internship_id):
    cur.execute("SELECT * FROM internships WHERE id=? AND company_user_id=?", (internship_id, session["user_id"]))
    internship = cur.fetchone()
    if not internship:
        raise ApiError("Internship not found for this company.", 404)
    return internship


@app.get("/api/company/dashboard")
@role_required("company")
def company_dashboard():
    conn, cur = db()
    cur.execute("SELECT display_name FROM users WHERE id=?", (session["user_id"],))
    me_row = cur.fetchone()
    cur.execute("SELECT * FROM internships WHERE company_user_id=? ORDER BY id DESC", (session["user_id"],))
    internships = cur.fetchall()
    totals = {"posted": 0, "waiting_admin": 0, "allocated": 0, "interview": 0, "verified": 0, "offers": 0, "accepted": 0}
    cards = []
    for internship in internships:
        totals["posted"] += 1
        cur.execute("SELECT status, COUNT(*) AS count FROM applications WHERE internship_id=? GROUP BY status", (internship["id"],))
        counts = {r["status"]: r["count"] for r in cur.fetchall()}
        if counts.get("pending"):
            totals["waiting_admin"] += 1
        totals["allocated"] += counts.get("allocated", 0)
        totals["interview"] += counts.get("interview_scheduled", 0)
        totals["verified"] += counts.get("verified", 0)
        totals["offers"] += counts.get("successful", 0)
        totals["accepted"] += counts.get("accepted", 0)
        cards.append({
            **dict(internship),
            "status_counts": counts,
            "app_count": sum(counts.values()),
            "live_count": sum(counts.get(s, 0) for s in LIVE_STATUSES),
            "needs_action": counts.get("allocated", 0) + counts.get("interview_scheduled", 0) + counts.get("verified", 0),
        })
    conn.close()
    return jsonify({"company_name": (me_row["display_name"] if me_row else None) or "", "totals": totals, "internships": cards})


@app.post("/api/company/internships")
@role_required("company")
def company_post():
    data = body()
    stipend = number(data.get("stipend"), "stipend", "Stipend", 0, 10**7, integer=True, required=False)
    values = (
        session["user_id"],
        text(data.get("company_name"), "company_name", "Company name", max_len=120),
        text(data.get("role"), "role", "Role", max_len=120),
        choice(data.get("sector"), "sector", "Sector", "sector"),
        text(data.get("skills"), "skills", "Required skills", max_len=600),
        number(data.get("seats"), "seats", "Seats", 1, 1000, integer=True),
        "" if stipend is None else str(stipend),
        choice(data.get("mode"), "mode", "Mode", "mode"),
        text(data.get("location"), "location", "Location", max_len=120),
        number(data.get("min_gpa"), "min_gpa", "Minimum CGPA", 0, 10),
    )
    conn, cur = db()
    cur.execute(
        """
        INSERT INTO internships (company_user_id, company_name, role_title, sector, required_skills,
                                 seats, stipend, mode, location, min_gpa, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')
        """,
        values,
    )
    new_id = cur.lastrowid
    cur.execute("UPDATE users SET display_name=COALESCE(display_name, ?) WHERE id=?", (values[1], session["user_id"]))
    conn.commit()
    conn.close()
    return jsonify({"ok": True, "id": new_id})


@app.get("/api/company/internships/<int:internship_id>")
@role_required("company")
def company_internship(internship_id):
    conn, cur = db()
    internship = owned_internship(cur, internship_id)
    # candidates the admin allocated to this internship, including ones that later closed (rejected here,
    # or withdrawn because the student accepted another offer). Category / area / district are used only by
    # the allocation engine, so they are not sent to companies.
    cur.execute(
        """
        SELECT a.id, a.seeker_user_id, a.status, a.match_score, a.interview_status, a.interview_date,
               a.company_verification, a.company_feedback, a.updated_at, a.verified_at, a.offer_sent_at,
               a.admin_decision_note,
               s.name, s.age, s.phone, s.skills, s.gpa, s.degree, s.branch, s.college_name, s.experience_level,
               s.sector_interest, s.preferred_mode, s.preferred_location, u.email
        FROM applications a
        JOIN seeker_profiles s ON a.seeker_user_id = s.user_id
        JOIN users u ON u.id = a.seeker_user_id
        WHERE a.internship_id=?
          AND (a.status IN ('allocated','interview_scheduled','verified','successful','accepted')
               OR (a.status='rejected' AND a.allocation_batch IS NOT NULL))
        ORDER BY CASE a.status
            WHEN 'accepted' THEN 6 WHEN 'successful' THEN 5 WHEN 'verified' THEN 4
            WHEN 'interview_scheduled' THEN 3 WHEN 'allocated' THEN 2 ELSE 0 END DESC, a.match_score DESC
        """,
        (internship_id,),
    )
    candidates = with_badges(cur.fetchall())
    cur.execute("SELECT COUNT(*) FROM applications WHERE internship_id=? AND status='pending'", (internship_id,))
    pending = cur.fetchone()[0]
    conn.close()
    return jsonify({"internship": dict(internship), "candidates": candidates, "pending_with_admin": pending})


def _company_update(internship_id, sql, params):
    conn, cur = db()
    try:
        owned_internship(cur, internship_id)
        cur.execute(sql, params)
        changed = cur.rowcount
        conn.commit()
    finally:
        conn.close()
    if not changed:
        raise ApiError("This candidate is not at the right stage for that action. Reload the page.", 409)


CANDIDATE = "/api/company/internships/<int:internship_id>/candidates/<int:seeker_user_id>"


@app.post(CANDIDATE + "/schedule")
@role_required("company")
def company_schedule(internship_id, seeker_user_id):
    data = body()
    when = text(data.get("interview_date"), "interview_date", "Interview date and time", max_len=40)
    try:
        when_dt = datetime.fromisoformat(when)
    except ValueError:
        raise ApiError("Pick a valid interview date and time.", field="interview_date")
    note = text(data.get("note"), "note", "Note", required=False, max_len=500) or "Interview scheduled for profile verification."
    _company_update(
        internship_id,
        """UPDATE applications SET status='interview_scheduled', interview_status='scheduled', interview_date=?,
               company_feedback=?, updated_at=?
           WHERE internship_id=? AND seeker_user_id=? AND status IN ('allocated','interview_scheduled')""",
        (when_dt.strftime("%Y-%m-%d %H:%M"), note, now_text(), internship_id, seeker_user_id),
    )
    return jsonify({"ok": True})


@app.post(CANDIDATE + "/verify")
@role_required("company")
def company_verify(internship_id, seeker_user_id):
    note = text(body().get("note"), "note", "Note", required=False, max_len=500) or "Candidate verified successfully after interview."
    _company_update(
        internship_id,
        """UPDATE applications SET status='verified', interview_status='completed', company_verification='verified',
               company_feedback=?, verified_at=?, updated_at=?
           WHERE internship_id=? AND seeker_user_id=? AND status IN ('allocated','interview_scheduled')""",
        (note, now_text(), now_text(), internship_id, seeker_user_id),
    )
    return jsonify({"ok": True})


@app.post(CANDIDATE + "/reject")
@role_required("company")
def company_reject(internship_id, seeker_user_id):
    note = text(body().get("note"), "note", "Reason", required=False, max_len=500) or "Rejected after interview verification."
    conn, cur = db()
    cur.execute("BEGIN IMMEDIATE")
    try:
        owned_internship(cur, internship_id)
        cur.execute(
            """UPDATE applications SET status='rejected', interview_status='completed', company_verification='rejected',
                   company_feedback=?, updated_at=?
               WHERE internship_id=? AND seeker_user_id=? AND status IN ('allocated','interview_scheduled','verified')""",
            (note, now_text(), internship_id, seeker_user_id),
        )
        if not cur.rowcount:
            raise ApiError("This candidate is not at the right stage for that action. Reload the page.", 409)
        cur.execute("UPDATE internships SET seats = seats + 1, status = 'reapproval' WHERE id=?", (internship_id,))
        batch = f"realloc-{uuid.uuid4().hex[:8]}"
        reallocated, _ = bulk_allocate_for_internship(cur, internship_id, allocation_batch=batch)
        given_to = batch_names(cur, batch)
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
    return jsonify({"ok": True, "reallocated": reallocated, "given_to": given_to})


@app.post(CANDIDATE + "/offer")
@role_required("company")
def company_offer(internship_id, seeker_user_id):
    _company_update(
        internship_id,
        """UPDATE applications SET status='successful', company_verification='verified', offer_sent_at=?, updated_at=?
           WHERE internship_id=? AND seeker_user_id=? AND status='verified'""",
        (now_text(), now_text(), internship_id, seeker_user_id),
    )
    return jsonify({"ok": True})


@app.post("/api/company/internships/<int:internship_id>/send-offers")
@role_required("company")
def company_send_offers(internship_id):
    conn, cur = db()
    try:
        owned_internship(cur, internship_id)
        cur.execute(
            """UPDATE applications SET status='successful', company_verification='verified', offer_sent_at=?, updated_at=?
               WHERE internship_id=? AND status='verified'""",
            (now_text(), now_text(), internship_id),
        )
        updated = cur.rowcount
        conn.commit()
    finally:
        conn.close()
    if not updated:
        raise ApiError("No verified candidates are waiting for an offer.", 409)
    return jsonify({"ok": True, "sent": updated})


# ------------------------------------------------------------------ admin
@app.get("/api/admin/dashboard")
@role_required("admin")
def admin_dashboard():
    conn, cur = db()
    cur.execute(
        """
        SELECT i.*,
          (SELECT COUNT(*) FROM applications a WHERE a.internship_id=i.id) AS app_count,
          (SELECT COUNT(*) FROM applications a WHERE a.internship_id=i.id AND a.status='pending') AS pending_count,
          (SELECT COUNT(*) FROM applications a WHERE a.internship_id=i.id AND a.status='allocated') AS allocated_count,
          (SELECT COUNT(*) FROM applications a WHERE a.internship_id=i.id AND a.status='interview_scheduled') AS interview_count,
          (SELECT COUNT(*) FROM applications a WHERE a.internship_id=i.id AND a.status='verified') AS verified_count,
          (SELECT COUNT(*) FROM applications a WHERE a.internship_id=i.id AND a.status='successful') AS offer_count,
          (SELECT COUNT(*) FROM applications a WHERE a.internship_id=i.id AND a.status='accepted') AS accepted_count
        FROM internships i ORDER BY i.id DESC
        """
    )
    internships = [dict(r) for r in cur.fetchall()]
    stats = {}
    for status in STATUS_META:
        cur.execute("SELECT COUNT(*) FROM applications WHERE status=?", (status,))
        stats[status] = cur.fetchone()[0]

    def count(sql):
        cur.execute(sql)
        return cur.fetchone()[0]

    joined = f"FROM applications a JOIN seeker_profiles s ON a.seeker_user_id=s.user_id WHERE a.status IN {LIVE_IN}"
    inclusion = {
        "live_total": count(f"SELECT COUNT(*) FROM applications WHERE status IN {LIVE_IN}"),
        "rural": count(f"SELECT COUNT(*) {joined} AND lower(COALESCE(s.rural_urban,''))='rural'"),
        "aspirational": count(f"SELECT COUNT(*) {joined} AND lower(COALESCE(s.aspirational_district,''))='yes'"),
        "social": count(f"SELECT COUNT(*) {joined} AND upper(COALESCE(s.caste_category,'')) IN ('SC','ST','OBC','EWS')"),
        "first_time": count(f"SELECT COUNT(*) {joined} AND lower(COALESCE(s.first_time_intern,''))='yes'"),
    }
    people = {
        "students": count("SELECT COUNT(*) FROM users WHERE role='seeker'"),
        "profiles": count("SELECT COUNT(*) FROM seeker_profiles"),
        "companies": count("SELECT COUNT(*) FROM users WHERE role='company'"),
        "open_internships": count("SELECT COUNT(*) FROM internships WHERE seats > 0"),
        "open_seats": count("SELECT COALESCE(SUM(seats),0) FROM internships WHERE seats > 0"),
        "reapproval": count("SELECT COUNT(*) FROM internships WHERE status='reapproval' AND seats > 0"),
    }
    conn.close()
    snap = load_research_snapshot()
    research = {
        "summary": snap["summary"],
        "model_comparison": snap["model_comparison"],
        "feature_importance": snap["feature_importance"],
        "charts": sorted(p.name for p in RESEARCH_CHARTS.glob("*.svg")) if RESEARCH_CHARTS.exists() else [],
    }
    return jsonify({"internships": internships, "stats": stats, "inclusion": inclusion, "people": people, "research": research})


@app.get("/api/admin/internships/<int:internship_id>")
@role_required("admin")
def admin_internship(internship_id):
    conn, cur = db()
    internship, ranked = get_ranked_candidates(cur, internship_id)
    if not internship:
        conn.close()
        raise ApiError("Internship not found.", 404)
    cur.execute("SELECT COUNT(*) FROM applications WHERE internship_id=?", (internship_id,))
    total = cur.fetchone()[0]
    cur.execute(
        """
        SELECT a.seeker_user_id, a.status, a.match_score, a.updated_at, a.allocation_batch, a.admin_decision_note,
               a.company_feedback, s.name, s.skills
        FROM applications a JOIN seeker_profiles s ON a.seeker_user_id=s.user_id
        WHERE a.internship_id=? AND a.status != 'pending'
        ORDER BY a.updated_at DESC
        """,
        (internship_id,),
    )
    pipeline = with_badges(cur.fetchall())
    ranked_ids = {r["user_id"] for r in ranked}
    cur.execute(
        """SELECT s.* FROM applications a JOIN seeker_profiles s ON a.seeker_user_id=s.user_id
           WHERE a.internship_id=? AND a.status='pending'""",
        (internship_id,),
    )
    ineligible = []
    for seeker in cur.fetchall():
        if seeker["user_id"] not in ranked_ids:
            _, notes = candidate_is_eligible(seeker)
            ineligible.append({"seeker_user_id": seeker["user_id"], "name": seeker["name"], "notes": notes})
    # allocations each candidate already holds elsewhere (a student may hold several but accept only one)
    for item in ranked:
        cur.execute(
            f"""SELECT i.role_title, i.company_name, a.status FROM applications a JOIN internships i ON a.internship_id=i.id
                WHERE a.seeker_user_id=? AND a.internship_id != ? AND a.status IN {HOLDING_IN}""",
            (item["user_id"], internship_id),
        )
        item["other_live"] = [{"role_title": r["role_title"], "company_name": r["company_name"], "badge": badge(r["status"])} for r in cur.fetchall()]
    conn.close()
    return jsonify({
        "internship": dict(internship),
        "ranked": ranked,
        "ineligible": ineligible,
        "pipeline": pipeline,
        "total_applications": total,
        "live_pipeline_count": sum(1 for p in pipeline if p["status"] in LIVE_STATUSES),
    })


def _admin_write(action):
    conn, cur = db()
    cur.execute("BEGIN IMMEDIATE")
    try:
        result = action(cur)
        conn.commit()
        return result
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


@app.post("/api/admin/internships/<int:internship_id>/approve")
@role_required("admin")
def admin_approve(internship_id):
    seeker_user_id = number(body().get("seeker_user_id"), "seeker_user_id", "Candidate", 1, 10**9, integer=True)

    def act(cur):
        ok, message = allocate_candidate(
            cur, internship_id, seeker_user_id,
            admin_note="Manually approved by admin after rank review.",
            allocation_batch=f"single-{uuid.uuid4().hex[:8]}",
        )
        if not ok:
            raise ApiError(message, 409)

    _admin_write(act)
    return jsonify({"ok": True})


@app.post("/api/admin/internships/<int:internship_id>/bulk")
@role_required("admin")
def admin_bulk(internship_id):
    allocated, skipped = _admin_write(
        lambda cur: bulk_allocate_for_internship(cur, internship_id, allocation_batch=f"bulk-{uuid.uuid4().hex[:8]}")
    )
    return jsonify({"ok": True, "allocated": allocated, "skipped": skipped[:5]})


@app.post("/api/admin/allocate-all")
@role_required("admin")
def admin_allocate_all():
    allocated, skipped = _admin_write(
        lambda cur: bulk_allocate_for_internship(cur, None, allocation_batch=f"system-{uuid.uuid4().hex[:8]}")
    )
    return jsonify({"ok": True, "allocated": allocated, "skipped": skipped[:5]})


@app.get("/api/admin/seekers/<int:seeker_user_id>")
@role_required("admin")
def admin_seeker(seeker_user_id):
    internship_id = request.args.get("internship", type=int)
    conn, cur = db()
    cur.execute("SELECT s.*, u.email FROM seeker_profiles s JOIN users u ON u.id=s.user_id WHERE s.user_id=?", (seeker_user_id,))
    seeker = cur.fetchone()
    if not seeker:
        conn.close()
        raise ApiError("Student not found.", 404)
    eligible, notes = candidate_is_eligible(seeker)
    cur.execute(
        """SELECT a.internship_id, a.status, a.match_score, a.student_preference_rank, a.interview_date, a.company_feedback,
                  a.admin_decision_note, a.offer_sent_at, i.role_title, i.company_name
           FROM applications a JOIN internships i ON a.internship_id=i.id
           WHERE a.seeker_user_id=? ORDER BY COALESCE(a.student_preference_rank, 999)""",
        (seeker_user_id,),
    )
    applications = with_badges(cur.fetchall())
    for item in applications:
        item["current"] = item["internship_id"] == internship_id
    conn.close()
    return jsonify({"profile": dict(seeker), "eligibility": {"eligible": eligible, "notes": notes}, "applications": applications})


@app.get("/api/admin/charts/<path:filename>")
@role_required("admin")
def admin_chart(filename):
    if filename not in {p.name for p in RESEARCH_CHARTS.glob("*.svg")}:
        abort(404)
    return send_from_directory(RESEARCH_CHARTS, filename)


# ------------------------------------------------------------------ web app
@app.route("/api/<path:_rest>", methods=["GET", "POST", "PUT", "DELETE"])
def api_not_found(_rest):
    raise ApiError("Not found.", 404)


@app.get("/")
@app.get("/<path:path>")
def web(path=""):
    if not (WEB_DIST / "index.html").exists():
        return "The web app is not built yet. Run: npm run build", 503
    target = (WEB_DIST / path).resolve()
    if path and target.is_file() and WEB_DIST.resolve() in target.parents:
        resp = send_from_directory(WEB_DIST, path)
        if path.startswith(("vendor/", "fonts/")):
            resp.headers["Cache-Control"] = "public, max-age=604800"
        return resp
    resp = send_from_directory(WEB_DIST, "index.html")
    resp.headers["Cache-Control"] = "no-cache"
    return resp


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    host = os.environ.get("HOST", "127.0.0.1")
    print(f"PMIS Smart Allocation is running at http://localhost:{port}")
    app.run(host=host, port=port, debug=False)
