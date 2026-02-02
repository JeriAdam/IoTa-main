# Zeek Migration Summary - Hybrid Approach

## Quick Reference

### What We're Replacing

- ❌ **NFStream** (nfstream-extractor.py) → Replaced by Zeek
- ❌ **packet_features table** (165 columns - rarely used)

### What We're Adding

- ✅ **Zeek** - Industry-standard network analyzer with protocol-specific intelligence
  ✅ **7 new Zeek tables** (zeek_conn, zeek_http, zeek_dns, zeek_ssl, zeek_mqtt\_\*)

### What We're Keeping

- ✅ **CICFlowMeter** (unchanged) - Still needed for ML statistical features
- ✅ **flow_features table** (87 columns) - Still used for ML training

### Architecture: Dual Pipeline

```
PCAP → Zeek → 7 Zeek tables (for monitoring & Grafana)
     → CICFlowMeter → flow_features table (for ML training)
```

### Key Advantages

1. ✅ **Protocol-aware**: Zeek extracts application-layer details (URLs, DNS, MQTT topics)
2. ✅ **IoT-optimized**: Native MQTT support (3 log types)
3. ✅ **Correlation-ready**: UID field links all events for a connection
4. ✅ **Meaningful schema**: Protocol fields instead of generic packet stats
5. ✅ **ML-ready**: CICFlowMeter provides 87 statistical features for anomaly detection
6. ✅ **Best of both**: Protocol intelligence + statistical analysis

## New Database Schema Overview

### Dual Schema Architecture

**Zeek Tables** (7 tables - for monitoring):

```
zeek_conn (connection base - JOIN hub)
├── zeek_http (HTTP details)
├── zeek_dns (DNS queries)
├── zeek_ssl (TLS details)
├── zeek_mqtt_connect (MQTT connections)
├── zeek_mqtt_publish (MQTT messages)
└── zeek_mqtt_subscribe (MQTT subscriptions)
```

**CICFlowMeter Table** (retained - for ML):

```
flow_features (87 statistical features)
```

## The Magic: UID Correlation

All Zeek tables joined via: `uid` (connection unique ID)

### Key Correlation Field: `uid`

Every Zeek log contains a `uid` field that uniquely identifies a connection. This allows you to correlate events across protocols.

**Example:**

```
uid: CAeBgB3MzXKwg7G3M3
├── zeek_conn: connection metrics (bytes, packets, duration)
├── zeek_http: HTTP request/response details
└── zeek_ssl: TLS handshake information
```

All Zeek logs share a **`uid`** field - a unique connection identifier:

```
Connection uid: CZbcD41JrK9zXtPmS
├── conn.log: duration=5.2s, bytes=1543
├── http.log: GET /api/sensor, status=200
└── ssl.log: TLS 1.3, cipher=TLS_AES_128_GCM_SHA256
```

**Join them in SQL:**

```sql
SELECT c.*, h.uri, s.version
FROM zeek_conn c
JOIN zeek_http h ON c.uid = h.uid
JOIN zeek_ssl s ON c.uid = s.uid;
```

### Expected Processing Pipeline

```
PCAP file
    ├─→ Zeek Analyzer
    │       ↓
    │   Multiple JSON logs (conn, http, dns, ssl, mqtt, etc.)
    │       ↓
    │   zeek-extractor.ts (parse and correlate)
    │       ↓
    │   Zeek tables (zeek_conn, zeek_http, etc.)
    │
    └─→ CICFlowMeter
            ↓
        flow.csv (87 statistical features)
            ↓
        flow_features table

PCAP file
↓
Zeek Analyzer
↓
Multiple JSON logs (conn, http, dns, ssl, mqtt, etc.)
↓
zeek-extractor.ts (parse and correlate)
↓
Database batch insert
↓
TimescaleDB tables (zeek_conn, zeek_http, etc.)

```

## Resources

- **Zeek Documentation**: https://docs.zeek.org/
- **Zeek JSON Logs**: https://docs.zeek.org/en/master/logs/index.html
- **Zeek MQTT Analyzer**: https://docs.zeek.org/en/master/scripts/base/protocols/mqtt/main.zeek.html
