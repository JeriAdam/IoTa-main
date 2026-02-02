import { promises as fs } from "fs";
import path from "path";
import { spawn } from "child_process";

import { config } from "../../config/pcap-config";
import { insertFlowFeatures } from "./db-inserter";
import { runZeekOnPcap, processZeekLogs } from "./zeek-processor";

export interface ProcessingResult {
    success: boolean;
    packetsProcessed: number;
    flowsProcessed: number;
    zeekLogsGenerated: string[];
    zeekRecordsProcessed: number;
    zeekRecordsInserted: number;
    flowFeaturesExtracted: number;
    flowRecordsInserted: number;
    error?: string;
}

/**
 * Result returned by CICFlowMeter Python extractor script via JSON stdout
 */
interface CICFlowMeterResult {
    status: string;
    /**
     * Number of network flows extracted from PCAP file using CICFlowMeter.
     */
    flows: number;

    /**
     * Array of extracted flow feature records, or null if no flows were found.
     * Each record contains flow-level statistics from CICFlowMeter.
     */
    records: any[] | null;
    error?: string;
}

/**
 * PCAP processing routine
 *
 * Coordinates dual pipeline: Zeek extraction + CICFlowMeter extraction -> database insertion
 */
export async function processPcapFile(pcapFilePath: string): Promise<ProcessingResult> {
    console.log(`[Processor] Starting processing of ${pcapFilePath}`);

    const startTime = Date.now();
    let zeekLogsDir: string | undefined;

    try {
        // Step 1: Move file to processing directory
        const filename = path.basename(pcapFilePath);
        const processingPath = path.join(config.pcapProcessingPath, "processing", filename);

        // Try to acquire file by moving it to processing directory
        // This acts as a lock - only one worker will succeed since file move is atomic
        let fileAcquired = false;
        const incomingFileExists = await fs
            .access(pcapFilePath)
            .then(() => true)
            .catch(() => false);

        if (incomingFileExists) {
            try {
                await fs.rename(pcapFilePath, processingPath);
                fileAcquired = true;

                console.log(`[Processor] Acquired file and moved to processing directory`);
            } catch (moveError: any) {
                // File might have been moved by another worker - check if it's being processed
                if (moveError.code === "ENOENT") {
                    // Return success silently - another worker is handling it
                    return {
                        success: true,
                        packetsProcessed: 0,
                        flowsProcessed: 0,
                        zeekLogsGenerated: [],
                        zeekRecordsProcessed: 0,
                        zeekRecordsInserted: 0,
                        flowFeaturesExtracted: 0,
                        flowRecordsInserted: 0,
                    };
                }
                throw moveError;
            }
        } else {
            // File might already be in processing directory (retry attempt)
            const processingFileExists = await fs
                .access(processingPath)
                .then(() => true)
                .catch(() => false);

            if (processingFileExists) {
                fileAcquired = true;

                console.log(`[Processor] File already in processing directory (retry attempt)`);
            } else {
                // File doesn't exist anywhere - might have been processed by another worker. Fail silently
                return {
                    success: true,
                    packetsProcessed: 0,
                    flowsProcessed: 0,
                    zeekLogsGenerated: [],
                    zeekRecordsProcessed: 0,
                    zeekRecordsInserted: 0,
                    flowFeaturesExtracted: 0,
                    flowRecordsInserted: 0,
                };
            }
        }

        if (!fileAcquired) {
            throw new Error(`Failed to acquire file: ${pcapFilePath}`);
        }

        // Step 2: Extract features using Zeek
        console.log(`[Processor] Extracting protocol features with Zeek...`);
        const zeekResult = await runZeekOnPcap(processingPath);
        zeekLogsDir = zeekResult.logsDir; // State for cleanup in catch block

        console.log(`[Processor] Processing Zeek logs...`);
        const zeekStats = await processZeekLogs(zeekResult.logsDir);

        // Clean up unique Zeek log directory
        await fs.rm(zeekResult.logsDir, { recursive: true, force: true }).catch((err) => {
            console.warn(`[Processor] Failed to cleanup Zeek logs directory: ${err.message}`);
        });
        zeekLogsDir = undefined; // Already cleaned up

        // Step 3: Extract flow-based features using CICFlowMeter
        console.log(`[Processor] Extracting flow-based features with CICFlowMeter...`);
        const cicflowResult = await extractWithCICFlowMeter(processingPath);

        let flowRecordsInserted = 0;
        if (cicflowResult.flows > 0 && cicflowResult.records) {
            console.log(`[Processor] Inserting flow features into database...`);
            flowRecordsInserted = await insertFlowFeatures(cicflowResult.records);
        } else {
            console.warn(`[Processor] No flow-based flows found in ${filename}`);
        }

        // If both extractors found nothing, delete the file
        if (zeekResult.logFiles.length === 0 && cicflowResult.flows === 0) {
            await fs.unlink(processingPath);
            console.log(`[Processor] Deleted empty PCAP file`);

            return {
                success: true,
                packetsProcessed: 0,
                flowsProcessed: 0,
                zeekLogsGenerated: [],
                zeekRecordsProcessed: 0,
                zeekRecordsInserted: 0,
                flowFeaturesExtracted: 0,
                flowRecordsInserted: 0,
            };
        }

        // Step 4: Cleanup - delete processed PCAP
        await fs.unlink(processingPath);
        console.log(`[Processor] Deleted processed PCAP file`);

        const elapsedTime = ((Date.now() - startTime) / 1000).toFixed(2);
        console.log(`[Processor] Processing complete in ${elapsedTime}s`);

        return {
            success: true,
            packetsProcessed: zeekStats.total, // Approximate from Zeek records
            flowsProcessed: cicflowResult.flows,
            zeekLogsGenerated: zeekResult.logFiles,
            zeekRecordsProcessed: zeekStats.total,
            zeekRecordsInserted: zeekStats.inserted,
            flowFeaturesExtracted: cicflowResult.flows,
            flowRecordsInserted,
        };
    } catch (error) {
        console.error(`[Processor] Error processing ${pcapFilePath}:`, error);

        // Cleanup Zeek logs directory if it exists
        if (zeekLogsDir) {
            await fs.rm(zeekLogsDir, { recursive: true, force: true }).catch((err) => {
                console.warn(`[Processor] Failed to cleanup Zeek logs directory in error handler: ${err.message}`);
            });
        }

        // Move to failed directory for debugging
        try {
            const filename = path.basename(pcapFilePath);
            const failedPath = path.join(config.pcapProcessingPath, "failed", filename);

            // Check if file exists in processing directory
            const processingPath = path.join(config.pcapProcessingPath, "processing", filename);
            const fileExists = await fs
                .access(processingPath)
                .then(() => true)
                .catch(() => false);

            if (fileExists) {
                await fs.rename(processingPath, failedPath);
                console.log(`[Processor] Moved failed file to ${failedPath}`);
            }
        } catch (moveError) {
            console.error(`[Processor] Failed to move file to failed directory:`, moveError);
        }

        return {
            success: false,
            packetsProcessed: 0,
            flowsProcessed: 0,
            zeekLogsGenerated: [],
            zeekRecordsProcessed: 0,
            zeekRecordsInserted: 0,
            flowFeaturesExtracted: 0,
            flowRecordsInserted: 0,
            error: error instanceof Error ? error.message : String(error),
        };
    }
}

