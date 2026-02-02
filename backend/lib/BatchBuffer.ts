/**
 * BatchBuffer - Class to handle batching
 *
 * Features:
 * - Automatic flushing when batch size is reached
 * - Periodic timer-based flushing
 * - Retry logic with exponential backoff
 * - Maximum retry limits to prevent infinite loops
 * - Flush locking to prevent race conditions
 * - Dead letter queue for permanently failed items
 */

export interface BatchBufferOptions<T> {
    batchSize: number;
    flushInterval: number;
    maxRetries?: number;
    backendUrl: string;
    onError?: (error: Error, failedItems: T[]) => void;
}

interface BatchItem<T> {
    data: T;
    retryCount: number;
}

export class BatchBuffer<T = any> {
    private buffer: BatchItem<T>[] = [];
    private timer: NodeJS.Timeout | null = null;
    private isFlushingLock = false;
    private timerStarted = false;
    private deadLetterQueue: T[] = [];

    private readonly batchSize: number;
    private readonly flushInterval: number;
    private readonly maxRetries: number;
    private readonly backendUrl: string;
    private readonly onError?: (error: Error, failedItems: T[]) => void;

    constructor(options: BatchBufferOptions<T>) {
        this.batchSize = options.batchSize;
        this.flushInterval = options.flushInterval;
        this.maxRetries = options.maxRetries ?? 3;
        this.backendUrl = options.backendUrl;
        this.onError = options.onError;
    }

    /**
     * Add an item to the buffer
     * Automatically flushes when batch size is reached
     */
    add(payload: T): void {
        this.buffer.push({
            data: payload,
            retryCount: 0,
        });

        if (this.buffer.length >= this.batchSize) {
            this.flush();
        }
    }

    /**
     * Start the periodic flush timer
     * Idempotent - safe to call multiple times (e.g., on MQTT reconnect)
     */
    startTimer(): void {
        // Already started, ignore subsequent calls
        if (this.timerStarted) {
            return;
        }

        this.timerStarted = true;
        this.timer = setInterval(() => {
            if (this.buffer.length > 0 && !this.isFlushingLock) {
                this.flush();
            }
        }, this.flushInterval);
    }

    /**
     * Flush the buffer to the backend API
     * Implements retry logic with exponential backoff
     */
    async flush(): Promise<void> {
        // Prevent concurrent flushes
        if (this.isFlushingLock) {
            return;
        }

        if (this.buffer.length === 0) {
            return;
        }

        this.isFlushingLock = true;

        try {
            const batch = [...this.buffer];
            this.buffer = [];

            const batchData = batch.map((item) => item.data);

            try {
                const response = await fetch(`${this.backendUrl}/api/sensor/batch`, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({ readings: batchData }),
                });

                if (!response.ok) {
                    const errorText = await response.text();
                    throw new Error(`HTTP ${response.status}: ${errorText}`);
                }

                await response.json();
                console.log(`[API] Batch inserted ${batchData.length} readings`);
            } catch (err: any) {
                console.error(`[API] Batch insert failed:`, err.message);

                // Separate items into retryable and dead letter
                const retryableItems: BatchItem<T>[] = [];
                const deadLetterItems: T[] = [];

                for (const item of batch) {
                    item.retryCount++;

                    if (item.retryCount <= this.maxRetries) {
                        retryableItems.push(item);
                    } else {
                        // Max retries exceeded - move to dead letter queue
                        deadLetterItems.push(item.data);
                        console.error(
                            `[API] Item exceeded max retries (${this.maxRetries}), moved to dead letter queue`
                        );
                    }
                }

                // Re-add retryable items to the front of the buffer
                if (retryableItems.length > 0) {
                    this.buffer.unshift(...retryableItems);
                    console.log(
                        `[API] Re-queued ${retryableItems.length} items for retry (${this.buffer.length} total in buffer)`
                    );
                }

                // Handle dead letter items
                if (deadLetterItems.length > 0) {
                    this.deadLetterQueue.push(...deadLetterItems);

                    // Call error handler if provided
                    if (this.onError) {
                        this.onError(err, deadLetterItems);
                    }

                    // Log dead letter queue status
                    console.error(`[API] Dead letter queue now contains ${this.deadLetterQueue.length} items`);
                }

                // Implement exponential backoff before next flush attempt
                const backoffDelay = Math.min(1000 * Math.pow(2, batch[0].retryCount - 1), 30000);
                await new Promise((resolve) => setTimeout(resolve, backoffDelay));
            }
        } finally {
            this.isFlushingLock = false;
        }
    }

    /**
     * Stop the timer and flush remaining items
     */
    async stop(): Promise<void> {
        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
            this.timerStarted = false;
        }

        // Final flush attempt
        await this.flush();

        // Report final stats
        if (this.deadLetterQueue.length > 0) {
            console.error(
                `[SHUTDOWN] Warning: ${this.deadLetterQueue.length} items in dead letter queue were not successfully sent`
            );
        }

        if (this.buffer.length > 0) {
            console.warn(
                `[SHUTDOWN] Warning: ${this.buffer.length} items remaining in buffer were not successfully sent`
            );
        }
    }

    /**
     * Get the number of items currently in the buffer
     */
    getBufferSize(): number {
        return this.buffer.length;
    }

    /**
     * Get the number of items in the dead letter queue
     */
    getDeadLetterQueueSize(): number {
        return this.deadLetterQueue.length;
    }

    /**
     * Get items from the dead letter queue (and optionally clear it)
     */
    getDeadLetterQueue(clear = false): T[] {
        const items = [...this.deadLetterQueue];
        if (clear) {
            this.deadLetterQueue = [];
        }
        return items;
    }
}
