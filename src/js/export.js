/* SPDX-License-Identifier: GPL-3.0-only */
function deviceSteps() {
  let source = exported(),
    out = [],
    mapping = new Map();
  for (let i = 0; i < source.length; i++) {
    let s = source[i],
      next = source[i + 1],
      merge =
        s.type === "恒流充电" &&
        next?.type === "恒压充电" &&
        s.voltage !== "" &&
        Math.abs(+s.voltage - +next.voltage) < 1e-9 &&
        !source.some((x) => x.type === "循环" && +x.start === i + 2) &&
        effectiveRecord(s) === effectiveRecord(next) &&
        JSON.stringify(s.protection || {}) ===
          JSON.stringify(next.protection || {});
    let d = {
      step: out.length + 1,
      type: merge ? "恒流恒压充电" : s.type,
      current_mA: s.current_mA,
      cutoff_current_mA: merge ? next.cutoff_mA : s.cutoff_mA,
      voltage_V: active(s, "voltage") ? s.voltage : "",
      capacity_mAh: s.capacity_mAh,
      record_s: effectiveRecord(s),
      time_s: active(s, "seconds") ? s.seconds : "",
      loop_start: s.type === "循环" ? s.start : "",
      loop_total: s.type === "循环" ? s.count : "",
      note: s.note,
      protection: { ...(settings.protection || {}), ...(s.protection || {}) },
      source_steps: [i + 1],
    };
    mapping.set(i + 1, d.step);
    if (merge) {
      d.source_steps.push(i + 2);
      mapping.set(i + 2, d.step);
      d.cc_time_s = s.seconds;
      d.cv_time_s = next.seconds;
      d.time_s = next.combinedSeconds ?? "";
      d.cc_capacity_mAh = s.capacity_mAh;
      d.capacity_mAh = "";
      d.cv_cutoff_current_mA = next.cutoff_mA;
      i++;
    }
    out.push(d);
  }
  out.forEach((d) => {
    if (d.type === "循环") d.loop_start = mapping.get(+d.loop_start) || "";
  });
  return out;
}
$("deviceJson").onclick = () => reviewExport("device");
function write_device() {
  if (validate())
    downloadFile(
      JSON.stringify(
        {
          format: "electrostep-current",
          version: 1,
          nativeDeviceFormat: false,
          name: $("name").value,
          currentUnit: "mA",
          protection: settings.protection || {},
          steps: deviceSteps(),
        },
        null,
        2,
      ),
      "current.json",
    );
}
$("csv").onclick = () => reviewExport("csv");
function write_csv() {
  if (validate()) {
    let d = deviceSteps();
    let keys = [
      "step",
      "type",
      "current_mA",
      "cutoff_current_mA",
      "voltage_V",
      "capacity_mAh",
      "time_s",
      "record_s",
      "loop_start",
      "loop_total",
      "note",
      "cc_time_s",
      "cv_time_s",
      "cc_capacity_mAh",
      "protection",
    ];
    downloadFile(
      "\ufeff" +
        [
          keys,
          ...d.map((s) =>
            keys.map((k) =>
              k === "protection" ? JSON.stringify(s[k]) : (s[k] ?? ""),
            ),
          ),
        ]
          .map((r) =>
            r
              .map((v) => '"' + csvCell(v).replaceAll('"', '""') + '"')
              .join(","),
          )
          .join("\r\n"),
      "csv",
    );
  }
}

function csvCell(v) {
  const str = String(v);
  return typeof v === "string" &&
    /^[\s\uFEFF]*[=+\-@]/.test(str) &&
    !Number.isFinite(Number(str))
    ? "'" + str
    : str;
}