/**
 * Extract flow features from PCAP using CICFlowMeter Python script
 */
export async function extractWithCICFlowMeter(pcapPath: string): Promise<CICFlowMeterResult> {
    return new Promise((resolve, reject) => {
        const scriptPath = path.join(__dirname, "cicflowmeter-extractor.py");
        console.debug("[DEBUG] CICFlowMeter script path: ", scriptPath);

        const python = spawn("python3", [scriptPath, pcapPath]);

        let output = "";
        let errorOutput = "";

        python.stdout.on("data", (data) => {
            output += data.toString();
        });

        python.stderr.on("data", (data) => {
            errorOutput += data.toString();
        });

        python.on("close", (code) => {
            if (code === 0) {
                try {
                    const result: CICFlowMeterResult = JSON.parse(output);
                    resolve(result);
                } catch (e) {
                    reject(new Error(`Failed to parse CICFlowMeter output: ${output} - ${e}`));
                }
            } else {
                reject(new Error(`CICFlowMeter exited with code ${code}: ${output}\nStderr: ${errorOutput}`));
            }
        });

        python.on("error", (err) => {
            console.debug("[DEBUG] CICFlowMeter failed with output: ", output);
            console.debug("[DEBUG] CICFlowMeter stderr: ", errorOutput);
            reject(new Error(`Failed to start CICFlowMeter process: ${err.message}`));
        });
    });
}
