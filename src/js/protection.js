/* SPDX-License-Identifier: GPL-3.0-only */
function protectionText(p) {
  return protectionFields
    .filter(([k]) => p?.[k] != null && p[k] !== "")
    .map(([k, label]) => {
      let [name, unit] = label.split(" / ");
      return name + " " + p[k] + " " + unit;
    })
    .join("、");
}
function updateProtectionInfo() {
  const global = protectionText(settings.protection),
    jump = $("protectJump"),
    panel = $("protectPanel");
  $("globalInfo").textContent = global ? " · " + global : " · 未设置全局保护";
  jump.replaceChildren(new Option("", ""));
  steps.forEach((s, i) => {
    let text = protectionText(s.protection);
    if (text && !["循环", "结束"].includes(s.type))
      jump.add(
        new Option("第 " + (i + 1) + " 步 · " + s.type + " · " + text, s.id),
      );
  });
  const count = jump.options.length - 1;
  jump.options[0].text = count
    ? "单步保护 · " + count + " 步已设置，选择查看"
    : "单步保护 · 未设置";
  jump.disabled = !count;
  jump.onchange = () => {
    if (!jump.value) return;
    selectNode(jump.value);
    $("nodes").querySelector(".selected")?.scrollIntoView({ block: "nearest" });
    panel.open = true;
    panel.scrollIntoView({ block: "nearest" });
  };
  const step = steps.find((x) => x.id === selected),
    local = protectionText(step?.protection);
  panel.hidden = !step || ["循环", "结束"].includes(step.type);
  $("protectInfo").textContent =
    "本步保护 · " + (local || (global ? "沿用全局" : "未设置"));
  for (let input of $("stepProtection").querySelectorAll("input")) {
    let value = settings.protection[input.dataset.key];
    input.placeholder =
      value != null && value !== "" ? "全局 " + value : "未设置";
  }
}
function renderProtection() {
  function editor(container, obj) {
    container.replaceChildren();
    protectionFields.forEach(([key, label]) => {
      let l = document.createElement("label");
      l.textContent = label + " ";
      let input = document.createElement("input");
      input.type = "number";
      input.step = "any";
      input.dataset.key = key;
      if (!key.startsWith("voltage_")) l.textContent += "（仅方案）";
      input.value = obj[key] ?? "";
      input.oninput = () => {
        if (input.value === "") delete obj[key];
        else obj[key] = input.value;
        updateProtectionInfo();
        draw();
      };
      l.append(input);
      container.append(l);
    });
  }
  settings.protection ||= {};
  editor($("globalProtection"), settings.protection);
  let s = steps.find((x) => x.id === selected);
  $("stepProtection").replaceChildren();
  if (s && !["循环", "结束"].includes(s.type)) {
    s.protection ||= {};
    editor($("stepProtection"), s.protection);
  }
  const panel = $("protectPanel");
  if (panel.dataset.step !== String(selected)) {
    panel.dataset.step = String(selected);
    panel.open = !!protectionText(s?.protection);
    panel.closest(".inspector").scrollTop = 0;
  }
  updateProtectionInfo();
}
function protectionErrors() {
  let errors = [];
  function check(p, label) {
    for (let [key] of protectionFields) {
      if (
        p[key] !== undefined &&
        (!Number.isFinite(Number(p[key])) ||
          (["current_max_mA", "capacity_max_mAh"].includes(key) &&
            !positive(p[key])))
      )
        errors.push(label + "：保护参数无效");
    }
    for (let prefix of ["voltage", "temperature"]) {
      let unit = prefix === "voltage" ? "V" : "C",
        lo = p[prefix + "_min_" + unit],
        hi = p[prefix + "_max_" + unit];
      if (lo !== undefined && hi !== undefined && +lo >= +hi)
        errors.push(label + "：保护下限必须小于上限");
    }
  }
  check(settings.protection || {}, "全局");
  steps.forEach((s, i) =>
    check({ ...settings.protection, ...s.protection }, "第 " + (i + 1) + " 步"),
  );
  return errors;
}
$("deleteSelected").onclick = () => deleteSelection();

const voltageKeys = ["voltage_min_V", "voltage_max_V"];
function resetVolt(list) {
  for (const s of list)
    if (s.protection) for (const k of voltageKeys) delete s.protection[k];
  render();
}
$("inherit").onclick = () => resetVolt(steps.filter((s) => s.id === selected));
$("syncVolt").onclick = () => {
  if (!voltageKeys.some((k) => settings.protection[k] != null))
    return alert("请先设置全局电压保护");
  if (
    confirm(
      "将清除所有单步电压上下限，含全局未填写的方向。确认全部改为继承全局？",
    )
  )
    resetVolt(steps);
};
