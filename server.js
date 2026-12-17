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


// One-time, fixed snapshot import. Remove this route immediately after verified execution.
app.post("/api/internal/import-7f2c9a61d4e8b305", async (_req, res) => {
  try {
    const marker = "data/import-7f2c9a61d4e8b305.done";
    try {
      const done = await get(marker, { access: "private" });
      if (done && done.statusCode === 200) return res.status(409).json({ error: "Already applied" });
    } catch (error) {
      if (!/not found|404/i.test(String(error && error.message))) throw error;
    }
    const candidates = normalizeCandidates([
      { name: "Offroad KTP", websitePercent: 48.48, linePercent: 32.21 },
      { name: "Bank", websitePercent: 27.99, linePercent: 21.63 },
      { name: "Tee (Wanpichit)", websitePercent: 5.25, linePercent: 19.34 },
      { name: "Chef", websitePercent: 13.43, linePercent: 9.94 },
      { name: "Ongsa", websitePercent: 1.92, linePercent: 13.26 },
      { name: "Ouwou", websitePercent: 1.05, linePercent: 2.18 },
      { name: "Tutor", websitePercent: 1.51, linePercent: 0.57 },
      { name: "Tee (Boonyakiat)", websitePercent: 0.36, linePercent: 0.85 }
    ]);
    const previous = await readData();
    const updatedAt = new Date().toISOString();
    const source = "TBO และ LINE TODAY จากภาพหน้าจอ 17 ธ.ค. 2569 เวลา 08:14–08:15 น.";
    const snapshot = {
      updatedAt, source, candidates, sources: SOURCES, status: "manual_verified",
      history: [
        ...((previous && Array.isArray(previous.history)) ? previous.history : []),
        { updatedAt, source, candidates }
      ].slice(-500)
    };
    await put(DATA_KEY, JSON.stringify(snapshot), {
      access: "private", addRandomSuffix: false, allowOverwrite: true,
      contentType: "application/json"
    });
    await put(marker, JSON.stringify({ updatedAt }), {
      access: "private", addRandomSuffix: false, allowOverwrite: true,
      contentType: "application/json"
    });
    const verified = await readData();
    if (!verified || verified.updatedAt !== updatedAt || verified.history.length !== snapshot.history.length) {
      throw new Error("Blob read-back verification failed");
    }
    return res.json({ success: true, persisted: true, updatedAt, historyCount: verified.history.length, candidates: verified.candidates });
  } catch (error) {
    console.error("One-time import failed:", error);
    return res.status(503).json({ error: "Snapshot import failed" });
  }
});

app.get("/", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

module.exports = app;
