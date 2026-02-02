import db from "../../lib/db";
import { Prisma } from "@prisma/client";

// Zeek log type definitions
interface ZeekConnRecord {
    ts: number;
    uid: string;
    "id.orig_h": string;
    "id.orig_p": number;
    "id.resp_h": string;
    "id.resp_p": number;
    proto: string;
    service?: string;
    duration?: number;
    orig_bytes?: number;
    resp_bytes?: number;
    conn_state?: string;
    local_orig?: boolean;
    local_resp?: boolean;
    missed_bytes?: number;
    history?: string;
    orig_pkts?: number;
    resp_pkts?: number;
    orig_ip_bytes?: number;
    resp_ip_bytes?: number;
    tunnel_parents?: string[];
}

interface ZeekHttpRecord {
    ts: number;
    uid: string;
    "id.orig_h": string;
    "id.orig_p": number;
    "id.resp_h": string;
    "id.resp_p": number;
    method?: string;
    host?: string;
    uri?: string;
    referrer?: string;
    version?: string;
    user_agent?: string;
    status_code?: number;
    status_msg?: string;
    info_code?: number;
    info_msg?: string;
    tags?: string[];
    username?: string;
    password?: string;
    proxied?: string[];
    orig_fuids?: string[];
    resp_fuids?: string[];
    orig_filenames?: string[];
    resp_filenames?: string[];
    orig_mime_types?: string[];
    resp_mime_types?: string[];
    request_body_len?: number;
    response_body_len?: number;
    trans_depth?: number;
}

interface ZeekDnsRecord {
    ts: number;
    uid: string;
    "id.orig_h": string;
    "id.orig_p": number;
    "id.resp_h": string;
    "id.resp_p": number;
    proto: string;
    trans_id?: number;
    query?: string;
    qclass?: number;
    qclass_name?: string;
    qtype?: number;
    qtype_name?: string;
    rcode?: number;
    rcode_name?: string;
    AA?: boolean;
    TC?: boolean;
    RD?: boolean;
    RA?: boolean;
    Z?: number;
    answers?: string[];
    TTLS?: number[];
    rejected?: boolean;
}

interface ZeekSslRecord {
    ts: number;
    uid: string;
    "id.orig_h": string;
    "id.orig_p": number;
    "id.resp_h": string;
    "id.resp_p": number;
    version?: string;
    cipher?: string;
    curve?: string;
    server_name?: string;
    resumed?: boolean;
    established?: boolean;
    cert_chain_fps?: string[];
    client_cert_chain_fps?: string[];
    next_protocol?: string;
    ssl_history?: string;
    last_alert?: string;
}

interface ZeekMqttConnectRecord {
    ts: number;
    uid: string;
    "id.orig_h": string;
    "id.orig_p": number;
    "id.resp_h": string;
    "id.resp_p": number;
    proto_name?: string;
    proto_version?: string;
    client_id?: string;
    connect_status?: string;
    will_topic?: string;
    will_payload?: string;
}

interface ZeekMqttPublishRecord {
    ts: number;
    uid: string;
    "id.orig_h": string;
    "id.orig_p": number;
    "id.resp_h": string;
    "id.resp_p": number;
    from_client?: boolean;
    topic?: string;
    payload?: string;
    payload_len?: number;
    qos?: number;
    retain?: boolean;
    status?: string;
}

interface ZeekMqttSubscribeRecord {
    ts: number;
    uid: string;
    "id.orig_h": string;
    "id.orig_p": number;
    "id.resp_h": string;
    "id.resp_p": number;
    topics?: string[];
    qos_levels?: number[];
    granted_qos_level?: number[];
    ack?: boolean;
}

/**
 * Convert Zeek timestamp (Unix epoch in seconds with fractional microseconds) to Date
 *
 * Zeek timestamps are Unix epoch in seconds with fractional microseconds.
 * Reference: https://docs.zeek.org/en/current/logs/conn.html
 *
 * Example from Zeek documentation:
 *   Zeek timestamp: 1591367999.430166
 *   Unix date command: date -d @"1591367999.430166"
 *   Result: Fri Jun 5 14:39:59 UTC 2020
 *
 * JavaScript Date() expects milliseconds since epoch, so we multiply by 1000.
 *
 * @param ts - Zeek timestamp (seconds.microseconds)
 * @returns Date object in UTC
 */
function zeekTimestampToDate(ts: number): Date {
    return new Date(ts * 1000);
}

/**
 * Insert Zeek connection records
 */
