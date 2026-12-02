#include <SPI.h>
#include <MFRC522.h>
#include <WiFi.h>
#include <PubSubClient.h>
#include <DIYables_LCD_I2C.h>
#include <time.h>

// ---------------- CONFIGURATION ----------------

const char* WIFI_SSID = "FES-SuS";
const char* WIFI_PASSWORD = "SuS-WLAN!Key24";

const char* MQTT_BROKER_ADDRESS = "attendance-manager.local";
const uint16_t MQTT_PORT = 1883;
const char* MQTT_CLIENT_ID = "esp32-rfid-reader";
const char* MQTT_USERNAME = "";
const char* MQTT_PASSWORD = "";

// Germany: CET/CEST with automatic daylight-saving changes.
const char* TZ_INFO = "CET-1CEST,M3.5.0,M10.5.0/3";

// MQTT topics (kept from your original sketch)
const char* TOPIC_STATUS      = "attendance/esp32/status";
const char* TOPIC_COMMANDS    = "attendance/esp32/commands";
const char* TOPIC_SET_COMMAND = "attendance/server/setRfid";
const char* TOPIC_SET_RESULT  = "attendance/server/setResult";
const char* TOPIC_SET_CARD    = "attendance/reader/set";
const char* TOPIC_SCAN        = "attendance/reader/scan";
const char* TOPIC_SCAN_RESULT = "attendance/server/scanResult";

// Timing
const unsigned long SCAN_COOLDOWN_MS       = 2000;
const unsigned long SCAN_RESULT_TIMEOUT_MS = 7000;
const unsigned long SET_MODE_TIMEOUT_MS    = 30000;
const unsigned long RESULT_DISPLAY_MS      = 3000;
const unsigned long ERROR_DISPLAY_MS       = 2500;
const unsigned long WIFI_RETRY_MS          = 10000;
const unsigned long MQTT_RETRY_MS          = 5000;

// Hardware
DIYables_LCD_I2C lcd(0x27, 16, 2);
#define SS_PIN  5
#define RST_PIN 27
MFRC522 rfid(SS_PIN, RST_PIN);

WiFiClient espClient;
PubSubClient mqtt(espClient);

// ---------------- STATE ----------------

enum ReaderMode { MODE_NORMAL, MODE_SET };
ReaderMode currentMode = MODE_NORMAL;

enum DisplayMode { DISPLAY_CLOCK, DISPLAY_MESSAGE };
DisplayMode displayMode = DISPLAY_CLOCK;

String pendingRequestId = "";
bool scanPending = false;
unsigned long scanPendingSince = 0;

bool hasScannedBefore = false;
unsigned long lastScanTime = 0;
unsigned long setModeSince = 0;

String currentLine1 = "";
String currentLine2 = "";
bool messageHasTimeout = false;
unsigned long messageUntil = 0;

unsigned long lastWifiAttempt = 0;
unsigned long lastMqttAttempt = 0;
bool wifiWasConnected = false;

int lastDisplayedSecond = -1;

// ---------------- DECLARATIONS ----------------

void beginWifi();
void maintainWifi();
void maintainMqtt();
void mqttCallback(char* topic, byte* payload, unsigned int length);
void handleMqttMessage(const String& topic, const String& message);
void subscribeMqttTopics();
void handleCardRead(const String& uid);
void showMessage(const String& line1, const String& line2 = "",
                 unsigned long durationMs = 0);
void showClockImmediately();
void updateDisplay();
void updateClockDisplay();
String extractJsonField(const String& json, const String& field);

// ---------------- SETUP ----------------

void setup() {
  Serial.begin(115200);
  delay(100);

  lcd.init();
  lcd.backlight();
  showMessage("Starting reader", "Please wait", 0);

  SPI.begin();
  rfid.PCD_Init();

  mqtt.setServer(MQTT_BROKER_ADDRESS, MQTT_PORT);
  mqtt.setCallback(mqttCallback);
  mqtt.setKeepAlive(30);
  mqtt.setSocketTimeout(2);

  beginWifi();

  // ESP32 system time uses the configured local timezone and NTP servers.
  configTzTime(TZ_INFO, "pool.ntp.org", "time.nist.gov", "time.google.com");

  Serial.println("RFID attendance reader starting.");
}

