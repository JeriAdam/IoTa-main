# Device Pairing Guide

This guide covers pairing all Zigbee devices with the EFR32xG24 Coordinator for the optimized IoT research project (6 devices total).

## Prerequisites

- Zigbee2MQTT running and coordinator ready
- Web interface accessible at `http://<PI_IP>:8080`
- Devices fully charged or have fresh batteries
- Allow 5 minutes between each device pairing for network stability

## Overview: Device Pairing Order

For optimal mesh network formation, pair devices in this order:

1. **Phase 1: Router Infrastructure**
    - Philips Hue Smart Plug (primary router)
    - innr Smart Bulb (secondary router)

2. **Phase 2: End Devices**
    - Aqara Door/Window Sensor
    - SONOFF Motion Sensor
    - Aqara Temperature & Humidity Sensor

---

## Phase 1: Router Infrastructure Setup

### 1)Pairing Philips Hue Smart Plug (Primary Router)

The Hue Smart Plug acts as the primary Zigbee repeater, extending network range for other devices.

**Steps:**

1. **Position the plug** within 3-6 feet of the coordinator
2. Plug it into a power outlet
3. Open Zigbee2MQTT web UI: `http://<PI_IP>:8080`
4. Navigate to **Settings** → **Devices** → **Permit Join**
5. Set permit join duration to **5 minutes**
6. Press and hold the **reset button** on the back/bottom of the Hue plug for **5-10 seconds**
    - The LED will start blinking during pairing
7. Wait **30-60 seconds** for join confirmation
8. Check the web UI under the **Devices** tab
9. ✅ Device should appear and show as "Router" type
10. **Rename device** to `Hue_Plug` for easy identification
11. **Wait 5 minutes** before pairing next device

**Data Reported:**

- On/off state
- Power consumption (watts)
- Cumulative energy usage (kWh)
- Link quality (LQI)

**Note:** The Hue plug must remain powered on 24/7 to serve as a repeater. Keep it plugged in for mesh stability.

**Testing:**

```bash
# Subscribe to Hue Plug
mosquitto_sub -t 'zigbee2mqtt/Hue_Plug/#' -v

# Toggle plug on/off via web UI, verify state changes and power readings
```

---

### 2)Pairing innr Smart Bulb (Secondary Router)

**Steps:**

1. **Screw bulb into light fixture** and turn power switch ON
2. Open Zigbee2MQTT web UI: `http://<PI_IP>:8080`
3. Navigate to **Settings** → **Devices** → **Permit Join**
4. Set permit join duration to **5 minutes**
5. **Reset the bulb** by turning it on/off **5 times rapidly** (1 second intervals):
    - OFF → ON → OFF → ON → OFF → ON → OFF → ON → OFF → ON
6. The bulb will **blink** to indicate pairing mode
7. Wait **30-60 seconds** for join confirmation in the UI
8. ✅ Device should appear and show as "Router" type
9. **Rename device** to `innr_Bulb` for easy identification
10. **Wait 5 minutes** after successful pairing

**Data Reported:**

- On/off state
- Brightness level (0-254)
- Color temperature (2200K-6500K for tunable white)
- Link quality (LQI)

**Important:** Keep the physical light switch ON at all times. If power is cut, the bulb stops acting as a router and breaks mesh routing.

**Placement Strategy:**

- Place bulb in a **different room** from the Hue Plug for better mesh coverage
- Ensure bulb is on a circuit that won't be accidentally switched off
- Consider using a lamp that is always plugged in rather than a wall switch
- Ideal distance: 10-20 feet from Hue Plug for optimal coverage overlap

**Testing:**

```bash
# Subscribe to innr Bulb
mosquitto_sub -t 'zigbee2mqtt/innr_Bulb/#' -v

# Turn bulb on/off, adjust brightness via web UI, verify state changes
```

\*\*You should now have 2 routers online. Verify in web UI:

```
Devices List:
├── Coordinator (EFR32xG24)
├── Hue_Plug (Router)
└── innr_Bulb (Router)
```

**Collect Router Baseline Data:** Run for 24 hours before adding end devices. Monitor:

- Link quality stability
- Router discovery by coordinator
- Power consumption patterns (Hue Plug)
- Export MQTT logs for baseline

---

## Phase 2: End Devices

### 1)Pairing Aqara Door/Window Sensor

This sensor will route through either the Hue Plug or innr Bulb, depending on signal strength.

**Steps:**

1. **Position sensor** 8-15 feet from coordinator, near one of the routers
2. Open Zigbee2MQTT web UI: `http://<PI_IP>:8080`
3. Navigate to **Settings** → **Devices** → **Permit Join**
4. Set permit join duration to **5 minutes**
5. **Remove the battery compartment cover** (slide off gently)
6. Pull out the white plastic **battery isolation tab** to power on the sensor
    - OR briefly remove and reinsert the battery (CR1632)
