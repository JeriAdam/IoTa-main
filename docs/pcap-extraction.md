# PCAP Feature Extraction Tool Selection

## Overview

This document summarizes the evaluation of PCAP feature extraction tools for the IOTA IoT network analysis pipeline. Our approach is inspired by the **CIC (Canadian Institute for Cybersecurity) dataset methodology**, specifically the IoT-DIAD-2024 and CICIoT2023 datasets.

## Dual-Extractor Approach

The `iota` pipeline uses a **dual-extractor architecture** combining two complementary tools:

1. **NFStream** - Primary extractor for packet-based features
2. **CICFlowMeter** - Secondary extractor for flow-based features

This hybrid approach provides comprehensive coverage of both packet-level and flow-level features, supporting multiple analysis use cases.

### Primary Extractor: NFStream

**[NFStream](https://nfstream.org)** extracts packet-based features and real-time flow statistics.

#### Why NFStream?

- **Packet-level analysis** - Captures individual packet characteristics
- **High feature coverage** - 85-90% of packet features built-in
- **Protocol dissection** - TLS, HTTP, DNS support via nDPI library
- **Research-grade** - Published in Computer Networks journal (2020)
- **High performance** - 20-25 MB/s with multi-threading
- **Python-based** - Easy integration with Node.js backend
- **Extensible** - NFPlugin system for custom features
- **Works with incomplete flows** - Processes all packets regardless of flow state

**Note:** NFStream was replaced by Zeek during the protocol migration. See `zeek-migration.md` for details.

### Secondary Extractor: CICFlowMeter

**[CICFlowMeter](https://github.com/ahlashkari/CICFlowMeter)** extracts flow-based statistical features for anomaly detection.

#### Why CICFlowMeter?

- **Flow-level analysis** - Comprehensive bidirectional flow statistics
- **Research-standard tool** - Widely cited in IDS/IPS research
- **CIC dataset compatibility** - Used in CICIoT2023 and IoT-DIAD-2024
- **Complementary to NFStream** - Different feature perspective
- **Java implementation** - Stable and reliable native packet processing

#### CICFlowMeter Output

CICFlowMeter writes to the `flow_features` table with ~89 columns including:

- Flow timing and duration
- Packet counts and sizes (forward/backward)
- Inter-arrival time (IAT) statistics
- TCP flags and header lengths
- Active/idle time statistics

#### Important Note

CICFlowMeter **only extracts completed bidirectional flows** (flows with FIN/RST flags). It will return 0 flows for:

- Incomplete captures
- Ongoing/active connections
- Unidirectional traffic

This is expected behavior and not an error.

#### Implementation: Java CICFlowMeter

The IOTA pipeline uses the **official Java implementation** of CICFlowMeter (v4.0) rather than the Python port. This decision was made after discovering critical bugs in the Python `cicflowmeter` library.

##### Why Java Instead of Python?

**Python Library Issues (v0.2.0)**:

- Returns 0 flows for all PCAPs due to Scapy link-layer decoding bug
- Known issues: [#16](https://github.com/hieulw/cicflowmeter/issues/16), [#15](https://github.com/hieulw/cicflowmeter/issues/15), [#8](https://github.com/hieulw/cicflowmeter/issues/8), [#3](https://github.com/hieulw/cicflowmeter/issues/3)
- Root cause: Scapy `AsyncSniffer` fails to decode Ethernet link-layer type [1]
- Packets reported as `<Sniffed: Other:43>` instead of `TCP:43`
- Community fork with inconsistent maintenance

**Java Implementation Advantages**:

- Official CICFlowMeter implementation by CIC researchers
- Uses native jnetpcap library (JNI) for reliable packet capture
- Correctly handles Ethernet PCAP link-layer encoding
- Proven track record in academic research and CIC dataset generation
- Returns correct flow counts for all test PCAPs

##### Setup Requirements

CICFlowMeter requires Java 8 or higher. The tool has been tested and works with modern Java versions including Java 21:

```bash
# Install Java using SDKMAN (recommended)
curl -s "https://get.sdkman.io" | bash
source "$HOME/.sdkman/bin/sdkman-init.sh"

# Install Java (any version 8+)
sdk install java 21.0.6-jbr  # Modern Java (recommended)
# OR
sdk install java 8.0.442-amzn  # Legacy Java 8

sdk use java 21.0.6-jbr
```

Alternative: Install via package manager

```bash
# Ubuntu/Debian
sudo apt-get install openjdk-21-jdk  # or openjdk-17-jdk, openjdk-11-jdk
```

##### Architecture

The Python wrapper (`cicflowmeter-extractor.py`) calls the Java CICFlowMeter via subprocess:

```
PCAP File
    ↓
Python Wrapper (cicflowmeter-extractor.py)
    ↓
Java CICFlowMeter (CICFlowMeter/bin/cfm)
    ↓
    Uses jnetpcap native library (libjnetpcap.so)
    ↓
CSV Output (temporary directory)
    ↓
Python Wrapper parses CSV
    ↓
JSON Output (returned to Node.js)
```

**Files**:

- `CICFlowMeter/` - Pre-built Java distribution
- `CICFlowMeter/bin/cfm` - Command-line interface
- `CICFlowMeter/lib/native/` - Native libraries (libjnetpcap.so)
- `backend/workers/utils/cicflowmeter-extractor.py` - Python subprocess wrapper

## Tools Considered

The following tools were evaluated before selecting the dual-extractor approach:

### 1. NFStream

**Links**: [Website](https://nfstream.org) | [GitHub](https://github.com/nfstream/nfstream) | [Paper](https://doi.org/10.1016/j.comnet.2021.108719)

**Pros**:

- ✅ Packet-level and real-time flow features
- ✅ 85-90% feature coverage out-of-the-box
- ✅ Deep packet inspection (2000+ protocols via nDPI)
- ✅ Multi-threaded performance (20-25 MB/s)
- ✅ Extensible plugin system
- ✅ Works with incomplete/ongoing flows
- ✅ ML-ready (Pandas/CSV export)
- ✅ Active development (1.2k+ stars)

**Cons**:

- ⚠️ Python dependency required
- ⚠️ Some features need custom plugins (~10-15%)

**Feature Coverage**: 85-90% built-in, 95-100% with plugins

---

### 2. CICFlowMeter ⭐ (Selected - Secondary)

**Links**: [GitHub](https://github.com/ahlashkari/CICFlowMeter) | [CIC Datasets](https://www.unb.ca/cic/datasets/)

**Pros**:

- ✅ Research-standard tool (widely cited)
- ✅ Used in CICIoT2023 and IoT-DIAD-2024 datasets
- ✅ Comprehensive flow-level statistical features
- ✅ Well-tested in academic environments
- ✅ Python implementation available
- ✅ Complements NFStream's packet features

**Cons**:

- ⚠️ Requires completed bidirectional flows
- ⚠️ Returns 0 flows for incomplete captures
- ⚠️ No protocol dissection (missing TLS/HTTP/DNS)
- ⚠️ Slower than NFStream (5-10 MB/s)

**Feature Coverage**: ~60% of packet features, 100% of flow statistical features

---

### 3. DPKT

**Links**: [GitHub](https://github.com/kbandla/dpkt) | [Docs](https://dpkt.readthedocs.io)

**Pros**:

- ✅ Fast and lightweight
- ✅ Python-based (easy integration)
- ✅ Full packet-level control

**Cons**:

- ❌ Low-level library (requires custom feature logic)
- ❌ No built-in feature extraction
- ❌ Must implement all aggregations manually

**Feature Coverage**: 100% (with significant custom development)

**Status**: Not selected - NFStream provides better out-of-the-box features

---

### 4. PyShark

**Links**: [GitHub](https://github.com/KimiNewt/pyshark)

**Pros**:

- ✅ Python wrapper for tshark
- ✅ Comprehensive protocol support

**Cons**:

- ❌ Slower than native libraries
- ❌ Process overhead (spawns tshark)
- ❌ No built-in feature aggregation

**Feature Coverage**: 100% (with custom aggregation logic)

**Status**: Not selected - Performance and complexity concerns

---

### 5. Scapy

**Links**: [Website](https://scapy.net) | [GitHub](https://github.com/secdev/scapy)

**Pros**:

- ✅ Extremely flexible
- ✅ Excellent protocol coverage

**Cons**:

- ❌ Very slow for large PCAPs
- ❌ No built-in feature extraction
- ❌ Memory intensive

**Feature Coverage**: 100% (with custom logic, but slow)

**Status**: Not selected - Performance prohibitive for production use

---

## Comparison Matrix

| Tool                | Type         | Language   | Feature Coverage | Performance | Integration | Research Usage | Score     |
| ------------------- | ------------ | ---------- | ---------------- | ----------- | ----------- | -------------- | --------- |
| **NFStream**        | Packet-based | Python/C++ | ⭐⭐⭐⭐⭐       | ⭐⭐⭐⭐⭐  | ⭐⭐⭐⭐⭐  | ⭐⭐⭐⭐       | **24/25** |
| **CICFlowMeter** ⭐ | Flow-based   | Python     | ⭐⭐⭐⭐         | ⭐⭐⭐      | ⭐⭐⭐⭐    | ⭐⭐⭐⭐⭐     | **20/25** |
| **DPKT**            | Packet-based | Python     | ⭐⭐⭐⭐⭐       | ⭐⭐⭐      | ⭐⭐        | ⭐⭐⭐⭐       | **17/25** |
| **PyShark**         | Packet-based | Python     | ⭐⭐⭐⭐         | ⭐⭐        | ⭐⭐        | ⭐⭐⭐         | **14/25** |
| **Scapy**           | Packet-based | Python     | ⭐⭐⭐⭐         | ⭐          | ⭐          | ⭐⭐⭐         | **13/25** |
| **Zeek** ⭐         | Packet-based | C++/Script | ⭐⭐⭐⭐⭐       | ⭐⭐⭐⭐⭐  | ⭐⭐        | ⭐⭐⭐⭐⭐     | **22/25** |

---

### 6. Zeek (Formerly Bro)

**Links**: [Website](https://zeek.org/) | [GitHub](https://github.com/zeek/zeek) | [Docs](https://docs.zeek.org/en/lts/)

**Pros**:

- ✅ Highly extensible and customizable via Zeek scripting language
- ✅ Can replace both NFStream and CICFlowMeter
- ✅ High-performance C++ core
- ✅ Stateful protocol analysis
- ✅ Can provide 100% of required features with custom scripting

**Cons**:

- ⚠️ Steeper learning curve than Python-based tools

**Feature Coverage**: 100% (with custom scripting)

**Status**: Under consideration as a potential replacement for the dual-extractor pipeline.

---

## CIC Dataset Inspiration

Our feature extraction approach is inspired by the **Canadian Institute for Cybersecurity (CIC)** methodology used in:

- **IoT-DIAD-2024**: Latest IoT intrusion detection dataset
- **CICIoT2023**: Real-time IoT attack dataset with 33 attack types
- **CICFlowMeter**: Standard flow-based feature extraction tool

## Implementation

The dual-extractor pipeline processes each PCAP through both extractors:

```
PCAP File → Processing Queue
    ↓
    ├─→ Zeek Extractor
    ↓
    └─→ CICFlowMeter Extractor → flow_features table
    ↓
Success/Failure
```

### Processing Pipeline

1. **File acquisition**: PCAP moved from `uploads/incoming/` to `uploads/processing/`
2. **Zeek extraction**
3. **CICFlowMeter extraction**: Flow features extracted and inserted into `flow_features` (may be 0)
4. **Completion**:
    - Success: PCAP deleted, metrics logged
    - Failure: PCAP moved to `uploads/failed/` for investigation

### Key Implementation Files

- `backend/workers/utils/pcap-processor.ts` - Main orchestration logic
- `backend/workers/utils/cicflowmeter-extractor.py` - CICFlowMeter wrapper (flow features)
- `backend/workers/utils/db-inserter.ts` - Database insertion with chunking (handles PostgreSQL parameter limits)

### Performance Optimizations

1. **Chunked insertions**: Large batches split to avoid PostgreSQL's 65,534 parameter limit
    - flow_features: 500 records per chunk (~44,500 parameters)

2. **Sequential processing**: Extractors run sequentially to avoid resource contention

3. **Graceful handling**: Pipeline succeeds even if CICFlowMeter returns 0 flows

### Testing

The pipeline includes a comprehensive test suite using Vitest:

```bash
# Run all tests
npm test

# Run tests in watch mode
npm run test:watch

# Run tests with UI
npm run test:ui
```

**Test PCAPs**: The test suite includes 4 PCAP files:

1. **http_complete.pcap** (26 KB, 43 packets)
    - Source: [Wireshark Sample Captures](https://gitlab.com/wireshark/wireshark/-/wikis/uploads/27707187aeb30df68e70c8fb9d614981/http.cap)
    - Tests HTTP traffic with TCP handshake
    - Expected results: 43 packet features, 5 flow features (complete TCP flows)

2. **telnet_complete.pcap** (9 KB, 48 packets)
    - Source: [Wireshark Sample Captures](https://gitlab.com/wireshark/wireshark/-/wikis/uploads/__moin_import__/attachments/SampleCaptures/telnet-cooked.pcap)
    - Tests Telnet session capture
    - Expected results: 48 packet features, 3 flow features (complete TCP flows)

3. **mysql_complete.pcap** (6.4 KB, 38 packets)
    - Source: [Wireshark Sample Captures](https://gitlab.com/wireshark/wireshark/-/wikis/uploads/__moin_import__/attachments/SampleCaptures/mysql_complete.pcap)
    - Tests MySQL protocol capture
    - Expected results: 38 packet features, 2 flow features (complete TCP flows)

**Test Suite**: `test/pcap-processor.test.ts` includes four test cases:

1. **HTTP capture test** - Tests HTTP traffic processing (http_complete.pcap)
2. **Telnet capture test** - Tests Telnet session processing (telnet_complete.pcap)
3. **MySQL capture test** - Tests MySQL protocol processing (mysql_complete.pcap)

All tests verify:

- Pipeline completes successfully
- NFStream extracts packet features (>0 records)
- CICFlowMeter gracefully handles cases with 0 flow features
- Database insertion succeeds
- Database cleanup runs after all tests

**Test Timeout**: 120 seconds (PCAP processing is computationally intensive)

Example test output:

```
✓ test/pcap-processor.test.ts (4)
  ✓ PCAP Processor (4)
    ✓ should process HTTP capture (http_complete.pcap)
    ✓ should process Telnet capture (telnet_complete.pcap)
    ✓ should process MySQL capture (mysql_complete.pcap)
```

## References

### Tools

- **NFStream**: https://nfstream.org | https://github.com/nfstream/nfstream
- **CICFlowMeter**: https://github.com/ahlashkari/CICFlowMeter
- **DPKT**: https://github.com/kbandla/dpkt | https://dpkt.readthedocs.io
- **nDPI**: https://github.com/ntop/nDPI (used by NFStream)
- **PyShark**: https://github.com/KimiNewt/pyshark
- **Scapy**: https://scapy.net | https://github.com/secdev/scapy

### Research Papers

- **NFStream**: Aouini, Z., & Pekar, A. (2020). "NFStream: A Flexible Network Data Analysis Framework." _Computer Networks_, 204, 108719. https://doi.org/10.1016/j.comnet.2021.108719
- **CIC Datasets**: Canadian Institute for Cybersecurity. https://www.unb.ca/cic/datasets/
- **CICIoT2023**: Neto, E. C. P., et al. (2023). "CICIoT2023: A Real-Time Dataset and Benchmark for Large-Scale Attacks in IoT Environment."

### Related Documentation

- **Database Schema**: `prisma/schema.prisma`
- **NFStream Extractor**: `backend/workers/utils/nfstream-extractor.py` - Packet feature extractor
- **CICFlowMeter Extractor**: `backend/workers/utils/cicflowmeter-extractor.py` - Flow feature extractor
- **Pipeline Orchestrator**: `backend/workers/utils/pcap-processor.ts` - Dual-extractor coordination
- **Database Inserter**: `backend/workers/utils/db-inserter.ts` - Chunked insertion logic
- **Test Suite**: `test/pcap-processor.test.ts` - Vitest integration tests

### Test Results

**Test PCAP 1**: `test_capture.pcap` (95 KB)

- Packet features: 11 records ✅
- Flow features: 0 records (expected - incomplete flows) ✅

**Test PCAP 2**: `complete_flows.pcap` (9.2 MB, 641 packets)

- Packet features: 641 records ✅
- Flow features: 0 records (expected - incomplete flows) ✅
- Chunking: 3 batches (300 + 300 + 41) ✅

### Production Deployment

The pipeline is ready for production use via BullMQ worker queue:

```bash
npm run worker  # Start PCAP processing workers
```