// ---------------- MAIN LOOP ----------------

void loop() {
  maintainWifi();
  maintainMqtt();

  if (mqtt.connected()) {
    mqtt.loop();
  }

  const unsigned long now = millis();

  if (scanPending && now - scanPendingSince >= SCAN_RESULT_TIMEOUT_MS) {
    scanPending = false;
    showMessage("No server reply", "Please try again", ERROR_DISPLAY_MS);
  }

  if (currentMode == MODE_SET &&
      now - setModeSince >= SET_MODE_TIMEOUT_MS) {
    currentMode = MODE_NORMAL;
    pendingRequestId = "";
    showMessage("RFID setup", "Timed out", ERROR_DISPLAY_MS);
  }

  if (rfid.PICC_IsNewCardPresent() && rfid.PICC_ReadCardSerial()) {
    String uid;
    uid.reserve(rfid.uid.size * 2);

    for (byte i = 0; i < rfid.uid.size; i++) {
      if (rfid.uid.uidByte[i] < 0x10) uid += '0';
      uid += String(rfid.uid.uidByte[i], HEX);
    }
    uid.toUpperCase();

    handleCardRead(uid);

    rfid.PICC_HaltA();
    rfid.PCD_StopCrypto1();
  }

  updateDisplay();
  delay(2);
}

// ---------------- WI-FI ----------------

void beginWifi() {
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  lastWifiAttempt = millis();

  Serial.print("Connecting to Wi-Fi: ");
  Serial.println(WIFI_SSID);
  showMessage("Connecting WiFi", "", 0);
}

void maintainWifi() {
  const bool connected = (WiFi.status() == WL_CONNECTED);

  if (connected && !wifiWasConnected) {
    wifiWasConnected = true;
    Serial.print("Wi-Fi connected. IP: ");
    Serial.println(WiFi.localIP());

    if (displayMode == DISPLAY_MESSAGE &&
        currentLine1 == "Connecting WiFi") {
      showMessage("WiFi connected", "", 1200);
    }
    return;
  }

  if (!connected && wifiWasConnected) {
    wifiWasConnected = false;
    Serial.println("Wi-Fi connection lost.");
    showMessage("WiFi disconnected", "Reconnecting...", 2000);
  }

  if (connected) return;

  if (millis() - lastWifiAttempt >= WIFI_RETRY_MS) {
    lastWifiAttempt = millis();
    Serial.println("Retrying Wi-Fi...");
    WiFi.disconnect();
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  }
}

// ---------------- MQTT ----------------

void maintainMqtt() {
  if (WiFi.status() != WL_CONNECTED || mqtt.connected()) return;
  if (millis() - lastMqttAttempt < MQTT_RETRY_MS) return;

  lastMqttAttempt = millis();

  Serial.print("Connecting to MQTT ");
  Serial.print(MQTT_BROKER_ADDRESS);
  Serial.print(":");
  Serial.println(MQTT_PORT);

  bool connected;
  if (MQTT_USERNAME != nullptr && strlen(MQTT_USERNAME) > 0) {
    connected = mqtt.connect(MQTT_CLIENT_ID, MQTT_USERNAME, MQTT_PASSWORD);
  } else {
    connected = mqtt.connect(MQTT_CLIENT_ID);
  }

  if (connected) {
    Serial.println("MQTT connected.");
    subscribeMqttTopics();
    mqtt.publish(TOPIC_STATUS, "rfid_reader online", false);

    if (displayMode == DISPLAY_MESSAGE &&
        currentLine1 == "Connecting WiFi") {
      showMessage("MQTT connected", "", 1500);
    }
  } else {
    Serial.print("MQTT connection failed, state=");
    Serial.println(mqtt.state());
  }
}

