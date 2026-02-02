"""
Load a saved Conv-LSTM-Attention model (.pkl joblib) and run inference on recent flows
from the DB. This script fetches the latest `window_size` rows per flow (grouped by flow_id, falls
back to src_ip if null), builds a windowed input and returns predicted label & probability.

Usage:
  python infer_conv_lstm.py --model backend/ml/conv_lstm_attacker.pkl --database_url "$DATABASE_URL" --limit 5
"""

import os
import argparse
import joblib
import numpy as np
import pandas as pd
from sqlalchemy import create_engine
import torch
import torch.nn as nn
from datetime import datetime


def _get_safe(d, key, default=0.0):
    if key in d and pd.notnull(d[key]):
        return float(d[key])
    return float(default)


def db_row_to_feature_vector(row_dict, selected_features, feature_to_db_cols):
    vals = []
    for f in selected_features:
        cols = feature_to_db_cols.get(f, [])
        if not cols:
            vals.append(0.0)
            continue

        if f == "Header_Length":
            vals.append(np.mean([_get_safe(row_dict, c) for c in cols]))
            continue
        if f in ("Tot size", "Number"):
            vals.append(sum([_get_safe(row_dict, c) for c in cols]))
            continue

        found = 0.0
        for c in cols:
            v = _get_safe(row_dict, c)
            if v != 0.0:
                found = v
                break
        vals.append(found)
    return np.array(vals, dtype=float)


class ConvLSTMAttentionWrapper:
    def __init__(self, pkg):
        self.pkg = pkg
        cfg = pkg["model_cfg"]
        # construct model
        self.model = self._build_model(cfg)
        self.model.load_state_dict(pkg["model_state"])
        self.model.eval()
        self.scaler = pkg["scaler"]
        self.le = pkg["label_encoder"]
        self.selected_features = pkg["selected_features"]
        self.feature_to_db_cols = pkg["feature_to_db_cols"]
        self.window_size = pkg.get("window_size", 8)

    def _build_model(self, cfg):
        model = ConvLSTMAttention(
            input_dim=cfg["input_dim"],
            conv_channels=cfg.get("conv_channels", 64),
            conv_kernel=cfg.get("conv_kernel", 3),
            lstm_hidden=cfg.get("lstm_hidden", 128),
            lstm_layers=cfg.get("lstm_layers", 2),
            attention_dim=cfg.get("attention_dim", 64),
            num_classes=cfg.get("num_classes", 2),
            dropout=cfg.get("dropout", 0.2),
        )
        return model

    def predict_window(self, X_window_np):
        # X_window_np: (window_size, feat_dim)
        Xs = self.scaler.transform(X_window_np.reshape(-1, X_window_np.shape[1])).reshape(1, X_window_np.shape[0], X_window_np.shape[1])
        Xt = torch.from_numpy(Xs.astype('float32'))
        with torch.no_grad():
            logits = self.model(Xt)
            probs = torch.softmax(logits, dim=1).cpu().numpy()[0]
            pred = probs.argmax()
        return self.le.inverse_transform([pred])[0], float(probs[pred])


# Minimal model class duplicated so script can construct model dynamically
class ConvLSTMAttention(nn.Module):
    def __init__(self, input_dim, conv_channels=64, conv_kernel=3, lstm_hidden=128, lstm_layers=2, attention_dim=64, num_classes=2, dropout=0.2):
        super().__init__()
        self.input_dim = input_dim
        self.conv = nn.Sequential(
            nn.Conv1d(in_channels=input_dim, out_channels=conv_channels, kernel_size=conv_kernel, padding=conv_kernel // 2),
            nn.ReLU(),
            nn.BatchNorm1d(conv_channels),
            nn.Dropout(dropout),
        )
        self.lstm = nn.LSTM(input_size=conv_channels, hidden_size=lstm_hidden, num_layers=lstm_layers, batch_first=True, bidirectional=True, dropout=dropout if lstm_layers>1 else 0.0)
        self.attn = nn.Sequential(
            nn.Linear(2 * lstm_hidden, attention_dim),
            nn.Tanh(),
            nn.Linear(attention_dim, 1)
        )
        self.classifier = nn.Sequential(
            nn.Linear(2 * lstm_hidden, 128),
            nn.ReLU(),
            nn.Dropout(dropout),
            nn.Linear(128, num_classes)
        )

    def forward(self, x):
        x = x.permute(0, 2, 1)
        h = self.conv(x)
        h = h.permute(0, 2, 1)
        out, _ = self.lstm(h)
        scores = self.attn(out).squeeze(-1)
        weights = torch.softmax(scores, dim=1).unsqueeze(-1)
        pooled = (out * weights).sum(dim=1)
        logits = self.classifier(pooled)
        return logits


def fetch_recent_by_flow(database_url, limit=10, window_size=8):
    engine = create_engine(database_url)
    # fetch more rows to allow grouping and windows
    q = f"SELECT * FROM flow_features WHERE label IS NULL ORDER BY timestamp DESC LIMIT {limit * 50}"
    with engine.connect() as conn:
        df = pd.read_sql(q, conn)
    if df.empty:
        return []

    df["flow_key"] = df["flow_id"].fillna(df["src_ip"])
    results = []
    # for each flow_key find last `window_size` rows
    for key, g in df.groupby("flow_key"):
        g_sorted = g.sort_values("timestamp")
        if len(g_sorted) < window_size:
            continue
        last_seq = g_sorted.iloc[-window_size:]
        rows = last_seq.to_dict(orient="records")
        results.append((key, rows))
    return results


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--model', default='backend/ml/conv_lstm_attacker.pkl')
    parser.add_argument('--database_url', default=os.environ.get('DATABASE_URL'))
    parser.add_argument('--limit', type=int, default=5, help='max number of flows to predict')
    args = parser.parse_args()

    if not args.database_url:
        raise RuntimeError('Provide --database_url or set DATABASE_URL env var')

    pkg = joblib.load(args.model)
    wrapper = ConvLSTMAttentionWrapper(pkg)

    flows = fetch_recent_by_flow(args.database_url, limit=args.limit, window_size=wrapper.window_size)
    if not flows:
        print('No flows with enough rows to build windows')
        return

    for key, rows in flows[: args.limit]:
        # rows is a list of dicts (window_size long)
        X = [db_row_to_feature_vector(r, wrapper.selected_features, wrapper.feature_to_db_cols) for r in rows]
        X = np.stack(X)
        label, prob = wrapper.predict_window(X)
        print(f"Flow {key}: predicted={label} prob={prob:.3f}")


if __name__ == '__main__':
    main()
