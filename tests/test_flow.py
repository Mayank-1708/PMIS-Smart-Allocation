"""End-to-end tests of the operational flow through the JSON API."""
import db

PROFILE = {
    "name": "Asha", "phone": "9876543210", "age": 22, "marks10": 88, "marks12": 84, "gpa": 8.2,
    "qualification": "UG", "degree": "B.Tech", "branch": "CSE", "college_name": "GEC", "college_type": "Government College",
    "skills": "python, sql, machine learning", "experience_level": "beginner", "sector_interest": "IT",
    "preferred_mode": "remote", "preferred_location": "Pune", "caste_category": "OBC", "rural_urban": "rural",
    "aspirational_district": "no", "lor_available": "yes", "first_time_intern": "yes", "pwd": "no",
    "income_bracket": "1L-3L", "employed_fulltime": "no", "student_fulltime": "yes", "distance_online_student": "no",
}
POST = {"company_name": "Acme", "role": "Data Analyst Intern", "sector": "IT", "skills": "python, sql, excel",
        "seats": 1, "stipend": 5000, "mode": "remote", "location": "Pune", "min_gpa": 6}


def signup(c, role, email, **extra):
    r = c.post("/api/auth/signup", json={"role": role, "email": email, "password": "secret12", **extra})
    assert r.status_code == 200, r.json
    return c


def student(make, email, **over):
    c = signup(make(), "seeker", email)
    r = c.put("/api/student/profile", json={**PROFILE, "name": email.split("@")[0], **over})
    assert r.status_code == 200, r.json
    return c


def company(make, email, name="Acme"):
    return signup(make(), "company", email, company_name=name)


def admin(make):
    c = make()
    assert c.post("/api/auth/login", json={"email": "admin@test.in", "password": "admin123"}).status_code == 200
    return c


def post(c, **over):
    r = c.post("/api/company/internships", json={**POST, **over})
    assert r.status_code == 200, r.json
    return r.json["id"]


def status_of(seeker_email, internship_id):
    conn = db.get_connection()
    row = conn.execute(
        "SELECT a.status FROM applications a JOIN users u ON u.id=a.seeker_user_id WHERE u.email=? AND a.internship_id=?",
        (seeker_email, internship_id),
    ).fetchone()
    conn.close()
    return row["status"] if row else None


def uid(email):
    conn = db.get_connection()
    row = conn.execute("SELECT id FROM users WHERE email=?", (email,)).fetchone()
    conn.close()
    return row["id"]


def seats(internship_id):
    conn = db.get_connection()
    row = conn.execute("SELECT seats FROM internships WHERE id=?", (internship_id,)).fetchone()
    conn.close()
    return row["seats"]


# ---------------------------------------------------------------- auth
def test_cannot_sign_up_as_admin(client_factory):
    r = client_factory().post("/api/auth/signup", json={"role": "admin", "email": "x@y.in", "password": "secret12"})
    assert r.status_code == 400


def test_login_wrong_password_and_me(client_factory):
    c = client_factory()
    assert c.post("/api/auth/login", json={"email": "admin@test.in", "password": "nope"}).status_code == 401
    assert c.get("/api/me").json["user"] is None
    admin(lambda: c)
    assert c.get("/api/me").json["user"]["role"] == "admin"


def test_duplicate_email(client_factory):
    signup(client_factory(), "seeker", "a@t.in")
    r = client_factory().post("/api/auth/signup", json={"role": "company", "email": "A@t.in", "password": "secret12", "company_name": "X"})
    assert r.status_code == 409


def test_writes_must_be_json(client_factory):
    c = client_factory()
    assert c.post("/api/auth/login", data={"email": "admin@test.in", "password": "admin123"}).status_code == 415


def test_roles_are_enforced(client_factory):
    s = student(client_factory, "s@t.in")
    assert s.get("/api/admin/dashboard").status_code == 403
    assert s.get("/api/company/dashboard").status_code == 403
    assert client_factory().get("/api/student/dashboard").status_code == 401


# ---------------------------------------------------------------- validation
def test_profile_validation(client_factory):
    c = signup(client_factory(), "seeker", "v@t.in")
    assert c.put("/api/student/profile", json={**PROFILE, "age": 25}).json["field"] == "age"
    assert c.put("/api/student/profile", json={**PROFILE, "degree": "MBA"}).status_code == 400
    assert c.put("/api/student/profile", json={**PROFILE, "gpa": 11}).json["field"] == "gpa"
    assert c.put("/api/student/profile", json={**PROFILE, "sector_interest": "Space"}).status_code == 400


def test_post_validation(client_factory):
    c = company(client_factory, "c@t.in")
    for bad in ({"seats": ""}, {"seats": 0}, {"seats": "abc"}, {"min_gpa": 12}, {"role": ""}, {"mode": "moon"}):
        r = c.post("/api/company/internships", json={**POST, **bad})
        assert r.status_code == 400, bad


