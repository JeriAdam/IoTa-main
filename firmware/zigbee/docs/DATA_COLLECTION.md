# Data Collection Guide

This document outlines what data to collect from your optimized Zigbee IoT setup including 1 door sensor, 1 motion detector, 1 temperature/humidity sensor, 1 smart bulb, and 1 smart plug.

## Device Capabilities Overview

### Aqara Door/Window Sensor (MCCGQ11LM) - 1 device

**Available Data:**

- `contact` - Door/window state ("true" = open, "false" = closed)
- `battery` - Battery percentage (0-100%)
- `voltage` - Battery voltage (mV)
- `linkquality` - Signal strength (0-254, higher is better)
- `device_temperature` - Internal sensor temperature (°C)

**Update Frequency:** Event-driven (immediate on state change)

**NOT Available:**

- Ambient/room temperature (this model has no ambient temp sensor)

**Routing:** End device (routes through innr Bulb or Hue Plug)

---

### SONOFF Motion Sensor (SNZB-03P) - 1 device

**Available Data:**

- `occupancy` - Motion detection state ("true" = motion detected, "false" = clear)
- `battery` - Battery percentage (0-100%)
- `battery_low` - Low battery warning (boolean)
- `tamper` - Tamper detection if sensor cover is opened (boolean)
- `linkquality` - Signal strength (0-254)

**Update Frequency:** Event-driven (< 5 seconds on motion detection)

**Detection Characteristics:**

- Detection range: Up to 6 meters
- Field of view: 110°
- Cool-down period: ~60 seconds between triggers (configurable)

**Routing:** End device (routes through innr Bulb or Hue Plug)

---

### innr Smart Bulb (A19 Zigbee) - 1 device

**Available Data:**

- `state` - Power state ("ON" or "OFF")
- `brightness` - Dimming level (0-254, where 254 = 100% brightness)
- `color_temp` - Color temperature in mireds (153-500, equivalent to ~6500K-2000K)
- `linkquality` - Signal strength (0-254)
- `update_available` - Firmware update availability (boolean)

**Update Frequency:** Event-driven (when state/brightness/color changes) + polling

**Control Capabilities:**

- On/off commands
- Brightness transitions (gradual dimming)
- Color temperature adjustments
- Scene/preset activation

**Network Role:** Router device (extends mesh network, forwards traffic for end devices)

---

### Aqara Temperature & Humidity Sensor (WSDCGQ11LM) - 1 device

**Available Data:**

- `temperature` - Ambient temperature (°C, resolution: 0.01°C)
- `humidity` - Relative humidity (%, resolution: 0.01%)
- `pressure` - Atmospheric pressure (hPa or kPa, model-dependent)
- `battery` - Battery percentage (0-100%)
- `voltage` - Battery voltage (mV)
- `linkquality` - Signal strength (0-254)

**Update Frequency:**

- Periodic: Every 5-10 minutes (even if no change)
- Event-driven: When temperature changes ≥ 0.5°C or humidity changes ≥ 5%

**Routing:** End device (routes through innr Bulb or Hue Plug)

---

### Philips Hue Smart Plug - 1 device

**Available Data:**

- `state` - Power state ("ON" or "OFF")
- `power` - Current power consumption (watts)
- `energy` - Cumulative energy usage (kWh, if supported)
- `linkquality` - Signal strength (0-254)
- `update_available` - Firmware update availability (boolean)

**Update Frequency:** Event-driven (state changes) + periodic power readings

**Network Role:** Primary router device (extends mesh network range, forwards traffic for end devices)

---

## Complete Data Collection Strategy

### Real-time MQTT Topics (Online Data)

#### **Aqara Door Sensor:**

```
zigbee2mqtt/Aqara_Door_Sensor/contact → true | false
zigbee2mqtt/Aqara_Door_Sensor/battery → 85 (percentage)
zigbee2mqtt/Aqara_Door_Sensor/voltage → 3000 (mV)
zigbee2mqtt/Aqara_Door_Sensor/linkquality → 185 (routed via innr Bulb or Hue Plug)
zigbee2mqtt/Aqara_Door_Sensor/device_temperature → 22.5 (°C)
```

**Example JSON Payload:**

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

**Data Insights:**

