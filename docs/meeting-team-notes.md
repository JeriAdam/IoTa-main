# 📒 Meeting Team Notes

## Description

This file contains all the meeting notes taken during our team meetings..

---

### 12th September 2025

- Discussed the architecture to be presented to the client in the next meeting.
- Patrick will prepare a clearer architecture plan.
- Decided on project management tools:
    - We will use **IoT Insight Tracker** on GitHub as our project management tool.
    - Karen will create a `docs` (wiki) folder on GitHub to contain all our notes and documents.
- Agreed to request a **laptop requisition** from the client in the next meeting, which will act as our server.
- Decided to name our project **iota**.

### 16th September 2025

- Reviewed the architecture plan, discussed in details the different part of the architecture (IoT devices, server, database, preferred scenario, UI and how to connect all of them trough API calls).
- Patrick added all these details in the architecture.md file.
- We will meet tomorrow (17th September 2025) to access the lab and check the IoT devices available.
- Since the client is not available tomorrow, we will send an email with a link to the architecture.md file and ask for feedback.
- We can potentially work in parallel on different parts of the project (frontend using dummy data, backend using mock APIs & setting up the IoT devices) once the architecture is validated.

### 3rd October 2025

- Updated the architecture plan as requested by the client in the previous meeting.
- Added details to the diagram, including:
    - **Communication protocols**
    - **Required devices**
    - A **color key** for each device category (Sensor, Router, ESP32, nRF52840, EFR32xG24)
- We concluded that we currently lack the required devices for some protocols:
    - **LoRaWAN, Z-Wave, Zigbee** (critical)
    - **Thread** which is missing one IoT device nRF52840 (less urgent)
- We will ask the client to provide the missing devices.
- We divided the tasks between us according to the architecture. This is the list of responsibilities:

| Team Member | Responsibility           |
| ----------- | ------------------------ |
| **Adam**    | MQTT protocol            |
| **Hiba**    | Thread protocol          |
| **Karen**   | Zigbee protocol          |
| **Patrick** | Virtual model            |
| **David**   | Backend & storage server |

### Reading Week (10th - 18th October 2025)

- Team members continue working on their assigned protocols.
- Communicate through Microsoft Teams for any questions or updates.

### 24th October 2025

We met in the lab and create more detailed tasks:

- [ ] Finalized the ERD schema
- [ ] Set up the database
- [ ] Installed and configured TimescaleDB
- [ ] Set up Grafana
    - [ ] Connect Grafana to the database
    - [ ] Update `init.sql` with the final schema (on the `testdb` branch)
- [ ] Set up the backend
    - [ ] Install **Express.js**
    - [ ] Create endpoint
    - [ ] Connect backend to the database

Additional details can be found in the **backend** and **db** folders.
Notes:

- there are 2 protocol fields e.g TCP/UDP (`transport layer`) vs MQTT, THREAD (`application layer`)
- Need to discuss if sensor measurements should be columns or just a single column e.g `payload` vs `temp | light | co2 | pressure`. Having one payload column would allow storing different payloads e.g Health status, Ping response, command sent in during an attack. might be useful
  References: https://www.unb.ca/cic/datasets/iot-diad-2024.html

### 5th November 2025

We met in the lab and discuss progress:

- Ports that need to be exposed/opened
    - [ ] 3000: graphana
    - [ ] 4000: backend

- Software to install
    - [ ] docker + docker compose (alternative podman - rootless containerization without daemon)
    - [ ] libcap (for pcap processing. Needed for NFStream). `sudo apt-get install libpcap-dev`
    - [x] Node 22 (was able to install it by upload static binary)
    - [x] Java 8+ (java 21 already installed)
    - [x] git (already installed)
    - [x] python 3.11 (python 3.12 already installed)

- Need internet for initial access
    - [ ] Installing dependencies (`npm install`). Alternative: upload `node_modules` using web notebook
    - We can just zip the repo, upload, unzip and deploy

### 19th November 2025

We met in the lab and discuss progress:

## Milestone 1: Infrastructure & Core Backend Setup

### Backend & Storage (David)

