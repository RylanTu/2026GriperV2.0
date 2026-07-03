const SERVO_COUNT = 8;
const JOINT_GROUPS = [
  { name: "J1", label: "S0-S3", servos: [0, 1, 2, 3] },
  { name: "J2", label: "S4-S7", servos: [4, 5, 6, 7] },
];
const QUICK_RELEASE_DEFAULT_ANGLES = [90, 90];
const QUICK_GRIP_DEFAULT_ANGLES = [180, 180];
const STRAIN_COUNT = 4;
const MAX_ADC = 4095;
const CHART_WINDOW_MS = 60000;
const HISTORY_LIMIT = 1400;
const appStartTime = Date.now();

const state = {
  port: null,
  reader: null,
  writer: null,
  connected: false,
  readBuffer: "",
  telemetry: true,
  autoRefresh: false,
  showRawAdcLog: false,
  autoRefreshTimer: null,
  pendingAck: null,
  commandQueue: Promise.resolve(),
  commandBusy: false,
  queuedControlCount: 0,
  selectedChartChannel: "all",
  servos: Array(SERVO_COUNT).fill(90),
  joints: Array(JOINT_GROUPS.length).fill(90),
  strain: Array(STRAIN_COUNT).fill(0),
  strainStats: Array.from({ length: STRAIN_COUNT }, () => ({
    min: null,
    max: null,
    sum: 0,
    count: 0,
  })),
  history: Array.from({ length: STRAIN_COUNT }, () => []),
  historyTimes: [],
  chartStartTime: null,
};

const colors = ["#0f8b8d", "#d95d39", "#3366cc", "#c98b17"];

const el = {
  baudRate: document.getElementById("baudRate"),
  connectBtn: document.getElementById("connectBtn"),
  disconnectBtn: document.getElementById("disconnectBtn"),
  statusPill: document.getElementById("statusPill"),
  deviceDot: document.getElementById("deviceDot"),
  deviceStateText: document.getElementById("deviceStateText"),
  releaseBtn: document.getElementById("releaseBtn"),
  gripBtn: document.getElementById("gripBtn"),
  releaseJ1Input: document.getElementById("releaseJ1Input"),
  releaseJ2Input: document.getElementById("releaseJ2Input"),
  gripJ1Input: document.getElementById("gripJ1Input"),
  gripJ2Input: document.getElementById("gripJ2Input"),
  jointList: document.getElementById("jointList"),
  servoList: document.getElementById("servoList"),
  allAngleInput: document.getElementById("allAngleInput"),
  allBtn: document.getElementById("allBtn"),
  zeroBtn: document.getElementById("zeroBtn"),
  strainCards: document.getElementById("strainCards"),
  strainChart: document.getElementById("strainChart"),
  chartChannelSelect: document.getElementById("chartChannelSelect"),
  getBtn: document.getElementById("getBtn"),
  refreshIntervalInput: document.getElementById("refreshIntervalInput"),
  autoRefreshBtn: document.getElementById("autoRefreshBtn"),
  rawAdcLogBtn: document.getElementById("rawAdcLogBtn"),
  telemetryBtn: document.getElementById("telemetryBtn"),
  pingBtn: document.getElementById("pingBtn"),
  commandForm: document.getElementById("commandForm"),
  commandInput: document.getElementById("commandInput"),
  logView: document.getElementById("logView"),
  lossRateText: document.getElementById("lossRateText"),
  uptimeText: document.getElementById("uptimeText"),
};

function init() {
  buildJointControls();
  buildServoControls();
  buildStrainCards();
  bindEvents();
  setConnectionState(false);
  drawChart();
  setInterval(updateUptime, 1000);

  if (!("serial" in navigator)) {
    setStatus("\u6d4f\u89c8\u5668\u4e0d\u652f\u6301 Web Serial", "error");
    log("SYS", "\u8bf7\u4f7f\u7528\u65b0\u7248 Chrome \u6216 Edge \u6253\u5f00\u672c\u9875\u9762\u3002");
    el.connectBtn.disabled = true;
  }
}

