"""Matching, scoring and allocation logic of PMIS Smart Allocation.

  * score_pair() scores one student against one internship: skills, academics and preferences, plus the
    saved models. Results are cached, because the same pair is scored many times.
  * get_ranked_candidates() ranks the eligible applicants of an internship.
  * bulk_allocate_for_internship() fills the free seats with the modified Gale-Shapley matching, for one
    internship or for all of them at once.
"""
import copy
import csv
import json
import os
import pickle
import re
import threading
import warnings
from datetime import datetime
from pathlib import Path

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from research_engine.feature_engineering import add_rule_predictions
from research_engine.policy_allocator import policy_priority_score
from research_engine.explainability import local_explanation
from research_engine.stable_matching import modified_gale_shapley
from research_engine.ml_models import predict_probability

warnings.filterwarnings("ignore", message="Trying to unpickle estimator")

# Once the embedding model is saved locally, use that copy without contacting Hugging Face
# (faster start-up, and the app works with no internet). On a new machine it is downloaded once.
_hf_home = Path(os.environ.get("HF_HOME") or Path.home() / ".cache" / "huggingface")
if (_hf_home / "hub" / "models--sentence-transformers--all-MiniLM-L6-v2" / "snapshots").exists():
    os.environ.setdefault("HF_HUB_OFFLINE", "1")

try:
    from sentence_transformers import SentenceTransformer
except Exception:  # pragma: no cover - optional dependency for local setup
    SentenceTransformer = None

SKILL_SYNONYMS = {
    "ai": "artificial intelligence",
    "artificial-intelligence": "artificial intelligence",
    "ml": "machine learning",
    "machine learning engineer": "machine learning",
    "dl": "deep learning",
    "nlp": "natural language processing",
    "cv": "computer vision",
    "js": "javascript",
    "reactjs": "react",
    "react js": "react",
    "nodejs": "node.js",
    "node js": "node.js",
    "expressjs": "express",
    "py": "python",
    "sql server": "sql",
    "mysql": "sql",
    "postgresql": "sql",
    "postgres": "sql",
    "excel analytics": "excel",
    "ms excel": "excel",
    "powerbi": "power bi",
    "tableau dashboards": "tableau",
    "data analytics": "data analysis",
    "data analyst": "data analysis",
    "oop": "oops",
    "object oriented programming": "oops",
    "c plus plus": "c++",
    "communication skills": "communication",
    "leadership skills": "leadership",
}

SKILL_ONTOLOGY = {
    "python": {"programming", "data analysis", "automation"},
    "java": {"programming", "backend"},
    "javascript": {"programming", "frontend"},
    "react": {"frontend", "web development"},
    "node.js": {"backend", "web development"},
    "sql": {"databases", "data analysis"},
    "excel": {"data analysis", "reporting"},
    "power bi": {"dashboarding", "data visualization"},
    "tableau": {"dashboarding", "data visualization"},
    "machine learning": {"artificial intelligence", "data science"},
    "deep learning": {"machine learning", "artificial intelligence"},
    "natural language processing": {"machine learning", "artificial intelligence"},
    "computer vision": {"machine learning", "artificial intelligence"},
    "pandas": {"python", "data analysis"},
    "numpy": {"python", "data analysis"},
    "tensorflow": {"deep learning", "machine learning"},
    "pytorch": {"deep learning", "machine learning"},
    "hadoop": {"big data", "data engineering"},
    "spark": {"big data", "data engineering"},
    "communication": {"soft skills"},
    "leadership": {"soft skills"},
    "problem solving": {"soft skills"},
}

STATUS_META = {
    "pending": {"label": "Pending Admin Review", "class": "pending"},
    "allocated": {"label": "Allocated by Admin", "class": "live"},
    "interview_scheduled": {"label": "Interview Scheduled", "class": "warn"},
    "verified": {"label": "Verified by Company", "class": "done"},
    "successful": {"label": "Final Offer Sent", "class": "success"},
    "accepted": {"label": "Offer Accepted", "class": "accepted"},
    "rejected": {"label": "Rejected / Closed", "class": "danger"},
}

