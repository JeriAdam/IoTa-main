"""
Train an attack classifier using overlapping windows and temporal attention.
- Connects to the PostgreSQL DB using DATABASE_URL env var
- Extracts labeled `flow_features` records
- Builds overlapping windows per `flow_id` (falls back to `src_ip` if `flow_id` null)
- Trains a Transformer-based temporal model
- Saves trained model & scaler into `attack_classifier.pkl`

Usage:
    python train_attack_classifier.py --window_size 8 --stride 4 --epochs 20

Requirements: see `requirements.txt` (install into a virtualenv)
"""

import os
import argparse
from datetime import datetime
from typing import List, Tuple, Dict

import joblib
import numpy as np
import pandas as pd
from sqlalchemy import create_engine, text
from sklearn.preprocessing import StandardScaler, LabelEncoder
from sklearn.model_selection import train_test_split
from tqdm import tqdm

import torch
import torch.nn as nn
from torch.utils.data import Dataset, DataLoader

# -----------------------------
# Data extraction / preprocessing
# -----------------------------
NUMERIC_FEATURES = [
    "flow_duration",
    "total_fwd_packets",
    "total_bwd_packets",
    "total_length_fwd_packets",
    "total_length_bwd_packets",
    "fwd_packet_length_mean",
    "bwd_packet_length_mean",
    "flow_bytes_per_s",
    "flow_packets_per_s",
    "flow_iat_mean",
    "packet_length_mean",
    "average_packet_size",
]

SQL_TEMPLATE = f"""
SELECT flow_id, src_ip, timestamp, label, {', '.join(NUMERIC_FEATURES)}
FROM flow_features
WHERE label IS NOT NULL
ORDER BY timestamp
"""


def load_flow_features(database_url: str, limit: int = None) -> pd.DataFrame:
    engine = create_engine(database_url)
    with engine.begin() as conn:
        if limit is not None:
            sql = SQL_TEMPLATE + f" LIMIT {limit}"
        else:
            sql = SQL_TEMPLATE
        df = pd.read_sql(sql, conn)
    # Convert timestamp
    df["timestamp"] = pd.to_datetime(df["timestamp"])
    return df


def make_sequences_overlapping(
    df: pd.DataFrame, window_size: int, stride: int
) -> Tuple[np.ndarray, np.ndarray, Dict]:
    """Create overlapping sequences per flow_id (or src_ip fallback).
    Returns X: (n_samples, window_size, feature_dim), y: (n_samples,)
    and meta: mapping with sample -> (flow_id, start_idx, end_idx).
    """
    # pick grouping key
    df["flow_key"] = df["flow_id"].fillna(df["src_ip"])  # fallback

    features = NUMERIC_FEATURES
    samples = []
    labels = []
    meta = {}
    sample_i = 0

    for key, group in df.groupby("flow_key"):
        g = group.sort_values("timestamp")
        vals = g[features].astype(float).fillna(0.0).values
        labs = g["label"].astype(str).values

        if vals.shape[0] < window_size:
            continue

        for start in range(0, vals.shape[0] - window_size + 1, stride):
            end = start + window_size
            seq = vals[start:end]
            # Label for window: majority label within window (or last label)
            win_lab = pd.Series(labs[start:end]).mode()
            label = win_lab.iloc[0] if not win_lab.empty else labs[end - 1]

            samples.append(seq)
            labels.append(label)
            meta[sample_i] = (key, g.iloc[start]["timestamp"].isoformat(), g.iloc[end - 1]["timestamp"].isoformat())
            sample_i += 1

    X = np.stack(samples) if samples else np.zeros((0, window_size, len(features)))
    y = np.array(labels)
    return X, y, meta


# -----------------------------
# PyTorch dataset & model
# -----------------------------
class TimeSeriesDataset(Dataset):
    def __init__(self, X: np.ndarray, y: np.ndarray, label_encoder: LabelEncoder):
        self.X = X.astype(np.float32)
        self.y = label_encoder.transform(y)

    def __len__(self):
        return self.X.shape[0]

    def __getitem__(self, idx):
        return self.X[idx], self.y[idx]