function buildJointControls() {
  el.jointList.innerHTML = "";

  for (let index = 0; index < JOINT_GROUPS.length; index += 1) {
    const group = JOINT_GROUPS[index];
    const card = document.createElement("article");
    card.className = "joint-card";
    card.innerHTML = `
      <div class="joint-title">
        <span class="joint-name">${group.name} <small>${group.label}</small></span>
        <span class="joint-value" id="jointValue${index}">90 \u5ea6</span>
      </div>
      <div class="joint-row">
        <div class="range-wrap">
          <input id="jointRange${index}" type="range" min="0" max="270" step="1" value="90">
          <span class="range-min">0</span>
        </div>
        <input id="jointInput${index}" class="angle-input" type="number" min="0" max="270" step="1" value="90" aria-label="${group.name} angle">
      </div>
    `;
    el.jointList.appendChild(card);

    const range = card.querySelector(`#jointRange${index}`);
    const input = card.querySelector(`#jointInput${index}`);

    range.addEventListener("input", () => setJointUi(index, Number(range.value), true));
    input.addEventListener("input", () => setJointUi(index, Number(input.value), true));
    range.addEventListener("change", () => sendJoint(index));
    input.addEventListener("change", () => sendJoint(index));
  }
}

function buildServoControls() {
  el.servoList.innerHTML = "";

  for (let index = 0; index < SERVO_COUNT; index += 1) {
    const card = document.createElement("article");
    card.className = "servo-card";
    card.innerHTML = `
      <div class="servo-title">
        <span class="servo-name">S${index}</span>
        <span class="servo-value" id="servoValue${index}">90 \u5ea6</span>
      </div>
      <div class="servo-row">
        <div class="range-wrap">
          <input id="servoRange${index}" type="range" min="0" max="270" step="1" value="90">
          <span class="range-min">0</span>
        </div>
        <input id="servoInput${index}" class="angle-input" type="number" min="0" max="270" step="1" value="90" aria-label="S${index} angle">
      </div>
    `;
    el.servoList.appendChild(card);

    const range = card.querySelector(`#servoRange${index}`);
    const input = card.querySelector(`#servoInput${index}`);

    range.addEventListener("input", () => setServoUi(index, Number(range.value)));
    input.addEventListener("input", () => setServoUi(index, Number(input.value)));
    range.addEventListener("change", () => sendServo(index));
    input.addEventListener("change", () => sendServo(index));
  }
}

function buildStrainCards() {
  el.strainCards.innerHTML = "";

  for (let index = 0; index < STRAIN_COUNT; index += 1) {
    const card = document.createElement("article");
    card.className = "strain-card";
    card.innerHTML = `
      <div class="strain-label">CH${index + 1}</div>
      <div class="strain-value" id="strainValue${index}">0</div>
      <div class="meter"><div class="meter-bar" id="strainBar${index}"></div></div>
      <div class="strain-stats">
        <span>最小<strong id="strainMin${index}">--</strong></span>
        <span>最大<strong id="strainMax${index}">--</strong></span>
        <span>平均<strong id="strainAvg${index}">--</strong></span>
      </div>
    `;
    el.strainCards.appendChild(card);
    card.querySelector(".strain-stats").innerHTML = `
      <span>\u6700\u5c0f<strong id="strainMin${index}">--</strong></span>
      <span>\u6700\u5927<strong id="strainMax${index}">--</strong></span>
      <span>\u5e73\u5747<strong id="strainAvg${index}">--</strong></span>
    `;
  }
}

function bindEvents() {
  el.connectBtn.addEventListener("click", connectSerial);
  el.disconnectBtn.addEventListener("click", disconnectSerial);
  el.releaseBtn.addEventListener("click", () => sendQuickPose(getQuickAngles("release")));
  el.gripBtn.addEventListener("click", () => sendQuickPose(getQuickAngles("grip")));
  el.allBtn.addEventListener("click", sendAllServos);
  el.zeroBtn.addEventListener("click", () => sendControlCommand("ZERO"));
  el.getBtn.addEventListener("click", () => sendSamplingCommand());
  el.autoRefreshBtn.addEventListener("click", toggleAutoRefresh);
  el.rawAdcLogBtn.addEventListener("click", toggleRawAdcLog);
  el.refreshIntervalInput.addEventListener("change", () => {
    normalizeRefreshInterval();
    if (state.autoRefresh) {
      startAutoRefreshTimer();
    }
  });
  el.pingBtn.addEventListener("click", () => sendControlCommand("PING"));
  el.telemetryBtn.addEventListener("click", toggleTelemetry);
  el.chartChannelSelect.addEventListener("change", () => {
    state.selectedChartChannel = el.chartChannelSelect.value;
    drawChart();
  });
  el.commandForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const command = el.commandInput.value.trim();
    if (command) {
      sendCommand(command);
      el.commandInput.value = "";
    }
  });

  window.addEventListener("resize", drawChart);
}

