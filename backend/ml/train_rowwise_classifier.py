"""
Train a row-wise classifier (XGBoost or MLP) for per-row attack prediction using current CSVs (no flow grouping).
Saves a .pkl with model, scaler, label encoder, and feature list.

Usage:
  python train_rowwise_classifier.py --epochs 30 --model_type xgb
"""

import os
import argparse
import joblib
import numpy as np
import pandas as pd
from sklearn.preprocessing import StandardScaler, LabelEncoder
from sklearn.model_selection import train_test_split
from sklearn.metrics import classification_report, accuracy_score

import warnings
warnings.filterwarnings("ignore")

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

def load_csvs(base_dir="backend/ml"):
    train_p = os.path.join(base_dir, "train.csv")
    val_p = os.path.join(base_dir, "validation.csv")
    test_p = os.path.join(base_dir, "test.csv")
    train = pd.read_csv(train_p)
    val = pd.read_csv(val_p)
    test = pd.read_csv(test_p)
    return train, val, test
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

def prepare_xy(df, features=CSV_FEATURES, label_col="label"):
    X = df[features].copy().fillna(0.0)
    y = df[label_col].astype(str)
    return X, y

def train_xgb(X_train, y_train, X_val, y_val, num_classes):
    import xgboost as xgb
    le = LabelEncoder()
    all_labels = np.concatenate([y_train, y_val])
    le.fit(all_labels)
    y_train_enc = le.transform(y_train)
    y_val_enc = le.transform(y_val)
    feature_names = list(X_train.columns)
    dtrain = xgb.DMatrix(X_train, label=y_train_enc, feature_names=feature_names)
    dval = xgb.DMatrix(X_val, label=y_val_enc, feature_names=feature_names)
    params = {
        "objective": "multi:softprob",
        "num_class": num_classes,
        "eval_metric": "mlogloss",
        "eta": 0.1,
        "max_depth": 6,
        "subsample": 0.8,
        "colsample_bytree": 0.8,
        "seed": 42,
        "tree_method": "gpu_hist",
        "predictor": "gpu_predictor",
    }
    evallist = [(dtrain, 'train'), (dval, 'eval')]
    bst = xgb.train(params, dtrain, 200, evallist, early_stopping_rounds=20, verbose_eval=10)
    return bst, le

def train_mlp(X_train, y_train, X_val, y_val, num_classes, epochs=30):
    import torch
    import torch.nn as nn
    from torch.utils.data import DataLoader, TensorDataset
    le = LabelEncoder()
    all_labels = np.concatenate([y_train, y_val])
    le.fit(all_labels)
    y_train_enc = le.transform(y_train)
    y_val_enc = le.transform(y_val)
    X_train_t = torch.tensor(X_train.values, dtype=torch.float32)
    y_train_t = torch.tensor(y_train_enc, dtype=torch.long)
    X_val_t = torch.tensor(X_val.values, dtype=torch.float32)
    y_val_t = torch.tensor(y_val_enc, dtype=torch.long)
    train_ds = TensorDataset(X_train_t, y_train_t)
    val_ds = TensorDataset(X_val_t, y_val_t)
    train_loader = DataLoader(train_ds, batch_size=128, shuffle=True)
    val_loader = DataLoader(val_ds, batch_size=128)
    class MLP(nn.Module):
        def __init__(self, in_dim, num_classes):
            super().__init__()
            self.net = nn.Sequential(
                nn.Linear(in_dim, 128), nn.ReLU(), nn.Dropout(0.2),
                nn.Linear(128, 64), nn.ReLU(), nn.Dropout(0.2),
                nn.Linear(64, num_classes)
            )
        def forward(self, x):
            return self.net(x)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model = MLP(X_train.shape[1], num_classes).to(device)
    optimizer = torch.optim.Adam(model.parameters(), lr=1e-3)
    criterion = nn.CrossEntropyLoss()
    best_acc = 0.0
    for epoch in range(epochs):
        model.train()
        for xb, yb in train_loader:
            xb, yb = xb.to(device), yb.to(device)
            optimizer.zero_grad()
            logits = model(xb)
            loss = criterion(logits, yb)
            loss.backward()
            optimizer.step()
        # Validation
        model.eval()
        correct, total = 0, 0
        with torch.no_grad():
            for xb, yb in val_loader:
                xb, yb = xb.to(device), yb.to(device)
                logits = model(xb)
                preds = logits.argmax(dim=1)
                correct += (preds == yb).sum().item()
                total += xb.size(0)
        acc = correct / total
        if acc > best_acc:
            best_acc = acc
            best_state = model.state_dict()
        print(f"Epoch {epoch+1}/{epochs} val_acc={acc:.4f}")
    model.load_state_dict(best_state)
    return model, le

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--model_type', default='xgb', choices=['xgb', 'mlp'])
    parser.add_argument('--epochs', type=int, default=30)
    parser.add_argument('--out', default='backend/ml/rowwise_classifier.pkl')
    args = parser.parse_args()
    train_df, val_df, test_df = load_csvs()
    X_train, y_train = prepare_xy(train_df)
    X_val, y_val = prepare_xy(val_df)
    X_test, y_test = prepare_xy(test_df)
    scaler = StandardScaler()
    X_train_s = scaler.fit_transform(X_train)
    X_val_s = scaler.transform(X_val)
    X_test_s = scaler.transform(X_test)
    # Fit label encoder on all labels
    all_labels = np.concatenate([y_train, y_val, y_test])
    le = LabelEncoder()
    le.fit(all_labels)
    num_classes = len(le.classes_)
    if args.model_type == 'xgb':
        X_train_df = pd.DataFrame(X_train_s, columns=CSV_FEATURES)
        X_val_df = pd.DataFrame(X_val_s, columns=CSV_FEATURES)
        X_test_df = pd.DataFrame(X_test_s, columns=CSV_FEATURES)
        model, _ = train_xgb(X_train_df, y_train, X_val_df, y_val, num_classes)
    else:
        model, _ = train_mlp(pd.DataFrame(X_train_s), y_train, pd.DataFrame(X_val_s), y_val, num_classes, epochs=args.epochs)
    # Test accuracy
    if args.model_type == 'xgb':
        import xgboost as xgb
        dtest = xgb.DMatrix(X_test_df, feature_names=CSV_FEATURES)
        y_pred_prob = model.predict(dtest)
        y_pred = np.argmax(y_pred_prob, axis=1)
    else:
        import torch
        model.eval()
        X_test_t = torch.tensor(X_test_s, dtype=torch.float32)
        with torch.no_grad():
            logits = model(X_test_t)
            y_pred = logits.argmax(dim=1).cpu().numpy()
    y_test_enc = le.transform(y_test)
    acc = accuracy_score(y_test_enc, y_pred)
    print(f"Test accuracy: {acc:.4f}")
    print(classification_report(y_test_enc, y_pred, target_names=le.classes_))
    out = {
        "model": model,
        "scaler": scaler,
        "label_encoder": le,
        "selected_features": CSV_FEATURES,
        "feature_to_db_cols": FEATURE_TO_DB_COLS,
        "model_type": args.model_type,
    }
    joblib.dump(out, args.out)
    print(f"Saved classifier to {args.out}")

if __name__ == "__main__":
    main()