7. Press the **reset button** on the sensor **5 times quickly** (within 5 seconds)
8. Wait **30-60 seconds** for join confirmation in the UI
9. ✅ Device should appear under the **Devices** tab
10. **Rename device** to `Aqara_Door_Sensor`
11. **Verify Parent:** Check Parent field shows a Router's IEEE address (Hue_Plug or innr_Bulb)
    - If it shows Coordinator, move sensor closer to a router and rejoin

**Data Reported:**

- Contact state (binary: open/closed)
- Battery percentage
- Battery voltage
- Link quality (LQI)
- Device temperature (internal sensor)

**Testing:**

```bash
# Subscribe to Door Sensor
mosquitto_sub -t 'zigbee2mqtt/Aqara_Door_Sensor/#' -v

# Open/close sensor magnet, verify state changes appear
# Expected: contact: true (open) or false (closed)
```

**Collect Baseline Data:** Run for 24 hours, manually open/close sensor periodically (10-20 times), export MQTT logs.

**What to Monitor:**

- Contact state changes (event timestamps)
- Battery drain rate
- Link quality fluctuations
- Parent router changes (if any)
- Message delivery latency

---

### 2) Pairing SONOFF Motion Sensor

**Steps:**

1. **Position sensor** 8-15 feet from coordinator, near one of the routers
2. Open Zigbee2MQTT web UI: `http://<PI_IP>:8080`
3. Navigate to **Settings** → **Devices** → **Permit Join**
4. Set permit join duration to **5 minutes**
5. **Remove battery compartment cover** and insert CR2477 battery (if not pre-installed)
6. Press and hold the **pairing button** for **5 seconds** until LED blinks rapidly
7. Wait **30-60 seconds** for join confirmation in the UI
8. ✅ Device should appear under the **Devices** tab
9. **Rename device** to `SONOFF_Motion`
10. **Verify Parent:** Check Parent field shows a Router's IEEE address (Hue_Plug or innr_Bulb)

**Data Reported:**

- Occupancy (binary: motion detected/clear)
- Battery percentage
- Link quality (LQI)
- Tamper detection (if sensor is opened)
- Detection sensitivity (configurable)

**Detection Characteristics:**

- Detection speed: < 5 seconds
- Detection range: Up to 6 meters
- Detection angle: 110° field of view
- Cool-down period: ~60 seconds between triggers (configurable)

**Testing:**

```bash
# Subscribe to Motion Sensor
mosquitto_sub -t 'zigbee2mqtt/SONOFF_Motion/#' -v

# Walk in front of sensor, verify occupancy changes to "true"
# Wait 60 seconds, verify occupancy returns to "false"
```

**Collect Baseline Data:** Run for 24 hours, walk in front of sensor periodically (20-30 times), export MQTT logs.

**What to Monitor:**

- Motion detection events (timestamps)
- Cool-down period timing
- False positive rate (unexpected triggers)
- Battery drain rate
- Link quality stability

---

### 3) Pairing Aqara Temperature & Humidity Sensor

**Steps:**

1. **Position sensor** 8-15 feet from coordinator, near one of the routers
2. Open Zigbee2MQTT web UI: `http://<PI_IP>:8080`
3. Navigate to **Settings** → **Devices** → **Permit Join**
4. Set permit join duration to **5 minutes**
5. **Remove battery compartment cover** (twist counterclockwise)
6. Pull out the white plastic **battery isolation tab** OR remove/reinsert battery (CR2032)
7. Press the **reset button** on the sensor **5 times quickly** (within 5 seconds)
8. Wait **30-60 seconds** for join confirmation in the UI
9. ✅ Device should appear under the **Devices** tab
10. **Rename device** to `Aqara_TempHum`
11. **Verify Parent:** Check Parent field shows a Router's IEEE address (Hue_Plug or innr_Bulb)

**Data Reported:**

- Temperature (°C, resolution: 0.01°C)
- Humidity (%, resolution: 0.01%)
- Atmospheric pressure (hPa/kPa, some models)
- Battery percentage
- Battery voltage
- Link quality (LQI)

**Reporting Interval:**

- Temperature change: Reports when ≥ 0.5°C change
- Humidity change: Reports when ≥ 5% change
- Periodic reporting: Every 5-10 minutes (even if no change)

**Testing:**

```bash
# Subscribe to Temp/Humidity Sensor
mosquitto_sub -t 'zigbee2mqtt/Aqara_TempHum/#' -v

# Breathe on sensor to increase temperature/humidity
# Verify readings change within 5-10 seconds
# Monitor periodic reports every 5-10 minutes
```

