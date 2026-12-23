def local_explanation(row: dict) -> list[str]:
    reasons = []
    if float(row.get("skill_similarity", 0)) >= 0.70:
        reasons.append("Strong skill and role-description similarity.")
    if float(row.get("success_probability", 0)) >= 0.70:
        reasons.append("High predicted internship completion probability.")
    if float(row.get("offer_acceptance_probability", 0)) >= 0.70:
        reasons.append("High predicted offer acceptance probability.")
    if float(row.get("opportunity_gap_score", 0)) >= 0.50:
        reasons.append("Candidate has measurable opportunity-gap priority.")
    if not reasons:
        reasons.append("Candidate is eligible and ranked through combined compatibility and preference signals.")
    return reasons
