"""Create a demo database by driving the real API (so the demo follows the same flow and rules as the app).

Usage:  .venv\\Scripts\\python tools\\seed_demo.py [--fresh]
        Writes data/demo.db (or PMIS_DB). --fresh deletes it first. Stop the server before running.

All demo accounts use the password  demo1234  (admin: admin@pmis.demo).
Companies are fictional.
"""
import os
import sys
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
os.environ.setdefault("PMIS_DB", str(ROOT / "data" / "demo.db"))
DB = Path(os.environ["PMIS_DB"])
if "--fresh" in sys.argv and DB.exists():
    DB.unlink()
DB.parent.mkdir(parents=True, exist_ok=True)

from werkzeug.security import generate_password_hash  # noqa: E402

import db  # noqa: E402
from app import app  # noqa: E402

PW = "demo1234"


def day(offset, time):
    """Interview date relative to today, so the demo always looks current."""
    return f"{(datetime.now() + timedelta(days=offset)):%Y-%m-%d}T{time}"


COMPANIES = [
    ("nimbus@pmis.demo", "Nimbus Analytics"),
    ("sahyadri@pmis.demo", "Sahyadri Manufacturing"),
    ("arogya@pmis.demo", "Arogya HealthTech"),
    ("kosh@pmis.demo", "Kosh FinServ"),
    ("vidya@pmis.demo", "Vidya EdTech"),
]
# the last two are posted after the first allocation run (see main)
INTERNSHIPS = [
    ("nimbus@pmis.demo", dict(role="Data Analyst Intern", sector="IT", skills="python, sql, excel, power bi", seats=2, stipend=8000, mode="hybrid", location="Pune, Maharashtra", min_gpa=6.5)),
    ("nimbus@pmis.demo", dict(role="Machine Learning Intern", sector="IT", skills="python, machine learning, pandas, numpy, deep learning", seats=1, stipend=10000, mode="remote", location="Bengaluru, Karnataka", min_gpa=7.5)),
    ("nimbus@pmis.demo", dict(role="Frontend Developer Intern", sector="IT", skills="javascript, react, html, css", seats=2, stipend=7000, mode="remote", location="Remote", min_gpa=6)),
    ("sahyadri@pmis.demo", dict(role="Production Planning Intern", sector="Manufacturing", skills="excel, autocad, lean manufacturing, communication", seats=2, stipend=6000, mode="onsite", location="Nashik, Maharashtra", min_gpa=6)),
    ("sahyadri@pmis.demo", dict(role="Quality Control Intern", sector="Manufacturing", skills="six sigma, excel, problem solving", seats=1, stipend=5500, mode="onsite", location="Chennai, Tamil Nadu", min_gpa=6)),
    ("arogya@pmis.demo", dict(role="Health Data Intern", sector="Healthcare", skills="python, sql, data analysis, communication", seats=2, stipend=7500, mode="hybrid", location="Hyderabad, Telangana", min_gpa=6.5)),
    ("kosh@pmis.demo", dict(role="Financial Analyst Intern", sector="Finance", skills="excel, accounting, financial modelling, tableau", seats=2, stipend=9000, mode="onsite", location="Mumbai, Maharashtra", min_gpa=7)),
    ("kosh@pmis.demo", dict(role="Risk & Compliance Intern", sector="Finance", skills="excel, communication, reporting", seats=1, stipend=6500, mode="hybrid", location="Mumbai, Maharashtra", min_gpa=6)),
    ("vidya@pmis.demo", dict(role="Content & Curriculum Intern", sector="Education", skills="communication, content writing, leadership", seats=2, stipend=5000, mode="remote", location="Remote", min_gpa=5.5)),
    ("nimbus@pmis.demo", dict(role="Data Visualisation Intern", sector="IT", skills="power bi, tableau, sql, excel", seats=2, stipend=7000, mode="hybrid", location="Pune, Maharashtra", min_gpa=6)),
    ("vidya@pmis.demo", dict(role="Web Developer Intern", sector="Education", skills="javascript, react, html, css", seats=2, stipend=6000, mode="remote", location="Remote", min_gpa=6)),
]
LATE_INTERNSHIPS = 2

