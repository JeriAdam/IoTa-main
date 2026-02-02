# TimescaleDB + Grafana + Redis (Docker Compose)

- Spin up TimescaleDB, Grafana, and Redis using docker-compose.

## Quick start

Ensure you have Docker Compose installed and running, then run:

```bash
docker compose up -d
```

## Services

- **Grafana:** http://localhost:3000 (admin / admin)
- **PostgreSQL:** localhost:5432 (db: iot_data, user: postgres, pass: password)
- **Redis:** localhost:6379 (no password by default)

## Grafana

**Accessing the dashboard and data source:**

- Dashboard: _Home_ > _Dashboards_ > _IoT Analytics Dashboard_
- Data source: _Home_ > _Explore_ > _TimescaleDB_

**Configuration:**

- Host: timescaledb:5432
- Database: iot_data
- User: postgres
- Password: password
- TimescaleDB: ON

## Redis

Redis is used for job queue management (BullMQ) in the PCAP processing pipeline.

**Configuration:**

- Port: 6379
- Persistence: AOF (Append-Only File) enabled
- Max memory: 256MB (LRU eviction policy)
- Health check: `redis-cli ping`

**Test connection:**

```bash
docker exec -it redis redis-cli ping
# Expected: PONG
```

**Monitor queue:**

```bash
# Check Redis info
docker exec -it redis redis-cli INFO

# Monitor real-time commands
docker exec -it redis redis-cli MONITOR
```

**Bull Board Queue UI:**
Access the queue monitoring dashboard at: http://localhost:3001/admin/queues (when backend is running)

## Reset

```bash
docker compose down -v && docker compose up -d
```
