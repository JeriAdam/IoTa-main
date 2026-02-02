# Zigbee

## Device Summary & Rationale

For this research module, we selected a minimal but diverse set of Zigbee devices to simulate a realistic smart home environment while providing varied data types and attack surfaces for security analysis. The chosen devices include a mix of sensors and actuators, with 2 routers for mesh redundancy and 1 of each sensor type for manageable complexity.

| Device Name                                 | Specifications                                                     | Purpose                                            | Type      | Reasons for Choosing                                                                                                                                                                                                          | Relevant CVEs/Attack Vectors                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Philips Hue Smart Plug**                  | Zigbee 3.0, AC powered (120V/15A), Router device                   | Primary repeater/router, power monitoring          | Consumer  | • Best-selling smart plug in North America • Acts as Zigbee router/repeater for mesh extension • Always-on device = continuous network traffic for IDS training • Power monitoring adds data diversity                        | **CVE-2020-6007**: Touchlink commissioning vulnerability allowing unauthorized control **Attack: Replay Attacks** - Capture and replay on/off commands **Attack: Man-in-the-Middle via Router Role** - Intercept traffic routed through plug **Attack: Network Key Extraction** - Exploit pairing process to extract network key         |
| **innr Smart Bulb (A19 Zigbee)**            | Zigbee 3.0, AC powered, Tunable white (2200K-6500K), Router device | Secondary router, lighting control, mesh extension | Consumer  | • Acts as Zigbee router (extends mesh) • Actuator device (controllable, not just sensors) • Generates command-based traffic (on/off/dim) • Different attack surface than sensors • Affordable and widely available            | **CVE-2020-6007**: Touchlink vulnerability (shared with Hue ecosystem) **Attack: Brightness Flooding** - Rapid dimming commands cause DoS **Attack: Color Temperature Manipulation** - Disrupt circadian rhythm/sleep patterns **Attack: Router Impersonation** - Fake router to intercept mesh traffic                                  |
| **Aqara Door/Window Sensor (MCCGQ11LM)**    | Zigbee 3.0, Battery-powered (CR1632), End device                   | Contact detection, binary state monitoring         | Consumer  | • Generates periodic sensor data • Battery-powered end device (different power profile) • Realistic IoT use case (home security) • Affordable • Event-driven traffic patterns                                                 | **Attack: Packet Injection/False Alert Spoofing** - Send fake "open" alerts to trigger false alarms **Attack: Eavesdropping** - Intercept unencrypted contact state changes **Attack: Jamming** - IEEE 802.15.4 radio interference to block alerts **Attack: Battery Drain** - Force excessive reporting to deplete battery              |
| **SONOFF Motion Sensor (SNZB-03P)**         | Zigbee 3.0, Battery-powered (CR2477), PIR sensor, End device       | Occupancy detection, motion monitoring             | Consumer  | • Security-critical device (intrusion detection) • Long battery life (3+ years) • Generates event-driven occupancy data                                                                                                       | **CVE-2021-32705**: Insecure default configuration in SONOFF devices **Attack: Motion Sensor Blinding** - Disable detection via radio interference **Attack: False Positive Injection** - Trigger false motion events remotely **Attack: Timing Analysis** - Infer occupancy patterns from traffic metadata                              |
| **Aqara Temp/Humidity Sensor (WSDCGQ11LM)** | Zigbee 3.0, Battery-powered (CR2032), End device                   | Environmental monitoring, continuous data          | Consumer  | • Continuous time-series data (vs binary events) • High-resolution readings (0.01°C, 0.01%) • Periodic reporting (every 5-10 min) • Multiple data types (temp, humidity, pressure) • Common in smart homes and industrial IoT | **Attack: Data Manipulation** - Inject false temperature/humidity readings **Attack: Privacy Leakage** - Infer occupancy from temperature patterns **Attack: Sensor Calibration Attack** - Manipulate readings to trigger false HVAC responses **Attack: Reporting Rate Manipulation** - Force high-frequency reporting to drain battery |
| **EFR32xG24 Pro Kit**                       | Zigbee 3.0 Coordinator, EZSP firmware v13-17, USB powered          | Central coordinator, network management            | Developer | • Silicon Labs reference hardware • EZSP protocol support for Zigbee2MQTT • Stable coordinator for research • Well-documented and community-supported                                                                         | **N/A** - Used as trusted coordinator (not attack target) **Note:** In real attacks, coordinators can be targeted via: • Coordinator jamming (DoS) • Network key extraction • Firmware exploitation                                                                                                                                      |

