/* SPDX-License-Identifier: GPL-3.0-only */
function cutoffEditor(obj, key, label) {
  const step = key === "cutoff";
  const unit = step ? obj.cutoffUnit : "C";
  const group = document.createElement("div");
  group.className = "cutoff-editor";
  const title = document.createElement("label");
  title.textContent = label + " / " + unit + " ";
  const input = document.createElement("input");
  input.type = "number";
  input.step = "any";
  input.dataset.key = key;
  input.value = obj[key] ?? "";
  title.append(input);
  group.append(title);
  const hint = document.createElement("small");
  hint.className = "helper";
  function refresh() {
    const ma = current(obj[key], { unit });
    hint.textContent = positive(ma)
      ? (unit === "C" ? "截止电流 " : "保留原单位 · ") + fmt(ma) + " mA"
      : "请填写正数并核对比容量、质量";
  }
  input.oninput = () => {
    obj[key] = input.value;
    refresh();
    if (step) draw();
  };
  for (const rate of [0.02, 0.05]) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = rate + " C";
    btn.dataset.cutRate = rate;
    btn.onclick = () => {
      if (step) obj.cutoffUnit = "C";
      obj[key] = rate;
      if (step) render();
      else {
        input.value = rate;
        refresh();
      }
    };
    group.append(btn);
  }
  group.append(hint);
  group.refresh = refresh;
  refresh();
  return group;
}
function field(k, label) {
  if (k === "cut" || k === "floatCut") return cutoffEditor(settings, k, "截止倍率");
  let l = document.createElement("label");
  l.textContent = label + " ";
  let el = document.createElement("input");
  el.dataset.key = k;
  el.value = settings[k];
  el.type = ["rates", "liSeq"].includes(k) ? "text" : "number";
  if (el.type === "number") el.step = "any";
  el.oninput = () => {
    settings[k] = el.value;
    document.querySelector("#config .cutoff-editor")?.refresh();
    if (k === "rates" || k === "rate") renderRateLimits();
    render();
  };
  l.append(el);
  return l;
}
function updateArea() {
  const mode = settings.geometry || "area";
  if (mode !== "area")
    settings.area = positive(settings.sizeMm)
      ? Math.PI *
        (Number(settings.sizeMm) / (mode === "diameter" ? 20 : 10)) ** 2
      : "";
}
function geometryEditor(parent) {
  const modes = {
    area: "面积 / cm²",
    diameter: "直径 / mm",
    radius: "半径 / mm",
  };
  const label = document.createElement("label"),
    select = document.createElement("select"),
    box = document.createElement("label"),
    input = document.createElement("input"),
    info = document.createElement("small");
  label.textContent = "电极尺寸";
  select.id = "geometry";
  input.id = "electrodeSize";
  input.type = "number";
  input.step = "any";
  input.min = "0";
  for (const [key, title] of Object.entries(modes))
    select.add(new Option(title, key));
  select.value = settings.geometry || "area";
  label.append(select);
  function refresh() {
    info.textContent = positive(settings.area)
      ? "面积 " + Number(Number(settings.area).toPrecision(8)) + " cm²"
      : "请输入有效尺寸";
  }
  select.onchange = () => {
    const a = Number(settings.area);
    settings.geometry = select.value;
    if (select.value !== "area")
      settings.sizeMm = positive(a)
        ? Math.sqrt(a / Math.PI) * (select.value === "diameter" ? 20 : 10)
        : "";
    config();
  };
  box.textContent =
    select.value === "area"
      ? "有效面积 / cm²"
      : select.value === "diameter"
        ? "圆片直径 / mm"
        : "圆片半径 / mm";
  input.value = select.value === "area" ? settings.area : settings.sizeMm;
  input.oninput = () => {
    settings[select.value === "area" ? "area" : "sizeMm"] = input.value;
    updateArea();
    refresh();
    render();
  };
  box.append(input);
  refresh();
  info.style.alignSelf = "center";
  parent.append(label, box, info);
}
function recordSummary() {
  const activeSteps = steps.filter(s => !["循环", "结束"].includes(s.type));
  const local = activeSteps.filter(hasLocalRecord);
  $("recordSummary").classList.toggle("has-local", !!local.length);
  $("recordSummary").textContent = local.length
    ? local.length + " 步单独设置，不随全局变化"
    : activeSteps.length + " 步沿用全局";
  $("applyRecord").disabled = !local.length || !validRecord(settings.record);
}
$("globalRecord").oninput = (event) => {
  settings.record = event.target.value;
  render();
};
$("applyRecord").onclick = () => {
  if (!validRecord(settings.record)) return;
  if (!confirm("清除所有单步记录间隔，统一按 " + settings.record + " 秒记录？不会改变时间截止。")) return;
  for (const step of steps) delete step.record;
  render();
};
function renderRateLimits() {
  const panel = $("rateLimits");
  if (!panel) return;
  panel.replaceChildren();
  const preset = $("preset").value;
  const rates = [...new Set(materialRates(preset))];
  if (rates.length > 500) {
    panel.textContent = "请减少倍率档数";
    return;
  }
  for (const rate of rates.filter(positive)) {
    const label = document.createElement("label");
    label.textContent = rate + " C ";
    const input = document.createElement("input");
    input.type = "number";
    input.min = input.step = "0.001";
    input.dataset.rate = rate;
    input.value = chargeLimit(preset, rate);
    const hint = document.createElement("small");
    const update = () => {
      hint.textContent = positive(input.value) ? " s ≈ " + fmt(input.value / 3600) + " h" : " 请输入秒数";
    };
    input.oninput = () => {
      settings.chargeLimits[preset + ":" + rate] = input.value;
      update();
    };
    update();
    label.append(input, hint);
    panel.append(label);
  }
}

