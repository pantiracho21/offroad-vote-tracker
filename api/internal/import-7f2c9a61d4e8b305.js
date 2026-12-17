const { get, put } = require("@vercel/blob");
module.exports = async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const dataKey = "data/scores.json";
  const marker = "data/import-7f2c9a61d4e8b305.done";
  try {
    try {
      const done = await get(marker, { access: "private" });
      if (done && done.statusCode === 200) return res.status(409).json({ error: "Already applied" });
    } catch (e) { /* Missing marker is expected on first import; continue to the data read, which validates Blob access. */ }
    const previousBlob = await get(dataKey, { access: "private" }).catch(e => {
      if (/not found|404/i.test(String(e && e.message))) return null;
      throw e;
    });
    const previous = previousBlob ? await new Response(previousBlob.stream).json() : {};
    const raw = [
      ["Offroad KTP",48.48,32.21],["Bank",27.99,21.63],
      ["Tee (Wanpichit)",5.25,19.34],["Chef",13.43,9.94],
      ["Ongsa",1.92,13.26],["Ouwou",1.05,2.18],
      ["Tutor",1.51,0.57],["Tee (Boonyakiat)",0.36,0.85]
    ];
    const candidates = raw.map(([name,websitePercent,linePercent]) => ({
      name, websitePercent, linePercent,
      combinedPercent: (websitePercent + linePercent) / 2
    })).sort((a,b) => b.combinedPercent - a.combinedPercent);
    const updatedAt = new Date().toISOString();
    const source = "TBO และ LINE TODAY จากภาพหน้าจอ 17 ธ.ค. 2569 เวลา 08:14–08:15 น.";
    const snapshot = {
      updatedAt, source, candidates,
      sources: {
        website:"https://tboawardsvote.com/vote?type=Series&category=voting.series.7",
        lineToday:"https://liff.line.me/1454988218-NjbXbq18/v3/poll/1Dz3N28?utm_source=ttshare"
      },
      status:"manual_verified",
      history:[...(previous.history || []),{updatedAt,source,candidates}].slice(-500)
    };
    await put(dataKey, JSON.stringify(snapshot), { access:"private",addRandomSuffix:false,allowOverwrite:true,contentType:"application/json" });
    await put(marker, JSON.stringify({updatedAt}), {access:"private",addRandomSuffix:false,allowOverwrite:true,contentType:"application/json"});
    const check = await get(dataKey,{access:"private"});
    const verified = await new Response(check.stream).json();
    if (verified.updatedAt !== updatedAt || verified.history.length !== snapshot.history.length || verified.candidates.length !== 8) throw new Error("Read-back verification failed");
    res.status(200).json({success:true,persisted:true,updatedAt,historyCount:verified.history.length,candidates:verified.candidates});
  } catch(e) { console.error(e); res.status(503).json({error:"Blob import failed"}); }
};
