import fs from "fs/promises";
import path from "path";
import { exec } from "child_process";
import { promisify } from "util";
import {
    insertZeekConn,
    insertZeekHttp,
    insertZeekDns,
    insertZeekSsl,
    insertZeekMqttConnect,
    insertZeekMqttPublish,
    insertZeekMqttSubscribe,
} from "./zeek-extractor";
import { randomUUID } from "crypto";

const execAsync = promisify(exec);

const ZEEK_LOGS_BASE_DIR = path.join(__dirname, "../../uploads/processing/zeek-logs");

interface ZeekLogStats {
    total: number;
    inserted: number;
    errors: string[];
}

/**
 * Parse Zeek JSON log file and return records
 * Zeek with LogAscii::use_json=T outputs pure JSON (one record per line, no comments)
 *
 * Each line is valid JSON but not the whole file. Each record is separated by a new line
 */
async function parseZeekLog(filePath: string): Promise<any[]> {
    try {
        const content = await fs.readFile(filePath, "utf-8");
        const lines = content
            .trim()
            .split("\n")
            .filter((line) => line.trim());

        const records: any[] = [];
        for (const line of lines) {
            try {
                const record = JSON.parse(line);
                records.push(record);
            } catch (parseError) {
                console.warn(`[Zeek] Failed to parse line in ${filePath}: ${line}...`);
            }
        }

        return records;
    } catch (error) {
        console.error(`[Zeek] Error reading file ${filePath}:`, error);
        return [];
    }
}

/**
 * Process all Zeek log files in the specified directory
 */
export async function processZeekLogs(logsDir: string): Promise<ZeekLogStats> {
    console.log(`[Zeek] Starting Zeek log processing in ${logsDir}...`);

    const stats: ZeekLogStats = {
        total: 0,
        inserted: 0,
        errors: [],
    };

    try {
        const files = await fs.readdir(logsDir);
        const logFiles = files.filter((file) => file.endsWith(".log") || file.endsWith(".json"));

        console.log(`[Zeek] Found ${logFiles.length} log files: ${logFiles.join(", ")}`);

        for (const file of logFiles) {
            const filePath = path.join(logsDir, file);
            console.log(`[Zeek] Processing ${file}...`);

            const records = await parseZeekLog(filePath);
            stats.total += records.length;

            if (records.length === 0) {
                console.log(`[Zeek] No records found in ${file}`);
                continue;
            }

            try {
                let inserted = 0;

                switch (path.basename(file, path.extname(file))) {
                    case "conn":
                        inserted = await insertZeekConn(records);
                        break;
                    case "http":
                        inserted = await insertZeekHttp(records);
                        break;
                    case "dns":
                        inserted = await insertZeekDns(records);
                        break;
                    case "ssl":
                        inserted = await insertZeekSsl(records);
                        break;
                    case "mqtt_connect":
                        inserted = await insertZeekMqttConnect(records);
                        break;
                    case "mqtt_publish":
                        inserted = await insertZeekMqttPublish(records);
                        break;
                    case "mqtt_subscribe":
                        inserted = await insertZeekMqttSubscribe(records);
                        break;
                    default:
                        console.log(`[Zeek] Skipping unhandled log file: ${file}`);
                }

                stats.inserted += inserted;
                console.log(`[Zeek] Successfully processed ${file}: ${inserted}/${records.length} records`);
            } catch (error) {
                const errorMsg = `Error processing ${file}: ${error}`;
                console.error(`[Zeek] ${errorMsg}`);
                stats.errors.push(errorMsg);
            }
        }

        console.log(
            `[Zeek] Processing complete. Total: ${stats.total}, Inserted: ${stats.inserted}, Errors: ${stats.errors.length}`
        );
    } catch (error) {
        console.error("[Zeek] Fatal error during log processing:", error);
        stats.errors.push(`Fatal error: ${error}`);
    }

    return stats;
}

/**
 * Run Zeek on a PCAP file to generate logs in a unique directory
 * Returns the list of log files generated and the unique directory path
 */
export async function runZeekOnPcap(pcapPath: string): Promise<{ logFiles: string[]; logsDir: string }> {
    // Ensure base directory exists
    await fs.mkdir(ZEEK_LOGS_BASE_DIR, { recursive: true });

    // Create unique directory for this PCAP's logs
    const pcapBasename = path.basename(pcapPath, path.extname(pcapPath));
    const UUID = randomUUID().substring(0, 8); // Add UUID to avoid collisions
    const uniqueLogsDir = path.resolve(ZEEK_LOGS_BASE_DIR, `${pcapBasename}-${UUID}`);

    // Convert pcapPath to absolute path for Zeek
    const absolutePcapPath = path.resolve(pcapPath);

    console.debug(`[Zeek] Running Zeek on ${absolutePcapPath}...`);
    console.debug(`[Zeek] Output directory: ${uniqueLogsDir}`);

    try {
        // Create the unique directory for this PCAP's logs
        await fs.mkdir(uniqueLogsDir, { recursive: true });

        // Verify directory was created and is accessible
        try {
            await fs.access(uniqueLogsDir);
            const stats = await fs.stat(uniqueLogsDir);
            if (!stats.isDirectory()) {
                throw new Error(`Path exists but is not a directory: ${uniqueLogsDir}`);
            }
        } catch (accessError) {
            throw new Error(`Failed to access created directory ${uniqueLogsDir}: ${accessError}`);
        }

        const command = `zeek -C -r "${absolutePcapPath}" LogAscii::use_json=T Log::default_logdir="${uniqueLogsDir}"`;
        console.log(`[Zeek] Command: ${command}`);

        const { stderr } = await execAsync(command, {
            timeout: 30000, // 30 second timeout
            cwd: ZEEK_LOGS_BASE_DIR, // Run from base directory
        });

        if (stderr) {
            console.warn(`[Zeek] Warning: ${stderr}`);
        }

        // Check if directory exists after Zeek execution
        try {
            await fs.access(uniqueLogsDir);
        } catch (accessError) {
            throw new Error(
                `Zeek failed to create logs - directory ${uniqueLogsDir} not accessible after execution: ${accessError}`
            );
        }

        // List generated log files
        const files = await fs.readdir(uniqueLogsDir);
        const logFiles = files.filter((file) => file.endsWith(".log"));

        if (logFiles.length === 0) {
            console.warn(`[Zeek] No log files generated in ${uniqueLogsDir}`);
        }

        console.log(`[Zeek] Generated ${logFiles.length} log files: ${logFiles.join(", ")}`);
        return { logFiles, logsDir: uniqueLogsDir };
    } catch (error) {
        console.error(`[Zeek] Error running Zeek on ${pcapPath}:`, error);
        // Cleanup failed directory
        try {
            await fs.rm(uniqueLogsDir, { recursive: true, force: true });
        } catch (cleanupError) {
            console.warn(`[Zeek] Failed to cleanup directory ${uniqueLogsDir}: ${cleanupError}`);
        }
        throw error;
    }
}
