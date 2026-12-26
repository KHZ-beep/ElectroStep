/* SPDX-License-Identifier: GPL-3.0-only */
function validate() {
  resolveLoops();
  let errors = protectionErrors();
  if (
    !positive(settings.area) &&
    steps.some(
      (s) =>
        (s.unit === "mA/cm²" && active(s, "value")) ||
        (s.cutoffUnit === "mA/cm²" && active(s, "cutoff")) ||
        (settings.qmode === "areal" && active(s, "q") && s.q !== ""),
    )
  )
    errors.push("请填写正数电极尺寸或有效面积");
  if (!metal() || steps.some((s) =>
    (s.unit === "C" && active(s, "value")) ||
    (s.cutoffUnit === "C" && active(s, "cutoff"))))
    if (!positive(settings.capacity) || !positive(settings.mass))
      errors.push("比容量和质量必须为有限正数");
  if (!steps.length || steps.at(-1).type !== "结束")
    errors.push("最后一步须为结束");
  steps.forEach((s, i) => {
    let fail = (t) => errors.push("第 " + (i + 1) + " 步：" + t);
    for (let k of ["value", "cutoff", "q", "seconds"])
      if (active(s, k) && s[k] !== "" && !positive(s[k]))
        fail(k + " 必须为有限正数");
    if (!["静置", "循环", "结束"].includes(s.type)) {
      if (
        s.type !== "恒压充电" &&
        (!positive(s.value) || !positive(current(s.value, s)))
      )
        fail("电流必须为有限正数");
      if (active(s, "cutoff") && !["C", "mA", "A", "mA/cm²"].includes(s.cutoffUnit))
        fail("截止电流单位无效");
      if (s.type.includes("恒压") && !positive(s.cutoff))
        fail("须填写截止电流或截止倍率");
      if (s.voltage !== "" && !Number.isFinite(num(s.voltage)))
        fail("电压必须为有限数");
      if (s.voltage === "" && s.q === "" && s.seconds === "")
        fail("须填写至少一种截止条件");
      if (s.seconds !== "" && !positive(s.seconds)) fail("时间截止必须大于零");
    }
    if (s.type === "静置" && !positive(s.seconds)) fail("静置时间必须大于零");
    if (s.type === "循环") {
      if (!Number.isInteger(+s.start) || +s.start < 1 || +s.start > i)
        fail("循环起始步无效");
      else if (
        steps
          .slice(+s.start - 1, i)
          .some((x) => ["循环", "结束"].includes(x.type))
      )
        fail("不支持嵌套循环");
      if (!Number.isInteger(+s.count) || +s.count < 2)
        fail("总次数至少为 2 的整数");
    }
    if (s.type === "结束" && i !== steps.length - 1) fail("结束步必须位于最后");
  });
  $("status").textContent = errors.length
    ? errors.join("\n")
    : "基础校验通过。";
  return !errors.length;
}
function audit(kind, errors, warnings) {
  const cfg = settings,
    xml = kind === "xml",
    rows = deviceSteps();
  const has = (k) => cfg[k] != null && cfg[k] !== "";
  const limits = ["minI", "maxI", "resI", "minV", "maxV", "maxT", "maxN"];
  for (const k of limits)
    if (
      has(k) &&
      (!Number.isFinite(+cfg[k]) ||
        (!["minV", "maxV"].includes(k) && !positive(cfg[k])))
    )
      errors.push("设备量程无效：" + k);
  if (
    (has("minI") && has("maxI") && +cfg.minI > +cfg.maxI) ||
    (has("minV") && has("maxV") && +cfg.minV >= +cfg.maxV)
  )
    errors.push("设备量程上下限顺序错误");
  if (
    has("maxN") &&
    (!Number.isSafeInteger(+cfg.maxN) || rows.length > +cfg.maxN)
  )
    errors.push("步数超过设备限制或限制不是整数");
  if (
    steps.length > 1000 ||
    new Set(steps.map((x) => x.id)).size !== steps.length
  )
    errors.push("工步超过 1000 或标识重复");
  if (!steps.some((s) => !["结束", "循环"].includes(s.type)))
    errors.push("没有可执行的工步");
  if (limits.some((k) => !has(k)))
    warnings.add("设备限制未填全，未填写的量程、分辨率或步数限制无法核验。");
  if ($("preset").value === "ccd")
    warnings.add("CCD 只执行阶梯电流，不能自动判定短路或临界值。");
  if ($("preset").value === "float")
    warnings.add(
      "预充超时仍会继续。浮充计时可能包含恒流段，不保证达到目标电压后保持足时。",
    );
  if (xml)
    warnings.add(
      "未验证实机执行。导入客户端后须复核接线、通道量程、循环、截止和保护是否生效。",
    );
  else
    warnings.add(
      "此文件用于编辑或核对，不可直接下发设备。方案名、备注可能包含实验信息。",
    );
  if (steps.some((s) => s.unit === "mA/cm²"))
    warnings.add(
      "已按电极面积 " +
        fmt(cfg.area) +
        " cm² 换算电流，请确认有效面积及正负方向。",
    );
  if (cfg.record !== "" && cfg.record != null && !validRecord(cfg.record))
    errors.push("全局记录间隔必须为正数，精确到 0.001 秒");
  if (steps.some(s => !["循环", "结束"].includes(s.type) && hasLocalRecord(s)))
    warnings.add("存在单步记录条件，优先于全局。若要统一，请返回点击“全部工步沿用全局”。");
  if (
    cfg.protection &&
    Object.values(cfg.protection).some((x) => x === "" || x == null)
  )
    errors.push("全局保护中存在无效空值");
  const noVolt = [];
  for (const d of rows) {
    const i = d.step,
      p = d.protection,
      s = steps[d.source_steps[0] - 1];
    const fail = (msg) =>
      errors.push("第 " + d.source_steps.join("+") + " 步：" + msg);
    if (d.type === "循环") {
      if (!Number.isSafeInteger(+d.loop_total)) fail("循环数超出精确整数范围");
      continue;
    }
    if (d.type === "结束") continue;
    const lo = p.voltage_min_V,
      hi = p.voltage_max_V;
    if (lo == null && hi == null) noVolt.push(i);
    else if (lo == null || hi == null)
      warnings.add("部分工步仅有单侧电压保护，请核对另一方向的保护需求。");
    if (Object.keys(p).some((k) => !voltageKeys.includes(k))) {
      if (xml)
        fail("电流、容量、温度或未知保护不能写入 XML，请移除或仅保存方案");
      else warnings.add("非电压保护不会写入设备 XML。");
    }
    for (const k of voltageKeys) {
      const v = p[k],
        g = cfg.protection?.[k];
      if (v == null) continue;
      if (v === "" || !Number.isFinite(+v)) fail("保护值无效");
      if (g != null && +v !== +g) {
        if (k === voltageKeys[0] ? +v < +g : +v > +g)
          fail("单步保护宽于全局限制，请恢复继承或收紧本步保护");
        else warnings.add("部分单步电压保护比全局更严格，请在预览中核对。");
      }
    }
    for (const v of [
      lo,
      hi,
      d.voltage_V,
      cfg.protection?.voltage_min_V,
      cfg.protection?.voltage_max_V,
    ]) {
      if (
        v != null &&
        v !== "" &&
        ((has("minV") && +v < +cfg.minV) || (has("maxV") && +v > +cfg.maxV))
      )
        fail("电压或保护值超出设备量程");
    }
    if (d.voltage_V !== "") {
      let v = +d.voltage_V;
      if ((lo != null && v <= +lo) || (hi != null && v >= +hi))
        fail("目标或截止电压必须严格位于保护范围内");
    }
    if (d.type.includes("恒压") && d.voltage_V === "") fail("缺少恒压目标");
    if (d.record_s === "") {
      if (xml) fail("缺少时间记录条件，请填写全局记录间隔或单步间隔");
    } else if (!validRecord(d.record_s)) fail("记录间隔必须为正数，精确到 0.001 秒");
    if (active(s, "value") && !["A", "mA", "mA/cm²", "C"].includes(s.unit))
      fail("未知电流单位");
    for (const x of [d.current_mA, d.cutoff_current_mA]) {
      if (x === "") continue;
      if (
        !positive(x) ||
        (has("maxI") && x > +cfg.maxI) ||
        (has("minI") && x < +cfg.minI)
      )
        fail("电流 " + x + " mA 无效或超出设备量程");
      if (
        has("resI") &&
        Math.abs(x / cfg.resI - Math.round(x / cfg.resI)) > 1e-7
      )
        fail("电流 " + x + " mA 不符合设备分辨率");
    }
    if (
      d.current_mA !== "" &&
      d.cutoff_current_mA !== "" &&
      +d.current_mA.toPrecision(12) <= +d.cutoff_current_mA.toPrecision(12)
    )
      fail("截止电流必须小于充电电流");
    if (d.type === "恒流恒压充电") {
      if (!positive(d.time_s)) fail("CCCV 须设置时间截止（整步总时限）");
      if (d.cc_time_s || d.cv_time_s || d.cc_capacity_mAh)
        fail("分段限时或容量不能合并，请改用联合工步设置总限时");
      if (positive(d.time_s) && positive(d.cutoff_current_mA))
        warnings.add("CCCV 同时设有时间截止和电流截止，任一条件先达到即结束。");
    }
    let t = d.time_s;
    if (d.capacity_mAh !== "") {
      const need = Math.round((d.capacity_mAh / d.current_mA) * 3600000) / 1000;
      if (!positive(need)) fail("容量换算时间无效");
      else if (t !== "" && +t < need)
        fail(
          "目标 " +
            fmt(d.capacity_mAh) +
            " mAh 需要 " +
            need +
            " s，当前上限 " +
            t +
            " s，最多约 " +
            fmt((d.current_mA * t) / 3600) +
            " mAh。请修改该步或调整模板后重新套用。",
        );
      if (xml) {
        warnings.add(
          "容量按 Q/I 转为定时，并非实测容量截止。电压提前截止也可能使容量不足。",
        );
        t = need;
      }
    }
    if (t !== "" && has("maxT") && +t > +cfg.maxT) fail("时长超过设备限制");
    if (t === "" && d.capacity_mAh === "" && d.voltage_V === "")
      warnings.add("部分工步没有时间上限，请核对截止条件。");
    if (d.source_steps.length > 1)
      warnings.add("相邻恒流和恒压充电已合并，预览使用合并后的步号。");
  }
  if (noVolt.length)
    warnings.add("未设置电压保护的输出步号：" + noVolt.join("、"));
  return rows;
}
