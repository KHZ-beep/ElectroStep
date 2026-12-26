/* SPDX-License-Identifier: GPL-3.0-only */
function preview(rows, xml) {
  const body = $("previewRows");
  const doc = xml
    ? new DOMParser().parseFromString(xml, "application/xml")
    : null;
  if (doc)
    checkXML(
      !doc.querySelector("parsererror") &&
        doc.querySelector("Step_Info")?.children.length === rows.length,
      "生成的 XML 结构校验失败",
    );
  if (doc) {
    const global = doc.querySelector("Whole_Prt");
    const ms = global.querySelector("Record Main Time")?.getAttribute("Value");
    checkXML(settings.record === "" || settings.record == null
      ? ms == null : ms != null && Number(ms) / 1000 === Number(settings.record),
      "全局记录间隔回读不一致");
    for (const [k, tag] of [
      ["voltage_min_V", "Lower"],
      ["voltage_max_V", "Upper"],
    ]) {
      const value = global
          .querySelector("Protect " + tag)
          ?.getAttribute("Value"),
        expected = settings.protection?.[k];
      checkXML(
        expected == null
          ? value == null
          : value != null && Number(value) / 10000 === Number(expected),
        "全局电压保护回读不一致",
      );
    }
  }
  for (const d of rows) {
    const el = doc?.querySelector("Step_Info")?.children[d.step - 1];
    const read = (path, f = 1) => {
      let attr = el?.querySelector(path)?.getAttribute("Value");
      return attr == null ? "" : Number(attr) / f;
    };
    const parts = [],
      add = (k, v, u) => {
        if (v !== "" && v != null) parts.push(k + v + u);
      };
    let t = d.time_s,
      c = d.current_mA,
      v = d.voltage_V,
      cut = d.cutoff_current_mA,
      p = d.protection;
    if (el) {
      checkXML(
        +el.getAttribute("Step_Type") === codes[d.type] &&
          +el.getAttribute("Step_ID") === d.step,
        "输出工步编号或类型异常",
      );
      checkXML(read("Record Main Time", 1000) === d.record_s,
        "第 " + d.step + " 步记录间隔回读不一致");
      t = read("Limit Main Time", 1000);
      c = read("Limit Main Curr");
      v = read("Limit Main Volt,Limit Main Stop_Volt", 10000);
      cut = read("Limit Main Stop_Curr");
      p = {
        voltage_min_V: read("Protect Lower", 10000),
        voltage_max_V: read("Protect Upper", 10000),
      };
      if (!["循环", "结束"].includes(d.type)) {
        const same = (a, b) =>
          a === "" ? b === "" || b == null : b !== "" && b != null && +a === +b;
        const time =
          d.capacity_mAh === ""
            ? d.time_s
            : Math.round((d.capacity_mAh / d.current_mA) * 3600000) / 1000;
        checkXML(
          same(t, time) &&
            same(v, d.voltage_V) &&
            same(c, d.current_mA === "" ? "" : +d.current_mA.toPrecision(12)) &&
            same(
              cut,
              d.cutoff_current_mA === ""
                ? ""
                : +d.cutoff_current_mA.toPrecision(12),
            ) &&
            voltageKeys.every((k) => same(p[k], d.protection[k])),
          "第 " + d.step + " 步 XML 回读不一致",
        );
      } else if (d.type === "循环")
        checkXML(
          read("Start_Step") === +d.loop_start &&
            read("Cycle_Count") === +d.loop_total,
          "循环回读不一致",
        );
    }
    add("", v, " V");
    add("截止电流 ", cut, " mA");
    add(d.type === "恒流恒压充电" ? "总时限 " : "", t, " s");
    add(xml ? "换算目标 " : "", d.capacity_mAh, " mAh");
    if (d.type === "循环")
      parts.push("回到 " + d.loop_start + " · " + d.loop_total + " 次");
    const tr = body.insertRow();
    for (const text of [
      d.step,
      (steps[d.source_steps[0] - 1].activation ? "活化 · " : "") + d.type,
      c === "" ? "—" : c,
      parts.join(" · ") || "—",
      d.record_s === "" ? "—" : d.record_s,
      ["结束", "循环"].includes(d.type) ? "—" : protectionText(p) || "未设置",
    ])
      tr.insertCell().textContent = text;
  }
}
function reviewExport(kind) {
  const dialog = $("review"),
    errors = [],
    warnings = new Set(),
    btn = $("reviewExport"),
    box = $("acceptRisk");
  const labels = {
    xml: "工步 XML",
    plan: "工程 JSON",
    device: "电流参数 JSON",
    csv: "核对表 CSV",
    check: "XML 校验",
  };
  $("previewRows").replaceChildren();
  $("exportNotice").hidden = true;
  let xml = "",
    rows = [],
    action = null;
  try {
    const format = kind === "check" ? "xml" : kind;
    if (!validate()) errors.push($("status").textContent);
    if (document.querySelector("input[type=number]:invalid"))
      errors.push("存在无效数字，请检查输入框");
    rows = audit(format, errors, warnings);
    if (!errors.length && format === "xml") xml = buildStepsXML().xml;
    if (!errors.length) {
      preview(rows, xml);
      if (kind === "xml") action = () => downloadFile(xml, "xml");
      else if (kind !== "check")
        action = { csv: write_csv, plan: write_plan, device: write_device }[
          kind
        ];
    }
  } catch (e) {
    errors.push(e.message);
  }
  const blocked = errors.length > 0;
  dialog.classList.toggle("blocked", blocked);
  $("reviewTitle").textContent =
    (labels[kind] || "保存方案") +
    " · " +
    (blocked ? "校验未通过，已拦截" : "请核对风险和参数");
  $("issues").textContent = [
    ...new Set(errors),
    ...[...warnings].map((x) => "注意：" + x),
  ].join("\n");
  $("reviewInfo").textContent = blocked
    ? "请返回修改并重新校验。"
    : (xml ? "XML 回读预览" : "工步核对（按合并后的步号）") +
      " · " +
      rows.length +
      " 步 · 全局记录：" + (settings.record ? settings.record + " s" : "未设置") +
      " · 全局保护：" +
      (protectionText(settings.protection) || "未设置");
  box.checked = false;
  btn.disabled = true;
  btn.hidden = $("acceptLabel").hidden = blocked || !action;
  box.onchange = () => (btn.disabled = !box.checked);
  const before = JSON.stringify([
    settings,
    steps,
    $("name").value,
    $("preset").value,
  ]);
  btn.onclick = () => {
    if (!dialog.open || blocked || !action || !box.checked) return;
    dialog.close();
    if (
      JSON.stringify([settings, steps, $("name").value, $("preset").value]) !==
      before
    )
      return reviewExport(kind);
    action();
    if (kind !== "bridge")
      $("status").textContent = "已请求下载 " + labels[kind];
  };
  $("status").textContent = blocked
    ? errors.join("\n")
    : "校验完成，请核对提示。";
  dialog.showModal();
  dialog.scrollTop = 0;
  $("issues").scrollTop = 0;
}
$("reviewCancel").onclick = () => $("review").close();
$("quickXml").onclick = $("bottomXml").onclick = () => reviewExport("xml");
$("exportMain").onclick = () => reviewExport($("exportFormat").value);
$("check").onclick = () => reviewExport("check");
$("saveMain").onclick = () => {
  reviewExport("plan");
};
