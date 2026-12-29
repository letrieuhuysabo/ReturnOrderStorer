const STORAGE_KEY = 'salework_return_bins_v11';

const DEFAULT_STATE = {
  anchorDate: '2026-12-21',
  bins: { '0': [], '1': [], '2': [], '3': [], '4': [], 'dead': [] },
  tickets: {}
};

let state = loadState();
let pendingParsed = [];
let pasteCount = 0;


function openDatePicker(inputEl) {
  if (typeof inputEl.showPicker === 'function') {
    try { inputEl.showPicker(); } catch {}
  }
}

function scrollToSection(id) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function focusPasteZone() {
  const el = document.getElementById('pasteCapture');
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  setTimeout(() => el.focus(), 250);
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    return {
      anchorDate: parsed.anchorDate || DEFAULT_STATE.anchorDate,
      bins: { '0': [], '1': [], '2': [], '3': [], '4': [], 'dead': [], ...(parsed.bins || {}) },
      tickets: parsed.tickets || {}
    };
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.style.display = 'block';
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => { el.style.display = 'none'; }, 2600);
}

// ===== Date & Rotation Logic (2 working days per bin, Sunday skipped) =====
function parseISODate(str) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function toISODate(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatVNDate(dateObj) {
  const days = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
  const dd = String(dateObj.getDate()).padStart(2, '0');
  const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
  const yyyy = dateObj.getFullYear();
  return `${days[dateObj.getDay()]}, ${dd}/${mm}/${yyyy}`;
}

function formatShortDay(dateObj) {
  const days = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const dd = String(dateObj.getDate()).padStart(2, '0');
  const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
  return `${days[dateObj.getDay()]} (${dd}/${mm})`;
}

function ddmmToISO(ddmmyyyy) {
  const [d, m, y] = ddmmyyyy.split('/');
  if (!d || !m || !y) return '';
  return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
}

function getWorkingDaysBetween(startDate, endDate) {
  const s = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
  const e = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());
  if (s.getTime() === e.getTime()) return 0;
  const step = e > s ? 1 : -1;
  let count = 0;
  const cur = new Date(s);
  while (cur.getTime() !== e.getTime()) {
    cur.setDate(cur.getDate() + step);
    if (cur.getDay() !== 0) count += step;
  }
  return count;
}

function addWorkingDays(dateObj, deltaWorkDays) {
  const d = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
  if (deltaWorkDays === 0) return d;
  const step = deltaWorkDays > 0 ? 1 : -1;
  let remaining = Math.abs(deltaWorkDays);
  while (remaining > 0) {
    d.setDate(d.getDate() + step);
    if (d.getDay() !== 0) remaining--;
  }
  return d;
}

function getCycleInfo(dateObj, anchorStr = state.anchorDate) {
  if (dateObj.getDay() === 0) {
    return { isSunday: true, bin: null, isFirstDayOfBin: false, cycleKey: null };
  }
  const anchor = parseISODate(anchorStr);
  const diff = getWorkingDaysBetween(anchor, dateObj);
  const mod = ((diff % 8) + 8) % 8;
  const binNum = Math.floor(mod / 2) + 1;
  const isFirstDayOfBin = (mod % 2) === 0;
  const cycleStartDate = addWorkingDays(dateObj, isFirstDayOfBin ? 0 : -1);
  const cycleKey = `${binNum}_${toISODate(cycleStartDate)}`;
  return { isSunday: false, bin: String(binNum), isFirstDayOfBin, cycleKey };
}

function getRecommendedBinWithAnchor(dateObj, anchorStr) {
  return getCycleInfo(dateObj, anchorStr);
}

function getRecommendedBin(dateObj) {
  return getCycleInfo(dateObj, state.anchorDate);
}

function computeAnchorFromSelection(targetDateObj, binNum, cycleDayOffset) {
  const mod = (Number(binNum) - 1) * 2 + Number(cycleDayOffset);
  const anchor = addWorkingDays(targetDateObj, -mod);
  return toISODate(anchor);
}