async function connectSerial() {
  try {
    const baudRate = Number(el.baudRate.value);
    state.port = await navigator.serial.requestPort();
    await state.port.open({ baudRate });

    const textEncoder = new TextEncoderStream();
    textEncoder.readable.pipeTo(state.port.writable).catch(() => {});
    state.writer = textEncoder.writable.getWriter();

    const textDecoder = new TextDecoderStream();
    state.port.readable.pipeTo(textDecoder.writable).catch(() => {});
    state.reader = textDecoder.readable.getReader();

    setConnectionState(true);
    log("SYS", `CONNECTED ${baudRate}`);
    readLoop();
    await sendControlCommand("PING");
    await sendControlCommand(state.telemetry ? "TELE 1" : "TELE 0");
  } catch (error) {
    setStatus("\u8fde\u63a5\u5931\u8d25", "error");
    log("ERR", error.message || String(error));
    await disconnectSerial();
  }
}

async function disconnectSerial() {
  if (state.autoRefresh) {
    state.autoRefresh = false;
    el.autoRefreshBtn.classList.remove("active");
    el.autoRefreshBtn.textContent = "\u81ea\u52a8\u5237\u65b0\u5173";
  }
  stopAutoRefreshTimer();
  cancelPendingAck();
  state.commandBusy = false;
  state.queuedControlCount = 0;
  state.commandQueue = Promise.resolve();

  try {
    if (state.reader) {
      await state.reader.cancel();
      state.reader.releaseLock();
    }
  } catch (error) {
    log("ERR", error.message || String(error));
  }

  try {
    if (state.writer) {
      state.writer.releaseLock();
    }
  } catch (error) {
    log("ERR", error.message || String(error));
  }

  try {
    if (state.port) {
      await state.port.close();
    }
  } catch (error) {
    log("ERR", error.message || String(error));
  }

  state.reader = null;
  state.writer = null;
  state.port = null;
  setConnectionState(false);
}

async function readLoop() {
  while (state.reader) {
    try {
      const { value, done } = await state.reader.read();
      if (done) {
        break;
      }
      if (value) {
        processIncoming(value);
      }
    } catch (error) {
      log("ERR", error.message || String(error));
      break;
    }
  }

  if (state.connected) {
    await disconnectSerial();
  }
}

function processIncoming(chunk) {
  state.readBuffer += chunk;
  const lines = state.readBuffer.split(/\r?\n/);
  state.readBuffer = lines.pop() || "";

  for (const line of lines) {
    const clean = line.replace(/^>\s*/, "").trim();
    if (!clean) {
      continue;
    }
    resolvePendingAck(clean);
    parseLine(clean);
    if (!clean.startsWith("ADC,") || state.showRawAdcLog) {
      log("RX", clean);
    }
  }
}

function parseLine(line) {
  if (!line.startsWith("ADC,")) {
    return;
  }

  const values = line
    .split(",")
    .slice(1)
    .map((value) => Number(value));

  if (values.length !== STRAIN_COUNT || values.some((value) => Number.isNaN(value))) {
    return;
  }

  state.strain = values.map((value) => clamp(Math.round(value), 0, MAX_ADC));
  const sampleTime = Date.now();
  if (state.chartStartTime === null) {
    state.chartStartTime = sampleTime;
  }
  state.historyTimes.push(sampleTime);

  for (let index = 0; index < STRAIN_COUNT; index += 1) {
    updateStrainStats(index, state.strain[index]);
    const history = state.history[index];
    history.push(state.strain[index]);
  }

  trimHistoryWindow(sampleTime);
  renderStrain();
  drawChart();
}

