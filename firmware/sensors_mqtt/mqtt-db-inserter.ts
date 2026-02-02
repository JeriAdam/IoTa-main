/*
 * mqtt-db-inserter.ts
 *
 * MQTT client that subscribes to sensor topics and forwards data to the backend API
 * This script runs on the Raspberry Pi broker itself (localhost connection)
 */

import { config } from "dotenv";
import { resolve } from "path";
import mqtt from "mqtt";
import { BatchBuffer } from "../../backend/lib/BatchBuffer";

// Load environment variables
config({ path: resolve(__dirname, "../../.env") });

// Configuration
const MQTT_BROKER = "mqtt://127.0.0.1:1883";
const BACKEND_URL = process.env.BACKEND_URL;
const BATCH_SIZE = parseInt(process.env.BATCH_SIZE || "30");
const BATCH_FLUSH_INTERVAL_MS = parseInt(process.env.BATCH_FLUSH_INTERVAL_MS || "5000");
const MAX_RETRIES = parseInt(process.env.MAX_RETRIES || "3");

// Subscribes to all sensor topics
// Ref: https://github.com/mqttjs/MQTT.js?tab=readme-ov-file#mqttclientsubscribetopictopic-arraytopic-object-options-callback
const TOPIC = "/sensors/#";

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
    console.log(`[MQTT] Connected to broker at ${MQTT_BROKER}`);
    client.subscribe(TOPIC, (err: Error | null) => {
        if (!err) {
            console.log(`[MQTT] Subscribed to topic: ${TOPIC}`);
            batchBuffer.startTimer();
        } else {
            console.error(`[MQTT] Failed to subscribe to topic: ${TOPIC}`, err);
        }
    });
});

client.on("message", async (topic: string, message: Buffer) => {
    try {
        const payload = message.toString();
        console.log(`[MQTT] Message received on topic ${topic}:`, payload);

        const data = JSON.parse(payload);

        // Validate required fields
        if (!data.device_id || !data.metric_name || data.metric_value === undefined) {
            console.error("[API] Invalid message format - missing required fields:", data);
            return;
        }

        // Prepare standardized payload for backend API
        const apiPayload = {
            sensor_id: data.device_id,
            metric: data.metric_name,
            measurement: data.metric_value,
            unit: data.unit || null,
            protocol: "MQTT",
            device_name: data.device_name || data.device_id,
            device_type: data.device_type || null,
            location: data.location || null,
        };

        // Add to batch buffer
        batchBuffer.add(apiPayload);
    } catch (err: any) {
        console.error("[ERROR] Failed to process MQTT message:", err.message);
        if (err.stack) {
            console.error(err.stack);
        }
    }
});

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

console.log("[MQTT-DB-INSERTER] Service started");
console.log(`[CONFIG] MQTT Broker: ${MQTT_BROKER}`);
console.log(`[CONFIG] Backend URL: ${BACKEND_URL}`);
console.log(`[CONFIG] Topic: ${TOPIC}`);
console.log(`[CONFIG] Batch Size: ${BATCH_SIZE}`);
console.log(`[CONFIG] Batch Flush Interval: ${BATCH_FLUSH_INTERVAL_MS}ms`);
console.log(`[CONFIG] Max Retries: ${MAX_RETRIES}`);