**Collect Baseline Data:** Run for 24 hours, monitor periodic reports, export MQTT logs.

**What to Monitor:**

- Periodic reporting interval (should be 5-10 minutes)
- Temperature/humidity trends over 24 hours
- Pressure readings (if available)
- Battery drain rate
- Link quality stability

---

## Verify Complete Network Topology

After all devices are successfully paired, verify the network structure:

1. Open Zigbee2MQTT web UI
2. Navigate to **Map** tab (if available) or check individual devices
3. **Expected topology:**

```
Coordinator (EFR32xG24)
├── Hue_Plug (Router, LQI: 200-254)
│   ├── Aqara_Door_Sensor (End Device, LQI: 100-200) OR
│   ├── SONOFF_Motion (End Device, LQI: 100-200) OR
│   └── Aqara_TempHum (End Device, LQI: 100-200)
│
└── innr_Bulb (Router, LQI: 200-254)
    ├── Aqara_Door_Sensor (End Device, LQI: 100-200) OR
    ├── SONOFF_Motion (End Device, LQI: 100-200) OR
    └── Aqara_TempHum (End Device, LQI: 100-200)
```

**Note:** End devices will automatically choose the router with the best signal strength. The actual parent may differ from the architecture diagram.

4. **Verify each device:**
    - Click on device name
    - Check **Parent** field (should show Coordinator or Router IEEE address)
    - Check **Link Quality** (should be > 100, ideally > 150)
    - Check **Last Seen** (should be recent, within minutes)

5. **Document routing:**
    ```
    Aqara_Door_Sensor → Parent: [Hue_Plug/innr_Bulb] (LQI: XXX)
    SONOFF_Motion → Parent: [Hue_Plug/innr_Bulb] (LQI: XXX)
    Aqara_TempHum → Parent: [Hue_Plug/innr_Bulb] (LQI: XXX)
    ```

---

## Testing Complete System Connectivity

### Test Door/Window Sensor:

```bash
# Subscribe to door sensor
mosquitto_sub -t 'zigbee2mqtt/Aqara_Door_Sensor/contact' -v

# Open/close sensor, verify state changes appear
```

### Test Motion Sensor:

```bash
# Subscribe to motion sensor
mosquitto_sub -t 'zigbee2mqtt/SONOFF_Motion/occupancy' -v

# Walk in front of sensor, verify motion detection
```

### Test Temp/Humidity Sensor:

```bash
# Subscribe to temp/humidity sensor
mosquitto_sub -t 'zigbee2mqtt/Aqara_TempHum/#' -v

# Monitor periodic reports (every 5-10 minutes)
```

### Test Smart Bulb:

```bash
# Subscribe to bulb
mosquitto_sub -t 'zigbee2mqtt/innr_Bulb/state' -v

# Turn bulb on/off via web UI, verify state changes
```

### Test Smart Plug:

```bash
# Subscribe to smart plug
mosquitto_sub -t 'zigbee2mqtt/Hue_Plug/#' -v

# Toggle plug on/off, verify power consumption readings
```

### Test All Devices Simultaneously:

```bash
# Subscribe to all topics
mosquitto_sub -t 'zigbee2mqtt/#' -v

# Trigger events on all devices:
# - Open/close door sensor
# - Walk in front of motion sensor
# - Toggle bulb/plug on/off
# - Wait for temp/humidity periodic report
```

---

## Network Health Monitoring

### Check Routing Stability:

1. Open web UI → Click each end device
2. Note the **Parent** field for each device
3. Wait 24 hours
4. Re-check **Parent** field
5. ✅ If Parent hasn't changed → Stable routing
6. ⚠️ If Parent changed → Investigate signal issues

### Check Link Quality Over Time:

```bash
# Monitor link quality for all devices
mosquitto_sub -t 'zigbee2mqtt/+/linkquality' -v

# Expected values:
# - Routers: 200-254 (excellent)
# - End devices: 100-200 (good, routed)
# - < 100: Poor signal, reposition device
```

### Verify Router Load Balancing:

- **Ideal:** End devices distributed evenly between Hue_Plug and innr_Bulb
- **Check:** Count how many end devices route through each router
- **Adjust:** Move sensors closer to underutilized router if needed

---

## Troubleshooting

### Devices Not Appearing

**Check coordinator logs:**

```bash
cd ~/zigbee2mqtt && npm start
# Look for join request messages
```

**Verify EZSP firmware:**

- Ensure firmware version is compatible with Zigbee2MQTT
- Check: Settings → About in web UI

**Try manual reset:**

- Aqara sensors: Remove batteries for 30 seconds, reinsert
- SONOFF sensors: Press reset button 10+ seconds
- Smart bulb: Power cycle 5 times rapidly
- Hue plug: Unplug for 10 seconds, replug

