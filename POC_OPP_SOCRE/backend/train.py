from __future__ import annotations

from pathlib import Path
import argparse
import math
import re

import joblib
import numpy as np
import pandas as pd
from sklearn.impute import SimpleImputer
from sklearn.metrics import accuracy_score, roc_auc_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_DATASET_PATH = BASE_DIR / "kaggle_raw.csv"
MODEL_PATH = BASE_DIR / "model.pkl"
SCALER_PATH = BASE_DIR / "scaler.pkl"

BASE_COLUMNS = [
    "deal_value",
    "stage",
    "engagement_score",
    "days_in_pipeline",
    "num_interactions",
    "decision_maker_involved",
]

OPTIONAL_COLUMNS = [
    "account_revenue",
    "account_employees",
    "account_year_established",
    "product_sales_price",
    "account_sector_code",
    "product_series_code",
    "regional_office_code",
    "account_has_subsidiary",
]

MODEL_FEATURE_COLUMNS = BASE_COLUMNS + OPTIONAL_COLUMNS

TARGET_CANDIDATES = [
    "won",
    "win",
    "win_flag",
    "win_status",
    "converted",
    "Converted",
    "is_won",
    "close_won",
    "closed_won",
    "closed_won_flag",
    "outcome",
    "opportunity_outcome",
    "deal_outcome",
    "deal_stage",
    "status",
    "result",
    "stage_result",
    "target",
]


