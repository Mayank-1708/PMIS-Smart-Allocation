from .feature_engineering import to_float


def policy_priority_score(row: dict) -> float:
    first_time = 1.0 if str(row.get("previous_internship", "")).lower() == "no" else 0.0
    rural = 1.0 if str(row.get("rural_urban", "")).lower() == "rural" else 0.0
    aspirational = 1.0 if str(row.get("aspirational_district", "")).lower() == "yes" else 0.0
    gap = to_float(row.get("opportunity_gap_score"))
    return round(0.35 * first_time + 0.25 * rural + 0.20 * aspirational + 0.20 * gap, 6)
