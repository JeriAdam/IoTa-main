/**
 *  This scripts generates and inserts data into the database for testing purposes
 *  1. It creates devices
 *  2. Generates data over the last 7 days over a 5 min interval (2017 values / metric)
 *  3. Bulk inserts data into the db
 *  4. It also parses test pcaps to generate some data for pcap features tables
 *
 */
import { resolve } from "path";
import { copyFileSync, existsSync } from "fs";
import { SensorMetric } from "../types/sensor";
import { processPcapFile } from "../workers/utils/pcap-processor";
import { env } from "../env";
import db from "../lib/db";

function getNumberBetween(min: number, max: number): number {
    return Math.random() * (max - min) + min;
}

// Generate timestamps with 5-minute intervals for sensor streaming data
function generateSensorTimestamps(daysBack: number = 7): Date[] {
    const now = new Date();
    const timestamps: Date[] = [];
    const fiveMinutes = 5 * 60 * 1000;
    const startTime = now.getTime() - daysBack * 24 * 60 * 60 * 1000;

    for (let time = startTime; time <= now.getTime(); time += fiveMinutes) {
        timestamps.push(new Date(time));
    }

    return timestamps;
}

// Device configurations with realistic sensor types
const deviceConfigs = [
    {
        id: "temp-sensor-001",
        device_name: "Living Room Temperature Sensor",
        device_type: "BME680",
        protocol: "MQTT",
        location: "Living Room",
        metrics: [
            {
                metric: SensorMetric.TEMPERATURE,
                unit: "C",
                range: { min: 21, max: 24 },
            },
            {
                metric: SensorMetric.HUMIDITY,
                unit: "%",
                range: { min: 40, max: 60 },
            },
            {
                metric: SensorMetric.PRESSURE,
                unit: "hPa",
                range: { min: 1000, max: 1020 },
            },
        ],
    },
    {
        id: "light-sensor-001",
        device_name: "Office Light Sensor",
        device_type: "BH1750",
        protocol: "MQTT",
        location: "Office",
        metrics: [{ metric: SensorMetric.LUX, unit: "lx", range: { min: 100, max: 800 } }],
    },
    {
        id: "temp-sensor-002",
        device_name: "Bedroom Climate Monitor",
        device_type: "BME680",
        protocol: "MQTT",
        location: "Bedroom",
        metrics: [
            {
                metric: SensorMetric.TEMPERATURE,
                unit: "C",
                range: { min: 19, max: 22 },
            },
            {
                metric: SensorMetric.HUMIDITY,
                unit: "%",
                range: { min: 45, max: 65 },
            },
            {
                metric: SensorMetric.PRESSURE,
                unit: "hPa",
                range: { min: 1005, max: 1015 },
            },
        ],
    },
    {
        id: "co2-sensor-001",
        device_name: "Kitchen Air Quality Monitor",
        device_type: "MH-Z19",
        protocol: "LoRaWAN",
        location: "Kitchen",
        metrics: [
            { metric: SensorMetric.CO2, unit: "ppm", range: { min: 400, max: 1000 } },
            {
                metric: SensorMetric.TEMPERATURE,
                unit: "C",
                range: { min: 22, max: 26 },
            },
        ],
    },
    {
        id: "light-sensor-002",
        device_name: "Garage Light Sensor",
        device_type: "BH1750",
        protocol: "LoRaWAN",
        location: "Garage",
        metrics: [{ metric: SensorMetric.LUX, unit: "lx", range: { min: 50, max: 500 } }],
    },
    {
        id: "temp-sensor-003",
        device_name: "Basement Environment Sensor",
        device_type: "BME680",
        protocol: "Zigbee",
        location: "Basement",
        metrics: [
            {
                metric: SensorMetric.TEMPERATURE,
                unit: "C",
                range: { min: 18, max: 21 },
            },
            {
                metric: SensorMetric.HUMIDITY,
                unit: "%",
                range: { min: 50, max: 70 },
            },
            { metric: SensorMetric.GAS, unit: "Ohms", range: { min: 40000, max: 180000 } },
        ],
    },
    {
        id: "co2-sensor-002",
        device_name: "Conference Room CO2 Monitor",
        device_type: "MH-Z19",
        protocol: "Zigbee",
        location: "Conference Room",
        metrics: [{ metric: SensorMetric.CO2, unit: "ppm", range: { min: 400, max: 1500 } }],
    },
    {
        id: "temp-sensor-004",
        device_name: "Outdoor Weather Station",
        device_type: "Thread",
        protocol: "MQTT",
        location: "Outdoor",
        metrics: [
            {
                metric: SensorMetric.TEMPERATURE,
                unit: "C",
                range: { min: 15, max: 28 },
            },
            {
                metric: SensorMetric.HUMIDITY,
                unit: "%",
                range: { min: 30, max: 80 },
            },
            {
                metric: SensorMetric.PRESSURE,
                unit: "hPa",
                range: { min: 995, max: 1025 },
            },
        ],
    },
];