function syncSetupInputsFromCurrentAnchor() {
  const today = new Date();
  const targetInput = document.getElementById('setupTargetDate');
  if (!targetInput.value) targetInput.value = toISODate(today);

  const refDate = parseISODate(targetInput.value);
  const rec = getRecommendedBinWithAnchor(refDate, state.anchorDate);
  if (!rec.isSunday && rec.bin) {
    document.getElementById('setupTodayBin').value = rec.bin;
    document.getElementById('setupCycleDay').value = rec.isFirstDayOfBin ? '0' : '1';
  }
  updateUpcomingPreview();
}

function updateUpcomingPreview() {
  const dateStr = document.getElementById('setupTargetDate').value || toISODate(new Date());
  const binNum = document.getElementById('setupTodayBin').value;
  const cycleDay = document.getElementById('setupCycleDay').value;
  const baseDate = parseISODate(dateStr);
  const previewAnchor = computeAnchorFromSelection(baseDate, binNum, cycleDay);

  const chips = [];
  for (let i = 0; i < 6; i++) {
    const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + i);
    const r = getRecommendedBinWithAnchor(d, previewAnchor);
    if (r.isSunday) {
      chips.push(`${formatShortDay(d)}: <b>Nghỉ (CN)</b>`);
    } else {
      chips.push(`${formatShortDay(d)}: <b>Thùng ${r.bin}</b> (${r.isFirstDayOfBin ? '1/2' : '2/2'})`);
    }
  }
  document.getElementById('upcomingSchedulePreview').innerHTML =
    `<b>Lịch tự động sau cài đặt:</b> ${chips.join(' → ')}`;
}

function applyTodayBinSetup() {
  const dateStr = document.getElementById('setupTargetDate').value || toISODate(new Date());
  const binNum = document.getElementById('setupTodayBin').value;
  const cycleDay = document.getElementById('setupCycleDay').value;
  const baseDate = parseISODate(dateStr);

  if (baseDate.getDay() === 0) {
    showToast('Ngày Chủ nhật là ngày nghỉ, hãy chọn ngày Thứ 2 – Thứ 7');
    return;
  }

  state.anchorDate = computeAnchorFromSelection(baseDate, binNum, cycleDay);
  saveState();
  renderAll();
  showToast(`Đã đặt ${formatShortDay(baseDate)} = Thùng ${binNum} (Ngày ${Number(cycleDay) + 1}/2)`);
}

function renderTodayBanner() {
  const now = new Date();
  document.getElementById('todayDateSub').textContent = `Hôm nay: ${formatVNDate(now)}`;
  const rec = getRecommendedBin(now);
  const recEl = document.getElementById('todayRecommendation');
  const detailEl = document.getElementById('todayDetail');
  const targetSelect = document.getElementById('targetBinSelect');

  if (rec.isSunday) {
    recEl.textContent = `${formatVNDate(now)} • Nghỉ CN`;
    detailEl.textContent = 'Hôm nay Chủ nhật, hàng đặc biệt có thể nạp vào Thùng 0.';
    targetSelect.value = '0';
  } else {
    const binCount = (state.bins[rec.bin] || []).length;
    const dayLabel = rec.isFirstDayOfBin ? 'Ngày 1/2' : 'Ngày 2/2';
    recEl.textContent = `Hôm nay → THÙNG ${rec.bin} (${dayLabel})`;
    detailEl.textContent = rec.isFirstDayOfBin
      ? (hasOldCycleItems(rec.bin)
        ? `Đầu chu kỳ mới Thùng ${rec.bin} (tồn ${binCount} mã từ chu kỳ cũ → sẽ hỏi Clear khi nạp).`
        : `Đầu chu kỳ Thùng ${rec.bin} (hiện có ${binCount} mã).`)
      : `Ngày thứ 2 của Thùng ${rec.bin} (hiện có ${binCount} mã đơn, cộng dồn không Clear).`;
    targetSelect.value = rec.bin;
  }
  updateAssignHint();
}

