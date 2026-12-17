const express = require("express");
const path = require("path");
const crypto = require("crypto");
const { get, put } = require("@vercel/blob");

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "32kb", strict: true }));
app.use(express.static(path.join(__dirname, "public")));

const DATA_KEY = "data/scores.json";
const MAX_HISTORY = 500;
const SOURCES = {
  website: "https://tboawardsvote.com/vote?type=Series&category=voting.series.7",
  lineToday: "https://liff.line.me/1454988218-NjbXbq18/v3/poll/1Dz3N28?utm_source=ttshare"
};

function noStore(res) {
  res.set("Cache-Control", "no-store, no-cache, must-revalidate");
  res.set("Pragma", "no-cache");
}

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

function isAuthorized(req) {
  const expected = process.env.ADMIN_API_KEY || "";
  const supplied = String(req.headers.authorization || "");
  const prefix = "Bearer ";
  if (!expected || !supplied.startsWith(prefix)) return false;
  const actualBuffer = Buffer.from(supplied.slice(prefix.length));
  const expectedBuffer = Buffer.from(expected);
  return actualBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(actualBuffer, expectedBuffer);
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
      combinedPercent: Number(((websitePercent + linePercent) / 2).toFixed(6))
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
  noStore(res);
  try {
    const data = await readData();
    if (!data) return res.json({ candidates: [], history: [], updatedAt: null, status: "waiting_for_source" });
    const candidates = (Array.isArray(data.candidates) ? data.candidates : []).map((x) => ({
      ...x,
      votes: Number(x.combinedPercent)
    }));
    return res.json({ ...data, candidates, history: Array.isArray(data.history) ? data.history : [], status: "connected" });
  } catch (error) {
    console.error("Blob read failed:", error);
    return res.status(503).json({ error: "ไม่สามารถอ่านข้อมูลคะแนนจาก Blob ได้" });
  }
});

app.get("/api/status", async (_req, res) => {
  noStore(res);
  try {
    const data = await readData();
    return res.json({
      project: "OFFROAD VOTE TRACKER",
      server: "online",
      database: "vercel_blob",
      dataStatus: data ? "connected" : "waiting_for_source",
      lastUpdate: data ? data.updatedAt : null,
      historyCount: data && Array.isArray(data.history) ? data.history.length : 0
    });
  } catch (error) {
    console.error("Blob status failed:", error);
    return res.status(503).json({ server: "online", database: "error", dataStatus: "error" });
  }
});

app.post("/api/admin/scores", async (req, res) => {
  noStore(res);
  if (!isAuthorized(req)) return res.status(401).json({ success: false, error: "Unauthorized" });

  try {
    const candidates = normalizeCandidates(req.body && req.body.candidates);
    const source = typeof req.body.source === "string" && req.body.source.trim()
      ? req.body.source.trim().slice(0, 300)
      : "Manual verified snapshot";
    const previous = await readData();
    const updatedAt = new Date().toISOString();
    const entry = {
      updatedAt,
      source,
      candidates: candidates.map(({ name, websitePercent, linePercent, combinedPercent }) =>
        ({ name, websitePercent, linePercent, combinedPercent }))
    };
    const history = [
      ...(previous && Array.isArray(previous.history) ? previous.history : []),
      entry
    ].slice(-MAX_HISTORY);
    const snapshot = {
      updatedAt,
      source,
      candidates,
      sources: SOURCES,
      status: "manual_verified",
      history
    };

    await put(DATA_KEY, JSON.stringify(snapshot), {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json"
    });

    const verified = await readData();
    const matches = verified &&
      verified.updatedAt === updatedAt &&
      Array.isArray(verified.candidates) &&
      verified.candidates.length === 8 &&
      Array.isArray(verified.history) &&
      verified.history.length === history.length &&
      verified.candidates.every((item, index) =>
        item.name === candidates[index].name &&
        item.websitePercent === candidates[index].websitePercent &&
        item.linePercent === candidates[index].linePercent &&
        item.combinedPercent === candidates[index].combinedPercent
      );
    if (!matches) throw new Error("Blob read-back verification failed");

    return res.json({
      success: true,
      persisted: true,
      verified: true,
      updatedAt,
      candidateCount: verified.candidates.length,
      historyCount: verified.history.length
    });
  } catch (error) {
    console.error("Score update failed:", error);
    return res.status(503).json({
      success: false,
      persisted: false,
      error: error.message === "Blob read-back verification failed"
        ? error.message
        : (error.message || "Score update failed")
    });
  }
});

app.get("/", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

module.exports = app;
