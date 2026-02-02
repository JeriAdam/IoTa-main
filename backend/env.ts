/**
 * Validates that a required environment variable is set
 *
 * @param defaultValue - Optional default value if not required
 */
function getEnv(key: string, defaultValue?: string): string {
    const value = process.env[key];

    if (value === undefined || value === "") {
        if (defaultValue !== undefined) {
            return defaultValue;
        }
        throw new Error(`Environment variable ${key} is required but not set`);
    }

    return value;
}

/**
 * Validates and parses an integer environment variable
 *
 * @param defaultValue - Optional default value if not required
 */
function getEnvInt(key: string, defaultValue?: number): number {
    const value = process.env[key];

    if (value === undefined || value === "") {
        if (defaultValue !== undefined) {
            return defaultValue;
        }
        throw new Error(`Environment variable ${key} is required but not set`);
    }

    const parsed = parseInt(value, 10);
    if (isNaN(parsed)) {
        throw new Error(`Environment variable ${key} must be a valid integer, got: ${value}`);
    }

    return parsed;
}

/**
 * Validates and parses a boolean environment variable
 *
 * @param defaultValue - Optional default value
 */
function getEnvBool(key: string, defaultValue?: boolean): boolean {
    const value = process.env[key];

    if (value === undefined || value === "") {
        if (defaultValue !== undefined) {
            return defaultValue;
        }
        throw new Error(`Environment variable ${key} is required but not set`);
    }

    return value === "true";
}

// Validate and export all environment variables
export const env = {
    // Server
    PORT: getEnvInt("PORT", 4000),

    // Database
    DATABASE_URL: getEnv("DATABASE_URL"),

    // Redis
    REDIS_HOST: getEnv("REDIS_HOST"),
    REDIS_PORT: getEnvInt("REDIS_PORT"),
    REDIS_URL: getEnv("REDIS_URL"),

    // PCAP Processing
    PCAP_PROCESSING_PATH: getEnv("PCAP_PROCESSING_PATH", "./backend/uploads"),

    // Workers
    WORKER_COUNT: getEnvInt("WORKER_COUNT", 4),
    TSHARK_PATH: getEnv("TSHARK_PATH", "/usr/bin/tshark"),

    // Processing
    MAX_PCAP_FILE_SIZE: getEnvInt("MAX_PCAP_FILE_SIZE", 100),

    // Batch Configuration
    BATCH_SIZE: getEnvInt("BATCH_SIZE", 30),
    BATCH_FLUSH_INTERVAL_MS: getEnvInt("BATCH_FLUSH_INTERVAL_MS", 5000),
} as const;

// Validate environment on module load
console.log("[ENV] Environment variables loaded successfully\n");