EMBEDDING_MODEL_NAME = "all-MiniLM-L6-v2"
_embedding_model = None
PROJECT_ROOT = Path(__file__).resolve().parent
RESEARCH_OUTPUTS = PROJECT_ROOT / "research_outputs"
RESEARCH_PIPELINE = RESEARCH_OUTPUTS / "pipeline"
RESEARCH_CHARTS = RESEARCH_OUTPUTS / "charts"
COMPLETION_MODEL_PATH = RESEARCH_PIPELINE / "models" / "best_completion_model.pkl"
SUCCESS_MODEL_PATH = RESEARCH_PIPELINE / "models" / "best_internship_success_model.pkl"
OPPORTUNITY_GAP_MODEL_PATH = RESEARCH_PIPELINE / "models" / "best_opportunity_gap_model.pkl"
OFFER_ACCEPTANCE_MODEL_PATH = RESEARCH_PIPELINE / "models" / "best_offer_acceptance_model.pkl"
_completion_model_payload = None
_prediction_model_payloads = {}


def now_text():
    return datetime.now().strftime("%Y-%m-%d %H:%M")


def safe_float(value, default=0.0):
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def normalize_skill_token(token):
    cleaned = re.sub(r"[^a-zA-Z0-9#+. ]+", " ", (token or "").strip().lower())
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return SKILL_SYNONYMS.get(cleaned, cleaned)


def extract_skill_terms(skill_text):
    if not skill_text:
        return []
    tokens = re.split(r"[,/\n;|]+", skill_text)
    normalized = []
    for token in tokens:
        skill = normalize_skill_token(token)
        if skill:
            normalized.append(skill)
    return normalized


def expand_skill_set(skill_text):
    expanded = set()
    for skill in extract_skill_terms(skill_text):
        expanded.add(skill)
        for related in SKILL_ONTOLOGY.get(skill, set()):
            expanded.add(related)
    return expanded


_embedding_lock = threading.Lock()


def get_embedding_model():
    """Load the sentence-embedding model once (the app also starts loading it at start-up)."""
    global _embedding_model
    if _embedding_model is None and SentenceTransformer is not None:
        with _embedding_lock:
            if _embedding_model is None:
                _embedding_model = SentenceTransformer(EMBEDDING_MODEL_NAME)
    return _embedding_model


def get_completion_model_payload():
    global _completion_model_payload
    if _completion_model_payload is None and COMPLETION_MODEL_PATH.exists():
        try:
            with open(COMPLETION_MODEL_PATH, "rb") as handle:
                _completion_model_payload = pickle.load(handle)
        except Exception:
            _completion_model_payload = False
    return _completion_model_payload if _completion_model_payload is not False else None


def load_prediction_model(path):
    key = str(path)
    if key not in _prediction_model_payloads:
        if not path.exists():
            _prediction_model_payloads[key] = None
        else:
            try:
                with open(path, "rb") as handle:
                    _prediction_model_payloads[key] = pickle.load(handle)
            except Exception:
                _prediction_model_payloads[key] = None
    return _prediction_model_payloads[key]


def embedding_similarity(candidate_text, internship_text):
    model = get_embedding_model()
    if model is None:
        return None
    embeddings = model.encode([candidate_text, internship_text], normalize_embeddings=True)
    return float(embeddings[0] @ embeddings[1])


def skill_similarity_tfidf(seeker_skills, required_skills):
    seeker_set = expand_skill_set(seeker_skills)
    required_set = expand_skill_set(required_skills)
    if not seeker_set or not required_set:
        return 0.0, []

    seeker_text = " ".join(sorted(seeker_set))
    required_text = " ".join(sorted(required_set))
    vectorizer = TfidfVectorizer()
    tfidf = vectorizer.fit_transform([seeker_text, required_text])
    semantic_sim = float(cosine_similarity(tfidf[0:1], tfidf[1:2])[0][0])

    matched = sorted(seeker_set & required_set)
    overlap_sim = len(matched) / max(len(required_set), 1)
    combined = (0.7 * semantic_sim) + (0.3 * overlap_sim)
    return min(combined, 1.0), matched