function getCurrentBinCycleKey(binKey) {
  const rec = getRecommendedBin(new Date());
  if (!rec.isSunday && rec.bin === binKey) {
    return rec.cycleKey;
  }
  return null;
}

function hasOldCycleItems(binKey) {
  const items = state.bins[binKey] || [];
  if (items.length === 0) return false;
  const curCycleKey = getCurrentBinCycleKey(binKey);
  if (!curCycleKey) {
    return false;
  }
  return items.some(it => it.cycleKey && it.cycleKey !== curCycleKey);
}

function updateAssignHint() {
  const val = document.getElementById('targetBinSelect').value;
  const hint = document.getElementById('assignHint');
  if (val === '0') {
    hint.innerHTML = '<b>Thùng 0 (Để Huy tự xử lý)</b>: Cộng thêm mã mới, không xóa thùng khác, không vào hàng chết.';
    return;
  }
  const curCount = (state.bins[val] || []).length;
  if (curCount === 0) {
    hint.innerHTML = `Thùng ${val} đang trống. Nạp thẳng mã mới vào.`;
  } else if (hasOldCycleItems(val)) {
    hint.innerHTML = `Thùng ${val} có <b>${curCount} mã từ chu kỳ trước (đã xoay tua)</b>. Sẽ hỏi xác nhận Clear sang Thùng hàng chết trước khi nạp mới.`;
  } else {
    hint.innerHTML = `Thùng ${val} đang có <b>${curCount} mã cùng chu kỳ hiện tại</b>. Phiếu mới sẽ được <b>cộng dồn thẳng</b>, không bị Clear.`;
  }
}
document.getElementById('targetBinSelect').addEventListener('change', updateAssignHint);

// ===== Render 3 Separate Zones =====
function renderCodeItems(items, limit = 40) {
  if (items.length === 0) return '<div class="empty">Trống</div>';
  return items.slice(0, limit).map(it =>
    `<div class="code-item"><span>${it.orderCode}</span><span class="code-date">${(it.date || '').slice(0, 5)}</span></div>`
  ).join('') + (items.length > limit ? `<div class="empty">+${items.length - limit} mã khác</div>` : '');
}

function renderBins() {
  const rec = getRecommendedBin(new Date());

  let total14 = 0;
  document.getElementById('bins14Container').innerHTML = ['1', '2', '3', '4'].map(key => {
    const items = state.bins[key] || [];
    total14 += items.length;
    const uniqueTickets = [...new Set(items.map(i => i.ticketId))];
    const isToday = rec.bin === key;
    const clearBtn = items.length > 0
      ? `<button type="button" class="btn btn-outline btn-sm btn-block" onclick="manualClearBin('${key}')">Clear → Hàng chết</button>`
      : '';

    return `
      <div class="bin-card ${isToday ? 'active-today' : ''}">
        <div>
          <div class="bin-title">
            <span>Thùng ${key}</span>
            ${isToday ? '<span class="badge badge-green">Hôm nay</span>' : ''}
          </div>
          <div class="bin-count">${items.length} <span class="bin-unit">đơn</span></div>
          <div class="bin-meta">${uniqueTickets.length} phiếu</div>
          <div class="code-list">${renderCodeItems(items, 40)}</div>
        </div>
        ${clearBtn}
      </div>
    `;
  }).join('');
  document.getElementById('zone14Summary').textContent = `${total14} đơn`;

  const items0 = state.bins['0'] || [];
  const tickets0 = [...new Set(items0.map(i => i.ticketId))];
  document.getElementById('zone0Summary').textContent = `${items0.length} đơn • ${tickets0.length} phiếu`;
  document.getElementById('bin0Container').innerHTML = `<div class="code-list wide">${renderCodeItems(items0, 100)}</div>`;
  document.getElementById('clearBin0Btn').style.display = items0.length > 0 ? 'inline-flex' : 'none';

  const itemsDead = state.bins.dead || [];
  const ticketsDead = [...new Set(itemsDead.map(i => i.ticketId))];
  document.getElementById('zoneDeadSummary').textContent = `${itemsDead.length} đơn • ${ticketsDead.length} phiếu`;
  document.getElementById('binDeadContainer').innerHTML = `<div class="code-list wide">${renderCodeItems(itemsDead, 100)}</div>`;
  document.getElementById('emptyDeadBtn').style.display = itemsDead.length > 0 ? 'inline-flex' : 'none';
}

