# IOTA MVP Development Plan

This document outlines the complete plan to finish the MVP for the IoT testbed project, organized by milestones and broken down by protocol/component responsibilities.

## Milestone 1: Infrastructure & Core Backend Setup

### Backend & Storage (David)

- [x] Set up PostgreSQL database with TimescaleDB
- [x] Create initial database schema (`iot_sensor_data` and `sensor_readings` tables)
- [x] Install Express.js backend
- [x] Connect backend to database
- [x] Implement `/api/sensor` POST endpoint (accept sensor data)
- [x] Implement an endpoint to collect pcap
    - [x] should processing be done on the router or backend. Should it get raw pcaps, process them and then store them in db (most likely)
- [ ] Implement a way to get device health status e.g ping periodically ping devices, get latency to devices, ...
- [x] Add input validation using Zod
- [ ] Test all API endpoints

### Visualization Dashboard

- [x] Install and configure Grafana
- [x] Connect Grafana to PostgreSQL/TimescaleDB
- [x] Create initial dashboard layouts for sensor data + is it possible to persist this layout to all docker instances without having to create them manually each time

## Milestone 2: MQTT Protocol Implementation

- [x] Set up MQTT broker (Mosquitto) on designated server
- [ ] Document MQTT topic hierarchy
- [x] Configure ESP32 boards for MQTT communication
- [x] Assign permanent sensor IDs for each sensor
- [x] Connect and test BH1750 light sensor
    - [x] Write firmware to read sensor data
    - [x] Publish light readings to MQTT broker
    - [x] send data in backend from broker
- [x] Connect and test BME680 environmental sensor
    - [x] Write firmware for temperature, humidity, pressure, gas readings
    - [x] Publish readings to MQTT broker
    - [x] send data in backend from broker
- [x] Connect and test MH-Z19B CO2 sensor
    - [x] Write firmware to read CO2 levels
    - [x] Publish CO2 data to MQTT broker
    - [x] Verify data in backend
- [x] Set up data collection intervals (e.g., every 30 seconds)

## Milestone 3: Thread Protocol Implementation

### Thread Infrastructure (Hiba)

- [ ] Set up Raspberry Pi as Thread border router
- [x] Install and configure OpenThread Border Router (OTBR)
- [ ] Patrick review PR
- [ ] Document Thread network configuration
- [ ] send data to backend from border router
- [x] Flash Thread firmware on nRF52840 Development Kits
- [x] Configure DK1 as Thread router
- [x] Configure DK2 as Thread end device/sensor
- [ ] Implement sensor data collection on Thread devices
- [ ] Verify data flow: Thread device → border router → backend → database

## Milestone 4: Zigbee Protocol Implementation

### Zigbee Infrastructure (Karen)

- [x] Flash Zigbee coordinator firmware on EFR32xG24 Pro Kit
- [x] Set up Raspberry Pi as Zigbee gateway (with EFR32xG24)
- [x] Zigbee2MQTT
- [x] Document Zigbee network setup

### Zigbee Devices (Karen)

- [x] Acquire and configure Hue Smart Plug (Zigbee repeater)
- [x] Pair and test SONOFF Motion Sensor
- [x] Pair and test Zigbee Smart Bulbs
- [x] Pair and test Aqara Temperature & Humidity Sensor
- [x] Pair and test Aqara Door & Window Sensor
- [x] Set up data collection from all Zigbee devices
- [x] Forward device status/readings to backend API
- [ ] Test mesh network reliability
- [x] Verify data flow: Zigbee device → coordinator → gateway → backend → database
- [ ] Clean up setup sacrupt to work well on pi
- [ ] [OPTIONAL] ue platform.io

## Milestone 5: LoRaWAN Protocol Implementation

### LoRaWAN Infrastructure (David)

- [ ] Configure Dragino LA66 USB Adapter v2 as LoRaWAN gateway
- [ ] Set up network server (ChirpStack or TTN)
- [ ] Configure gateway to forward data to network server
- [ ] Register application on network server
- [ ] Document LoRaWAN configuration (frequency plan, data rates)

### LoRaWAN Devices (David)

- [ ] Acquire Dragino LoRaWAN Door Sensor (US915)
- [ ] Acquire Dragino LHT65N-E5 LoRaWAN Sensor
- [ ] Register devices on network server (OTAA)
- [ ] Test device activation and join process
- [ ] Configure uplink intervals for sensors
- [ ] Set up webhook/integration to forward data to backend
- [ ] Test long-range communication
- [ ] Verify data flow: LoRaWAN device → gateway → network server → backend → database

---

## Milestone 6: Z-Wave Protocol Implementation

### Z-Wave Infrastructure (Patrick)