def income_to_group(income_bracket):
    value = (income_bracket or "").lower()
    if "below" in value or "1l" in value or "1l-3l" in value:
        return "Low"
    if "3l-5l" in value:
        return "Middle"
    return "High"


def build_research_feature_row(seeker, internship, tfidf_similarity, semantic_similarity, matched_skills, student_preference_rank=1):
    mode_fit = 1.0 if (seeker["preferred_mode"] or "").lower() == (internship["mode"] or "").lower() else 0.45
    loc_score, _ = compute_location_score(seeker["preferred_location"], internship["location"])
    location_fit = loc_score / 8
    sector_fit = 1.0 if (seeker["sector_interest"] or "").lower() == (internship["sector"] or "").lower() else 0.45
    required_count = max(len(expand_skill_set(internship["required_skills"])), 1)
    skill_overlap = len(matched_skills) / required_count
    first_time = (seeker["first_time_intern"] or "").lower() == "yes"

    return {
        "student_id": str(seeker["user_id"]),
        "internship_id": str(internship["id"]),
        "skill_similarity": round(max(tfidf_similarity, skill_overlap), 6),
        "semantic_similarity": round(semantic_similarity, 6),
        "location_fit": round(location_fit, 6),
        "mode_fit": round(mode_fit, 6),
        "sector_fit": round(sector_fit, 6),
        "stipend_fit": 0.70,
        "student_preference_rank": max(int(student_preference_rank or 1), 1),
        "cgpa": safe_float(seeker["gpa"], 0),
        "project_count": 1 if (seeker["experience_level"] or "").lower() in {"beginner", "intermediate"} else 0,
        "communication_score": 0.70 if (seeker["lor_available"] or "").lower() == "yes" else 0.62,
        "rural_urban": seeker["rural_urban"] or "",
        "first_generation": "Yes" if (seeker["college_type"] or "").lower() in {"government college", "state university"} else "No",
        "previous_internship": "No" if first_time else "Yes",
        "income_group": income_to_group(seeker["income_bracket"]),
        "aspirational_district": seeker["aspirational_district"] or "",
        "candidate_category": seeker["caste_category"] or "",
    }


def compute_research_match(seeker, internship, student_preference_rank=1):
    tfidf_similarity, matched_skills = skill_similarity_tfidf(seeker["skills"], internship["required_skills"])
    candidate_profile_text = " ".join(
        filter(
            None,
            [
                seeker["skills"],
                seeker["branch"],
                seeker["sector_interest"],
                seeker["experience_level"],
                seeker["preferred_location"],
                seeker["preferred_mode"],
            ],
        )
    )
    internship_profile_text = " ".join(
        filter(
            None,
            [
                internship["role_title"],
                internship["required_skills"],
                internship["sector"],
                internship["location"],
                internship["mode"],
            ],
        )
    )
    semantic_similarity = embedding_similarity(candidate_profile_text, internship_profile_text)
    semantic_similarity = tfidf_similarity if semantic_similarity is None else semantic_similarity

    feature_row = build_research_feature_row(
        seeker,
        internship,
        tfidf_similarity,
        semantic_similarity,
        matched_skills,
        student_preference_rank,
    )
    enriched = add_rule_predictions(feature_row)
    model_payload = load_prediction_model(SUCCESS_MODEL_PATH) or get_completion_model_payload()
    if model_payload:
        try:
            enriched["ml_completion_probability"] = round(predict_probability(model_payload, enriched), 6)
            enriched["selected_model"] = model_payload.get("model_name", "Saved ML model")
        except Exception:
            enriched["ml_completion_probability"] = enriched["success_probability_rule"]
            enriched["selected_model"] = "Rule fallback"
    else:
        enriched["ml_completion_probability"] = enriched["success_probability_rule"]
        enriched["selected_model"] = "Rule fallback"
    opportunity_model = load_prediction_model(OPPORTUNITY_GAP_MODEL_PATH)
    if opportunity_model:
        try:
            enriched["opportunity_gap_score"] = round(predict_probability(opportunity_model, enriched), 6)
            enriched["opportunity_gap_model"] = opportunity_model.get("model_name", "Saved ML model")
        except Exception:
            enriched["opportunity_gap_model"] = "Rule fallback"
    else:
        enriched["opportunity_gap_model"] = "Rule fallback"
    acceptance_model = load_prediction_model(OFFER_ACCEPTANCE_MODEL_PATH)
    if acceptance_model:
        try:
            enriched["offer_acceptance_probability_rule"] = round(predict_probability(acceptance_model, enriched), 6)
            enriched["offer_acceptance_model"] = acceptance_model.get("model_name", "Saved ML model")
        except Exception:
            enriched["offer_acceptance_model"] = "Rule fallback"
    else:
        enriched["offer_acceptance_model"] = "Rule fallback"
    enriched["policy_priority_score"] = policy_priority_score(enriched)
    enriched["ai_rank_score"] = round(
        (
            0.34 * enriched["ml_completion_probability"]
            + 0.22 * enriched["offer_acceptance_probability_rule"]
            + 0.18 * enriched["semantic_similarity"]
            + 0.14 * enriched["skill_similarity"]
            + 0.12 * enriched["policy_priority_score"]
        ),
        6,
    )
    enriched["matched_skills"] = matched_skills
    enriched["explanations"] = local_explanation({
        **enriched,
        "success_probability": enriched["ml_completion_probability"],
        "offer_acceptance_probability": enriched["offer_acceptance_probability_rule"],
    })
    return enriched