void subscribeMqttTopics() {
  mqtt.subscribe(TOPIC_COMMANDS);
  mqtt.subscribe(TOPIC_SET_COMMAND);
  mqtt.subscribe(TOPIC_SET_RESULT);
  mqtt.subscribe(TOPIC_SCAN_RESULT);
  Serial.println("Subscribed to MQTT topics.");
}

void mqttCallback(char* topic, byte* payload, unsigned int length) {
  String message;
  message.reserve(length);

  for (unsigned int i = 0; i < length; i++) {
    message += static_cast<char>(payload[i]);
  }

  Serial.print("MQTT [");
  Serial.print(topic);
  Serial.print("]: ");
  Serial.println(message);

  handleMqttMessage(String(topic), message);
}

void handleMqttMessage(const String& topic, const String& message) {
  if (topic == TOPIC_SET_COMMAND) {
    pendingRequestId = extractJsonField(message, "requestId");

    if (pendingRequestId.length() == 0) {
      showMessage("Setup command", "Missing request ID", ERROR_DISPLAY_MS);
      return;
    }

    currentMode = MODE_SET;
    setModeSince = millis();
    showMessage("Register RFID", "Tap a card", 0);
    return;
  }

  if (topic == TOPIC_SET_RESULT) {
    const String status = extractJsonField(message, "status");
    const String uid = extractJsonField(message, "uid");

    Serial.print("RFID set result: ");
    Serial.print(status);
    Serial.print(" UID: ");
    Serial.println(uid);

    currentMode = MODE_NORMAL;
    pendingRequestId = "";

    if (status == "SAVED") {
      showMessage("Card saved!", "", RESULT_DISPLAY_MS);
    } else if (status == "DUPLICATE") {
      showMessage("Card already", "in database", ERROR_DISPLAY_MS);
    } else if (status == "INVALID") {
      showMessage("Invalid card", "", ERROR_DISPLAY_MS);
    } else {
      showMessage("Save failed:", status, ERROR_DISPLAY_MS);
    }
    return;
  }

  if (topic == TOPIC_SCAN_RESULT) {
    scanPending = false;

    const String status = extractJsonField(message, "status");
    const String scanTime = extractJsonField(message, "time");

    Serial.print("Attendance result: ");
    Serial.println(status);

    if (status == "CHECKED_IN") {
      showMessage("Checked in!",
                  scanTime.length() ? "at " + scanTime : "",
                  RESULT_DISPLAY_MS);
    } else if (status == "ALREADY_CHECKED_IN") {
      showMessage("Already in!",
                  scanTime.length() ? "since " + scanTime : "",
                  RESULT_DISPLAY_MS);
    } else if (status == "UNKNOWN_CARD") {
      showMessage("Unknown card", "", ERROR_DISPLAY_MS);
    } else if (status == "NOT_ASSIGNED") {
      showMessage("Card not assigned", "", ERROR_DISPLAY_MS);
    } else {
      showMessage("Scan error:", status, ERROR_DISPLAY_MS);
    }
    return;
  }

  if (topic == TOPIC_COMMANDS) {
    Serial.println("General command received; no handler configured.");
  }
}

// ---------------- RFID ----------------

void handleCardRead(const String& uid) {
  const unsigned long now = millis();

  if (hasScannedBefore && now - lastScanTime < SCAN_COOLDOWN_MS) return;
  hasScannedBefore = true;
  lastScanTime = now;

  Serial.print("Card UID: ");
  Serial.println(uid);

  if (currentMode == MODE_SET) {
    if (!mqtt.connected()) {
      showMessage("MQTT offline", "Cannot save card", ERROR_DISPLAY_MS);
      return;
    }

    showMessage("Saving card...", "", 0);

    // Assumes requestId contains JSON-safe characters (e.g. a UUID).
    const String setMessage =
      "{\"requestId\":\"" + pendingRequestId +
      "\",\"uid\":\"" + uid + "\"}";

    if (!mqtt.publish(TOPIC_SET_CARD, setMessage.c_str(), false)) {
      showMessage("Save failed", "MQTT publish", ERROR_DISPLAY_MS);
    }

    // Wait for setResult; the 30-second mode timeout is still active.
    return;
  }

  if (scanPending) {
    Serial.println("Ignored: previous scan is still pending.");
    return;
  }

  if (!mqtt.connected()) {
    showMessage("Server offline", "Try again", ERROR_DISPLAY_MS);
    return;
  }

  showMessage("Checking...", "Please wait", 0);
  scanPending = true;
  scanPendingSince = now;

  if (!mqtt.publish(TOPIC_SCAN, uid.c_str(), false)) {
    scanPending = false;
    showMessage("Scan failed", "MQTT publish", ERROR_DISPLAY_MS);
  }
}