**Total Devices: 6** (2 Routers + 3 End Devices + 1 Coordinator)

## Architecture

```
┌───────────────────────────────────────────────────────────┐
│ ZIGBEE NETWORK (Optimized Topology)                       │
│                                                           │
│ ┌──────────────┐ ┌──────────────┐ ┌──────────────┐        │
│ │ Aqara Door   │ │ SONOFF       │ │ Aqara Temp/  │        │
│ │ Sensor       │ │ Motion       │ │ Humidity     │        │
│ │ (End Device) │ │ (End Device) │ │ (End Device) │        │
│ └──────┬───────┘ └──────┬───────┘ └──────┬───────┘        │
│        │                │                │                │
│        │        ┌───────┴────────┐       │                │
│        │        │                │       │                │
│        └────────┼────────────────┼───────┘                │
│                 │                │                        │
│         ┌───────▼──────┐ ┌───────▼───────┐                │
│         │ innr Smart   │ │ Hue Smart     │                │
│         │ Bulb         │ │ Plug          │                │
│         │ (Router)     │ │ (Router)      │                │
│         └───────┬──────┘ └───────┬───────┘                │
│                 │                │                        │
│                 └────────┬───────┘                        │
│                          │                                │
│              Zigbee Protocol (IEEE 802.15.4)              │
│                          │                                │
│                ┌─────────▼────────┐                       │
│                │  EFR32xG24       │                       │
│                │  Coordinator     │                       │
│                └─────────┬────────┘                       │
└──────────────────────────┼────────────────────────────────┘
                           │
                    UART Serial Link
                      (115200 baud)
                           │
┌──────────────────────────▼──────────────────────────────────┐
│ RASPBERRY PI (Central Gateway)                              │
│                                                             │
│ ┌────────────────────────────────────────────────────────┐  │
│ │ zigbee-herdsman (Node.js Library)                      │  │
│ │ Purpose: Parse Zigbee protocol into device events      │  │
│ │ Runs: Within Zigbee2MQTT process                       │  │
│ │ Communicates: Via /dev/ttyACM0 (serial port)           │  │
│ └─────────┬──────────────────────────────────────────────┘  │
│           │                                                 │
│           │ Internal Process (within Zigbee2MQTT)           │
│           │                                                 │
│ ┌─────────▼──────────────────────────────────────────────┐  │
│ │ Zigbee2MQTT (Node.js Application)                      │  │
│ │ Purpose: Convert device events to MQTT messages        │  │
│ │ Listens: Serial data from coordinator via herdsman     │  │
│ │ Publishes: JSON-formatted MQTT topics                  │  │
│ │ Example Topics:                                        │  │
│ │   - zigbee2mqtt/Aqara_Door_Sensor/state                │  │
│ │   - zigbee2mqtt/SONOFF_Motion/occupancy                │  │
│ │   - zigbee2mqtt/innr_Bulb/state                        │  │
│ │   - zigbee2mqtt/Aqara_TempHum/temperature              │  │
│ │   - zigbee2mqtt/Hue_Plug/state                         │  │
│ └─────────┬──────────────────────────────────────────────┘  │
│           │                                                 │
│           │ MQTT Protocol (Port 1883)                       │
│           │ Format: {"temperature": 22.5, "battery": 85}    │
│           │                                                 │
│ ┌─────────▼──────────────────────────────────────────────┐  │
│ │ Mosquitto (MQTT Broker)                                │  │
│ │ Purpose: Pub/Sub message routing                       │  │
│ │ Topics: zigbee2mqtt/#                                  │  │
│ │ Listening: localhost:1883                              │  │
│ └─────────┬──────────────────────────────────────────────┘  │
│           │                                                 │
└───────────┼─────────────────────────────────────────────────┘
            │
            │ MQTT over TCP/IP (Network Connection)
            │
┌───────────▼───────────────────────────────────────────────┐
│ BACKEND/STORAGE SERVER                                    │
│                                                           │
│ ┌──────────────────────────────────────────────────────┐  │
│ │ Data Collector / MQTT Subscriber                     │  │
│ │ Purpose: Ingest MQTT messages from Pi                │  │
│ │ Receives: JSON sensor data, network traffic logs     │  │
│ │ Stores: To database/time-series storage              │  │
│ └──────────┬───────────────────────────────────────────┘  │
│            │                                              │
│            ▼                                              │
│ ┌──────────────────────────────────────────────────────┐  │
│ │ Storage (Database)                                   │  │
│ │ Purpose: Persist sensor readings and logs            │  │
│ │ Data: Timestamped sensor values, IDS alerts          │  │
│ │ Query: Via API for visualization                     │  │
│ └──────────┬───────────────────────────────────────────┘  │
│            │                                              │
└────────────┼──────────────────────────────────────────────┘
             │
             │ Data Query API
             │
        ┌────▼────────────┐
        │Grafana Dashboard│
        │ Purpose:        │
        │ - Visualize     │
        │   sensor data   │
        │ - Network       │
        │   metrics       │
        │ - Security      │
        │   alerts        │
        └─────────────────┘
```