def read_csv_rows(path):
    if not path.exists():
        return []
    with open(path, newline="", encoding="utf-8-sig") as handle:
        return list(csv.DictReader(handle))


def read_csv_one(path):
    rows = read_csv_rows(path)
    return rows[0] if rows else {}


def load_research_snapshot():
    return {
        "summary": read_csv_one(RESEARCH_PIPELINE / "summary.csv"),
        "model_comparison": read_csv_rows(RESEARCH_PIPELINE / "model_comparison.csv"),
        "feature_importance": read_csv_rows(RESEARCH_PIPELINE / "global_feature_importance.csv")[:8],
    }


def candidate_is_eligible(seeker):
    reasons = []
    age = safe_float(seeker["age"], 0)
    if age < 21 or age > 24:
        reasons.append("Age is outside the PM Internship Scheme range.")
    if (seeker["employed_fulltime"] or "").lower() == "yes":
        reasons.append("Full-time employed candidates are not eligible.")
    return len(reasons) == 0, reasons


def compute_location_score(candidate_location, internship_location):
    candidate = (candidate_location or "").strip().lower()
    internship = (internship_location or "").strip().lower()
    if not candidate or not internship:
        return 3, "Location preference not available, so a neutral score is used."
    if candidate == internship:
        return 8, "Preferred location matched exactly."
    candidate_parts = {part.strip() for part in re.split(r"[,/-]+", candidate) if part.strip()}
    internship_parts = {part.strip() for part in re.split(r"[,/-]+", internship) if part.strip()}
    if candidate_parts & internship_parts:
        return 6, "Preferred location partially matched at city/state level."
    return 3, "Location does not match exactly, but candidate remains eligible."


_SCORE_CACHE = {}
_SCORE_CACHE_MAX = 20000


def _row_key(row):
    return tuple(sorted((k, row[k]) for k in row.keys())) if hasattr(row, "keys") else tuple(row)


def score_pair(seeker, internship, student_preference_rank=1):
    """Final 0-100 score, reasons, breakdown and the research match (model outputs) for one pair.

    The models are deterministic, so results are cached by the exact profile/internship values
    (any profile or internship change gives a new key). One uncached pair costs ~50 ms.
    """
    key = (_row_key(seeker), _row_key(internship), int(student_preference_rank or 1))
    hit = _SCORE_CACHE.get(key)
    if hit is None:
        hit = _score_pair_uncached(seeker, internship, student_preference_rank)
        if len(_SCORE_CACHE) >= _SCORE_CACHE_MAX:
            _SCORE_CACHE.clear()
        _SCORE_CACHE[key] = hit
    return copy.deepcopy(hit)


