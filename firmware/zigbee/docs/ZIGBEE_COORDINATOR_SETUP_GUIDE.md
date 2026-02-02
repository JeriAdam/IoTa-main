# Zigbee Coordinator Setup Guide

## Step 1: Flash EFR32xG24 Firmware

### Prerequisites

- Simplicity Studio installed on your development machine
- EFR32xG24 Pro Kit (BRD2601B) connected via USB
- Compatible USB cable for flashing

### Install Required SDKs

1. Open **Simplicity Studio**
2. Navigate to the **Installation Manager**
3. Install **Gecko SDK 4.4.0**
    - This SDK version ensures compatibility with modern Zigbee standards
    - Wait for the complete installation before proceeding

### Create and Configure the Project

1. In Simplicity Studio, go to **File → New → Silicon Labs Project Wizard**
2. **Select your target board:**
    - Choose **EFR32xG24 Pro Kit (BRD2601B)** from the board list
    - Click **Next**
3. **Select SDK:**
    - Choose **Gecko SDK 4.4.0** from the dropdown
4. **Choose project template:**
    - Select **"Zigbee – NCP-Uart-Hw"**
    - This template provides:
        - **UART interface** - Enables communication between EFR32xG24 and Raspberry Pi via USB
        - **Hardware flow control** - Ensures reliable data transmission and prevents packet loss
        - **Standard NCP firmware** - Full compatibility with Zigbee2MQTT and other coordinator software
        - **Simplest setup** - No additional protocols or complex configurations required

### Build and Flash the Firmware

1. **Build the project:**
    - Right-click on the project in Project Explorer
    - Select **Build Project**
    - Wait for compilation to complete (check Console for any errors)

2. **Flash to the device:**
    - Right-click on the project
    - Select **Run As → Silicon Labs ARM Program**
    - Alternatively, click the **Flash** button in the toolbar
    - Monitor the progress in the Console window

3. **Verify the flash:**
    - Check for "Flash Success" or similar confirmation message
    - The device should restart automatically
      ![Firmware Installed](firmware/zigbee/assets/firmware_installed.png)

### Verify EZSP Compatibility

1. After flashing, verify the **EZSP (EmberZNet Serial Protocol) version**:
    - The firmware should report EZSP version **13-17**
    - This version range ensures compatibility with current Zigbee2MQTT releases
2. **To check EZSP version:**
    - Connect the device to your Raspberry Pi via USB
    - In Zigbee2MQTT logs, look for coordinator version information
    - Expected format: `EZSP v13`, `EZSP v14`, etc.

---

## Step 2: Automated Raspberry Pi Setup

### Quick Start (One Command Setup)

1. **Find your Raspberry Pi IP address:**

```bash
hostname -I
```

2. **SSH into your Raspberry Pi:**

```bash
ssh pi@
# or if connected to usual network
ssh pi@raspberrypi.local
```

3. **Clone the repository and run setup:**

```bash
cd ~
git clone https://github.com/OCyberLab/IoTa.git
# or from a specify branch: exemple
git clone --branch dev/zigbee --single-branch https://github.com/OCyberLab/IoTa.git
# When prompted:
#   Username: <your GitHub username>
#   Password: <your GitHub Personal Access Token (PAT)>
# NOTE: Your regular GitHub password will NOT work.
cd IoTa/firmware/zigbee
chmod +x scripts/setup_pi.sh
./scripts/setup_pi.sh

```

4. **Reboot to apply permissions:**

```bash
sudo reboot
```

---

## Step 3: Connect Hardware

1. **Connect EFR32xG24 to Raspberry Pi via USB**
2. **Verify connection:**

```bash
ls -la /dev/ttyACM0
```

Should show: `crw-rw---- 1 root dialout ... /dev/ttyACM0`

---

## Step 4: Start Zigbee2MQTT

### Daily Usage

After the one-time setup, simply run:

```bash
cd ~/IoTa/firmware/zigbee
npm start
```

---

## Step 5: Verify Coordinator Ready

1. **Wait for "Coordinator ready" message** in the console logs
2. **Access the web UI** at: `http://<PI_IP>:8080`
3. **Check Zigbee2MQTT status page** for coordinator information

Expected log output:

```
Zigbee2MQTT:info  2024-XX-XX XX:XX:XX: Logging to console and directory: 'data/log/...'
Zigbee2MQTT:info  2024-XX-XX XX:XX:XX: Starting Zigbee2MQTT version X.XX.X
Zigbee2MQTT:info  2024-XX-XX XX:XX:XX: Starting zigbee-herdsman (X.XX.X)
Zigbee2MQTT:info  2024-XX-XX XX:XX:XX: zigbee-herdsman started (resumed)
Zigbee2MQTT:info  2024-XX-XX XX:XX:XX: Coordinator firmware version: 'EZSP v13'
Zigbee2MQTT:info  2024-XX-XX XX:XX:XX: Currently XX devices are joined
Zigbee2MQTT:info  2024-XX-XX XX:XX:XX: Zigbee: allowing new devices to join
Zigbee2MQTT:info  2024-XX-XX XX:XX:XX: Started frontend on port 8080
```

---

## Step 6: Pair Devices

See `DEVICES.md` for detailed pairing instructions for each device type.
