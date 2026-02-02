import { Router, Request, Response } from "express";
import { SensorPayloadSchema, SensorPayload, BatchSensorPayloadSchema, BatchSensorPayload } from "../types/sensor";
import db from "../lib/db";
import z from "zod";

const router = Router();

// Process requests with a single sensor reading
router.post("/", async (req: Request, res: Response) => {
    try {
        const parseResult = SensorPayloadSchema.safeParse(req.body);
        if (!parseResult.success) {
            return res.status(400).json({
                error: "Invalid payload",
                details: z.flattenError(parseResult.error),
            });
        }

        const payload: SensorPayload = parseResult.data;

        // Coerce measurement to number when possible
        const metric_value =
            typeof payload.measurement === "string" ? Number(payload.measurement) : payload.measurement;

        // Validate that the measurement is a valid number
        if (isNaN(metric_value)) {
            return res.status(400).json({
                error: "Invalid measurement",
                details: "Measurement must be a valid number",
            });
        }

        // Create sensor reading with device info
        await db.sensorReading.create({
            data: {
                device: {
                    connectOrCreate: {
                        where: { device_id: payload.sensor_id },
                        create: {
                            device_id: payload.sensor_id,
                            device_name: payload.device_name || payload.sensor_id,
                            device_type: payload.device_type || null,
                            protocol: payload.protocol,
                            location: payload.location || null,
                        },
                    },
                },
                protocol: payload.protocol,
                active_status: true,
                metric_name: payload.metric,
                metric_value: metric_value,
                unit: payload.unit || null,
            },
        });

        return res.status(201).json({ status: "ok" });
    } catch (err: any) {
        console.error("[ERROR] Failed to handle /api/sensor POST:", err.message);
        if (err.stack) {
            console.error(err.stack);
        }
        return res.status(500).json({ error: "Internal server error", details: err.message });
    }
});

// Process multiple sensor readings at once
router.post("/batch", async (req: Request, res: Response) => {
    try {
        const parseResult = BatchSensorPayloadSchema.safeParse(req.body);
        if (!parseResult.success) {
            return res.status(400).json({
                error: "Invalid batch payload",
                details: z.flattenError(parseResult.error),
            });
        }

        const batchPayload: BatchSensorPayload = parseResult.data;
        const readings = batchPayload.readings;

        // Validate and coerce measurements
        const validatedReadings = readings.map((reading) => {
            const metric_value =
                typeof reading.measurement === "string" ? Number(reading.measurement) : reading.measurement;

            if (isNaN(metric_value)) {
                throw new Error(`Invalid measurement for sensor ${reading.sensor_id}: ${reading.measurement}`);
            }

            return {
                ...reading,
                metric_value,
            };
        });

        // Extract unique devices and ensure they exist
        const uniqueDevices = [...new Set(validatedReadings.map((r) => r.sensor_id))];

        for (const deviceId of uniqueDevices) {
            const sample = validatedReadings.find((r) => r.sensor_id === deviceId);
            await db.device.upsert({
                where: { device_id: deviceId },
                update: {},
                create: {
                    device_id: deviceId,
                    device_name: sample?.device_name || deviceId,
                    device_type: sample?.device_type || null,
                    protocol: sample?.protocol || null,
                    location: sample?.location || null,
                },
            });
        }

        // Batch insert all readings
        await db.sensorReading.createMany({
            data: validatedReadings.map((reading) => ({
                device_id: reading.sensor_id,
                protocol: reading.protocol,
                active_status: true,
                metric_name: reading.metric,
                metric_value: reading.metric_value,
                unit: reading.unit || null,
            })),
            skipDuplicates: true,
        });

        return res.status(201).json({
            status: "ok",
            inserted: readings.length,
        });
    } catch (err: any) {
        console.error("[ERROR] Failed to handle /api/sensor/batch POST:", err.message);
        if (err.stack) {
            console.error(err.stack);
        }
        return res.status(500).json({ error: "Internal server error", details: err.message });
    }
});

export default router;
