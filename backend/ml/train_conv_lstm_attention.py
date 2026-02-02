"""
Train a Conv1D -> LSTM -> Attention time-series classifier using the CSV datasets
(train.csv / validation.csv / test.csv). The saved artifact is a .pkl (joblib) that
contains:
  - model_state (torch state_dict)
  - model_cfg (dict of model parameters)
  - scaler (StandardScaler)
  - label_encoder (LabelEncoder)
  - selected_features (list of CSV feature names)
  - feature_to_db_cols (mapping to DB columns so the model can be fed rows from DB)

Usage:
  python train_conv_lstm_attention.py --epochs 30 --batch_size 64 --window_size 8 --stride 4

"""

import os
import argparse
from datetime import datetime
import joblib
import numpy as np
import pandas as pd
from sklearn.preprocessing import StandardScaler, LabelEncoder
from sklearn.model_selection import train_test_split
from sklearn.utils import class_weight

import torch
import torch.nn as nn
from torch.utils.data import Dataset, DataLoader, WeightedRandomSampler

# Reuse CSV features and mapping from existing file to keep DB compatibility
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

# -----------------------------
# Data loading + sequence creation (from CSVs)
# -----------------------------

def load_csvs(base_dir="backend/ml"):
    train_p = os.path.join(base_dir, "trainS.csv")
    val_p = os.path.join(base_dir, "validationS.csv")
    test_p = os.path.join(base_dir, "testS.csv")

    train = pd.read_csv(train_p)
    val = pd.read_csv(val_p)
    test = pd.read_csv(test_p)
    return train, val, test


def prepare_xy(df, features=CSV_FEATURES, label_col="label"):
    X = df[features].copy()
    X = X.fillna(0.0)
    y = df[label_col].astype(str)
    return X, y


# make overlapping windows grouped by flow_id or src_ip if available
def make_sequences_overlapping_df(df: pd.DataFrame, window_size: int, stride: int, key_col="flow_id"):
    df = df.copy()
    features = CSV_FEATURES
    vals = df[features].astype(float).fillna(0.0).values
    labs = df["label"].astype(str).values
    n = vals.shape[0]
    if n < window_size:
        return np.zeros((0, window_size, len(features))), np.array([])
    idx = np.arange(0, n - window_size + 1, stride)
    shape = (len(idx), window_size, vals.shape[1])
    strides = (vals.strides[0]*stride, vals.strides[0], vals.strides[1])
    win_vals = np.lib.stride_tricks.as_strided(vals, shape=shape, strides=strides)
    win_labs = [pd.Series(labs[i:i+window_size]).mode().iloc[0] if len(pd.Series(labs[i:i+window_size]).mode()) > 0 else labs[i+window_size-1] for i in idx]
    return win_vals, np.array(win_labs)


# -----------------------------
# PyTorch model: Conv1D -> LSTM -> Attention -> Classifier
# -----------------------------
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
        # x: (batch, seq_len, feat_dim)
        # Conv1d expects (batch, in_channels, seq_len)
        x = x.permute(0, 2, 1)
        h = self.conv(x)  # (batch, conv_channels, seq_len)
        h = h.permute(0, 2, 1)  # (batch, seq_len, conv_channels)
        out, _ = self.lstm(h)  # (batch, seq_len, 2*lstm_hidden)
        # attention scores per time-step
        scores = self.attn(out).squeeze(-1)  # (batch, seq_len)
        weights = torch.softmax(scores, dim=1).unsqueeze(-1)  # (batch, seq_len, 1)
        pooled = (out * weights).sum(dim=1)  # (batch, 2*lstm_hidden)
        logits = self.classifier(pooled)
        return logits