// ===== Bin Transfer & Clear Operations =====
function getBinDisplayName(key) {
  if (key === '0') return 'Thùng 0';
  if (key === 'dead') return 'Thùng hàng chết';
  return `Thùng ${key}`;
}

function updateTicketsLocation(ticketIds, newLoc) {
  ticketIds.forEach(tid => {
    if (state.tickets[tid]) {
      state.tickets[tid].currentLocation = newLoc;
    }
  });
}

function transferAllBetweenBins() {
  const fromKey = document.getElementById('transferFromBin').value;
  const toKey = document.getElementById('transferToBin').value;
  const mode = document.getElementById('transferMode').value;

  if (fromKey === toKey) {
    showToast('Thùng nguồn và thùng đích đang giống nhau!');
    return;
  }

  const sourceItems = state.bins[fromKey] || [];
  if (sourceItems.length === 0) {
    showToast(`${getBinDisplayName(fromKey)} đang trống!`);
    return;
  }

  const destItems = state.bins[toKey] || [];
  const modeDesc = (mode === 'replace' && destItems.length > 0 && toKey !== 'dead')
    ? `<br>⚠️ <b>${getBinDisplayName(toKey)}</b> đang có <b>${destItems.length} mã</b> sẽ được chuyển sang <b>Thùng hàng chết</b> trước.`
    : `<br>Sẽ cộng dồn vào <b>${getBinDisplayName(toKey)}</b> (hiện có ${destItems.length} mã).`;

  openModal(
    `Chuyển tất cả từ ${getBinDisplayName(fromKey)} → ${getBinDisplayName(toKey)}`,
    `Chuyển <b>${sourceItems.length} mã đơn</b> từ <b>${getBinDisplayName(fromKey)}</b> sang <b>${getBinDisplayName(toKey)}</b>?${modeDesc}`,
    () => {
      closeModal();
      if (mode === 'replace' && destItems.length > 0 && toKey !== 'dead') {
        moveBinToDead(toKey);
      }
      const nowStr = new Date().toLocaleString('vi-VN');
      const targetCycleKey = getCurrentBinCycleKey(toKey);
      const movedTickets = new Set();
      sourceItems.forEach(it => {
        state.bins[toKey].push({
          ...it,
          cycleKey: targetCycleKey || it.cycleKey || null,
          movedFrom: fromKey,
          movedAt: nowStr
        });
        movedTickets.add(it.ticketId);
      });
      state.bins[fromKey] = [];
      updateTicketsLocation(movedTickets, toKey);

      saveState();
      renderAll();
      showToast(`Đã chuyển ${sourceItems.length} mã sang ${getBinDisplayName(toKey)}`);
    }
  );
}

function clearSelectedBinFromDropdown() {
  const key = document.getElementById('quickClearSelect').value;
  if ((state.bins[key] || []).length === 0) {
    showToast(`${getBinDisplayName(key)} đang trống!`);
    return;
  }
  manualClearBin(key);
}

function moveBinToDead(binKey) {
  const oldItems = state.bins[binKey] || [];
  if (oldItems.length === 0) return;

  const affectedTickets = new Set();
  oldItems.forEach(it => {
    state.bins.dead.push({ ...it, clearedFrom: binKey, clearedAt: new Date().toLocaleString('vi-VN') });
    affectedTickets.add(it.ticketId);
  });
  updateTicketsLocation(affectedTickets, 'dead');
  state.bins[binKey] = [];
}