BASE = dict(
    phone="98765 43210", age=22, marks10=82, marks12=78, gpa=7.6, qualification="UG", degree="B.Tech", branch="CSE",
    college_name="Government College of Engineering", college_type="Government College", skills="python, sql",
    experience_level="beginner", sector_interest="IT", preferred_mode="hybrid", preferred_location="Pune",
    caste_category="General", rural_urban="urban", aspirational_district="no", lor_available="no",
    first_time_intern="yes", pwd="no", income_bracket="1L-3L", employed_fulltime="no", student_fulltime="yes",
    distance_online_student="no",
)
# email, overrides, internship indexes to apply to (in preference order)
STUDENTS = [
    ("asha@pmis.demo", dict(name="Asha Kulkarni", skills="python, sql, excel, power bi, machine learning", gpa=8.4, rural_urban="rural", caste_category="OBC", preferred_location="Pune"), [0, 5, 1]),
    ("rahul@pmis.demo", dict(name="Rahul Sharma", skills="javascript, react, html, css, node.js", degree="BCA", branch="Computer Applications", preferred_mode="remote", aspirational_district="yes", preferred_location="Remote"), [2, 0]),
    ("fatima@pmis.demo", dict(name="Fatima Shaikh", skills="python, machine learning, deep learning, pandas, numpy", gpa=8.9, caste_category="OBC", preferred_mode="remote", preferred_location="Bengaluru"), [1, 0, 5]),
    ("vikram@pmis.demo", dict(name="Vikram Patil", skills="autocad, excel, lean manufacturing, communication", degree="B.E", branch="Mechanical", sector_interest="Manufacturing", preferred_mode="onsite", preferred_location="Nashik", rural_urban="rural"), [3, 4]),
    ("meera@pmis.demo", dict(name="Meera Iyer", skills="excel, accounting, tableau, financial modelling", degree="B.Com", branch="Accounting & Finance", sector_interest="Finance", preferred_mode="onsite", preferred_location="Mumbai", gpa=8.1), [6, 7]),
    ("arjun@pmis.demo", dict(name="Arjun Reddy", skills="python, sql, data analysis, communication", degree="B.Sc", branch="Statistics", sector_interest="Healthcare", preferred_location="Hyderabad", caste_category="SC"), [5, 0]),
    ("priya@pmis.demo", dict(name="Priya Nair", skills="communication, content writing, leadership, excel", degree="BA", branch="English", sector_interest="Education", preferred_mode="remote", preferred_location="Remote", lor_available="yes"), [8, 7]),
    ("karan@pmis.demo", dict(name="Karan Mehta", skills="excel, communication, reporting, sql", degree="B.Com", branch="Commerce", sector_interest="Finance", preferred_location="Mumbai", first_time_intern="no", experience_level="intermediate"), [7, 6]),
    ("sneha@pmis.demo", dict(name="Sneha Das", skills="six sigma, excel, problem solving, autocad", degree="B.Tech", branch="Production", sector_interest="Manufacturing", preferred_mode="onsite", preferred_location="Chennai", caste_category="ST", rural_urban="rural"), [4, 3]),
    ("rohit@pmis.demo", dict(name="Rohit Verma", skills="javascript, html, css, python", branch="IT", preferred_mode="remote", preferred_location="Remote", gpa=7.0), [2, 1]),
    # these apply after the first allocation run, so the admin has pending work in the demo
    ("ananya@pmis.demo", dict(name="Ananya Ghosh", skills="python, sql, power bi, excel", gpa=8.0, aspirational_district="yes", caste_category="EWS"), [9, 0, 5]),
    ("imran@pmis.demo", dict(name="Imran Khan", skills="react, javascript, css, communication", degree="BCA", branch="Computer Applications", preferred_mode="remote", preferred_location="Remote", rural_urban="rural"), [10, 2]),
    ("divya@pmis.demo", dict(name="Divya Joshi", skills="accounting, excel, tableau, power bi", degree="B.Com", sector_interest="Finance", preferred_location="Mumbai"), [9, 6]),
    ("neha@pmis.demo", dict(name="Neha Singh", skills="javascript, html, css, communication", degree="BCA", preferred_mode="remote", preferred_location="Remote", first_time_intern="yes", rural_urban="rural"), [10, 9]),
    ("sanjay@pmis.demo", dict(name="Sanjay Yadav", skills="python, sql, excel", employed_fulltime="yes", preferred_location="Pune"), [9]),  # not eligible
]


def client(email=None):
    c = app.test_client()
    if email:
        r = c.post("/api/auth/login", json={"email": email, "password": PW})
        assert r.status_code == 200, (email, r.json)
    return c


def ok(r, what):
    assert r.status_code == 200, (what, r.status_code, r.json)
    return r.json


def uid(email):
    conn = db.get_connection()
    row = conn.execute("SELECT id FROM users WHERE email=?", (email,)).fetchone()
    conn.close()
    return row["id"]