def _score_pair_uncached(seeker, internship, student_preference_rank=1):
    score = 0.0
    reasons = []
    breakdown = {}

    research = compute_research_match(seeker, internship, student_preference_rank)
    matched_skills = research["matched_skills"]
    overlap_bonus = len(matched_skills) / max(len(expand_skill_set(internship["required_skills"])), 1)
    similarity = min(
        (0.25 * research["skill_similarity"])
        + (0.35 * research["semantic_similarity"])
        + (0.20 * research["ml_completion_probability"])
        + (0.10 * research["offer_acceptance_probability_rule"])
        + (0.10 * research["policy_priority_score"]),
        1.0,
    )
    skill_score = round(similarity * 40, 2)
    score += skill_score
    breakdown["Skill Fit"] = f"{skill_score}/40"
    breakdown["Skill Graph Similarity"] = f"{round(research['skill_similarity'] * 100, 1)}%"
    breakdown["Embedding Similarity"] = f"{round(research['semantic_similarity'] * 100, 1)}%"
    breakdown["Knowledge Overlap"] = f"{round(overlap_bonus * 100, 1)}%"
    breakdown["ML Success Probability"] = f"{round(research['ml_completion_probability'] * 100, 1)}%"
    breakdown["Offer Acceptance Probability"] = f"{round(research['offer_acceptance_probability_rule'] * 100, 1)}%"
    breakdown["Opportunity Gap Score"] = f"{round(research['opportunity_gap_score'] * 100, 1)}%"
    breakdown["Policy Priority"] = f"{round(research['policy_priority_score'] * 100, 1)}%"
    breakdown["Student Preference Rank"] = f"#{max(int(student_preference_rank or 1), 1)}"
    if matched_skills:
        reasons.append(f"Matched or related skills found: {', '.join(matched_skills[:6])}")
    else:
        reasons.append("Few direct skill overlaps, relying on academic and preference fit.")
    reasons.extend(research["explanations"])

    seeker_gpa = safe_float(seeker["gpa"], 0)
    min_gpa = safe_float(internship["min_gpa"], 0)
    gpa_score = 15 if seeker_gpa >= min_gpa else 5
    breakdown["GPA Fit"] = f"{gpa_score}/15"
    score += gpa_score
    reasons.append("Meets GPA requirement." if seeker_gpa >= min_gpa else "Below preferred GPA, but still considered.")

    avg_marks = (safe_float(seeker["marks10"], 0) + safe_float(seeker["marks12"], 0)) / 2
    if avg_marks >= 80:
        marks_score = 8
        reasons.append("Strong 10th and 12th academic performance.")
    elif avg_marks >= 60:
        marks_score = 6
        reasons.append("Solid school-level academic record.")
    else:
        marks_score = 3
        reasons.append("Basic academic eligibility retained.")
    breakdown["Academic Strength"] = f"{marks_score}/8"
    score += marks_score

    experience_level = (seeker["experience_level"] or "").lower()
    breakdown["Experience"] = "Captured for company review only"

    mode_match = (seeker["preferred_mode"] or "").lower() == (internship["mode"] or "").lower()
    mode_score = 8 if mode_match else 3
    breakdown["Mode Preference"] = f"{mode_score}/8"
    score += mode_score
    reasons.append("Preferred internship mode matched." if mode_match else "Mode preference is flexible for this role.")

    loc_score, location_reason = compute_location_score(seeker["preferred_location"], internship["location"])
    breakdown["Location Fit"] = f"{loc_score}/8"
    score += loc_score
    reasons.append(location_reason)

    sector_match = (seeker["sector_interest"] or "").lower() == (internship["sector"] or "").lower()
    sector_score = 8 if sector_match else 3
    breakdown["Sector Interest"] = f"{sector_score}/8"
    score += sector_score
    reasons.append("Sector interest aligned with the role." if sector_match else "Sector interest is nearby but not an exact match.")

    first_time_score = 6 if (seeker["first_time_intern"] or "").lower() == "yes" else 0
    lor_score = 1 if (seeker["lor_available"] or "").lower() == "yes" else 0
    rural_score = 2 if (seeker["rural_urban"] or "").lower() == "rural" else 0
    aspirational_score = 2 if (seeker["aspirational_district"] or "").lower() == "yes" else 0
    caste_score = 2 if (seeker["caste_category"] or "").upper() in {"SC", "ST", "OBC", "EWS"} else 0

    breakdown["First-Time Candidate"] = f"+{first_time_score}/6"
    breakdown["LOR Bonus"] = f"+{lor_score}/1"
    breakdown["Rural Inclusion"] = f"+{rural_score}/2"
    breakdown["Aspirational District"] = f"+{aspirational_score}/2"
    breakdown["Social Inclusion"] = f"+{caste_score}/2"
    score += first_time_score + lor_score + rural_score + aspirational_score + caste_score

    if first_time_score:
        reasons.append("First-time internship priority applied as per scheme preference.")
    if lor_score:
        reasons.append("LOR adds extra confidence to the application profile.")
    if rural_score:
        reasons.append("Rural representation bonus applied.")
    if aspirational_score:
        reasons.append("Aspirational district inclusion bonus applied.")
    if caste_score:
        reasons.append("Social category inclusion bonus applied.")

    final_score = min(round(score, 2), 100.0)
    breakdown["Final Score"] = f"{final_score}/100"
    return final_score, reasons, breakdown, research


