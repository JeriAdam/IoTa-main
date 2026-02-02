# Zigbee2MQTT to Backend Forwarder

This service runs on the Raspberry Pi running Zigbee2MQTT and listens for device messages, forwarding them to the backend API.

## Overview

Zigbee2MQTT publishes device data to a local MQTT broker at `127.0.0.1:1883`. This service subscribes to all device topics and forwards sensor readings to the cloud-hosted backend API, which then inserts the data into the PostgreSQL database.

**Architecture Change**: The database port is no longer exposed. Only the backend API is accessible from edge devices. This service now uses HTTP fetch to communicate with the backend instead of direct database access.

## Prerequisites

- Node.js v18+ installed on Raspberry Pi
- Zigbee2MQTT running on the Pi (see [COORDINATOR-RASPBERRY-SETUP.md](docs/COORDINATOR-RASPBERRY-SETUP.md))
- MQTT broker (Mosquitto) running on the Pi
- Network connectivity to reach the backend API
- Backend API running and accessible
- Repository cloned on the Raspberry Pi

## How It Works

### Zigbee2MQTT Topic Structure

Zigbee2MQTT publishes messages in the format: `zigbee2mqtt/DeviceName`

Example topics:

- `zigbee2mqtt/Aqara_Door_Sensor`
- `zigbee2mqtt/SONOFF_Motion`
- `zigbee2mqtt/Aqara_TempHum`
- `zigbee2mqtt/innr_Bulb`
- `zigbee2mqtt/Hue_Plug`

### Supported Metrics

The script automatically extracts and stores the following metrics from Zigbee devices:

**Environmental Sensors:**

- `temperature` (°C)
- `humidity` (%)
- `pressure` (hPa)

**Battery-Powered Devices:**

- `battery` (%)
- `voltage` (mV)
- `battery_low` (boolean → 0/1)

**Network Metrics:**

- `linkquality` (0-254)
- `device_temperature` (°C)

**Smart Lights:**

- `state` (ON/OFF → 1/0)
- `brightness` (0-254)
- `color_temp` (mireds)

**Smart Plugs:**

- `state` (ON/OFF → 1/0)
- `power` (W)
- `energy` (kWh)
- `current` (A)

**Sensors:**

- `contact` (door/window: open/closed → 1/0)
- `occupancy` (motion: detected/clear → 1/0)
- `tamper` (boolean → 0/1)
- `water_leak` (boolean → 0/1)

See [DATA_COLLECTION.md](docs/DATA_COLLECTION.md) for detailed device capabilities and data collection strategy.

## Installation

1. Ensure the repository is cloned on your Raspberry Pi:

```bash
git clone <repository-url>
cd iota
```

2. Navigate to the Zigbee firmware directory and install dependencies:

```bash
cd firmware/zigbee
npm install
```

This directory has its own minimal `package.json` with only the dependencies needed for the Zigbee forwarder (no backend dependencies like Prisma, Express, etc.).

3. Configure the backend URL in the root `.env` file:

```bash
# Add to ../../.env
BACKEND_URL=http://<backend-host>:4000
```

Replace `<backend-host>` with your backend server's IP address or domain.

## Running the Service

From the `firmware/zigbee` directory:

```bash
npm start
# or
npx tsx zigbee2mqtt-db-inserter.ts
```

## Message Format Examples

### Temperature & Humidity Sensor (Aqara WSDCGQ11LM)

Topic: `zigbee2mqtt/Aqara_TempHum`

```json
{
    "temperature": 22.35,
    "humidity": 45.2,
    "pressure": 1013.25,
    "battery": 88,
    "voltage": 2950,
    "linkquality": 175,
    "last_seen": "2025-10-22T14:36:30.012Z"
}
```

Creates 6 separate sensor readings: temperature, humidity, pressure, battery, voltage, linkquality

### Door/Window Sensor (Aqara MCCGQ11LM)