## Network Topology Benefits

This optimized 6-device configuration provides:

1. **Mesh Redundancy**: 2 routers ensure end devices have multiple routing paths
2. **Diverse Data Types**: Binary (door/motion), continuous (temp/humidity), and actuator (bulb/plug) data
3. **Manageable Scale**: Small enough to debug easily, large enough for realistic research
4. **Attack Surface Coverage**: Router attacks (bulb/plug), sensor attacks (door/motion/temp), and coordinator attacks

## Data Flow

1. **Zigbee Devices** → Zigbee protocol (IEEE 802.15.4) → **EFR32 Coordinator**
2. **EFR32 Coordinator** → UART/Serial (115200 baud) → **Raspberry Pi**
3. **zigbee-herdsman** → Parses Zigbee protocol → Device events
4. **Zigbee2MQTT** → Converts events → MQTT messages (JSON)
5. **Mosquitto MQTT Broker** → Routes messages → Backend Server
6. **Backend Data Collector** → Stores in database → **Grafana Dashboard**

## Component Architecture

| Component                                   | Purpose                                                                       | Data Reported                                                           |
| ------------------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| **Aqara Door/Window Sensor (MCCGQ11LM)**    | Detect door/window open/close state; report battery level and signal strength | Contact state (binary), battery %, link quality, voltage                |
| **SONOFF Motion Sensor (SNZB-03P)**         | Detect motion/occupancy; report battery status                                | Occupancy (binary), battery %, link quality, tamper detection           |
| **innr Smart Bulb (A19 Zigbee)**            | Controllable lighting; extend Zigbee mesh as repeater/router                  | On/off state, brightness (0-254), color temperature, link quality       |
| **Aqara Temp/Humidity Sensor (WSDCGQ11LM)** | Monitor environmental conditions; report battery status                       | Temperature (°C), humidity (%), pressure (hPa), battery %, link quality |
| **Philips Hue Smart Plug**                  | Extend Zigbee mesh range via primary repeater function; forward neighbor data | On/off state, power consumption (W), link quality, route information    |
| **EFR32xG24**                               | Receive and manage all wireless Zigbee traffic from devices                   | N/A (Coordinator)                                                       |
| **UART Serial**                             | Transport raw coordinator data to Pi (115200 baud)                            | N/A (Transport layer)                                                   |
| **zigbee-herdsman**                         | Parse Zigbee protocol into software device events                             | N/A (Parser library)                                                    |
| **Zigbee2MQTT**                             | Convert device events to MQTT messages (JSON)                                 | N/A (Converter service)                                                 |
| **Mosquitto**                               | Route and manage MQTT pub/sub message delivery                                | N/A (Message broker)                                                    |
| **Data Collector**                          | Subscribe to MQTT topics and persist data                                     | N/A (Data ingestion)                                                    |
| **Database**                                | Retain time-series sensor data for queries                                    | N/A (Storage)                                                           |
| **Grafana**                                 | Visualize metrics, anomalies, and security alerts                             | N/A (Visualization)                                                     |

