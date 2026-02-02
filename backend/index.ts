import os from "node:os";
import express from "express";

import { ExpressAdapter } from "@bull-board/express";
import { createBullBoard } from "@bull-board/api";
import { BullMQAdapter } from "@bull-board/api/bullMQAdapter";

import { pcapQueue } from "./queue/pcap-queue";

import pcapRouter from "./routes/pcap";
import sensorRouter from "./routes/sensor";

import { env } from "./env";

const app = express();

// Setup Bull Board for queue monitoring
const serverAdapter = new ExpressAdapter();
serverAdapter.setBasePath("/admin/queues");

createBullBoard({
    queues: [new BullMQAdapter(pcapQueue)],
    serverAdapter: serverAdapter,
});

app.use("/admin/queues", serverAdapter.getRouter());

app.use(express.json());

app.use("/api/pcap", pcapRouter);
app.use("/api/sensor", sensorRouter);

app.get("/api", async (_req, res) => {
    res.send("Welcome to our API!");
});

app.get("/api/sensor", async (_req, res) => {
    res.send("send me data!");
});

app.listen(env.PORT, () => {
    const addresses: { network: string; ip: string }[] = [];

    Object.values(os.networkInterfaces()).forEach((interfaces) => {
        interfaces?.map((host) => {
            if (host.family === "IPv4") {
                addresses.push({
                    network: host.internal ? "Local" : "Network",
                    ip: host.address,
                });
            }
        });
    });

    console.log(`[Server] Backend available at:`);
    addresses.forEach((address) => {
        console.log(`➡️${address.network}: http://${address.ip}:${env.PORT}/api`);
    });

    console.log(`\n[Server] Bull Dashboard available at:`);
    addresses.forEach((address) => {
        console.log(`➡️${address.network}: http://${address.ip}:${env.PORT}/admin/queues`);
    });

    console.log("\nPress Ctrl+C to stop the server \n");
});