function manualClearBin(binKey) {
  const count = (state.bins[binKey] || []).length;
  openModal(
    `Clear ${getBinDisplayName(binKey)}`,
    `Chuyển toàn bộ <b>${count} mã đơn</b> trong <b>${getBinDisplayName(binKey)}</b> sang <b>Thùng hàng chết</b>?`,
    () => {
      closeModal();
      moveBinToDead(binKey);
      saveState();
      renderAll();
      showToast(`Đã clear ${getBinDisplayName(binKey)}`);
    }
  );
}

function emptyDeadBin() {
  openModal(
    'Dọn trống Thùng hàng chết',
    `Xóa toàn bộ ${state.bins.dead.length} mã đơn trong Thùng hàng chết?`,
    () => {
      closeModal();
      state.bins.dead = [];
      saveState();
      renderAll();
      showToast('Đã dọn trống Thùng hàng chết');
    }
  );
}

// ===== Extract Product & Quantity =====
function extractProductItems(detailSegment) {
  if (!detailSegment) return [];
  const clean = detailSegment
    .replace(/Kho\s+M[ặa]c\s+[Đđ][ịi]nh/gi, ' ')
    .replace(/K[ệe]\s+M[ặa]c\s+[Đđ][ịi]nh/gi, ' ')
    .replace(/\s+x\s+/gi, ' x ')
    .replace(/[ \t]+/g, ' ');

  const itemRegex = /([A-Z0-9][A-Z0-9_-]{1,28})\s+x\s+(\d+)/gi;
  const map = new Map();
  let m;
  while ((m = itemRegex.exec(clean)) !== null) {
    const sku = m[1].trim().toUpperCase();
    const qty = parseInt(m[2], 10);
    if (!sku || Number.isNaN(qty) || qty <= 0) continue;
    if (['KỆ', 'KHO', 'MẶC', 'ĐỊNH'].includes(sku)) continue;
    map.set(sku, (map.get(sku) || 0) + qty);
  }

  return Array.from(map.entries()).map(([sku, qty]) => ({ sku, qty }));
}

// ===== Instant Paste & Re-parse =====
function handleInstantPaste(e) {
  e.preventDefault();
  const clipboardData = e.clipboardData || window.clipboardData;
  const raw = clipboardData ? clipboardData.getData('text') : '';
  document.getElementById('pasteCapture').value = '';

  if (!raw || !raw.trim()) {
    showToast('Clipboard trống!');
    return;
  }

  pasteCount++;
  const timeNow = new Date().toLocaleTimeString('vi-VN');
  document.getElementById('pasteStatus').textContent = `Đã dán lần #${pasteCount} lúc ${timeNow} (ẩn nội dung)`;
  parseSaleworkText(raw);
}