export async function insertZeekConn(records: ZeekConnRecord[]): Promise<number> {
    console.log(`[DB] Inserting ${records.length} Zeek connection records`);

    try {
        if (records.length === 0) {
            console.log("[DB] No connection records to insert");
            return 0;
        }

        const data: Prisma.ZeekConnCreateManyInput[] = records.map((record) => ({
            timestamp: zeekTimestampToDate(record.ts),
            uid: record.uid,
            src_ip: record["id.orig_h"],
            src_port: record["id.orig_p"],
            dst_ip: record["id.resp_h"],
            dst_port: record["id.resp_p"],
            proto: record.proto,
            service: record.service,
            duration: record.duration,
            orig_bytes: record.orig_bytes,
            orig_pkts: record.orig_pkts,
            orig_ip_bytes: record.orig_ip_bytes,
            resp_bytes: record.resp_bytes,
            resp_pkts: record.resp_pkts,
            resp_ip_bytes: record.resp_ip_bytes,
            conn_state: record.conn_state,
            history: record.history,
            total_bytes: (record.orig_bytes || 0) + (record.resp_bytes || 0),
            total_pkts: (record.orig_pkts || 0) + (record.resp_pkts || 0),
            bytes_per_second:
                record.duration && record.duration > 0
                    ? ((record.orig_bytes || 0) + (record.resp_bytes || 0)) / record.duration
                    : undefined,
            packets_per_second:
                record.duration && record.duration > 0
                    ? ((record.orig_pkts || 0) + (record.resp_pkts || 0)) / record.duration
                    : undefined,
            missed_bytes: record.missed_bytes,
            tunnel_parents: record.tunnel_parents,
            local_orig: record.local_orig,
            local_resp: record.local_resp,
        }));

        await db.zeekConn.createMany({
            data,
            skipDuplicates: true,
        });

        console.log(`[DB] Successfully inserted ${records.length} Zeek connection records`);
        return records.length;
    } catch (error) {
        console.error(`[DB] Error inserting Zeek connection records:`, error);
        throw error;
    }
}

/**
 * Insert Zeek HTTP records
 */
export async function insertZeekHttp(records: ZeekHttpRecord[]): Promise<number> {
    console.log(`[DB] Inserting ${records.length} Zeek HTTP records`);

    try {
        if (records.length === 0) {
            console.log("[DB] No HTTP records to insert");
            return 0;
        }

        const data: Prisma.ZeekHttpCreateManyInput[] = records.map((record) => ({
            timestamp: zeekTimestampToDate(record.ts),
            uid: record.uid,
            src_ip: record["id.orig_h"],
            src_port: record["id.orig_p"],
            dst_ip: record["id.resp_h"],
            dst_port: record["id.resp_p"],
            method: record.method,
            host: record.host,
            uri: record.uri,
            referrer: record.referrer,
            user_agent: record.user_agent,
            version: record.version,
            status_code: record.status_code,
            status_msg: record.status_msg,
            request_body_len: record.request_body_len,
            response_body_len: record.response_body_len,
            orig_mime_types: record.orig_mime_types,
            resp_mime_types: record.resp_mime_types,
            orig_fuids: record.orig_fuids,
            resp_fuids: record.resp_fuids,
            orig_filenames: record.orig_filenames,
            resp_filenames: record.resp_filenames,
            trans_depth: record.trans_depth,
            username: record.username,
            password: record.password,
            proxied: record.proxied,
            tags: record.tags,
            info_code: record.info_code,
            info_msg: record.info_msg,
        }));

        await db.zeekHttp.createMany({
            data,
            skipDuplicates: true,
        });

        console.log(`[DB] Successfully inserted ${records.length} Zeek HTTP records`);
        return records.length;
    } catch (error) {
        console.error(`[DB] Error inserting Zeek HTTP records:`, error);
        throw error;
    }
}

/**
 * Insert Zeek DNS records
 */
export async function insertZeekDns(records: ZeekDnsRecord[]): Promise<number> {
    console.log(`[DB] Inserting ${records.length} Zeek DNS records`);

    try {
        if (records.length === 0) {
            console.log("[DB] No DNS records to insert");
            return 0;
        }

        const data: Prisma.ZeekDnsCreateManyInput[] = records.map((record) => ({
            timestamp: zeekTimestampToDate(record.ts),
            uid: record.uid,
            src_ip: record["id.orig_h"],
            src_port: record["id.orig_p"],
            dst_ip: record["id.resp_h"],
            dst_port: record["id.resp_p"],
            proto: record.proto,
            trans_id: record.trans_id,
            query: record.query,
            qtype: record.qtype,
            qtype_name: record.qtype_name,
            qclass: record.qclass,
            qclass_name: record.qclass_name,
            rcode: record.rcode,
            rcode_name: record.rcode_name,
            answers: record.answers,
            ttls: record.TTLS,
            rejected: record.rejected,
            aa: record.AA,
            tc: record.TC,
            rd: record.RD,
            ra: record.RA,
            z: record.Z,
        }));

        await db.zeekDns.createMany({
            data,
            skipDuplicates: true,
        });

        console.log(`[DB] Successfully inserted ${records.length} Zeek DNS records`);
        return records.length;
    } catch (error) {
        console.error(`[DB] Error inserting Zeek DNS records:`, error);
        throw error;
    }
}

/**
 * Insert Zeek SSL records
 */
