
const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const database = {
  candidates: [],
  updatedAt: null,
  status: "waiting_for_source",
  source: "TBO official website"
};

// API สำหรับหน้า Dashboard
app.get("/api/scores", (req, res) => {
  res.set("Cache-Control", "no-store");

  res.json({
    candidates: database.candidates,
    updatedAt: database.updatedAt,
    status: database.status,
    source: database.source
  });
});

// ตรวจสอบสถานะเซิร์ฟเวอร์
app.get("/api/status", (req, res) => {
  res.json({
    project: "OFFROAD VOTE TRACKER",
    server: "online",
    dataStatus: database.status,
    lastUpdate: database.updatedAt
  });
});

// หน้าแรก
app.get("/", (req, res) => {
  res.sendFile(
    path.join(__dirname, "public", "index.html")
  );
});

app.listen(PORT, () => {
  console.log(
    `OFFROAD VOTE TRACKER running on port ${PORT}`
  );
});
