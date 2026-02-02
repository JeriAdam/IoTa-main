#!/usr/bin/env python3
"""
CICFlowMeter-based PCAP feature extractor for IOTA pipeline.
Extracts flow-based features using the Java CICFlowMeter and returns them as JSON records for database insertion.
"""

import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any, Dict, List

import numpy as np
import pandas as pd
from dateutil import tz


def extract_features(pcap_path: str) -> Dict[str, Any]:
    """
    Extract flow-based features using CICFlowMeter (Java version) and return as JSON records.

    Args:
        pcap_path: Path to PCAP file

    Returns:
        Dictionary with status, flow count, and records array
    """
    try:
        # Validate input file exists
        pcap_file = Path(pcap_path)
        if not pcap_file.exists():
            return {"status": "error", "error": f"PCAP file not found: {pcap_path}"}

        # Create a temporary output directory for CSV
        temp_dir = tempfile.mkdtemp()

        # Get absolute path to CICFlowMeter binary (find git repo root)
        repo_root = subprocess.run(
            ["git", "rev-parse", "--show-toplevel"],
            capture_output=True,
            text=True,
            check=True,
        ).stdout.strip()
        cfm_bin = Path(repo_root) / "backend" / "CICFlowMeter" / "bin" / "cfm"

        if not cfm_bin.exists():
            return {
                "status": "error",
                "error": f"CICFlowMeter binary not found at: {cfm_bin}",
            }

        # Convert paths to absolute paths
        pcap_abs = str(pcap_file.resolve())
        temp_abs = str(Path(temp_dir).resolve()) + "/"

        # Run CICFlowMeter
        try:
            result = subprocess.run(
                [str(cfm_bin), pcap_abs, temp_abs],
                capture_output=True,
                text=True,
                timeout=120,  # 2 minute timeout
                cwd=str(
                    cfm_bin.parent
                ),  # Run from bin directory to ensure library paths work
            )

            if result.returncode != 0:
                return {
                    "status": "error",
                    "error": f"CICFlowMeter failed: {result.stderr}",
                }
        except subprocess.TimeoutExpired:
            return {
                "status": "error",
                "error": "CICFlowMeter timed out after 120 seconds",
            }
        except Exception as e:
            return {"status": "error", "error": f"Failed to run CICFlowMeter: {str(e)}"}

        # Find the output CSV file (CICFlowMeter creates <filename>_Flow.csv)
        csv_files = list(Path(temp_dir).glob("*_Flow.csv"))

        if len(csv_files) == 0:
            # No flows were extracted (could be UDP-only traffic, incomplete flows, etc.)
            shutil.rmtree(temp_dir)
            return {"status": "success", "flows": 0, "records": None}

        output_csv = csv_files[0]

        # Check if CSV has content
        if output_csv.stat().st_size == 0:
            shutil.rmtree(temp_dir)
            return {"status": "success", "flows": 0, "records": None}

        # Read the CSV output
        try:
            df = pd.read_csv(output_csv)
        except pd.errors.EmptyDataError:
            # CSV exists but has no data
            shutil.rmtree(temp_dir)
            return {"status": "success", "flows": 0, "records": None}

        # Cleanup temp directory
        shutil.rmtree(temp_dir)

        if len(df) == 0:
            return {"status": "success", "flows": 0, "records": None}

        # Map CICFlowMeter columns to database schema
        df_mapped = map_to_schema(df)

        # Convert timestamps to ISO format strings for JSON serialization
        if "timestamp" in df_mapped.columns:
            df_mapped["timestamp"] = pd.to_datetime(df_mapped["timestamp"]).dt.strftime(
                "%Y-%m-%dT%H:%M:%S.%fZ"
            )

        # Replace NaN and Infinity values with None for JSON serialization
        df_mapped = df_mapped.replace([np.nan, np.inf, -np.inf], None)

        # Convert to list of dictionaries (JSON-serializable records)
        records: List[Dict[str, Any]] = df_mapped.to_dict("records")

        return {"status": "success", "flows": len(df), "records": records}

    except Exception as e:
        return {"status": "error", "error": str(e)}


