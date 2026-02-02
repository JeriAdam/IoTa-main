-- Enable the TimescaleDB extension
CREATE EXTENSION IF NOT EXISTS timescaledb CASCADE;

-- Drop tables if exists (for reset)
DROP TABLE IF EXISTS flow_features;
DROP TABLE IF EXISTS sensor_readings;
DROP TABLE IF EXISTS devices;

-- Drop Zeek tables
DROP TABLE IF EXISTS zeek_conn;
DROP TABLE IF EXISTS zeek_http;
DROP TABLE IF EXISTS zeek_dns;
DROP TABLE IF EXISTS zeek_ssl;
DROP TABLE IF EXISTS zeek_mqtt_connect;
DROP TABLE IF EXISTS zeek_mqtt_publish;
DROP TABLE IF EXISTS zeek_mqtt_subscribe;

CREATE TABLE flow_features (
    id SERIAL,
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    
    -- Flow Identifiers (5-tuple)
    flow_id VARCHAR(255),
    src_ip VARCHAR(45),
    src_port INT,
    dst_ip VARCHAR(45),
    dst_port INT,
    protocol INT,
    
    -- Flow Timing
    flow_duration BIGINT, -- microseconds
    
    -- Packet Counts
    total_fwd_packets INT,
    total_bwd_packets INT,
    
    -- Packet Length Statistics
    total_length_fwd_packets BIGINT,
    total_length_bwd_packets BIGINT,
    fwd_packet_length_max INT,
    fwd_packet_length_min INT,
    fwd_packet_length_mean DOUBLE PRECISION,
    fwd_packet_length_std DOUBLE PRECISION,
    bwd_packet_length_max INT,
    bwd_packet_length_min INT,
    bwd_packet_length_mean DOUBLE PRECISION,
    bwd_packet_length_std DOUBLE PRECISION,
    
    -- Flow Rate
    flow_bytes_per_s DOUBLE PRECISION,
    flow_packets_per_s DOUBLE PRECISION,
    
    -- Inter-Arrival Time (IAT) Statistics
    flow_iat_mean DOUBLE PRECISION,
    flow_iat_std DOUBLE PRECISION,
    flow_iat_max BIGINT,
    flow_iat_min BIGINT,
    fwd_iat_total BIGINT,
    fwd_iat_mean DOUBLE PRECISION,
    fwd_iat_std DOUBLE PRECISION,
    fwd_iat_max BIGINT,
    fwd_iat_min BIGINT,
    bwd_iat_total BIGINT,
    bwd_iat_mean DOUBLE PRECISION,
    bwd_iat_std DOUBLE PRECISION,
    bwd_iat_max BIGINT,
    bwd_iat_min BIGINT,
    
    -- TCP Flags
    fwd_psh_flags INT,
    bwd_psh_flags INT,
    fwd_urg_flags INT,
    bwd_urg_flags INT,
    fin_flag_count INT,
    syn_flag_count INT,
    rst_flag_count INT,
    psh_flag_count INT,
    ack_flag_count INT,
    urg_flag_count INT,
    cwe_flag_count INT,
    ece_flag_count INT,
    
    -- Header Lengths
    fwd_header_length BIGINT,
    bwd_header_length BIGINT,
    
    -- Packets per Second
    fwd_packets_per_s DOUBLE PRECISION,
    bwd_packets_per_s DOUBLE PRECISION,
    
    -- Packet Length Statistics (Overall)
    packet_length_min INT,
    packet_length_max INT,
    packet_length_mean DOUBLE PRECISION,
    packet_length_std DOUBLE PRECISION,
    packet_length_variance DOUBLE PRECISION,
    
    -- Flow Ratios and Averages
    down_up_ratio DOUBLE PRECISION,
    average_packet_size DOUBLE PRECISION,
    fwd_segment_size_avg DOUBLE PRECISION,
    bwd_segment_size_avg DOUBLE PRECISION,
    
    -- Bulk Transfer
    fwd_bytes_bulk_avg DOUBLE PRECISION,
    fwd_packets_bulk_avg DOUBLE PRECISION,
    fwd_bulk_rate_avg DOUBLE PRECISION,
    bwd_bytes_bulk_avg DOUBLE PRECISION,
    bwd_packets_bulk_avg DOUBLE PRECISION,
    bwd_bulk_rate_avg DOUBLE PRECISION,
    
    -- Subflow Features
    subflow_fwd_packets INT,
    subflow_fwd_bytes BIGINT,
    subflow_bwd_packets INT,
    subflow_bwd_bytes BIGINT,
    
    -- Window Sizes
    fwd_init_win_bytes INT,
    bwd_init_win_bytes INT,
    
    -- Active Data Packets
    fwd_act_data_packets INT,
    fwd_seg_size_min INT,
    
    -- Active/Idle Time Statistics
    active_mean DOUBLE PRECISION,
    active_std DOUBLE PRECISION,
    active_max BIGINT,
    active_min BIGINT,
    idle_mean DOUBLE PRECISION,
    idle_std DOUBLE PRECISION,
    idle_max BIGINT,
    idle_min BIGINT,
    
    -- Label for Anomaly Detection
    label VARCHAR(50),
    
    PRIMARY KEY (id, timestamp)
);