Topic: `zigbee2mqtt/Aqara_Door_Sensor`

```json
{
    "contact": false,
    "battery": 85,
    "voltage": 3000,
    "linkquality": 185,
    "device_temperature": 22.5,
    "last_seen": "2025-10-22T14:35:22.123Z"
}
```

Boolean `contact` is stored as 0 (closed) or 1 (open)

### Motion Sensor (SONOFF SNZB-03P)

Topic: `zigbee2mqtt/SONOFF_Motion`

```json
{
    "occupancy": true,
    "battery": 98,
    "battery_low": false,
    "tamper": false,
    "linkquality": 180,
    "last_seen": "2025-10-22T14:35:45.456Z"
}
```

Boolean fields stored as 0/1 values

### Smart Bulb (innr A19)

Topic: `zigbee2mqtt/innr_Bulb`

```json
{
    "state": "ON",
    "brightness": 127,
    "color_temp": 370,
    "linkquality": 254,
    "update_available": false,
    "last_seen": "2025-10-22T14:36:10.789Z"
}
```

State "ON" stored as 1, "OFF" as 0

### Smart Plug (Philips Hue)

Topic: `zigbee2mqtt/Hue_Plug`

```json
{
    "state": "ON",
    "power": 45.3,
    "energy": 2.45,
    "linkquality": 254,
    "last_seen": "2025-10-22T14:37:00.345Z"
}
```

## Testing

### Test with mosquitto_pub

Simulate a temperature sensor reading:

```bash
mosquitto_pub -h 127.0.0.1 -t zigbee2mqtt/Test_Sensor -m '{
  "temperature": 23.5,
  "humidity": 50.0,
  "battery": 95,
  "linkquality": 200
}'
```

Simulate a door sensor:

```bash
mosquitto_pub -h 127.0.0.1 -t zigbee2mqtt/Test_Door -m '{
  "contact": true,
  "battery": 90,
  "linkquality": 180
}'
```

Check the inserter logs to verify messages are being received and forwarded to the backend API.

## How It Works

1. Service connects to local Zigbee2MQTT MQTT broker at `127.0.0.1:1883`
2. Subscribes to all device topics matching `zigbee2mqtt/+` (excluding bridge topics)
3. When a device message is received:
    - Extracts device name from the topic
    - Parses metrics from the Zigbee2MQTT payload
    - Converts each metric to standardized API payload format
    - Sends HTTP POST request to `${BACKEND_URL}/api/sensor` for each metric
    - Backend API handles device creation and sensor reading insertion
4. Logs success or error responses from the API

### Adding New Device Types

If you add new Zigbee devices with different metrics, update the `metricMapping` or `booleanMapping` objects in `zigbee2mqtt-db-inserter.ts`:

```typescript
const metricMapping: Record<string, { unit: string | null }> = {
    temperature: { unit: "°C" },
    // Add new metrics here
    illuminance: { unit: "lux" },
    co2: { unit: "ppm" },
};
```

## Architecture Notes

This service runs on the Raspberry Pi because:

- Zigbee2MQTT publishes to a local MQTT broker (127.0.0.1)
- Direct access to the local broker is required
- The backend API is cloud-hosted and cannot access localhost on the Pi
- This provides a bridge between local Zigbee device messages and the cloud backend

**Security**: The database is not exposed to edge devices. All database operations are handled by the backend API with proper validation and error handling.

## Related Documentation

- [COORDINATOR-RASPBERRY-SETUP.md](docs/COORDINATOR-RASPBERRY-SETUP.md) - Zigbee2MQTT setup guide
- [DATA_COLLECTION.md](docs/DATA_COLLECTION.md) - Device capabilities and data collection strategy
- [DEVICES.md](docs/DEVICES.md) - List of Zigbee devices and their specifications
- [TROUBLESHOOT.md](docs/TROUBLESHOOT.md) - Zigbee troubleshooting guide