# ---------------------------------------------------------------- flow
def test_full_flow_accept_one_releases_the_others(client_factory):
    make = client_factory
    acme = company(make, "acme@t.in", "Acme")
    beta = company(make, "beta@t.in", "Beta")
    a1 = post(acme, seats=1)
    b1 = post(beta, company_name="Beta", seats=1)
    asha = student(make, "asha@t.in")
    ravi = student(make, "ravi@t.in", skills="python, sql")

    for c in (asha, ravi):
        assert c.post("/api/student/apply", json={"internship_id": a1}).status_code == 200
        assert c.post("/api/student/apply", json={"internship_id": b1}).status_code == 200
    assert asha.post("/api/student/apply", json={"internship_id": a1}).status_code == 409  # duplicate

    adm = admin(make)
    ranked = adm.get(f"/api/admin/internships/{a1}").json["ranked"]
    assert len(ranked) == 2
    # the admin allocates asha to BOTH internships: a student may hold several allocations
    assert adm.post(f"/api/admin/internships/{a1}/approve", json={"seeker_user_id": uid("asha@t.in")}).status_code == 200
    assert adm.post(f"/api/admin/internships/{b1}/approve", json={"seeker_user_id": uid("asha@t.in")}).status_code == 200
    assert seats(a1) == 0 and seats(b1) == 0
    # no seat left -> second approval refused
    assert adm.post(f"/api/admin/internships/{a1}/approve", json={"seeker_user_id": uid("ravi@t.in")}).status_code == 409

    # Acme interviews, verifies and offers
    base = f"/api/company/internships/{a1}/candidates/{uid('asha@t.in')}"
    assert acme.post(base + "/offer", json={}).status_code == 409  # not verified yet
    assert acme.post(base + "/schedule", json={"interview_date": "2026-12-20T10:30", "note": "Bring ID"}).status_code == 200
    assert acme.post(base + "/verify", json={}).status_code == 200
    assert acme.post(base + "/offer", json={}).status_code == 200
    assert status_of("asha@t.in", a1) == "successful"

    # Beta also sends an offer
    bbase = f"/api/company/internships/{b1}/candidates/{uid('asha@t.in')}"
    assert beta.post(bbase + "/verify", json={}).status_code == 200
    assert beta.post(bbase + "/offer", json={}).status_code == 200

    # asha accepts Acme -> Beta offer closes, Beta seat is released and goes to ravi
    r = asha.post("/api/student/accept", json={"internship_id": a1})
    assert r.status_code == 200 and r.json["released"] == 1 and r.json["reallocated"] == 1
    assert status_of("asha@t.in", a1) == "accepted"
    assert status_of("asha@t.in", b1) == "rejected"
    assert status_of("ravi@t.in", b1) == "allocated"
    assert seats(b1) == 0
    # only one acceptance
    assert asha.post("/api/student/accept", json={"internship_id": b1}).status_code == 409
    # cannot apply any more after accepting
    c1 = post(acme, seats=3, role="Second role")
    assert asha.post("/api/student/apply", json={"internship_id": c1}).status_code == 409
    # Beta still sees asha as withdrawn in its list
    cands = beta.get(f"/api/company/internships/{b1}").json["candidates"]
    assert {c["name"] for c in cands} == {"asha", "ravi"}


def test_company_reject_reallocates_seat(client_factory):
    make = client_factory
    acme = company(make, "acme@t.in")
    a1 = post(acme, seats=1)
    s1 = student(make, "one@t.in")
    s2 = student(make, "two@t.in")
    for c in (s1, s2):
        c.post("/api/student/apply", json={"internship_id": a1})
    adm = admin(make)
    r = adm.post(f"/api/admin/internships/{a1}/bulk", json={})
    assert r.json["allocated"] == 1
    allocated = "one@t.in" if status_of("one@t.in", a1) == "allocated" else "two@t.in"
    other = "two@t.in" if allocated == "one@t.in" else "one@t.in"
    r = acme.post(f"/api/company/internships/{a1}/candidates/{uid(allocated)}/reject", json={"note": "No show"})
    assert r.status_code == 200 and r.json["reallocated"] == 1
    assert status_of(allocated, a1) == "rejected"
    assert status_of(other, a1) == "allocated"


def test_company_cannot_touch_other_company(client_factory):
    make = client_factory
    acme = company(make, "acme@t.in")
    evil = company(make, "evil@t.in", "Evil")
    a1 = post(acme)
    s = student(make, "s@t.in")
    s.post("/api/student/apply", json={"internship_id": a1})
    admin(make).post(f"/api/admin/internships/{a1}/approve", json={"seeker_user_id": uid("s@t.in")})
    base = f"/api/company/internships/{a1}/candidates/{uid('s@t.in')}"
    assert evil.get(f"/api/company/internships/{a1}").status_code == 404
    for action in ("verify", "reject", "offer"):
        assert evil.post(base + "/" + action, json={}).status_code == 404
    assert evil.post(f"/api/company/internships/{a1}/send-offers", json={}).status_code == 404
    assert status_of("s@t.in", a1) == "allocated"