def _normalize_column_name(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", str(name).strip().lower()).strip("_")


def _first_existing_column(df: pd.DataFrame, candidates: list[str]) -> str | None:
    normalized = {_normalize_column_name(column): column for column in df.columns}
    for candidate in candidates:
        key = _normalize_column_name(candidate)
        if key in normalized:
            return normalized[key]
    return None


def _safe_numeric(series: pd.Series, default: float = 0.0) -> pd.Series:
    return pd.to_numeric(series, errors="coerce").fillna(default)


def _clip(series: pd.Series, lower: float, upper: float) -> pd.Series:
    return series.clip(lower=lower, upper=upper)


def _build_numeric_feature(df: pd.DataFrame, candidates: list[str], default: float = np.nan) -> pd.Series:
    column = _first_existing_column(df, candidates)
    if not column:
        return pd.Series(default, index=df.index, dtype="float64")

    values = pd.to_numeric(df[column], errors="coerce")
    return values.astype("float64")


def _build_category_code(df: pd.DataFrame, candidates: list[str]) -> pd.Series:
    column = _first_existing_column(df, candidates)
    if not column:
        return pd.Series(np.nan, index=df.index, dtype="float64")

    series = df[column].astype("string").str.strip().str.lower()
    series = series.replace({"": pd.NA, "nan": pd.NA, "none": pd.NA})
    codes, _ = pd.factorize(series, sort=True)
    result = pd.Series(codes.astype("float64"), index=df.index)
    return result.where(result >= 0, np.nan)


def _build_binary_feature(df: pd.DataFrame, candidates: list[str]) -> pd.Series:
    column = _first_existing_column(df, candidates)
    if not column:
        return pd.Series(np.nan, index=df.index, dtype="float64")

    series = df[column]
    if series.dtype.kind in {"i", "u", "f"}:
        return _clip(_safe_numeric(series, default=np.nan).round().astype(float), 0, 1)

    normalized = series.astype("string").str.strip().str.lower()
    truthy = {"1", "true", "yes", "y", "present", "has", "subsidiary", "subsidiary_of"}
    falsey = {"0", "false", "no", "n", "none", "nan", ""}
    result = pd.Series(np.nan, index=df.index, dtype="float64")
    result.loc[normalized.isin(truthy)] = 1.0
    result.loc[normalized.isin(falsey)] = 0.0
    result.loc[series.notna() & result.isna()] = 1.0
    return result


def _build_optional_code_feature(
    df: pd.DataFrame,
    raw_candidates: list[str],
    coded_candidates: list[str],
) -> pd.Series:
    coded_column = _first_existing_column(df, coded_candidates)
    if coded_column:
        return _build_numeric_feature(df, [coded_column])

    return _build_category_code(df, raw_candidates)


def _build_stage(df: pd.DataFrame) -> pd.Series:
    stage_column = _first_existing_column(
        df,
        ["stage", "sales_stage", "opportunity_stage", "pipeline_stage", "deal_stage"],
    )
    if not stage_column:
        return pd.Series(1, index=df.index, dtype=int)

    value = df[stage_column]
    if value.dtype.kind in {"i", "u", "f"}:
        stage = _safe_numeric(value, default=1).round().astype(int)
        return _clip(stage, 1, 5)

    normalized = value.astype(str).str.lower().str.strip()
    stage_map = {
        "prospecting": 1,
        "lead": 1,
        "engaging": 2,
        "qualification": 2,
        "qualified": 2,
        "proposal": 3,
        "presentation": 3,
        "negotiation": 4,
        "contract": 4,
        "closed": 5,
        "closed won": 5,
        "won": 5,
        "lost": 1,
    }
    mapped = normalized.map(stage_map).fillna(1).astype(int)
    return _clip(mapped, 1, 5)


def _build_engagement_score(df: pd.DataFrame) -> pd.Series:
    direct = _first_existing_column(
        df,
        [
            "engagement_score",
            "engagement",
            "engagement_pct",
            "interaction_score",
            "activity_score",
        ],
    )
    if direct:
        return _clip(_safe_numeric(df[direct], default=50), 0, 100)

    activity_columns = []
    for candidate in ["emails_opened", "calls", "meetings", "activities", "touches", "last_activity"]:
        column = _first_existing_column(df, [candidate])
        if column:
            activity_columns.append(_safe_numeric(df[column], default=0))

    if activity_columns:
        combined = sum(activity_columns)
        return _clip(combined.rank(pct=True) * 100, 0, 100)

    return pd.Series(50.0, index=df.index)


def _build_num_interactions(df: pd.DataFrame) -> pd.Series:
    direct = _first_existing_column(
        df,
        [
            "num_interactions",
            "activity_count",
            "meetings_followups",
            "meetings",
            "touches",
            "calls",
        ],
    )
    if direct:
        return _clip(_safe_numeric(df[direct], default=0), 0, 500)

    activity_columns = []
    for candidate in ["emails_sent", "emails_opened", "calls", "meetings", "activities"]:
        column = _first_existing_column(df, [candidate])
        if column:
            activity_columns.append(_safe_numeric(df[column], default=0))

    if activity_columns:
        return _clip(sum(activity_columns), 0, 500)

    return pd.Series(0.0, index=df.index)


def _build_decision_maker_involved(df: pd.DataFrame) -> pd.Series:
    direct = _first_existing_column(
        df,
        [
            "decision_maker_involved",
            "dm_involved",
            "decision_maker",
            "has_decision_maker",
            "decision_maker_contacted",
        ],
    )
    if direct:
        series = df[direct]
        if series.dtype.kind in {"i", "u", "f"}:
            return _clip(_safe_numeric(series, default=0).round().astype(int), 0, 1)

        normalized = series.astype(str).str.lower().str.strip()
        truthy = {"1", "true", "yes", "y", "involved", "contacted", "present"}
        return normalized.isin(truthy).astype(int)

    role_column = _first_existing_column(df, ["contact_role", "contact_title", "decision_owner"])
    if role_column:
        normalized = df[role_column].astype(str).str.lower()
        truthy = normalized.str.contains("decision|director|vp|cxo|chief|owner", regex=True)
        return truthy.astype(int)

    return pd.Series(0, index=df.index, dtype=int)


def _build_days_in_pipeline(df: pd.DataFrame) -> pd.Series:
    direct = _first_existing_column(
        df,
        [
            "days_in_pipeline",
            "days_open",
            "days_since_creation",
            "age_days",
            "pipeline_age",
            "days_to_close",
        ],
    )
    if direct:
        return _clip(_safe_numeric(df[direct], default=0).round().astype(int), 0, 5000)

    start_column = _first_existing_column(
        df,
        ["created_date", "created_at", "opportunity_created_date", "engage_date"],
    )
    end_column = _first_existing_column(
        df,
        ["closed_date", "close_date", "updated_at", "last_activity_date", "engage_date"],
    )
    if start_column and end_column:
        start = pd.to_datetime(df[start_column], errors="coerce", utc=True)
        end = pd.to_datetime(df[end_column], errors="coerce", utc=True)
        delta = (end.fillna(pd.Timestamp.utcnow()) - start).dt.total_seconds() / 86400.0
        return _clip(delta.fillna(delta.median()).round().astype(int), 0, 5000)

    return pd.Series(0, index=df.index, dtype=int)


def _build_deal_value(df: pd.DataFrame) -> pd.Series:
    direct = _first_existing_column(
        df,
        [
            "deal_value",
            "expected_revenue",
            "close_value",
            "amount",
            "opportunity_value",
            "value",
            "annual_revenue",
            "pipeline_value",
        ],
    )
    if direct:
        return _clip(_safe_numeric(df[direct], default=0), 1, 1_000_000_000)

    fallback = _first_existing_column(df, ["size", "deal_size", "revenue"])
    if fallback:
        return _clip(_safe_numeric(df[fallback], default=0), 1, 1_000_000_000)

    return pd.Series(10000.0, index=df.index)


def _build_optional_features(df: pd.DataFrame) -> pd.DataFrame:
    optional = pd.DataFrame(index=df.index)
    optional["account_revenue"] = _build_numeric_feature(df, ["account_revenue"])
    optional["account_employees"] = _build_numeric_feature(df, ["account_employees"])
    optional["account_year_established"] = _build_numeric_feature(df, ["account_year_established"])
    optional["product_sales_price"] = _build_numeric_feature(df, ["product_sales_price"])
    optional["account_sector_code"] = _build_optional_code_feature(
        df,
        ["account_sector"],
        ["account_sector_code"],
    )
    optional["product_series_code"] = _build_optional_code_feature(
        df,
        ["product_series"],
        ["product_series_code"],
    )
    optional["regional_office_code"] = _build_optional_code_feature(
        df,
        ["regional_office", "team_regional_office"],
        ["regional_office_code"],
    )
    optional["account_has_subsidiary"] = _build_binary_feature(
        df,
        ["account_subsidiary_of", "account_has_subsidiary"],
    )
    return optional


def _build_target(df: pd.DataFrame) -> pd.Series:
    target_column = _first_existing_column(df, TARGET_CANDIDATES)
    if not target_column:
        raise ValueError(
            "Could not find a target column. Expected one of: " + ", ".join(TARGET_CANDIDATES)
        )

    target = df[target_column]
    if target.dtype.kind in {"i", "u", "f"}:
        return _clip(_safe_numeric(target, default=0).round().astype(int), 0, 1)

    normalized = target.astype(str).str.lower().str.strip()
    positive = {
        "1",
        "true",
        "yes",
        "won",
        "closed won",
        "converted",
        "closed",
        "success",
        "win",
        "positive",
        "approved",
    }
    negative = {
        "0",
        "false",
        "no",
        "lost",
        "closed lost",
        "open",
        "pending",
        "not converted",
        "loss",
        "negative",
        "rejected",
    }

    mapped = pd.Series(np.nan, index=df.index, dtype="float64")
    mapped.loc[normalized.isin(positive)] = 1
    mapped.loc[normalized.isin(negative)] = 0
    return mapped.fillna(0).astype(int)


def _feature_engineer(df: pd.DataFrame) -> pd.DataFrame:
    base = pd.DataFrame(index=df.index)
    base["deal_value"] = _build_deal_value(df)
    base["stage"] = _build_stage(df)
    base["engagement_score"] = _build_engagement_score(df)
    base["days_in_pipeline"] = _build_days_in_pipeline(df)
    base["num_interactions"] = _build_num_interactions(df)
    base["decision_maker_involved"] = _build_decision_maker_involved(df)
    base = pd.concat([base, _build_optional_features(df)], axis=1)

    base["deal_value_log"] = np.log1p(base["deal_value"].clip(lower=0))
    base["stage_progress"] = base["stage"] / 5.0
    base["engagement_strength"] = base["engagement_score"] / 100.0
    base["interaction_density"] = base["num_interactions"] / (base["days_in_pipeline"] + 1.0)
    base["pipeline_age_norm"] = _clip(base["days_in_pipeline"], 0, 180) / 180.0
    base["value_per_interaction"] = base["deal_value"] / (base["num_interactions"] + 1.0)
    base["engagement_stage_signal"] = base["engagement_strength"] * base["stage_progress"]
    base["decision_stage_signal"] = base["decision_maker_involved"] * base["stage_progress"]
    base["late_stage_risk"] = (base["days_in_pipeline"] / 30.0) * (1.0 - base["stage_progress"])
    base["pipeline_pressure"] = _clip(
        (base["days_in_pipeline"] / 45.0)
        + (1.0 - base["engagement_strength"])
        + (1.0 - base["decision_maker_involved"] * 1.0) * 0.5,
        0,
        4,
    )

    return base


def load_training_frame(path: Path) -> pd.DataFrame:
    df = pd.read_csv(path)
    frame = _feature_engineer(df)
    frame["won"] = _build_target(df)
    return frame


def train(data_path: Path) -> None:
    df = load_training_frame(data_path)

    X = df.drop(columns=["won"]).copy()
    y = df["won"].astype(int)

    if y.nunique() < 2:
        raise ValueError("The training target needs both positive and negative examples.")

    preprocessor = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="median", keep_empty_features=True)),
            ("scaler", StandardScaler()),
        ]
    )

    X_processed = preprocessor.fit_transform(X)

    model = LogisticRegression(
        max_iter=2000,
        solver="lbfgs",
        random_state=42,
    )

    accuracy = float("nan")
    auc = float("nan")
    class_counts = y.value_counts()

    if len(df) >= 20 and class_counts.min() >= 2:
        X_train, X_test, y_train, y_test = train_test_split(
            X_processed,
            y,
            test_size=0.2,
            random_state=42,
            stratify=y,
        )
        model.fit(X_train, y_train)
        predictions = model.predict(X_test)
        probabilities = model.predict_proba(X_test)[:, 1]
        accuracy = accuracy_score(y_test, predictions)
        try:
            auc = roc_auc_score(y_test, probabilities)
        except ValueError:
            auc = float("nan")
        model.fit(X_processed, y)
    else:
        model.fit(X_processed, y)

    joblib.dump(model, MODEL_PATH)
    joblib.dump(preprocessor, SCALER_PATH)

    print(f"Saved model to {MODEL_PATH}")
    print(f"Saved preprocessor to {SCALER_PATH}")
    print(f"Rows trained: {len(df)}")
    if not math.isnan(accuracy):
        print(f"Holdout accuracy: {accuracy:.4f}")
    if not math.isnan(auc):
        print(f"Holdout ROC-AUC: {auc:.4f}")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Train the opportunity win-probability model.")
    parser.add_argument(
        "--data",
        type=Path,
        default=DEFAULT_DATASET_PATH,
        help="Path to the CSV dataset to train on.",
    )
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    train(args.data)
