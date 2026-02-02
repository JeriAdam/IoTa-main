# MQTT to Backend Forwarder

This service runs on the Raspberry Pi MQTT broker and listens for sensor data messages, forwarding them to the backend API.

## Overview

The MQTT broker runs locally on the Raspberry Pi at `127.0.0.1:1883`. This service subscribes to sensor topics and forwards incoming data to the cloud-hosted backend API endpoint, which then inserts the data into the PostgreSQL database.

**Architecture Change**: The database port is no longer exposed. Only the backend API is accessible from edge devices. This service now uses HTTP fetch to communicate with the backend instead of direct database access.

## Prerequisites

- Node.js v18+ installed on Raspberry Pi
- MQTT broker (Mosquitto) running on the Pi
- Network connectivity to reach the backend API
- Backend API running and accessible
- Repository cloned on the Raspberry Pi

## Installation

1. Clone the repository on your Raspberry Pi (if not already done):

```bash
git clone <repository-url>
cd iota
```

2. Navigate to the MQTT firmware directory and install dependencies:

```bash
cd firmware/sensors_mqtt
npm install
```

This directory has its own minimal `package.json` with only the dependencies needed for the MQTT forwarder (no backend dependencies like Prisma, Express, etc.).

3. Configure the backend URL in the root `.env` file:

```bash
# Add to ../../.env
BACKEND_URL=http://<backend-host>:4000
```

Replace `<backend-host>` with your backend server's IP address or domain.

## Running

From the `firmware/sensors_mqtt` directory:

```sh
npm start
# or
npx tsx mqtt-db-inserter.ts
```

## Message Format

The service expects MQTT messages in the following JSON format:

```json
{
    "device_id": "sensor_001",
    "device_name": "BH1750 Light Sensor",
    "device_type": "BH1750",
    "metric_name": "light_intensity",
    "metric_value": 350.5,
    "unit": "lux",
    "location": "Living Room"
}
```

**Required fields**:

- `device_id`: Unique identifier for the device
- `metric_name`: Name of the metric being measured
- `metric_value`: Numeric value of the measurement

**Optional fields**:

- `device_name`: Human-readable device name (defaults to device_id)
- `device_type`: Type/model of the device
- `unit`: Unit of measurement
- `location`: Physical location of the device

## How It Works

1. Service connects to local MQTT broker at `127.0.0.1:1883`
2. Subscribes to all sensor topics matching `/sensors/#`
3. When a message is received:
    - Validates required fields (device_id, metric_name, metric_value)
    - Transforms the data into standardized API payload format
    - Sends HTTP POST request to `${BACKEND_URL}/api/sensor`
    - Backend API handles device creation and sensor reading insertion
4. Logs success or error responses from the API

## Testing

Send a test message using mosquitto_pub:

```bash
mosquitto_pub -h 127.0.0.1 -t /sensors/test -m '{
  "device_id": "test_sensor_001",
  "device_name": "Test BH1750 Sensor",
  "device_type": "BH1750",
  "metric_name": "light_intensity",
  "metric_value": 350.5,
  "unit": "lux",
  "location": "Test Lab"
}'
```

Check the logs to verify:

1. Message was received by the MQTT client
2. API request was sent successfully
3. Backend responded with status "ok"