- [x] Set up PostgreSQL database with TimescaleDB
- [x] Create initial database schema (`iot_sensor_data` and `sensor_readings` tables)
- [x] Install Express.js backend
- [x] Connect backend to database
- [ ] Implement `/api/sensor` POST endpoint (accept sensor data)
- [x] Implement an endpoint to collect pcap
    - [x] should processing be done on the router or backend. Should it get raw pcaps, process them and then store them in db (most likely)
- [ ] Implement a way to get device health status e.g ping periodically ping devices, get latency to devices, ...
- [x] Add input validation using Zod
- [ ] Test all API endpoints

### Visualization Dashboard

- [x] Install and configure Grafana
- [x] Connect Grafana to PostgreSQL/TimescaleDB
- [x] Create initial dashboard layouts for sensor data + is it possible to persist this layout to all docker instances without having to create them manually each time

## Milestone 2: MQTT Protocol Implementation (Adam)

- [x] Set up MQTT broker (Mosquitto) on designated server
- [x] Document MQTT topic hierarchy
- [x] Configure ESP32 boards for MQTT communication
- [ ] Assign permanent sensor IDs for each sensor
- [ ] Connect and test BH1750 light sensor
    - [x] Write firmware to read sensor data
    - [x] Publish light readings to MQTT broker
    - [ ] send data in backend from broker
- [ ] Connect and test BME680 environmental sensor
    - [x] Write firmware for temperature, humidity, pressure, gas readings
    - [x] Publish readings to MQTT broker
    - [ ] send data in backend from broker
- [ ] Connect and test MH-Z19B CO2 sensor
    - [x] Write firmware to read CO2 levels
    - [x] Publish CO2 data to MQTT broker
    - [x] Verify data in backend
- [ ] Set up data collection intervals (e.g., every 30 seconds)

## Milestone 3: Thread Protocol Implementation

### Thread Infrastructure (Hiba)

- [x] Set up Raspberry Pi as Thread border router
- [ ] Install and configure OpenThread Border Router (OTBR)
- [ ] Document Thread network configuration
- [x] send data to backend from border router
- [x] Flash Thread firmware on nRF52840 Development Kits
- [ ] Configure DK1 as Thread router
- [ ] Configure DK2 as Thread end device/sensor
- [x] Implement sensor data collection on Thread devices
- [x] Set up data forwarding from border router to backend
- [ ] Verify data flow: Thread device → border router → backend → database

## Milestone 4: Zigbee Protocol Implementation

### Zigbee Infrastructure (Karen)

- [x] Flash Zigbee coordinator firmware on EFR32xG24 Pro Kit
- [x] Set up Raspberry Pi as Zigbee gateway (with EFR32xG24)
- [x] Install Home Assistant or Zigbee2MQTT for device management
- [x] Configure network PAN ID and security keys
- [x] Document Zigbee network setup

### Zigbee Devices (Karen)

- [x] Acquire and configure Hue Smart Plug (Zigbee repeater)
- [x] Pair and test SONOFF Motion Sensor
- [x] Pair and test Zigbee Smart Bulbs
- [x] Pair and test Aqara Temperature & Humidity Sensor
- [x] Pair and test Aqara Door & Window Sensor
- [x] Set up data collection from all Zigbee devices
- [x] Forward device status/readings to backend API
- [x] Test mesh network reliability
- [x] Verify data flow: Zigbee device → coordinator → gateway → backend → database

### 28th November 2025

We met in the lab and integrate most of work/code, test our integration for final presenatation demo
Prepare together the final presentation

### 14th January 2025

We met to discuss the priorization and task distribution for the second part of the capstone
Client agreed to meet bi-weekly on thursdays at 1.30p.m as from 22nd January 2026
Will discuss and finalize the task priorization with client for this semester
Initial task distribution:

## Team Members and Roles

| Team Member | Responsibility                                         |
| ----------- | ------------------------------------------------------ |
| **Adam**    | ML Research                                            |
| **Hiba**    | Complete integration of Thread protocol +              |
| **Karen**   | CVEs Research + Attack Scenarios + Attack Automization |
| **Patrick** | Z-wave Protocol + Quality Assurance                    |
| **David**   | Matter Protocol                                        |