function trimHistoryWindow(now) {
  while (state.historyTimes.length > 0 &&
         state.historyTimes[0] < now - CHART_WINDOW_MS * 2) {
    state.historyTimes.shift();
    for (const history of state.history) {
      history.shift();
    }
  }

  while (state.historyTimes.length > HISTORY_LIMIT) {
    state.historyTimes.shift();
    for (const history of state.history) {
      history.shift();
    }
  }
}

async function sendServo(index) {
  const angle = state.servos[index];
  await sendControlCommand(`S ${index + 1} ${angle}`);
}

async function sendJoint(index) {
  const angle = state.joints[index];
  await sendControlCommand(`J ${index + 1} ${angle}`);
}

async function sendQuickPose(angles) {
  const shouldResumeAutoRefresh = state.autoRefresh;
  if (shouldResumeAutoRefresh) {
    stopAutoRefreshTimer();
  }

  for (let index = 0; index < JOINT_GROUPS.length; index += 1) {
    setJointUi(index, angles[index], true);
  }

  for (let index = 0; index < JOINT_GROUPS.length; index += 1) {
    await sendControlCommand(`J ${index + 1} ${state.joints[index]}`);
  }

  if (shouldResumeAutoRefresh) {
    startAutoRefreshTimer();
  }
}

function getQuickAngles(mode) {
  const inputs = mode === "release"
    ? [el.releaseJ1Input, el.releaseJ2Input]
    : [el.gripJ1Input, el.gripJ2Input];
  const defaults = mode === "release"
    ? QUICK_RELEASE_DEFAULT_ANGLES
    : QUICK_GRIP_DEFAULT_ANGLES;

  return inputs.map((input, index) => {
    const angle = normalizeAngle(Number(input.value));
    input.value = String(Number.isFinite(angle) ? angle : defaults[index]);
    return angle;
  });
}

async function sendAllServos() {
  const angle = normalizeAngle(Number(el.allAngleInput.value));
  el.allAngleInput.value = String(angle);

  for (let index = 0; index < SERVO_COUNT; index += 1) {
    setServoUi(index, angle);
  }

  for (let index = 0; index < JOINT_GROUPS.length; index += 1) {
    setJointUi(index, angle, false);
  }

  await sendControlCommand(`ALL ${angle}`);
}

async function toggleTelemetry() {
  state.telemetry = !state.telemetry;
  el.telemetryBtn.classList.toggle("active", state.telemetry);
  el.telemetryBtn.textContent = state.telemetry ? "\u56de\u4f20\u5f00" : "\u56de\u4f20\u5173";
  await sendControlCommand(state.telemetry ? "TELE 1" : "TELE 0");
}

function toggleAutoRefresh() {
  state.autoRefresh = !state.autoRefresh;
  el.autoRefreshBtn.classList.toggle("active", state.autoRefresh);
  el.autoRefreshBtn.textContent = state.autoRefresh ? "\u81ea\u52a8\u5237\u65b0\u5f00" : "\u81ea\u52a8\u5237\u65b0\u5173";

  if (state.autoRefresh) {
    startAutoRefreshTimer();
    sendSamplingCommand();
  } else {
    stopAutoRefreshTimer();
  }
}

function toggleRawAdcLog() {
  state.showRawAdcLog = !state.showRawAdcLog;
  el.rawAdcLogBtn.classList.toggle("active", state.showRawAdcLog);
  el.rawAdcLogBtn.textContent = state.showRawAdcLog ? "\u9690\u85cf\u539f\u59cb ADC" : "\u663e\u793a\u539f\u59cb ADC";
}

function startAutoRefreshTimer() {
  stopAutoRefreshTimer();
  const intervalMs = normalizeRefreshInterval();
  state.autoRefreshTimer = window.setInterval(() => {
    sendSamplingCommand();
  }, intervalMs);
}

function stopAutoRefreshTimer() {
  if (state.autoRefreshTimer !== null) {
    window.clearInterval(state.autoRefreshTimer);
    state.autoRefreshTimer = null;
  }
}