// PCAP files to process
const pcapFiles = ["http_complete.pcap", "telnet_complete.pcap", "mysql_complete.pcap"];

async function main() {
    console.log("Starting database seeding...");

    console.log("\n[INFO] Creating devices...");
    for (const config of deviceConfigs) {
        await db.device.create({
            data: {
                device_id: config.id,
                device_name: config.device_name,
                device_type: config.device_type,
                protocol: config.protocol,
                location: config.location,
            },
        });
        console.log(`  Created device: ${config.device_name}`);
    }

    // Generate sensor readings with 5-minute intervals over the last 7 days
    const timestamps = generateSensorTimestamps(7);

    for (const config of deviceConfigs) {
        for (const metricConfig of config.metrics) {
            const readings: Array<{
                device_id: string;
                timestamp: Date;
                protocol: string;
                active_status: boolean;
                metric_name: string;
                metric_value: number;
                unit: string;
            }> = [];

            // Generate baseline value that slowly changes over time
            let baselineValue = getNumberBetween(metricConfig.range.min, metricConfig.range.max);

            for (let i = 0; i < timestamps.length; i++) {
                // Slowly drift the baseline (simulates natural environmental changes)
                if (i % 12 === 0) {
                    // Adjust baseline every hour (12 * 5 minutes)
                    const drift = getNumberBetween(-0.5, 0.5);
                    baselineValue = Math.max(
                        metricConfig.range.min,
                        Math.min(metricConfig.range.max, baselineValue + drift)
                    );
                }

                // Add small noise to each reading
                const noise = getNumberBetween(-0.3, 0.3);
                const value = Number((baselineValue + noise).toFixed(2));

                readings.push({
                    device_id: config.id,
                    timestamp: timestamps[i],
                    protocol: config.protocol,
                    active_status: true,
                    metric_name: metricConfig.metric,
                    metric_value: value,
                    unit: metricConfig.unit,
                });
            }

            // Batch insert readings for this metric
            await db.sensorReading.createMany({
                data: readings,
            });

            console.log(
                `[INFO] Generated ${readings.length} readings for ${config.device_name} - ${metricConfig.metric}`
            );
        }
    }

    // Process PCAP files to populate flow_features
    console.log("\nProcessing PCAP files...");
    const testPcapDir = resolve(__dirname, "../../tests/pcaps");
    const incomingDir = resolve(env.PCAP_PROCESSING_PATH, "incoming");

    for (const pcap of pcapFiles) {
        const testPcapPath = resolve(testPcapDir, pcap);

        if (!existsSync(testPcapPath)) {
            console.log(`[WARNING] Skipping ${pcap} - file not found at ${testPcapPath}`);
            continue;
        }

        const testFileName = `seed_${pcap.replace(".pcap", "")}_${Date.now()}.pcap`;
        const incomingPath = resolve(incomingDir, testFileName);

        try {
            copyFileSync(testPcapPath, incomingPath);
            console.log(`Processing (${pcap})...`);

            const result = await processPcapFile(incomingPath);

            if (result.success) {
                console.log(
                    `[INFO] ✓ Zeek records: ${result.zeekRecordsProcessed} processed, ${result.zeekRecordsInserted} inserted`
                );
                console.log(
                    `[INFO] ✓ Flow features: ${result.flowFeaturesExtracted} extracted, ${result.flowRecordsInserted} inserted`
                );
            } else {
                console.log(`[ERROR] ✗ Failed to process ${pcap}: ${result.error}`);
            }
        } catch (error) {
            console.log(`[ERROR] ✗ Error processing ${pcap}:`, error instanceof Error ? error.message : error);
        }
    }

    console.log("\n[INFO] Database seeding completed successfully!");
}

main()
    .catch((e) => {
        console.error("Error seeding database:", e);
        process.exit(1);
    })
    .finally(async () => {
        await db.$disconnect();
    });
