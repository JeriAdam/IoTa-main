/*
 * zigbee2mqtt-db-inserter.ts
 *
 * Zigbee2MQTT client that subscribes to device topics and forwards data to the backend API
 * This script runs on the Raspberry Pi running zigbee2mqtt (localhost connection)
 */

import { config } from "dotenv";
import { resolve } from "path";
import mqtt from "mqtt";
import { BatchBuffer } from "../../backend/lib/BatchBuffer";

// Load environment variables
config({ path: resolve("../../.env") });

// Configuration - hardcoded for local zigbee2mqtt broker on Pi
const MQTT_BROKER = "mqtt://127.0.0.1:1883";
const BACKEND_URL = process.env.BACKEND_URL;
const BATCH_SIZE = parseInt(process.env.BATCH_SIZE || "30");
const BATCH_FLUSH_INTERVAL_MS = parseInt(process.env.BATCH_FLUSH_INTERVAL_MS || "5000");
const MAX_RETRIES = parseInt(process.env.MAX_RETRIES || "3");

// Subscribe to all zigbee2mqtt device topics (excluding bridge topics)
// Ref: https://www.zigbee2mqtt.io/guide/usage/mqtt_topics_and_messages.html
const TOPIC = "zigbee2mqtt/+"; // + is single-level wildcard for device names

// Validate environment
if (!BACKEND_URL) {
    console.error("ERROR: BACKEND_URL environment variable is required");
    console.error("Please set BACKEND_URL in your environment before running this script");
    console.error("Example: BACKEND_URL=http://192.168.1.100:4000");
    process.exit(1);
}

// Initialize batch buffer with retry limits and error handling
const batchBuffer = new BatchBuffer({
    batchSize: BATCH_SIZE,
    flushInterval: BATCH_FLUSH_INTERVAL_MS,
    backendUrl: BACKEND_URL,
    maxRetries: MAX_RETRIES,
    onError: (error, failedItems) => {
        console.error(`[ERROR] ${failedItems.length} items permanently failed after ${MAX_RETRIES} retries`);
        console.error(`[ERROR] Failed batch error: ${error.message}`);
        // Could implement persistence here (e.g., write to disk, send to alternative storage)
    },
});

// Initialize MQTT client
const client = mqtt.connect(MQTT_BROKER);

client.on("connect", () => {
    console.log(`[MQTT] Connected to Zigbee2MQTT broker at ${MQTT_BROKER}`);
    client.subscribe(TOPIC, (err: Error | null) => {
        if (!err) {
            console.log(`[MQTT] Subscribed to topic: ${TOPIC}`);
            batchBuffer.startTimer();
        } else {
            console.error(`[MQTT] Failed to subscribe to topic: ${TOPIC}`, err);
        }
    });

    // Also subscribe to availability topics
    client.subscribe("zigbee2mqtt/+/availability", (err: Error | null) => {
        if (!err) {
            console.log(`[MQTT] Subscribed to availability topics`);
        }
    });
});

client.on("message", async (topic: string, message: Buffer) => {
    try {
        // Skip bridge topics (system messages)
        if (topic.includes("/bridge/") || topic === "zigbee2mqtt/bridge") {
            return;
        }

        const payload = message.toString();

        // Skip empty messages
        if (!payload || payload === "") {
            return;
        }

        console.log(`[MQTT] Message received on topic ${topic}:`, payload);

        const data = JSON.parse(payload);

        // Extract device name from topic (format: zigbee2mqtt/DeviceName)
        const deviceName = topic.split("/")[1];

        // Handle availability messages separately
        if (topic.includes("/availability")) {
            console.log(`[MQTT] Availability update for ${deviceName}: ${data.state}`);
            return;
        }

        // Zigbee2MQTT sends a variety of metrics in each payload
        // We need to extract each metric and create separate readings
        const metrics = extractMetrics(data);

        if (metrics.length === 0) {
            console.log(`[API] No valid metrics found in message from ${deviceName}`);
            return;
        }

        // Add all metrics to batch buffer
        for (const metric of metrics) {
            const apiPayload = {
                sensor_id: deviceName,
                metric: metric.name,
                measurement: metric.value,
                unit: metric.unit || "unit", // Provide default if null
                protocol: "Zigbee",
                device_name: deviceName,
                device_type: data.device?.model || "unknown", // Provide default if null
                location: "unknown", // Provide default location
            };

            batchBuffer.add(apiPayload);
        }
    } catch (err: any) {
        console.error("[ERROR] Failed to process Zigbee2MQTT message:", err.message);
        if (err.stack) {
            console.error(err.stack);
        }
    }
});

/**
 * Extract numeric metrics from Zigbee2MQTT payload
 * Returns an array of metric objects with name, value, and unit
 * ONLY extracts metrics that are accepted by the API: "lux"|"temperature"|"pressure"|"humidity"|"gas"|"co2"
 */
function extractMetrics(data: any): Array<{ name: string; value: number; unit: string | null }> {
    const metrics: Array<{ name: string; value: number; unit: string | null }> = [];

    // ONLY metrics accepted by the API
    const allowedMetrics: Record<string, { unit: string }> = {
        temperature: { unit: "°C" },
        humidity: { unit: "%" },
        pressure: { unit: "hPa" },
        lux: { unit: "lux" },
        gas: { unit: "ppm" },
        co2: { unit: "ppm" },
    };

    // Extract only allowed numeric metrics
    for (const [key, config] of Object.entries(allowedMetrics)) {
        if (data[key] !== undefined && typeof data[key] === "number") {
            metrics.push({
                name: key,
                value: data[key],
                unit: config.unit,
            });
        }
    }

    // Special case: illuminance/illuminance_lux should map to "lux"
    if (data.illuminance !== undefined && typeof data.illuminance === "number") {
        metrics.push({
            name: "lux",
            value: data.illuminance,
            unit: "lux",
        });
    }
    if (data.illuminance_lux !== undefined && typeof data.illuminance_lux === "number") {
        metrics.push({
            name: "lux",
            value: data.illuminance_lux,
            unit: "lux",
        });
    }

    return metrics;
}

client.on("error", (err: Error) => {
    console.error("[MQTT] Connection error:", err);
});

client.on("close", () => {
    console.log("[MQTT] Connection closed");
});

client.on("reconnect", () => {
    console.log("[MQTT] Reconnecting...");
});

// Graceful shutdown
process.on("SIGINT", async () => {
    console.log("\n[SHUTDOWN] Received SIGINT, shutting down gracefully...");
    await batchBuffer.stop();
    client.end();
    process.exit(0);
});

process.on("SIGTERM", async () => {
    console.log("\n[SHUTDOWN] Received SIGTERM, shutting down gracefully...");
    await batchBuffer.stop();
    client.end();
    process.exit(0);
});

console.log("[ZIGBEE2MQTT-DB-INSERTER] Service started");
console.log(`[CONFIG] MQTT Broker: ${MQTT_BROKER}`);
console.log(`[CONFIG] Backend URL: ${BACKEND_URL}`);
console.log(`[CONFIG] Topic: ${TOPIC}`);
console.log(`[CONFIG] Batch Size: ${BATCH_SIZE}`);
console.log(`[CONFIG] Batch Flush Interval: ${BATCH_FLUSH_INTERVAL_MS}ms`);
console.log(`[CONFIG] Max Retries: ${MAX_RETRIES}`);
