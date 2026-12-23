from dataclasses import dataclass

from .feature_engineering import to_float


@dataclass(frozen=True)
class PolicyConfig:
    first_time_quota: float = 0.30
    rural_quota: float = 0.25
    aspirational_quota: float = 0.10
    low_income_quota: float = 0.10
    social_category_quota: float = 0.08
    min_skill_similarity: float = 0.10


DEFAULT_POLICY = PolicyConfig()


def is_first_time(row: dict) -> bool:
    return str(row.get("previous_internship", "")).lower() == "no"


def is_rural(row: dict) -> bool:
    return str(row.get("rural_urban", "")).lower() == "rural"


def is_aspirational(row: dict) -> bool:
    return str(row.get("aspirational_district", "")).lower() == "yes"


def is_low_income(row: dict) -> bool:
    return str(row.get("income_group", "")).lower() in {"low", "ews"}


def is_social_category(row: dict) -> bool:
    return str(row.get("candidate_category", row.get("category", ""))).upper() in {"SC", "ST", "OBC", "EWS"}


def is_eligible(row: dict, policy: PolicyConfig = DEFAULT_POLICY) -> bool:
    return to_float(row.get("skill_similarity")) >= policy.min_skill_similarity


def quota_targets(total_capacity: int, policy: PolicyConfig = DEFAULT_POLICY) -> dict[str, int]:
    return {
        "first_time": round(total_capacity * policy.first_time_quota),
        "rural": round(total_capacity * policy.rural_quota),
        "aspirational": round(total_capacity * policy.aspirational_quota),
        "low_income": round(total_capacity * policy.low_income_quota),
        "social_category": round(total_capacity * policy.social_category_quota),
    }


def quota_counts(allocations: list[dict]) -> dict[str, int]:
    return {
        "first_time": sum(1 for row in allocations if is_first_time(row)),
        "rural": sum(1 for row in allocations if is_rural(row)),
        "aspirational": sum(1 for row in allocations if is_aspirational(row)),
        "low_income": sum(1 for row in allocations if is_low_income(row)),
        "social_category": sum(1 for row in allocations if is_social_category(row)),
    }


def unmet_quota_bonus(row: dict, current_allocations: list[dict], total_capacity: int, policy: PolicyConfig = DEFAULT_POLICY) -> float:
    targets = quota_targets(total_capacity, policy)
    counts = quota_counts(current_allocations)
    bonus = 0.0
    if is_first_time(row) and counts["first_time"] < targets["first_time"]:
        bonus += 0.12
    if is_rural(row) and counts["rural"] < targets["rural"]:
        bonus += 0.10
    if is_aspirational(row) and counts["aspirational"] < targets["aspirational"]:
        bonus += 0.08
    if is_low_income(row) and counts["low_income"] < targets["low_income"]:
        bonus += 0.06
    if is_social_category(row) and counts["social_category"] < targets["social_category"]:
        bonus += 0.04
    return bonus
