 async function fetchJson(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response.json();
}

function setText(id, value) {
  const element = document.getElementById(id);
  if (element) {
    element.textContent = value;
  }
}

function setStatus(id, ok, text) {
  const el = document.getElementById(id);
  if (!el) {
    return;
  }

  el.textContent = text;
  el.className = ok ? "status-pill ok" : "status-pill bad";
}

function setNeutralStatus(id, text) {
  const el = document.getElementById(id);
  if (!el) {
    return;
  }

  el.textContent = text;
  el.className = "status-pill neutral";
}

function setMapLink(latitude, longitude) {
  const mapLink = document.getElementById("gpsMap");
  if (!mapLink) {
    return;
  }

  mapLink.href = `https://maps.google.com/?q=${latitude},${longitude}`;
}

function setSmsStatus(text, isError = false) {
  const el = document.getElementById("smsStatus");
  if (!el) {
    return;
  }
  el.textContent = text;
  el.className = isError ? "sms-status error" : "sms-status ok";
}

async function sendSmsFromUi() {
  const toEl = document.getElementById("smsTo");
  const msgEl = document.getElementById("smsMessage");
  const btnEl = document.getElementById("smsSendBtn");

  if (!toEl || !msgEl || !btnEl) {
    return;
  }

  const to = toEl.value.trim();
  const message = msgEl.value.trim();

  if (!to || !message) {
    setSmsStatus("Phone number and message are required", true);
    return;
  }

  if (message.length > 160) {
    setSmsStatus("Message is too long (max 160 chars)", true);
    return;
  }

  btnEl.disabled = true;
  setSmsStatus("Sending...");

  try {
    const response = await fetch("/sms/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to, message }),
    });

    const payload = await response.json();
    if (!response.ok || !payload.ok) {
      setSmsStatus(payload.error || "Failed to send SMS", true);
    } else {
      setSmsStatus(`Sent to ${payload.to}`);
      msgEl.value = "";
    }
  } catch (error) {
    setSmsStatus(`Send error: ${error.message}`, true);
  } finally {
    btnEl.disabled = false;
  }
}

function updateTimestamp() {
  const now = new Date();
  setText("lastUpdated", now.toLocaleTimeString());
}

let lastGpsPingMs = 0;

function updateGpsPingAge() {
  if (!lastGpsPingMs) {
    setText("lastGpsPingAge", "--");
    return;
  }

  const elapsedSeconds = Math.max(0, Math.floor((Date.now() - lastGpsPingMs) / 1000));
  setText("lastGpsPingAge", `${elapsedSeconds}s ago`);
}

function setGpsFallback(reasonText) {
  setText("gpsDistance", "Satellite distance: not available without a GPS fix");
  setText("gpsHint", reasonText);
}

async function refreshGps() {
  const gps = await fetchJson("/gps");
  lastGpsPingMs = Date.now();
  updateGpsPingAge();

  if (gps.hasFix) {
    setStatus("gpsStatus", true, `Ping OK · Fix ${gps.fixType} · ${gps.satellites} sats`);
    const coords = `${gps.latitude.toFixed(6)}, ${gps.longitude.toFixed(6)}`;
    setText("gpsCoords", coords);
    setText("gpsCoordsLarge", coords);
    setText("gpsDistance", `Altitude: ${gps.altitudeMeters.toFixed(2)} m · Satellites: ${gps.satellites}`);
    setText("gpsHint", `${gps.altitudeMeters.toFixed(2)} m altitude · ${gps.speedKph.toFixed(2)} kph`);
    setMapLink(gps.latitude, gps.longitude);
  } else {
    setNeutralStatus("gpsStatus", "Ping OK · GNSS waiting");
    const waitingText = gps.raw || "Waiting for satellites...";
    setText("gpsCoords", waitingText);
    setText("gpsCoordsLarge", waitingText);
    setGpsFallback(
      "The map is not loading because the SIM7600G does not have a valid GPS fix yet. Move near a window or open sky, and keep the GPS antenna clear of metal, then wait for enough satellites."
    );
    const mapLink = document.getElementById("gpsMap");
    if (mapLink) {
      mapLink.href = "#";
    }
  }
}

async function refreshNet() {
  const net = await fetchJson("/netinfo");
  setStatus("lteStatus", net.dataConnected, net.dataConnected ? "Internet up" : "No data");
  setText("rssi", `RSSI ${net.rssi}`);
  setText("simReady", net.simReady ? "SIM ready" : "SIM missing");
  setText("registered", `CREG ${net.creg} · CEREG ${net.cereg}`);
  setText("attached", net.cgatt ? "Attached" : "Detached");
  setText("speed", `${net.downloadMbps} / ${net.uploadMbps} Mbps`);
  setText("internetState", net.dataConnected ? `APN ${net.apn} · IP ${net.ipAddress || "--"}` : `APN ${net.apn || "--"} · waiting for session`);
}

async function refreshLogs() {
  const logs = await fetchJson("/logs");
  const gpsLog = logs.gpsLog || "(no /gps_log.csv yet)";
  const sessionLog = logs.sessionLog || "(no /sessions.log yet)";
  setText("logs", `GPS LOG\n${gpsLog}\n\nSESSION LOG\n${sessionLog}`);
}

async function tick() {
  try {
    setNeutralStatus("wifiStatus", "Connected to ELQDrone");
    await Promise.all([refreshGps(), refreshNet(), refreshLogs()]);
    updateTimestamp();
  } catch (error) {
    setNeutralStatus("wifiStatus", "Telemetry error");
    setText("logs", `Error fetching data: ${error.message}`);
  }
}

tick();
setInterval(updateGpsPingAge, 1000);
setInterval(tick, 30000);

const smsSendBtn = document.getElementById("smsSendBtn");
if (smsSendBtn) {
  smsSendBtn.addEventListener("click", sendSmsFromUi);
}