def get_ranked_candidates(cur, internship_id):
    cur.execute("SELECT * FROM internships WHERE id=?", (internship_id,))
    internship = cur.fetchone()
    if not internship:
        return None, []

    cur.execute(
        """
        SELECT a.id AS application_id, a.status AS application_status, a.match_score AS stored_score,
               a.interview_status, a.company_verification, a.student_preference_rank, s.*
        FROM applications a
        JOIN seeker_profiles s ON a.seeker_user_id = s.user_id
        WHERE a.internship_id = ? AND a.status = 'pending'
        """,
        (internship_id,),
    )
    seekers = cur.fetchall()
    ranked = []
    for seeker in seekers:
        eligible, eligibility_notes = candidate_is_eligible(seeker)
        if not eligible:
            continue
        preference_rank = seeker["student_preference_rank"] or 1
        score, reasons, breakdown, research = score_pair(seeker, internship, preference_rank)
        student_preference_weight = 1 / max(int(preference_rank), 1)
        ranked.append({
            "application_id": seeker["application_id"],
            "user_id": seeker["user_id"],
            "name": seeker["name"],
            "phone": seeker["phone"],
            "skills": seeker["skills"],
            "score": score,
            "skill_similarity": research["skill_similarity"],
            "semantic_similarity": research["semantic_similarity"],
            "success_probability": research["ml_completion_probability"],
            "offer_acceptance_probability": research["offer_acceptance_probability_rule"],
            "opportunity_gap_score": research["opportunity_gap_score"],
            "policy_priority_score": research["policy_priority_score"],
            "ai_rank_score": research["ai_rank_score"],
            "student_preference_rank": preference_rank,
            "student_preference_weight": student_preference_weight,
            "reasons": reasons,
            "breakdown": breakdown,
            "eligibility_notes": eligibility_notes,
        })
    ranked.sort(
        key=lambda item: (
            item["ai_rank_score"],
            item["score"],
            item["student_preference_weight"],
            item["policy_priority_score"],
        ),
        reverse=True,
    )
    return internship, ranked


def normalize_student_preferences(cur, seeker_user_id):
    cur.execute(
        """
        SELECT id, student_preference_rank, created_at
        FROM applications
        WHERE seeker_user_id=?
        ORDER BY COALESCE(student_preference_rank, 999), datetime(COALESCE(created_at, updated_at)), id
        """,
        (seeker_user_id,),
    )
    for index, row in enumerate(cur.fetchall(), start=1):
        if row["student_preference_rank"] != index:
            cur.execute("UPDATE applications SET student_preference_rank=? WHERE id=?", (index, row["id"]))


