#include <ArduinoJson.h>
#include <BH1750.h>
#include <PubSubClient.h>
#include <WiFi.h>
#include <Wire.h>

// Function declarations
void reconnect();

// WiFi credentials
const char* ssid = "xxx";
const char* password = "xxx";
const char* mqtt_server = "xxx";
const char* sensor_id = "2a3a52fa-0c4e-40c2-942e-79f88b42f597";

// MQTT client
WiFiClient espClient;
PubSubClient client(espClient);

long lastMsg = 0;
BH1750 lightMeter;

void setup() {
    Serial.begin(115200);
    Wire.begin();
    if (!lightMeter.begin()) {
        Serial.println("Could not find BH1750 sensor!");
        while (1)
            ;
    }

    // Connect to WiFi
    Serial.print("Connecting to ");
    Serial.println(ssid);
    WiFi.begin(ssid, password);
    while (WiFi.status() != WL_CONNECTED) {
        delay(500);
        Serial.print(".");
    }
    Serial.println("\nWiFi connected");
    Serial.println(WiFi.localIP());

    client.setServer(mqtt_server, 1883);
}

void loop() {
    if (!client.connected()) {
        reconnect();
    }

    long now = millis();
    if (now - lastMsg > 5000) {
        lastMsg = now;
        float lux = lightMeter.readLightLevel();

        JsonDocument doc;
        char output[200];

        doc["sensor_id"] = sensor_id;
        doc["lux"] = lux;
        serializeJson(doc, output);

        Serial.println(output);
        client.publish("/mqtt/sensors/bh1750", output);
    }
}

void reconnect() {
    while (!client.connected()) {
        Serial.print("Attempting MQTT connection...");
        String clientId = "ESP32BH1750-";
        clientId += String(random(0xffff), HEX);
        if (client.connect(clientId.c_str())) {
            Serial.println("connected");
        } else {
            Serial.print("failed, rc=");
            Serial.print(client.state());
            delay(5000);
        }
    }
}
