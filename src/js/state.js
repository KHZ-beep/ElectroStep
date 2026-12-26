/* SPDX-License-Identifier: GPL-3.0-only */
const protectionFields = [
  ["voltage_min_V", "电压下限 / V"],
  ["voltage_max_V", "电压上限 / V"],
  ["current_max_mA", "电流绝对值上限 / mA"],
  ["capacity_max_mAh", "容量上限 / mAh"],
  ["temperature_min_C", "温度下限 / °C"],
  ["temperature_max_C", "温度上限 / °C"],
];
let selectedIds = new Set(),
  selectionAnchor = null;
let selected = null,
  dragLoop = null;
const $ = (id) => document.getElementById(id),
  types = [
    "恒流充电",
    "恒压充电",
    "恒流恒压充电",
    "恒流放电",
    "静置",
    "循环",
    "结束",
  ];
let steps = [],
  settings = {
    capacity: 170,
    mass: 2,
    area: 1,
    mode: "density",
    qmode: "areal",
    rate: 0.5,
    ratesCharge: "cc",
    cycleCharge: "cccv",
    cycleActivation: false,
    ratesActivation: false,
    chargeLimits: {},
    rates: "0.1,0.2,0.5,1,2,0.1",
    current: 1,
    q: 1,
    upper: 4.2,
    lower: 3,
    strip: 1,
    rest: 600,
    cycles: 3,
    cut: 0.05,
    limit: 18000,
    record: 30,
    liSeq: "0.1,0.2,0.5,1,0.1",
    stageLimit: 36000,
    ccdStart: 0.1,
    ccdEnd: 1,
    ccdStep: 0.1,
    halfMode: "capacity",
    halfTime: 1800,
    floatV: 4.2,
    floatHours: 24,
    floatRate: 0.2,
    floatCut: 0.02,
    protection: {},
  };
const defaults = structuredClone(settings);
const metal = () =>
    ["lili", "licu", "liRate", "ccd"].includes($("preset").value),
  num = (x) => Number(x),
  positive = (x) => Number.isFinite(num(x)) && num(x) > 0;
function blank(type = "静置", data = {}) {
  return {
    id: crypto.randomUUID(),
    unit: metal() ? (settings.mode === "density" ? "mA/cm²" : "mA") : "C",
    type,
    value: "",
    voltage: "",
    cutoff: type.includes("恒压") ? settings.cut : "",
    // Preserve the original unit in legacy projects; new cutoffs use C-rate.
    cutoffUnit: data.cutoff !== undefined ? data.unit ?? "C" : "C",
    q: "",
    seconds: "",
    start: "",
    count: "",
    note: "",
    ...data,
  };
}
function current(v, s) {
  let u =
    s?.unit ||
    (metal() ? (settings.mode === "density" ? "mA/cm²" : "mA") : "C");
  return (
    num(v) *
    (u === "A"
      ? 1000
      : u === "C"
        ? (num(settings.capacity) * num(settings.mass)) / 1000
        : u === "mA/cm²"
          ? positive(settings.area)
            ? num(settings.area)
            : NaN
          : 1)
  );
}
function cutoffCurrent(step) {
  return current(step.cutoff, { unit: step.cutoffUnit });
}
function capacity(v) {
  return num(v) * (settings.qmode === "areal" ? num(settings.area) : 1);
}
function hasLocalRecord(step) {
  return step.record != null && step.record !== "";
}
function effectiveRecord(step) {
  if (["循环", "结束"].includes(step.type)) return "";
  const value = hasLocalRecord(step) ? step.record : settings.record;
  return value == null || value === "" ? "" : Number(value);
}
function validRecord(value) {
  const ms = Number(value) * 1000;
  return Math.round(ms) > 0 && Number.isSafeInteger(Math.round(ms)) &&
    Math.abs(ms - Math.round(ms)) < 1e-6;
}
function active(s, k) {
  if (s.type === "循环") return ["start", "count"].includes(k);
  if (s.type === "结束") return false;
  if (s.type === "静置") return k === "seconds";
  if (k === "seconds") return true;
  if (k === "value") return s.type !== "恒压充电";
  if (k === "cutoff") return s.type.includes("恒压");
  if (k === "q") return s.type !== "恒压充电";
  if (k === "voltage") return true;
  return false;
}