def refresh_application_scoring(cur, application_id):
    cur.execute(
        """
        SELECT a.id, a.student_preference_rank, s.*, i.id AS internship_id
        FROM applications a
        JOIN seeker_profiles s ON a.seeker_user_id = s.user_id
        JOIN internships i ON a.internship_id = i.id
        WHERE a.id=?
        """,
        (application_id,),
    )
    joined = cur.fetchone()
    if not joined:
        return
    cur.execute("SELECT * FROM internships WHERE id=?", (joined["internship_id"],))
    internship = cur.fetchone()
    preference_rank = joined["student_preference_rank"] or 1
    score, reasons, breakdown, research = score_pair(joined, internship, preference_rank)
    cur.execute(
        """
        UPDATE applications
        SET match_score=?, match_reason=?, skill_similarity=?, semantic_similarity=?,
            success_probability=?, offer_acceptance_probability=?, opportunity_gap_score=?,
            policy_priority_score=?, ai_rank_score=?, explanation=?, score_breakdown=?,
            updated_at=?
        WHERE id=?
        """,
        (
            score,
            "; ".join(reasons[:4]),
            research["skill_similarity"],
            research["semantic_similarity"],
            research["ml_completion_probability"],
            research["offer_acceptance_probability_rule"],
            research["opportunity_gap_score"],
            research["policy_priority_score"],
            research["ai_rank_score"],
            json.dumps(research["explanations"]),
            json.dumps(breakdown),
            now_text(),
            application_id,
        ),
    )


def allocate_candidate(cur, internship_id, seeker_user_id, admin_note="", allocation_batch=None):
    cur.execute("SELECT seats FROM internships WHERE id=?", (internship_id,))
    internship = cur.fetchone()
    if not internship:
        return False, "Internship not found."
    if internship["seats"] <= 0:
        return False, "No seats available."
    cur.execute("SELECT status, student_preference_rank FROM applications WHERE internship_id=? AND seeker_user_id=?", (internship_id, seeker_user_id))
    application = cur.fetchone()
    if not application or application["status"] != "pending":
        return False, "Candidate is no longer pending for this internship."
    cur.execute("SELECT * FROM seeker_profiles WHERE user_id=?", (seeker_user_id,))
    seeker = cur.fetchone()
    if not seeker:
        return False, "Candidate profile not found."
    eligible, notes = candidate_is_eligible(seeker)
    if not eligible:
        return False, " ".join(notes)
    cur.execute("SELECT * FROM internships WHERE id=?", (internship_id,))
    full_internship = cur.fetchone()
    preference_rank = application["student_preference_rank"] if "student_preference_rank" in application.keys() else 1
    score, reasons, breakdown, research = score_pair(seeker, full_internship, preference_rank)

    timestamp = now_text()
    cur.execute(
        """
        UPDATE applications
        SET status='allocated', interview_status='not_scheduled', company_verification='pending',
            admin_decision_note=?, allocation_batch=?, updated_at=?,
            match_score=?, match_reason=?, skill_similarity=?, semantic_similarity=?,
            success_probability=?, offer_acceptance_probability=?, opportunity_gap_score=?,
            policy_priority_score=?, ai_rank_score=?, explanation=?, score_breakdown=?
        WHERE internship_id=? AND seeker_user_id=?
        """,
        (
            admin_note,
            allocation_batch,
            timestamp,
            score,
            "; ".join(reasons[:4]),
            research["skill_similarity"],
            research["semantic_similarity"],
            research["ml_completion_probability"],
            research["offer_acceptance_probability_rule"],
            research["opportunity_gap_score"],
            research["policy_priority_score"],
            research["ai_rank_score"],
            json.dumps(research["explanations"]),
            json.dumps(breakdown),
            internship_id,
            seeker_user_id,
        ),
    )
    cur.execute("UPDATE internships SET seats = seats - 1, status = 'active' WHERE id=? AND seats > 0", (internship_id,))
    return True, "Candidate allocated."


