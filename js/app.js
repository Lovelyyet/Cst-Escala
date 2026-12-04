/* ==========================================================================
   CST INTERNET — Motor de Escala de Trabalho
   Regras: CLT 11h, 2 Folgas Semanais, Alerta H4 Sozinho (Seg–Sáb), Home Office & Lucide SVG
   ========================================================================== */

(function () {
  "use strict";

  const STORAGE_KEY = "cst_internet_escala_v2";
  const MIN_REST_MINUTES = 11 * 60; // 11 horas = 660 minutos
  const REQUIRED_WEEKLY_OFFS = 2;   // 2 folgas por semana (Seg–Dom)
  const icon = window.CSTIcons.svg;

  const MONTH_NAMES = [
    "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
    "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
  ];

  const DOW_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  const DOW_FULL = [
    "Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira",
    "Quinta-feira", "Sexta-feira", "Sábado"
  ];

  const OFF_TYPES = [
    { code: "R", label: "Repouso Semanal", countsAsOff: true },
    { code: "DO", label: "Day Off (Aniversário)", countsAsOff: false },
    { code: "RF", label: "Repouso Feriado", countsAsOff: false },
    { code: "FE", label: "Férias", countsAsOff: true },
    { code: "FBH", label: "Folga Banco de Horas", countsAsOff: true },
    { code: "C", label: "Compensação / Estágio", countsAsOff: false }
  ];

  const EXTRA_SHIFTS_DEFAULT = [
    { code: "H5",  category: "COMERCIAL", start: "08:00", breakStart: "11:30", breakEnd: "13:00", end: "17:30" },
    { code: "H6",  category: "COMERCIAL", start: "09:00", breakStart: "12:00", breakEnd: "13:30", end: "18:30" },
    { code: "H7",  category: "COMERCIAL", start: "08:00", breakStart: "12:00", breakEnd: "14:00", end: "18:00" },
    { code: "H11", category: "COMERCIAL", start: "08:00", breakStart: "",      breakEnd: "",      end: "12:00", note: "Sábado" },
    { code: "H8",  category: "ESTAGIO",   start: "08:00", breakStart: "",      breakEnd: "",      end: "14:00", note: "Intervalo 10 min" },
    { code: "H9",  category: "ESTAGIO",   start: "14:00", breakStart: "",      breakEnd: "",      end: "20:00", note: "Intervalo 10 min" },
    { code: "H10", category: "ESTAGIO",   start: "08:00", breakStart: "12:00", breakEnd: "13:00", end: "15:00" }
  ];

  const SHIFT_PRESETS = {
    "7h12": [
      { code: "H1", category: "HELPDESK", start: "08:00", breakStart: "13:00", breakEnd: "14:00", end: "16:12" },
      { code: "H2", category: "HELPDESK", start: "10:00", breakStart: "12:00", breakEnd: "13:00", end: "18:12" },
      { code: "H3", category: "HELPDESK", start: "12:48", breakStart: "16:00", breakEnd: "17:00", end: "21:00" },
      { code: "H4", category: "HELPDESK", start: "13:48", breakStart: "18:00", breakEnd: "19:00", end: "22:00" }
    ],
    "8h00": [
      { code: "H1", category: "HELPDESK", start: "08:00", breakStart: "13:00", breakEnd: "14:00", end: "17:00" },
      { code: "H2", category: "HELPDESK", start: "10:00", breakStart: "14:00", breakEnd: "15:00", end: "19:00" },
      { code: "H3", category: "HELPDESK", start: "12:00", breakStart: "16:00", breakEnd: "17:00", end: "21:00" },
      { code: "H4", category: "HELPDESK", start: "13:00", breakStart: "17:00", breakEnd: "18:00", end: "22:00" }
    ]
  };

  // ==================== UTILITÁRIOS DE DATA E HORA ====================

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function toISODate(dateObj) {
    return (
      dateObj.getFullYear() +
      "-" +
      pad2(dateObj.getMonth() + 1) +
      "-" +
      pad2(dateObj.getDate())
    );
  }

  function parseISODate(isoStr) {
    const [y, m, d] = isoStr.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function addDaysISO(isoStr, deltaDays) {
    const dt = parseISODate(isoStr);
    dt.setDate(dt.getDate() + deltaDays);
    return toISODate(dt);
  }

  function formatShortBR(isoStr) {
    const [, m, d] = isoStr.split("-");
    return `${d}/${m}`;
  }

  function parseTimeToMinutes(timeStr) {
    if (!timeStr || !timeStr.includes(":")) return null;
    const [h, m] = timeStr.split(":").map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) return null;
    return h * 60 + m;
  }

  function formatMinutesToDuration(mins) {
    if (mins === null || mins < 0) return "--";
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}h${pad2(m)}min`;
  }

  function formatMinutesToHMS(mins) {
    if (mins === null || mins < 0) return "0:00:00";
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}:${pad2(m)}:00`;
  }

  function calcShiftDurationMinutes(shift) {
    const s = parseTimeToMinutes(shift.start);
    const e = parseTimeToMinutes(shift.end);
    if (s === null || e === null) return 0;

    const endAdj = e <= s ? e + 1440 : e;
    const bs = parseTimeToMinutes(shift.breakStart);
    const be = parseTimeToMinutes(shift.breakEnd);

    if (bs !== null && be !== null) {
      const bsAdj = bs < s ? bs + 1440 : bs;
      const beAdj = be < bsAdj ? be + 1440 : be;
      const breakDur = Math.max(0, beAdj - bsAdj);
      return Math.max(0, endAdj - s - breakDur);
    }
    return Math.max(0, endAdj - s);
  }

  function calcRestBetweenShifts(shiftDay1, shiftDay2) {
    const s1 = parseTimeToMinutes(shiftDay1.start);
    const e1 = parseTimeToMinutes(shiftDay1.end);
    const s2 = parseTimeToMinutes(shiftDay2.start);
    if (s1 === null || e1 === null || s2 === null) return 9999;

    const endAbsDay1 = e1 <= s1 ? 1440 + e1 : e1;
    const startAbsDay2 = 1440 + s2;
    return startAbsDay2 - endAbsDay1;
  }

  // ==================== DADOS INICIAIS DE EXEMPLO (CST INTERNET — DEZEMBRO 2026) ====================

  const EXTRA_EMPLOYEES_SCHEDULES = {
    emp_7:  ["H11","H11","H11","H11","H7","R","H11","RF","H11","H11","H11","H7","R","H7","R","H7","H7","H7","H11","R","H7","H7","H7","H8","RF","R","R","H7","H7","H7","H8","RF","R","R"],
    emp_8:  ["H8","H8","H8","H8","C","R","H8","RF","H8","H8","H8","C","R","H8","H8","H8","H8","H8","C","R","H8","H8","H8","H8","RF","R","R","H8","H8","H8","H8","RF","R","R"],
    emp_9:  ["H9","H9","H9","H9","C","R","H9","RF","H9","H9","H9","C","R","H9","H9","H9","H9","H9","C","R","H9","H9","H9","H8","RF","R","R","H9","H9","H9","H8","RF","R","R"],
    emp_10: ["H10","H10","H10","H10","C","R","H10","RF","H10","H10","H10","C","R","H10","H10","H10","H10","H10","C","R","H10","H10","H10","H8","RF","R","R","H10","H10","H10","H8","RF","R","R"],
    emp_11: ["H6","H6","H6","H6","H7","R","H6","RF","H6","H6","H6","FBH","R","H6","H6","H6","H6","H6","R","R","H6","H6","H6","H8","RF","R","R","H6","H6","H6","H8","RF","R","R"],
    emp_12: ["H5","H5","H5","H5","H7","R","H6","RF","H6","H6","H6","H7","R","R","H5","H5","H5","H5","H11","R","H6","H6","H6","H8","RF","R","R","","","","","","",""],
    emp_13: ["H6","H6","H6","H6","FBH","R","H5","RF","H5","H5","H5","H7","R","H7","H6","H6","H6","H6","R","R","H5","H5","H5","H8","RF","R","R","H6","H6","H6","H8","RF","R","R"],
    emp_14: ["H5","H5","H5","H5","H7","R","H6","RF","H6","H6","H6","FBH","R","R","H5","H5","H5","H5","H11","R","H6","H6","H6","H8","RF","R","R","H5","H5","H5","H8","RF","R","R"],
    emp_15: ["H5","H5","H5","H5","FBH","R","H5","RF","FBH","H5","H5","H7","R","H5","H5","H5","H5","H5","R","R","H5","H5","H5","H8","RF","R","R","H5","H5","H5","H8","RF","R","R"],
    emp_16: ["H11","H11","H11","H11","H7","R","H11","RF","H11","H11","H11","FBH","R","R","H7","H7","H7","H7","H11","R","H7","H7","H7","H8","RF","R","R","H7","H7","H7","H8","RF","R","R"],
    emp_17: ["H11","H11","H11","H11","H7","R","H11","RF","H11","H11","H11","H7","R","H7","H7","H7","H7","H7","R","R","H7","H7","H7","H8","RF","R","R","H7","H7","H7","H8","RF","R","R"]
  };

  function applyExtraSchedules(assignmentsObj) {
    let d = "2026-12-01";
    const decDates = [];
    for (let i = 0; i < 34; i++) {
      decDates.push(d);
      d = addDaysISO(d, 1);
    }
    Object.keys(EXTRA_EMPLOYEES_SCHEDULES).forEach((empId) => {
      if (!assignmentsObj[empId]) assignmentsObj[empId] = {};
      EXTRA_EMPLOYEES_SCHEDULES[empId].forEach((code, idx) => {
        if (code) assignmentsObj[empId][decDates[idx]] = code;
      });
    });
  }

  function createFactoryState() {
    const employees = [
      { id: "emp_1", name: "João Ricardo", role: "Suporte Técnico", group: "1" },
      { id: "emp_2", name: "Eduardo Martins", role: "Suporte Técnico", group: "1" },
      { id: "emp_3", name: "Herick Lopes", role: "Suporte Técnico", group: "1" },
      { id: "emp_4", name: "Arthur Machado", role: "Suporte Técnico", group: "2" },
      { id: "emp_5", name: "Thiago Barbosa", role: "Suporte Técnico", group: "2" },
      { id: "emp_6", name: "João Pedro", role: "Folguista", group: "2" },
      { id: "emp_7", name: "Arthur Pires", role: "Suporte Técnico", group: "", isPJ: true, section: "PJ" },
      { id: "emp_8", name: "Otávio Lima", role: "Estágio suporte", group: "", isPJ: true, section: "ESTAGIO" },
      { id: "emp_9", name: "Pedro Henrique", role: "Estágio suporte", group: "", isPJ: true, section: "ESTAGIO" },
      { id: "emp_10", name: "Meline", role: "Estágio SAC", group: "", isPJ: true, section: "ESTAGIO" },
      { id: "emp_11", name: "Nalanda", role: "CS", group: "", isPJ: true, section: "CS" },
      { id: "emp_12", name: "Raissa", role: "Retenção", group: "2", isPJ: true, section: "CS" },
      { id: "emp_13", name: "Eduarda", role: "Retenção", group: "2", isPJ: true, section: "CS" },
      { id: "emp_14", name: "Kananda", role: "Retenção", group: "2", isPJ: true, section: "CS" },
      { id: "emp_15", name: "Emily", role: "CS", group: "", isPJ: true, section: "CS" },
      { id: "emp_16", name: "Gustavo", role: "CS", group: "", isPJ: true, section: "CS" },
      { id: "emp_17", name: "Suzianne", role: "CS", group: "", isPJ: true, section: "CS" }
    ];

    const shifts = [
      ...JSON.parse(JSON.stringify(SHIFT_PRESETS["8h00"])),
      ...JSON.parse(JSON.stringify(EXTRA_SHIFTS_DEFAULT))
    ];

    const holidays = {
      "2026-12-08": true,
      "2026-12-24": true,
      "2026-12-25": true,
      "2026-12-31": true,
      "2027-01-01": true
    };

    // Dia 08/12 (Feriado) configurado como exemplo de equipe trabalhando em Home Office (casinha)
    const homeOfficeDays = {
      "2026-12-08": true
    };

    const dateRange = [];
    let cursor = "2026-11-30";
    for (let i = 0; i < 35; i++) {
      dateRange.push(cursor);
      cursor = addDaysISO(cursor, 1);
    }

    const patternsByEmp = {
      emp_1: [
        "H2","H2","H2","H2","H2","R","DO",
        "H1","RF","H1","H1","R","H4","H4",
        "R","R","H1","H1","H1","H1","H4",
        "R","H1","H1","H1","H1","H4","R",
        "H1","H1","H1","R","R","H1","H1"
      ],
      emp_2: [
        "R","H4","H4","H4","R","H4","H4",
        "H4","RF","H4","H4","H4","H2","R",
        "H1","H1","R","R","H1","H1","H3",
        "H4","R","H4","H2","H2","H3","R",
        "H4","H4","H4","R","R","H2","H3"
      ],
      emp_3: [
        "R","H4","R","H4","H4","H4","DO",
        "H2","RF","H2","H4","R","H1","H1",
        "H4","H4","H4","R","R","H4","H2",
        "H4","H4","R","H3","H3","H4","R",
        "H1","H1","H1","R","R","H1","H4"
      ],
      emp_4: [
        "H4","R","H4","H2","H2","R","DO",
        "R","H2","H4","R","H4","H4","H4",
        "H4","R","H1","H4","H4","R","DO",
        "H1","H1","H1","R","R","H1","H1",
        "H4","H4","R","H1","H1","H4","R"
      ],
      emp_5: [
        "R","H1","R","H1","H1","H2","H2",
        "R","H4","H2","H1","H1","H2","R",
        "R","H1","H1","H4","H4","H2","R",
        "H2","H4","H4","R","R","H2","H3",
        "H3","R","H4","H2","H2","H3","R"
      ],
      emp_6: [
        "H4","H2","H2","R","H4","H2","R",
        "H4","H4","H2","H2","H2","R","DO",
        "R","H4","H4","H2","H2","H4","R",
        "H1","H1","H1","R","R","H1","H4",
        "R","H3","H3","H3","H3","H4","R"
      ]
    };

    const assignments = {};
    const homeOfficeCells = {};

    Object.keys(patternsByEmp).forEach((empId) => {
      assignments[empId] = {};
      patternsByEmp[empId].forEach((code, idx) => {
        const dtISO = dateRange[idx];
        assignments[empId][dtISO] = code;
        if (dtISO === "2026-12-08" && ["H1", "H2", "H3", "H4"].includes(code)) {
          homeOfficeCells[`${empId}|${dtISO}`] = true;
        }
      });
    });

    applyExtraSchedules(assignments);

    return {
      currentYear: 2026,
      currentMonth: 11,
      fullWeeks: true,
      showCoverage: true,
      focusScheduleOnly: false,
      minShiftsPanel: false,
      minRulesPanel: false,
      activeBrush: "MENU",
      employees,
      shifts,
      holidays,
      homeOfficeDays,
      homeOfficeCells,
      normalDays: {},
      assignments
    };
  }

  // ==================== ESTADO DA APLICAÇÃO & DESFAZER (CTRL+Z) ====================

  let state = loadState();
  let selectedCell = null;
  let hoveredCell = null;
  let heldShiftKey = null;
  let isPaintingMouse = false;
  let pendingForceAction = null;
  let pendingLoneH4Action = null;
  let warningsExpanded = false;
  let hasValidated = false;
  const undoStack = [];
  const redoStack = [];

  function pushUndoSnapshot() {
    undoStack.push({
      employees: JSON.parse(JSON.stringify(state.employees || [])),
      customSections: JSON.parse(JSON.stringify(state.customSections || {})),
      sectionLabels: JSON.parse(JSON.stringify(state.sectionLabels || {})),
      assignments: JSON.parse(JSON.stringify(state.assignments || {})),
      homeOfficeCells: JSON.parse(JSON.stringify(state.homeOfficeCells || {}))
    });
    if (undoStack.length > 60) undoStack.shift();
    redoStack.length = 0;
  }

  function performUndo() {
    if (undoStack.length === 0) {
      showToast("Nada para desfazer.");
      return;
    }
    redoStack.push({
      employees: JSON.parse(JSON.stringify(state.employees || [])),
      customSections: JSON.parse(JSON.stringify(state.customSections || {})),
      sectionLabels: JSON.parse(JSON.stringify(state.sectionLabels || {})),
      assignments: JSON.parse(JSON.stringify(state.assignments || {})),
      homeOfficeCells: JSON.parse(JSON.stringify(state.homeOfficeCells || {}))
    });
    const snap = undoStack.pop();
    if (snap.employees) state.employees = snap.employees;
    if (snap.customSections) state.customSections = snap.customSections;
    if (snap.sectionLabels) state.sectionLabels = snap.sectionLabels;
    state.assignments = snap.assignments;
    state.homeOfficeCells = snap.homeOfficeCells;
    saveState();
    renderAll();
    showToast("Alteração desfeita (Ctrl+Z).");
  }

  function performRedo() {
    if (redoStack.length === 0) {
      showToast("Nada para refazer.");
      return;
    }
    undoStack.push({
      employees: JSON.parse(JSON.stringify(state.employees || [])),
      customSections: JSON.parse(JSON.stringify(state.customSections || {})),
      sectionLabels: JSON.parse(JSON.stringify(state.sectionLabels || {})),
      assignments: JSON.parse(JSON.stringify(state.assignments || {})),
      homeOfficeCells: JSON.parse(JSON.stringify(state.homeOfficeCells || {}))
    });
    const snap = redoStack.pop();
    if (snap.employees) state.employees = snap.employees;
    if (snap.customSections) state.customSections = snap.customSections;
    if (snap.sectionLabels) state.sectionLabels = snap.sectionLabels;
    state.assignments = snap.assignments;
    state.homeOfficeCells = snap.homeOfficeCells;
    saveState();
    renderAll();
    showToast("Alteração refeita (Ctrl+Y).");
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.employees) && Array.isArray(parsed.shifts)) {
          if (!parsed.employees.some((e) => e.id === "emp_7" || e.isPJ)) {
            parsed.employees.push({
              id: "emp_7",
              name: "Arthur Pires",
              role: "Suporte Técnico",
              group: "",
              isPJ: true,
              section: "PJ"
            });
          }
          if (!parsed.shifts.some((s) => s.code === "H5")) {
            const customOnly = parsed.shifts.filter(
              (s) => !["H1", "H2", "H3", "H4", "H5", "H6", "H7", "H8", "H9", "H10", "H11"].includes(s.code)
            );
            parsed.shifts = [
              ...JSON.parse(JSON.stringify(SHIFT_PRESETS["8h00"])),
              ...JSON.parse(JSON.stringify(EXTRA_SHIFTS_DEFAULT)),
              ...customOnly
            ];
          }
          if (!parsed.employees.some((e) => e.id === "emp_8")) {
            const extraSections = [
              { id: "emp_8", name: "Otávio Lima", role: "Estágio suporte", group: "", isPJ: true, section: "ESTAGIO" },
              { id: "emp_9", name: "Pedro Henrique", role: "Estágio suporte", group: "", isPJ: true, section: "ESTAGIO" },
              { id: "emp_10", name: "Meline", role: "Estágio SAC", group: "", isPJ: true, section: "ESTAGIO" },
              { id: "emp_11", name: "Nalanda", role: "CS", group: "", isPJ: true, section: "CS" },
              { id: "emp_12", name: "Raissa", role: "Retenção", group: "2", isPJ: true, section: "CS" },
              { id: "emp_13", name: "Eduarda", role: "Retenção", group: "2", isPJ: true, section: "CS" },
              { id: "emp_14", name: "Kananda", role: "Retenção", group: "2", isPJ: true, section: "CS" },
              { id: "emp_15", name: "Emily", role: "CS", group: "", isPJ: true, section: "CS" },
              { id: "emp_16", name: "Gustavo", role: "CS", group: "", isPJ: true, section: "CS" },
              { id: "emp_17", name: "Suzianne", role: "CS", group: "", isPJ: true, section: "CS" }
            ];
            parsed.employees.push(...extraSections);
          }
          if (!parsed.appliedExtraSchedulesV1) {
            applyExtraSchedules(parsed.assignments);
            parsed.appliedExtraSchedulesV1 = true;
          }
          return Object.assign(
            {
              focusScheduleOnly: false,
              minShiftsPanel: false,
              minRulesPanel: false,
              homeOfficeDays: {},
              homeOfficeCells: {},
              normalDays: {}
            },
            parsed
          );
        }
      }
    } catch (e) {
      console.warn("Falha ao ler armazenamento local:", e);
    }
    return createFactoryState();
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn("Falha ao salvar armazenamento local:", e);
    }
  }

  function requiresTwoWeeklyOffs(emp) {
    if (!emp) return false;
    return emp.role !== "Estágio suporte" && emp.role !== "Estágio SAC";
  }

  function isHelpDeskNormal(emp) {
    if (!emp) return false;
    if (emp.section === "HELPDESK") return true;
    if (emp.isPJ) return false;
    return emp.role === "Suporte Técnico" || emp.role === "Folguista";
  }

  function getShiftByCode(code) {
    return state.shifts.find((s) => s.code === code) || null;
  }

  function getOffByCode(code) {
    return OFF_TYPES.find((o) => o.code === code) || null;
  }

  function isWorkShift(code) {
    if (!code) return false;
    const sh = getShiftByCode(code);
    return Boolean(sh && !sh.countsAsOff && sh.start && sh.end);
  }

  function isWeeklyOffCode(code) {
    const off = getOffByCode(code);
    if (off && off.countsAsOff) return true;
    const sh = getShiftByCode(code);
    return Boolean(sh && sh.countsAsOff);
  }

  function getAssignment(empId, dateStr) {
    return (state.assignments[empId] && state.assignments[empId][dateStr]) || "";
  }

  function isCellHomeOffice(empId, dateStr) {
    return Boolean(state.homeOfficeCells && state.homeOfficeCells[`${empId}|${dateStr}`]);
  }

  function setCellHomeOffice(empId, dateStr, enabled) {
    if (!state.homeOfficeCells) state.homeOfficeCells = {};
    const key = `${empId}|${dateStr}`;
    if (enabled) {
      state.homeOfficeCells[key] = true;
    } else {
      delete state.homeOfficeCells[key];
    }
    saveState();
  }

  function toggleDayHomeOffice(dateStr) {
    if (!state.homeOfficeDays) state.homeOfficeDays = {};
    if (!state.homeOfficeCells) state.homeOfficeCells = {};

    const nextVal = !state.homeOfficeDays[dateStr];
    if (nextVal) {
      state.homeOfficeDays[dateStr] = true;
      state.employees.forEach((emp) => {
        if (!isHelpDeskNormal(emp)) return;
        const code = getAssignment(emp.id, dateStr);
        if (isWorkShift(code)) {
          state.homeOfficeCells[`${emp.id}|${dateStr}`] = true;
        }
      });
      showToast(`Dia ${formatShortBR(dateStr)} marcado como Home Office (HelpDesk).`);
    } else {
      delete state.homeOfficeDays[dateStr];
      state.employees.forEach((emp) => {
        delete state.homeOfficeCells[`${emp.id}|${dateStr}`];
      });
      showToast(`Home Office removido do dia ${formatShortBR(dateStr)}.`);
    }
    saveState();
    renderAll();
  }

  function setAssignmentRaw(empId, dateStr, code) {
    if (!state.assignments[empId]) {
      state.assignments[empId] = {};
    }
    if (!code) {
      delete state.assignments[empId][dateStr];
      if (state.homeOfficeCells) delete state.homeOfficeCells[`${empId}|${dateStr}`];
    } else {
      state.assignments[empId][dateStr] = code;
      // Se o dia inteiro está marcado como Home Office e colocou turno de trabalho no HelpDesk, aplica casinha automaticamente
      const empObj = state.employees.find((e) => e.id === empId);
      if (state.homeOfficeDays && state.homeOfficeDays[dateStr] && empObj && isHelpDeskNormal(empObj) && isWorkShift(code)) {
        if (!state.homeOfficeCells) state.homeOfficeCells = {};
        state.homeOfficeCells[`${empId}|${dateStr}`] = true;
      } else if (!isWorkShift(code) && state.homeOfficeCells) {
        delete state.homeOfficeCells[`${empId}|${dateStr}`];
      }
    }
    saveState();
  }

  // ==================== GERAÇÃO DE DATAS E SEMANAS DO MÊS ====================

  function getVisibleDays(year, month, fullWeeks) {
    const firstOfMonth = new Date(year, month, 1);
    const lastOfMonth = new Date(year, month + 1, 0);

    let startDate = new Date(firstOfMonth);
    let endDate = new Date(lastOfMonth);

    if (fullWeeks) {
      const startDow = startDate.getDay();
      const diffToMon = startDow === 0 ? -6 : 1 - startDow;
      startDate.setDate(startDate.getDate() + diffToMon);

      const endDow = endDate.getDay();
      const diffToSun = endDow === 0 ? 0 : 7 - endDow;
      endDate.setDate(endDate.getDate() + diffToSun);
    }

    const days = [];
    const cur = new Date(startDate);
    while (cur <= endDate) {
      const iso = toISODate(cur);
      const dow = cur.getDay();
      const isMarkedNormal = Boolean(state.normalDays && state.normalDays[iso]);
      days.push({
        iso,
        dayNum: cur.getDate(),
        month: cur.getMonth(),
        year: cur.getFullYear(),
        dow,
        dowShort: DOW_SHORT[dow],
        dowFull: DOW_FULL[dow],
        isOutMonth: cur.getMonth() !== month,
        isWeekend: (dow === 0 || dow === 6) && !isMarkedNormal,
        isHoliday: Boolean(state.holidays[iso]) && !isMarkedNormal,
        isHomeOfficeDay: Boolean(state.homeOfficeDays && state.homeOfficeDays[iso]),
        isWeekStart: dow === 1,
        isWeekEnd: dow === 0
      });
      cur.setDate(cur.getDate() + 1);
    }
    return days;
  }

  function getWeeksTouchingMonth(year, month) {
    const fullDays = getVisibleDays(year, month, true);
    const weeks = [];
    for (let i = 0; i < fullDays.length; i += 7) {
      const slice = fullDays.slice(i, i + 7);
      if (slice.length === 7) {
        weeks.push({
          index: weeks.length + 1,
          startISO: slice[0].iso,
          endISO: slice[6].iso,
          label: `${formatShortBR(slice[0].iso)} a ${formatShortBR(slice[6].iso)}`,
          days: slice
        });
      }
    }
    return weeks;
  }

  function getMondayOfISO(isoStr) {
    const dt = parseISODate(isoStr);
    const dow = dt.getDay();
    const diff = dow === 0 ? -6 : 1 - dow;
    dt.setDate(dt.getDate() + diff);
    return toISODate(dt);
  }

  function getFullWeekForISO(isoStr) {
    const mon = getMondayOfISO(isoStr);
    const days = [];
    for (let i = 0; i < 7; i++) {
      days.push(addDaysISO(mon, i));
    }

    return {
      startISO: days[0],
      endISO: days[6],
      label: `${formatShortBR(days[0])} a ${formatShortBR(days[6])}`,
      isos: days
    };
  }

  // ==================== MOTOR DE VALIDAÇÃO (11H, 2 FOLGAS & H4 ATÉ 22H) ====================

  function checkPlacementViolations(empId, dateStr, candidateCode) {
    const violations = [];
    if (!candidateCode) return violations;

    const emp = state.employees.find((e) => e.id === empId);
    const empName = emp ? emp.name : "Colaborador";

    if (isWorkShift(candidateCode)) {
      const curShift = getShiftByCode(candidateCode);

      // 1A. Dia Anterior -> Este Dia
      const prevISO = addDaysISO(dateStr, -1);
      const prevCode = getAssignment(empId, prevISO);
      if (isWorkShift(prevCode)) {
        const prevShift = getShiftByCode(prevCode);
        const restMins = calcRestBetweenShifts(prevShift, curShift);
        if (restMins < MIN_REST_MINUTES) {
          violations.push({
            type: "REST_PREV",
            empName,
            day1ISO: prevISO,
            day1Code: prevCode,
            day1End: prevShift.end,
            day2ISO: dateStr,
            day2Code: candidateCode,
            day2Start: curShift.start,
            restMins
          });
        }
      }

      // 1B. Este Dia -> Dia Seguinte
      const nextISO = addDaysISO(dateStr, 1);
      const nextCode = getAssignment(empId, nextISO);
      if (isWorkShift(nextCode)) {
        const nextShift = getShiftByCode(nextCode);
        const restMins = calcRestBetweenShifts(curShift, nextShift);
        if (restMins < MIN_REST_MINUTES) {
          violations.push({
            type: "REST_NEXT",
            empName,
            day1ISO: dateStr,
            day1Code: candidateCode,
            day1End: curShift.end,
            day2ISO: nextISO,
            day2Code: nextCode,
            day2Start: nextShift.start,
            restMins
          });
        }
      }

    }

    return violations;
  }

  /**
   * Verifica se alterar `(empId, dateStr)` para `candidateCode` deixará APENAS 1 pessoa no turno H4
   * em um dia que NÃO seja domingo (Segunda a Sábado). Domingos são isentos.
   */
  function checkLoneH4Condition(empId, dateStr, candidateCode) {
    const h4Shift = getShiftByCode("H4");
    if (!h4Shift) return null;

    const dt = parseISODate(dateStr);
    const dow = dt.getDay();
    // Domingo (dow === 0) é um dia mais tranquilo -> não exibir aviso!
    if (dow === 0) return null;

    let prevH4Count = 0;
    const nextH4Emps = [];

    state.employees.forEach((e) => {
      const prevC = getAssignment(e.id, dateStr);
      if (prevC === "H4") prevH4Count++;

      const nextC = e.id === empId ? candidateCode : prevC;
      if (nextC === "H4") nextH4Emps.push(e);
    });

    if (nextH4Emps.length === 1 && prevH4Count !== 1) {

    return {
        dateISO: dateStr,
        dowFull: DOW_FULL[dow],
        loneEmp: nextH4Emps[0],
        endHour: h4Shift.end,
        wasAdded: candidateCode === "H4"
      };
    }

    return null;
  }

  function auditCurrentMonth() {
    const visibleDays = getVisibleDays(state.currentYear, state.currentMonth, state.fullWeeks);
    const weeks = getWeeksTouchingMonth(state.currentYear, state.currentMonth);

    const restConflicts = [];
    const restConflictCells = new Set();

    const missingOffWarnings = [];
    const missingOffCells = new Set();

    const loneH4Warnings = [];
    const loneH4Dates = new Set();

    const empSummary = {};

    state.employees.forEach((emp) => {
      empSummary[emp.id] = { workDays: 0, offDays: 0, restErrors: 0, offWarnings: 0 };

      visibleDays.forEach((d, idx) => {
        const code = getAssignment(emp.id, d.iso);
        if (!d.isOutMonth) {
          if (isWorkShift(code)) empSummary[emp.id].workDays++;
          if (isWeeklyOffCode(code)) empSummary[emp.id].offDays++;
        }

        if (!isHelpDeskNormal(emp)) {
          // 11h rest check only for HelpDesk normal
        } else {
          if (idx === 0) {
            const prevISO = addDaysISO(d.iso, -1);
            const prevCode = getAssignment(emp.id, prevISO);
            if (isWorkShift(prevCode) && isWorkShift(code)) {
              const sPrev = getShiftByCode(prevCode);
              const sCur = getShiftByCode(code);
              const rest = calcRestBetweenShifts(sPrev, sCur);
              if (rest < MIN_REST_MINUTES) {
                restConflicts.push({
                  empId: emp.id,
                  empName: emp.name,
                  day1ISO: prevISO,
                  day2ISO: d.iso,
                  code1: prevCode,
                  code2: code,
                  end1: sPrev.end,
                  start2: sCur.start,
                  restMins: rest
                });
                restConflictCells.add(`${emp.id}|${d.iso}`);
                empSummary[emp.id].restErrors++;
              }
            }
          }

          const nextISO = addDaysISO(d.iso, 1);
          const nextCode = getAssignment(emp.id, nextISO);
          if (isWorkShift(code) && isWorkShift(nextCode)) {
            const sCur = getShiftByCode(code);
            const sNext = getShiftByCode(nextCode);
            const rest = calcRestBetweenShifts(sCur, sNext);
            if (rest < MIN_REST_MINUTES) {
              restConflicts.push({
                empId: emp.id,
                empName: emp.name,
                day1ISO: d.iso,
                day2ISO: nextISO,
                code1: code,
                code2: nextCode,
                end1: sCur.end,
                start2: sNext.start,
                restMins: rest
              });
              restConflictCells.add(`${emp.id}|${d.iso}`);
              restConflictCells.add(`${emp.id}|${nextISO}`);
              empSummary[emp.id].restErrors++;
            }
          }
        }
      });

      if (!requiresTwoWeeklyOffs(emp)) return;

      weeks.forEach((wk) => {
        let offCount = 0;
        let workCount = 0;
        let emptyCount = 0;

        wk.days.forEach((d) => {
          const code = getAssignment(emp.id, d.iso);
          if (isWeeklyOffCode(code)) offCount++;
          else if (isWorkShift(code)) workCount++;
          else emptyCount++;
        });

        if (offCount < REQUIRED_WEEKLY_OFFS) {
          const missing = REQUIRED_WEEKLY_OFFS - offCount;
          missingOffWarnings.push({
            empId: emp.id,
            empName: emp.name,
            weekIndex: wk.index,
            weekLabel: wk.label,
            offCount,
            missing,
            workCount,
            emptyCount,
            startISO: wk.startISO,
            dayISOs: wk.days.map((x) => x.iso)
          });
          empSummary[emp.id].offWarnings++;
          wk.days.forEach((d) => {
            missingOffCells.add(`${emp.id}|${d.iso}`);
          });
        }
      });
    });

    // Checar dias (Segunda a Sábado — exceto Domingo!) com somente 1 pessoa em H4 até às 22h
    const h4Shift = getShiftByCode("H4");
    if (h4Shift) {
      visibleDays.forEach((d) => {
        if (d.dow === 0) return; // Domingo é tranquilo — isento!
        const h4Workers = state.employees.filter((emp) => isHelpDeskNormal(emp) && getAssignment(emp.id, d.iso) === "H4");
        if (h4Workers.length === 1) {
          loneH4Dates.add(d.iso);
          loneH4Warnings.push({
            dateISO: d.iso,
            dowFull: d.dowFull,
            empId: h4Workers[0].id,
            empName: h4Workers[0].name,
            endHour: h4Shift.end
          });
        }
      });
    }


    return {
      visibleDays,
      weeks,
      restConflicts,
      restConflictCells,
      missingOffWarnings,
      missingOffCells,
      loneH4Warnings,
      loneH4Dates,
      empSummary
    };
  }

  // ==================== TENTATIVA DE ATRIBUIÇÃO COM AVISOS IMEDIATOS ====================

  function attemptAssignCell(empId, dateStr, newCode) {
    const currentCode = getAssignment(empId, dateStr);
    if (currentCode === newCode) return;

    pushUndoSnapshot();
    setAssignmentRaw(empId, dateStr, newCode);
    renderAll();
  }

  function openViolationModal(violations, empId, dateStr, attemptedCode) {
    const modal = document.getElementById("violationModal");
    const titleEl = document.getElementById("violationModalTitle");
    const bodyEl = document.getElementById("violationModalBody");

    const emp = state.employees.find((e) => e.id === empId);
    const compatibleShifts = state.shifts.filter((s) => {
      const v = checkPlacementViolations(empId, dateStr, s.code);
      return v.length === 0;
    });

    let html = "";
    const hasRest = violations.some((v) => v.type === "REST_PREV" || v.type === "REST_NEXT");

    if (hasRest) {
      titleEl.innerHTML = `${icon("octagon-alert", 19)} Aviso: Descanso Mínimo de 11 Horas Violado`;
    } else {
      titleEl.innerHTML = `${icon("alert-triangle", 19)} Aviso: Regra de 2 Folgas Semanais`;
    }

    violations.forEach((v) => {
      if (v.type === "REST_PREV" || v.type === "REST_NEXT") {
        const deficit = MIN_REST_MINUTES - v.restMins;
        html += `
          <div class="alert-detail-box">
            <div style="font-weight:800; color:#FCA5A5; margin-bottom:6px; display:flex; align-items:center; gap:6px;">
              ${icon("clock", 15)} Conflito de Interjornada (${escapeHtml(v.empName)})
            </div>
            <p style="margin-bottom:6px;">
              &bull; Dia <strong>${formatShortBR(v.day1ISO)}</strong>: Turno <strong>${escapeHtml(v.day1Code)}</strong> (saída às <strong>${v.day1End}</strong>)<br/>
              &bull; Dia <strong>${formatShortBR(v.day2ISO)}</strong>: Turno <strong>${escapeHtml(v.day2Code)}</strong> (entrada às <strong>${v.day2Start}</strong>)
            </p>
            <p style="font-weight:700; color:#FECACA;">
              Tempo de descanso entre turnos: apenas <u>${formatMinutesToDuration(v.restMins)}</u>
              (mínimo obrigatório: 11h00min — faltam ${formatMinutesToDuration(deficit)}).
            </p>
          </div>
        `;
      } else if (v.type === "MAX_WORK_WEEK") {
        html += `
          <div class="alert-detail-box warn-box">
            <div style="font-weight:800; color:#FCD34D; margin-bottom:6px; display:flex; align-items:center; gap:6px;">
              ${icon("alert-triangle", 15)} Limite Semanal Atingido (${escapeHtml(v.empName)})
            </div>
            <p>
              Na semana de <strong>${v.weekLabel}</strong> (Seg–Dom), colocar este turno resultará em
              <strong>${v.workDaysInWeek} dias trabalhados</strong>, deixando menos que as
              <strong>2 folgas semanais obrigatórias</strong> (R, DO ou RF).
            </p>
          </div>
        `;
      }
    });

    if (emp) {
      const validList =
        compatibleShifts.length > 0
          ? compatibleShifts.map((s) => `<strong>${escapeHtml(s.code)}</strong> (${s.start}–${s.end})`).join(", ")
          : "Nenhum turno de trabalho (apenas Folgas)";
      html += `
        <div style="margin-top:10px; font-size:0.83rem; color:var(--text-secondary);">
          <strong style="color:#FFF;">Opções permitidas para ${formatShortBR(dateStr)}:</strong> ${validList} ou Folga (<strong>R</strong>, <strong>DO</strong>, <strong>RF</strong>).
        </div>
      `;
    }

    bodyEl.innerHTML = html;
    pendingForceAction = function () {
      setAssignmentRaw(empId, dateStr, attemptedCode);
      renderAll();
      showToast(`Turno ${attemptedCode} inserido com alerta de conflito em ${formatShortBR(dateStr)}.`);
    };

    modal.classList.remove("hidden");
  }

  function openLoneH4Modal(info, empId, dateStr, attemptedCode) {
    const modal = document.getElementById("loneH4Modal");
    const titleEl = document.getElementById("loneH4ModalTitle");
    const bodyEl = document.getElementById("loneH4ModalBody");

    titleEl.innerHTML = `${icon("alert-triangle", 19)} Atenção: Somente 1 Pessoa até às ${info.endHour} (H4)`;

    bodyEl.innerHTML = `
      <div class="alert-detail-box warn-box">
        <div style="font-weight:800; color:#FCD34D; margin-bottom:6px; display:flex; align-items:center; gap:6px;">
          ${icon("users", 16)} Dia ${formatShortBR(info.dateISO)} (${info.dowFull})
        </div>
        <p style="margin-bottom:8px;">
          Com esta alteração, há <strong>somente uma pessoa (${escapeHtml(info.loneEmp.name)})</strong> escalada no turno <strong>H4</strong> até às <strong>${info.endHour}</strong> neste dia.
        </p>
        <p style="color:#FDE68A;">
          Deixar apenas uma pessoa sozinha até às ${info.endHour} é ruim, pois há muito fluxo de clientes para um único atendente dar conta (exceto aos domingos).
        </p>
      </div>
      <p style="font-weight:700; color:#FFFFFF; margin-top:8px;">
        Tem certeza que deseja continuar com apenas 1 pessoa no H4 neste dia?
      </p>
    `;

    pendingLoneH4Action = function () {
      setAssignmentRaw(empId, dateStr, attemptedCode);
      renderAll();
      showToast(`Turno atualizado em ${formatShortBR(dateStr)} (lembrete: apenas 1 pessoa em H4 até ${info.endHour}).`);
    };

    modal.classList.remove("hidden");
  }

  // ==================== RENDERIZAÇÃO DA INTERFACE ====================

  function getCellColorClass(code) {
    if (!code) return "cell-empty";
    if (code === "H1" || code === "H2" || code === "H3" || code === "H4") {
      return `cell-${code}`;
    }
    if (code === "R" || code === "DO" || code === "RF" || code === "FE" || code === "FBH") {
      return `cell-${code}`;
    }
    return "cell-H-custom";
  }

  function renderAll() {
    closeCellPopover();
    closeDayPopover();
    const audit = auditCurrentMonth();
    renderHeaderControls();
    renderBottomPanelsVisibility();
    renderValidationBanner(audit);
    renderBrushToolbar();
    renderScheduleMatrix(audit);
    renderShiftsConfigTable();
    renderCompatibilityMatrix();
  }

  function renderHeaderControls() {
    const printHeaderEl = document.getElementById("printOnlyHeader");
    if (printHeaderEl) {
      printHeaderEl.textContent = `ESCALA SUCESSO DO CLIENTE - ${MONTH_NAMES[state.currentMonth]} ${state.currentYear}`;
    }

    const selMonth = document.getElementById("selectMonth");
    const selYear = document.getElementById("selectYear");
    selMonth.value = String(state.currentMonth);

    if (selYear.options.length === 0) {
      for (let y = 2025; y <= 2030; y++) {
        const opt = document.createElement("option");
        opt.value = String(y);
        opt.textContent = String(y);
        selYear.appendChild(opt);
      }
    }
    selYear.value = String(state.currentYear);

    document.getElementById("chkFullWeeks").checked = state.fullWeeks;
    document.getElementById("chkShowCoverage").checked = state.showCoverage;
  }

  function renderBottomPanelsVisibility() {
    const bottomGrid = document.getElementById("bottomGridSection");
    const collapsedBar = document.getElementById("collapsedBottomBar");
    const focusBtnText = document.getElementById("focusModeBtnText");
    const focusBtnIcon = document.getElementById("focusModeBtnIcon");
    const focusBtn = document.getElementById("btnToggleFocusMode");

    const shiftsCard = document.getElementById("panelShiftsCard");
    const rulesCard = document.getElementById("panelRulesCard");
    const btnMinShifts = document.getElementById("btnMinShiftsPanel");
    const btnMinRules = document.getElementById("btnMinRulesPanel");

    if (state.focusScheduleOnly) {
      bottomGrid.classList.add("both-hidden");
      collapsedBar.style.display = "none";
      focusBtnIcon.innerHTML = icon("maximize-2", 15);
      focusBtnText.textContent = "Mostrar Abas (Horários & Regras)";
      focusBtn.classList.remove("btn-dark");
      focusBtn.classList.add("btn-orange-outline");
      return;
    }

    bottomGrid.classList.remove("both-hidden");
    collapsedBar.style.display = "none";
    focusBtnIcon.innerHTML = icon("minimize-2", 15);
    focusBtnText.textContent = "Minimizar Abas";
    focusBtn.classList.add("btn-dark");
    focusBtn.classList.remove("btn-orange-outline");

    shiftsCard.classList.toggle("minimized", Boolean(state.minShiftsPanel));
    rulesCard.classList.toggle("minimized", Boolean(state.minRulesPanel));

    btnMinShifts.innerHTML = state.minShiftsPanel
      ? `${icon("plus", 13)} Expandir`
      : `${icon("minus", 13)} Minimizar`;
    btnMinRules.innerHTML = state.minRulesPanel
      ? `${icon("plus", 13)} Expandir`
      : `${icon("minus", 13)} Minimizar`;
  }

  function renderValidationBanner(audit) {
    const strip = document.querySelector(".validation-strip");
    const bar = document.getElementById("validationSummaryBar");
    const content = document.getElementById("validationSummaryContent");
    const drawer = document.getElementById("warningsDrawer");
    const grid = document.getElementById("warningsGrid");
    const btnToggle = document.getElementById("btnToggleWarnings");

    if (!hasValidated) {
      strip.style.display = "none";
      return;
    }
    strip.style.display = "";

    const restCount = audit.restConflicts.length;
    const offCount = audit.missingOffWarnings.length;
    const h4Count = audit.loneH4Warnings.length;
    const totalIssues = restCount + offCount + h4Count;

    bar.classList.remove("has-errors", "has-warnings", "all-ok");

    if (restCount > 0) {
      bar.classList.add("has-errors");
    } else if (offCount > 0 || h4Count > 0) {
      bar.classList.add("has-warnings");
    } else {
      bar.classList.add("all-ok");
    }

    let pillsHtml = "";
    if (totalIssues === 0) {
      pillsHtml = `
        <span class="status-pill pill-ok">${icon("check-circle", 15)} Escala 100% Validada</span>
        <span class="validation-headline">
          Todos os colaboradores respeitam <strong>11h de descanso</strong> e possuem <strong>2 folgas semanais</strong>!
        </span>
      `;
      btnToggle.style.display = "none";
      drawer.classList.add("hidden");
    } else {
      btnToggle.style.display = "inline-flex";
      btnToggle.textContent = warningsExpanded
        ? `Ocultar Avisos (${totalIssues})`
        : `Ver Detalhes dos Avisos (${totalIssues})`;

      if (restCount > 0) {
        pillsHtml += `<span class="status-pill pill-error">${icon("octagon-alert", 14)} ${restCount} Conflito(s) de 11h</span>`;
      }
      if (offCount > 0) {
        pillsHtml += `<span class="status-pill pill-warning">${icon("alert-triangle", 14)} ${offCount} Semana(s) sem 2 Folgas</span>`;
      }
      if (h4Count > 0) {
        pillsHtml += `<span class="status-pill pill-warning">${icon("users", 14)} ${h4Count} Dia(s) com 1 só H4 até 22h</span>`;
      }
      pillsHtml += `
        <span class="validation-headline">
          Verifique os avisos pendentes de <strong>${MONTH_NAMES[state.currentMonth]} ${state.currentYear}</strong>.
        </span>
      `;

      let cardsHtml = "";
      audit.restConflicts.forEach((rc) => {
        cardsHtml += `
          <div class="warning-card-item type-rest" data-jump-emp="${rc.empId}" data-jump-date="${rc.day2ISO}">
            <div>
              <div class="warning-card-title" style="display:flex; align-items:center; gap:6px;">
                ${icon("octagon-alert", 14)} ${escapeHtml(rc.empName)} — Descanso de apenas ${formatMinutesToDuration(rc.restMins)}
              </div>
              <div class="warning-card-desc">
                Dia ${formatShortBR(rc.day1ISO)} (<strong>${escapeHtml(rc.code1)}</strong> sai ${rc.end1}) &rarr;
                Dia ${formatShortBR(rc.day2ISO)} (<strong>${escapeHtml(rc.code2)}</strong> entra ${rc.start2}). Mínimo: 11h.
              </div>
            </div>
            <span class="warning-jump-tag" style="display:inline-flex; align-items:center; gap:4px;">Ir ${icon("arrow-right", 12)}</span>
          </div>
        `;
      });

      audit.missingOffWarnings.forEach((mw) => {
        cardsHtml += `
          <div class="warning-card-item type-off" data-jump-emp="${mw.empId}" data-jump-date="${mw.startISO}">
            <div>
              <div class="warning-card-title" style="display:flex; align-items:center; gap:6px;">
                ${icon("alert-triangle", 14)} ${escapeHtml(mw.empName)} — Semana ${mw.weekLabel}
              </div>
              <div class="warning-card-desc">
                Possui <strong>${mw.offCount}/2 folgas</strong> registradas nesta semana (falta adicionar ${mw.missing} folga${mw.missing > 1 ? "s" : ""}: R).
              </div>
            </div>
            <span class="warning-jump-tag" style="display:inline-flex; align-items:center; gap:4px;">Semana ${icon("arrow-right", 12)}</span>
          </div>
        `;
      });

      audit.loneH4Warnings.forEach((lw) => {
        cardsHtml += `
          <div class="warning-card-item type-h4" data-jump-emp="${lw.empId}" data-jump-date="${lw.dateISO}">
            <div>
              <div class="warning-card-title" style="display:flex; align-items:center; gap:6px;">
                ${icon("users", 14)} Dia ${formatShortBR(lw.dateISO)} (${lw.dowFull}) — Só 1 H4 até ${lw.endHour}
              </div>
              <div class="warning-card-desc">
                Somente <strong>${escapeHtml(lw.empName)}</strong> está escalado até às ${lw.endHour} neste dia de semana/sábado.
              </div>
            </div>
            <span class="warning-jump-tag" style="display:inline-flex; align-items:center; gap:4px;">Ver dia ${icon("arrow-right", 12)}</span>
          </div>
        `;
      });

      grid.innerHTML = cardsHtml;
      if (warningsExpanded) {
        drawer.classList.remove("hidden");
      } else {
        drawer.classList.add("hidden");
      }

      grid.querySelectorAll(".warning-card-item").forEach((card) => {
        card.addEventListener("click", () => {
          const empId = card.getAttribute("data-jump-emp");
          const dateISO = card.getAttribute("data-jump-date");
          highlightCellInGrid(empId, dateISO);
        });
      });
    }

    content.innerHTML = pillsHtml;
  }

  function renderBrushToolbar() {
    const container = document.getElementById("brushToolbar");
    let html = `<span class="toolbar-label">Modo de Edição:</span>`;

    html += `
      <button type="button" class="brush-btn ${state.activeBrush === "MENU" ? "active" : ""}" data-brush="MENU" title="Ao clicar em um dia, abre menu mostrando horários, Home Office e avisos">
        ${icon("mouse-pointer-click", 14)} Menu ao Clicar
      </button>
    `;

    state.shifts.forEach((s) => {
      const dotColor =
        s.code === "H1" ? "#F59E0B" :
        s.code === "H2" ? "#3B82F6" :
        s.code === "H3" ? "#8B5CF6" :
        s.code === "H4" ? "#F97316" : "#0EA5E9";
      html += `
        <button type="button" class="brush-btn ${state.activeBrush === s.code ? "active" : ""}" data-brush="${escapeHtml(s.code)}" title="Pincel rápido ${s.code} (${s.start} às ${s.end})">
          <span class="brush-dot" style="background:${dotColor}"></span>
          ${escapeHtml(s.code)}
          <span class="brush-time-hint">${s.start}-${s.end}</span>
        </button>
      `;
    });

    OFF_TYPES.forEach((o) => {
      const dotColor = o.code === "FE" ? "#06B6D4" : "#22C55E";
      html += `
        <button type="button" class="brush-btn ${state.activeBrush === o.code ? "active" : ""}" data-brush="${o.code}" title="Pincel rápido: ${o.label}">
          <span class="brush-dot" style="background:${dotColor}"></span>
          ${o.code}
        </button>
      `;
    });

    // Pincel rápido de Home Office (Casinha)
    html += `
      <button type="button" class="brush-btn ${state.activeBrush === "HOMEOFFICE" ? "active" : ""}" data-brush="HOMEOFFICE" title="Adicionar ou remover ícone de casinha (Home Office) ao clicar no dia">
        ${icon("home", 14)} Home Office
      </button>
    `;

    html += `
      <button type="button" class="brush-btn ${state.activeBrush === "CLEAR" ? "active" : ""}" data-brush="CLEAR" title="Limpar célula ao clicar">
        ${icon("eraser", 14)} Limpar
      </button>
    `;

    container.innerHTML = html;

    container.querySelectorAll(".brush-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeBrush = btn.getAttribute("data-brush");
        saveState();
        renderBrushToolbar();
      });
    });
  }

  function renderScheduleMatrix(audit) {
    const thead = document.getElementById("scheduleThead");
    const tbody = document.getElementById("scheduleTbody");
    const tfoot = document.getElementById("scheduleTfoot");
    const days = audit.visibleDays;

    let trMonth = `
      <tr class="header-row-month">
        <th class="col-emp" style="background:#0D1017; color:#FFF;">MÊS</th>
        <th class="col-role month-banner-cell">${MONTH_NAMES[state.currentMonth]} ${state.currentYear}</th>
    `;

    let trDow = `
      <tr class="header-row-dow">
        <th class="col-emp" style="background:#171C28; color:#EAEEF6;">Agentes de atendimento</th>
        <th class="col-role" style="background:#171C28; color:#9BA6BC;">seção</th>
    `;

    days.forEach((d) => {
      const classes = [
        "day-num-th",
        d.isWeekend ? "is-weekend" : "",
        d.isHoliday ? "is-holiday" : "",
        d.isOutMonth ? "is-out-month" : "",
        d.isWeekStart ? "week-start" : "",
        d.isWeekEnd ? "week-end" : ""
      ].filter(Boolean).join(" ");

      const dowClasses = [
        "day-dow-th",
        d.isWeekend ? "is-weekend" : "",
        d.isHoliday ? "is-holiday" : "",
        d.isOutMonth ? "is-out-month" : "",
        d.isWeekStart ? "week-start" : "",
        d.isWeekEnd ? "week-end" : ""
      ].filter(Boolean).join(" ");

      const outLabel = d.isOutMonth ? `<span class="out-month-badge">${pad2(d.dayNum)}/${pad2(d.month + 1)}</span>` : `<span>${d.dayNum}</span>`;
      const homeDayBadge = d.isHomeOfficeDay
        ? `<span class="day-home-badge" title="Dia em Home Office">${icon("home", 12)}</span>`
        : "";

      trMonth += `
        <th class="${classes}" data-header-date="${d.iso}" title="Clique para opções de Feriado ou Home Office em ${formatShortBR(d.iso)} (${d.dowFull})">
          <div class="day-header-wrap">
            ${outLabel}
            ${homeDayBadge ? `<div class="day-header-badges">${homeDayBadge}</div>` : ""}
          </div>
        </th>
      `;

      trDow += `
        <th class="${dowClasses}">${d.dowShort}</th>
      `;
    });

    trMonth += `
        <th class="col-summary" rowspan="2" style="background:#0D1017; color:#FFF; border-left:2px solid var(--cst-orange);">
          Resumo Mês<br/><span style="font-size:0.66rem; font-weight:500; color:#9BA6BC;">Turnos / Folgas</span>
        </th>
        <th class="col-summary" rowspan="2" style="background:#0D1017; color:#FFF;">
          Validação<br/><span style="font-size:0.66rem; font-weight:500; color:#9BA6BC;">11h &amp; 2 Folgas</span>
        </th>
      </tr>
    `;
    trDow += `</tr>`;
    thead.innerHTML = trMonth + trDow;

    let hoveredHeaderDate = null;
    thead.querySelectorAll("[data-header-date]").forEach((th) => {
      th.addEventListener("mouseenter", () => {
        hoveredHeaderDate = th.getAttribute("data-header-date");
      });
      th.addEventListener("mouseleave", () => {
        if (hoveredHeaderDate === th.getAttribute("data-header-date")) {
          hoveredHeaderDate = null;
        }
      });
      th.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const iso = th.getAttribute("data-header-date");
        openDayHeaderPopover(iso, th);
      });
    });

    let tbodyHtml = "";
    let lastSection = "";
    const SECTION_LABELS = Object.assign({
      HELPDESK: "HelpDesk",
      PJ: "HelpDesk PJ",
      ESTAGIO: "Estágio",
      CS: "Sucesso do Cliente"
    }, state.sectionLabels || {}, state.customSections || {});

    state.employees.forEach((emp) => {
      const sec = emp.section || (emp.isPJ ? "PJ" : "HELPDESK");
      if (sec !== lastSection) {
        lastSection = sec;
        tbodyHtml += `
          <tr class="pj-separator-row" data-drop-section="${sec}">
            <td colspan="${days.length + 4}">${SECTION_LABELS[sec] || sec}</td>
          </tr>
        `;
      }

      const sum = audit.empSummary[emp.id] || { workDays: 0, offDays: 0, restErrors: 0, offWarnings: 0 };

      let statusBadge = `<span class="emp-status-badge emp-status-ok">${icon("check", 12)} Regular</span>`;
      if (!requiresTwoWeeklyOffs(emp)) {
        statusBadge = `<span class="emp-status-badge emp-status-pj">${SECTION_LABELS[sec] || "Estágio"}</span>`;
      } else if (sum.restErrors > 0) {
        statusBadge = `<span class="emp-status-badge emp-status-err" title="${sum.restErrors} conflito(s) de 11h">${icon("octagon-alert", 12)} ${sum.restErrors} Conflito 11h</span>`;
      } else if (sum.offWarnings > 0) {
        statusBadge = `<span class="emp-status-badge emp-status-warn" title="${sum.offWarnings} semana(s) sem 2 folgas">${icon("alert-triangle", 12)} Falta Folga (${sum.offWarnings})</span>`;
      }

      const allowGroup = ["Suporte Técnico", "Folguista", "Retenção"].includes(emp.role);
      const groupClass = !allowGroup ? "" : emp.group === "1" ? "group-1" : emp.group === "2" ? "group-2" : "";
      const isReadOnly = document.body.classList.contains("read-only-mode");
      const cycleAttr = (!allowGroup || isReadOnly) ? "" : `data-cycle-group="${emp.id}" title="Clique para alternar Grupo 1 (Amarelo) / Grupo 2 (Roxo) / Sem Grupo"`;

      tbodyHtml += `
        <tr class="emp-row ${groupClass}" data-emp-row="${emp.id}" data-drop-section="${sec}">
          <td class="col-emp" draggable="${isReadOnly ? "false" : "true"}" data-drag-emp="${emp.id}" ${cycleAttr}>
            <div class="emp-cell-inner">
              <span class="emp-name-text" title="${escapeHtml(emp.name)}">${escapeHtml(emp.name)}</span>
              ${isReadOnly ? "" : `
              <div class="emp-row-actions no-print">
                <button type="button" class="icon-mini-btn" data-edit-emp="${emp.id}" title="Editar colaborador">${icon("pencil", 13)}</button>
                <button type="button" class="icon-mini-btn" data-del-emp="${emp.id}" title="Remover colaborador">${icon("trash-2", 13)}</button>
              </div>
              `}
            </div>
          </td>
          <td class="col-role" ${cycleAttr}>${escapeHtml(emp.role)}</td>
      `;

      days.forEach((d) => {
        const code = getAssignment(emp.id, d.iso);
        const key = `${emp.id}|${d.iso}`;
        const hasRestErr = audit.restConflictCells.has(key);
        const hasMissingOff = hasValidated && audit.missingOffCells.has(key);
        const hasHome = isCellHomeOffice(emp.id, d.iso);
        const rawNote = state.cellNotes && state.cellNotes[key];
        const noteText = typeof rawNote === "string" ? rawNote : (rawNote && rawNote.text) || "";
        const curUname = sessionStorage.getItem("cst_escala_auth_user") || "";
        let canSeeNote = Boolean(noteText);
        if (canSeeNote && rawNote && typeof rawNote === "object" && Array.isArray(rawNote.viewers)) {
          const usersArr = JSON.parse(localStorage.getItem("cst_escala_users_v1") || "[]");
          const curU = usersArr.find((x) => x.username === curUname);
          const isG = Boolean(curU && curU.isAdmin);
          canSeeNote = isG || rawNote.viewers.includes(curUname);
        }
        const cellNote = canSeeNote ? noteText : "";
        const isSelected = selectedCell && selectedCell.empId === emp.id && selectedCell.dateStr === d.iso;

        const cellClasses = [
          "shift-cell",
          getCellColorClass(code),
          isWorkShift(code) ? "is-work-shift" : "",
          !code && (d.isWeekend || d.isHoliday) ? "is-weekend-col" : "",
          d.isOutMonth ? "out-month-cell" : "",
          d.isWeekStart ? "week-start" : "",
          d.isWeekEnd ? "week-end" : "",
          hasRestErr ? "conflict-rest" : "",
          hasMissingOff ? "week-missing-off" : "",
          cellNote ? "has-cell-note" : "",
          isSelected ? "selected-cell" : ""
        ].filter(Boolean).join(" ");

        let tooltip = `${emp.name} — ${formatShortBR(d.iso)} (${d.dowFull})`;
        if (isWorkShift(code)) {
          const sh = getShiftByCode(code);
          tooltip += `: ${code} (${sh.start} às ${sh.end})`;
        } else if (code) {
          const of = getOffByCode(code);
          tooltip += `: ${code} (${of ? of.label : ""})`;
        } else {
          tooltip += ": Sem horário definido";
        }
        if (hasHome) tooltip += " [Home Office]";
        if (cellNote) tooltip += ` | OBSERVAÇÃO: ${cellNote}`;
        if (hasRestErr) tooltip += " | CONFLITO: Menos de 11h de descanso!";
        if (hasMissingOff) tooltip += " | AVISO: Semana com menos de 2 folgas!";

        let innerContent = escapeHtml(code);
        if (hasHome || cellNote) {
          const homeSvg = hasHome ? `<span class="cell-home-icon">${icon("home", 11)}</span>` : "";
          const noteSvg = cellNote ? `<span class="cell-note-icon">${icon("octagon-alert", 11)}</span>` : "";
          innerContent = `<span class="cell-content-wrap"><span>${escapeHtml(code)}</span>${homeSvg}${noteSvg}</span>`;
        }

        tbodyHtml += `
          <td class="${cellClasses}"
              data-cell-emp="${emp.id}"
              data-cell-date="${d.iso}"
              title="${escapeHtml(tooltip)}">${innerContent}</td>
        `;
      });

      tbodyHtml += `
          <td class="col-summary" style="border-left:2px solid #353F56;">
            <strong style="color:#EAEEF6;">${sum.workDays}</strong> trab &bull; <strong style="color:#86EFAC;">${sum.offDays}</strong> folgas
          </td>
          <td class="col-summary">
            ${statusBadge}
          </td>
        </tr>
      `;
    });

    tbody.innerHTML = tbodyHtml;

    let dragState = null;
    let suppressNextClick = false;

    const updateDragPreview = () => {
      tbody.querySelectorAll(".drag-preview").forEach((el) => el.classList.remove("drag-preview"));
      if (!dragState || !dragState.active) return;
      const minD = dragState.startDate <= dragState.endDate ? dragState.startDate : dragState.endDate;
      const maxD = dragState.startDate <= dragState.endDate ? dragState.endDate : dragState.startDate;
      tbody.querySelectorAll(`.shift-cell[data-cell-emp="${dragState.empId}"]`).forEach((cell) => {
        const dt = cell.getAttribute("data-cell-date");
        if (dt >= minD && dt <= maxD) {
          cell.classList.add("drag-preview");
        }
      });
    };

    const finishDrag = () => {
      if (!dragState || !dragState.active) return;
      const { empId, startDate, endDate, moved } = dragState;
      dragState = null;
      tbody.querySelectorAll(".drag-preview").forEach((el) => el.classList.remove("drag-preview"));

      if (!moved || startDate === endDate) return;
      suppressNextClick = true;
      setTimeout(() => { suppressNextClick = false; }, 50);

      const minD = startDate <= endDate ? startDate : endDate;
      const maxD = startDate <= endDate ? endDate : startDate;
      const rangeDates = days.map((d) => d.iso).filter((iso) => iso >= minD && iso <= maxD);

      const brushToApply =
        state.activeBrush === "MENU" ? getAssignment(empId, startDate) : state.activeBrush;

      if (!brushToApply) return;

      pushUndoSnapshot();
      if (brushToApply === "HOMEOFFICE") {
        const targetVal = !isCellHomeOffice(empId, startDate);
        rangeDates.forEach((iso) => setCellHomeOffice(empId, iso, targetVal));
        renderAll();
        showToast(`Home Office ${targetVal ? "marcado" : "removido"} de ${formatShortBR(minD)} até ${formatShortBR(maxD)}.`);
      } else if (brushToApply === "CLEAR") {
        rangeDates.forEach((iso) => setAssignmentRaw(empId, iso, ""));
        renderAll();
        showToast(`Dias limpos de ${formatShortBR(minD)} até ${formatShortBR(maxD)}.`);
      } else {
        rangeDates.forEach((iso) => setAssignmentRaw(empId, iso, brushToApply));
        renderAll();
        showToast(`Aplicado ${brushToApply} de ${formatShortBR(minD)} até ${formatShortBR(maxD)} (${rangeDates.length} dias).`);
      }
    };

    window.addEventListener("mouseup", finishDrag);
    window.addEventListener("pointerup", finishDrag);

    tbody.querySelectorAll(".shift-cell").forEach((td) => {
      td.addEventListener("mousedown", (ev) => {
        if (ev.button !== 0) return;
        const empId = td.getAttribute("data-cell-emp");
        const dateStr = td.getAttribute("data-cell-date");
        if (state.activeBrush === "MENU" && !getAssignment(empId, dateStr)) return;
        ev.preventDefault();
        dragState = {
          active: true,
          empId,
          startDate: dateStr,
          endDate: dateStr,
          moved: false
        };
        updateDragPreview();
      });

      td.addEventListener("mousedown", (ev) => {
        if (ev.button === 0 && heldShiftKey && !document.body.classList.contains("read-only-mode")) {
          ev.preventDefault();
          isPaintingMouse = true;
          const sh = getShiftByCode("H" + heldShiftKey);
          if (sh) {
            attemptAssignCell(td.getAttribute("data-cell-emp"), td.getAttribute("data-cell-date"), sh.code);
          }
          return;
        }
      });

      td.addEventListener("mouseenter", () => {
        const empId = td.getAttribute("data-cell-emp");
        const dateStr = td.getAttribute("data-cell-date");
        hoveredCell = { empId, dateStr };
        if (isPaintingMouse && heldShiftKey && !document.body.classList.contains("read-only-mode")) {
          const sh = getShiftByCode("H" + heldShiftKey);
          if (sh) attemptAssignCell(empId, dateStr, sh.code);
          return;
        }
        if (!dragState || !dragState.active) return;
        if (empId !== dragState.empId) return;
        if (dateStr !== dragState.endDate) {
          dragState.endDate = dateStr;
          dragState.moved = true;
          updateDragPreview();
        }
      });

      td.addEventListener("mouseleave", () => {
        if (hoveredCell && hoveredCell.empId === td.getAttribute("data-cell-emp") && hoveredCell.dateStr === td.getAttribute("data-cell-date")) {
          hoveredCell = null;
        }
      });

      td.addEventListener("contextmenu", (ev) => {
        if (document.body.classList.contains("read-only-mode")) return;
        ev.preventDefault();
        ev.stopPropagation();
        const empId = td.getAttribute("data-cell-emp");
        const dateStr = td.getAttribute("data-cell-date");
        const key = `${empId}|${dateStr}`;
        const menu = document.getElementById("cellContextMenu");
        if (!menu.classList.contains("hidden") && menu.getAttribute("data-ctx-emp") === empId && menu.getAttribute("data-ctx-date") === dateStr) {
          menu.classList.add("hidden");
          return;
        }
        const hasNote = Boolean(state.cellNotes && state.cellNotes[key]);
        document.getElementById("btnContextAddNoteText").textContent = hasNote ? "Editar nota" : "Adicionar uma nota";
        menu.setAttribute("data-ctx-emp", empId);
        menu.setAttribute("data-ctx-date", dateStr);
        menu.style.left = `${Math.min(ev.clientX, window.innerWidth - 205)}px`;
        menu.style.top = `${Math.min(ev.clientY, window.innerHeight - 60)}px`;
        menu.classList.remove("hidden");
      });

      td.addEventListener("click", (ev) => {
        if (document.body.classList.contains("read-only-mode")) {
          const empId = td.getAttribute("data-cell-emp");
          const dateStr = td.getAttribute("data-cell-date");
          const key = `${empId}|${dateStr}`;
          const rawNote = state.cellNotes && state.cellNotes[key];
          const noteTxt = typeof rawNote === "string" ? rawNote : (rawNote && rawNote.text) || "";
          if (!noteTxt) return;
          if (rawNote && typeof rawNote === "object" && Array.isArray(rawNote.viewers)) {
            const curUname = sessionStorage.getItem("cst_escala_auth_user") || "";
            if (!rawNote.viewers.includes(curUname)) return;
          }
          document.getElementById("cellNoteViewersGroup").style.display = "none";
          const emp = state.employees.find((e) => e.id === empId);
          document.getElementById("cellNoteKey").value = key;
          document.getElementById("cellNoteModalTitle").textContent = `Observação — ${emp ? emp.name : ""} (${formatShortBR(dateStr)})`;
          const inp = document.getElementById("cellNoteInput");
          inp.value = noteTxt;
          inp.readOnly = true;
          document.getElementById("btnDeleteCellNote").style.display = "none";
          document.querySelector('#cellNoteForm button[type="submit"]').style.display = "none";
          document.getElementById("btnCancelCellNote").textContent = "Fechar";
          document.getElementById("cellNoteModal").classList.remove("hidden");
          return;
        }
        ev.stopPropagation();
        if (suppressNextClick) return;
        closeDayPopover();
        const empId = td.getAttribute("data-cell-emp");
        const dateStr = td.getAttribute("data-cell-date");
        selectedCell = { empId, dateStr };

        tbody.querySelectorAll(".selected-cell").forEach((el) => el.classList.remove("selected-cell"));
        td.classList.add("selected-cell");

        if (state.activeBrush === "MENU") {
          openCellPopover(empId, dateStr, td);
        } else if (state.activeBrush === "HOMEOFFICE") {
          const nextHome = !isCellHomeOffice(empId, dateStr);
          setCellHomeOffice(empId, dateStr, nextHome);
          renderAll();
        } else if (state.activeBrush === "CLEAR") {
          attemptAssignCell(empId, dateStr, "");
        } else {
          attemptAssignCell(empId, dateStr, state.activeBrush);
        }
      });
    });

    tbody.querySelectorAll("[data-cycle-group]").forEach((cell) => {
      cell.addEventListener("click", (ev) => {
        if (ev.target.closest("button")) return;
        const empId = cell.getAttribute("data-cycle-group");
        const emp = state.employees.find((e) => e.id === empId);
        if (!emp) return;
        emp.group = emp.group === "1" ? "2" : emp.group === "2" ? "" : "1";
        saveState();
        renderAll();
        const label = emp.group === "1" ? "Grupo 1 (Amarelo)" : emp.group === "2" ? "Grupo 2 (Roxo)" : "Sem Grupo";
        showToast(`${emp.name}: ${label}`);
      });
    });

    tbody.querySelectorAll("[data-edit-emp]").forEach((btn) => {
      btn.addEventListener("click", () => openEmployeeModal(btn.getAttribute("data-edit-emp")));
    });
    tbody.querySelectorAll("[data-del-emp]").forEach((btn) => {
      btn.addEventListener("click", () => deleteEmployee(btn.getAttribute("data-del-emp")));
    });

    // Arrastar colaborador pelo nome para outro setor (HelpDesk, HelpDesk PJ, Estágio, Sucesso do Cliente)
    let draggedEmpId = null;
    tbody.querySelectorAll("[data-drag-emp]").forEach((cell) => {
      cell.addEventListener("dragstart", (ev) => {
        if (document.body.classList.contains("read-only-mode")) {
          ev.preventDefault();
          return;
        }
        draggedEmpId = cell.getAttribute("data-drag-emp");
        ev.dataTransfer.effectAllowed = "move";
        ev.dataTransfer.setData("text/plain", draggedEmpId);
      });
      cell.addEventListener("dragend", () => {
        draggedEmpId = null;
        tbody.querySelectorAll(".drop-target-highlight").forEach((el) => el.classList.remove("drop-target-highlight"));
      });
    });

    tbody.querySelectorAll("[data-drop-section]").forEach((row) => {
      row.addEventListener("dragover", (ev) => {
        if (!draggedEmpId) return;
        ev.preventDefault();
        ev.dataTransfer.dropEffect = "move";
        tbody.querySelectorAll(".drop-target-highlight").forEach((el) => el.classList.remove("drop-target-highlight"));
        row.classList.add("drop-target-highlight");
      });
      row.addEventListener("dragleave", () => {
        row.classList.remove("drop-target-highlight");
      });
      row.addEventListener("drop", (ev) => {
        ev.preventDefault();
        row.classList.remove("drop-target-highlight");
        const empId = draggedEmpId || ev.dataTransfer.getData("text/plain");
        draggedEmpId = null;
        if (!empId) return;
        const targetSec = row.getAttribute("data-drop-section");
        const targetEmpId = row.getAttribute("data-emp-row");
        const empIdx = state.employees.findIndex((e) => e.id === empId);
        if (empIdx < 0 || !targetSec) return;
        const emp = state.employees[empIdx];

        emp.section = targetSec;
        if (targetSec === "HELPDESK") {
          emp.isPJ = false;
          if (!["Suporte Técnico", "Folguista"].includes(emp.role)) emp.role = "Suporte Técnico";
        } else if (targetSec === "PJ") {
          emp.isPJ = true;
          emp.role = "Suporte Técnico PJ";
          emp.group = "";
        } else if (targetSec === "ESTAGIO") {
          emp.isPJ = true;
          if (!["Estágio suporte", "Estágio SAC"].includes(emp.role)) emp.role = "Estágio suporte";
          emp.group = "";
        } else if (targetSec === "CS") {
          emp.isPJ = true;
          if (!["CS", "Retenção"].includes(emp.role)) emp.role = "CS";
          if (emp.role === "CS") emp.group = "";
        }

        if (targetEmpId && targetEmpId !== empId) {
          state.employees.splice(empIdx, 1);
          const targetIdx = state.employees.findIndex((e) => e.id === targetEmpId);
          const rect = row.getBoundingClientRect();
          const insertAfter = ev.clientY > rect.top + rect.height / 2;
          const insertAt = insertAfter ? targetIdx + 1 : targetIdx;
          state.employees.splice(insertAt, 0, emp);
        }

        const secOrder = { HELPDESK: 1, PJ: 2, ESTAGIO: 3, CS: 4 };
        state.employees.sort((a, b) => {
          const sa = secOrder[a.section || (a.isPJ ? "PJ" : "HELPDESK")] || 9;
          const sb = secOrder[b.section || (b.isPJ ? "PJ" : "HELPDESK")] || 9;
          return sa - sb;
        });

        saveState();
        renderAll();
        showToast(`${emp.name} movido para ${SECTION_LABELS[targetSec] || targetSec}!`);
      });
    });

    if (!state.showCoverage) {
      tfoot.innerHTML = "";
      return;
    }

    let tfootHtml = `
      <tr class="coverage-section-row">
        <td colspan="${days.length + 4}">
          <span style="display:inline-flex; align-items:center; gap:6px;">
            ${icon("bar-chart-3", 15)} Cobertura Diária da Equipe por Horário (Quantidade de Agentes Escalados por Dia)
          </span>
        </td>
      </tr>
    `;

    state.shifts.filter((sh) => sh.category === "HELPDESK" || (!sh.category && ["H1", "H2", "H3", "H4"].includes(sh.code))).forEach((sh) => {
      tfootHtml += `
        <tr class="coverage-row">
          <td class="col-emp" style="font-weight:800;">Turno ${escapeHtml(sh.code)}</td>
          <td class="col-role">${sh.start} – ${sh.end}</td>
      `;
      days.forEach((d) => {
        let count = 0;
        state.employees.forEach((emp) => {
          if (isHelpDeskNormal(emp) && getAssignment(emp.id, d.iso) === sh.code) count++;
        });
        const isLoneH4 = sh.code === "H4" && audit.loneH4Dates.has(d.iso);
        const cls = [
          count === 0 ? "zero-coverage" : "",
          isLoneH4 ? "lone-h4-coverage" : "",
          d.isWeekStart ? "week-start" : "",
          d.isWeekEnd ? "week-end" : ""
        ].filter(Boolean).join(" ");
        const titleAttr = isLoneH4
          ? `title="Atenção: Somente 1 pessoa até às ${sh.end} neste dia (exceto domingo)"`
          : "";
        tfootHtml += `<td class="${cls}" ${titleAttr}>${count}</td>`;
      });
      tfootHtml += `<td colspan="2" class="col-summary"></td></tr>`;
    });

    tfootHtml += `
      <tr class="coverage-row">
        <td class="col-emp" style="font-weight:800; color:#FF8559;">Total Ativos no Dia</td>
        <td class="col-role">Em atendimento</td>
    `;
    days.forEach((d) => {
      let active = 0;
      state.employees.forEach((emp) => {
        if (isHelpDeskNormal(emp) && isWorkShift(getAssignment(emp.id, d.iso))) active++;
      });
      const cls = [
        active === 0 ? "zero-coverage" : "",
        d.isWeekStart ? "week-start" : "",
        d.isWeekEnd ? "week-end" : ""
      ].filter(Boolean).join(" ");
      tfootHtml += `<td class="${cls}" style="font-weight:900; color:#FFFFFF;">${active}</td>`;
    });
    tfootHtml += `<td colspan="2" class="col-summary"></td></tr>`;

    tfoot.innerHTML = tfootHtml;
  }

  // ==================== POPOVER DO CABEÇALHO DO DIA (FERIADO & HOME OFFICE DO DIA) ====================

  function openDayHeaderPopover(dateStr, anchorTh) {
    closeCellPopover();
    const pop = document.getElementById("dayHeaderPopover");
    const dt = parseISODate(dateStr);
    const isHol = Boolean(state.holidays[dateStr]);
    const isHomeDay = Boolean(state.homeOfficeDays && state.homeOfficeDays[dateStr]);
    const isWeekendDay = dt.getDay() === 0 || dt.getDay() === 6;
    const isNormalDay = Boolean(state.normalDays && state.normalDays[dateStr]);

    document.getElementById("dayPopTitle").textContent = `Dia ${formatShortBR(dateStr)}`;
    document.getElementById("dayPopSub").textContent = DOW_FULL[dt.getDay()];

    const body = document.getElementById("dayPopoverBody");
    body.innerHTML = `
      ${isWeekendDay || isNormalDay ? `
      <button type="button" class="popover-option-btn ${isNormalDay ? "active-choice" : ""}" id="btnDayToggleNormal" style="width:100%;">
        <div class="popover-opt-top">
          <span style="display:inline-flex; align-items:center; gap:6px;">
            ${icon("check-circle", 15)} ${isNormalDay ? "Voltar para Cor de Final de Semana" : "Marcar como Dia Normal"}
          </span>
          ${isNormalDay ? icon("check", 14) : ""}
        </div>
        <div class="popover-opt-sub">Deixa este dia com a mesma cor escura dos dias da semana</div>
      </button>
      ` : ""}

      <button type="button" class="popover-option-btn ${isHol ? "active-choice" : ""}" id="btnDayToggleHoliday" style="width:100%;">
        <div class="popover-opt-top">
          <span style="display:inline-flex; align-items:center; gap:6px;">
            ${icon("calendar-star", 15)} ${isHol ? "Desmarcar Feriado" : "Marcar como Feriado"}
          </span>
          ${isHol ? icon("check", 14) : ""}
        </div>
        <div class="popover-opt-sub">Aplica a mesma cor azul do final de semana na coluna</div>
      </button>

      <button type="button" class="popover-option-btn ${isHomeDay ? "active-choice" : ""}" id="btnDayToggleHomeOffice" style="width:100%;">
        <div class="popover-opt-top">
          <span style="display:inline-flex; align-items:center; gap:6px; color:#38BDF8;">
            ${icon("home", 15)} ${isHomeDay ? "Remover Home Office do Dia" : "Home Office no Dia (Casinha)"}
          </span>
          ${isHomeDay ? icon("check", 14) : ""}
        </div>
        <div class="popover-opt-sub">Adiciona o ícone da casinha no topo do dia e nos turnos</div>
      </button>
    `;

    if (document.getElementById("btnDayToggleNormal")) {
      document.getElementById("btnDayToggleNormal").addEventListener("click", () => {
        if (!state.normalDays) state.normalDays = {};
        if (state.normalDays[dateStr]) {
          delete state.normalDays[dateStr];
          showToast(`Dia ${formatShortBR(dateStr)} voltou para cor de final de semana.`);
        } else {
          state.normalDays[dateStr] = true;
          showToast(`Dia ${formatShortBR(dateStr)} marcado como dia normal!`);
        }
        closeDayPopover();
        saveState();
        renderAll();
      });
    }

    document.getElementById("btnDayToggleHoliday").addEventListener("click", () => {
      if (state.holidays[dateStr]) {
        delete state.holidays[dateStr];
        restoreHolidayForDate(dateStr);
        showToast(`Dia ${formatShortBR(dateStr)} desmarcado como feriado.`);
      } else {
        state.holidays[dateStr] = true;
        applyHolidayRFForNonHelpDesk();
        showToast(`Dia ${formatShortBR(dateStr)} marcado como feriado!`);
      }
      closeDayPopover();
      saveState();
      renderAll();
    });

    document.getElementById("btnDayToggleHomeOffice").addEventListener("click", () => {
      closeDayPopover();
      toggleDayHomeOffice(dateStr);
    });

    pop.classList.remove("hidden");
    const rect = anchorTh.getBoundingClientRect();
    const popWidth = 270;
    let left = rect.left + rect.width / 2 - popWidth / 2;
    let top = rect.bottom + 8;
    if (left < 12) left = 12;
    if (left + popWidth > window.innerWidth - 12) left = window.innerWidth - popWidth - 12;
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  }

  function closeDayPopover() {
    const el = document.getElementById("dayHeaderPopover");
    if (el) el.classList.add("hidden");
  }

  // ==================== POPOVER INTELIGENTE DA CÉLULA ====================

  function openCellPopover(empId, dateStr, anchorTd) {
    const pop = document.getElementById("cellPopover");
    const emp = state.employees.find((e) => e.id === empId);
    const dt = parseISODate(dateStr);
    const currentCode = getAssignment(empId, dateStr);
    const currentHome = isCellHomeOffice(empId, dateStr);

    document.getElementById("popoverEmpName").textContent = emp ? emp.name : "";
    document.getElementById("popoverDateLabel").textContent = `${formatShortBR(dateStr)} — ${DOW_FULL[dt.getDay()]}`;

    let html = `<div class="popover-section-label">Horários de Trabalho</div><div class="popover-grid">`;

    state.shifts.forEach((sh) => {
      const violations = checkPlacementViolations(empId, dateStr, sh.code);
      const isInvalid = violations.length > 0;
      const isActive = currentCode === sh.code;

      let warnBadge = "";
      if (isInvalid) {
        const restV = violations.find((v) => v.type === "REST_PREV" || v.type === "REST_NEXT");
        if (restV) {
          warnBadge = `<span class="popover-warn-tag" style="display:inline-flex; align-items:center; gap:3px;">${icon("alert-triangle", 10)} ${formatMinutesToDuration(restV.restMins)}</span>`;
        } else {
          warnBadge = `<span class="popover-warn-tag" style="display:inline-flex; align-items:center; gap:3px;">${icon("alert-triangle", 10)} s/ 2 folgas</span>`;
        }
      }

      html += `
        <button type="button"
                class="popover-option-btn ${isActive ? "active-choice" : ""} ${isInvalid ? "invalid-choice" : ""}"
                data-pick-code="${escapeHtml(sh.code)}">
          <div class="popover-opt-top">
            <span>${escapeHtml(sh.code)}</span>
            ${warnBadge}
          </div>
          <div class="popover-opt-sub">${sh.start} às ${sh.end}</div>
        </button>
      `;
    });

    html += `</div><div class="popover-section-label">Folgas Semanais &amp; Ausências</div><div class="popover-grid">`;

    OFF_TYPES.forEach((of) => {
      const isActive = currentCode === of.code;
      html += `
        <button type="button"
                class="popover-option-btn ${isActive ? "active-choice" : ""}"
                data-pick-code="${of.code}">
          <div class="popover-opt-top"><span>${of.code}</span></div>
          <div class="popover-opt-sub">${of.label}</div>
        </button>
      `;
    });

    html += `</div>`;

    // Botão de Home Office (Casinha) individual neste dia
    html += `
      <div class="popover-section-label">Trabalho Remoto</div>
      <button type="button" class="popover-option-btn ${currentHome ? "active-choice" : ""}" id="btnPopoverToggleHome" style="width:100%;">
        <div class="popover-opt-top">
          <span style="display:inline-flex; align-items:center; gap:6px; color:#38BDF8;">
            ${icon("home", 14)} ${currentHome ? "Remover Home Office deste dia" : "Marcar Home Office (Casinha)"}
          </span>
          ${currentHome ? icon("check", 14) : ""}
        </div>
      </button>
      <button type="button" class="btn btn-dark btn-sm" id="btnPopoverClear" style="width:100%; margin-top:8px;">
        ${icon("eraser", 13)} Limpar Dia (Deixar Vazio)
      </button>
    `;

    const body = document.getElementById("popoverBody");
    body.innerHTML = html;

    body.querySelectorAll("[data-pick-code]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const code = btn.getAttribute("data-pick-code");
        closeCellPopover();
        attemptAssignCell(empId, dateStr, code);
      });
    });

    document.getElementById("btnPopoverToggleHome").addEventListener("click", () => {
      setCellHomeOffice(empId, dateStr, !currentHome);
      closeCellPopover();
      renderAll();
    });

    document.getElementById("btnPopoverClear").addEventListener("click", () => {
      closeCellPopover();
      attemptAssignCell(empId, dateStr, "");
    });

    pop.classList.remove("hidden");

    const rect = anchorTd.getBoundingClientRect();
    const popWidth = 290;
    const popHeight = pop.offsetHeight || 340;

    let left = rect.left + rect.width / 2 - popWidth / 2;
    let top = rect.bottom + 8;

    if (left < 12) left = 12;
    if (left + popWidth > window.innerWidth - 12) {
      left = window.innerWidth - popWidth - 12;
    }
    if (top + popHeight > window.innerHeight - 12) {
      top = Math.max(12, rect.top - popHeight - 8);
    }

    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  }

  function closeCellPopover() {
    document.getElementById("cellPopover").classList.add("hidden");
  }

  // ==================== CONFIGURAÇÃO E EDIÇÃO DE HORÁRIOS (H1–H4...) ====================

  function renderShiftsConfigTable() {
    const tbody = document.getElementById("shiftsConfigTbody");
    let html = "";

    const categories = [
      { key: "HELPDESK", label: "Horários HelpDesk (H1 – H4)" },
      { key: "COMERCIAL", label: "Horários Comercial (H5 – H7, H11)" },
      { key: "ESTAGIO", label: "Horários Estágio (H8 – H10)" },
      { key: "ESPECIAL", label: "Turnos Especiais (ex: Aula Senac)" },
      { key: "OUTROS", label: "Outros Horários" }
    ];

    const getCat = (sh) => {
      if (sh.category) return sh.category;
      if (["H1", "H2", "H3", "H4"].includes(sh.code)) return "HELPDESK";
      if (["H5", "H6", "H7", "H11"].includes(sh.code)) return "COMERCIAL";
      if (["H8", "H9", "H10"].includes(sh.code)) return "ESTAGIO";
      return "OUTROS";
    };

    categories.forEach((cat) => {
      const items = state.shifts
        .map((sh, idx) => ({ sh, idx }))
        .filter(({ sh }) => getCat(sh) === cat.key);
      if (items.length === 0) return;

      html += `
        <tr class="pj-separator-row">
          <td colspan="7">${cat.label}</td>
        </tr>
      `;

      items.forEach(({ sh, idx }) => {
        const durMins = calcShiftDurationMinutes(sh);
        const pillClass = getCellColorClass(sh.code);
        const canDelete = state.shifts.length > 1;
        const noteHtml = sh.note
          ? `<span style="display:block; font-size:0.68rem; color:#FDBA74; font-weight:600;">${escapeHtml(sh.note)}</span>`
          : "";

        html += `
          <tr>
            <td>
              <span class="shift-code-pill ${pillClass}">${escapeHtml(sh.code)}</span>
            </td>
            <td>
              <input type="time" class="time-input" data-shift-idx="${idx}" data-field="start" value="${sh.start}" title="Clique para alterar horário de entrada de ${escapeHtml(sh.code)}" />
            </td>
            <td>
              <input type="time" class="time-input" data-shift-idx="${idx}" data-field="breakStart" value="${sh.breakStart || ""}" title="Clique para alterar saída para intervalo" />
            </td>
            <td>
              <input type="time" class="time-input" data-shift-idx="${idx}" data-field="breakEnd" value="${sh.breakEnd || ""}" title="Clique para alterar retorno do intervalo" />
            </td>
            <td>
              <input type="time" class="time-input" data-shift-idx="${idx}" data-field="end" value="${sh.end}" title="Clique para alterar horário de saída final" />
            </td>
            <td class="total-duration-cell">
              ${formatMinutesToHMS(durMins)}
              <span style="display:block; font-size:0.7rem; color:var(--text-secondary); font-weight:600;">
                (${formatMinutesToDuration(durMins)})
              </span>
              ${noteHtml}
            </td>
            <td class="no-print">
              <div style="display:inline-flex; gap:5px;">
                <button type="button" class="btn btn-outline btn-sm" data-edit-shift="${idx}" title="Abrir janela para editar o turno ${escapeHtml(sh.code)}">
                  ${icon("pencil", 13)} Editar
                </button>
                ${canDelete ? `<button type="button" class="btn btn-danger-soft btn-sm" data-remove-shift="${idx}" title="Excluir turno">${icon("trash-2", 13)}</button>` : ""}
              </div>
            </td>
          </tr>
        `;
      });
    });

    tbody.innerHTML = html;

    const printLegendEl = document.getElementById("printOnlyLegend");
    if (printLegendEl) {
      let pHtml = `<table class="print-legend-table"><thead><tr><th>Horários</th><th>Entrada</th><th>Saída</th><th>Retorno</th><th>Saída</th><th>Total</th></tr></thead><tbody>`;
      state.shifts.forEach((sh) => {
        const mins = calcShiftDurationMinutes(sh);
        pHtml += `<tr><td><strong>${escapeHtml(sh.code)}</strong></td><td>${sh.start}</td><td>${sh.breakStart || "-"}</td><td>${sh.breakEnd || "-"}</td><td>${sh.end}</td><td>${formatMinutesToHMS(mins)}</td></tr>`;
      });
      pHtml += `</tbody></table>`;
      pHtml += `<table class="print-legend-table"><thead><tr><th colspan="2">LEGENDA</th></tr></thead><tbody>
        <tr><td><strong>R</strong></td><td>Repouso Semanal</td></tr>
        <tr><td><strong>RF</strong></td><td>Repouso Feriado</td></tr>
        <tr><td><strong>DO</strong></td><td>Day Off (Aniversário)</td></tr>
        <tr><td><strong>FE</strong></td><td>Férias</td></tr>
        <tr><td><strong>FBH</strong></td><td>Folga Banco de Horas</td></tr>
        <tr><td><strong>C</strong></td><td>Compensação / Estágio</td></tr>
      </tbody></table>`;
      printLegendEl.innerHTML = pHtml;
    }

    tbody.querySelectorAll(".time-input").forEach((inp) => {
      inp.addEventListener("change", () => {
        const idx = Number(inp.getAttribute("data-shift-idx"));
        const field = inp.getAttribute("data-field");
        state.shifts[idx][field] = inp.value;
        saveState();
        renderAll();
        showToast(`Horário do turno ${state.shifts[idx].code} alterado para ${state.shifts[idx].start}–${state.shifts[idx].end}!`);
      });
    });

    tbody.querySelectorAll("[data-edit-shift]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-edit-shift"));
        openShiftModal(idx);
      });
    });

    tbody.querySelectorAll("[data-remove-shift]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-remove-shift"));
        const removed = state.shifts[idx];
        if (!confirm(`Deseja remover o turno ${removed.code}? Os dias com ${removed.code} ficarão vazios.`)) return;
        Object.keys(state.assignments).forEach((empId) => {
          Object.keys(state.assignments[empId]).forEach((dt) => {
            if (state.assignments[empId][dt] === removed.code) {
              delete state.assignments[empId][dt];
            }
          });
        });
        state.shifts.splice(idx, 1);
        if (state.activeBrush === removed.code) state.activeBrush = "MENU";
        saveState();
        renderAll();
      });
    });
  }

  function openShiftModal(targetIndex) {
    const modal = document.getElementById("shiftModal");
    const selectExisting = document.getElementById("shiftSelectExisting");

    let optsHtml = "";
    state.shifts.forEach((sh, i) => {
      optsHtml += `<option value="${i}">Editar ${escapeHtml(sh.code)} (atual: ${sh.start} às ${sh.end})</option>`;
    });
    optsHtml += `<option value="-1">Criar Novo Turno (ex: H${state.shifts.length + 1})</option>`;
    selectExisting.innerHTML = optsHtml;

    const validIdx = targetIndex >= 0 && targetIndex < state.shifts.length ? targetIndex : -1;
    selectExisting.value = String(validIdx);
    populateShiftModalFields(validIdx);

    modal.classList.remove("hidden");
    setTimeout(() => {
      document.getElementById("shiftInputStart").focus();
    }, 50);
  }

  function populateShiftModalFields(idx) {
    const titleEl = document.getElementById("shiftModalTitle");
    const editIdxInput = document.getElementById("shiftEditIndex");
    const codeInput = document.getElementById("shiftInputCode");
    const startInput = document.getElementById("shiftInputStart");
    const breakStartInput = document.getElementById("shiftInputBreakStart");
    const breakEndInput = document.getElementById("shiftInputBreakEnd");
    const endInput = document.getElementById("shiftInputEnd");
    const submitBtn = document.getElementById("btnSaveShiftSubmit");

    editIdxInput.value = String(idx);

    if (idx >= 0 && state.shifts[idx]) {
      const sh = state.shifts[idx];
      titleEl.textContent = `Alterar Horário do Turno ${sh.code}`;
      codeInput.value = sh.code;
      startInput.value = sh.start;
      breakStartInput.value = sh.breakStart || "";
      breakEndInput.value = sh.breakEnd || "";
      endInput.value = sh.end;
      const cat = sh.category || (["H1", "H2", "H3", "H4"].includes(sh.code) ? "HELPDESK" : ["H8", "H9", "H10"].includes(sh.code) ? "ESTAGIO" : "COMERCIAL");
      const rad = document.querySelector(`input[name="shiftCategory"][value="${cat}"]`);
      if (rad) rad.checked = true;
      document.getElementById("shiftInputNote").value = sh.note || "";
      document.getElementById("shiftCountsAsOff").checked = Boolean(sh.countsAsOff);
      document.getElementById("shiftNoteGroup").style.display = cat === "ESPECIAL" ? "" : "none";
      document.getElementById("shiftTimesGroup").style.display = cat === "ESPECIAL" ? "none" : "";
      submitBtn.textContent = `Salvar Alteração em ${sh.code}`;
    } else {
      const nextCode = `H${state.shifts.length + 1}`;
      titleEl.textContent = "Criar Novo Horário de Turno";
      codeInput.value = nextCode;
      startInput.value = "09:00";
      breakStartInput.value = "13:00";
      breakEndInput.value = "14:00";
      endInput.value = "18:00";
      const rad = document.querySelector(`input[name="shiftCategory"][value="HELPDESK"]`);
      if (rad) rad.checked = true;
      document.getElementById("shiftInputNote").value = "";
      document.getElementById("shiftCountsAsOff").checked = false;
      document.getElementById("shiftNoteGroup").style.display = "none";
      document.getElementById("shiftTimesGroup").style.display = "";
      submitBtn.textContent = "Criar Novo Turno";
    }

    updateShiftModalPreview();
  }

  function updateShiftModalPreview() {
    const previewEl = document.getElementById("shiftPreviewDuration");
    const tempShift = {
      start: document.getElementById("shiftInputStart").value,
      breakStart: document.getElementById("shiftInputBreakStart").value,
      breakEnd: document.getElementById("shiftInputBreakEnd").value,
      end: document.getElementById("shiftInputEnd").value
    };
    const mins = calcShiftDurationMinutes(tempShift);
    previewEl.textContent = `${formatMinutesToDuration(mins)} (${formatMinutesToHMS(mins)})`;
  }

  function renderCompatibilityMatrix() {
    const tbl = document.getElementById("compatMatrixTable");
    const helpdeskShifts = state.shifts.filter(
      (s) => s.category === "HELPDESK" || (!s.category && ["H1", "H2", "H3", "H4"].includes(s.code))
    );
    let html = `<thead><tr><th>Hoje &darr; \\ Amanhã &rarr;</th>`;
    helpdeskShifts.forEach((s2) => {
      html += `<th>${escapeHtml(s2.code)}<br/><span style="font-size:0.66rem; font-weight:500; color:var(--text-secondary);">entra ${s2.start}</span></th>`;
    });
    html += `</tr></thead><tbody>`;

    helpdeskShifts.forEach((s1) => {
      html += `<tr><th style="text-align:left;">${escapeHtml(s1.code)} <span style="font-size:0.66rem; font-weight:500; color:var(--text-secondary);">(sai ${s1.end})</span></th>`;
      helpdeskShifts.forEach((s2) => {
        const rest = calcRestBetweenShifts(s1, s2);
        const ok = rest >= MIN_REST_MINUTES;
        html += `
          <td class="${ok ? "compat-ok" : "compat-blocked"}">
            <span style="display:inline-flex; align-items:center; gap:4px;">
              ${ok ? icon("check", 13) : icon("octagon-alert", 13)} ${formatMinutesToDuration(rest)}
            </span>
          </td>
        `;
      });
      html += `</tr>`;
    });
    html += `</tbody>`;
    tbl.innerHTML = html;
  }

  // ==================== COLABORADORES ====================

  function openEmployeeModal(empId) {
    const modal = document.getElementById("employeeModal");
    const title = document.getElementById("employeeModalTitle");
    const idField = document.getElementById("empInputId");
    const nameField = document.getElementById("empInputName");
    const roleField = document.getElementById("empInputRole");
    const groupField = document.getElementById("empInputGroup");

    const roleSel = document.getElementById("empInputRole");
    if (roleSel && state.customSections) {
      Object.values(state.customSections).forEach((secName) => {
        if (!Array.from(roleSel.options).some((o) => o.value === secName)) {
          const opt = document.createElement("option");
          opt.value = secName;
          opt.textContent = secName;
          roleSel.appendChild(opt);
        }
      });
    }

    if (empId) {
      const emp = state.employees.find((e) => e.id === empId);
      if (!emp) return;
      title.textContent = "Editar Colaborador";
      idField.value = emp.id;
      nameField.value = emp.name;
      roleField.value = emp.role;
      groupField.value = emp.group || "";
    } else {
      title.textContent = "Adicionar Novo Colaborador";
      idField.value = "";
      nameField.value = "";
      roleField.value = "Suporte Técnico";
      groupField.value = "1";
    }

    modal.classList.remove("hidden");
    setTimeout(() => nameField.focus(), 50);
  }

  function deleteEmployee(empId) {
    const emp = state.employees.find((e) => e.id === empId);
    if (!emp) return;
    if (!confirm(`Remover "${emp.name}" da escala?`)) return;
    pushUndoSnapshot();
    state.employees = state.employees.filter((e) => e.id !== empId);
    delete state.assignments[empId];
    saveState();
    renderAll();
    showToast(`Colaborador ${emp.name} removido.`);
  }

  // ==================== EXPORTAÇÃO EXCEL COLORIDA (.XLS) ====================

  function exportColoredExcel() {
    const audit = auditCurrentMonth();
    const days = audit.visibleDays;
    const monthTitle = `${MONTH_NAMES[state.currentMonth]}_${state.currentYear}`;

    const excelColors = {
      H1: { bg: "#FEF3C7", fg: "#92400E" },
      H2: { bg: "#DBEAFE", fg: "#1E40AF" },
      H3: { bg: "#EDE9FE", fg: "#5B21B6" },
      H4: { bg: "#FFEDD5", fg: "#9A3412" },
      R:  { bg: "#BBF7D0", fg: "#14532D" },
      DO: { bg: "#86EFAC", fg: "#14532D" },
      RF: { bg: "#A7F3D0", fg: "#064E3B" },
      FE: { bg: "#BAE6FD", fg: "#0C4A6E" }
    };

    let html = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office"
            xmlns:x="urn:schemas-microsoft-com:office:excel"
            xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta charset="UTF-8">
        <style>
          table { border-collapse: collapse; font-family: Arial, sans-serif; font-size: 10pt; }
          th, td { border: 1px solid #999999; padding: 4px 6px; text-align: center; }
        </style>
      </head>
      <body>
        <table>
          <tr>
            <th colspan="${days.length + 2}" style="background:#151820; color:#FFFFFF; font-size:13pt; padding:8px;">
              CST INTERNET — ESCALA DE TRABALHO (${MONTH_NAMES[state.currentMonth].toUpperCase()} ${state.currentYear})
            </th>
          </tr>
          <tr>
            <th style="background:#F2541B; color:#FFFFFF;">MÊS</th>
            <th style="background:#F2541B; color:#FFFFFF;">${MONTH_NAMES[state.currentMonth]}</th>
    `;

    days.forEach((d) => {
      // Feriado com a mesma cor azul do final de semana (#CFE2F3)
      const bg = d.isHoliday || d.isWeekend ? "#CFE2F3" : "#F3F4F7";
      const hoTag = d.isHomeOfficeDay ? " (HO)" : "";
      html += `<th style="background:${bg}; font-weight:bold;">${d.dayNum}${hoTag}</th>`;
    });
    html += `</tr><tr><th style="background:#232836; color:#FFFFFF;">Agentes de atendimento</th><th style="background:#232836; color:#FFFFFF;">Cargo</th>`;

    days.forEach((d) => {
      const bg = d.isHoliday || d.isWeekend ? "#CFE2F3" : "#E5E7EB";
      html += `<th style="background:${bg};">${d.dowShort}</th>`;
    });
    html += `</tr>`;

    state.employees.forEach((emp) => {
      html += `<tr><td style="text-align:left; font-weight:bold;">${escapeHtml(emp.name)}</td><td>${escapeHtml(emp.role)}</td>`;
      days.forEach((d) => {
        const code = getAssignment(emp.id, d.iso);
        const hasHome = isCellHomeOffice(emp.id, d.iso);
        const key = `${emp.id}|${d.iso}`;
        const hasConflict = audit.restConflictCells.has(key);
        const palette = excelColors[code] || (code ? { bg: "#E0F2FE", fg: "#075985" } : { bg: "#FFFFFF", fg: "#111111" });
        const bg = hasConflict ? "#FCA5A5" : palette.bg;
        const fg = hasConflict ? "#991B1B" : palette.fg;
        const label = hasHome && code ? `${code} [HO]` : code;
        html += `<td style="background:${bg}; color:${fg}; font-weight:bold;">${escapeHtml(label)}</td>`;
      });
      html += `</tr>`;
    });

    html += `</table><br/><table>
      <tr>
        <th style="background:#F2541B; color:#FFFFFF;">Horários</th>
        <th style="background:#FFE4D6;">Entrada</th>
        <th style="background:#FFE4D6;">Saída Intervalo</th>
        <th style="background:#FFE4D6;">Retorno</th>
        <th style="background:#FFE4D6;">Saída Final</th>
        <th style="background:#FFE4D6;">Total</th>
      </tr>
    `;

    state.shifts.forEach((sh) => {
      const mins = calcShiftDurationMinutes(sh);
      html += `
        <tr>
          <td style="font-weight:bold;">${escapeHtml(sh.code)}</td>
          <td>${sh.start}</td>
          <td>${sh.breakStart || "-"}</td>
          <td>${sh.breakEnd || "-"}</td>
          <td>${sh.end}</td>
          <td style="font-weight:bold;">${formatMinutesToHMS(mins)}</td>
        </tr>
      `;
    });

    html += `</table></body></html>`;

    const blob = new Blob(["\uFEFF" + html], { type: "application/vnd.ms-excel;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Escala_CST_Internet_${monthTitle}.xls`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    showToast("Planilha Excel exportada com sucesso!");
  }

  // ==================== HELPERS DE UI & NAVEGAÇÃO ====================

  function highlightCellInGrid(empId, dateISO) {
    const cell = document.querySelector(`[data-cell-emp="${empId}"][data-cell-date="${dateISO}"]`);
    if (cell) {
      cell.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
      cell.classList.remove("highlight-flash");
      void cell.offsetWidth;
      cell.classList.add("highlight-flash");
      selectedCell = { empId, dateStr: dateISO };
    }
  }

  function showToast(msg) {
    const container = document.getElementById("toastContainer");
    container.innerHTML = "";
    const el = document.createElement("div");
    el.className = "toast-item";
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transition = "opacity 0.25s ease";
      setTimeout(() => el.remove(), 260);
    }, 3400);
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // ==================== BINDINGS DE EVENTOS GLOBAIS ====================

  function bindEvents() {
    document.getElementById("selectMonth").addEventListener("change", (e) => {
      state.currentMonth = Number(e.target.value);
      saveState();
      renderAll();
    });

    document.getElementById("selectYear").addEventListener("change", (e) => {
      state.currentYear = Number(e.target.value);
      loadHolidaysForYear(state.currentYear);
      saveState();
      renderAll();
    });

    document.getElementById("btnPrevMonth").addEventListener("click", () => {
      state.currentMonth--;
      if (state.currentMonth < 0) {
        state.currentMonth = 11;
        state.currentYear--;
      }
      saveState();
      renderAll();
    });

    document.getElementById("btnNextMonth").addEventListener("click", () => {
      state.currentMonth++;
      if (state.currentMonth > 11) {
        state.currentMonth = 0;
        state.currentYear++;
      }
      saveState();
      renderAll();
    });

    // Minimizar / Mostrar Abas Inferiores
    document.getElementById("btnToggleFocusMode").addEventListener("click", () => {
      state.focusScheduleOnly = !state.focusScheduleOnly;
      saveState();
      renderBottomPanelsVisibility();
      showToast(
        state.focusScheduleOnly
          ? "Abas minimizadas! Exibindo somente a escala na tela."
          : "Abas de Configuração de Horários e Regras exibidas novamente."
      );
    });

    document.getElementById("btnRestoreBottomPanels").addEventListener("click", () => {
      state.focusScheduleOnly = false;
      state.minShiftsPanel = false;
      state.minRulesPanel = false;
      saveState();
      renderBottomPanelsVisibility();
    });

    document.getElementById("btnMinShiftsPanel").addEventListener("click", () => {
      state.minShiftsPanel = !state.minShiftsPanel;
      saveState();
      renderBottomPanelsVisibility();
    });
    document.getElementById("titleToggleShifts").addEventListener("click", () => {
      state.minShiftsPanel = !state.minShiftsPanel;
      saveState();
      renderBottomPanelsVisibility();
    });

    document.getElementById("btnMinRulesPanel").addEventListener("click", () => {
      state.minRulesPanel = !state.minRulesPanel;
      saveState();
      renderBottomPanelsVisibility();
    });
    document.getElementById("titleToggleRules").addEventListener("click", () => {
      state.minRulesPanel = !state.minRulesPanel;
      saveState();
      renderBottomPanelsVisibility();
    });

    // Opções da Barra
    document.getElementById("chkFullWeeks").addEventListener("change", (e) => {
      state.fullWeeks = e.target.checked;
      saveState();
      renderAll();
    });

    document.getElementById("chkShowCoverage").addEventListener("change", (e) => {
      state.showCoverage = e.target.checked;
      saveState();
      renderAll();
    });

    // Avisos e Validação Manual
    document.getElementById("btnToggleWarnings").addEventListener("click", () => {
      warningsExpanded = !warningsExpanded;
      renderAll();
    });

    document.getElementById("btnValidateNow").addEventListener("click", () => {
      hasValidated = true;
      const audit = auditCurrentMonth();
      const total = audit.restConflicts.length + audit.missingOffWarnings.length + audit.loneH4Warnings.length;
      if (total === 0) {
        showToast("Escala 100% válida! Regras de 11h, 2 folgas e cobertura H4 atendidas.");
      } else {
        warningsExpanded = true;
        renderAll();
        document.getElementById("validationSummaryBar").scrollIntoView({ behavior: "smooth" });
        showToast(`Foram encontrados ${total} aviso(s) na escala. Veja os detalhes no painel acima.`);
      }
    });

    document.getElementById("btnExportExcel").addEventListener("click", exportColoredExcel);
    document.getElementById("btnPrint").addEventListener("click", () => {
      selectedCell = null;
      document.querySelectorAll(".cell-selected").forEach((el) => el.classList.remove("cell-selected"));
      window.print();
    });

    document.getElementById("btnClearMonth").addEventListener("click", () => {
      const mName = `${MONTH_NAMES[state.currentMonth]} ${state.currentYear}`;
      if (!confirm(`Deseja limpar todos os turnos lançados nos dias de ${mName}?`)) return;
      pushUndoSnapshot();
      const days = getVisibleDays(state.currentYear, state.currentMonth, false);
      state.employees.forEach((emp) => {
        days.forEach((d) => {
          if (state.assignments[emp.id]) {
            delete state.assignments[emp.id][d.iso];
          }
          if (state.homeOfficeCells) {
            delete state.homeOfficeCells[`${emp.id}|${d.iso}`];
          }
        });
      });
      hasValidated = false;
      warningsExpanded = false;
      saveState();
      renderAll();
      showToast(`Escala de ${mName} limpa! Adicione os turnos e clique em Validar ao finalizar.`);
    });

    document.getElementById("btnPreset800").addEventListener("click", () => {
      const customExtras = state.shifts.filter((s) => !["H1", "H2", "H3", "H4"].includes(s.code));
      state.shifts = [...JSON.parse(JSON.stringify(SHIFT_PRESETS["8h00"])), ...customExtras];
      saveState();
      renderAll();
      showToast("Padrão de horários 8h00min aplicado!");
    });

    // Modal de Violação (11h / 2 Folgas)
    const closeViolation = () => {
      pendingForceAction = null;
      document.getElementById("violationModal").classList.add("hidden");
    };
    document.getElementById("btnCancelViolation").addEventListener("click", closeViolation);
    document.getElementById("btnCloseViolationModal").addEventListener("click", closeViolation);
    document.getElementById("btnForceViolation").addEventListener("click", () => {
      const fn = pendingForceAction;
      closeViolation();
      if (typeof fn === "function") fn();
    });

    // Modal de Confirmação de 1 Pessoa Só no H4 até às 22h
    const closeLoneH4 = () => {
      pendingLoneH4Action = null;
      document.getElementById("loneH4Modal").classList.add("hidden");
    };
    document.getElementById("btnCancelLoneH4").addEventListener("click", closeLoneH4);
    document.getElementById("btnCloseLoneH4Modal").addEventListener("click", closeLoneH4);
    document.getElementById("btnConfirmLoneH4").addEventListener("click", () => {
      const fn = pendingLoneH4Action;
      closeLoneH4();
      if (typeof fn === "function") fn();
    });

    // Modal de Gerenciar Seções (Renomear, Excluir, Criar)
    const renderSectionsManagerList = () => {
      const container = document.getElementById("sectionsListContainer");
      const allSecs = Object.assign({
        HELPDESK: "HelpDesk",
        PJ: "HelpDesk PJ",
        ESTAGIO: "Estágio",
        CS: "Sucesso do Cliente"
      }, state.sectionLabels || {}, state.customSections || {});

      let html = "";
      Object.keys(allSecs).forEach((secKey) => {
        const label = allSecs[secKey];
        html += `
          <div style="display:flex; gap:6px; align-items:center;">
            <input type="text" class="form-input" data-sec-rename-input="${secKey}" value="${escapeHtml(label)}" style="padding:6px 10px; font-size:0.84rem;" />
            <button type="button" class="btn btn-outline btn-sm" data-sec-save="${secKey}">Salvar</button>
            <button type="button" class="btn btn-danger-soft btn-sm" data-sec-del="${secKey}" title="Excluir seção">${icon("trash-2", 13)}</button>
          </div>
        `;
      });
      container.innerHTML = html;

      container.querySelectorAll("[data-sec-save]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const k = btn.getAttribute("data-sec-save");
          const inp = container.querySelector(`[data-sec-rename-input="${k}"]`);
          const newName = inp ? inp.value.trim() : "";
          if (!newName) return;
          if (!state.sectionLabels) state.sectionLabels = {};
          state.sectionLabels[k] = newName;
          if (state.customSections && state.customSections[k]) {
            state.customSections[k] = newName;
          }
          saveState();
          renderAll();
          renderSectionsManagerList();
          showToast(`Seção renomeada para "${newName}"!`);
        });
      });

      container.querySelectorAll("[data-sec-del]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const k = btn.getAttribute("data-sec-del");
          const countInSec = state.employees.filter((e) => (e.section || (e.isPJ ? "PJ" : "HELPDESK")) === k).length;
          if (!confirm(`Excluir esta seção? ${countInSec > 0 ? `Os ${countInSec} colaborador(es) dela também serão removidos da escala.` : ""}`)) return;
          pushUndoSnapshot();
          if (state.customSections) delete state.customSections[k];
          if (state.sectionLabels) delete state.sectionLabels[k];
          state.employees = state.employees.filter((e) => (e.section || (e.isPJ ? "PJ" : "HELPDESK")) !== k);
          saveState();
          renderAll();
          renderSectionsManagerList();
          showToast("Seção excluída.");
        });
      });
    };

    document.getElementById("btnNewSection").addEventListener("click", () => {
      document.getElementById("sectionInputName").value = "";
      document.getElementById("sectionRequiresTwoOffs").checked = true;
      renderSectionsManagerList();
      document.getElementById("sectionModal").classList.remove("hidden");
      setTimeout(() => document.getElementById("sectionInputName").focus(), 50);
    });
    const closeSectionModal = () => document.getElementById("sectionModal").classList.add("hidden");
    document.getElementById("btnCloseSectionModal").addEventListener("click", closeSectionModal);
    document.getElementById("btnCancelSection").addEventListener("click", closeSectionModal);
    document.getElementById("sectionForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const secName = document.getElementById("sectionInputName").value.trim();
      if (!secName) return;
      const key = "SEC_" + secName.toUpperCase().replace(/[^A-Z0-9]+/g, "_");
      if (!state.customSections) state.customSections = {};
      state.customSections[key] = secName;

      const roleSel = document.getElementById("empInputRole");
      if (roleSel && !Array.from(roleSel.options).some((o) => o.value === secName)) {
        const opt = document.createElement("option");
        opt.value = secName;
        opt.textContent = secName;
        roleSel.appendChild(opt);
      }

      document.getElementById("sectionInputName").value = "";
      saveState();
      renderAll();
      renderSectionsManagerList();
      showToast(`Seção "${secName}" criada!`);
    });

    // Modal de Colaborador
    document.getElementById("btnAddEmployee").addEventListener("click", () => openEmployeeModal(null));
    const closeEmpModal = () => document.getElementById("employeeModal").classList.add("hidden");
    document.getElementById("btnCloseEmployeeModal").addEventListener("click", closeEmpModal);
    document.getElementById("btnCancelEmployee").addEventListener("click", closeEmpModal);

    document.getElementById("employeeForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const id = document.getElementById("empInputId").value.trim();
      const name = document.getElementById("empInputName").value.trim();
      const role = document.getElementById("empInputRole").value;
      const allowGroupForRole = ["Suporte Técnico", "Folguista", "Retenção"].includes(role);
      const group = allowGroupForRole ? document.getElementById("empInputGroup").value : "";
      const customSecKey = Object.keys(state.customSections || {}).find((k) => state.customSections[k] === role);
      const isPJ = Boolean(customSecKey) || ["Suporte Técnico PJ", "Estágio suporte", "Estágio SAC", "CS", "Retenção"].includes(role);
      const section =
        customSecKey ? customSecKey :
        role === "Suporte Técnico PJ" ? "PJ" :
        role === "Estágio suporte" || role === "Estágio SAC" ? "ESTAGIO" :
        role === "CS" || role === "Retenção" ? "CS" : "HELPDESK";
      if (!name) return;

      if (id) {
        const emp = state.employees.find((x) => x.id === id);
        if (emp) {
          emp.name = name;
          emp.role = role || "Suporte Técnico";
          emp.group = group;
          emp.isPJ = isPJ;
          emp.section = section;
        }
        showToast(`Dados de ${name} atualizados!`);
      } else {
        const newId = "emp_" + Date.now();
        state.employees.push({ id: newId, name, role: role || "Suporte Técnico", group, isPJ, section });
        state.assignments[newId] = {};
        showToast(`Colaborador ${name} adicionado em ${section}!`);
      }

      const secOrder = { HELPDESK: 1, PJ: 2, ESTAGIO: 3, CS: 4 };
      state.employees.sort((a, b) => {
        const sa = secOrder[a.section || (a.isPJ ? "PJ" : "HELPDESK")] || 9;
        const sb = secOrder[b.section || (b.isPJ ? "PJ" : "HELPDESK")] || 9;
        return sa - sb;
      });
      closeEmpModal();
      saveState();
      renderAll();
    });

    // Modal de Edição / Criação de Horários (H1–H4...)
    document.getElementById("btnQuickEditShiftsFromBar").addEventListener("click", () => openShiftModal(0));
    document.getElementById("btnAddShift").addEventListener("click", () => openShiftModal(-1));

    document.getElementById("shiftSelectExisting").addEventListener("change", (e) => {
      populateShiftModalFields(Number(e.target.value));
    });

    ["shiftInputStart", "shiftInputBreakStart", "shiftInputBreakEnd", "shiftInputEnd"].forEach((fieldId) => {
      document.getElementById(fieldId).addEventListener("input", updateShiftModalPreview);
    });

    document.querySelectorAll('input[name="shiftCategory"]').forEach((rad) => {
      rad.addEventListener("change", () => {
        const isSpec = rad.value === "ESPECIAL" && rad.checked;
        document.getElementById("shiftNoteGroup").style.display = isSpec ? "" : "none";
        document.getElementById("shiftTimesGroup").style.display = isSpec ? "none" : "";
      });
    });

    const closeShiftModal = () => document.getElementById("shiftModal").classList.add("hidden");
    document.getElementById("btnCloseShiftModal").addEventListener("click", closeShiftModal);
    document.getElementById("btnCancelShift").addEventListener("click", closeShiftModal);

    document.getElementById("shiftForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const editIdx = Number(document.getElementById("shiftEditIndex").value);
      const code = document.getElementById("shiftInputCode").value.trim().toUpperCase();
      const start = document.getElementById("shiftInputStart").value;
      const breakStart = document.getElementById("shiftInputBreakStart").value;
      const breakEnd = document.getElementById("shiftInputBreakEnd").value;
      const end = document.getElementById("shiftInputEnd").value;
      const catEl = document.querySelector('input[name="shiftCategory"]:checked');
      const category = catEl ? catEl.value : "HELPDESK";
      const note = category === "ESPECIAL" ? document.getElementById("shiftInputNote").value.trim() : "";
      const countsAsOff = category === "ESPECIAL" ? document.getElementById("shiftCountsAsOff").checked : false;

      if (!code) return;
      if (category !== "ESPECIAL" && (!start || !end)) return;

      if (getOffByCode(code)) {
        alert(`A sigla "${code}" é reservada para folgas/ausências!`);
        return;
      }

      const duplicateIdx = state.shifts.findIndex((s) => s.code === code);
      if (duplicateIdx !== -1 && duplicateIdx !== editIdx) {
        alert(`Já existe outro turno com a sigla "${code}"!`);
        return;
      }

      if (editIdx >= 0 && state.shifts[editIdx]) {
        const oldCode = state.shifts[editIdx].code;
        state.shifts[editIdx] = Object.assign({}, state.shifts[editIdx], { code, category, note, countsAsOff, start, breakStart, breakEnd, end });

        if (oldCode !== code) {
          Object.keys(state.assignments).forEach((empId) => {
            Object.keys(state.assignments[empId]).forEach((dt) => {
              if (state.assignments[empId][dt] === oldCode) {
                state.assignments[empId][dt] = code;
              }
            });
          });
          if (state.activeBrush === oldCode) state.activeBrush = code;
        }
        showToast(`Turno ${code} atualizado para ${start} às ${end}!`);
      } else {
        state.shifts.push({ code, category, note, countsAsOff, start, breakStart, breakEnd, end });
        showToast(`Novo turno ${code} criado!`);
      }

      closeShiftModal();
      saveState();
      renderAll();
    });

    // Backup JSON e Reset
    document.getElementById("btnExportJson").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `backup_escala_cst_${state.currentYear}_${pad2(state.currentMonth + 1)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    document.getElementById("inputImportJson").addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const imported = JSON.parse(reader.result);
          if (!imported.employees || !imported.shifts) throw new Error("Formato inválido");
          state = Object.assign({ homeOfficeDays: {}, homeOfficeCells: {} }, imported);
          saveState();
          renderAll();
          showToast("Backup importado com sucesso!");
        } catch (err) {
          alert("Não foi possível importar o arquivo JSON selecionado.");
        }
      };
      reader.readAsText(file);
      e.target.value = "";
    });

    document.getElementById("btnResetFactory").addEventListener("click", () => {
      if (!confirm("Restaurar a escala exemplo padrão da CST Internet (Dezembro 2026)?")) return;
      state = createFactoryState();
      saveState();
      renderAll();
      showToast("Escala exemplo CST Internet restaurada!");
    });

    // Fechar popovers
    document.getElementById("btnClosePopover").addEventListener("click", closeCellPopover);
    document.getElementById("btnCloseDayPopover").addEventListener("click", closeDayPopover);

    document.addEventListener("click", (e) => {
      const pop = document.getElementById("cellPopover");
      if (!pop.classList.contains("hidden") && !pop.contains(e.target)) {
        closeCellPopover();
      }
      const dayPop = document.getElementById("dayHeaderPopover");
      if (!dayPop.classList.contains("hidden") && !dayPop.contains(e.target)) {
        closeDayPopover();
      }
    });

    // Menu de contexto (Botão Direito -> Adicionar uma nota)
    const ctxMenu = document.getElementById("cellContextMenu");
    document.getElementById("btnContextAddNote").addEventListener("click", () => {
      const empId = ctxMenu.getAttribute("data-ctx-emp");
      const dateStr = ctxMenu.getAttribute("data-ctx-date");
      ctxMenu.classList.add("hidden");
      if (!empId || !dateStr) return;
      const emp = state.employees.find((e) => e.id === empId);
      const key = `${empId}|${dateStr}`;
      document.getElementById("cellNoteKey").value = key;
      document.getElementById("cellNoteModalTitle").textContent = `Observação — ${emp ? emp.name : ""} (${formatShortBR(dateStr)})`;
      const rawNote = state.cellNotes && state.cellNotes[key];
      const inp = document.getElementById("cellNoteInput");
      inp.value = typeof rawNote === "string" ? rawNote : (rawNote && rawNote.text) || "";
      inp.readOnly = false;
      const vGroup = document.getElementById("cellNoteViewersGroup");
      const vList = document.getElementById("cellNoteViewersList");
      vGroup.style.display = "";
      const allUsers = JSON.parse(localStorage.getItem("cst_escala_users_v1") || "[]").filter((u) => !u.isAdmin);
      const selectedViewers = (rawNote && typeof rawNote === "object" && Array.isArray(rawNote.viewers)) ? rawNote.viewers : [];
      vList.innerHTML = allUsers.length === 0
        ? `<span style="font-size:0.78rem; color:var(--text-secondary);">Nenhum usuário padrão cadastrado.</span>`
        : allUsers.map((u) => `
            <label class="toggle-label" style="color:var(--text-primary); font-weight:600;">
              <input type="checkbox" class="note-viewer-chk" value="${escapeHtml(u.username)}" ${selectedViewers.includes(u.username) ? "checked" : ""} />
              ${escapeHtml(u.username)}
            </label>
          `).join("");
      document.getElementById("btnDeleteCellNote").style.display = "";
      document.querySelector('#cellNoteForm button[type="submit"]').style.display = "";
      document.getElementById("btnCancelCellNote").textContent = "Cancelar";
      document.getElementById("cellNoteModal").classList.remove("hidden");
      setTimeout(() => document.getElementById("cellNoteInput").focus(), 50);
    });
    document.addEventListener("click", () => ctxMenu.classList.add("hidden"));

    // Modal de Observação / Aviso no Horário (Botão Direito)
    const closeCellNote = () => document.getElementById("cellNoteModal").classList.add("hidden");
    document.getElementById("btnCloseCellNoteModal").addEventListener("click", closeCellNote);
    document.getElementById("btnCancelCellNote").addEventListener("click", closeCellNote);
    document.getElementById("btnDeleteCellNote").addEventListener("click", () => {
      const k = document.getElementById("cellNoteKey").value;
      if (state.cellNotes && k) delete state.cellNotes[k];
      closeCellNote();
      saveState();
      renderAll();
      showToast("Observação removida.");
    });
    document.getElementById("cellNoteForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const k = document.getElementById("cellNoteKey").value;
      const txt = document.getElementById("cellNoteInput").value.trim();
      if (!state.cellNotes) state.cellNotes = {};
      if (txt) {
        const viewers = Array.from(document.querySelectorAll(".note-viewer-chk:checked")).map((c) => c.value);
        state.cellNotes[k] = { text: txt, viewers };
        showToast("Observação salva no horário!");
      } else {
        delete state.cellNotes[k];
      }
      closeCellNote();
      saveState();
      renderAll();
    });

    // Minimizar / Expandir barra de Modo de Edição
    const btnToggleToolbar = document.getElementById("btnToggleToolbar");
    const toolbarCard = document.getElementById("toolbarCard");
    if (btnToggleToolbar && toolbarCard) {
      btnToggleToolbar.addEventListener("click", () => {
        const isMin = toolbarCard.classList.toggle("toolbar-minimized");
        const brushEl = document.getElementById("brushToolbar");
        const optsEl = toolbarCard.querySelector(".toolbar-options");
        const minLabel = document.getElementById("toolbarMinimizedLabel");
        if (brushEl) brushEl.style.display = isMin ? "none" : "";
        if (optsEl) optsEl.style.display = isMin ? "none" : "";
        if (minLabel) minLabel.style.display = isMin ? "inline-block" : "none";
        btnToggleToolbar.textContent = isMin ? "Expandir" : "Minimizar";
      });
    }

    document.addEventListener("keyup", (e) => {
      if (e.key === heldShiftKey) heldShiftKey = null;
    });
    document.addEventListener("mouseup", () => {
      isPaintingMouse = false;
    });
    window.addEventListener("blur", () => {
      heldShiftKey = null;
      isPaintingMouse = false;
    });

    // Atalhos de Teclado Rápidos (incluindo Ctrl+Z)
    document.addEventListener("keydown", (e) => {
      const tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        performUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) {
        e.preventDefault();
        performRedo();
        return;
      }
      if (!document.getElementById("violationModal").classList.contains("hidden")) {
        if (e.key === "Escape") closeViolation();
        return;
      }
      if (!document.getElementById("loneH4Modal").classList.contains("hidden")) {
        if (e.key === "Escape") closeLoneH4();
        return;
      }
      if (e.key === "Escape") {
        closeCellPopover();
        closeDayPopover();
        return;
      }
      if (e.key.toUpperCase() === "H" && hoveredHeaderDate && !document.body.classList.contains("read-only-mode")) {
        e.preventDefault();
        if (!state.homeOfficeCells) state.homeOfficeCells = {};
        const hdEmps = state.employees.filter((emp) => isHelpDeskNormal(emp));
        const allActive = hdEmps.length > 0 && hdEmps.every((emp) => state.homeOfficeCells[`${emp.id}|${hoveredHeaderDate}`]);
        hdEmps.forEach((emp) => {
          const key = `${emp.id}|${hoveredHeaderDate}`;
          if (allActive) {
            delete state.homeOfficeCells[key];
          } else {
            state.homeOfficeCells[key] = true;
          }
        });
        saveState();
        renderAll();
        showToast(allActive ? `Home Office removido do HelpDesk em ${formatShortBR(hoveredHeaderDate)}.` : `Home Office aplicado ao HelpDesk em ${formatShortBR(hoveredHeaderDate)}!`);
        return;
      }
      if (["1", "2", "3", "4", "5", "6", "7", "8", "9"].includes(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        heldShiftKey = e.key;
      }
      const targetCell = hoveredCell || selectedCell;
      if (!targetCell) return;

      const { empId, dateStr } = targetCell;
      const keyUpper = e.key.toUpperCase();

      if (["1", "2", "3", "4", "5", "6", "7", "8", "9"].includes(e.key)) {
        const sh = getShiftByCode("H" + e.key);
        if (sh) {
          e.preventDefault();
          attemptAssignCell(empId, dateStr, sh.code);
        }
      } else if (keyUpper === "R") {
        e.preventDefault();
        attemptAssignCell(empId, dateStr, "R");
      } else if (keyUpper === "D") {
        e.preventDefault();
        attemptAssignCell(empId, dateStr, "DO");
      } else if (keyUpper === "F") {
        e.preventDefault();
        attemptAssignCell(empId, dateStr, "RF");
      } else if (keyUpper === "H") {
        e.preventDefault();
        setCellHomeOffice(empId, dateStr, !isCellHomeOffice(empId, dateStr));
        renderAll();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        attemptAssignCell(empId, dateStr, "");
      } else if (["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"].includes(e.key)) {
        e.preventDefault();
        navigateSelectedCell(e.key);
      }
    });
  }

  function navigateSelectedCell(arrowKey) {
    if (!selectedCell) return;
    const days = getVisibleDays(state.currentYear, state.currentMonth, state.fullWeeks);
    const empIdx = state.employees.findIndex((e) => e.id === selectedCell.empId);
    const dayIdx = days.findIndex((d) => d.iso === selectedCell.dateStr);
    if (empIdx < 0 || dayIdx < 0) return;

    let nextEmpIdx = empIdx;
    let nextDayIdx = dayIdx;
    if (arrowKey === "ArrowRight") nextDayIdx = Math.min(days.length - 1, dayIdx + 1);
    if (arrowKey === "ArrowLeft") nextDayIdx = Math.max(0, dayIdx - 1);
    if (arrowKey === "ArrowDown") nextEmpIdx = Math.min(state.employees.length - 1, empIdx + 1);
    if (arrowKey === "ArrowUp") nextEmpIdx = Math.max(0, empIdx - 1);

    selectedCell = {
      empId: state.employees[nextEmpIdx].id,
      dateStr: days[nextDayIdx].iso
    };
    closeCellPopover();
    renderAll();
  }

  const BRAZIL_HOLIDAYS_FALLBACK = {
    2026: ["2026-01-01","2026-02-17","2026-04-03","2026-04-21","2026-05-01","2026-06-04","2026-09-07","2026-10-12","2026-11-02","2026-11-15","2026-11-20","2026-12-25"],
    2027: ["2027-01-01","2027-02-09","2027-03-26","2027-04-21","2027-05-01","2027-05-27","2027-09-07","2027-10-12","2027-11-02","2027-11-15","2027-11-20","2027-12-25"],
    2028: ["2028-01-01","2028-02-29","2028-04-14","2028-04-21","2028-05-01","2028-06-15","2028-09-07","2028-10-12","2028-11-02","2028-11-15","2028-11-20","2028-12-25"]
  };

  function applyHolidayRFForNonHelpDesk() {
    if (!state.holidays) return;
    if (!state.holidayPrevAssignments) state.holidayPrevAssignments = {};
    Object.keys(state.holidays).forEach((iso) => {
      if (!state.holidays[iso]) return;
      state.employees.forEach((emp) => {
        if (isHelpDeskNormal(emp)) return;
        if (!state.assignments[emp.id]) state.assignments[emp.id] = {};
        const cur = state.assignments[emp.id][iso];
        if (cur !== "FE" && cur !== "RF") {
          const key = `${emp.id}|${iso}`;
          if (!(key in state.holidayPrevAssignments)) {
            state.holidayPrevAssignments[key] = cur || "";
          }
          state.assignments[emp.id][iso] = "RF";
        }
      });
    });
  }

  function restoreHolidayForDate(dateStr) {
    if (!state.holidayPrevAssignments) return;
    state.employees.forEach((emp) => {
      if (isHelpDeskNormal(emp)) return;
      const key = `${emp.id}|${dateStr}`;
      if (key in state.holidayPrevAssignments) {
        const prev = state.holidayPrevAssignments[key];
        if (!state.assignments[emp.id]) state.assignments[emp.id] = {};
        if (prev) {
          state.assignments[emp.id][dateStr] = prev;
        } else {
          delete state.assignments[emp.id][dateStr];
        }
        delete state.holidayPrevAssignments[key];
      }
    });
  }

  function loadHolidaysForYear(year) {
    if (!state.loadedHolidayYears) state.loadedHolidayYears = {};
    if (state.loadedHolidayYears[year]) return;

    fetch(`https://brasilapi.com.br/api/feriados/v1/${year}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) {
          list.forEach((item) => {
            if (item && item.date) state.holidays[item.date] = true;
          });
          state.loadedHolidayYears[year] = true;
          applyHolidayRFForNonHelpDesk();
          saveState();
          renderAll();
          showToast(`Feriados nacionais de ${year} carregados automaticamente!`);
        } else {
          throw new Error("empty");
        }
      })
      .catch(() => {
        const fb = BRAZIL_HOLIDAYS_FALLBACK[year];
        if (fb) {
          fb.forEach((dt) => { state.holidays[dt] = true; });
          state.loadedHolidayYears[year] = true;
          applyHolidayRFForNonHelpDesk();
          saveState();
          renderAll();
        }
      });
  }

  function initLoginGate() {
    const AUTH_KEY = "cst_escala_auth_user";
    const USERS_KEY = "cst_escala_users_v1";
    const overlay = document.getElementById("loginOverlay");
    const form = document.getElementById("loginForm");
    const errEl = document.getElementById("loginError");
    const btnLogout = document.getElementById("btnLogout");
    const btnSettings = document.getElementById("btnOpenSettings");
    if (!overlay || !form) return;

    const loadUsers = () => {
      try {
        const raw = localStorage.getItem(USERS_KEY);
        if (raw) {
          const arr = JSON.parse(raw);
          if (Array.isArray(arr) && arr.length > 0) {
            const adm = arr.find((u) => u.username === "admin" || u.username === "Gestor");
            if (adm) {
              if (adm.username === "Gestor") adm.username = "admin";
              if (adm.password === "admin") adm.password = "abube12345";
              localStorage.setItem(USERS_KEY, JSON.stringify(arr));
            }
            if (!arr.some((u) => u.username === "Suzianne.tormann")) {
              arr.push({ username: "Suzianne.tormann", password: "1234", isAdmin: true, canEdit: true });
              localStorage.setItem(USERS_KEY, JSON.stringify(arr));
            }
            return arr;
          }
        }
      } catch (e) {}
      return [
        { username: "admin", password: "abube12345", isAdmin: true, canEdit: true },
        { username: "Suzianne.tormann", password: "1234", isAdmin: true, canEdit: true }
      ];
    };

    const saveUsers = (arr) => {
      localStorage.setItem(USERS_KEY, JSON.stringify(arr));
    };

    const getLoggedUserObj = () => {
      const uname = sessionStorage.getItem(AUTH_KEY);
      if (!uname) return null;
      return loadUsers().find((u) => u.username === uname) || null;
    };

    const applyPermissions = (userObj) => {
      const canEdit = Boolean(userObj && (userObj.isAdmin || userObj.canEdit));
      const isAdmin = Boolean(userObj && userObj.isAdmin);
      if (btnSettings) btnSettings.style.display = isAdmin ? "" : "none";
      document.body.classList.toggle("read-only-mode", !canEdit);
      ["btnAddEmployee", "btnNewSection", "btnOpenShiftManager", "btnClearMonth"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.style.display = canEdit ? "" : "none";
      });
      ["btnExportExcel", "btnPrint"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.style.display = isAdmin ? "" : "none";
      });
    };

    const checkAuth = () => {
      const userObj = getLoggedUserObj();
      const lbl = document.getElementById("loggedUserLabel");
      if (userObj) {
        if (lbl) lbl.textContent = userObj.username;
        applyPermissions(userObj);
        overlay.classList.add("hidden");
      } else {
        overlay.classList.remove("hidden");
        setTimeout(() => document.getElementById("loginUser").focus(), 50);
      }
    };

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const u = document.getElementById("loginUser").value.trim();
      const p = document.getElementById("loginPass").value;
      const found = loadUsers().find((usr) => usr.username === u && usr.password === p);
      if (found) {
        errEl.classList.add("hidden");
        sessionStorage.setItem(AUTH_KEY, found.username);
        const lbl = document.getElementById("loggedUserLabel");
        if (lbl) lbl.textContent = found.username;
        applyPermissions(found);
        overlay.classList.add("hidden");
        renderAll();
      } else {
        errEl.classList.remove("hidden");
      }
    });

    if (btnLogout) {
      btnLogout.addEventListener("click", () => {
        sessionStorage.removeItem(AUTH_KEY);
        document.getElementById("loginPass").value = "";
        errEl.classList.add("hidden");
        checkAuth();
      });
    }

    // Modal de Configurações (Usuários)
    const renderUsersTable = () => {
      const tbody = document.getElementById("usersListTbody");
      if (!tbody) return;
      const users = loadUsers();
      const currentLogged = getLoggedUserObj();
      const isSuperAdmin = Boolean(currentLogged && currentLogged.username === "admin");
      tbody.innerHTML = users
        .map(
          (usr, idx) => {
            const isOtherAdmin = !isSuperAdmin && usr.isAdmin && currentLogged && usr.username !== currentLogged.username;
            const passDisplay = isOtherAdmin ? "••••••" : escapeHtml(usr.password);
            const canDeleteUser = usr.username !== "admin" && (isSuperAdmin || !usr.isAdmin);
            const canEditUser = isSuperAdmin || !usr.isAdmin;
            return `
          <tr>
            <td style="font-weight:800; color:#FFF;">${escapeHtml(usr.username)}${usr.isAdmin ? ' <span style="font-size:0.68rem; color:#F2541B;">(Gestor)</span>' : ""}</td>
            <td style="font-family:monospace; color:#CBD5E1;">${passDisplay}</td>
            <td>
              <button type="button" class="btn btn-sm ${usr.canEdit ? "btn-primary" : "btn-outline"}" data-toggle-edit-user="${idx}" ${usr.isAdmin ? "disabled" : ""} title="Alternar permissão de editar a escala">
                ${usr.canEdit ? icon("pencil", 13) : icon("eye", 13)} ${usr.canEdit ? "Pode Editar" : "Somente Leitura"}
              </button>
            </td>
            <td>
              <div style="display:inline-flex; gap:5px; align-items:center;">
                ${canEditUser ? `<button type="button" class="btn btn-outline btn-sm" data-edit-user="${idx}" title="Alterar nome ou senha">${icon("pencil", 13)}</button>` : ""}
                ${canDeleteUser ? `<button type="button" class="btn btn-danger-soft btn-sm" data-del-user="${idx}" title="Excluir usuário">${icon("trash-2", 13)}</button>` : (!canEditUser ? "--" : "")}
              </div>
            </td>
          </tr>
        `;
          }
        )
        .join("");

      tbody.querySelectorAll("[data-toggle-edit-user]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const i = Number(btn.getAttribute("data-toggle-edit-user"));
          const arr = loadUsers();
          if (arr[i] && !arr[i].isAdmin) {
            arr[i].canEdit = !arr[i].canEdit;
            saveUsers(arr);
            renderUsersTable();
          }
        });
      });

      tbody.querySelectorAll("[data-edit-user]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const i = Number(btn.getAttribute("data-edit-user"));
          const arr = loadUsers();
          const u = arr[i];
          if (!u) return;
          document.getElementById("editUserIdx").value = String(i);
          document.getElementById("newUserName").value = u.username;
          document.getElementById("newUserPass").value = u.password;
          document.getElementById("newUserIsAdmin").checked = Boolean(u.isAdmin);
          document.querySelector("#newUserModal .modal-title").textContent = `Editar Usuário (${u.username})`;
          document.getElementById("newUserModal").classList.remove("hidden");
          setTimeout(() => document.getElementById("newUserName").focus(), 50);
        });
      });

      tbody.querySelectorAll("[data-del-user]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const i = Number(btn.getAttribute("data-del-user"));
          const arr = loadUsers();
          if (arr[i] && arr[i].username !== "admin" && confirm(`Excluir usuário "${arr[i].username}"?`)) {
            arr.splice(i, 1);
            saveUsers(arr);
            renderUsersTable();
          }
        });
      });
    };

    if (btnSettings) {
      btnSettings.addEventListener("click", () => {
        renderUsersTable();
        renderRequestsList();
        document.getElementById("settingsModal").classList.remove("hidden");
      });
    }

    // Alternar abas dentro de Configurações (Usuários / Solicitações)
    const tabUsers = document.getElementById("tabSettingsUsers");
    const tabReqs = document.getElementById("tabSettingsRequests");
    const paneUsers = document.getElementById("settingsPaneUsers");
    const paneReqs = document.getElementById("settingsPaneRequests");

    tabUsers.addEventListener("click", () => {
      tabUsers.className = "btn btn-primary";
      tabReqs.className = "btn btn-dark";
      paneUsers.style.display = "";
      paneReqs.style.display = "none";
    });
    tabReqs.addEventListener("click", () => {
      tabReqs.className = "btn btn-primary";
      tabUsers.className = "btn btn-dark";
      paneReqs.style.display = "";
      paneUsers.style.display = "none";
      renderRequestsList();
    });

    const REQ_KEY = "cst_escala_requests_v1";
    const loadRequests = () => {
      try {
        const raw = localStorage.getItem(REQ_KEY);
        return raw ? JSON.parse(raw) : [];
      } catch (e) { return []; }
    };
    const saveRequests = (arr) => localStorage.setItem(REQ_KEY, JSON.stringify(arr));

    const updatePendingBadge = () => {
      const count = loadRequests().filter((r) => r.status === "PENDENTE").length;
      const badge = document.getElementById("reqPendingBadge");
      if (badge) {
        badge.textContent = String(count);
        badge.style.display = count > 0 ? "" : "none";
      }
    };

    const renderRequestsList = () => {
      updatePendingBadge();
      const container = document.getElementById("requestsListContainer");
      const list = loadRequests();
      if (list.length === 0) {
        container.innerHTML = `<div style="color:var(--text-secondary); font-size:0.85rem;">Nenhuma solicitação de folga enviada ainda.</div>`;
        return;
      }
      container.innerHTML = list.map((r, idx) => {
        const isPending = r.status === "PENDENTE";
        const statusColor = r.status === "PENDENTE" ? "#FCD34D" : r.status.startsWith("APROVADA") ? "#86EFAC" : "#FCA5A5";
        return `
          <div style="background:#0F131B; border:1px solid var(--border-light); border-radius:8px; padding:12px 14px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
              <strong style="color:#FFF; font-size:0.9rem;">${escapeHtml(r.empName)} &mdash; Dia ${formatShortBR(r.date)}</strong>
              <span style="font-size:0.74rem; font-weight:800; color:${statusColor};">${escapeHtml(r.status)}</span>
            </div>
            <div style="font-size:0.8rem; color:var(--text-secondary); margin-bottom:6px;">
              <strong>Horário alternativo:</strong> ${escapeHtml(r.altShift || "Não informado")}
              ${r.note ? `<br/><strong>Observação:</strong> ${escapeHtml(r.note)}` : ""}
            </div>
            ${isPending ? `
              <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center; margin-top:8px;">
                <select class="form-input" data-req-code="${idx}" style="width:auto; padding:5px 10px; font-size:0.8rem;">
                  <option value="R">R (Repouso)</option>
                  <option value="RF">RF (Repouso Feriado)</option>
                  <option value="C">C (Compensação)</option>
                  <option value="FBH">FBH (Banco de Horas)</option>
                  ${((r.altShift || "").match(/^(H\d+)/)) ? `<option value="${RegExp.$1}">${escapeHtml(r.altShift)} (Alternativo)</option>` : ""}
                </select>
                <button type="button" class="btn btn-primary btn-sm" data-req-accept="${idx}">Aceitar e Aplicar na Escala</button>
                <button type="button" class="btn btn-danger-soft btn-sm" data-req-reject="${idx}">Recusar</button>
              </div>
            ` : ""}
          </div>
        `;
      }).join("");

      container.querySelectorAll("[data-req-accept]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const i = Number(btn.getAttribute("data-req-accept"));
          const arr = loadRequests();
          const req = arr[i];
          if (!req) return;
          const sel = container.querySelector(`[data-req-code="${i}"]`);
          const chosenCode = sel ? sel.value : "R";
          pushUndoSnapshot();
          setAssignmentRaw(req.empId, req.date, chosenCode);
          req.status = `APROVADA (${chosenCode})`;
          saveRequests(arr);
          renderAll();
          renderRequestsList();
          showToast(`Solicitação de ${req.empName} aceita (${chosenCode} aplicado em ${formatShortBR(req.date)})!`);
        });
      });

      container.querySelectorAll("[data-req-reject]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const i = Number(btn.getAttribute("data-req-reject"));
          const arr = loadRequests();
          if (arr[i]) {
            arr[i].status = "RECUSADA";
            saveRequests(arr);
            renderRequestsList();
            showToast("Solicitação recusada.");
          }
        });
      });
    };

    document.getElementById("btnClearRequests").addEventListener("click", () => {
      if (!confirm("Deseja limpar todo o histórico de solicitações?")) return;
      saveRequests([]);
      renderRequestsList();
      showToast("Solicitações limpas.");
    });

    // Modal Solicitar Folga (Usuário Padrão)
    const closeDayOffReq = () => document.getElementById("dayOffRequestModal").classList.add("hidden");
    document.getElementById("btnCloseDayOffReqModal").addEventListener("click", closeDayOffReq);
    document.getElementById("btnCancelDayOffReq").addEventListener("click", closeDayOffReq);
    document.getElementById("btnRequestDayOff").addEventListener("click", () => {
      const empSel = document.getElementById("reqEmpId");
      empSel.innerHTML = state.employees.map((e) => `<option value="${e.id}">${escapeHtml(e.name)}</option>`).join("");
      const shiftSel = document.getElementById("reqAltShift");
      const hdShifts = state.shifts.filter((s) => ["H1", "H2", "H3", "H4"].includes(s.code));
      shiftSel.innerHTML = hdShifts.map((s) => `<option value="${s.code} (${s.start} - ${s.end})">${s.code} (${s.start} - ${s.end})</option>`).join("") +
        `<option value="Outro horário (ver observações)">Outro horário, especificar nas observações.</option>`;
      document.getElementById("reqDate").value = "";
      document.getElementById("reqNote").value = "";
      document.getElementById("dayOffRequestModal").classList.remove("hidden");
    });
    document.getElementById("dayOffRequestForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const empId = document.getElementById("reqEmpId").value;
      const emp = state.employees.find((x) => x.id === empId);
      const date = document.getElementById("reqDate").value;
      const altShift = document.getElementById("reqAltShift").value;
      const note = document.getElementById("reqNote").value.trim();
      if (!empId || !date) return;
      const arr = loadRequests();
      arr.unshift({
        empId,
        empName: emp ? emp.name : "",
        date,
        altShift,
        note,
        status: "PENDENTE"
      });
      saveRequests(arr);
      updatePendingBadge();
      closeDayOffReq();
      showToast("Solicitação de folga enviada para o gestor!");
    });
    updatePendingBadge();
    const closeSettings = () => document.getElementById("settingsModal").classList.add("hidden");
    document.getElementById("btnCloseSettingsModal").addEventListener("click", closeSettings);

    const closeNewUser = () => document.getElementById("newUserModal").classList.add("hidden");
    document.getElementById("btnOpenNewUserModal").addEventListener("click", () => {
      document.getElementById("editUserIdx").value = "-1";
      document.querySelector("#newUserModal .modal-title").textContent = "Criar Novo Usuário";
      document.getElementById("newUserName").value = "";
      document.getElementById("newUserPass").value = "";
      document.getElementById("newUserIsAdmin").checked = false;
      document.getElementById("newUserModal").classList.remove("hidden");
      setTimeout(() => document.getElementById("newUserName").focus(), 50);
    });
    document.getElementById("btnCloseNewUserModal").addEventListener("click", closeNewUser);
    document.getElementById("btnCancelNewUser").addEventListener("click", closeNewUser);

    document.getElementById("newUserForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const editIdx = Number(document.getElementById("editUserIdx").value);
      const uname = document.getElementById("newUserName").value.trim();
      const upass = document.getElementById("newUserPass").value;
      const isAdmin = document.getElementById("newUserIsAdmin").checked;
      if (!uname || !upass) return;
      const arr = loadUsers();
      const dupIdx = arr.findIndex((x) => x.username === uname);
      if (dupIdx !== -1 && dupIdx !== editIdx) {
        alert("Este usuário já existe!");
        return;
      }
      if (editIdx >= 0 && arr[editIdx]) {
        const canEdit = isAdmin ? true : Boolean(arr[editIdx].canEdit);
        arr[editIdx] = Object.assign({}, arr[editIdx], { username: uname, password: upass, isAdmin, canEdit });
        showToast(`Usuário "${uname}" atualizado!`);
      } else {
        arr.push({ username: uname, password: upass, isAdmin, canEdit: isAdmin });
        showToast(`Usuário "${uname}" criado!`);
      }
      saveUsers(arr);
      closeNewUser();
      renderUsersTable();
    });

    checkAuth();
  }

  function applyDec2026ImageSchedule() {
    if (state.dec2026ImageApplied) return;
    const decGrid = {
      emp_1: ["H2","H2","H2","H2","R","DO","H1","H1","H1","H1","R","H4","H4","H1","R","R","H1","H1","H1","H4","R","H1","H1","H1","H1","H4","R","H1","H1","H1","R","R","H1","H1"],
      emp_2: ["H4","H4","H4","R","H4","H4","H4","RF","H4","H4","H4","H2","R","H1","H1","R","R","H1","H1","H3","H4","R","H4","H2","H2","H3","R","H4","H4","H4","R","R","H2","H3"],
      emp_3: ["H4","R","H4","H4","H4","H4","H2","RF","H2","H4","R","H1","H1","H4","H4","H4","R","R","H4","H1","H4","H4","R","H3","H3","H4","R","H1","H1","H1","R","R","H1","H4"],
      emp_4: ["R","H4","H2","H2","H1","H1","R","H2","H4","R","H4","H4","H4","H4","R","H1","H4","H4","R","R","H1","H1","H1","R","R","H1","H1","H4","H4","R","H1","H1","H4","R"],
      emp_5: ["H1","R","H1","H1","H2","H2","R","H4","H5","H1","H1","H5","R","R","H1","H1","H4","H2","R","R","H2","H2","H2","R","R","H2","H3","H3","R","H4","H2","H2","H3","R"],
      emp_6: ["H2","H2","R","H4","H5","R","H4","H4","H2","H2","H2","R","H2","R","H4","H4","H2","H2","H2","R","H1","H1","H1","R","R","H1","H4","R","H3","H3","H3","H3","H4","R"],
      emp_7: ["H11","H11","H11","H11","H7","R","H11","RF","H11","H11","H11","H7","R","H7","R","H7","H7","H7","H11","R","H7","H7","H7","H8","RF","R","R","H7","H7","H7","H8","RF","R","R"],
      emp_8: ["H8","H8","H8","H8","C","R","H8","RF","H8","H8","H8","C","R","H8","H8","H8","H8","H8","C","R","H8","H8","H8","H8","RF","R","R","H8","H8","H8","H8","RF","R","R"],
      emp_9: ["H9","H9","H9","H9","C","R","H9","RF","H9","H9","H9","C","R","H9","H9","H9","H9","H9","C","R","H9","H9","H9","H8","RF","R","R","H9","H9","H9","H8","RF","R","R"],
      emp_10: ["H10","H10","H10","H10","C","R","H10","RF","H10","H10","H10","C","R","H10","H10","H10","H10","H10","C","R","H10","H10","H10","H8","RF","R","R","H10","H10","H10","H8","RF","R","R"],
      emp_11: ["H6","H6","H6","H6","H7","R","H6","RF","H6","H6","H6","FBH","R","H6","H6","H6","H6","H6","R","R","H6","H6","H6","H8","RF","R","R","H6","H6","H6","H8","RF","R","R"],
      emp_12: ["H5","H5","H5","H5","H7","R","H6","RF","H6","H6","H6","H7","R","R","H5","H5","H5","H5","H11","R","H6","H6","H6","H8","RF","R","R","","","","","","",""],
      emp_13: ["H6","H6","H6","H6","FBH","R","H5","RF","H5","H5","H5","H7","R","H7","H6","H6","H6","H6","R","R","H5","H5","H5","H8","RF","R","R","H6","H6","H6","H8","RF","R","R"],
      emp_14: ["H5","H5","H5","H5","FBH","R","H5","RF","H6","H6","H6","FBH","R","R","H5","H5","H5","H5","H11","R","H6","H6","H6","H8","RF","R","R","H5","H5","H5","H8","RF","R","R"],
      emp_15: ["H5","H5","H5","H5","FBH","R","H5","RF","FBH","H5","H5","H7","R","H5","H5","H5","H5","H5","R","R","H5","H5","H5","H8","RF","R","R","H5","H5","H5","H8","RF","R","R"],
      emp_16: ["H11","H11","H11","H11","H7","R","H11","RF","H11","H11","H11","FBH","R","R","H7","H7","H7","H7","H11","R","H7","H7","H7","H8","RF","R","R","H7","H7","H7","H8","RF","R","R"],
      emp_17: ["H11","H11","H11","H11","H7","R","H11","RF","H11","H11","H11","H7","R","H7","H7","H7","H7","H7","R","R","H7","H7","H7","H8","RF","R","R","H7","H7","H7","H8","RF","R","R"]
    };
    let d = "2026-12-01";
    const decDates = [];
    for (let i = 0; i < 34; i++) {
      decDates.push(d);
      d = addDaysISO(d, 1);
    }
    Object.keys(decGrid).forEach((empId) => {
      if (!state.assignments[empId]) state.assignments[empId] = {};
      decGrid[empId].forEach((code, idx) => {
        const iso = decDates[idx];
        if (code) {
          state.assignments[empId][iso] = code;
        } else {
          delete state.assignments[empId][iso];
        }
      });
    });
    state.dec2026ImageApplied = true;
    saveState();
  }

  function applyHerickDec2026() {
    if (state.dec2026HerickFixed) return;
    const herick = state.employees.find((e) => (e.name || "").toLowerCase().includes("herick"));
    if (herick) {
      const arr = ["H4","R","H4","H4","H4","H4","H2","RF","H2","H4","R","H1","H1","H4","H4","H4","R","R","H4","H1","H4","H4","R","H3","H3","H4","R","H1","H1","H1","R","R","H1","H4"];
      if (!state.assignments[herick.id]) state.assignments[herick.id] = {};
      let d = "2026-12-01";
      arr.forEach((code) => {
        state.assignments[herick.id][d] = code;
        d = addDaysISO(d, 1);
      });
    }
    state.dec2026HerickFixed = true;
    saveState();
  }

  // Inicialização
  initLoginGate();
  bindEvents();
  applyDec2026ImageSchedule();
  applyHerickDec2026();
  applyHolidayRFForNonHelpDesk();
  renderAll();
  loadHolidaysForYear(2026);
  loadHolidaysForYear(2027);
})();
