#!/bin/bash
# Automated setup for Zigbee2MQTT from Git repository
# Run ONCE after cloning the IoTa repository
# Usage: ./scripts/setup_pi.sh

set -e

SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

echo "=== Zigbee2MQTT Automated Setup ==="
echo "Project directory: $PROJECT_DIR"
echo ""

# Update systemsudo reboot
echo "[1/9] Updating system packages..."
sudo apt update && sudo apt upgrade -y

# Install Node.js if not present
echo "[2/9] Installing Node.js (if needed)..."
if ! command -v node &> /dev/null; then
  echo "Node.js not found, installing..."
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt install -y nodejs
else
  echo "✓ Node.js already installed"
fi

echo "✓ Node.js version: $(node --version)"
echo "✓ NPM version: $(npm --version)"
echo ""

# Install system dependencies for building native modules
echo "[3/9] Installing build dependencies..."
sudo apt install -y build-essential python3 git
echo "✓ Build dependencies installed"
echo ""

# Install Mosquitto
echo "[4/9] Installing Mosquitto MQTT broker..."
sudo apt install -y mosquitto mosquitto-clients
sudo systemctl enable mosquitto
sudo systemctl start mosquitto
echo "✓ Mosquitto installed and running"
echo ""

# Install pnpm (required by Zigbee2MQTT)
echo "[5/9] Installing pnpm..."
if ! command -v pnpm &> /dev/null; then
  echo "Installing pnpm globally..."
  sudo npm install -g pnpm
else
  echo "✓ pnpm already installed"
fi
echo "✓ pnpm version: $(pnpm --version)"
echo ""

# Set up serial port permissions
echo "[6/9] Configuring serial port permissions..."
sudo usermod -a -G dialout $USER
echo "✓ User '$USER' added to 'dialout' group"
echo ""

# Create data directory and copy configuration
echo "[7/9] Setting up configuration..."
mkdir -p "$PROJECT_DIR/data"

# Copy configuration if it doesn't exist in data directory
if [ ! -f "$PROJECT_DIR/data/configuration.yaml" ]; then
  if [ -f "$PROJECT_DIR/config/configuration.yaml" ]; then
    cp "$PROJECT_DIR/config/configuration.yaml" "$PROJECT_DIR/data/configuration.yaml"
    echo "✓ Configuration file copied from config/ to data/"
  else
    echo "⚠️  Warning: config/configuration.yaml not found"
    echo "Creating default configuration..."
    
    # Create default configuration
    cat > "$PROJECT_DIR/data/configuration.yaml" << 'EOFCONFIG'
# Zigbee2MQTT Configuration
# Connecting EFR32xG24 Coordinator to Raspberry Pi

mqtt:
  base_topic: zigbee2mqtt
  server: mqtt://localhost:1883
  
serial:
  port: /dev/ttyACM0
  adapter: ember
  baudrate: 115200

frontend:
  enabled: true
  port: 8080
  host: 0.0.0.0

advanced:
  log_level: info
  log_output:
    - console
    - file
  network_key: [146, 160, 67, 183, 58, 254, 14, 193, 102, 168, 70, 6, 244, 222, 208, 10]
  pan_id: 42764
  channel: 11

availability:
  enabled: true

device_options:
  retain: true

version: 4
EOFCONFIG
    echo "✓ Default configuration created"
  fi
else
  echo "✓ Configuration file already exists"
fi

# Install Zigbee2MQTT locally using pnpm
echo ""
echo "[8/9] Installing Zigbee2MQTT locally (this may take 5-10 minutes)..."
cd "$PROJECT_DIR"

# Clone Zigbee2MQTT if not present
if [ ! -d "zigbee2mqtt-app" ]; then
  git clone --depth 1 https://github.com/Koenkk/zigbee2mqtt.git zigbee2mqtt-app
fi

cd zigbee2mqtt-app
pnpm install

echo "✓ Zigbee2MQTT installed successfully"
echo ""

# Generate package.json for easy start
echo "[9/9] Generating package.json..."
cd "$PROJECT_DIR"

cat > package.json << 'EOF'
{
  "name": "iota-zigbee",
  "version": "1.0.0",
  "description": "Zigbee2MQTT setup for IoTa IoT security research project",
  "main": "index.js",
  "scripts": {
    "start": "cd zigbee2mqtt-app && ZIGBEE2MQTT_DATA=../data node index.js"
  },
  "repository": {
    "type": "git",
    "url": "https://github.com/OCyberLab/IoTa.git"
  },
  "keywords": [
    "zigbee",
    "iot",
    "mqtt",
    "smart-home",
    "security",
    "ids"
  ],
  "author": "OCyberLab",
  "license": "ISC",
  "dependencies": {},
  "engines": {
    "node": ">=18.0.0",
    "npm": ">=9.0.0"
  }
}
EOF

echo "✓ package.json generated"
echo ""

echo ""
echo "=== Setup Complete ==="
echo ""
echo "⚠️  IMPORTANT: You must reboot to apply serial port permissions:"
echo "  sudo reboot"
echo ""
echo "After reboot, start Zigbee2MQTT using:"
echo "  cd $PROJECT_DIR"
echo "  npm start"
echo ""
echo "Web UI will be available at: http://$(hostname -I | awk '{print $1}'):8080"
echo ""