- **Contact state changes** → Entry/exit events, security monitoring
- **Battery trends** → Predict maintenance needs
- **Link quality fluctuations** → Network health, routing changes
- **Device temperature** → Sensor health monitoring

---

#### **SONOFF Motion Sensor:**

```
zigbee2mqtt/SONOFF_Motion/occupancy → true | false
zigbee2mqtt/SONOFF_Motion/battery → 98
zigbee2mqtt/SONOFF_Motion/battery_low → false
zigbee2mqtt/SONOFF_Motion/tamper → false
zigbee2mqtt/SONOFF_Motion/linkquality → 180 (routed via innr Bulb or Hue Plug)
```

**Example JSON Payload:**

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

**Data Insights:**

- **Occupancy patterns** → Room usage analysis, privacy inference research
- **Detection frequency** → Activity levels, anomaly detection
- **Tamper events** → Physical security breaches
- **Cool-down timing** → Sensor behavior validation

---

#### **innr Smart Bulb:**

```
zigbee2mqtt/innr_Bulb/state → "ON" | "OFF"
zigbee2mqtt/innr_Bulb/brightness → 127 (0-254 scale)
zigbee2mqtt/innr_Bulb/color_temp → 370 (mireds, ~2700K)
zigbee2mqtt/innr_Bulb/linkquality → 254
```

**Example JSON Payload:**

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

**Data Insights:**

- **On/off patterns** → Usage habits, circadian rhythm analysis
- **Brightness changes** → User preferences, automation triggers
- **Color temperature** → Time-of-day patterns, sleep/wake cycles
- **Router performance** → Traffic forwarding for end devices

---

#### **Aqara Temperature & Humidity Sensor:**

```
zigbee2mqtt/Aqara_TempHum/temperature → 22.35 (°C)
zigbee2mqtt/Aqara_TempHum/humidity → 45.20 (%)
zigbee2mqtt/Aqara_TempHum/pressure → 1013.25 (hPa)
zigbee2mqtt/Aqara_TempHum/battery → 88
zigbee2mqtt/Aqara_TempHum/voltage → 2950
zigbee2mqtt/Aqara_TempHum/linkquality → 175 (routed via innr Bulb or Hue Plug)
```

**Example JSON Payload:**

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

**Data Insights:**

- **Temperature trends** → HVAC efficiency, occupancy inference
- **Humidity patterns** → Comfort monitoring, mold risk detection
- **Pressure changes** → Weather correlation, altitude validation
- **Periodic reporting** → Reliable time-series data for ML training

---

#### **Philips Hue Smart Plug:**

```
zigbee2mqtt/Hue_Plug/state → "ON" | "OFF"
zigbee2mqtt/Hue_Plug/power → 45.3 (watts)
zigbee2mqtt/Hue_Plug/energy → 2.45 (kWh cumulative)
zigbee2mqtt/Hue_Plug/linkquality → 254
```

**Example JSON Payload:**

```json
{
    "state": "ON",
    "power": 45.3,
    "energy": 2.45,
    "linkquality": 254,
    "update_available": false,
    "last_seen": "2025-10-22T14:37:00.345Z"
}
```

**Data Insights:**

- **Power consumption** → Appliance identification, energy usage patterns
- **Energy accumulation** → Cost analysis, usage trends
- **State changes** → Automation triggers, user behavior
- **Router performance** → Primary mesh extender, critical routing node

---

#### **System-Level Metadata (Added by Zigbee2MQTT):**

- `timestamp` - Message generation time (ISO 8601 format)
- `elapsed` - Time since last update (ms)
- `last_seen` - Last communication timestamp
- Topic hierarchy for device identification
- JSON payload structure

---

## Offline Data (Logs & Analysis)

### 1. Zigbee2MQTT Logs (`~/zigbee2mqtt/data/log/`)

**What to Collect:**

- Device join/leave events
- Pairing attempts and failures
- Serial port communication errors
- Network stability warnings
- Route discovery and optimization
- Firmware update events
- Message retry attempts
- Router discovery and selection

**Example Log Entries:**

