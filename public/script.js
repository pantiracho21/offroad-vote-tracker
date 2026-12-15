
const API_URL = "/api/scores";
const UPDATE_INTERVAL = 60 * 60 * 1000;

const $ = (id) => document.getElementById(id);

function formatPercent(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "—";
  }
  return value.toFixed(2) + "%";
}

function formatTime(value) {
  if (!value) return "ยังไม่มีข้อมูล";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "ไม่ทราบเวลา";
  }

  return date.toLocaleString("th-TH", {
    dateStyle: "short",
    timeStyle: "short"
  });
}

function showStatus(message) {
  if ($("status")) {
    $("status").textContent = message;
  }
}

function renderRanking(ranking) {
  const container = $("leaderboard");

  if (!container) return;

  if (!Array.isArray(ranking) || ranking.length === 0) {
    container.textContent = "ยังไม่มีข้อมูลอันดับจากแหล่งคะแนนจริง";
    return;
  }

  const sorted = [...ranking]
    .filter(item =>
      item &&
      typeof item.name === "string" &&
      typeof item.percent === "number" &&
      Number.isFinite(item.percent)
    )
    .sort((a, b) => b.percent - a.percent);

  if (sorted.length === 0) {
    container.textContent = "ข้อมูลคะแนนยังไม่สมบูรณ์";
    return;
  }

  container.replaceChildren();

  sorted.forEach((item, index) => {
    const row = document.createElement("div");
    row.style.marginBottom = "20px";

    const label = document.createElement("div");
    label.style.display = "flex";
    label.style.justifyContent = "space-between";
    label.style.gap = "10px";
    label.style.marginBottom = "7px";

    const name = document.createElement("span");
    name.textContent = `${index + 1}. ${item.name}`;

    const percent = document.createElement("strong");
    percent.textContent = formatPercent(item.percent);
    percent.style.color = "#e0b323";

    label.append(name, percent);

    const track = document.createElement("div");
    track.style.height = "9px";
    track.style.background = "#27384d";
    track.style.borderRadius = "20px";
    track.style.overflow = "hidden";

    const bar = document.createElement("div");
    bar.style.width = Math.max(0, Math.min(100, item.percent)) + "%";
    bar.style.height = "100%";
    bar.style.background = index === 0 ? "#e0b323" : "#6b91b8";
    bar.style.borderRadius = "20px";

    track.appendChild(bar);
    row.append(label, track);
    container.appendChild(row);
  });
}

function renderHistory(history) {
  const container = $("history");

  if (!container) return;

  if (!Array.isArray(history) || history.length === 0) {
    container.textContent = "ยังไม่มีประวัติคะแนน";
    return;
  }

  const recent = history.slice(-24).reverse();

  container.replaceChildren();

  recent.forEach(item => {
    const row = document.createElement("p");
    row.textContent =
      formatTime(item.timestamp) + " : " +
      formatPercent(item.percent);

    container.appendChild(row);
  });
}

function renderData(data) {
  if (!data || typeof data !== "object") {
    showStatus("ไม่พบข้อมูลที่ถูกต้อง");
    return;
  }

  const ranking = Array.isArray(data.ranking)
    ? [...data.ranking].filter(item =>
        item &&
        typeof item.name === "string" &&
        typeof item.percent === "number" &&
        Number.isFinite(item.percent)
      ).sort((a, b) => b.percent - a.percent)
    : [];

  const offroad = ranking.find(item =>
    item.name.toLowerCase().includes("offroad") ||
    item.name.includes("ออฟโรด")
  );

  if (offroad) {
    $("offroadPercent").textContent =
      formatPercent(offroad.percent);

    const rank = ranking.indexOf(offroad) + 1;

    $("offroadRank").textContent = "อันดับ " + rank;
    $("rank").textContent = "#" + rank;

    const second = ranking[1];

    $("gap").textContent = second
      ? (offroad.percent - second.percent).toFixed(2) + " จุด"
      : "—";
  } else {
    $("offroadPercent").textContent = "--.--%";
    $("offroadRank").textContent = "รอข้อมูลออฟโรด";
    $("rank").textContent = "—";
    $("gap").textContent = "—";
  }

  $("updated").textContent = formatTime(data.lastUpdate);

  renderRanking(ranking);
  renderHistory(data.history);

  if (data.status === "waiting_for_source") {
    showStatus("กำลังรอเชื่อมต่อแหล่งข้อมูลคะแนนจริง");
  } else if (data.status === "online") {
    showStatus("ได้รับข้อมูลจากเซิร์ฟเวอร์แล้ว");
  } else {
    showStatus("ได้รับข้อมูลแล้ว กรุณาตรวจสอบสถานะแหล่งคะแนน");
  }
}

async function updateScores() {
  showStatus("กำลังตรวจสอบข้อมูล...");

  try {
    const response = await fetch(API_URL, {
      cache: "no-store"
    });

    if (!response.ok) {
      throw new Error("Server error");
    }

    const data = await response.json();

    renderData(data);

  } catch (error) {
    console.error(error);
    showStatus("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
  }
}

// โหลดข้อมูลเมื่อเปิดเว็บไซต์
updateScores();

// ตรวจสอบข้อมูลใหม่ทุก 1 ชั่วโมง
setInterval(updateScores, UPDATE_INTERVAL);

// เมื่อผู้ใช้กลับมาเปิดหน้าเว็บอีกครั้ง
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    updateScores();
  }
});