- [ ] Research and acquire Z-Wave USB controller (e.g., Aeotec Z-Stick)
- [ ] Set up Raspberry Pi as Z-Wave controller
- [ ] (OPTIONAL) Install Z-Wave gateway software (Home Assistant with Z-Wave JS)
- [ ] Configure Z-Wave network
- [ ] Document Z-Wave network setup

### Z-Wave Devices (Patrick)

- [ ] Research and acquire Z-Wave compatible devices (priority level 2-3)
- [ ] Pair devices to Z-Wave controller
- [ ] Test mesh network with routing nodes
- [ ] Set up data collection from Z-Wave devices
- [ ] Forward device data to backend API
- [ ] Test network reliability and range
- [ ] Verify data flow: Z-Wave device → controller → gateway → backend → database

## Milestone 7: Virtual Machine Hypervisor Setup

### Hypervisor Infrastructure (Patrick)

- [ ] Set up hypervisor on designated computer (KVM/VirtualBox/VMware)
- [x] Configure virtual network bridges
- [x] Set up VM management scripts (`vm_manager`)
- [x] Document VM setup process

### Virtual Devices (Patrick)

- [x] Create VM templates for IoT device simulation
- [ ] Deploy virtual routers with known vulnerabilities
- [ ] Configure simulated IoT devices for each protocol
- [ ] Set up packet capture on virtual network interfaces
- [ ] Connect virtual devices to main network
- [ ] send pcaps to backend

## Milestone 8: Network Traffic Collection

### Traffic Collection Infrastructure (All)

- [x] Install Wireshark/tcpdump on main router
- [x] Configure PCAP collection intervals
- [x] send pcaps to backend

### Device Health Monitoring (All)

- [ ] create a map in the backend with `last_checkin_time`, calculate time between consecutive checkins and insert it in db as `sampling_interval`
- [ ] for devices that do not send data to the backend, may be do a simple ping to measure `availabililty` and `latency`

## Milestone 9: Baseline Data Collection

### Data Collection Phase (All)

- [ ] Verify all devices are operational and sending data
- [ ] Run system for continuous data collection (1-2 days)
- [ ] Monitor data quality and completeness
- [ ] Verify data storage
- [ ] Backup collected baseline data

### Data Validation (All)

- [ ] validate data distribution by protocols
- [ ] Check for missing or anomalous data points
- [ ] Verify timestamp accuracy and synchronization
- [ ] Confirm Grafana dashboards display accurate data

## Milestone 10: Attack Simulation Infrastructure

### Attacker System Setup (Karen & Patrick)

- [ ] Designate attacker machine (physical or VM)
- [ ] Install penetration testing tools (Kali Linux, Metasploit, nmap)
- [ ] Configure attacker machine network access
- [ ] Document attack tooling and procedures

## Milestone 11: Attack Injection & Data Collection

- May be add timestamps for when each attack is happening. eg: at 10:10 (device fingerprinting started), 10:15(fingerprinting done)

### Attack Data Collection (All)

- [ ] Label attack data in database (`label` column)
- [ ] Collect comprehensive PCAP files during attacks
- [ ] Document attack timelines and outcomes
- [ ] Compare attack data vs. baseline data

## Milestone 12: Data Analysis & Visualization

### Data Analysis (All)

- [ ] Extract and compare baseline vs. attack behavior features
- [ ] Identify key indicators of compromise (IoCs)
- [ ] Document anomalies and patterns in attack data
- [ ] Prepare data for ML model training

## Milestone 13: AI/ML Integration

### ML Pipeline (Adam)

- [ ] Prepare training dataset from baseline + attack data
- [ ] Select ML model/architecture
- [ ] Train model on labeled data
- [ ] Validate model performance (precision, recall, F1-score)
- [ ] Integrate model inference into backend pipeline
- [ ] Display ML predictions in Grafana
- [ ] Document model architecture and performance

## Milestone 14: Documentation & Final Testing

### Documentation (All)

- [ ] Update architecture diagram with final implementation
- [ ] Document all API endpoints and schemas
- [ ] Create setup guides for each protocol
- [ ] Write user manual for dashboard navigation
- [ ] Document attack scenarios and results
- [ ] Create deployment guide for replicating the testbed

### Final Testing (All)

- [ ] End-to-end system testing (all protocols)
- [ ] Verify data integrity across all components
- [ ] Test disaster recovery (device failures, network outages)
- [ ] Performance testing (load testing backend API)
- [ ] Security testing (verify firewall and isolation)
- [ ] User acceptance testing with client

## Milestone 15: Project Delivery

### Deliverables (All)

- [ ] Comprehensive dataset (baseline + attack data)
- [ ] Grafana dashboards for visualization
- [ ] Complete documentation (technical and user guides)
- [ ] Final presentation and demo
- [ ] Code repository with README and setup instructions
- [ ] Project retrospective and lessons learned
