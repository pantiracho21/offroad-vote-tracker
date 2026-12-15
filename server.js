
const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

const DB_FILE = path.join(__dirname, "scores.json");

// เริ่มต้นระบบโดยยังไม่แสดงคะแนนที่ไม่ได้ตรวจสอบ
let db = {
  votes: null,
  totalVotes: null,
  ranking: null,
  lastUpdate: null,
  status: "waiting_for_source",
  history: []
};

// โหลดประวัติเดิมถ้ามี
if (fs.existsSync(DB_FILE)) {
  try {
    db = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
  } catch (error) {
    console.error("Cannot read database");
  }
}

// บันทึกข้อมูล
function saveDatabase() {
  fs.writeFileSync(
    DB_FILE,
    JSON.stringify(db, null, 2)
  );
}

// API สำหรับหน้า Dashboard
app.get("/api/scores", (req, res) => {
  res.set("Cache-Control", "no-store");

  const percent =
    db.votes !== null &&
    db.totalVotes !== null &&
    db.totalVotes > 0
      ? (db.votes / db.totalVotes) * 100
      : null;

  res.json({
    votes: db.votes,
    totalVotes: db.totalVotes,
    percent,
    ranking: db.ranking,
    lastUpdate: db.lastUpdate,
    status: db.status,
    history: db.history
  });
});

// หน้าเว็บไซต์
app.use(express.static(
  path.join(__dirname, "public")
));

// หน้าแรก
app.get("/", (req, res) => {
  res.sendFile(
    path.join(__dirname, "public", "index.html")
  );
});

// ตรวจสอบสถานะระบบ
app.get("/api/status", (req, res) => {
  res.json({
    project: "OFFROAD VOTE TRACKER",
    server: "online",
    dataSource: db.status,
    lastUpdate: db.lastUpdate
  });
});

app.listen(PORT, () => {
  console.log(
    "OFFROAD VOTE TRACKER running on port " + PORT
  );
});