### Sensors Show as Offline

1. **Check battery levels:**
    - Open web UI, click on device
    - Verify battery percentage > 20%
    - Replace batteries if needed:
        - Door sensor: CR1632
        - Motion sensor: CR2477
        - Temp/humidity: CR2032

2. **Verify routers are powered:**
    - Hue plug should be plugged in
    - Smart bulb should be powered on (check physical switch)

3. **Restart Zigbee2MQTT:**
    ```bash
    cd ~/zigbee2mqtt
    npm start
    ```

### Link Quality Too Low (< 100)

**Solutions:**

- Move device closer to coordinator or nearest router
- Check for WiFi interference (both use 2.4 GHz)
- Try alternative Zigbee channel (15, 20, 25 typically have less interference)
- Verify line of sight between devices
- Ensure routers are powered on

**To change Zigbee channel:**

1. Edit `~/zigbee2mqtt/data/configuration.yaml`
2. Set `channel: 15` (or 20, 25)
3. Restart Zigbee2MQTT
4. **Warning:** All devices will need to rejoin!

### Device Connects to Wrong Router

This is normal - Zigbee devices automatically select the best route. You can:

- Move device closer to desired router
- Move competing router farther away
- Force rejoin by removing batteries/power cycling and pairing again
- Check signal strength: Devices prefer routers with highest LQI

**To force parent change:**

1. Remove device battery for 60 seconds
2. Position device closer to desired router
3. Reinsert battery
4. Device will rejoin and select nearest router

### Smart Bulb Stops Acting as Router

**Common causes:**

- Physical light switch was turned off
- Power outage or circuit breaker tripped
- Bulb was manually reset

**Solution:**

- Label switch: "DO NOT TURN OFF - RESEARCH EQUIPMENT"
- Use bulb in always-on location (basement, closet, dedicated lamp)
- Consider UPS backup for critical router

**Recovery:**

- Turn bulb back on
- Wait 2-3 minutes for network rejoin
- Check end devices have reconnected
- If not, power cycle end devices to force rerouting

### SONOFF Motion Sensor Not Detecting

**Check sensitivity settings:**

- Open device in web UI
- Adjust sensitivity: low/medium/high
- Test detection range (up to 6 meters)

**Environmental factors:**

- PIR sensors detect heat changes
- Won't detect motion through glass
- Less sensitive in very hot environments
- Pets may trigger sensor (small animals: low sensitivity)

**Cool-down period:**

- Default: ~60 seconds between triggers
- Sensor will NOT detect motion during cool-down
- This is normal PIR behavior, not a bug

### Aqara Temp/Humidity Not Reporting

**Check reporting interval:**

- Default: Every 5-10 minutes (periodic)
- Event-driven: When temp changes ≥ 0.5°C or humidity ≥ 5%

**Force update:**

- Breathe on sensor (increases temp + humidity)
- Verify update appears within 10 seconds
- If not, check battery and link quality

**Adjust reporting:**
Some models support custom intervals via web UI:

- Min reporting: 1 minute
- Max reporting: 60 minutes
- Change threshold: 0.1°C or 1%

---

## Device Information Reference

| Device            | Model      | Type        | Role                        | Expected LQI | Battery Type | Battery Life |
| ----------------- | ---------- | ----------- | --------------------------- | ------------ | ------------ | ------------ |
| EFR32xG24         | -          | Coordinator | Network central             | N/A          | N/A (USB)    | N/A          |
| Aqara Door Sensor | MCCGQ11LM  | End Device  | Contact detection           | 100-200      | CR1632       | 2-3 years    |
| SONOFF Motion     | SNZB-03P   | End Device  | Occupancy detection         | 100-200      | CR2477       | 3+ years     |
| innr Bulb         | A19 Zigbee | Router      | Lighting control & repeater | 200-254      | N/A (AC)     | N/A          |
| Aqara TempHum     | WSDCGQ11LM | End Device  | Environmental monitoring    | 100-200      | CR2032       | 1-2 years    |
| Hue Smart Plug    | -          | Router      | Power control & repeater    | 200-254      | N/A (AC)     | N/A          |

---

## Quick Reference: Pairing Methods

| Device            | Pairing Method                    | LED Indicator           |
| ----------------- | --------------------------------- | ----------------------- |
| Aqara Door/Window | Press reset button 5x quickly     | Red LED blinks          |
| SONOFF Motion     | Hold button 5 seconds             | Blue LED blinks rapidly |
| innr Smart Bulb   | Power cycle 5x (on/off/on/off/on) | Bulb blinks             |
| Aqara TempHum     | Press reset button 5x quickly     | Red LED blinks          |
| Hue Smart Plug    | Hold reset button 5-10 seconds    | LED blinks              |