function normalizeRefreshInterval() {
  const value = clamp(Math.round(Number(el.refreshIntervalInput.value) || 500), 100, 10000);
  el.refreshIntervalInput.value = String(value);
  return value;
}

function sendCommand(command) {
  const clean = command.trim();
  if (clean.toUpperCase() === "GET") {
    return sendSamplingCommand(clean);
  }

  return sendControlCommand(clean);
}

function sendControlCommand(command) {
  const clean = command.trim();
  if (!clean) {
    return Promise.resolve(false);
  }

  return enqueueCommand(clean, { isControl: true, waitAck: true });
}

function sendSamplingCommand(command = "GET") {
  const clean = command.trim();
  if (!clean) {
    return Promise.resolve(false);
  }

  if (state.commandBusy || state.queuedControlCount > 0) {
    return Promise.resolve(false);
  }

  return enqueueCommand(clean, { isControl: false, waitAck: false });
}

function enqueueCommand(command, options) {
  if (options.isControl) {
    state.queuedControlCount += 1;
  }

  const run = async () => {
    state.commandBusy = true;
    try {
      return await writeQueuedCommand(command, options.waitAck);
    } finally {
      state.commandBusy = false;
      if (options.isControl) {
        state.queuedControlCount = Math.max(0, state.queuedControlCount - 1);
      }
    }
  };

  const queued = state.commandQueue.catch(() => false).then(run);
  state.commandQueue = queued.catch(() => false);
  return queued;
}

async function writeQueuedCommand(command, waitAck) {
  const shouldLogTx = shouldLogCommand(command);

  if (!state.writer) {
    if (shouldLogTx) {
      log("TX", `${command}  [\u672a\u8fde\u63a5]`);
    }
    return false;
  }

  const ackPromise = waitAck ? waitForAck(1200) : null;

  try {
    await state.writer.write(`${command}\r\n`);
    if (shouldLogTx) {
      log("TX", command);
    }
  } catch (error) {
    if (waitAck) {
      cancelPendingAck();
    }
    log("ERR", error.message || String(error));
    return false;
  }

  return waitAck ? ackPromise : true;
}

function shouldLogCommand(command) {
  return command.toUpperCase() !== "GET" || state.showRawAdcLog;
}

function waitForAck(timeoutMs) {
  if (state.pendingAck !== null) {
    cancelPendingAck();
  }

  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      if (state.pendingAck !== null) {
        state.pendingAck = null;
      }
      log("ERR", "ACK TIMEOUT");
      resolve(false);
    }, timeoutMs);

    state.pendingAck = { resolve, timer };
  });
}

function cancelPendingAck() {
  if (state.pendingAck !== null) {
    window.clearTimeout(state.pendingAck.timer);
    state.pendingAck.resolve(false);
    state.pendingAck = null;
  }
}

function resolvePendingAck(line) {
  if (state.pendingAck === null) {
    return;
  }

  if (line.startsWith("OK ") || line.startsWith("ERR ")) {
    window.clearTimeout(state.pendingAck.timer);
    state.pendingAck.resolve(line.startsWith("OK "));
    state.pendingAck = null;
  }
}

function setServoUi(index, value) {
  const angle = normalizeAngle(value);
  state.servos[index] = angle;
  document.getElementById(`servoRange${index}`).value = String(angle);
  document.getElementById(`servoInput${index}`).value = String(angle);
  document.getElementById(`servoValue${index}`).textContent = `${angle} \u5ea6`;
}

function setJointUi(index, value, syncServos) {
  const angle = normalizeAngle(value);
  state.joints[index] = angle;
  document.getElementById(`jointRange${index}`).value = String(angle);
  document.getElementById(`jointInput${index}`).value = String(angle);
  document.getElementById(`jointValue${index}`).textContent = `${angle} \u5ea6`;

  if (syncServos) {
    for (const servoIndex of JOINT_GROUPS[index].servos) {
      setServoUi(servoIndex, angle);
    }
  }
}

