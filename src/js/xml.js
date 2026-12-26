/* SPDX-License-Identifier: GPL-3.0-only */
const codes = {
  恒流充电: 1,
  恒流放电: 2,
  静置: 4,
  循环: 5,
  结束: 6,
  恒流恒压充电: 7,
};
function checkXML(ok, msg) {
  if (!ok) throw Error(msg);
}
function readStepsXML(text, name) {
  checkXML(!/<!DOCTYPE/i.test(text), "不支持带 DTD 的文件");
  const root = new DOMParser().parseFromString(
    text,
    "application/xml",
  ).documentElement;
  function only(e, tags) {
    checkXML(
      e &&
        [...e.children].every((x) => tags.includes(x.tagName)) &&
        new Set([...e.children].map((x) => x.tagName)).size ===
          e.children.length,
      "遇到不支持或重复的字段 " + e?.tagName,
    );
  }
  function val(e, path) {
    return e.querySelector(path)?.getAttribute("Value") ?? "";
  }
  function number(e, path, f = 1) {
    let v = val(e, path);
    if (v === "") return "";
    checkXML(Number.isFinite(+v), "无效数值 " + path);
    return +v / f;
  }
  checkXML(root.tagName === "root", "XML 格式错误");
  only(root, ["config"]);
  let c = root.firstElementChild;
  checkXML(
    c?.getAttribute("type") === "Step File" &&
      c.getAttribute("version") === "17",
    "仅支持 v17 工步",
  );
  only(c, ["Head_Info", "Whole_Prt", "Step_Info", "SMBUS"]);
  let h = c.querySelector("Head_Info"),
    w = c.querySelector("Whole_Prt"),
    list = c.querySelector("Step_Info");
  only(h, [
    "Operate",
    "Scale",
    "Start_Step",
    "Creator",
    "Remark",
    "PN",
    "RateType",
    "SCQ",
    "SCQ_F",
  ]);
  checkXML(
    val(h, "Start_Step") === "1" &&
      val(h, "Scale") === "1" &&
      val(h, "RateType") === "103" &&
      val(h, "Operate") === "66",
    "起始步或倍率模式不支持",
  );
  checkXML(!c.querySelector("SMBUS_Info") || valBus(c), "不支持 SMBUS");
  function valBus(c) {
    return (
      c.querySelector("SMBUS_Info").getAttribute("Num") === "0" &&
      !c.querySelector("SMBUS_Info").children.length
    );
  }
  function common(e) {
    only(e, ["Protect", "Record", ...(e === w ? [] : ["Limit"])]);
    for (let x of e.querySelectorAll("Record,Protect")) {
      only(x, ["Main"]);
      only(x.firstElementChild, x.tagName === "Record" ? ["Time"] : ["Volt"]);
    }
    let v = e.querySelector("Protect Main Volt");
    if (v) only(v, ["Upper", "Lower"]);
    let protection = {};
    for (let [tag, key] of [
      ["Upper", "voltage_max_V"],
      ["Lower", "voltage_min_V"],
    ]) {
      let n = number(e, "Protect Main Volt " + tag, 10000);
      if (v?.querySelector(tag)) {
        checkXML(
          String(val(v, tag)).trim() !== "",
          "电压保护缺少有效值：" + tag,
        );
        protection[key] = n;
      }
    }
    const record = number(e, "Record Main Time", 1000);
    if (e.querySelector("Record")) checkXML(validRecord(record), "时间记录条件缺失或无效");
    return { record, protection };
  }
  const meta = Object.fromEntries(
    [...h.children].map((x) => [x.tagName, x.getAttribute("Value")]),
  );
  const opts = {
    ...structuredClone(defaults),
    ...common(w),
    xmlHead: { SCQ: meta.SCQ, SCQ_F: meta.SCQ_F },
    mode: "direct",
    qmode: "direct",
  };
  if (meta.SCQ) opts.mass = +meta.SCQ / 1000;

  let rows = [...list.children].map((e, i) => {
    let n = i + 1,
      code = +e.getAttribute("Step_Type"),
      type = Object.keys(codes).find((k) => codes[k] === code);
    checkXML(
      type && e.tagName === "Step" + n && +e.getAttribute("Step_ID") === n,
      "第 " + n + " 步类型或编号不支持",
    );
    let s = blank(type, { unit: "mA", ...common(e) });
    if (code === 6) {
      only(e, []);
      return s;
    }
    let l = e.querySelector("Limit");
    if (code === 5) {
      only(e, ["Limit"]);
      only(l, ["Other"]);
      only(l.firstElementChild, ["Start_Step", "Cycle_Count"]);
      s.start = number(l, "Other Start_Step");
      s.count = number(l, "Other Cycle_Count");
      return s;
    }
    only(l, ["Main"]);
    only(
      l.firstElementChild,
      code === 4
        ? ["Time"]
        : code === 7
          ? ["Curr", "Time", "Volt", "Stop_Curr"]
          : ["Curr", "Time", "Stop_Volt"],
    );
    s.value = number(l, "Curr");
    s.seconds = number(l, "Time", 1000);
    s.voltage = number(l, code === 7 ? "Volt" : "Stop_Volt", 10000);
    s.cutoff = number(l, "Stop_Curr");
    return s;
  });
  checkXML(
    rows.length === +list.getAttribute("Num") &&
      rows.length > 0 &&
      rows.length <= 1000,
    "工步数量异常",
  );
  // XML stores effective intervals, not inheritance flags. Keep differing values.
  for (const row of rows) {
    if (row.record === opts.record) delete row.record;
  }
  if (c.getAttribute("client_version")?.startsWith("ElectroStep ")) {
    for (const row of rows)
      for (const k of Object.keys(opts.protection)) {
        if (row.protection[k] === opts.protection[k]) delete row.protection[k];
      }
  }
  settings = opts;
  steps = rows;
  $("preset").value = /li\s*[-|]+\s*li/i.test(name)
    ? "lili"
    : /cu|aurbach/i.test(name)
      ? "licu"
      : "cycle";
  $("name").value = "ElectroStep";
  selected = selectionAnchor = rows[0].id;
  selectedIds = new Set([selected]);
  config();
  $("viewport").scrollTop = 0;
  if (validate())
    $("status").textContent =
      "已读取 " +
      rows.length +
      " 步。电流保留为 mA，切换到倍率或电流密度前请核对质量、比容量和面积。";
}
function buildStepsXML() {
  let converted = [],
    rows = deviceSteps(),
    v = (tag, n) =>
      n === "" || n == null
        ? ""
        : "<" +
          tag +
          ' Value="' +
          String(n)
            .replaceAll("&", "&amp;")
            .replaceAll('"', "&quot;")
            .replaceAll("<", "&lt;") +
          '" />';
  function scaled(n, f) {
    if (n === "" || n == null) return "";
    let a = n * f;
    checkXML(
      Number.isSafeInteger(Math.round(a)) && Math.abs(a - Math.round(a)) < 1e-6,
      "时间需精确到毫秒，电压需精确到 0.1 mV",
    );
    return Math.round(a);
  }
  function record(n) {
    if (n === "" || n == null) return "";
    checkXML(positive(n), "记录间隔必须为正");
    return "<Record><Main>" + v("Time", scaled(n, 1000)) + "</Main></Record>";
  }
  function protect(p = {}) {
    checkXML(
      Object.keys(p).every((k) =>
        ["voltage_min_V", "voltage_max_V"].includes(k),
      ),
      "XML 仅支持电压保护，其他保护字段尚未核实，无法无损导出",
    );
    let t =
      v("Upper", scaled(p.voltage_max_V, 10000)) +
      v("Lower", scaled(p.voltage_min_V, 10000));
    return t ? "<Protect><Main><Volt>" + t + "</Volt></Main></Protect>" : "";
  }
  const meta = settings.xmlHead || {};
  let head =
    '<Operate Value="66"/><Scale Value="1"/><Start_Step Value="1" Hide_Ctrl_Step="0"/>' +
    v("RateType", 103);
  if (meta.SCQ) {
    checkXML(
      +settings.mass === +meta.SCQ / 1000,
      "导入后的质量已变更，SCQ_F 换算尚未核实，请用新建方案导出",
    );
    head += v("SCQ", meta.SCQ) + v("SCQ_F", meta.SCQ_F);
  }
  let body = rows
    .map((d) => {
      let i = d.step,
        s = steps[d.source_steps[0] - 1],
        code = codes[d.type],
        prefix = "第 " + i + " 步：";
      checkXML(
        code,
        prefix + "请将恒压充电接在同电压恒流充电之后，且保护、记录间隔相同",
      );
      let t = "",
        sec = d.time_s;
      if (d.source_steps.length > 1)
        checkXML(
          !d.cc_time_s && !d.cv_time_s && !d.cc_capacity_mAh,
          prefix + "分段限时或容量不能合并，请改用联合工步设置总限时",
        );
      if (code === 5)
        t =
          "<Limit><Other>" +
          v("Start_Step", d.loop_start) +
          v("Cycle_Count", d.loop_total) +
          "</Other></Limit>";
      else if (code !== 6) {
        let lim = "";
        if (code !== 4) {
          checkXML(positive(d.current_mA), prefix + "电流无效");
          lim = v("Curr", +d.current_mA.toPrecision(12));
          if (d.capacity_mAh !== "") {
            checkXML(
              [1, 2].includes(code) && positive(d.capacity_mAh),
              prefix + "仅能在恒流段按容量换算时间",
            );
            let duration =
              Math.round((d.capacity_mAh / d.current_mA) * 3600000) / 1000;
            checkXML(positive(duration), prefix + "时长无效");
            checkXML(
              sec === "" || +sec >= duration,
              prefix +
                "时间上限 " +
                sec +
                " s 不足，按容量需 " +
                duration +
                " s。请调整工步。",
            );
            sec = duration;
            converted.push(i + " → " + sec + " s");
          }
          if (code === 7) {
            checkXML(
              d.voltage_V !== "" &&
                ((d.cutoff_current_mA === "" && positive(sec)) ||
                  (positive(d.cutoff_current_mA) &&
                    d.cutoff_current_mA < d.current_mA)),
              prefix + "请核对恒压值及截止电流",
            );
            lim +=
              v("Volt", scaled(d.voltage_V, 10000)) +
              v("Time", scaled(sec, 1000)) +
              v(
                "Stop_Curr",
                d.cutoff_current_mA === ""
                  ? ""
                  : +d.cutoff_current_mA.toPrecision(12),
              );
          }
        }
        if (code !== 7) lim += v("Time", scaled(sec, 1000));
        if (code === 1 || code === 2)
          lim += v("Stop_Volt", scaled(d.voltage_V, 10000));
        t =
          record(d.record_s) +
          "<Limit><Main>" +
          lim +
          "</Main></Limit>" +
          protect(d.protection);
      }
      return (
        "<Step" +
        i +
        ' Step_ID="' +
        i +
        '" Step_Type="' +
        code +
        '">' +
        t +
        "</Step" +
        i +
        ">"
      );
    })
    .join("");
  let date = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
  let xml =
    '<?xml version="1.0" encoding="GB2312"?>\r\n<root><config type="Step File" version="17" client_version="ElectroStep 1.0" date="' +
    date +
    '" Guid="' +
    crypto.randomUUID() +
    '"><Head_Info>' +
    head +
    "</Head_Info><Whole_Prt>" +
    protect(settings.protection) +
    record(settings.record) +
    '</Whole_Prt><Step_Info Num="' +
    rows.length +
    '">' +
    body +
    '</Step_Info><SMBUS><SMBUS_Info Num="0" AdjacentInterval="0"/></SMBUS></config></root>';
  return {
    xml: xml.replace(/[^\x00-\x7f]/gu, (ch) => "&#" + ch.codePointAt(0) + ";"),
    converted,
  };
}