function parseSaleworkText(raw) {
  const codePattern = /\b((?:IM|EX|TF)[A-Z0-9]{5,})\b/g;
  const candidates = [];
  let match;
  while ((match = codePattern.exec(raw)) !== null) {
    const prefixContext = raw.slice(Math.max(0, match.index - 45), match.index);
    if (/đơn\s+hàng\s+[\w\s,.-]*$/i.test(prefixContext)) continue;
    candidates.push({ id: match[1], index: match.index });
  }

  const validNewTickets = [];
  let skippedExisting = 0;

  for (let i = 0; i < candidates.length; i++) {
    const start = candidates[i].index;
    const end = i + 1 < candidates.length ? candidates[i + 1].index : raw.length;
    const block = raw.slice(start, end);
    const ticketId = candidates[i].id;
    const compact = block.replace(/[ \t]+/g, ' ');

    const isReturnImport = /Nhập\s+hàng\s+hoàn/i.test(compact) && !/Nhập\s+kho\s+v[ìi]\s+h[ủu]y/i.test(compact);
    const hasReturnDesc = /nhập\s+hàng\s+trả\s+về\s+cho/i.test(compact);
    const updaterMatch = compact.match(/(?:^|[\s\t])(picker)(?=[\s\t]+(?:\d{2}:\d{2}:\d{2}|\d{2}\/\d{2}\/\d{4})|[\s\t]*$)/i);
    const isPicker = Boolean(updaterMatch);

    if (!isReturnImport || !hasReturnDesc || !isPicker) continue;

    if (state.tickets[ticketId]) {
      skippedExisting++;
      continue;
    }

    const timeMatch = compact.match(/\b(\d{2}:\d{2}:\d{2})\b/);
    const dateMatch = compact.match(/\b(\d{2}\/\d{2}\/\d{4})\b/);
    const time = timeMatch ? timeMatch[1] : '';
    const date = dateMatch ? dateMatch[1] : '';

    const splitReturn = compact.split(/nhập\s+hàng\s+trả\s+về\s+cho/i);
    const items = extractProductItems(splitReturn[0] || '');

    let descSegment = compact;
    const afterOrderWord = compact.match(/nhập\s+hàng\s+trả\s+về\s+cho[\s\S]*?đơn\s+hàng\s+([\s\S]*?)(?=\s+picker\b|\s+\d{2}:\d{2}:\d{2}\b|\s+\d{2}\/\d{2}\/\d{4}\b|$)/i);
    if (afterOrderWord && afterOrderWord[1]) {
      descSegment = afterOrderWord[1];
    } else {
      descSegment = compact
        .replace(new RegExp(`\\b${ticketId}\\b`, 'g'), ' ')
        .replace(/Nhập\s+hàng\s+hoàn/gi, ' ')
        .replace(/Kho\s+M[ặa]c\s+[Đđ][ịi]nh/gi, ' ')
        .replace(/\bpicker\b/gi, ' ')
        .replace(/\b\d{2}:\d{2}:\d{2}\b/g, ' ')
        .replace(/\b\d{2}\/\d{2}\/\d{4}\b/g, ' ');
    }

    const tokenCandidates = descSegment.match(/\b[A-Z0-9]{8,25}\b/g) || [];
    const orders = [...new Set(
      tokenCandidates.filter(tok => tok !== ticketId && /\d/.test(tok))
    )];

    if (orders.length > 0) {
      validNewTickets.push({
        ticketId,
        date,
        isoDate: date ? ddmmToISO(date) : '',
        time,
        updater: 'picker',
        items,
        orders
      });
    }
  }

  pendingParsed = validNewTickets;
  renderPreview(validNewTickets, skippedExisting);
  showToast(`${validNewTickets.length} phiếu mới, bỏ qua ${skippedExisting} cũ`);
}

function renderItemsPills(items) {
  if (!items || items.length === 0) return '<span class="empty">—</span>';
  return items.map(it => `<span class="sku-pill">${escapeHtml(it.sku)} <b>x ${it.qty}</b></span>`).join('');
}

function renderPreview(validList, skipped) {
  const box = document.getElementById('previewBox');
  const summary = document.getElementById('previewSummary');
  const skipBadge = document.getElementById('previewSkipped');
  const wrap = document.getElementById('previewTableWrap');

  box.style.display = 'block';
  const totalOrders = validList.reduce((s, t) => s + t.orders.length, 0);

  const totalSkuMap = new Map();
  validList.forEach(t => {
    (t.items || []).forEach(it => {
      totalSkuMap.set(it.sku, (totalSkuMap.get(it.sku) || 0) + it.qty);
    });
  });
  const totalSkuList = Array.from(totalSkuMap.entries()).map(([sku, qty]) => ({ sku, qty }));

  summary.textContent = `Hợp lệ: ${validList.length} phiếu (${totalOrders} đơn)`;
  skipBadge.textContent = `Bỏ qua ${skipped} cũ`;

  if (validList.length === 0) {
    wrap.innerHTML = '<div class="empty">Không có phiếu hợp lệ nào mới.</div>';
  } else {
    wrap.innerHTML = `
      <div class="sku-totals-bar">
        <b>Tổng sản phẩm đợt phiếu mới:</b> ${renderItemsPills(totalSkuList)}
      </div>
      <table>
        <thead>
          <tr>
            <th>Mã phiếu</th>
            <th>Ngày</th>
            <th>Đơn</th>
            <th>Sản phẩm & SL</th>
            <th>Mã đơn hàng</th>
          </tr>
        </thead>
        <tbody>
          ${validList.map(t => `
            <tr>
              <td class="mono"><b>${t.ticketId}</b></td>
              <td>${t.date}</td>
              <td>${t.orders.length}</td>
              <td>${renderItemsPills(t.items)}</td>
              <td class="mono orders-cell">${t.orders.join(', ')}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }
  updateAssignHint();
}

