import { Router, Request, Response } from "express";
import multer from "multer";
import { promises as fs } from "fs";
import path from "path";
import { config } from "../config/pcap-config";
import { addPcapJob, PcapJob } from "../queue/pcap-queue";

const router = Router();

/*
 * Setup PCAP processing directories:
 *
 * `incoming`: Initial upload destination for new PCAP files
 * `processing`: Holds files currently being processed (prevents duplicate processing, contention and enables crash recovery)
 * `failed`: Files that encountered processing errors (for troubleshooting)
 */
async function setupProcessingWorkspace() {
    const dirs = [
        path.join(config.pcapProcessingPath, "incoming"),
        path.join(config.pcapProcessingPath, "processing"),
        path.join(config.pcapProcessingPath, "failed"),
    ];

    for (const dir of dirs) {
        await fs.mkdir(dir, { recursive: true });
    }
}

setupProcessingWorkspace().catch(console.error);

// Configure multer for file uploads
const storage = multer.diskStorage({
    destination: async (_req, _file, cb) => {
        const dest = path.join(config.pcapProcessingPath, "incoming");
        cb(null, dest);
    },
    filename: (req, _file, cb) => {
        // Generate filename with timestamp only
        const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
        const filename = `capture_${timestamp}.pcap`;
        cb(null, filename);
    },
});

const upload = multer({
    storage,
    limits: {
        fileSize: config.maxFileSize,
    },
    fileFilter: (_req, file, cb) => {
        // Basic PCAP file validation (check extension)
        if (file.originalname.endsWith(".pcap") || file.originalname.endsWith(".pcapng")) {
            cb(null, true);
        } else {
            cb(new Error("Invalid file type. Only .pcap and .pcapng files allowed"));
        }
    },
});

// POST /api/pcap/upload - Upload PCAP file
router.post("/upload", upload.single("pcap"), async (req: Request, res: Response) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: "No file uploaded" });
        }

        // Validate PCAP magic bytes (0xd4c3b2a1 for standard PCAP)
        const buffer = await fs.readFile(req.file.path);
        const magicBytes = buffer.readUInt32LE(0);

        // Check for PCAP (https://www.tcpdump.org/manpages/pcap-savefile.5.html)
        const isValidPcap = magicBytes === 0xa1b2c3d4 || magicBytes === 0xd4c3b2a1;

        if (!isValidPcap) {
            // Delete invalid file
            await fs.unlink(req.file.path);
            return res.status(400).json({ error: "Invalid PCAP file format" });
        }

        // Create job for processing queue
        const jobData: PcapJob = {
            jobId: `pcap_${Date.now()}`,
            pcapFilePath: req.file.path,
            fileSize: req.file.size,
        };

        await addPcapJob(jobData);

        console.log(`[PCAP Upload] Received ${req.file.size} bytes`);

        res.status(200).send("OK");
    } catch (error) {
        console.error("Error processing PCAP upload:", error);

        // Clean up file if it exists
        if (req.file) {
            await fs.unlink(req.file.path).catch(() => {});
        }

        if (error instanceof multer.MulterError) {
            if (error.code === "LIMIT_FILE_SIZE") {
                return res.status(413).json({ error: "File too large" });
            }
        }

        res.status(500).json({ error: "Internal server error", msg: error });
    }
});

export default router;