```
[2025-10-22 14:35:00] info: Device 'Aqara_Door_Sensor' joined the network
[2025-10-22 14:35:15] warn: Message to 'SONOFF_Motion' failed, retrying...
[2025-10-22 14:35:20] info: 'Aqara_TempHum' changed route to 'Hue_Plug'
[2025-10-22 14:35:45] debug: Router 'innr_Bulb' forwarded 15 messages
```

**Research Value:**

- Network stability patterns
- Device connectivity reliability
- Routing behavior under load
- Error rates for anomaly detection

---

### 2. Network Topology Data

**Current Topology (6 Devices):**

```
Coordinator (EFR32xG24)
├── Router: Hue_Plug (primary)
│   ├── End Device: Aqara_Door_Sensor
│   ├── End Device: SONOFF_Motion
│   └── End Device: Aqara_TempHum
└── Router: innr_Bulb (secondary)
    ├── End Device: Aqara_Door_Sensor (backup route)
    ├── End Device: SONOFF_Motion (backup route)
    └── End Device: Aqara_TempHum (backup route)
```

**What to Monitor:**

- **Direct connections:** Coordinator ↔ Routers
- **Routed connections:** End devices ↔ Preferred router
- Device routing table changes
- Router failover events (when primary router unavailable)
- Link quality trends over time
- Parent-child relationship stability

**Topology Metrics:**

- **Hop count:** End device → Router → Coordinator (2 hops)
- **Route preference:** Which router does each end device prefer?
- **Failover time:** How long to switch routers during outages?
- **Load balancing:** Are end devices evenly distributed across routers?

---

### 3. Performance Metrics

**Message Latency:**

- Event detection → Coordinator → MQTT broker → Database
- Target: < 100ms for event-driven sensors
- Target: < 500ms for periodic sensors

**Message Loss Rate:**

- Per device: Sent messages vs received messages
- Critical threshold: > 5% loss indicates problems
- Correlation with link quality and routing

**Battery Drain Analysis:**

- Expected lifetime: Door/Motion sensors (2-3 years), TempHum (1-2 years)
- Abnormal drain indicators (attack simulation)
- Activity level vs battery consumption

**Router Performance:**

- Forwarding success rate (should be > 98%)
- Messages forwarded per hour
- Network congestion indicators (retry counts)

**Network Health:**

- Average link quality across all devices
- Retransmission counts per device
- Channel interference levels

---

### 4. Security & System Events

**Critical Events to Monitor:**

- Unauthorized join attempts (unknown devices trying to pair)
- Network key establishment during pairing
- Channel/PAN ID changes (potential interference attacks)
- Device reachability status changes (unexpected offline events)
- Tamper detection events (SONOFF Motion sensor cover opened)
- Firmware version mismatches
- Unusual message patterns (flooding, spoofing)

**Security Research Use Cases:**

- **Replay attack detection:** Duplicate message timestamps
- **Spoofing detection:** Unexpected device join attempts
- **DoS attacks:** Message flooding to specific devices
- **Router compromise:** Abnormal forwarding patterns
- **Privacy leakage:** Correlation between sensors (temp + motion + door = occupancy inference)

---

### 5. Device-Specific Analytics

#### **Door Sensor:**

- **Open/close frequency:** Normal pattern vs anomalies
- **Duration statistics:** How long doors stay open
- **Time-of-day patterns:** Entry/exit timing habits
- **Battery correlation:** Does frequent use drain faster?

#### **Motion Sensor:**

- **Detection frequency:** Events per hour/day
- **Cool-down behavior:** Time between detections
- **False positive rate:** Unexpected triggers
- **Occupancy inference:** Combine with door sensor for room-level tracking

#### **Temperature/Humidity Sensor:**

- **Environmental trends:** Daily/weekly patterns
- **Occupancy correlation:** Temperature changes when people present
- **HVAC response:** Heating/cooling system behavior
- **Weather correlation:** Pressure changes vs outdoor conditions

#### **Smart Bulb:**

- **On-time statistics:** Total hours per day
- **Dimming patterns:** User preferences over time
- **Color temperature changes:** Circadian rhythm tracking
- **Router load:** How many messages forwarded for end devices

#### **Smart Plug:**

- **Power consumption patterns:** Connected appliance identification
- **Energy trends:** Daily/weekly usage
- **State change frequency:** Manual vs automated control
- **Router load:** Primary mesh extender performance