// ---------------- LCD DISPLAY MANAGER ----------------

void showMessage(const String& line1, const String& line2,
                 unsigned long durationMs) {
  displayMode = DISPLAY_MESSAGE;
  currentLine1 = line1.substring(0, 16);
  currentLine2 = line2.substring(0, 16);

  messageHasTimeout = durationMs > 0;
  if (messageHasTimeout) messageUntil = millis() + durationMs;

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print(currentLine1);
  lcd.setCursor(0, 1);
  lcd.print(currentLine2);
}

void showClockImmediately() {
  displayMode = DISPLAY_CLOCK;
  messageHasTimeout = false;
  lastDisplayedSecond = -1;
  updateClockDisplay();
}

void updateDisplay() {
  if (displayMode == DISPLAY_MESSAGE) {
    if (messageHasTimeout &&
        static_cast<long>(millis() - messageUntil) >= 0) {
      showClockImmediately();
    }
    return;
  }

  updateClockDisplay();
}

void updateClockDisplay() {
  if (displayMode != DISPLAY_CLOCK) return;

  struct tm timeInfo;
  if (!getLocalTime(&timeInfo, 10)) {
    if (lastDisplayedSecond == -1) {
      lcd.setCursor(0, 0);
      lcd.print("TIME:--:--:--   ");
      lcd.setCursor(0, 1);
      lcd.print("DATE:--/--/---- ");
    }
    return;
  }

  if (timeInfo.tm_sec == lastDisplayedSecond) return;
  lastDisplayedSecond = timeInfo.tm_sec;

  char timeBuffer[17];
  char dateBuffer[17];

  snprintf(timeBuffer, sizeof(timeBuffer), "TIME:%02d:%02d:%02d",
           timeInfo.tm_hour, timeInfo.tm_min, timeInfo.tm_sec);
  snprintf(dateBuffer, sizeof(dateBuffer), "DATE:%02d/%02d/%04d",
           timeInfo.tm_mday, timeInfo.tm_mon + 1, timeInfo.tm_year + 1900);

  lcd.setCursor(0, 0);
  lcd.print(timeBuffer);
  lcd.setCursor(0, 1);
  lcd.print(dateBuffer);

  Serial.println(timeBuffer);
  Serial.println(dateBuffer);
}

// ---------------- SIMPLE JSON FIELD EXTRACTOR ----------------
// Intended for the flat, simple JSON messages used by this sketch.
// Use ArduinoJson if messages contain nested JSON or escaped quotes.

String extractJsonField(const String& json, const String& field) {
  const String key = "\"" + field + "\"";
  int start = json.indexOf(key);
  if (start < 0) return "";

  start = json.indexOf(':', start + key.length());
  if (start < 0) return "";
  start++;

  while (start < static_cast<int>(json.length()) &&
         (json[start] == ' ' || json[start] == '\t')) {
    start++;
  }

  if (start >= static_cast<int>(json.length())) return "";

  if (json[start] == '"') {
    const int end = json.indexOf('"', start + 1);
    if (end < 0) return "";
    return json.substring(start + 1, end);
  }

  int end = json.indexOf(',', start);
  if (end < 0) end = json.indexOf('}', start);
  if (end < 0) end = json.length();

  String value = json.substring(start, end);
  value.trim();
  return value;
}
