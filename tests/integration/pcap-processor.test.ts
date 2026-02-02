import { resolve } from "path";
import { copyFileSync } from "fs";

import { describe, it, expect, afterAll } from "vitest";

import db from "../../backend/lib/db";
import { processPcapFile } from "../../backend/workers/utils/pcap-processor";
import { env } from "../../backend/env";

describe("PCAP Processor", () => {
    const testIncomingDir = resolve(env.PCAP_PROCESSING_PATH, "incoming");

    afterAll(async () => {
        // Clean up database after all tests
        console.log("\n[Clean Up] Cleaning up test data from database...");

        await db.$executeRaw`TRUNCATE TABLE
            flow_features,
            zeek_conn,
            zeek_http,
            zeek_dns,
            zeek_ssl,
            zeek_mqtt_connect,
            zeek_mqtt_publish,
            zeek_mqtt_subscribe,
            sensor_readings,
            devices
        RESTART IDENTITY CASCADE`;

        console.log("[Clean Up] Database cleanup complete");

        // Close database connection
        await db.$disconnect();
    });

    it("should process HTTP capture (http_complete.pcap)", async () => {
        const testPcapPath = resolve(__dirname, "../pcaps/http_complete.pcap");
        const testFileName = `http_complete_${Date.now()}.pcap`;
        const incomingPath = resolve(testIncomingDir, testFileName);
        copyFileSync(testPcapPath, incomingPath);

        const result = await processPcapFile(incomingPath);

        expect(result.success).toBe(true);
        expect(result.zeekRecordsInserted).toBeGreaterThan(0);
        expect(result.flowFeaturesExtracted).toBeGreaterThan(0);
        expect(result.flowRecordsInserted).toBe(result.flowFeaturesExtracted);

        console.log("\n=== http_complete.pcap Result ===");
        console.log(`✅ Success: ${result.success}`);
        console.log(`🔍 Zeek records: ${result.zeekRecordsInserted}`);
        console.log(`🌊 Flow features: ${result.flowFeaturesExtracted}`);
    });

    it("should process Telnet capture (telnet_complete.pcap)", async () => {
        const testPcapPath = resolve(__dirname, "../pcaps/telnet_complete.pcap");
        const testFileName = `telnet_complete_${Date.now()}.pcap`;
        const incomingPath = resolve(testIncomingDir, testFileName);
        copyFileSync(testPcapPath, incomingPath);

        const result = await processPcapFile(incomingPath);

        expect(result.success).toBe(true);
        expect(result.zeekRecordsInserted).toBeGreaterThan(0);
        expect(result.flowFeaturesExtracted).toBeGreaterThan(0);
        expect(result.flowRecordsInserted).toBe(result.flowFeaturesExtracted);

        console.log("\n=== telnet_complete.pcap Result ===");
        console.log(`✅ Success: ${result.success}`);
        console.log(`🔍 Zeek records: ${result.zeekRecordsInserted}`);
        console.log(`🌊 Flow features: ${result.flowFeaturesExtracted}`);
    });

    it("should process MySQL capture (mysql_complete.pcap)", async () => {
        const testPcapPath = resolve(__dirname, "../pcaps/mysql_complete.pcap");
        const testFileName = `mysql_complete_${Date.now()}.pcap`;
        const incomingPath = resolve(testIncomingDir, testFileName);
        copyFileSync(testPcapPath, incomingPath);

        const result = await processPcapFile(incomingPath);

        expect(result.success).toBe(true);
        expect(result.zeekRecordsInserted).toBeGreaterThan(0);
        expect(result.flowFeaturesExtracted).toBeGreaterThan(0);
        expect(result.flowRecordsInserted).toBe(result.flowFeaturesExtracted);

        console.log("\n=== mysql_complete.pcap Result ===");
        console.log(`✅ Success: ${result.success}`);
        console.log(`🔍 Zeek records: ${result.zeekRecordsInserted}`);
        console.log(`🌊 Flow features: ${result.flowFeaturesExtracted}`);
    });
});
