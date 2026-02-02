import { env } from "../env";

export const config = {
    // Storage
    pcapProcessingPath: env.PCAP_PROCESSING_PATH,

    // Queue
    redisUrl: env.REDIS_URL,
    redisHost: env.REDIS_HOST,
    redisPort: env.REDIS_PORT,
    queueName: "PCAP Processing Queue",
    workerConcurrency: env.WORKER_COUNT,
    jobRetries: 3,

    // Processing
    tsharkPath: env.TSHARK_PATH,

    // API
    maxFileSize: env.MAX_PCAP_FILE_SIZE * 1024 * 1024, // Convert MB to bytes
};
