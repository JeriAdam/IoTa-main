import { Queue } from "bullmq";
import { config } from "../config/pcap-config";

const connection = {
    host: config.redisHost,
    port: config.redisPort,
};

export const pcapQueue = new Queue(config.queueName, {
    connection,
    defaultJobOptions: {
        attempts: config.jobRetries,
        backoff: {
            type: "exponential",
            delay: 5000,
        },
        removeOnComplete: {
            count: 100,
        },
        removeOnFail: {
            count: 1000,
        },
    },
});

pcapQueue.on("error", (error) => {
    console.error("Queue error:", error);
});

export interface PcapJob {
    jobId: string;
    pcapFilePath: string;
    fileSize: number;
}

export async function addPcapJob(data: PcapJob) {
    const job = await pcapQueue.add("process-pcap", data, {
        jobId: data.jobId,
    });

    console.log(`Added job ${job.id} to queue`);

    return job;
}
