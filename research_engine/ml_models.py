"""Runs the saved models (research_outputs/pipeline/models) on one student/internship pair."""
from dataclasses import dataclass

from .feature_engineering import SUCCESS_MODEL_FEATURES, feature_vector, to_float


@dataclass
class ModelResult:
    """Test scores stored inside each saved model file (needed to load it)."""
    name: str
    accuracy: float
    precision: float
    recall: float
    f1: float
    roc_auc: float = 0.0
    cv_f1_mean: float = 0.0
    cv_f1_std: float = 0.0
    train_time_sec: float = 0.0
    inference_time_ms: float = 0.0
    tn: int = 0
    fp: int = 0
    fn: int = 0
    tp: int = 0


def encoded_target_features(row: dict, feature_names: list[str]) -> list[float]:
    values = []
    for name in feature_names:
        value = str(row.get(name, ""))
        lower = value.lower()
        if lower in {"yes", "rural", "low", "ews", "no"}:
            if name == "previous_internship":
                values.append(1.0 if lower == "no" else 0.0)
            else:
                values.append(1.0 if lower in {"yes", "rural", "low", "ews"} else 0.0)
        elif lower in {"urban", "middle", "high"}:
            values.append(0.0)
        elif lower in {"sc", "st", "obc", "ews"}:
            values.append(1.0)
        elif lower == "general":
            values.append(0.0)
        else:
            values.append(to_float(row.get(name)))
    return values


TARGET_CONFIGS = {
    "internship_success": {
        "label": "completed_label",
        "features": SUCCESS_MODEL_FEATURES,
        "vectorizer": None,
    },
    "opportunity_gap": {
        "label": "opportunity_gap_label",
        "features": [
            "rural_urban",
            "first_generation",
            "previous_internship",
            "income_group",
            "aspirational_district",
            "candidate_category",
        ],
        "vectorizer": None,
    },
    "offer_acceptance": {
        "label": "accepted_label",
        "features": [
            "location_fit",
            "mode_fit",
            "sector_fit",
            "stipend_fit",
            "student_preference_fit",
            "semantic_similarity",
            "skill_similarity",
        ],
        "vectorizer": None,
    },
}


def vector_for_target(row: dict, target_name: str) -> list[float]:
    config = TARGET_CONFIGS[target_name]
    if config["vectorizer"]:
        return config["vectorizer"](row)
    return encoded_target_features(row, config["features"])


def predict_probability(payload: dict, row: dict) -> float:
    model = payload["model"]
    target_name = payload.get("target_name")
    x = [vector_for_target(row, target_name)] if target_name in TARGET_CONFIGS else [feature_vector(row)]
    if hasattr(model, "predict_proba"):
        return float(model.predict_proba(x)[0][1])
    return float(model.predict(x)[0])