def main():
    db.initialize_database()
    conn = db.get_connection()
    if conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]:
        sys.exit(f"{DB} already has data. Run with --fresh to rebuild it.")
    conn.execute("INSERT INTO users (role, email, password, display_name) VALUES ('admin', 'admin@pmis.demo', ?, 'Scheme admin')", (generate_password_hash(PW),))
    conn.commit()
    conn.close()

    for email, name in COMPANIES:
        ok(app.test_client().post("/api/auth/signup", json={"role": "company", "email": email, "password": PW, "company_name": name}), email)
    ids = []

    def post(email, data):
        name = dict(COMPANIES)[email]
        ids.append(ok(client(email).post("/api/company/internships", json={"company_name": name, **data}), data["role"])["id"])

    for email, data in INTERNSHIPS[:-LATE_INTERNSHIPS]:
        post(email, data)

    def add_student(email, over, prefs, skip_full=False):
        c = app.test_client()
        ok(c.post("/api/auth/signup", json={"role": "seeker", "email": email, "password": PW}), email)
        ok(c.put("/api/student/profile", json={**BASE, **over}), email)
        for idx in prefs:
            r = c.post("/api/student/apply", json={"internship_id": ids[idx]})
            if skip_full and r.status_code == 409:
                continue  # the first allocation run already filled that internship
            ok(r, f"{email} -> {idx}")

    for email, over, prefs in STUDENTS[:10]:
        add_student(email, over, prefs)

    admin = client("admin@pmis.demo")
    # Asha is allocated to two internships by hand: a student may hold several allocations
    ok(admin.post(f"/api/admin/internships/{ids[0]}/approve", json={"seeker_user_id": uid("asha@pmis.demo")}), "asha 0")
    ok(admin.post(f"/api/admin/internships/{ids[5]}/approve", json={"seeker_user_id": uid("asha@pmis.demo")}), "asha 5")
    print("allocate-all:", ok(admin.post("/api/admin/allocate-all", json={}), "allocate-all"))

    def cand(company, idx, email, action, **payload):
        return company.post(f"/api/company/internships/{ids[idx]}/candidates/{uid(email)}/{action}", json=payload)

    nimbus, arogya, sahyadri, kosh = (client(e) for e in ("nimbus@pmis.demo", "arogya@pmis.demo", "sahyadri@pmis.demo", "kosh@pmis.demo"))
    # Asha gets two final offers (she will choose one in the demo)
    ok(cand(nimbus, 0, "asha@pmis.demo", "schedule", interview_date=day(-2, "11:00"), note="Video call — link sent by email."), "s")
    ok(cand(nimbus, 0, "asha@pmis.demo", "verify"), "v")
    ok(cand(nimbus, 0, "asha@pmis.demo", "offer"), "o")
    ok(cand(arogya, 5, "asha@pmis.demo", "verify", note="Documents checked."), "v")
    ok(cand(arogya, 5, "asha@pmis.demo", "offer"), "o")

    # walk the other allocations to different stages
    conn = db.get_connection()
    rows = conn.execute(
        """SELECT u.email, a.internship_id FROM applications a JOIN users u ON u.id=a.seeker_user_id
           WHERE a.status='allocated' ORDER BY a.internship_id, u.email"""
    ).fetchall()
    conn.close()
    by_company = dict(enumerate([nimbus, nimbus, nimbus, sahyadri, sahyadri, arogya, kosh, kosh, client("vidya@pmis.demo")]))
    stage = 0
    for row in rows:
        idx = ids.index(row["internship_id"])
        comp = by_company[idx]
        email = row["email"]
        if stage % 4 == 0:
            ok(cand(comp, idx, email, "schedule", interview_date=day(2, "15:30"), note="Please bring your college ID."), "s")
        elif stage % 4 == 1:
            ok(cand(comp, idx, email, "verify"), "v")
        elif stage % 4 == 2:
            ok(cand(comp, idx, email, "verify"), "v")
            ok(cand(comp, idx, email, "offer"), "o")
            # this student accepts at once
            ok(client(email).post("/api/student/accept", json={"internship_id": row["internship_id"]}), "accept")
        stage += 1

    for email, data in INTERNSHIPS[-LATE_INTERNSHIPS:]:
        post(email, data)
    for email, over, prefs in STUDENTS[10:]:
        add_student(email, over, prefs, skip_full=True)

    conn = db.get_connection()
    print("applications:", dict(conn.execute("SELECT status, COUNT(*) FROM applications GROUP BY status").fetchall()))
    conn.close()
    print(f"\nDemo database ready: {DB}\nLog in with any *@pmis.demo account, password {PW}")


if __name__ == "__main__":
    main()
