import { z } from "zod";

// Enum of sensor metric keys we expect from devices / APIs.
export enum SensorMetric {
    LUX = "lux",
    TEMPERATURE = "temperature",
    PRESSURE = "pressure",
    HUMIDITY = "humidity",
    GAS = "gas",
    CO2 = "co2",
}

export const SensorMetricSchema = z.enum([
    SensorMetric.LUX,
    SensorMetric.TEMPERATURE,
    SensorMetric.PRESSURE,
    SensorMetric.HUMIDITY,
    SensorMetric.GAS,
    SensorMetric.CO2,
]);

export const SensorPayloadSchema = z.object({
    sensor_id: z.string(),
    metric: SensorMetricSchema,
    unit: z.string().optional(),
    measurement: z.union([z.string(), z.number()]),
    protocol: z.string(), // MQTT, Zigbee, HTTP, etc. (required)
    device_name: z.string().optional(),
    device_type: z.string().optional(),
    location: z.string().optional(),
});

export type SensorPayload = z.infer<typeof SensorPayloadSchema>;

export const BatchSensorPayloadSchema = z.object({
    readings: z.array(SensorPayloadSchema).min(1).max(1000),
});

export type BatchSensorPayload = z.infer<typeof BatchSensorPayloadSchema>;