## Quick Start (Raspberry Pi)

```bash
# First time setup
follow zigbee/docs/ZIGBEE_COORDINATOR_SETUP_GUIDE.md.md
```

```bash
# Daily Usage
cd ~/IoTa/firmware/zigbee
npm start
```

## Setup Instructions

For detailed setup instructions, see:

- `zigbee/docs/ZIGBEE_COORDINATOR_SETUP_GUIDE.md` - Initial Raspberry Pi setup
- `zigbee/docs/DEVICES.md` - Device pairing instructions

## Network Configuration

Current configuration see `zigbee/config/configuration.yaml`

## Data Collection

For detailed information on what data to collect, see `zigbee/docs/DATA_COLLECTION.md`

### Expected Data Types by Device

| Device Type       | Data Fields                                                     | Update Frequency               | Use Case                             |
| ----------------- | --------------------------------------------------------------- | ------------------------------ | ------------------------------------ |
| **Door Sensor**   | contact (bool), battery (%), linkquality, voltage (mV)          | Event-driven (open/close)      | Security monitoring, entry detection |
| **Motion Sensor** | occupancy (bool), battery (%), linkquality, tamper (bool)       | Event-driven (motion detected) | Occupancy detection, security        |
| **Temp/Humidity** | temperature (°C), humidity (%), pressure (hPa), battery (%)     | Periodic (5-10 min)            | Environmental monitoring, comfort    |
| **Smart Bulb**    | state (on/off), brightness (0-254), color_temp (K), linkquality | Command response               | Lighting control, mesh routing       |
| **Smart Plug**    | state (on/off), power (W), energy (kWh), linkquality            | Periodic (1-5 min)             | Power monitoring, mesh routing       |

## Troubleshooting

For common issues and fixes, see `zigbee/docs/TROUBLESHOOT.md`

## Research Use Cases

This optimized configuration supports:

1. **IDS Training**: Collect normal behavior patterns from diverse device types
2. **Attack Simulation**: Test router attacks (bulb/plug), sensor spoofing (door/motion), and data manipulation (temp/humidity)
3. **Network Analysis**: Study mesh routing patterns with 2-router topology
4. **Privacy Research**: Analyze occupancy inference from motion/door/temperature data
5. **Resource Constraints**: Evaluate battery drain attacks on end devices

## Scalability Notes

**Starting Small (Current Setup - 6 Devices)**

- Easier to debug and understand
- Sufficient for initial IDS development

**Scaling Up (Future Expansion)**
If needed, can later add:

- Additional sensors for redundancy validation
- More routers to test complex mesh topologies
- Attack devices (rogue coordinators, packet injectors)

**Recommendation**: Start with this 6-device setup, validate your IDS approach, then scale if research needs expand.

## Tools Used

- **Zigbee2MQTT** (v1.X.X): Node.js application for controlling Zigbee devices
    - Repository: https://github.com/Koenkk/zigbee2mqtt
    - License: AGPLv3
    - Used as the coordinator software for this research
    - Source: Clone from `git clone -b main https://github.com/Koenkk/zigbee2mqtt.git`

- **zigbee-herdsman**: Node.js library for Zigbee protocol parsing (included with Zigbee2MQTT)
    - Repository: https://github.com/Koenkk/zigbee-herdsman
    - License: Apache 2.0

- **Mosquitto**: Open-source MQTT broker
    - Repository: https://mosquitto.org/
    - License: EPL 2.0

- **EFR32xG24 Pro Kit**: Silicon Labs coordinator hardware
    - Firmware: EZSP v13-17 compatible

## License & Attribution

This research project builds on open-source tools and properly attributes all external dependencies and their respective licenses.
