
const API_URL = "/api/scores";
const REFRESH_INTERVAL = 60 * 1000;
const HISTORY_KEY = "offroad_vote_history";

const OFFROAD_KEYWORDS = ["ออฟโรด", "offroad"];

function findOffroad(candidates) {
  return candidates.find(person => {
    const name = person.name.toLowerCase();
    return OFFROAD_KEYWORDS.some(word =>
      name.includes(word.toLowerCase())
    );
  });
}

function formatNumber(value) {
  return Number(value).toLocaleString("th-TH");
}

function formatPercent(value) {
  return value.toFixed(2) + "%";
}

function getHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY)) || [];
  } catch {
    return [];
  }
}

function saveHistory(person, percentage) {
  const history = getHistory();
  const now = new Date();

  const hourKey = now.toISOString().slice(0, 13);

  if (history.some(item => item.hour === hourKey)) return;

  history.push({
    hour: hourKey,
    time: now.toLocaleString("th-TH"),
    votes: person.votes,
    percentage
  });

  localStorage.setItem(
    HISTORY_KEY,
    JSON.stringify(history.slice(-168))
  );
}

function showHistory() {
  const history = window.__serverHistory || getHistory();
  const container = document.getElementById("history");

  if (!container) return;

  if (!history.length) {
    container.innerHTML =
      '<p class="empty">ยังไม่มีประวัติคะแนน</p>';
    return;
  }

  container.innerHTML = history.slice().reverse()
    .map(item => `
      <div class="history-item">
        <strong>${item.percentage.toFixed(2)}%</strong>
        <span>${formatNumber(item.votes)} คะแนน</span>
        <small>${item.time}</small>
      </div>
    `).join("");
}

function renderScores(data) {
  if (!Array.isArray(data.candidates) ||
      data.candidates.length === 0) {
    throw new Error("ไม่พบข้อมูลผู้เข้าชิง");
  }

  const candidates = data.candidates.map(person => {
    if (typeof person.name !== "string" ||
        !Number.isFinite(Number(person.votes)) ||
        Number(person.votes) < 0) {
      throw new Error("รูปแบบข้อมูลคะแนนไม่ถูกต้อง");
    }

    return {
      name: person.name,
      votes: Number(person.votes)
    };
  });

  candidates.sort((a, b) => b.votes - a.votes);

  const total = candidates.reduce(
    (sum, person) => sum + person.votes, 0
  );

  if (total <= 0) {
    throw new Error("คะแนนรวมยังเป็นศูนย์");
  }

  const offroad = findOffroad(candidates);

  if (!offroad) {
    throw new Error("ไม่พบชื่อออฟโรดในข้อมูล");
  }

  const rank = candidates.findIndex(
    person => person === offroad
  ) + 1;

  const percentage = offroad.votes / total * 100;
  const second = candidates[1];

  const difference = second
    ? offroad.votes - second.votes
    : offroad.votes;

  document.getElementById("rank").textContent =
    "#" + rank;

  document.getElementById("votes").textContent =
    formatPercent(offroad.votes);

  document.getElementById("percentage").textContent =
    formatPercent(percentage);

  document.getElementById("difference").textContent =
    (difference >= 0 ? "+" : "") +
    formatNumber(difference);

  document.getElementById("dataStatus").textContent =
    "เชื่อมต่อแล้ว";

  const ranking = document.getElementById("ranking");

  ranking.innerHTML = candidates.map((person, index) => {
    const share = Number(person.votes);

    return `
      <div class="candidate">
        <div class="candidate-top">
          <strong>${index + 1}. ${escapeHTML(person.name)}</strong>
          <strong>${formatPercent(share)}</strong>
        </div>
        <div class="bar">
          <div class="bar-fill"
               style="width:${share}%"></div>
        </div>
        <small>${formatPercent(share)} คะแนนรวม</small>
      </div>
    `;
  }).join("");

  window.__serverHistory = Array.isArray(data.history) ? data.history.map(item => ({\n    hour: item.updatedAt,\n    time: new Date(item.updatedAt).toLocaleString("th-TH"),\n    votes: (item.candidates || []).find(x => /offroad/i.test(x.name))?.combinedPercent || 0,\n    percentage: (item.candidates || []).find(x => /offroad/i.test(x.name))?.combinedPercent || 0\n  })) : [];\n  showHistory();

  const updated = data.updatedAt
    ? new Date(data.updatedAt)
    : new Date();

  document.getElementById("lastUpdate").textContent =
    updated.toLocaleString("th-TH");

  return true;
}

function escapeHTML(value) {
  return value.replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

async function loadScores() {
  const button = document.getElementById("refreshBtn");
  const status = document.getElementById("dataStatus");

  if (button) {
    button.disabled = true;
    button.textContent = "กำลังตรวจสอบ...";
  }

  try {
    const response = await fetch(API_URL, {
      cache: "no-store"
    });

    if (!response.ok) {
      throw new Error("ยังไม่สามารถรับข้อมูลจากระบบหลังบ้าน");
    }

    const data = await response.json();
    renderScores(data);

  } catch (error) {
    console.error(error);

    if (status) {
      status.textContent = "รอเชื่อมต่อ";
    }

    document.getElementById("lastUpdate").textContent =
      "ไม่สามารถอัปเดตข้อมูลได้";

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