# -----------------------------
# Dataset & training loops
# -----------------------------
class TimeSeriesDataset(Dataset):
    def __init__(self, X: np.ndarray, y: np.ndarray, label_encoder: LabelEncoder):
        self.X = X.astype(np.float32)
        self.le = label_encoder
        self.y = self.le.transform(y)

    def __len__(self):
        return self.X.shape[0]

    def __getitem__(self, idx):
        return self.X[idx], int(self.y[idx])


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
def train_loop(model, dataloader, optimizer, criterion, device, amp_scaler=None):
    model.train()
    total_loss = 0.0
    correct = 0
    total = 0
    use_amp = amp_scaler is not None
    for X_batch, y_batch in dataloader:
        X_batch = X_batch.to(device)
        y_batch = y_batch.to(device)
        optimizer.zero_grad()
        if use_amp:
            with torch.cuda.amp.autocast():
                logits = model(X_batch)
                loss = criterion(logits, y_batch)
            amp_scaler.scale(loss).backward()
            amp_scaler.step(optimizer)
            amp_scaler.update()
        else:
            logits = model(X_batch)
            loss = criterion(logits, y_batch)
            loss.backward()
            optimizer.step()
        total_loss += loss.item() * X_batch.size(0)
        preds = logits.argmax(dim=1)
        correct += (preds == y_batch).sum().item()
        total += X_batch.size(0)
    return total_loss / total, correct / total