def build_gale_shapley_pool(cur, internship_filter=None):
    query = """
        SELECT a.id AS application_id, a.student_preference_rank, s.*, i.id AS target_internship_id
        FROM applications a
        JOIN seeker_profiles s ON a.seeker_user_id = s.user_id
        JOIN internships i ON a.internship_id = i.id
        WHERE a.status='pending'
          AND i.seats > 0
          AND i.status IN ('active','reapproval')
    """
    params = []
    if internship_filter is not None:
        query += " AND i.id=?"
        params.append(internship_filter)
    cur.execute(query, tuple(params))

    rows = []
    for seeker in cur.fetchall():
        cur.execute("SELECT * FROM internships WHERE id=?", (seeker["target_internship_id"],))
        internship = cur.fetchone()
        eligible, _ = candidate_is_eligible(seeker)
        if not eligible:
            continue
        preference_rank = seeker["student_preference_rank"] or 999
        score, reasons, breakdown, research = score_pair(seeker, internship, preference_rank)
        rows.append({
            "student_id": str(seeker["user_id"]),
            "internship_id": str(internship["id"]),
            "seeker_user_id": seeker["user_id"],
            "student_preference_rank": int(preference_rank),
            "ai_rank_score": research["ai_rank_score"],
            "match_score": score,
            "policy_priority_score": research["policy_priority_score"],
            "skill_similarity": research["skill_similarity"],
            "previous_internship": "No" if (seeker["first_time_intern"] or "").lower() == "yes" else "Yes",
            "rural_urban": seeker["rural_urban"] or "",
            "aspirational_district": seeker["aspirational_district"] or "",
            "income_group": income_to_group(seeker["income_bracket"]),
            "candidate_category": seeker["caste_category"] or "",
            "opportunity_gap_score": research["opportunity_gap_score"],
            "reasons": reasons,
            "breakdown": breakdown,
        })
    return rows


def gale_shapley_matches_for_pending(cur, internship_filter=None):
    rows = build_gale_shapley_pool(cur, internship_filter=internship_filter)
    if not rows:
        return [], []

    capacities = {}
    for row in rows:
        internship_id = row["internship_id"]
        if internship_id not in capacities:
            cur.execute("SELECT seats FROM internships WHERE id=?", (int(internship_id),))
            capacities[internship_id] = max(0, int(cur.fetchone()["seats"]))

    by_student = {}
    by_internship = {}
    row_lookup = {}
    applicant_profiles = {}
    eligibility = {}
    for row in rows:
        by_student.setdefault(row["student_id"], []).append(row)
        by_internship.setdefault(row["internship_id"], []).append(row)
        row_lookup[(row["student_id"], row["internship_id"])] = row
        applicant_profiles[(row["student_id"], row["internship_id"])] = row
        eligibility[(row["student_id"], row["internship_id"])] = row["skill_similarity"] >= 0.05

    student_preferences = {
        student: [
            row["internship_id"]
            for row in sorted(
                items,
                key=lambda item: (
                    item["student_preference_rank"],
                    -item["ai_rank_score"],
                    -item["match_score"],
                ),
            )
        ]
        for student, items in by_student.items()
    }
    company_preferences = {
        internship: [
            row["student_id"]
            for row in sorted(
                items,
                key=lambda item: (
                    item["ai_rank_score"],
                    item["match_score"],
                    item["policy_priority_score"],
                    item["skill_similarity"],
                ),
                reverse=True,
            )
        ]
        for internship, items in by_internship.items()
    }

    matches = modified_gale_shapley(
        student_preferences,
        company_preferences,
        capacities,
        eligibility,
        applicant_profiles=applicant_profiles,
    )
    matched_rows = [row_lookup[(student, internship)] for student, internship in matches.items()]
    matched_rows.sort(key=lambda item: (int(item["internship_id"]), item["student_preference_rank"]))
    return matched_rows, []


def bulk_allocate_for_internship(cur, internship_id=None, allocation_batch=None):
    matched_rows, skipped = gale_shapley_matches_for_pending(cur, internship_filter=internship_id)
    allocated_count = 0
    for row in matched_rows:
        success, message = allocate_candidate(
            cur,
            int(row["internship_id"]),
            row["seeker_user_id"],
            admin_note="Provisionally allocated using Modified Gale-Shapley with student preference and AI company ranking.",
            allocation_batch=allocation_batch,
        )
        if success:
            allocated_count += 1
        else:
            skipped.append(f'{row["student_id"]}: {message}')
    return allocated_count, skipped
