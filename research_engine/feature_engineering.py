import math


NUMERIC_FEATURES = [
    "skill_similarity",
    "semantic_similarity",
    "location_fit",
    "mode_fit",
    "sector_fit",
    "stipend_fit",
    "student_preference_fit",
    "cgpa",
    "project_count",
    "communication_score",
    "opportunity_gap_score",
    "ml_completion_probability",
    "offer_acceptance_probability_rule",
]

SUCCESS_MODEL_FEATURES = [
    "skill_similarity",
    "semantic_similarity",
    "location_fit",
    "mode_fit",
    "sector_fit",
    "stipend_fit",
    "student_preference_fit",
    "cgpa",
    "project_count",
    "communication_score",
    "opportunity_gap_score",
]


def clamp(value: float, low: float = 0.0, high: float = 1.0) -> float:
    return max(low, min(high, value))


def to_float(value, default: float = 0.0) -> float:
    try:
        if value is None or value == "":
            return default
        return float(value)
    except (TypeError, ValueError):
        return default


def sigmoid(value: float) -> float:
    return 1.0 / (1.0 + math.exp(-value))


def add_rule_predictions(row: dict) -> dict:
    enriched = dict(row)
    skill = to_float(row.get("skill_similarity"))
    semantic = to_float(row.get("semantic_similarity"))
    cgpa = to_float(row.get("cgpa"), 7.0) / 10
    projects = clamp(to_float(row.get("project_count"), 1.0) / 4)
    communication = to_float(row.get("communication_score"), 0.65)
    location = to_float(row.get("location_fit"), 0.5)
    mode = to_float(row.get("mode_fit"), 0.5)
    sector = to_float(row.get("sector_fit"), 0.5)
    stipend = to_float(row.get("stipend_fit"), 0.5)
    pref_rank = to_float(row.get("student_preference_rank"), 5.0)
    rank_fit = clamp(1.0 - ((pref_rank - 1.0) / 10.0))

    rural = 1.0 if str(row.get("rural_urban", "")).lower() == "rural" else 0.0
    first_gen = 1.0 if str(row.get("first_generation", "")).lower() == "yes" else 0.0
    no_prior = 1.0 if str(row.get("previous_internship", "")).lower() in {"no", "0", ""} else 0.0
    low_income = 1.0 if str(row.get("income_group", "")).lower() in {"low", "ews"} else 0.0
    aspirational = 1.0 if str(row.get("aspirational_district", "")).lower() == "yes" else 0.0

    opportunity_gap = clamp(0.25 * rural + 0.20 * first_gen + 0.20 * no_prior + 0.20 * low_income + 0.15 * aspirational)
    success_rule = clamp(0.30 * semantic + 0.22 * skill + 0.20 * cgpa + 0.14 * projects + 0.14 * communication)
    acceptance_rule = clamp(0.28 * location + 0.22 * mode + 0.20 * sector + 0.15 * stipend + 0.15 * rank_fit)

    if "opportunity_gap_score" not in enriched:
        enriched["opportunity_gap_score"] = round(opportunity_gap, 6)
    enriched["student_preference_fit"] = round(rank_fit, 6)
    enriched["success_probability_rule"] = round(success_rule, 6)
    if "offer_acceptance_probability_rule" not in enriched:
        enriched["offer_acceptance_probability_rule"] = round(acceptance_rule, 6)
    return enriched


def feature_vector(row: dict) -> list[float]:
    enriched = add_rule_predictions(row)
    return [to_float(enriched.get(feature)) for feature in NUMERIC_FEATURES]