function clearParsedState() {
  pendingParsed = [];
  pasteCount = 0;
  document.getElementById('pasteCapture').value = '';
  document.getElementById('pasteStatus').textContent = 'Chưa có lần dán nào trong phiên này';
  document.getElementById('previewBox').style.display = 'none';
}

// ===== Assign Parsed Tickets to Bin =====
function handleAssignParsed() {
  if (pendingParsed.length === 0) {
    showToast('Không có phiếu mới nào!');
    return;
  }
  const targetBin = document.getElementById('targetBinSelect').value;

  if (targetBin === '0') {
    commitAssign(targetBin, false);
    return;
  }

  if (hasOldCycleItems(targetBin)) {
    const existingItems = state.bins[targetBin] || [];
    openModal(
      `⚠️ Thùng ${targetBin} đã xoay tua chu kỳ mới`,
      `Thùng ${targetBin} đang còn <b>${existingItems.length} mã đơn từ chu kỳ trước</b>. Đồng ý chuyển sang <b>Thùng hàng chết</b> rồi nạp ${pendingParsed.length} phiếu mới vào?`,
      () => {
        closeModal();
        commitAssign(targetBin, true);
      }
    );
  } else {
    commitAssign(targetBin, false);
  }
}

function commitAssign(targetBin, shouldClearFirst) {
  const nowStr = new Date().toLocaleString('vi-VN');
  const activeCycleKey = getCurrentBinCycleKey(targetBin);

  if (shouldClearFirst && targetBin !== '0') moveBinToDead(targetBin);

  let addedOrders = 0;
  pendingParsed.forEach(t => {
    state.tickets[t.ticketId] = {
      ticketId: t.ticketId,
      date: t.date,
      isoDate: t.isoDate,
      time: t.time,
      updater: t.updater,
      items: t.items || [],
      orders: t.orders,
      currentLocation: targetBin,
      cycleKey: activeCycleKey,
      addedAt: nowStr
    };
    t.orders.forEach(code => {
      state.bins[targetBin].push({
        orderCode: code,
        ticketId: t.ticketId,
        items: t.items || [],
        date: t.date,
        isoDate: t.isoDate,
        time: t.time,
        cycleKey: activeCycleKey,
        addedAt: nowStr
      });
      addedOrders++;
    });
  });

  saveState();
  pendingParsed = [];
  document.getElementById('previewBox').style.display = 'none';
  renderAll();
  showToast(`Đã nạp ${addedOrders} mã vào ${getBinDisplayName(targetBin)}`);
}

// ===== Search =====
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function highlightMatch(text, q) {
  const safe = escapeHtml(text);
  if (!q) return safe;
  const escapedQ = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return safe.replace(new RegExp(`(${escapedQ})`, 'ig'), '<mark class="hl">$1</mark>');
}

function toggleClearBtn() {
  const q = document.getElementById('searchQuery').value;
  document.getElementById('clearInputBtn').style.display = q ? 'block' : 'none';
}

function clearSearchText() {
  document.getElementById('searchQuery').value = '';
  toggleClearBtn();
  runSearch();
  document.getElementById('searchQuery').focus();
}

async function pasteToSearch() {
  try {
    const txt = await navigator.clipboard.readText();
    if (!txt || !txt.trim()) {
      showToast('Clipboard đang trống!');
      return;
    }
    document.getElementById('searchQuery').value = txt.trim();
    toggleClearBtn();
    runSearch();
    showToast('Đã dán & tìm kiếm!');
  } catch {
    showToast('Trình duyệt chặn đọc clipboard, hãy dán thủ công.');
    document.getElementById('searchQuery').focus();
  }
}

