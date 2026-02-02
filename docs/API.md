### API Endpoints

| Endpoint         | Verb | Parameters                                                                          | Comment                                                                   |
| ---------------- | ---- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| /api             | GET  | None                                                                                | Welcome message endpoint                                                  |
| /api/sensor      | POST | {`sensor_id`: UUID, `metric`: String, `unit`: String, `measurement`: number/String} | Sensor data placeholder endpoint                                          |
| /api/pcap/upload | POST | `pcap` (multipart/form-data file)                                                   | Upload PCAP file for processing. Validates format and queues for analysis |
| /admin/queues    | GET  | None                                                                                | Bull Board dashboard for monitoring pcap processing queue                 |
