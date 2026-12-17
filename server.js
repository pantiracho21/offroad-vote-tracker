const express = require("express");
const path = require("path");
const { get, put } = require("@vercel/blob");

const app = express();
app.use(express.json({ limit: "32kb" }));
app.use(express.static(path.join(__dirname, "public")));

const DATA_KEY = "data/scores.json";
const SOURCES = {
  website: "https://tboawardsvote.com/vote?type=Series&category=voting.series.7",
  lineToday: "https://liff.line.me/1454988218-NjbXbq18/v3/poll/1Dz3N28?utm_source=ttshare"
};

async function readData() {
  try {
    const blob = await get(DATA_KEY, { access: "private" });
    if (!blob || blob.statusCode !== 200) return null;
    return await new Response(blob.stream).json();
  } catch (error) {
    if (/not found|404/i.test(String(error && error.message))) return null;
    throw error;
  }
}

function normalizeCandidates(input) {
  if (!Array.isArray(input) || input.length !== 8) {
    throw new Error("ต้องส่งข้อมูลผู้เข้าชิงครบ 8 คน");
  }
  const names = new Set();
  const candidates = input.map((item) => {
    if (!item || typeof item.name !== "string" || !item.name.trim()) {
      throw new Error("ชื่อผู้เข้าชิงไม่ถูกต้อง");
    }
    const name = item.name.trim();
    if (names.has(name.toLowerCase())) throw new Error("พบชื่อผู้เข้าชิงซ้ำ");
    names.add(name.toLowerCase());
    const websitePercent = Number(item.websitePercent);
    const linePercent = Number(item.linePercent);
    if (![websitePercent, linePercent].every(Number.isFinite) ||
        websitePercent < 0 || websitePercent > 100 ||
        linePercent < 0 || linePercent > 100) {
      throw new Error("เปอร์เซ็นต์คะแนนต้องอยู่ระหว่าง 0 ถึง 100");
    }
    return {
      name,
      websitePercent,
      linePercent,
      combinedPercent: (websitePercent + linePercent) / 2
    };
  });
  const websiteTotal = candidates.reduce((sum, x) => sum + x.websitePercent, 0);
  const lineTotal = candidates.reduce((sum, x) => sum + x.linePercent, 0);
  if (Math.abs(websiteTotal - 100) > 0.15 || Math.abs(lineTotal - 100) > 0.15) {
    throw new Error("ผลรวมคะแนนแต่ละแหล่งต้องเท่ากับ 100% (เผื่อการปัดเศษ 0.15)");
  }
  return candidates.sort((a, b) => b.combinedPercent - a.combinedPercent);
}

app.get("/api/scores", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const data = await readData();
    if (!data) return res.json({ candidates: [], history: [], updatedAt: null, status: "waiting_for_source" });
    const candidates = (data.candidates || []).map((x) => ({
      ...x,
      votes: Number(x.combinedPercent)
    }));
    res.json({ ...data, candidates, history: data.history || [], status: "connected" });
  } catch (error) {
    console.error("Blob read failed:", error);
    res.status(503).json({ error: "ไม่สามารถอ่านข้อมูลคะแนนจาก Blob ได้" });
  }
});

app.get("/api/status", async (_req, res) => {
  try {
    const data = await readData();
    res.set("Cache-Control", "no-store");
    res.json({
      project: "OFFROAD VOTE TRACKER",
      server: "online",
      database: "vercel_blob",
      dataStatus: data ? "connected" : "waiting_for_source",
      lastUpdate: data ? data.updatedAt : null,
      historyCount: data && Array.isArray(data.history) ? data.history.length : 0
    });
  } catch (error) {
    console.error("Blob status failed:", error);
    res.status(503).json({ server: "online", database: "error" });
  }
});

app.post("/api/admin/scores", async (req, res) => {
  const expected = process.env.ADMIN_API_KEY;
  const authorization = req.headers.authorization || "";
  if (!expected || authorization !== "Bearer " + expected) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  try {
    const candidates = normalizeCandidates(req.body && req.body.candidates);
    const previous = await readData();
    const updatedAt = new Date().toISOString();
    const snapshot = {
      updatedAt,
      source: req.body.source || "Manual verified snapshot",
      candidates,
      sources: SOURCES,
      status: "manual_verified",
      history: [
        ...((previous && Array.isArray(previous.history)) ? previous.history : []),
        {
          updatedAt,
          source: req.body.source || "Manual verified snapshot",
          candidates: candidates.map(({ name, websitePercent, linePercent, combinedPercent }) =>
            ({ name, websitePercent, linePercent, combinedPercent }))
        }
      ].slice(-500)
    };
    await put(DATA_KEY, JSON.stringify(snapshot), {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json"
    });
    const verified = await readData();
    if (!verified || verified.updatedAt !== updatedAt ||
        verified.candidates.length !== 8 ||
        verified.history.length !== snapshot.history.length) {
      throw new Error("Blob read-back verification failed");
    }
    res.json({ success: true, persisted: true, updatedAt, candidateCount: 8, historyCount: verified.history.length });
  } catch (error) {
    console.error("Score update failed:", error);
    res.status(400).json({ error: error.message || "Score update failed" });
  }
});

app.get("/", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

module.exports = app;
