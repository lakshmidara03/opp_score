from pathlib import Path

import joblib
import pandas as pd
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier

BASE_DIR = Path(__file__).resolve().parent
DATASET_PATH = BASE_DIR / "dataset.csv"
MODEL_PATH = BASE_DIR / "model.pkl"
SCALER_PATH = BASE_DIR / "scaler.pkl"
TARGET_COLUMN = "won"
DROP_COLUMNS = ["deal_id", TARGET_COLUMN]


def train():
    df = pd.read_csv(DATASET_PATH)

    X = df.drop(columns=DROP_COLUMNS)
    y = df[TARGET_COLUMN]

    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(X)

    model = XGBClassifier(
        use_label_encoder=False,
        eval_metric="logloss",
        random_state=42,
    )
    model.fit(X_scaled, y)

    joblib.dump(model, MODEL_PATH)
    joblib.dump(scaler, SCALER_PATH)

    print("Model and scaler saved successfully.")


if __name__ == "__main__":
    train()
