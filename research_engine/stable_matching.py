from collections import defaultdict, deque

from .policy_engine import DEFAULT_POLICY, PolicyConfig, is_eligible, quota_targets, quota_counts, unmet_quota_bonus


def _capacity_left(company_id: str, matches: dict[str, list[str]], capacities: dict[str, int]) -> int:
    return capacities.get(company_id, 0) - len(matches.get(company_id, []))


def _candidate_priority(
    company: str,
    student: str,
    company_rank: dict[str, dict[str, int]],
    applicant_profiles: dict[tuple[str, str], dict],
    current_allocations: list[dict],
    total_capacity: int,
    policy: PolicyConfig,
) -> tuple[float, int]:
    """Higher score means stronger company-side priority."""
    base_rank = company_rank.get(company, {}).get(student, 10**9)
    row = applicant_profiles.get((student, company), {})
    policy_boost = unmet_quota_bonus(row, current_allocations, total_capacity, policy) if row else 0.0
    return policy_boost, -base_rank


def _allocations_from_matches(
    company_matches: dict[str, list[str]],
    applicant_profiles: dict[tuple[str, str], dict],
) -> list[dict]:
    rows = []
    for company, students in company_matches.items():
        for student in students:
            row = applicant_profiles.get((student, company))
            if row:
                rows.append(row)
    return rows


def modified_gale_shapley(
    student_preferences: dict[str, list[str]],
    company_preferences: dict[str, list[str]],
    capacities: dict[str, int],
    eligibility: dict[tuple[str, str], bool] | None = None,
    applicant_profiles: dict[tuple[str, str], dict] | None = None,
    policy: PolicyConfig = DEFAULT_POLICY,
) -> dict[str, str]:
    """Many-to-one stable matching with capacity, eligibility, and policy quotas.

    Students propose according to their saved preference list. Companies keep
    their strongest provisional candidates by AI/LTR order, with an in-loop
    policy boost while quota targets are unmet. If no eligible quota candidate
    exists for a seat, the seat is de-reserved automatically and filled by the
    next eligible candidate.
    """
    eligibility = eligibility or {}
    applicant_profiles = applicant_profiles or {}
    total_capacity = sum(max(0, value) for value in capacities.values())
    company_rank = {
        company: {student: rank for rank, student in enumerate(pref)}
        for company, pref in company_preferences.items()
    }
    next_choice = defaultdict(int)
    free_students = deque(student_preferences.keys())
    company_matches = defaultdict(list)
    final_match: dict[str, str] = {}

    while free_students:
        student = free_students.popleft()
        prefs = student_preferences.get(student, [])
        if next_choice[student] >= len(prefs):
            continue
        company = prefs[next_choice[student]]
        next_choice[student] += 1

        profile = applicant_profiles.get((student, company))
        eligible_by_policy = is_eligible(profile, policy) if profile else True
        if (eligibility and not eligibility.get((student, company), False)) or not eligible_by_policy:
            free_students.append(student)
            continue

        if _capacity_left(company, company_matches, capacities) > 0:
            company_matches[company].append(student)
            final_match[student] = company
            continue

        current = company_matches[company]
        current_allocations = _allocations_from_matches(company_matches, applicant_profiles)
        weakest = min(
            current,
            key=lambda s: _candidate_priority(
                company,
                s,
                company_rank,
                applicant_profiles,
                current_allocations,
                total_capacity,
                policy,
            ),
        )
        challenger_priority = _candidate_priority(
            company,
            student,
            company_rank,
            applicant_profiles,
            current_allocations,
            total_capacity,
            policy,
        )
        weakest_priority = _candidate_priority(
            company,
            weakest,
            company_rank,
            applicant_profiles,
            current_allocations,
            total_capacity,
            policy,
        )
        if challenger_priority > weakest_priority:
            current.remove(weakest)
            final_match.pop(weakest, None)
            free_students.append(weakest)
            current.append(student)
            final_match[student] = company
        else:
            free_students.append(student)

    return final_match
