import { defineConfig } from "vitest/config";
import { config } from "dotenv";
import { resolve } from "path";

// Load environment variables
config({ path: resolve(__dirname, ".env") });

export default defineConfig({
    test: {
        globals: true,
        environment: "node",
        testTimeout: 2 * 60 * 1000, // 2 minutes for PCAP processing
        hookTimeout: 30 * 1000,
        coverage: {
            provider: "v8",
            reporter: ["text", "json", "html"],
        },
        disableConsoleIntercept: true,
    },
});