CREATE TABLE devices (
    device_id VARCHAR(36) PRIMARY KEY,
    device_name VARCHAR(100) NOT NULL,        -- e.g. "LivingRoomSensor01"
    device_type VARCHAR(50),                  -- e.g. "BME680"
    protocol VARCHAR(50),                     -- e.g. "MQTT", "Zigbee"
    location VARCHAR(100)                     -- optional (e.g. "Living Room")
);

CREATE TABLE sensor_readings (
    reading_id BIGSERIAL,
    device_id VARCHAR(36) NOT NULL REFERENCES devices(device_id),
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    protocol VARCHAR(20),
    active_status BOOLEAN,
    metric_name VARCHAR(50) NOT NULL,
    metric_value DOUBLE PRECISION,
    unit VARCHAR(20),

    PRIMARY KEY (reading_id, timestamp)
);

-- Indexing for faster lookups
CREATE INDEX idx_flow_timestamp ON flow_features (timestamp DESC);
CREATE INDEX idx_flow_src_ip ON flow_features (src_ip);
CREATE INDEX idx_flow_dst_ip ON flow_features (dst_ip);
CREATE INDEX idx_flow_id ON flow_features (flow_id);

-- ============================================================================
-- Zeek Tables - Protocol-specific network analysis
-- ============================================================================

