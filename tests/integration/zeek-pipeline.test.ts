import { describe, it, expect, afterAll } from "vitest";
import { promises as fs } from "fs";
import path from "path";
import { processZeekLogs, runZeekOnPcap } from "../../backend/workers/utils/zeek-processor";
import db from "../../backend/lib/db";

describe("Zeek Pipeline Tests", () => {
    const ZEEK_LOGS_DIR = path.join(__dirname, "../../backend/uploads/processing/zeek-logs");
    const testPcapPath = path.join(__dirname, "../pcaps/http_complete.pcap");

    // Track unique directories created during tests for cleanup
    let createdDirs: string[] = [];

    afterAll(async () => {
        // Clean up directories created during this test
        for (const dir of createdDirs) {
            try {
                await fs.rm(dir, { recursive: true, force: true });
                console.log(`[Clean Up] Removed test directory: ${dir}`);
            } catch (error) {
                console.warn(`[Clean Up] Failed to remove directory ${dir}:`, error);
            }
        }
        createdDirs = [];

        // Clean up database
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
    });

    describe("Zeek Log Processing", () => {
        it("should process Zeek JSON log files", async () => {
            // Create a unique test directory for this test
            const uniqueTestDir = path.join(ZEEK_LOGS_DIR, `test-logs-${Date.now()}`);
            await fs.mkdir(uniqueTestDir, { recursive: true });
            createdDirs.push(uniqueTestDir); // Track for cleanup

            // Create test log files
            const connLog =
                JSON.stringify({
                    ts: 1640995200.123456,
                    uid: "test-conn-1",
                    "id.orig_h": "192.168.1.100",
                    "id.orig_p": 12345,
                    "id.resp_h": "93.184.216.34",
                    "id.resp_p": 80,
                    proto: "tcp",
                    service: "http",
                    duration: 1.5,
                }) + "\n";

            const httpLog =
                JSON.stringify({
                    ts: 1640995200.123456,
                    uid: "test-conn-1",
                    "id.orig_h": "192.168.1.100",
                    "id.orig_p": 12345,
                    "id.resp_h": "93.184.216.34",
                    "id.resp_p": 80,
                    method: "GET",
                    host: "example.com",
                    uri: "/",
                    status_code: 200,
                }) + "\n";

            await fs.writeFile(path.join(uniqueTestDir, "conn.log"), connLog);
            await fs.writeFile(path.join(uniqueTestDir, "http.log"), httpLog);

            const stats = await processZeekLogs(uniqueTestDir);

            expect(stats.total).toBe(2); // 1 conn + 1 http record
            expect(stats.inserted).toBe(2);
            expect(stats.errors).toHaveLength(0);

            // Verify records were inserted
            const connCount = await db.zeekConn.count();
            const httpCount = await db.zeekHttp.count();

            expect(connCount).toBeGreaterThan(0);
            expect(httpCount).toBeGreaterThan(0);
        });

        it("should handle empty log files gracefully", async () => {
            // Create a unique test directory for this test
            const uniqueTestDir = path.join(ZEEK_LOGS_DIR, `test-logs-${Date.now()}`);
            await fs.mkdir(uniqueTestDir, { recursive: true });
            createdDirs.push(uniqueTestDir); // Track for cleanup

            // Create empty log file
            await fs.writeFile(path.join(uniqueTestDir, "conn.log"), "");

            const stats = await processZeekLogs(uniqueTestDir);

            expect(stats.total).toBe(0);
            expect(stats.inserted).toBe(0);
            expect(stats.errors).toHaveLength(0);
        });
    });

    describe("Integration Tests", () => {
        it("should process PCAP file end-to-end", async () => {
            const zeekResult = await runZeekOnPcap(testPcapPath);
            createdDirs.push(zeekResult.logsDir); // Track for cleanup

            expect(zeekResult.logFiles.length).toBeGreaterThan(0);

            const stats = await processZeekLogs(zeekResult.logsDir);
            expect(stats).toBeTruthy();
        });
    });
});