function setQuickSearchDate(offsetDays) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  document.getElementById('searchDate').value = toISODate(d);
  runSearch();
}

function getBinLabel(key) {
  if (key === '0') return '<span class="badge badge-teal">Thùng 0</span>';
  if (key === 'dead') return '<span class="badge badge-red">Hàng chết</span>';
  return `<span class="badge badge-green">Thùng ${key}</span>`;
}

function runSearch() {
  const qRaw = document.getElementById('searchQuery').value.trim();
  const q = qRaw.toLowerCase();
  const dateVal = document.getElementById('searchDate').value;
  const box = document.getElementById('searchResults');
  const countBadge = document.getElementById('searchCountBadge');

  if (!q && !dateVal) {
    countBadge.textContent = `${Object.keys(state.tickets).length} phiếu đã lưu`;
    box.innerHTML = '<div class="empty">Nhập mã đơn, mã phiếu hoặc chọn ngày để tra cứu...</div>';
    return;
  }

  const ticketsArr = Object.values(state.tickets);
  const matched = [];

  ticketsArr.forEach(t => {
    const dateMatch = !dateVal || t.isoDate === dateVal;
    if (!dateMatch) return;

    if (!q) {
      matched.push({ ticket: t, matchedOrders: t.orders });
    } else if (t.ticketId.toLowerCase().includes(q)) {
      matched.push({ ticket: t, matchedOrders: t.orders });
    } else {
      const hitOrders = t.orders.filter(o => o.toLowerCase().includes(q));
      if (hitOrders.length > 0) {
        matched.push({ ticket: t, matchedOrders: hitOrders });
      }
    }
  });

  countBadge.textContent = `${matched.length} phiếu khớp`;

  if (matched.length === 0) {
    box.innerHTML = '<div class="empty">Không tìm thấy đơn hoặc phiếu phù hợp.</div>';
    return;
  }

  box.innerHTML = matched.map(({ ticket, matchedOrders }) => `
    <div class="search-item">
      <div class="search-item-head">
        <span><b>Phiếu:</b> <span class="mono">${highlightMatch(ticket.ticketId, qRaw)}</span></span>
        ${getBinLabel(ticket.currentLocation)}
      </div>
      <div class="search-item-meta">
        ${ticket.date} ${ticket.time} • ${ticket.orders.length} đơn trong phiếu
      </div>
      <div class="search-item-skus">${renderItemsPills(ticket.items)}</div>
      <div class="mono search-item-orders">
        ${matchedOrders.map(o => highlightMatch(o, qRaw)).join(', ')}
      </div>
    </div>
  `).join('');
}

function clearSearch() {
  document.getElementById('searchQuery').value = '';
  document.getElementById('searchDate').value = '';
  toggleClearBtn();
  runSearch();
}

// ===== Modal =====
function openModal(title, bodyHtml, onConfirm) {
  document.getElementById('modalTitle').innerHTML = title;
  document.getElementById('modalBody').innerHTML = bodyHtml;
  document.getElementById('modalConfirmBtn').onclick = onConfirm;
  document.getElementById('confirmModal').style.display = 'flex';
}

function closeModal() {
  document.getElementById('confirmModal').style.display = 'none';
}

function resetAllData() {
  openModal(
    '⚠️ Xóa toàn bộ dữ liệu',
    'Xóa toàn bộ các thùng (0–4, Thùng hàng chết) và lịch sử phiếu trên thiết bị này?',
    () => {
      closeModal();
      state = structuredClone(DEFAULT_STATE);
      saveState();
      renderAll();
      showToast('Đã đặt lại dữ liệu');
    }
  );
}

function renderAll() {
  renderTodayBanner();
  renderBins();
  syncSetupInputsFromCurrentAnchor();
  runSearch();
}

renderAll();
