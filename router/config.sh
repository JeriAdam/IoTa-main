#!/bin/bash

# Network capture configuration
INTERFACE="eth0"
CAPTURE_DURATION=60  # seconds
BUFFER_SIZE=100      # MB for tcpdump

# Backend API
BACKEND_URL="http://localhost:4000/api/pcap/upload"

STORAGE_DIR="/home/pi/iota-pcap"
MAX_RETRIES=3
RETRY_DELAY=30       # seconds

# Logging
LOG_FILE="${STORAGE_DIR}/capture.log"
LOG_LEVEL="INFO"