# Keep eval_loop unchanged (uses no amp but runs on device)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--epochs", type=int, default=30)
    parser.add_argument("--batch_size", type=int, default=64)
    parser.add_argument("--lr", type=float, default=1e-3)
    parser.add_argument("--window_size", type=int, default=4)
    parser.add_argument("--stride", type=int, default=4)
    parser.add_argument("--out", default="backend/ml/conv_lstm_attacker.pkl")
    parser.add_argument("--use_balanced_sampler", action="store_true")
    parser.add_argument("--device", default=("cuda" if torch.cuda.is_available() else "cpu"), help="device to use: cuda or cpu")
    parser.add_argument("--num_workers", type=int, default=4, help="num_workers for DataLoader")
    parser.add_argument("--pin_memory", action="store_true", help="set pin_memory for DataLoader when using cuda")
    parser.add_argument("--patience", type=int, default=6, help="early stopping patience (in epochs)")
    parser.add_argument("--scheduler", action="store_true", help="use ReduceLROnPlateau scheduler")
    args = parser.parse_args()

    train_df, val_df, test_df = load_csvs()
    # Ensure timestamp exists for grouping; if not, preserve order as-is
    if "timestamp" not in train_df.columns:
        train_df["timestamp"] = pd.to_datetime("1970-01-01")
    if "timestamp" not in val_df.columns:
        val_df["timestamp"] = pd.to_datetime("1970-01-01")

    print("[INFO] Creating windows from CSVs...")
    X_train, y_train = make_sequences_overlapping_df(train_df, args.window_size, args.stride)
    X_val, y_val = make_sequences_overlapping_df(val_df, args.window_size, args.stride)
    X_test, y_test = make_sequences_overlapping_df(test_df, args.window_size, args.stride)

    print(f"[INFO] -> train samples: {X_train.shape[0]}, val: {X_val.shape[0]}, test: {X_test.shape[0]}")

    le = LabelEncoder()
    le.fit(np.concatenate([y_train, y_val, y_test]))
    num_classes = len(le.classes_)

    # scaler fit on all windows flattened
    n_samples, seq_len, feat_dim = X_train.shape
    scaler = StandardScaler()
    scaler.fit(X_train.reshape(-1, feat_dim))
    X_train_s = scaler.transform(X_train.reshape(-1, feat_dim)).reshape(X_train.shape)
    X_val_s = scaler.transform(X_val.reshape(-1, feat_dim)).reshape(X_val.shape)
    X_test_s = scaler.transform(X_test.reshape(-1, feat_dim)).reshape(X_test.shape)

    # Create datasets
    train_ds = TimeSeriesDataset(X_train_s, y_train, le)
    val_ds = TimeSeriesDataset(X_val_s, y_val, le)
    test_ds = TimeSeriesDataset(X_test_s, y_test, le)

    # Device selection and performance options
    # Force CUDA if available
    if torch.cuda.is_available():
        device = torch.device("cuda")
        torch.backends.cudnn.benchmark = True
        print(f"[INFO] Using CUDA device: {torch.cuda.get_device_name(0)}")
        dl_kwargs = {"num_workers": max(4, args.num_workers), "pin_memory": True}
    else:
        device = torch.device("cpu")
        print("[INFO] Using CPU device")
        dl_kwargs = {"num_workers": 0, "pin_memory": False}

    # Build model
    model = ConvLSTMAttention(input_dim=feat_dim, conv_channels=64, conv_kernel=3, lstm_hidden=128, lstm_layers=2, attention_dim=64, num_classes=num_classes, dropout=0.2).to(device)

    # optionally use balanced sampler
    if args.use_balanced_sampler:
        classes = le.transform(y_train)
        class_labels = np.unique(classes)
        cw = class_weight.compute_class_weight("balanced", classes=class_labels, y=classes)
        class_weight_dict = {cls: w for cls, w in zip(class_labels, cw)}
        sample_weights = np.array([class_weight_dict[c] for c in classes], dtype=float)
        sampler = WeightedRandomSampler(weights=sample_weights, num_samples=len(sample_weights), replacement=True)
        train_loader = DataLoader(train_ds, batch_size=args.batch_size, sampler=sampler, **dl_kwargs)
    else:
        train_loader = DataLoader(train_ds, batch_size=args.batch_size, shuffle=True, **dl_kwargs)

    val_loader = DataLoader(val_ds, batch_size=args.batch_size, shuffle=False, **dl_kwargs)
    test_loader = DataLoader(test_ds, batch_size=args.batch_size, shuffle=False, **dl_kwargs)

    optimizer = torch.optim.Adam(model.parameters(), lr=args.lr, weight_decay=1e-5)
    criterion = nn.CrossEntropyLoss()

    # AMP scaler (if using CUDA)
    amp_scaler = torch.cuda.amp.GradScaler(enabled=(device.type == "cuda"))

    # Scheduler and early stopping
    scheduler = torch.optim.lr_scheduler.ReduceLROnPlateau(optimizer, mode='min', factor=0.5, patience=2) if args.scheduler else None
    best_val_acc = 0.0
    best_state = None
    patience_count = 0
    history = {"train_loss": [], "train_acc": [], "val_loss": [], "val_acc": []}

    for epoch in range(1, args.epochs + 1):
        train_loss, train_acc = train_loop(model, train_loader, optimizer, criterion, device, amp_scaler=amp_scaler)
        val_loss, val_acc = eval_loop(model, val_loader, criterion, device)
        history["train_loss"].append(train_loss)
        history["train_acc"].append(train_acc)
        history["val_loss"].append(val_loss)
        history["val_acc"].append(val_acc)

        print(f"Epoch {epoch}/{args.epochs}  train_loss={train_loss:.4f} train_acc={train_acc:.4f}  val_loss={val_loss:.4f} val_acc={val_acc:.4f}")

        # scheduler step
        if scheduler is not None:
            scheduler.step(val_loss)

        # early stopping / best model
        if val_acc > best_val_acc + 1e-6:
            best_val_acc = val_acc
            best_state = model.state_dict()
            patience_count = 0
            # also save immediate checkpoint
            joblib.dump({"model_state": best_state, "model_cfg": {"input_dim": feat_dim}, "scaler": scaler, "label_encoder": le, "selected_features": CSV_FEATURES, "feature_to_db_cols": FEATURE_TO_DB_COLS}, args.out + ".checkpoint.pkl")
            print(f"[INFO] New best model (val_acc={best_val_acc:.4f}), checkpoint saved")
        else:
            patience_count += 1
            print(f"[INFO] No improvement (patience {patience_count}/{args.patience})")

        if patience_count >= args.patience:
            print(f"[INFO] Early stopping triggered after {args.patience} epochs without improvement")
            break

    print(f"[INFO] Best val acc: {best_val_acc:.4f}")

    # final test evaluation using best model if available
    if best_state is not None:
        model.load_state_dict(best_state)
    test_loss, test_acc = eval_loop(model, test_loader, criterion, device)
    print(f"[INFO] Test loss={test_loss:.4f} test_acc={test_acc:.4f}")

    out_obj = {
        "model_state": best_state,
        "model_cfg": {
            "input_dim": feat_dim,
            "conv_channels": 64,
            "conv_kernel": 3,
            "lstm_hidden": 128,
            "lstm_layers": 2,
            "attention_dim": 64,
            "num_classes": num_classes,
            "dropout": 0.2,
        },
        "scaler": scaler,
        "label_encoder": le,
        "selected_features": CSV_FEATURES,
        "feature_to_db_cols": FEATURE_TO_DB_COLS,
        "window_size": args.window_size,
        "stride": args.stride,
        "created_at": datetime.utcnow().isoformat() + "Z",
        "history": history,
        "test_acc": test_acc,
    }

    joblib.dump(out_obj, args.out)
    print(f"[INFO] Saved trained Conv-LSTM-Attention model to {args.out}")


if __name__ == "__main__":
    main()
