/* SPDX-License-Identifier: GPL-3.0-only */
$("template").onclick = () => {
  let v = $("preset").value;
  let rates =
    v === "liRate"
      ? String(settings.liSeq)
          .trim()
          .split(/[,，\s]+/)
          .map(Number)
      : v === "rates"
        ? String(settings.rates)
            .split(/[,，\s]+/)
            .filter(Boolean)
            .map(Number)
        : [num(metal() ? settings.current : settings.rate)];
  const staged = ["liRate", "ccd"].includes(v),
    timed = staged && settings.halfMode === "time";
  const fail = (msg) => {
    alert(msg);
    $("status").textContent = msg;
  };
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
      1 >
    1000
  )
    return fail("生成后超过 1000 步，请减少阶梯");
  if (
    !rates.length ||
    rates.some((r) => !positive(r)) ||
    !Number.isInteger(+settings.cycles) ||
    +settings.cycles < 1 ||
    !positive(
      timed ? settings.halfTime : staged ? settings.stageLimit : settings.limit,
    ) ||
    !Number.isFinite(+settings.rest) ||
    +settings.rest < 0 ||
    (metal() && !timed && !positive(settings.q))
  ) {
    $("status").textContent = "请检查倍率/电流、容量、循环次数和时间";
    return;
  }
  steps = [];
  rates.forEach((r) => {
    let start = steps.length + 1;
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
        blank("恒流恒压充电", {
          value: r,
          voltage: settings.upper,
          cutoff: settings.cut,
          seconds: settings.limit,
        }),
      );
      pushRest();
      steps.push(
        blank("恒流放电", {
          value: r,
          voltage: settings.lower,
          seconds: settings.limit,
        }),
      );
      pushRest();
    }
    if (+settings.cycles > 1)
      steps.push(blank("循环", { start, count: settings.cycles }));
  });
  steps.push(blank("结束"));
  render();
  validate();
};
