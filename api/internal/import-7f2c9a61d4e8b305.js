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
      ["Offroad KTP",47.97,30.81],["Bank",28.71,25.98],
      ["Chef",13.32,9.68],["Tee (Wanpichit)",5.19,17.82],
      ["Ongsa",1.90,12.23],["Tutor",1.49,0.52],
      ["Ouwou",1.06,2.05],["Tee (Boonyakiat)",0.36,0.91]
    ];
    const candidates = raw.map(([name,websitePercent,linePercent]) => ({
      name, websitePercent, linePercent,
      combinedPercent: (websitePercent + linePercent) / 2
    })).sort((a,b) => b.combinedPercent - a.combinedPercent);
    const updatedAt = new Date().toISOString();
    const source = "TBO และ LINE TODAY จากภาพหน้าจอ 17 ธ.ค. 2569 เวลา 23:35–23:37 น.";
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
