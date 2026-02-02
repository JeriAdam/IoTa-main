#!/bin/bash

# PCAP Capture and Upload Script for Raspberry Pi
# This script continuously captures network traffic and uploads to backend server

set -euo pipefail

# Load configuration
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/config.sh"

# Ensure buffer directory exists
mkdir -p "${STORAGE_DIR}"

# Logging function
log() {
    local level="$1"
    shift
    local message="$*"
    local timestamp=$(date '+%Y-%m-%d %H:%M:%S')
    echo "[${timestamp}] [${level}] ${message}" | tee -a "${LOG_FILE}"
    
    # Also log to syslog
    logger -t pcap-capture "[${level}] ${message}"
}

# Upload PCAP file to backend with retry logic
upload_pcap() {
    local pcap_file="$1"
    local attempt=1

    while [ ${attempt} -le ${MAX_RETRIES} ]; do
        log "INFO" "Uploading ${pcap_file} (attempt ${attempt}/${MAX_RETRIES})..."

        # Use curl to upload the file
        http_code=$(curl -s -w "%{http_code}" -o /tmp/upload_response.txt \
            -X POST "${BACKEND_URL}" \
            -F "pcap=@${pcap_file}")

        if [ "${http_code}" -eq 200 ] || [ "${http_code}" -eq 201 ]; then
            log "INFO" "Successfully uploaded ${pcap_file}"
            rm -f "${pcap_file}"
            return 0
        else
            log "WARN" "Upload failed with HTTP ${http_code}. Response: $(cat /tmp/upload_response.txt)"

            if [ ${attempt} -lt ${MAX_RETRIES} ]; then
                local delay=$((RETRY_DELAY * attempt))
                log "INFO" "Retrying in ${delay} seconds..."
                sleep ${delay}
            fi
        fi

        attempt=$((attempt + 1))
    done

    log "ERROR" "Failed to upload ${pcap_file} after ${MAX_RETRIES} attempts"
    return 1
}

# Main capture loop
main() {
    log "INFO" "Starting PCAP capture service on interface ${INTERFACE}"
    log "INFO" "Capture duration: ${CAPTURE_DURATION}s, Backend: ${BACKEND_URL}"

    # Check if interface exists
    if ! ip link show "${INTERFACE}" &>/dev/null; then
        log "ERROR" "Network interface ${INTERFACE} not found"
        exit 1
    fi

    # Check if tcpdump is installed
    if ! command -v tcpdump &>/dev/null; then
        log "ERROR" "tcpdump not found. Please install: sudo apt install tcpdump"
        exit 1
    fi

    # Capture loop
    while true; do
        # Generate filename with timestamp
        local timestamp=$(date '+%Y%m%d_%H%M%S')
        local pcap_file="${STORAGE_DIR}/capture_${timestamp}.pcap"

        log "INFO" "Starting capture to ${pcap_file}"

        # Capture packets for specified duration
        # -i: interface
        # -w: write to file
        # -G: rotate file every N seconds
        # -W: number of files (1 = single file, no rotation within this call)
        # -B: buffer size in KB (increase to reduce packet drops)
        timeout ${CAPTURE_DURATION} tcpdump -i "${INTERFACE}" \
            -w "${pcap_file}" \
            -B $((BUFFER_SIZE * 1024)) \
            2>&1 | while read line; do
                log "DEBUG" "tcpdump: ${line}"
            done || true

        # Check if file was created and has content
        if [ -f "${pcap_file}" ] && [ -s "${pcap_file}" ]; then
            local file_size=$(du -h "${pcap_file}" | cut -f1)
            log "INFO" "Capture completed: ${pcap_file} (${file_size})"

            # Upload in background to not block capture
            upload_pcap "${pcap_file}" &
        else
            log "WARN" "Capture file ${pcap_file} is empty or doesn't exist"
        fi

        rm -f "${pcap_file}"
    done
}

# Trap signals for graceful shutdown
trap 'log "INFO" "Received shutdown signal. Stopping..."; exit 0' SIGINT SIGTERM

# Start main loop
main