export async function insertZeekSsl(records: ZeekSslRecord[]): Promise<number> {
    console.log(`[DB] Inserting ${records.length} Zeek SSL records`);

    try {
        if (records.length === 0) {
            console.log("[DB] No SSL records to insert");
            return 0;
        }

        const data: Prisma.ZeekSslCreateManyInput[] = records.map((record) => ({
            timestamp: zeekTimestampToDate(record.ts),
            uid: record.uid,
            src_ip: record["id.orig_h"],
            src_port: record["id.orig_p"],
            dst_ip: record["id.resp_h"],
            dst_port: record["id.resp_p"],
            version: record.version,
            cipher: record.cipher,
            curve: record.curve,
            server_name: record.server_name,
            cert_chain_fps: record.cert_chain_fps,
            client_cert_chain_fps: record.client_cert_chain_fps,
            established: record.established,
            resumed: record.resumed,
            next_protocol: record.next_protocol,
            ssl_history: record.ssl_history,
            last_alert: record.last_alert,
        }));

        await db.zeekSsl.createMany({
            data,
            skipDuplicates: true,
        });

        console.log(`[DB] Successfully inserted ${records.length} Zeek SSL records`);
        return records.length;
    } catch (error) {
        console.error(`[DB] Error inserting Zeek SSL records:`, error);
        throw error;
    }
}

/**
 * Insert Zeek MQTT Connect records
 */
export async function insertZeekMqttConnect(records: ZeekMqttConnectRecord[]): Promise<number> {
    console.log(`[DB] Inserting ${records.length} Zeek MQTT Connect records`);

    try {
        if (records.length === 0) {
            console.log("[DB] No MQTT Connect records to insert");
            return 0;
        }

        const data: Prisma.ZeekMqttConnectCreateManyInput[] = records.map((record) => ({
            timestamp: zeekTimestampToDate(record.ts),
            uid: record.uid,
            src_ip: record["id.orig_h"],
            src_port: record["id.orig_p"],
            dst_ip: record["id.resp_h"],
            dst_port: record["id.resp_p"],
            proto_name: record.proto_name,
            proto_version: record.proto_version,
            client_id: record.client_id,
            connect_status: record.connect_status,
            will_topic: record.will_topic,
            will_payload: record.will_payload,
        }));

        await db.zeekMqttConnect.createMany({
            data,
            skipDuplicates: true,
        });

        console.log(`[DB] Successfully inserted ${records.length} Zeek MQTT Connect records`);
        return records.length;
    } catch (error) {
        console.error(`[DB] Error inserting Zeek MQTT Connect records:`, error);
        throw error;
    }
}

/**
 * Insert Zeek MQTT Publish records
 */
export async function insertZeekMqttPublish(records: ZeekMqttPublishRecord[]): Promise<number> {
    console.log(`[DB] Inserting ${records.length} Zeek MQTT Publish records`);

    try {
        if (records.length === 0) {
            console.log("[DB] No MQTT Publish records to insert");
            return 0;
        }

        const data: Prisma.ZeekMqttPublishCreateManyInput[] = records.map((record) => ({
            timestamp: zeekTimestampToDate(record.ts),
            uid: record.uid,
            src_ip: record["id.orig_h"],
            src_port: record["id.orig_p"],
            dst_ip: record["id.resp_h"],
            dst_port: record["id.resp_p"],
            from_client: record.from_client,
            topic: record.topic,
            payload: record.payload,
            payload_len: record.payload_len,
            qos: record.qos,
            retain: record.retain,
            status: record.status,
        }));

        await db.zeekMqttPublish.createMany({
            data,
            skipDuplicates: true,
        });

        console.log(`[DB] Successfully inserted ${records.length} Zeek MQTT Publish records`);
        return records.length;
    } catch (error) {
        console.error(`[DB] Error inserting Zeek MQTT Publish records:`, error);
        throw error;
    }
}

/**
 * Insert Zeek MQTT Subscribe records
 */
export async function insertZeekMqttSubscribe(records: ZeekMqttSubscribeRecord[]): Promise<number> {
    console.log(`[DB] Inserting ${records.length} Zeek MQTT Subscribe records`);

    try {
        if (records.length === 0) {
            console.log("[DB] No MQTT Subscribe records to insert");
            return 0;
        }

        const data: Prisma.ZeekMqttSubscribeCreateManyInput[] = records.map((record) => ({
            timestamp: zeekTimestampToDate(record.ts),
            uid: record.uid,
            src_ip: record["id.orig_h"],
            src_port: record["id.orig_p"],
            dst_ip: record["id.resp_h"],
            dst_port: record["id.resp_p"],
            topics: record.topics,
            qos_levels: record.qos_levels,
            granted_qos_level: record.granted_qos_level,
            ack: record.ack,
        }));

        await db.zeekMqttSubscribe.createMany({
            data,
            skipDuplicates: true,
        });

        console.log(`[DB] Successfully inserted ${records.length} Zeek MQTT Subscribe records`);
        return records.length;
    } catch (error) {
        console.error(`[DB] Error inserting Zeek MQTT Subscribe records:`, error);
        throw error;
    }
}