function renderStrain() {
  for (let index = 0; index < STRAIN_COUNT; index += 1) {
    const value = state.strain[index];
    const stats = state.strainStats[index];
    const avg = stats.count > 0 ? Math.round(stats.sum / stats.count) : null;
    document.getElementById(`strainValue${index}`).textContent = String(value);
    document.getElementById(`strainBar${index}`).style.width = `${(value / MAX_ADC) * 100}%`;
    document.getElementById(`strainBar${index}`).style.background = colors[index];
    document.getElementById(`strainMin${index}`).textContent = stats.min === null ? "--" : String(stats.min);
    document.getElementById(`strainMax${index}`).textContent = stats.max === null ? "--" : String(stats.max);
    document.getElementById(`strainAvg${index}`).textContent = avg === null ? "--" : String(avg);
  }
}

function updateStrainStats(index, value) {
  const stats = state.strainStats[index];
  stats.min = stats.min === null ? value : Math.min(stats.min, value);
  stats.max = stats.max === null ? value : Math.max(stats.max, value);
  stats.sum += value;
  stats.count += 1;
}

function drawChart() {
  const canvas = el.strainChart;
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(rect.width * dpr));
  canvas.height = Math.max(1, Math.round(rect.height * dpr));

  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const width = rect.width;
  const height = rect.height;
  const padLeft = 42;
  const padTop = 28;
  const padRight = 28;
  const padBottom = 44;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;
  const now = Date.now();
  const chartTiming = getChartTiming(now);

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#fbfdfd";
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "#d7e1e3";
  ctx.lineWidth = 1;
  ctx.beginPath();
  const referenceValues = [4095, 3072, 2048, 1024, 0];
  for (const referenceValue of referenceValues) {
    const y = padTop + plotHeight - (plotHeight * referenceValue) / MAX_ADC;
    ctx.moveTo(padLeft, y);
    ctx.lineTo(width - padRight, y);
  }
  ctx.stroke();

  for (let channel = 0; channel < STRAIN_COUNT; channel += 1) {
    if (state.selectedChartChannel !== "all" &&
        channel !== Number(state.selectedChartChannel)) {
      continue;
    }

    const history = state.history[channel];
    if (history.length < 1) {
      continue;
    }

    ctx.strokeStyle = colors[channel];
    ctx.lineWidth = 2;
    let latestPoint = null;
    const currentPoints = [];
    const carryOverPoints = [];

    history.forEach((value, index) => {
      const timestamp = state.historyTimes[index];
      const pointInfo = getChartPointInfo(timestamp, chartTiming);
      if (pointInfo === null) {
        return;
      }

      const x = padLeft + (plotWidth * pointInfo.phaseMs) / CHART_WINDOW_MS;
      const y = padTop + plotHeight - (plotHeight * value) / MAX_ADC;

      if (pointInfo.isCurrentCycle) {
        currentPoints.push({ x, y, phaseMs: pointInfo.phaseMs });
        latestPoint = { x, y };
      } else {
        carryOverPoints.push({ x, y, phaseMs: pointInfo.phaseMs });
      }
    });

    if (currentPoints.length === 0 && carryOverPoints.length === 0) {
      continue;
    }

    drawChartLine(ctx, carryOverPoints);
    drawChartLine(ctx, currentPoints);

    ctx.fillStyle = colors[channel];
    if (latestPoint !== null) {
      ctx.beginPath();
      ctx.arc(latestPoint.x, latestPoint.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.fillStyle = "#637276";
  ctx.font = "12px Segoe UI, Arial";
  ctx.fillText("4095", 4, padTop + 4);
  ctx.fillText("2048", 4, padTop + plotHeight / 2 + 4);
  ctx.fillText("0", 22, padTop + plotHeight + 4);
  drawTimeAxis(ctx, padLeft, padTop + plotHeight, plotWidth);
}

function getChartTiming(now) {
  if (state.chartStartTime === null) {
    return null;
  }

  const elapsedMs = Math.max(0, now - state.chartStartTime);
  return {
    currentCycle: Math.floor(elapsedMs / CHART_WINDOW_MS),
    currentPhaseMs: elapsedMs % CHART_WINDOW_MS,
  };
}

function getChartPointInfo(timestamp, chartTiming) {
  if (timestamp === undefined || chartTiming === null || state.chartStartTime === null) {
    return null;
  }

  const elapsedMs = timestamp - state.chartStartTime;
  if (elapsedMs < 0) {
    return null;
  }

  const cycle = Math.floor(elapsedMs / CHART_WINDOW_MS);
  const phaseMs = elapsedMs % CHART_WINDOW_MS;
  const isCurrentCycle = cycle === chartTiming.currentCycle;
  const isCarryOver = cycle === chartTiming.currentCycle - 1 &&
    phaseMs > chartTiming.currentPhaseMs;

  if (!isCurrentCycle && !isCarryOver) {
    return null;
  }

  return { phaseMs, isCurrentCycle };
}

function drawChartLine(ctx, points) {
  if (points.length === 0) {
    return;
  }

  points.sort((a, b) => a.phaseMs - b.phaseMs);
  ctx.beginPath();
  points.forEach((point, index) => {
    if (index === 0) {
      ctx.moveTo(point.x, point.y);
    } else {
      ctx.lineTo(point.x, point.y);
    }
  });
  ctx.stroke();
}

function drawTimeAxis(ctx, left, y, width) {
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(left, y);
  ctx.lineTo(left + width, y);
  ctx.stroke();

  ctx.fillStyle = "#64748b";
  ctx.font = "12px Segoe UI, Arial";
  ctx.textAlign = "center";

  for (const seconds of [0, 15, 30, 45, 60]) {
    const x = left + (width * seconds) / 60;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + 5);
    ctx.stroke();
    ctx.fillText(`${seconds}s`, x, y + 20);
  }

  ctx.textAlign = "start";
}

function setConnectionState(connected) {
  state.connected = connected;
  el.connectBtn.disabled = connected;
  el.disconnectBtn.disabled = !connected;
  el.baudRate.disabled = connected;
  setStatus(connected ? "\u5df2\u8fde\u63a5" : "\u672a\u8fde\u63a5", connected ? "connected" : "");
  el.deviceDot.classList.toggle("online", connected);
  el.deviceStateText.textContent = connected ? "\u8bbe\u5907\u5728\u7ebf" : "\u8bbe\u5907\u672a\u8fde\u63a5";
  el.lossRateText.textContent = connected ? "0.00%" : "N/A";
}

function setStatus(text, mode) {
  el.statusPill.textContent = text;
  el.statusPill.className = "status-pill";
  if (mode) {
    el.statusPill.classList.add(mode);
  }
}

function log(direction, message) {
  const time = new Date().toLocaleTimeString("zh-CN", { hour12: false });
  const lineClassName = direction === "TX"
    ? "log-tx"
    : direction === "RX"
      ? "log-rx"
      : direction === "ERR"
        ? "log-err"
        : "log-sys";
  const dirClassName = direction === "TX"
    ? "log-dir-tx"
    : direction === "RX"
      ? "log-dir-rx"
      : lineClassName;
  el.logView.insertAdjacentHTML(
    "beforeend",
    `<span class="${lineClassName}"><span class="log-time">[${time}]</span> <span class="${dirClassName}">${direction}</span> ${formatLogMessage(message)}</span>\n`
  );
  el.logView.scrollTop = el.logView.scrollHeight;
}

function formatLogMessage(message) {
  const text = String(message);
  const parts = text.split(/\s+/).filter(Boolean);

  if (parts.length === 0) {
    return "";
  }

  if (["S", "J", "ALL", "ZERO", "PING", "GET", "TELE"].includes(parts[0])) {
    return parts.map((part, index) => {
      const className = index === 0
        ? "log-token-cmd"
        : index === 1
          ? "log-token-index"
          : /^-?\d+$/.test(part)
            ? "log-token-value"
            : "log-token-text";
      return `<span class="${className}">${escapeHtml(part)}</span>`;
    }).join(" ");
  }

  return escapeHtml(text);
}

function updateUptime() {
  const seconds = Math.floor((Date.now() - appStartTime) / 1000);
  const h = String(Math.floor(seconds / 3600)).padStart(2, "0");
  const m = String(Math.floor((seconds % 3600) / 60)).padStart(2, "0");
  const s = String(seconds % 60).padStart(2, "0");
  el.uptimeText.textContent = `${h}:${m}:${s}`;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function normalizeAngle(value) {
  return clamp(Math.round(Number.isFinite(value) ? value : 90), 0, 270);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

init();