function config() {
  $("globalRecord").value = settings.record ?? "";
  updateArea();
  let initial = $("initialFields");
  initial.replaceChildren();
  geometryEditor(initial);
  [
    ["capacity", "额定比容量 / (mAh/g)"],
    ["mass", "活性物质质量 / mg"],
    ["q", "初始容量值"],
  ].forEach(([k, l]) => initial.append(field(k, l)));
  let qlabel = document.createElement("label");
  qlabel.textContent = "容量单位 ";
  let qs = document.createElement("select");
  [
    ["areal", "面容量 mAh/cm²"],
    ["direct", "容量 mAh"],
  ].forEach(([v, t]) => qs.add(new Option(t, v)));
  qs.value = settings.qmode;
  qs.onchange = () => {
    let old = settings.qmode;
    if (old === qs.value) return;
    if (!positive(settings.area)) {
      qs.value = old;
      alert("请先设置有效面积");
      return;
    }
    let factor =
      qs.value === "direct" ? num(settings.area) : 1 / num(settings.area);
    steps.forEach((s) => {
      if (s.q !== "") s.q = num(s.q) * factor;
    });
    settings.q = num(settings.q) * factor;
    settings.qmode = qs.value;
    config();
  };
  qlabel.append(qs);
  initial.append(qlabel);
  let c = $("config");
  c.replaceChildren();
  let keys = metal()
    ? [
        [
          "current",
          settings.mode === "density" ? "电流密度 / (mA/cm²)" : "电流 / mA",
        ],
        ["limit", "时间截止 / s"],
      ]
    : [
        [
          $("preset").value === "rates" ? "rates" : "rate",
          $("preset").value === "rates"
            ? "倍率序列 / C（逗号分隔）"
            : "循环倍率 / C",
        ],
        ["upper", "充电截止 / V"],
        ["lower", "放电截止 / V"],

      ];
  if (metal()) {
    for (let [k, label, opts] of [
      [
        "mode",
        "电流输入",
        [
          ["density", "电流密度 / (mA/cm²)"],
          ["direct", "电流 / mA"],
        ],
      ],
    ]) {
      let l = document.createElement("label");
      l.textContent = label + " ";
      let e = document.createElement("select");
      opts.forEach(([v, t]) => e.add(new Option(t, v)));
      e.value = settings[k];
      e.onchange = () => {
        settings[k] = e.value;
        config();
        $("status").textContent = "已修改新工步的默认单位，原工步保留原单位。";
      };
      l.append(e);
      c.append(l);
    }
    if ($("preset").value === "licu") keys.push(["strip", "剥离截止电压 / V"]);
  }
  keys.push(
    ["rest", "静置 / s"],
    ["cycles", $("preset").value === "rates" ? "每个倍率循环次数" : "循环次数"],
  );
  const v = $("preset").value;
  const material = v === "rates" || v === "cycle";
  const withCV = material && settings[v + "Charge"] === "cccv";
  if (material) {
    const label = document.createElement("label");
    const activation = document.createElement("label");
    activation.className = "activation-option";
    const toggle = document.createElement("input");
    toggle.type = "checkbox";
    toggle.id = "fullCellActivation";
    toggle.checked = settings[v + "Activation"] === true;
    toggle.onchange = () => {
      settings[v + "Activation"] = toggle.checked;
    };
    activation.append(toggle, "全电池活化 · 0.2 C 恒流充放电 2 圈");
    activation.title = "套用模板时在正式测试前加入独立活化段，沿用上下限电压和静置时间";
    c.append(activation);
    label.textContent = "正式充放电模式 ";
    const mode = document.createElement("select");
    mode.id = "chargeMode";
    mode.add(new Option("恒流充电 → 恒流放电", "cc"));
    mode.add(new Option("恒流恒压充电 → 恒流放电", "cccv"));
    mode.value = withCV ? "cccv" : "cc";
    mode.onchange = () => {
      settings[v + "Charge"] = mode.value;
      config();
    };
    label.append(mode);
    c.append(label);
    if (withCV) keys.push(["cut", "恒压截止倍率 / C"]);
  }
  if (["liRate", "ccd"].includes(v)) {
    const u = settings.mode === "density" ? "mA/cm²" : "mA";
    keys =
      v === "liRate"
        ? [["liSeq", "阶梯序列 / " + u + "（逗号分隔）"]]
        : [
            ["ccdStart", "起点 / " + u],
            ["ccdEnd", "终点 / " + u],
            ["ccdStep", "步长 / " + u],
          ];
    const mode = document.createElement("select");
    mode.id = "halfMode";
    mode.add(new Option("固定半周期容量", "capacity"));
    mode.add(new Option("固定半周期时间", "time"));
    mode.value = settings.halfMode;
    mode.onchange = () => {
      settings.halfMode = mode.value;
      config();
    };
    c.append(mode);
    keys.push(
      settings.halfMode === "time"
        ? ["halfTime", "半周期 / s"]
        : ["stageLimit", "半周期最长 / s"],
      ["rest", "换向静置 / s"],
      ["cycles", "每级循环次数"],
    );
  }
  if (v === "float")
    keys = [
      ["floatV", "浮充电压 / V"],
      ["floatRate", "预充及浮充限流 / C"],
      ["limit", "预充最长 / s"],
      ["floatHours", "浮充总时限 / h"],
      ["floatCut", "浮充截止倍率 / C"],
      ["rest", "浮充后静置 / s"],
      ["cycles", "循环次数"],
    ];
  keys.forEach(([k, l]) => c.append(field(k, l)));
  if (withCV) {
    const panel = document.createElement("div");
    panel.id = "rateLimits";
    const title = document.createElement("strong");
    title.textContent = "各倍率充电总时限（秒）";
    const reset = document.createElement("button");
    reset.textContent = "恢复倍率时限";
    reset.onclick = () => {
      for (const key of Object.keys(settings.chargeLimits))
        if (key.startsWith(v + ":")) delete settings.chargeLimits[key];
      renderRateLimits();
    };
    c.append(document.createElement("br"), title, reset, panel);
    renderRateLimits();
  }
  $("limits").replaceChildren(
    ...[
      ["minI", "最小电流 / mA"],
      ["maxI", "最大电流 / mA"],
      ["resI", "电流分辨率 / mA"],
      ["minV", "最低电压 / V"],
      ["maxV", "最高电压 / V"],
      ["maxT", "设备时长上限 / s（仅校验）"],
      ["maxN", "最大步数"],
    ].map(([k, l]) => {
      settings[k] ??= "";
      return field(k, l);
    }),
  );
  let tip = document.createElement("p");
  tip.className = "helper";
  if (material)
    tip.textContent = (withCV
      ? "充电总时限为 3600 ÷ 倍率 秒（1 C = 1 小时，精确到毫秒），含恒流与恒压两段，可逐档修改。达到截止电流或总时限即结束。放电只按电压截止。"
      : "恒流充放电只按电压截止，不设时间截止。") + " 修改后请重新套用模板。";
  if (v === "float")
    tip.textContent =
      "恒流预充至目标电压或预充超时后，进入限流恒压计时段。计时包含恒流过程，达到截止电流可能提前结束。";
  if (["liRate", "ccd"].includes(v))
    tip.textContent =
      "每级先放电再充电。固定容量取上方初始容量值，导出按 Q/I 换算时间，受最长时间限制。" +
      (v === "ccd"
        ? "终点须落在步长上；仅生成阶梯，不自动判定短路或临界值。"
        : "");
  if (tip.textContent) c.append(tip);
  render();
}
function renderTable() {
  let s = steps.find((x) => x.id === selected);
  $("rows").replaceChildren();
  $("inspectorTitle").textContent = s
    ? "第 " + (steps.indexOf(s) + 1) + " 步 · " + s.type
    : "选择一个工步";
  if (selected === BEGIN) {
    $("inspectorTitle").textContent = "开始 · 插入到最前面";
    $("rows").textContent = "点击左侧工步或使用粘贴，新工步将放在第 1 步之前。";
  }
  if (!s) return;
  if (s.type !== "结束") {
    const order = document.createElement("form");
    order.className = "step-order";
    order.innerHTML = '<label for="stepPosition">移至第</label><input id="stepPosition" type="number" min="1" required><span>步</span><button>移动</button>';
    const input = order.querySelector("input");
    input.max = lastMovePosition();
    input.value = steps.indexOf(s) + 1;
    order.onsubmit = e => {
      e.preventDefault();
      moveStep(s.id, input.valueAsNumber);
      if (steps.indexOf(s) + 1 !== input.valueAsNumber) {
        input.setCustomValidity($("status").textContent);
        input.reportValidity();
      }
    };
    input.oninput = () => input.setCustomValidity("");
    $("rows").append(order);
  }
  function field(label, key, options) {
    let l = document.createElement("label");
    l.textContent = label;
    let el = document.createElement(options ? "select" : "input");
    if (options) {
      options.forEach((v) => el.add(new Option(v, v)));
    } else {
      el.type = key === "note" ? "text" : "number";
      el.step = ["start", "count"].includes(key) ? "1" : "any";
    }
    el.value = s[key] ?? "";
    if (key === "record") {
      el.id = "stepRecord";
      el.min = el.step = "0.001";
      el.placeholder = settings.record ? "全局 " + settings.record + " s" : "未设置";
    }
    let hint = document.createElement("small");
    hint.className = "helper";
    function update() {
      hint.textContent =
        key === "value" && s[key] !== ""
          ? "实际电流 " + fmt(current(s[key], s)) + " mA"
          : key === "q" && s.q !== ""
            ? "实际容量 " + fmt(capacity(s.q)) + " mAh"
            : "";
    }
    el.oninput = () => {
      s[key] = el.value;
      if (key === "start") {
        s.targetId = steps[+el.value - 1]?.id;
        resolveLoops();
      }
      update();
      draw();
    };
    if (options)
      el.onchange = () => {
        s[key] = el.value;
        if (key === "type" && active(s, "cutoff") && !s.cutoff) {
          s.cutoffUnit = "C";
          s.cutoff = settings.cut;
        }
        render();
      };
    l.append(el);
    l.append(hint);
    $("rows").append(l);
    update();
  }
  field("工步类型", "type", types);
  if (active(s, "value"))
    field("电流输入单位", "unit", ["A", "mA", "C", "mA/cm²"]);
  let labels = {
    value:
      s.unit === "mA/cm²"
        ? "电流密度 / (mA/cm²)"
        : s.unit === "C"
          ? "倍率 / C"
          : "电流 / " + s.unit,
    voltage: s.type.includes("恒压") ? "恒压目标 / V" : "截止电压 / V",
    cutoff: s.cutoffUnit === "C" ? "截止倍率" : "截止电流",
    q: settings.qmode === "areal" ? "截止面容量 / (mAh/cm²)" : "截止容量 / mAh",
    seconds: s.type === "恒流恒压充电" ? "时间截止 / s（必填，含恒流和恒压）" : "时间截止 / s",
    start: "循环起始步",
    count: "循环总次数",
  };
  Object.entries(labels).forEach(([k, l]) => {
    if (k === "cutoff" && active(s, k)) {
      $("rows").append(cutoffEditor(s, k, l));
    } else if (s.type === "恒压充电" && k === "seconds") {
      if (s.seconds !== "") field("原恒压分段时限 / s（合并前清空）", k);
      field("合并 CCCV 总时限 / s（必填）", "combinedSeconds");
    } else if (active(s, k)) field(l, k);
  });
  if (!["循环", "结束"].includes(s.type))
    field("记录间隔 / s（空白沿用全局）", "record");
  if (s.type !== "结束") field("备注", "note");
  if (["循环", "结束"].includes(s.type)) return;
  let p = document.createElement("p");
  p.className = "helper";
  p.textContent = s.type.includes("恒压")
    ? "CCCV 必须同时设置总时限和截止电流，任一先达到即结束。记录间隔不参与截止。"
    : "截止条件留空则不启用；多项填写时任一满足结束。";
  $("rows").append(p);
}