-- Based on Zeek conn.log (https://docs.zeek.org/en/current/logs/conn.html)
CREATE TABLE zeek_conn (
    id BIGSERIAL,
    timestamp TIMESTAMPTZ NOT NULL,
    
    -- Connection Identifiers
    uid VARCHAR(100) NOT NULL,              -- Zeek unique connection ID (PRIMARY CORRELATION KEY)
    src_ip VARCHAR(45) NOT NULL,            -- id.orig_h
    src_port INT,                            -- id.orig_p
    dst_ip VARCHAR(45) NOT NULL,            -- id.resp_h
    dst_port INT,                            -- id.resp_p
    proto VARCHAR(20),                       -- tcp, udp, icmp, unknown_transport
    service VARCHAR(50),                     -- Identified service (http, dns, mqtt, ssl, etc.)
    
    -- Connection Timing
    duration DOUBLE PRECISION,               -- Connection duration in seconds
    
    -- Traffic Metrics - Originator (client/source)
    orig_bytes BIGINT,                       -- Application layer bytes from originator
    orig_pkts BIGINT,                        -- Packets from originator
    orig_ip_bytes BIGINT,                    -- IP layer bytes from originator (w/ headers)
    
    -- Traffic Metrics - Responder (server/destination)
    resp_bytes BIGINT,                       -- Application layer bytes from responder
    resp_pkts BIGINT,                        -- Packets from responder
    resp_ip_bytes BIGINT,                    -- IP layer bytes from responder (w/ headers)
    
    -- Connection State
    conn_state VARCHAR(20),                  -- Connection state flags (SF, S0, REJ, etc.)
    history VARCHAR(100),                    -- Connection history string
    
    -- Derived Metrics (computed at insert time)
    total_bytes BIGINT,                      -- orig_bytes + resp_bytes
    total_pkts BIGINT,                       -- orig_pkts + resp_pkts
    bytes_per_second DOUBLE PRECISION,       -- total_bytes / duration
    packets_per_second DOUBLE PRECISION,     -- total_pkts / duration
    
    -- Anomaly Detection & Classification
    label VARCHAR(50),                       -- For ML training/validation
    anomaly_score DOUBLE PRECISION,          -- Computed anomaly score (if applicable)
    
    -- Metadata
    missed_bytes BIGINT,                     -- Bytes missed in content gaps
    tunnel_parents TEXT[],                   -- Parent tunnel UIDs if applicable
    local_orig BOOLEAN,                      -- Is originator local?
    local_resp BOOLEAN,                      -- Is responder local?
    
    PRIMARY KEY (id, timestamp)
);

-- Indexes for zeek_conn
CREATE INDEX idx_zeek_conn_timestamp ON zeek_conn (timestamp DESC);
CREATE INDEX idx_zeek_conn_uid ON zeek_conn (uid);
CREATE INDEX idx_zeek_conn_src_ip ON zeek_conn (src_ip);
CREATE INDEX idx_zeek_conn_dst_ip ON zeek_conn (dst_ip);
CREATE INDEX idx_zeek_conn_service ON zeek_conn (service);
CREATE INDEX idx_zeek_conn_proto ON zeek_conn (proto);

-- Based on Zeek http.log (https://docs.zeek.org/en/current/logs/http.html)
CREATE TABLE zeek_http (
    id BIGSERIAL,
    timestamp TIMESTAMPTZ NOT NULL,
    
    -- Connection Reference (joins with zeek_conn on uid)
    uid VARCHAR(100) NOT NULL,
    src_ip VARCHAR(45) NOT NULL,
    src_port INT,
    dst_ip VARCHAR(45) NOT NULL,
    dst_port INT,
    
    -- HTTP Request
    method VARCHAR(20),                      -- GET, POST, PUT, DELETE, etc.
    host VARCHAR(255),                       -- Host header value
    uri TEXT,                                -- Request URI
    referrer TEXT,                           -- HTTP Referrer header
    user_agent TEXT,                         -- User-Agent string
    version VARCHAR(10),                     -- HTTP version (1.0, 1.1, 2.0)
    
    -- HTTP Response
    status_code INT,                         -- HTTP status code (200, 404, 500, etc.)
    status_msg VARCHAR(100),                 -- Status message
    
    -- Content Details
    request_body_len BIGINT,                 -- Request body length in bytes
    response_body_len BIGINT,                -- Response body length in bytes
    orig_mime_types TEXT[],                  -- Request MIME types
    resp_mime_types TEXT[],                  -- Response MIME types
    orig_fuids TEXT[],                       -- File unique IDs in request
    resp_fuids TEXT[],                       -- File unique IDs in response
    orig_filenames TEXT[],                   -- Filenames in request
    resp_filenames TEXT[],                   -- Filenames in response
    
    -- Connection Details
    trans_depth INT,                         -- Pipeline depth
    
    -- Authentication
    username VARCHAR(255),                   -- HTTP auth username
    password VARCHAR(255),                   -- HTTP auth password (if captured)
    
    -- Proxy Information
    proxied TEXT[],                          -- Proxy chain
    origin VARCHAR(255),                     -- Origin header
    
    -- Metadata
    tags TEXT[],                             -- Zeek tags
    info_code INT,                           -- Additional info code
    info_msg TEXT,                           -- Additional info message
    
    PRIMARY KEY (id, timestamp)
);

-- Indexes for zeek_http
CREATE INDEX idx_zeek_http_timestamp ON zeek_http (timestamp DESC);
CREATE INDEX idx_zeek_http_uid ON zeek_http (uid);
CREATE INDEX idx_zeek_http_host ON zeek_http (host);
CREATE INDEX idx_zeek_http_uri ON zeek_http USING hash (uri);
CREATE INDEX idx_zeek_http_status ON zeek_http (status_code);
CREATE INDEX idx_zeek_http_method ON zeek_http (method);

-- DNS Query Analysis
-- Based on Zeek dns.log (https://docs.zeek.org/en/current/logs/dns.html)
CREATE TABLE zeek_dns (
    id BIGSERIAL,
    timestamp TIMESTAMPTZ NOT NULL,
    
    -- Connection Reference
    uid VARCHAR(100) NOT NULL,
    src_ip VARCHAR(45) NOT NULL,
    src_port INT,
    dst_ip VARCHAR(45) NOT NULL,
    dst_port INT,
    proto VARCHAR(20),                       -- tcp or udp
    
    -- DNS Query
    trans_id INT,                            -- DNS transaction ID
    query VARCHAR(255),                      -- Domain name queried
    qtype INT,                               -- Query type (numeric)
    qtype_name VARCHAR(20),                  -- Query type name (A, AAAA, MX, PTR, etc.)
    qclass INT,                              -- Query class (numeric)
    qclass_name VARCHAR(20),                 -- Query class name (usually C_INTERNET)
    
    -- DNS Response
    rcode INT,                               -- Response code (numeric)
    rcode_name VARCHAR(50),                  -- Response code name (NOERROR, NXDOMAIN, etc.)
    answers TEXT[],                          -- Array of answer records
    ttls INT[],                              -- Array of TTL values for answers
    rejected BOOLEAN,                        -- Was query rejected?
    
    -- Response Flags
    aa BOOLEAN,                              -- Authoritative Answer
    tc BOOLEAN,                              -- Truncated
    rd BOOLEAN,                              -- Recursion Desired
    ra BOOLEAN,                              -- Recursion Available
    z INT,                                   -- Reserved field
    
    -- Timing
    rtt DOUBLE PRECISION,                    -- Round trip time in seconds
    
    PRIMARY KEY (id, timestamp)
);

-- Indexes for zeek_dns
CREATE INDEX idx_zeek_dns_timestamp ON zeek_dns (timestamp DESC);
CREATE INDEX idx_zeek_dns_uid ON zeek_dns (uid);
CREATE INDEX idx_zeek_dns_query ON zeek_dns (query);
CREATE INDEX idx_zeek_dns_qtype ON zeek_dns (qtype_name);
CREATE INDEX idx_zeek_dns_rcode ON zeek_dns (rcode_name);
CREATE INDEX idx_zeek_dns_src_ip ON zeek_dns (src_ip);

-- SSL/TLS Connection Details
-- Based on Zeek ssl.log (https://docs.zeek.org/en/current/logs/ssl.html)
CREATE TABLE zeek_ssl (
    id BIGSERIAL,
    timestamp TIMESTAMPTZ NOT NULL,
    
    -- Connection Reference
    uid VARCHAR(100) NOT NULL,
    src_ip VARCHAR(45) NOT NULL,
    src_port INT,
    dst_ip VARCHAR(45) NOT NULL,
    dst_port INT,
    
    -- SSL/TLS Protocol Details
    version VARCHAR(20),                     -- SSL/TLS version (SSLv3, TLSv1.2, TLSv1.3, etc.)
    cipher VARCHAR(100),                     -- Cipher suite negotiated
    curve VARCHAR(50),                       -- Elliptic curve used (ECDHE)
    
    -- Server Identity
    server_name VARCHAR(255),                -- SNI (Server Name Indication) value
    sni_matches_cert BOOLEAN,                -- Does SNI match certificate?
    
    -- Certificate Information
    cert_chain_fps TEXT[],                   -- Server certificate chain fingerprints (SHA1)
    client_cert_chain_fps TEXT[],            -- Client certificate chain fingerprints
    
    -- Connection Status
    established BOOLEAN,                     -- Was handshake successful?
    resumed BOOLEAN,                         -- Was session resumed?
    
    -- Protocol Details
    next_protocol VARCHAR(50),               -- ALPN negotiated protocol (h2, http/1.1, etc.)
    ssl_history VARCHAR(100),                -- SSL connection history string
    last_alert VARCHAR(50),                  -- Last SSL/TLS alert message
    
    PRIMARY KEY (id, timestamp)
);

-- Indexes for zeek_ssl
CREATE INDEX idx_zeek_ssl_timestamp ON zeek_ssl (timestamp DESC);
CREATE INDEX idx_zeek_ssl_uid ON zeek_ssl (uid);
CREATE INDEX idx_zeek_ssl_server_name ON zeek_ssl (server_name);
CREATE INDEX idx_zeek_ssl_version ON zeek_ssl (version);
CREATE INDEX idx_zeek_ssl_established ON zeek_ssl (established);

-- MQTT Connection Events
-- Based on Zeek mqtt_connect.log
CREATE TABLE zeek_mqtt_connect (
    id BIGSERIAL,
    timestamp TIMESTAMPTZ NOT NULL,
    
    -- Connection Reference
    uid VARCHAR(100) NOT NULL,
    src_ip VARCHAR(45) NOT NULL,
    src_port INT,
    dst_ip VARCHAR(45) NOT NULL,
    dst_port INT,
    
    -- MQTT Protocol Details
    proto_name VARCHAR(20),                  -- Protocol name (usually "MQTT")
    proto_version VARCHAR(10),               -- MQTT version (3.1, 3.1.1, 5.0)
    client_id VARCHAR(255),                  -- MQTT client identifier
    connect_status VARCHAR(50),              -- Connection status/return code
    
    -- Last Will and Testament
    will_topic VARCHAR(255),                 -- Last will topic
    will_payload TEXT,                       -- Last will message payload
    
    PRIMARY KEY (id, timestamp)
);

-- Indexes for zeek_mqtt_connect
CREATE INDEX idx_zeek_mqtt_connect_timestamp ON zeek_mqtt_connect (timestamp DESC);
CREATE INDEX idx_zeek_mqtt_connect_uid ON zeek_mqtt_connect (uid);
CREATE INDEX idx_zeek_mqtt_connect_client_id ON zeek_mqtt_connect (client_id);
CREATE INDEX idx_zeek_mqtt_connect_src_ip ON zeek_mqtt_connect (src_ip);

-- MQTT Message Publishing
-- Based on Zeek mqtt_publish.log
CREATE TABLE zeek_mqtt_publish (
    id BIGSERIAL,
    timestamp TIMESTAMPTZ NOT NULL,
    
    -- Connection Reference
    uid VARCHAR(100) NOT NULL,
    src_ip VARCHAR(45) NOT NULL,
    src_port INT,
    dst_ip VARCHAR(45) NOT NULL,
    dst_port INT,
    
    -- Message Direction
    from_client BOOLEAN,                     -- TRUE if from client to broker, FALSE if broker to client
    
    -- Message Details
    topic VARCHAR(255),                      -- MQTT topic
    payload TEXT,                            -- Message payload (may be truncated)
    payload_len INT,                         -- Full payload length in bytes
    qos INT,                                 -- Quality of Service (0, 1, 2)
    retain BOOLEAN,                          -- Retain flag
    status VARCHAR(50),                      -- Publish status
    
    PRIMARY KEY (id, timestamp)
);

-- Indexes for zeek_mqtt_publish
CREATE INDEX idx_zeek_mqtt_publish_timestamp ON zeek_mqtt_publish (timestamp DESC);
CREATE INDEX idx_zeek_mqtt_publish_uid ON zeek_mqtt_publish (uid);
CREATE INDEX idx_zeek_mqtt_publish_topic ON zeek_mqtt_publish (topic);
CREATE INDEX idx_zeek_mqtt_publish_from_client ON zeek_mqtt_publish (from_client);
CREATE INDEX idx_zeek_mqtt_publish_src_ip ON zeek_mqtt_publish (src_ip);

-- MQTT Topic Subscriptions
-- Based on Zeek mqtt_subscribe.log
CREATE TABLE zeek_mqtt_subscribe (
    id BIGSERIAL,
    timestamp TIMESTAMPTZ NOT NULL,
    
    -- Connection Reference
    uid VARCHAR(100) NOT NULL,
    src_ip VARCHAR(45) NOT NULL,
    src_port INT,
    dst_ip VARCHAR(45) NOT NULL,
    dst_port INT,
    
    -- Subscription Details
    topics TEXT[],                           -- Array of subscribed topics
    qos_levels INT[],                        -- Array of requested QoS levels
    granted_qos_level INT[],                 -- Array of granted QoS levels
    ack BOOLEAN,                             -- Subscription acknowledgment received
    
    PRIMARY KEY (id, timestamp)
);

-- Indexes for zeek_mqtt_subscribe
CREATE INDEX idx_zeek_mqtt_subscribe_timestamp ON zeek_mqtt_subscribe (timestamp DESC);
CREATE INDEX idx_zeek_mqtt_subscribe_uid ON zeek_mqtt_subscribe (uid);
CREATE INDEX idx_zeek_mqtt_subscribe_src_ip ON zeek_mqtt_subscribe (src_ip);

-- Create hypertable for TimescaleDB
SELECT create_hypertable('flow_features', 'timestamp');
SELECT create_hypertable('sensor_readings', 'timestamp');

SELECT create_hypertable('zeek_conn', 'timestamp');
SELECT create_hypertable('zeek_http', 'timestamp');
SELECT create_hypertable('zeek_dns', 'timestamp');
SELECT create_hypertable('zeek_ssl', 'timestamp');
SELECT create_hypertable('zeek_mqtt_connect', 'timestamp');
SELECT create_hypertable('zeek_mqtt_publish', 'timestamp');
SELECT create_hypertable('zeek_mqtt_subscribe', 'timestamp');