class PositionalEncoding(nn.Module):
    def __init__(self, d_model: int, max_len: int = 5000):
        super().__init__()
        pe = torch.zeros(max_len, d_model)
        pos = torch.arange(0, max_len, dtype=torch.float).unsqueeze(1)
        div_term = torch.exp(torch.arange(0, d_model, 2).float() * (-np.log(10000.0) / d_model))
        pe[:, 0::2] = torch.sin(pos * div_term)
        pe[:, 1::2] = torch.cos(pos * div_term)
        self.register_buffer("pe", pe.unsqueeze(0))  # shape (1, max_len, d_model)

    def forward(self, x):
        # x: (batch, seq_len, d_model)
        seq_len = x.size(1)
        return x + self.pe[:, :seq_len]


class TemporalAttentionClassifier(nn.Module):
    def __init__(self, input_dim: int, d_model: int = 128, nhead: int = 4, num_layers: int = 2, num_classes: int = 2, dropout: float = 0.1):
        super().__init__()
        self.input_proj = nn.Linear(input_dim, d_model)
        self.pos_enc = PositionalEncoding(d_model)

        encoder_layer = nn.TransformerEncoderLayer(d_model=d_model, nhead=nhead, dropout=dropout, batch_first=True)
        self.transformer = nn.TransformerEncoder(encoder_layer, num_layers=num_layers)

        # attention pooling over sequence
        self.attn_pool = nn.Sequential(
            nn.Linear(d_model, d_model // 2),
            nn.Tanh(),
            nn.Linear(d_model // 2, 1),
        )

        self.classifier = nn.Sequential(
            nn.Linear(d_model, d_model // 2),
            nn.ReLU(),
            nn.Dropout(dropout),
            nn.Linear(d_model // 2, num_classes),
        )

    def forward(self, x):
        # x: (batch, seq_len, input_dim)
        h = self.input_proj(x)  # (batch, seq_len, d_model)
        h = self.pos_enc(h)
        h = self.transformer(h)  # (batch, seq_len, d_model)

        # attention pooling
        attn_scores = self.attn_pool(h).squeeze(-1)  # (batch, seq_len)
        attn_weights = torch.softmax(attn_scores, dim=1).unsqueeze(-1)  # (batch, seq_len, 1)
        pooled = (h * attn_weights).sum(dim=1)  # (batch, d_model)

        logits = self.classifier(pooled)
        return logits


# -----------------------------
# Training utilities
# -----------------------------

def train_loop(model, dataloader, optimizer, criterion, device):
    model.train()
    total_loss = 0.0
    correct = 0
    total = 0

    for X_batch, y_batch in dataloader:
        X_batch = X_batch.to(device)
        y_batch = y_batch.to(device)
        optimizer.zero_grad()
        logits = model(X_batch)
        loss = criterion(logits, y_batch)
        loss.backward()
        optimizer.step()

        total_loss += loss.item() * X_batch.size(0)
        preds = logits.argmax(dim=1)
        correct += (preds == y_batch).sum().item()
        total += X_batch.size(0)

    return total_loss / total, correct / total


@torch.no_grad()
def eval_loop(model, dataloader, criterion, device):
    model.eval()
    total_loss = 0.0
    correct = 0
    total = 0

    for X_batch, y_batch in dataloader:
        X_batch = X_batch.to(device)
        y_batch = y_batch.to(device)
        logits = model(X_batch)
        loss = criterion(logits, y_batch)

        total_loss += loss.item() * X_batch.size(0)
        preds = logits.argmax(dim=1)
        correct += (preds == y_batch).sum().item()
        total += X_batch.size(0)

    return total_loss / total, correct / total


# -----------------------------
# CLI / main
# -----------------------------

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--database_url", default=os.environ.get("DATABASE_URL"))
    parser.add_argument("--window_size", type=int, default=8)
    parser.add_argument("--stride", type=int, default=4)
    parser.add_argument("--epochs", type=int, default=30)
    parser.add_argument("--batch_size", type=int, default=64)
    parser.add_argument("--lr", type=float, default=1e-3)
    parser.add_argument("--limit", type=int, default=None)
    parser.add_argument("--out", default="attack_classifier.pkl")
    args = parser.parse_args()

    if not args.database_url:
        raise RuntimeError("DATABASE_URL env var or --database_url argument must be provided")

    print("[INFO] Loading labeled flow features from database...")
    df = load_flow_features(args.database_url, limit=args.limit)
    print(f"[INFO] -> Loaded {len(df)} labeled rows")

    print("[INFO] Building overlapping windows...")
    X, y, meta = make_sequences_overlapping(df, args.window_size, args.stride)
    print(f"[INFO] -> Created {X.shape[0]} samples (window_size={args.window_size}, stride={args.stride})")

    if X.shape[0] == 0:
        raise RuntimeError("No windows found. Try lowering window_size or check for labeled flow_features in DB.")

    # Label encode
    le = LabelEncoder()
    le.fit(y)
    num_classes = len(le.classes_)
    print(f"[INFO] Labels: {list(le.classes_)}")

    # Feature scaling (fit on all windows flattened)
    n_samples, seq_len, feat_dim = X.shape
    scaler = StandardScaler()
    scaler.fit(X.reshape(-1, feat_dim))
    X_scaled = scaler.transform(X.reshape(-1, feat_dim)).reshape(n_samples, seq_len, feat_dim)

    # Train/test split
    X_train, X_val, y_train, y_val = train_test_split(X_scaled, y, test_size=0.2, random_state=42, stratify=y)

    train_ds = TimeSeriesDataset(X_train, y_train, le)
    val_ds = TimeSeriesDataset(X_val, y_val, le)

    train_loader = DataLoader(train_ds, batch_size=args.batch_size, shuffle=True, drop_last=False)
    val_loader = DataLoader(val_ds, batch_size=args.batch_size, shuffle=False)

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    model = TemporalAttentionClassifier(input_dim=feat_dim, d_model=128, nhead=4, num_layers=2, num_classes=num_classes).to(device)
    optimizer = torch.optim.Adam(model.parameters(), lr=args.lr)
    criterion = nn.CrossEntropyLoss()

    best_val_acc = 0.0
    history = {"train_loss": [], "train_acc": [], "val_loss": [], "val_acc": []}

    for epoch in range(1, args.epochs + 1):
        train_loss, train_acc = train_loop(model, train_loader, optimizer, criterion, device)
        val_loss, val_acc = eval_loop(model, val_loader, criterion, device)

        history["train_loss"].append(train_loss)
        history["train_acc"].append(train_acc)
        history["val_loss"].append(val_loss)
        history["val_acc"].append(val_acc)

        print(f"Epoch {epoch}/{args.epochs}  train_loss={train_loss:.4f} train_acc={train_acc:.4f}  val_loss={val_loss:.4f} val_acc={val_acc:.4f}")

        if val_acc > best_val_acc:
            best_val_acc = val_acc
            best_state = model.state_dict()

    print(f"[INFO] Best val acc: {best_val_acc:.4f}")

    # Save model & scaler & label encoder & metadata
    out_obj = {
        "model_state": best_state,
        "scaler": scaler,
        "label_encoder": le,
        "meta": {
            "features": NUMERIC_FEATURES,
            "window_size": args.window_size,
            "stride": args.stride,
            "created_at": datetime.utcnow().isoformat() + "Z",
            "history": history,
        },
    }

    joblib.dump(out_obj, args.out)
    print(f"[INFO] Trained model saved to {args.out}")


if __name__ == "__main__":
    main()
