/* SPDX-License-Identifier: GPL-3.0-only */
function restorePlan(d) {
  if (
    !["electrostep-plan"].includes(d.format) ||
    d.version !== 3 ||
    !["cycle", "rates", "lili", "licu", "liRate", "ccd", "float"].includes(
      d.preset,
    ) ||
    !d.settings ||
    !["density", "direct"].includes(d.settings.mode) ||
    !["areal", "direct"].includes(d.settings.qmode) ||
    !Array.isArray(d.steps) ||
    d.steps.length > 1000 ||
    d.steps.some(
      (s) =>
        !s ||
        !types.includes(s.type) ||
        ["value", "voltage", "cutoff", "q", "seconds", "start", "count"].some(
          (k) => s[k] !== "" && !Number.isFinite(Number(s[k])),
        ),
    )
  )
    throw Error("无效的 v3 方案");
  settings = { ...structuredClone(defaults), ...d.settings };
  if (d.settings.stageLimit == null && ["liRate", "ccd"].includes(d.preset))
    settings.stageLimit = d.settings.limit;
  if (settings.xmlHead) {
    const { SCQ, SCQ_F } = settings.xmlHead;
    settings.xmlHead = { SCQ, SCQ_F };
  }
  steps = d.steps.map((s) => blank(s.type, s));
  $("preset").value = d.preset;
  $("name").value = d.name;
  config();
  validate();
}
const libraryKey = "electrostep.templates.v1";
function withLibrary(fn) {
  try {
    let plans = JSON.parse(localStorage.getItem(libraryKey) || "[]");
    fn(plans);
  } catch (e) {
    alert("模板操作失败，请使用保存方案备份 JSON。" + e.message);
  }
}
function listPlans(plans, index = 0) {
  const list = $("customList");
  list.replaceChildren();
  plans.forEach((p, i) => list.add(new Option(p.name, i)));
  if (!plans.length) list.add(new Option("暂无模板", ""));
  list.selectedIndex = Math.min(index, list.options.length - 1);
  $("usePlan").disabled = $("removePlan").disabled = !plans.length;
}
$("libraryBtn").onclick = () => {
  $("library").hidden = !$("library").hidden;
  if (!$("library").hidden) withLibrary(listPlans);
};
$("storePlan").onclick = () =>
  withLibrary((plans) => {
    const name = $("customName").value.trim();
    if (!name || !steps.length) return alert("请填写模板名称并添加工步");
    let i = plans.findIndex((p) => p.name === name);
    if (i < 0) i = plans.length;
    else if (!confirm("覆盖同名模板？")) return;
    resolveLoops();
    plans[i] = {
      name,
      version: 3,
      format: "electrostep-plan",
      preset: $("preset").value,
      settings,
      steps,
    };
    localStorage.setItem(libraryKey, JSON.stringify(plans));
    listPlans(plans, i);
  });
$("usePlan").onclick = () =>
  withLibrary((plans) => {
    const plan = plans[$("customList").value];
    if (
      !plan ||
      (steps.length && !confirm("载入模板将替换当前流程和参数，继续？"))
    )
      return;
    restorePlan(plan);
    $("customName").value = plan.name;
    $("viewport").scrollTop = 0;
  });
$("removePlan").onclick = () =>
  withLibrary((plans) => {
    if (!confirm("删除所选模板？")) return;
    plans.splice(+$("customList").value, 1);
    localStorage.setItem(libraryKey, JSON.stringify(plans));
    listPlans(plans);
  });
function exported() {
  resolveLoops();
  return steps.map((s) => ({
    ...s,
    current_mA: active(s, "value") && s.value !== "" ? current(s.value, s) : "",
    cutoff_mA:
      active(s, "cutoff") && s.cutoff !== "" ? current(s.cutoff, s) : "",
    capacity_mAh: active(s, "q") && s.q !== "" ? capacity(s.q) : "",
  }));
}
function downloadFile(text, ext) {
  let url = URL.createObjectURL(
      new Blob([text], { type: "text/plain;charset=utf-8" }),
    ),
    a = document.createElement("a");
  a.href = url;
  a.download =
    ($("name").value || "方案").replace(/[\\/:*?"<>|]/g, "_") + "." + ext;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$("json").onclick = () => reviewExport("plan");
function write_plan() {
  if (validate())
    downloadFile(
      JSON.stringify(
        {
          format: "electrostep-plan",
          version: 3,
          name: $("name").value,
          preset: $("preset").value,
          settings,
          steps: exported(),
        },
        null,
        2,
      ),
      "json",
    );
}
$("load").onclick = () => $("file").click();
$("file").onchange = async (e) => {
  try {
    let file = e.target.files[0];
    if (!file) return;
    if (/\.xml$/i.test(file.name)) {
      let bytes = await file.arrayBuffer(),
        text;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch {
        text = new TextDecoder("gb18030", { fatal: true }).decode(bytes);
      }
      readStepsXML(text, file.name);
      return;
    }
    let d = JSON.parse(await file.text());
    restorePlan(d);
  } catch (err) {
    $("status").textContent = "打开失败：" + err.message;
  }
  e.target.value = "";
};
$("preset").onchange = () => {
  steps = [];
  delete settings.xmlHead;
  $("config").closest("details").open = true;
  config();
  $("status").textContent = "请配置所选方案，再生成工步。";
};
$("add").onclick = () => {
  steps.push(blank());
  render();
};
