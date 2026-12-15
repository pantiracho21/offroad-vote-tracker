const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_API_KEY = process.env.ADMIN_API_KEY;

app.use(express.json({ limit: "100kb" }));
app.use(express.static(path.join(__dirname, "public")));

let database = {
  candidates: [],
  updatedAt: null,
  status: "waiting_for_source",
  source: "รอข้อมูลจาก TBO AWARDS และ LINE TODAY",
  sources: {},
  history: []
};

function validatePercentages(candidates, key) {
  const total = candidates.reduce((sum, item) => sum + item[key], 0);
  return Math.abs(total - 100) <= 0.1;
}

function cleanUrl(value) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

app.get("/api/scores", (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json(database);
});

app.get("/api/status", (req, res) => {
  res.json({
    project: "OFFROAD VOTE TRACKER",
    server: "online",
    dataStatus: database.status,
    lastUpdate: database.updatedAt,
    candidateCount: database.candidates.length
  });
});

// Protected fallback for verified/manual source snapshots.
// Configure ADMIN_API_KEY in the hosting environment; never expose it in browser code.
app.post("/api/admin/scores", (req, res) => {
  if (!ADMIN_API_KEY) {
    return res.status(503).json({ error: "ยังไม่ได้ตั้งค่า ADMIN_API_KEY บนเซิร์ฟเวอร์" });
  }

  const suppliedKey = req.get("authorization") || "";
  if (suppliedKey !== `Bearer ${ADMIN_API_KEY}`) {
    return res.status(401).json({ error: "ไม่ได้รับอนุญาต" });
  }

  const body = req.body || {};
  if (!Array.isArray(body.candidates) || body.candidates.length < 2) {
    return res.status(400).json({ error: "ต้องส่งรายชื่อผู้เข้าชิงอย่างน้อย 2 ราย" });
  }

  const candidates = body.candidates.map(item => ({
    name: typeof item.name === "string" ? item.name.trim() : "",
    websitePercent: Number(item.websitePercent),
    linePercent: Number(item.linePercent)
  }));

  if (candidates.some(item =>
    !item.name ||
    !Number.isFinite(item.websitePercent) ||
    !Number.isFinite(item.linePercent) ||
    item.websitePercent < 0 || item.websitePercent > 100 ||
    item.linePercent < 0 || item.linePercent > 100
  )) {
    return res.status(400).json({ error: "ข้อมูลชื่อหรือเปอร์เซ็นต์ไม่ถูกต้อง" });
  }

  if (!validatePercentages(candidates, "websitePercent") ||
      !validatePercentages(candidates, "linePercent")) {
    return res.status(400).json({
      error: "เปอร์เซ็นต์ของแต่ละช่องทางต้องรวมกันได้ 100 (ยอมให้คลาดเคลื่อนได้ 0.1)"
    });
  }

  const websiteUrl = cleanUrl(body.sources && body.sources.website);
  const lineUrl = cleanUrl(body.sources && body.sources.lineToday);
  if (!websiteUrl || !lineUrl) {
    return res.status(400).json({ error: "กรุณาระบุ URL แหล่งข้อมูลทั้งเว็บไซต์ TBO และ LINE TODAY" });
  }

  const updatedAt = new Date().toISOString();
  const ranked = candidates.map(item => ({
    ...item,
    combinedPercent: (item.websitePercent * 0.5) + (item.linePercent * 0.5)
  })).sort((a, b) => b.combinedPercent - a.combinedPercent);

  const snapshot = {
    updatedAt,
    candidates: ranked,
    sources: { website: websiteUrl, lineToday: lineUrl },
    source: "ข้อมูลที่ตรวจสอบและบันทึกโดยผู้ดูแล",
    status: "manual_verified"
  };

  database = {
    ...snapshot,
    history: [...database.history, {
      updatedAt,
      offroad: ranked.find(item => /ออฟโรด|offroad/i.test(item.name)) || null,
      ranking: ranked.map(item => ({ name: item.name, combinedPercent: item.combinedPercent }))
    }].slice(-500)
  };

  res.json({ success: true, updatedAt, candidateCount: ranked.length });
});

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`OFFROAD VOTE TRACKER running on port ${PORT}`);
  });
}

module.exports = app;
