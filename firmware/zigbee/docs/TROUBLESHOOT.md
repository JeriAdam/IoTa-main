# Troubleshooting Guide

This guide covers common issues encountered when setting up and running Zigbee2MQTT with the EFR32xG24 coordinator.

### Coordinator Not Detected

```bash
# Check USB connection
lsusb

# Verify serial port
dmesg | grep ttyACM

# Check permissions
ls -la /dev/ttyACM0
```

### Permission Denied on /dev/ttyACM0

```bash
sudo usermod -a -G dialout $USER
newgrp dialout
```

### Mosquitto Not Running

```bash
sudo systemctl status mosquitto
sudo systemctl start mosquitto
```

### Zigbee2MQTT Won't Start

```bash
# Verify Node.js installation
node --version
npm --version

# Check if dependencies installed
cd ~/zigbee2mqtt && npm install
```

### Check MQTT Messages

```bash
# Subscribe to all topics
mosquitto_sub -t 'zigbee2mqtt/#' -v

# Subscribe to specific sensor
mosquitto_sub -t 'zigbee2mqtt/Aqara_Sensor1/state' -v
```
