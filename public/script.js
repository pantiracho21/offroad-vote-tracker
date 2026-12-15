const API_URL = "/api/scores";
const REFRESH_INTERVAL = 60 * 1000;
const HISTORY_KEY = "offroad_vote_history";
const OFFROAD_KEYWORDS = ["ออฟโรด", "offroad"];

function findOffroad(candidates) {
  return candidates.find(person =>
    OFFROAD_KEYWORDS.some(word => person.name.toLowerCase().includes(word))
  );
}

function formatPercent(value) {
  return Number(value).toFixed(2) + "%";
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[char]);
}

function getHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY)) || [];
  } catch {
    return [];
  }
}

function saveHistory(person, rank) {
  if (!person) return;
  const history = getHistory();
  const last = history[history.length - 1];
  if (last && last.updatedAt === window.currentScoreUpdatedAt) return;

  history.push({
    updatedAt: window.currentScoreUpdatedAt,
    time: new Date(window.currentScoreUpdatedAt).toLocaleString("th-TH"),
    combinedPercent: person.combinedPercent,
    websitePercent: person.websitePercent,
    linePercent: person.linePercent,
    rank
  });
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(-168)));
}

function showHistory() {
  const container = document.getElementById("history");
  if (!container) return;
  const history = getHistory();
  if (!history.length) {
    container.innerHTML = '<p class="empty">ยังไม่มีประวัติคะแนน</p>';
    return;
  }
  container.innerHTML = history.slice().reverse().map(item => `
    <div class="history-item">
      <strong>${formatPercent(item.combinedPercent)}</strong>
      <span>เว็บ ${formatPercent(item.websitePercent)} · LINE ${formatPercent(item.linePercent)} · อันดับ #${item.rank}</span>
      <small>${escapeHTML(item.time)}</small>
    </div>
  `).join("");
}

function renderScores(data) {
  if (!Array.isArray(data.candidates) || !data.candidates.length) {
    throw new Error("ยังไม่มีข้อมูลคะแนนที่ตรวจสอบแล้ว");
  }

  const candidates = data.candidates.map(person => {
    const websitePercent = Number(person.websitePercent);
    const linePercent = Number(person.linePercent);
    const combinedPercent = Number(person.combinedPercent);
    if (!person.name || ![websitePercent, linePercent, combinedPercent].every(Number.isFinite)) {
      throw new Error("รูปแบบข้อมูลคะแนนไม่ถูกต้อง");
    }
    return { name: person.name, websitePercent, linePercent, combinedPercent };
  }).sort((a, b) => b.combinedPercent - a.combinedPercent);

  const offroad = findOffroad(candidates);
  if (!offroad) throw new Error("ไม่พบชื่อออฟโรดในข้อมูล");
  const rank = candidates.findIndex(person => person.name === offroad.name) + 1;
  const next = candidates[rank - 2];
  const difference = next ? offroad.combinedPercent - next.combinedPercent : offroad.combinedPercent;

  document.getElementById("rank").textContent = "#" + rank;
  document.getElementById("votes").textContent = formatPercent(offroad.combinedPercent);
  document.getElementById("percentage").textContent = formatPercent(offroad.combinedPercent);
  document.getElementById("difference").textContent = (difference >= 0 ? "+" : "") + formatPercent(difference);
  document.getElementById("dataStatus").textContent = data.status === "historical_reference" ? "ข้อมูลย้อนหลัง" : "มีข้อมูล";
  document.querySelector(".highlight h2").textContent = data.status === "historical_reference" ? "อันดับจากข้อมูลย้อนหลัง" : "อันดับปัจจุบัน";
  document.querySelector(".stats .card:first-child .label").textContent = "คะแนนรวมถ่วงน้ำหนัก";

  document.getElementById("ranking").innerHTML = candidates.map((person, index) => `
    <div class="candidate">
      <div class="candidate-top">
        <strong>${index + 1}. ${escapeHTML(person.name)}</strong>
        <strong>${formatPercent(person.combinedPercent)}</strong>
      </div>
      <div class="bar"><div class="bar-fill" style="width:${Math.max(0, Math.min(100, person.combinedPercent))}%"></div></div>
      <small>เว็บไซต์ ${formatPercent(person.websitePercent)} (50%) · LINE TODAY ${formatPercent(person.linePercent)} (50%)</small>
    </div>
  `).join("");

  window.currentScoreUpdatedAt = data.updatedAt || new Date().toISOString();
  saveHistory(offroad, rank);
  showHistory();

  document.getElementById("lastUpdate").textContent =
    new Date(window.currentScoreUpdatedAt).toLocaleString("th-TH");

  const sourceLinks = document.querySelector(".sources");
  if (data.sources) {
    sourceLinks.innerHTML = `
      <h3>แหล่งข้อมูล</h3>
      <a href="${escapeHTML(data.sources.website)}" target="_blank" rel="noopener">TBO AWARDS VOTING ↗</a>
      <span> · </span>
      <a href="${escapeHTML(data.sources.lineToday)}" target="_blank" rel="noopener">LINE TODAY ↗</a>
      <p class="muted">${escapeHTML(data.source || "แหล่งข้อมูลที่บันทึกไว้")}</p>
    `;
  }
}

async function loadScores() {
  const button = document.getElementById("refreshBtn");
  const status = document.getElementById("dataStatus");
  if (button) {
    button.disabled = true;
    button.textContent = "กำลังตรวจสอบ...";
  }

  try {
    const response = await fetch(API_URL, { cache: "no-store" });
    if (!response.ok) throw new Error("ยังไม่สามารถรับข้อมูลจากระบบหลังบ้าน");
    const data = await response.json();
    renderScores(data);
  } catch (error) {
    console.error(error);
    if (status) status.textContent = "รอข้อมูล";
    document.getElementById("lastUpdate").textContent = "ยังไม่มีข้อมูลคะแนนที่ยืนยันได้";
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = "↻ รีเฟรชข้อมูล";
    }
  }
}

showHistory();
loadScores();
setInterval(loadScores, REFRESH_INTERVAL);