def map_to_schema(df: pd.DataFrame) -> pd.DataFrame:
    """
    Map CICFlowMeter output columns to the database schema.

    CICFlowMeter column names may vary slightly. This function normalizes them.
    Java version outputs standard column names.
    """
    columns = {}

    # Timestamp - extract from CICFlowMeter CSV if available
    # CICFlowMeter (Java tool) outputs timestamps in the system's local timezone.
    # We convert to UTC for consistency with Zeek timestamps.
    #
    # Expected format: "dd/MM/yyyy HH:mm:ss" or ISO format
    # Example: "05/06/2020 14:39:59" (local) -> "2020-06-05T14:39:59.000Z" (UTC)
    timestamp_value = df.get("Timestamp", None)
    if timestamp_value is not None:
        try:
            # Parse timestamp - CICFlowMeter outputs in system's local timezone
            parsed_ts = pd.to_datetime(timestamp_value)

            # Convert from local timezone to UTC for consistency with Zeek
            if parsed_ts.dt.tz is None:
                # Use dateutil's tzlocal to get system timezone automatically
                local_tz = tz.tzlocal()
                columns["timestamp"] = parsed_ts.dt.tz_localize(local_tz).dt.tz_convert(
                    "UTC"
                )
            else:
                # Already has timezone info, just convert to UTC
                columns["timestamp"] = parsed_ts.dt.tz_convert("UTC")
        except (ValueError, TypeError) as e:
            # Fallback to current time if parsing fails
            print(
                f"Warning: Failed to parse timestamp, using current UTC time. Error: {e}",
                file=sys.stderr,
            )
            columns["timestamp"] = pd.Timestamp.now(tz="UTC")
    else:
        # Fallback to current UTC time if timestamp column not found
        columns["timestamp"] = pd.Timestamp.now(tz="UTC")

    # Flow identifiers
    columns["flow_id"] = df.get("Flow ID", None)
    columns["src_ip"] = df.get("Src IP", df.get("Source IP", None))
    columns["src_port"] = df.get("Src Port", df.get("Source Port", None))
    columns["dst_ip"] = df.get("Dst IP", df.get("Destination IP", None))
    columns["dst_port"] = df.get("Dst Port", df.get("Destination Port", None))
    columns["protocol"] = df.get("Protocol", None)

    # Flow timing
    columns["flow_duration"] = df.get("Flow Duration", None)

    # Packet counts
    columns["total_fwd_packets"] = df.get(
        "Total Fwd Packet", df.get("Total Fwd Packets", None)
    )
    columns["total_bwd_packets"] = df.get(
        "Total Bwd packets", df.get("Total Bwd Packets", None)
    )

    # Packet length statistics
    columns["total_length_fwd_packets"] = df.get(
        "Total Length of Fwd Packet", df.get("Total Length of Fwd Packets", None)
    )
    columns["total_length_bwd_packets"] = df.get(
        "Total Length of Bwd Packet", df.get("Total Length of Bwd Packets", None)
    )
    columns["fwd_packet_length_max"] = df.get("Fwd Packet Length Max", None)
    columns["fwd_packet_length_min"] = df.get("Fwd Packet Length Min", None)
    columns["fwd_packet_length_mean"] = df.get("Fwd Packet Length Mean", None)
    columns["fwd_packet_length_std"] = df.get("Fwd Packet Length Std", None)
    columns["bwd_packet_length_max"] = df.get("Bwd Packet Length Max", None)
    columns["bwd_packet_length_min"] = df.get("Bwd Packet Length Min", None)
    columns["bwd_packet_length_mean"] = df.get("Bwd Packet Length Mean", None)
    columns["bwd_packet_length_std"] = df.get("Bwd Packet Length Std", None)

    # Flow rate
    columns["flow_bytes_per_s"] = df.get("Flow Bytes/s", None)
    columns["flow_packets_per_s"] = df.get("Flow Packets/s", None)

    # Inter-Arrival Time statistics
    columns["flow_iat_mean"] = df.get("Flow IAT Mean", None)
    columns["flow_iat_std"] = df.get("Flow IAT Std", None)
    columns["flow_iat_max"] = df.get("Flow IAT Max", None)
    columns["flow_iat_min"] = df.get("Flow IAT Min", None)
    columns["fwd_iat_total"] = df.get("Fwd IAT Total", None)
    columns["fwd_iat_mean"] = df.get("Fwd IAT Mean", None)
    columns["fwd_iat_std"] = df.get("Fwd IAT Std", None)
    columns["fwd_iat_max"] = df.get("Fwd IAT Max", None)
    columns["fwd_iat_min"] = df.get("Fwd IAT Min", None)
    columns["bwd_iat_total"] = df.get("Bwd IAT Total", None)
    columns["bwd_iat_mean"] = df.get("Bwd IAT Mean", None)
    columns["bwd_iat_std"] = df.get("Bwd IAT Std", None)
    columns["bwd_iat_max"] = df.get("Bwd IAT Max", None)
    columns["bwd_iat_min"] = df.get("Bwd IAT Min", None)

    # TCP flags
    columns["fwd_psh_flags"] = df.get("Fwd PSH Flags", None)
    columns["bwd_psh_flags"] = df.get("Bwd PSH Flags", None)
    columns["fwd_urg_flags"] = df.get("Fwd URG Flags", None)
    columns["bwd_urg_flags"] = df.get("Bwd URG Flags", None)
    columns["fin_flag_count"] = df.get("FIN Flag Count", df.get("FIN Flag Cnt", None))
    columns["syn_flag_count"] = df.get("SYN Flag Count", df.get("SYN Flag Cnt", None))
    columns["rst_flag_count"] = df.get("RST Flag Count", df.get("RST Flag Cnt", None))
    columns["psh_flag_count"] = df.get("PSH Flag Count", df.get("PSH Flag Cnt", None))
    columns["ack_flag_count"] = df.get("ACK Flag Count", df.get("ACK Flag Cnt", None))
    columns["urg_flag_count"] = df.get("URG Flag Count", df.get("URG Flag Cnt", None))
    columns["cwe_flag_count"] = df.get("CWR Flag Count", df.get("CWE Flag Count", None))
    columns["ece_flag_count"] = df.get("ECE Flag Count", None)

    # Header lengths
    columns["fwd_header_length"] = df.get("Fwd Header Length", None)
    columns["bwd_header_length"] = df.get("Bwd Header Length", None)

    # Packets per second
    columns["fwd_packets_per_s"] = df.get("Fwd Packets/s", None)
    columns["bwd_packets_per_s"] = df.get("Bwd Packets/s", None)

    # Packet length statistics (overall)
    columns["packet_length_min"] = df.get(
        "Packet Length Min", df.get("Min Packet Length", None)
    )
    columns["packet_length_max"] = df.get(
        "Packet Length Max", df.get("Max Packet Length", None)
    )
    columns["packet_length_mean"] = df.get("Packet Length Mean", None)
    columns["packet_length_std"] = df.get("Packet Length Std", None)
    columns["packet_length_variance"] = df.get("Packet Length Variance", None)

    # Flow ratios and averages
    columns["down_up_ratio"] = df.get("Down/Up Ratio", None)
    columns["average_packet_size"] = df.get(
        "Average Packet Size", df.get("Avg Packet Size", None)
    )
    columns["fwd_segment_size_avg"] = df.get(
        "Fwd Segment Size Avg", df.get("Fwd Seg Size Avg", None)
    )
    columns["bwd_segment_size_avg"] = df.get(
        "Bwd Segment Size Avg", df.get("Bwd Seg Size Avg", None)
    )

    # Bulk transfer
    columns["fwd_bytes_bulk_avg"] = df.get("Fwd Bytes/Bulk Avg", None)
    columns["fwd_packets_bulk_avg"] = df.get(
        "Fwd Packet/Bulk Avg", df.get("Fwd Packets/Bulk Avg", None)
    )
    columns["fwd_bulk_rate_avg"] = df.get("Fwd Bulk Rate Avg", None)
    columns["bwd_bytes_bulk_avg"] = df.get("Bwd Bytes/Bulk Avg", None)
    columns["bwd_packets_bulk_avg"] = df.get(
        "Bwd Packet/Bulk Avg", df.get("Bwd Packets/Bulk Avg", None)
    )
    columns["bwd_bulk_rate_avg"] = df.get("Bwd Bulk Rate Avg", None)

    # Subflow features
    columns["subflow_fwd_packets"] = df.get("Subflow Fwd Packets", None)
    columns["subflow_fwd_bytes"] = df.get("Subflow Fwd Bytes", None)
    columns["subflow_bwd_packets"] = df.get("Subflow Bwd Packets", None)
    columns["subflow_bwd_bytes"] = df.get("Subflow Bwd Bytes", None)

    # Window sizes
    columns["fwd_init_win_bytes"] = df.get(
        "FWD Init Win Bytes", df.get("Fwd Init Win Bytes", None)
    )
    columns["bwd_init_win_bytes"] = df.get("Bwd Init Win Bytes", None)

    # Active data packets
    columns["fwd_act_data_packets"] = df.get(
        "Fwd Act Data Pkts", df.get("Fwd Act Data Packets", None)
    )
    columns["fwd_seg_size_min"] = df.get("Fwd Seg Size Min", None)

    # Active/Idle time statistics
    columns["active_mean"] = df.get("Active Mean", None)
    columns["active_std"] = df.get("Active Std", None)
    columns["active_max"] = df.get("Active Max", None)
    columns["active_min"] = df.get("Active Min", None)
    columns["idle_mean"] = df.get("Idle Mean", None)
    columns["idle_std"] = df.get("Idle Std", None)
    columns["idle_max"] = df.get("Idle Max", None)
    columns["idle_min"] = df.get("Idle Min", None)

    # Label - sanitize placeholder values to None
    label_series = df.get("Label", None)
    if label_series is not None:
        # Replace "NeedManualLabel" placeholder with None
        label_series = label_series.replace("NeedManualLabel", None)
    columns["label"] = label_series

    # Create DataFrame from dictionary
    return pd.DataFrame(columns)


def main():
    """Main entry point for command-line execution."""
    if len(sys.argv) < 2:
        print(
            json.dumps(
                {
                    "status": "error",
                    "error": "Usage: cicflowmeter-extractor.py <pcap_file>",
                }
            )
        )
        sys.exit(1)

    pcap_path = sys.argv[1]

    result = extract_features(pcap_path)
    print(json.dumps(result))

    if result["status"] == "error":
        sys.exit(1)


if __name__ == "__main__":
    main()
