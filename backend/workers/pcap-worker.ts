import { Worker, Job } from "bullmq";

import { config } from "../config/pcap-config";
import { PcapJob } from "../queue/pcap-queue";
import { processPcapFile } from "./utils/pcap-processor";

const connection = {
    host: config.redisHost,
    port: config.redisPort,
};

/**
 * BullMQ Worker for processing PCAP files
 */
const worker = new Worker<PcapJob>(
    config.queueName,
    async (job: Job<PcapJob>) => {
        console.log(`[Worker] Processing job ${job.id}`);

        const { pcapFilePath, fileSize } = job.data;

        // Update job progress (%)
        await job.updateProgress(10);

        console.log(`[Worker] Job details:`);
        console.log(`\tFile: ${pcapFilePath}`);
        console.log(`\tFile size: ${(fileSize / 1024 / 1024).toFixed(2)} MB`);

        // Process the PCAP file
        await job.updateProgress(20);
        const result = await processPcapFile(pcapFilePath);

        await job.updateProgress(100);

        if (!result.success) {
            throw new Error(`Processing failed: ${result.error}`);
        }

        console.log(`[Worker] Job ${job.id} completed successfully`);
        console.log(`\tPackets processed: ${result.packetsProcessed}`);
        console.log(`\tFlows processed: ${result.flowsProcessed}`);
        console.log(`\tZeek logs generated: ${result.zeekLogsGenerated.length}`);
        console.log(`\tZeek records processed: ${result.zeekRecordsProcessed}`);
        console.log(`\tZeek records inserted: ${result.zeekRecordsInserted}`);
        console.log(`\tFlow features extracted: ${result.flowFeaturesExtracted}`);
        console.log(`\tFlow records inserted: ${result.flowRecordsInserted}`);

        return result;
    },
    {
        connection,
        concurrency: config.workerConcurrency,
        removeOnComplete: { count: 100 },
        removeOnFail: { count: 1000 },
    }
);

// Worker event handlers
worker.on("failed", (job, err) => {
    console.error(`[Worker] Job ${job?.id} has failed:`, err);
});

worker.on("error", (err) => {
    console.error("[Worker] Worker error:", err);
});

worker.on("ready", () => {
    console.log(`[Worker] Worker is ready and listening for jobs`);
});

// Graceful shutdown
process.on("SIGINT", async () => {
    console.log("\n[Worker] Shutting down gracefully...");
    await worker.close();
    process.exit(0);
});

process.on("SIGTERM", async () => {
    console.log("\n[Worker] Shutting down gracefully...");
    await worker.close();
    process.exit(0);
});

console.log("[Worker] PCAP Worker started");
console.log(`[Worker] Queue: ${config.queueName}`);
console.log(`[Worker] Redis: ${config.redisHost}:${config.redisPort}`);
console.log(`[Worker] # Workers: ${config.workerConcurrency}`);
