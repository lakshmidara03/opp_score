from __future__ import annotations

from pathlib import Path
import argparse
import re

import numpy as np
import pandas as pd

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_INPUT = BASE_DIR / "kaggle_raw.csv"
DEFAULT_OUTPUT = BASE_DIR / "dataset.csv"

OPTIONAL_FEATURE_COLUMNS = [
    "account_revenue",
    "account_employees",
    "account_year_established",
    "product_sales_price",
    "account_sector_code",
    "product_series_code",
    "regional_office_code",
    "account_has_subsidiary",
]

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
    return _clip(normalized.map(stage_map).fillna(1).astype(int), 1, 5)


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
        return normalized.str.contains("decision|director|vp|cxo|chief|owner", regex=True).astype(int)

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


def map_dataframe(df: pd.DataFrame, output_path: Path | None = None) -> pd.DataFrame:
    mapped = pd.DataFrame(index=df.index)
    mapped["deal_value"] = _build_deal_value(df)
    mapped["stage"] = _build_stage(df)
    mapped["engagement_score"] = _build_engagement_score(df)
    mapped["days_in_pipeline"] = _build_days_in_pipeline(df)
    mapped["num_interactions"] = _build_num_interactions(df)
    mapped["decision_maker_involved"] = _build_decision_maker_involved(df)
    mapped = pd.concat([mapped, _build_optional_features(df)], axis=1)
    mapped["won"] = _build_target(df)
    mapped.insert(0, "deal_id", np.arange(1, len(mapped) + 1))

    if output_path is not None:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        mapped.to_csv(output_path, index=False)

    return mapped


def map_dataset(input_path: Path, output_path: Path) -> pd.DataFrame:
    df = pd.read_csv(input_path)
    return map_dataframe(df, output_path)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Map Kaggle CRM opportunities data into backend dataset.csv.")
    parser.add_argument("--input", type=Path, default=DEFAULT_INPUT, help="Path to the Kaggle CSV file.")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="Output path for mapped CSV.")
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    result = map_dataset(args.input, args.output)
    print(f"Mapped {len(result)} rows from {args.input} to {args.output}")
