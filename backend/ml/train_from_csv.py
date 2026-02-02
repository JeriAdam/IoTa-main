"""
Train a classifier from local CSVs and save a .pkl compatible with DB flow_features.
Saves: backend/ml/attack_classifier.pkl (contains model, scaler, label encoder, selected features, and mapping functions)
"""

import os
import joblib
import argparse
import pandas as pd
import numpy as np
from sklearn.preprocessing import StandardScaler, LabelEncoder
from sklearn.model_selection import train_test_split
import xgboost as xgb
from sklearn.metrics import classification_report, accuracy_score

# Features chosen from the CSV that have (approx) equivalents in the DB
CSV_FEATURES = [
    "flow_duration",
    "Header_Length",
    "Rate",
    "Srate",
    "Drate",
    "fin_flag_number",
    "syn_flag_number",
    "rst_flag_number",
    "psh_flag_number",
    "ack_flag_number",
    "ece_flag_number",
    "cwr_flag_number",
    "urg_count",
    "IAT",
    "Min",
    "Max",
    "AVG",
    "Std",
    "Tot size",
    "Number",
]

# Mapping of CSV feature -> function to extract from a DB row (dict-like).
# If DB doesn't have the exact columns the function should fall back to 0.
# DB columns referenced are from prisma schema / migration.

def _get_safe(d, key, default=0.0):
    if key in d and pd.notnull(d[key]):
        return float(d[key])
    return float(default)

# Serializable mapping: CSV feature -> list of DB columns to use (try first non-zero, or sum/avg when appropriate)
FEATURE_TO_DB_COLS = {
    "flow_duration": ["flow_duration"],
    "Header_Length": ["fwd_header_length", "bwd_header_length"],
    "Rate": ["flow_bytes_per_s"],
    "Srate": ["fwd_packets_per_s"],
    "Drate": ["bwd_packets_per_s"],
    "fin_flag_number": ["fin_flag_count"],
    "syn_flag_number": ["syn_flag_count"],
    "rst_flag_number": ["rst_flag_count"],
    "psh_flag_number": ["psh_flag_count"],
    "ack_flag_number": ["ack_flag_count"],
    "ece_flag_number": ["ece_flag_count"],
    "cwr_flag_number": ["cwe_flag_count"],
    "urg_count": ["urg_flag_count"],
    "IAT": ["flow_iat_mean"],
    "Min": ["packet_length_min"],
    "Max": ["packet_length_max"],
    "AVG": ["packet_length_mean"],
    "Std": ["packet_length_std"],
    "Tot size": ["total_length_fwd_packets", "total_length_bwd_packets"],
    "Number": ["total_fwd_packets", "total_bwd_packets"],
}


def db_row_to_feature_vector(row_dict, selected_features=CSV_FEATURES, mapping=FEATURE_TO_DB_COLS):
    """Convert a DB row (dict-like) to a feature vector matching CSV_FEATURES order using mapping.
    Rules:
      - If mapping list has a single col -> use that value (or 0)
      - If multiple cols:
          * if feature is 'Header_Length' -> average available cols
          * if feature in ['Tot size','Number'] -> sum available cols
          * otherwise use first non-zero available col
    """
    vals = []
    for f in selected_features:
        cols = mapping.get(f, [])
        if not cols:
            vals.append(0.0)
            continue

        if f == "Header_Length":
            vals.append(np.mean([_get_safe(row_dict, c) for c in cols]))
            continue

        if f in ("Tot size", "Number"):
            vals.append(sum([_get_safe(row_dict, c) for c in cols]))
            continue

        # default: take the first non-zero/non-null value
        found = 0.0
        for c in cols:
            v = _get_safe(row_dict, c)
            if v != 0.0:
                found = v
                break
        vals.append(found)

    return np.array(vals, dtype=float)


def load_csvs(base_dir="backend/ml"):
    train_p = os.path.join(base_dir, "train.csv")
    val_p = os.path.join(base_dir, "validation.csv")
    test_p = os.path.join(base_dir, "test.csv")

    train = pd.read_csv(train_p)
    val = pd.read_csv(val_p)
    test = pd.read_csv(test_p)
    return train, val, test


def prepare_xy(df, features=CSV_FEATURES, label_col="label"):
    X = df[features].copy()
    X = X.fillna(0.0)
    y = df[label_col].astype(str)
    return X, y


def train_and_save(output_path="backend/ml/attack_classifier.pkl", num_rounds=200):
    train_df, val_df, test_df = load_csvs()

    X_train, y_train = prepare_xy(train_df)
    X_val, y_val = prepare_xy(val_df)
    X_test, y_test = prepare_xy(test_df)

    le = LabelEncoder()
    y_train_enc = le.fit_transform(y_train)
    y_val_enc = le.transform(y_val)

    scaler = StandardScaler()
    scaler.fit(pd.concat([X_train, X_val], axis=0))

    X_train_s = scaler.transform(X_train)
    X_val_s = scaler.transform(X_val)

    dtrain = xgb.DMatrix(X_train_s, label=y_train_enc)
    dval = xgb.DMatrix(X_val_s, label=y_val_enc)

    params = {
        "objective": "multi:softprob",
        "num_class": len(le.classes_),
        "eval_metric": "mlogloss",
        "eta": 0.1,
        "max_depth": 6,
        "subsample": 0.8,
        "colsample_bytree": 0.8,
        "seed": 42,
    }

    evallist = [(dtrain, 'train'), (dval, 'eval')]
    bst = xgb.train(params, dtrain, num_rounds, evallist, early_stopping_rounds=20, verbose_eval=10)

    # Evaluate on test
    X_test_s = scaler.transform(X_test)
    dtest = xgb.DMatrix(X_test_s)
    y_pred_prob = bst.predict(dtest)
    y_pred = np.argmax(y_pred_prob, axis=1)

    y_test_enc = le.transform(y_test)
    print("Test Accuracy:", accuracy_score(y_test_enc, y_pred))
    print(classification_report(y_test_enc, y_pred, target_names=le.classes_))

    out = {
        "model": bst,
        "scaler": scaler,
        "label_encoder": le,
        "selected_features": CSV_FEATURES,
        "feature_to_db_cols": FEATURE_TO_DB_COLS,
    }

    joblib.dump(out, output_path)
    print(f"Saved classifier to {output_path}")

    # Also save a human-readable mapping file
    with open(output_path + '.mapping.txt', 'w') as fh:
        for k, v in FEATURE_TO_DB_COLS.items():
            fh.write(f"{k} -> {v}\n")
    print(f"Saved feature mapping to {output_path}.mapping.txt")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', default='backend/ml/attack_classifier.pkl')
    args = parser.parse_args()
    train_and_save(args.out)
