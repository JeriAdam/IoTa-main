# iota Backend

REST API service for IoT sensor data management built with Express and Typescript.

## Prerequisites

- Node.js
- Python 3.8+ with pip
- Java 8+ (required for CICFlowMeter - see setup instructions below)
- PostgreSQL database with TimescaleDB extension (see [`/db`](../docs/grafana-db-docker-setup.md) for setup)

## Setup

1. Install dependencies:

```bash
npm install
```

2. Set up Python virtual environment and install:

```bash
python3 -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
pip install -r requirements.txt
```

3. Install Java for CICFlowMeter:

The pipeline uses the Java implementation of CICFlowMeter for flow feature extraction. Java 8 or higher is required. CICFlowMeter has been tested and works with Java 21.

The Python wrapper (`cicflowmeter-extractor.py`) will automatically use the Java runtime available in your PATH.

4. Install Zeek

- Reference: https://docs.zeek.org/en/current/install.html#linux

```sh
echo 'deb https://download.opensuse.org/repositories/security:/zeek/xUbuntu_22.04/ /' | sudo tee /etc/apt/sources.list.d/security:zeek.list
curl -fsSL https://download.opensuse.org/repositories/security:zeek/xUbuntu_22.04/Release.key | gpg --dearmor | sudo tee /etc/apt/trusted.gpg.d/security_zeek.gpg > /dev/null
sudo apt update
sudo apt install zeek-7.0
```

4. Set up the database using Prisma:

First, ensure PostgreSQL is running with the TimescaleDB extension enabled (see [`/db`](../db/README.md) for Docker setup).

Then run Prisma migrations to create all tables and hypertables:

```bash
npx prisma migrate deploy
```

This will:

- Create all database tables (devices, sensor_readings, flow_features, and Zeek protocol tables)
- Enable the TimescaleDB extension
- Convert the time-series tables to hypertables for efficient time-series data storage
- Create all necessary indexes

If you need to reset the database and start fresh:

```bash
npx prisma migrate reset
```

5. Configure environment variables in `.env`:

```
DATABASE_URL=postgresql://postgres:password@localhost:5432/iot_data
```

6. Generate Prisma Client (automatically done by `npm install`, but can be run manually):

```bash
npx prisma generate
```

This generates TypeScript types for all database models, enabling type-safe database access throughout the application.

## Running

1. Start backend server:

```bash
npm run backend
```

- The API will be available at `http://localhost:4000`

2. Start worker thread:

- **Important:** Ensure the Python virtual environment is activated before starting the worker:

```sh
source venv/bin/activate  # On Windows: venv\Scripts\activate
npm run worker
```

## Tech Stack

- **Express** - Web framework
- **Prisma** - Type-safe ORM for PostgreSQL with full schema management
- **TypeScript** - Type safety
- **tsx** - TypeScript execution without compilation and bundling
- **CICFlowMeter** - Flow-based statistical feature extraction (Java 8+)
- **BullMQ** - Background job queue for PCAP processing
- **TimescaleDB** - PostgreSQL extension for efficient time-series data storage

See [`docs/pcap-extraction.md`](../docs/pcap-extraction.md) for detailed architecture and implementation notes.
