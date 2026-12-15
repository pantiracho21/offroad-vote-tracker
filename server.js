const express = require("express");
const path = require("path");
const { get, put } = require("@vercel/blob");

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_API_KEY = process.env.ADMIN_API_KEY;
const DATA_PATH = "data/scores.json";

app.use(express.json({ limit: "100kb" }));
app.use(express.static(path.join(__dirname, "public")));

const emptyDatabase = () => ({
  candidates: [],
  updatedAt: null,
  status: "waiting_for_source",
  source: "รอข้อมูลจาก TBO AWARDS และ LINE TODAY",
  sources: {},
  history: []
});

let database = emptyDatabase();
let loadPromise;

async function loadDatabase() {
  if (!loadPromise) {
    loadPromise = (async () => {
      try {
        const saved = await get(DATA_PATH, { access: "private" });
        if (saved && saved.statusCode === 200) {
          database = await new Response(saved.stream).json();
        }
      } catch (error) {
        // A missing blob means this is the first run. Other errors are logged
        // and writes will still fail visibly rather than claiming persistence.
        if (!/not found|404/i.test(String(error && error.message))) {
          console.error("Persistent score store read failed:", error.message);
        }
      }
      return database;
    })();
  }
  return loadPromise;
}

async function saveDatabase(nextDatabase) {
  await put(DATA_PATH, JSON.stringify(nextDatabase), {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json"
  });
  database = nextDatabase;
  return database;
}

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

app.get("/api/scores", async (req, res) => {
  try {
    await loadDatabase();
    res.set("Cache-Control", "no-store");
    res.json(database);
  } catch (error) {
    console.error("Score read failed:", error);
    res.status(503).json({ error: "ไม่สามารถอ่านฐานข้อมูลคะแนนได้ในขณะนี้" });
  }
});

app.get("/api/status", async (req, res) => {
  try {
    await loadDatabase();
    res.set("Cache-Control", "no-store");
    res.json({
      project: "OFFROAD VOTE TRACKER",
      server: "online",
      storage: process.env.BLOB_READ_WRITE_TOKEN ? "connected" : "not_configured",
      dataStatus: database.status,
      lastUpdate: database.updatedAt,
      candidateCount: database.candidates.length
    });
  } catch (error) {
    console.error("Status read failed:", error);
    res.status(503).json({ project: "OFFROAD VOTE TRACKER", server: "online", storage: "error" });
  }
});

app.post("/api/admin/scores", async (req, res) => {
  if (!ADMIN_API_KEY) {
    return res.status(503).json({ error: "ยังไม่ได้ตั้งค่า ADMIN_API_KEY บนเซิร์ฟเวอร์" });
  }

  const suppliedKey = req.get("authorization") || "";
  if (suppliedKey !== `Bearer ${ADMIN_API_KEY}`) {
    return res.status(401).json({ error: "ไม่ได้รับอนุญาต" });
  }

  try {
    await loadDatabase();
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

    const nextDatabase = {
      updatedAt,
      candidates: ranked,
      sources: { website: websiteUrl, lineToday: lineUrl },
      source: "ข้อมูลที่ตรวจสอบและบันทึกโดยผู้ดูแล",
      status: "manual_verified",
      history: [...database.history, {
        updatedAt,
        offroad: ranked.find(item => /ออฟโรด|offroad/i.test(item.name)) || null,
        ranking: ranked.map(item => ({ name: item.name, combinedPercent: item.combinedPercent }))
      }].slice(-500)
    };

    await saveDatabase(nextDatabase);
    res.json({ success: true, updatedAt, candidateCount: ranked.length, persisted: true });
  } catch (error) {
    console.error("Score save failed:", error);
    res.status(503).json({ error: "บันทึกคะแนนลงฐานข้อมูลไม่สำเร็จ กรุณาลองใหม่" });
  }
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
