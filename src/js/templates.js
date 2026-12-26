/* SPDX-License-Identifier: GPL-3.0-only */
function materialRates(preset) {
  if (preset === "cycle") return [Number(settings.rate)];
  return String(settings.rates).split(/[,，\s]+/).filter(Boolean).map(Number);
}

function chargeLimit(preset, rate) {
  // The timer covers both phases. This editable estimate is not a device setting.
  return settings.chargeLimits?.[preset + ":" + rate] ?? Math.round(3600000 / rate) / 1000;
}

$("template").onclick = () => {
  let v = $("preset").value;
  let rates =
    v === "liRate"
      ? String(settings.liSeq)
          .trim()
          .split(/[,，\s]+/)
          .map(Number)
      : v === "rates" || v === "cycle"
        ? materialRates(v)
        : [num(metal() ? settings.current : settings.rate)];
  const staged = ["liRate", "ccd"].includes(v),
    timed = staged && settings.halfMode === "time";
  const fail = (msg) => {
    alert(msg);
    $("status").textContent = msg;
  };
  const material = v === "cycle" || v === "rates";
  const activate = material && settings[v + "Activation"] === true;
  const withCV = material && settings[v + "Charge"] === "cccv";
  if (material) {
    if (!rates.length || rates.some(r => !positive(r))) return fail("请填写正数倍率");
    if (settings.upper === "" || settings.lower === "" ||
        !Number.isFinite(+settings.upper) || !Number.isFinite(+settings.lower) ||
        +settings.upper <= +settings.lower)
      return fail("请填写有效的充放电电压，充电上限须高于放电下限");
    if (withCV) {
      for (const r of rates) {
        if (!positive(settings.cut) || +settings.cut >= r)
          return fail(r + " C：恒压截止倍率必须大于零且低于充电倍率");
        const seconds = Number(chargeLimit(v, r));
        if (!positive(seconds) || !validRecord(seconds))
          return fail(r + " C：请填写有效的恒流恒压总时限（秒）");
      }
    }
  }
  if (v === "ccd") {
    let a = +settings.ccdStart,
      b = +settings.ccdEnd,
      h = +settings.ccdStep,
      n = (b - a) / h;
    if (
      !positive(a) ||
      !positive(h) ||
      b <= a ||
      !Number.isFinite(n) ||
      n > 999 ||
      Math.abs(n - Math.round(n)) > 1e-8
    )
      return fail(
        "请检查 CCD 起点、终点和正步长，终点须落在阶梯上，最多 1000 级",
      );
    rates = Array.from(
      { length: Math.round(n) + 1 },
      (_, i) => +(a + i * h).toPrecision(12),
    );
  }
  if (v === "float") {
    if (
      !positive(settings.floatV) ||
      !positive(settings.floatHours) ||
      !positive(settings.floatRate) ||
      !positive(settings.mass) ||
      !positive(settings.capacity) ||
      !positive(settings.floatHours * 3600)
    )
      return fail("请填写有效浮充电压、倍率、时长、质量和比容量");
    if (!positive(settings.floatCut) || +settings.floatCut >= +settings.floatRate)
      return fail("浮充截止倍率须大于零且小于限流倍率");
    rates = [+settings.floatRate];
  }
  if (
    staged &&
    (!positive(settings.area) ||
      (settings.mode === "density" &&
        rates.some((r) => !positive(r * settings.area))))
  )
    return fail("请检查电极面积及电流密度");
  if (
    rates.length *
      (2 + (+settings.rest > 0 ? 2 : 0) + (+settings.cycles > 1 ? 1 : 0)) +
      (activate ? (+settings.rest > 0 ? 5 : 3) : 0) + 1 >
    1000
  )
    return fail("生成后超过 1000 步，请减少阶梯");
  if (
    !rates.length ||
    rates.some((r) => !positive(r)) ||
    !Number.isInteger(+settings.cycles) ||
    +settings.cycles < 1 ||
    (!material && !positive(
      timed ? settings.halfTime : staged ? settings.stageLimit : settings.limit,
    )) ||
    !Number.isFinite(+settings.rest) ||
    +settings.rest < 0 ||
    (metal() && !timed && !positive(settings.q))
  ) {
    $("status").textContent = "请检查倍率/电流、容量、循环次数和时间";
    return;
  }
  steps = [];
  // Activation runs once before the entire rate sequence, never inside a test loop.
  const stages = rates.map(rate => ({ rate, count: settings.cycles }));
  if (activate) stages.unshift({ rate: 0.2, count: 2, activation: true });
  stages.forEach(({ rate: r, count, activation }) => {
    const start = steps.length + 1;
    const useCV = withCV && !activation;
    let pushRest = () => {
      if (+settings.rest > 0)
        steps.push(blank("静置", { seconds: settings.rest }));
    };
    if (v === "float") {
      steps.push(
        blank("恒流充电", {
          value: r,
          voltage: settings.floatV,
          seconds: settings.limit,
          note: "预充",
        }),
        blank("恒流恒压充电", {
          value: r,
          voltage: settings.floatV,
          seconds: +settings.floatHours * 3600,
          cutoff: settings.floatCut,
          cutoffUnit: "C",
          note: "限流浮充",
        }),
      );
      pushRest();
    } else if (metal()) {
      let q = timed ? "" : settings.q,
        seconds = timed
          ? settings.halfTime
          : staged
            ? settings.stageLimit
            : settings.limit;
      steps.push(
        blank("恒流放电", {
          value: r,
          q,
          seconds,
          note: v === "licu" ? "Cu 沉积（确认接线）" : "方向 A（确认接线）",
        }),
      );
      pushRest();
      steps.push(
        blank("恒流充电", {
          value: r,
          q: v === "licu" ? "" : q,
          voltage: v === "licu" ? settings.strip : "",
          seconds,
          note: v === "licu" ? "Cu 剥离至截止电压" : "方向 B（确认接线）",
        }),
      );
      pushRest();
    } else {
      steps.push(
        blank(useCV ? "恒流恒压充电" : "恒流充电", {
          value: r,
          voltage: settings.upper,
          cutoff: useCV ? settings.cut : "",
          cutoffUnit: "C",
          seconds: useCV ? Number(chargeLimit(v, r)) : "",
        }),
      );
      pushRest();
      steps.push(
        blank("恒流放电", {
          value: r,
          voltage: settings.lower,
        }),
      );
      pushRest();
    }
    if (+count > 1) steps.push(blank("循环", { start, count }));
    if (activation) {
      for (const step of steps.slice(start - 1)) step.activation = true;
    }
  });
  steps.push(blank("结束"));
  render();
  validate();
};