def test_cannot_apply_to_full_internship(client_factory):
    make = client_factory
    acme = company(make, "acme@t.in")
    a1 = post(acme, seats=1)
    s1 = student(make, "one@t.in")
    s1.post("/api/student/apply", json={"internship_id": a1})
    admin(make).post(f"/api/admin/internships/{a1}/approve", json={"seeker_user_id": uid("one@t.in")})
    s2 = student(make, "two@t.in")
    assert s2.post("/api/student/apply", json={"internship_id": a1}).status_code == 409


def test_ineligible_student_not_allocated(client_factory):
    make = client_factory
    acme = company(make, "acme@t.in")
    a1 = post(acme)
    s = student(make, "emp@t.in", employed_fulltime="yes")
    s.post("/api/student/apply", json={"internship_id": a1})
    adm = admin(make)
    data = adm.get(f"/api/admin/internships/{a1}").json
    assert data["ranked"] == [] and data["ineligible"][0]["name"] == "emp"
    assert adm.post(f"/api/admin/internships/{a1}/approve", json={"seeker_user_id": uid("emp@t.in")}).status_code == 409


def test_preference_reorder(client_factory):
    make = client_factory
    acme = company(make, "acme@t.in")
    ids = [post(acme, role=f"Role {i}", seats=2) for i in range(3)]
    s = student(make, "p@t.in")
    for i in ids:
        s.post("/api/student/apply", json={"internship_id": i})
    apps = s.get("/api/student/dashboard").json["applications"]
    order = [a["id"] for a in apps][::-1]
    assert s.put("/api/student/preferences", json={"order": order}).status_code == 200
    apps2 = s.get("/api/student/dashboard").json["applications"]
    assert [a["id"] for a in apps2] == order
    assert [a["student_preference_rank"] for a in apps2] == [1, 2, 3]
    assert s.put("/api/student/preferences", json={"order": order[:2]}).status_code == 409


def test_allocate_all_and_dashboards(client_factory):
    make = client_factory
    acme = company(make, "acme@t.in")
    a1 = post(acme, seats=2)
    for i in range(3):
        student(make, f"s{i}@t.in").post("/api/student/apply", json={"internship_id": a1})
    adm = admin(make)
    r = adm.post("/api/admin/allocate-all", json={})
    assert r.json["allocated"] == 2
    d = adm.get("/api/admin/dashboard").json
    assert d["stats"]["allocated"] == 2 and d["stats"]["pending"] == 1
    cd = acme.get("/api/company/dashboard").json
    assert cd["totals"]["allocated"] == 2 and cd["company_name"] == "Acme"
    sd = make()
    sd.post("/api/auth/login", json={"email": "s0@t.in", "password": "secret12"})
    assert sd.get("/api/student/dashboard").json["recommendations"] is not None


def test_spa_fallback_and_api_404(client_factory):
    c = client_factory()
    assert c.get("/api/nope").status_code == 404
    r = c.get("/student/applications")
    assert r.status_code in (200, 503)


def test_student_declines_offer_and_seat_is_reallocated(client_factory):
    make = client_factory
    acme = company(make, "acme@t.in")
    a1 = post(acme, seats=1)
    s1 = student(make, "one@t.in")
    s2 = student(make, "two@t.in")
    for c in (s1, s2):
        c.post("/api/student/apply", json={"internship_id": a1})
    adm = admin(make)
    adm.post(f"/api/admin/internships/{a1}/approve", json={"seeker_user_id": uid("one@t.in")})
    base = f"/api/company/internships/{a1}/candidates/{uid('one@t.in')}"
    acme.post(base + "/verify", json={})
    acme.post(base + "/offer", json={})
    # a pending application cannot be "declined"
    assert s2.post("/api/student/decline", json={"internship_id": a1}).status_code == 409
    r = s1.post("/api/student/decline", json={"internship_id": a1})
    assert r.status_code == 200 and r.json["reallocated"] == 1
    assert status_of("one@t.in", a1) == "rejected"
    assert status_of("two@t.in", a1) == "allocated"
    assert seats(a1) == 0
    # declining twice is refused; the declined offer can no longer be accepted
    assert s1.post("/api/student/decline", json={"internship_id": a1}).status_code == 409
    assert s1.post("/api/student/accept", json={"internship_id": a1}).status_code == 409
    # the company sees who declined
    cands = {c["name"]: c for c in acme.get(f"/api/company/internships/{a1}").json["candidates"]}
    assert cands["one"]["admin_decision_note"] == "Declined by the student."


def test_decline_allocation_without_other_applicants_reopens_seat(client_factory):
    make = client_factory
    acme = company(make, "acme@t.in")
    a1 = post(acme, seats=1)
    s1 = student(make, "one@t.in")
    s1.post("/api/student/apply", json={"internship_id": a1})
    admin(make).post(f"/api/admin/internships/{a1}/approve", json={"seeker_user_id": uid("one@t.in")})
    r = s1.post("/api/student/decline", json={"internship_id": a1})
    assert r.status_code == 200 and r.json["reallocated"] == 0
    assert seats(a1) == 1
