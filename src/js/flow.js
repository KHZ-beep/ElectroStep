/* SPDX-License-Identifier: GPL-3.0-only */
const BEGIN = Symbol("开始");
function resolveLoops() {
  steps.forEach((s) => {
    if (s.type === "循环") {
      if (s.targetId) {
        let n = steps.findIndex((x) => x.id === s.targetId);
        s.start = n < 0 ? "" : n + 1;
      } else if (+s.start > 0 && steps[+s.start - 1])
        s.targetId = steps[+s.start - 1].id;
    }
  });
}
function render() {
  selectedIds = new Set(
    [...selectedIds].filter((id) => steps.some((s) => s.id === id)),
  );
  resolveLoops();
  if (selected && selected !== BEGIN && !steps.some((s) => s.id === selected)) selected = null;
  if (selectedIds.size === 0 && selected && selected !== BEGIN) selectedIds.add(selected);
  renderTable();
  draw();
  renderProtection();
  $("selectionCount").textContent = selected === BEGIN ? "已选开始" : "已选 " + selectedIds.size + " 步";
}
function svg(tag, attrs) {
  let e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
  return e;
}
function loopLetter(n) {
  let label = "";
  while (n > 0) {
    n--;
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26);
  }
  return label;
}

// Keep group labels out of the protocol: they describe the current layout only.
function drawLoopGroups() {
  const layer = $("loopGroups");
  layer.replaceChildren();
  if (steps.filter((step) => step.type === "循环").length < 2) return;
  let previous = -1, number = 0;
  steps.forEach((loop, end) => {
    if (loop.type !== "循环") return;
    const start = Number(loop.start) - 1;
    const valid = Number.isInteger(start) && start > previous && start < end;
    previous = end;
    const letter = loopLetter(++number);
    const frame = document.createElement("div");
    frame.className = "loop-frame";
    const first = valid ? start : end;
    frame.style.top = 96 + first * 112 - 10 + "px";
    frame.style.height = (end - first) * 112 + 102 + "px";
    const group = steps.slice(first, end + 1);
    frame.classList.toggle("is-selected", group.every(s => selectedIds.has(s.id)));
    const badge = document.createElement("button");
    badge.type = "button";
    badge.className = "loop-badge";
    badge.textContent = "循环 " + letter;
    badge.title = valid
      ? "选中第 " + (start + 1) + "–" + (end + 1) + " 步 · 共 " + loop.count + " 次"
      : "请重新设置循环起点";
    if (!valid) frame.classList.add("is-invalid");
    badge.onclick = () => {
      selectedIds = new Set(group.map(s => s.id));
      selected = selectionAnchor = loop.id;
      render();
    };
    frame.append(badge);
    layer.append(frame);
  });
}
// The return path shares the card geometry, including after a window resize.
let layoutWidth = -1;
new ResizeObserver(() => {
  if (!dragLoop && $("canvas").clientWidth !== layoutWidth) draw();
}).observe($("canvas"));

function draw() {
  recordSummary();
  drawLoopGroups();
  const canvas = $("canvas");
  layoutWidth = canvas.clientWidth;
  const compact = layoutWidth < 440;
  const left = !compact && $("loopGroups").childElementCount ? 80 : 16;
  const rail = compact ? 44 : 64;
  const width = Math.min(290, Math.max(0, layoutWidth - left - rail - 16));
  const right = left + width;
  const center = left + width / 2;
  const x = right + rail;
  canvas.style.setProperty("--card-left", left + "px");
  canvas.style.setProperty("--card-width", width + "px");
  canvas.style.setProperty("--frame-width", (x + 8) + "px");
  canvas.classList.toggle("compact", compact);
  let h = 140 + steps.length * 112;
  $("canvas").style.height = h + "px";
  $("nodes").style.height = h + "px";
  $("nodes").replaceChildren();
  $("links").replaceChildren();
  let defs = svg("defs", {});
  for (let [id, color] of [
    ["arrow", "#68839e"],
    ["red", "#d24b4b"],
  ]) {
    let m = svg("marker", {
      id,
      markerWidth: 10,
      markerHeight: 10,
      refX: 8,
      refY: 3,
      orient: "auto",
    });
    m.append(svg("path", { d: "M0,0 L9,3 L0,6 Z", fill: color }));
    defs.append(m);
  }
  $("links").append(defs);
  function path(d, red = false) {
    if (!red) d = d.replace(/M241/g, "M" + center);
    $("links").append(
      svg("path", {
        d,
        fill: "none",
        stroke: red ? "#d24b4b" : "#68839e",
        "stroke-width": 2,
        "marker-end": "url(#" + (red ? "red" : "arrow") + ")",
      }),
    );
  }
  let begin = document.createElement("button");
  begin.id = "beginNode";
  begin.className = "block terminal" + (selected === BEGIN ? " selected" : "");
  begin.title = "选中后可在第一步前添加或粘贴工步";
  begin.onclick = () => {
    selectedIds.clear();
    selectionAnchor = null;
    selected = BEGIN;
    render();
    $("status").textContent = "已选开始，可从左侧添加工步或粘贴到最前面。";
  };
  begin.style.top = "12px";
  begin.textContent = "开始";
  $("nodes").append(begin);
  path("M241 70 V96");
  steps.forEach((s, i) => {
    let y = 96 + i * 112,
      el = document.createElement("div");
    el.className =
      "block" +
      (selectedIds.has(s.id) ? " selected" : "") +
      (s.type === "循环" ? " loop" : "") +
      (s.type === "结束" ? " terminal" : "");
    el.style.top = y + "px";
    el.dataset.id = s.id;
    el.onclick = (e) => selectNode(s.id, e);
    el.oncontextmenu = (e) => {
      e.preventDefault();
      if (!selectedIds.has(s.id)) selectedIds = new Set([s.id]);
      selected = s.id;
      render();
      $("status").textContent =
        "已选择工步，可用工具栏或 Ctrl+C / Ctrl+V 复制粘贴。";
    };
    let title = document.createElement("b");
    title.textContent =
      i +
      1 +
      ". " +
      (s.activation ? "活化 · " : "") + s.type +
      (!["循环", "结束"].includes(s.type) && protectionText(s.protection)
        ? " · 有保护"
        : "");
    el.append(title);
    let del = document.createElement("button");
    del.textContent = "×";
    del.title = "删除此工步";
    del.className = "delete-node";
    del.onpointerdown = (e) => e.stopPropagation();
    del.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      deleteStep(s.id);
    };
    el.append(del);
    let detail = document.createElement("small");
    detail.textContent = nodeSummary(s);
    el.title = nodeSummary(s);
    if (s.type !== "结束") {
      el.draggable = true;
      el.title += " · 拖动排序，或点击后设置序号";
      el.ondragstart = (e) => {
        movingStep = s.id;
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", s.id);
        el.classList.add("moving");
      };
      el.ondragend = clearMove;
    }
    el.append(detail);
    $("nodes").append(el);
    if (i < steps.length - 1) path(`M241 ${y + 82} V${y + 112}`);
    if (s.type === "循环") {
      const targetY =
          96 +
          (+s.start > 0 && +s.start <= i ? +s.start - 1 : Math.max(0, i - 1)) *
            112 +
          41;
      const tailY = y + 41;
      const tipX = right + 3;
      path(`M${right} ${tailY} H${x} V${targetY} H${tipX}`, true);
      let loopPath = $("links").lastElementChild;
      let handle = svg("circle", {
        cx: x,
        cy: targetY,
        r: 9,
        fill: "#d24b4b",
        stroke: "white",
        "stroke-width": 2,
        class: "handle",
      });
      const headTip = svg("title", {});
      headTip.textContent = "拖动实心圆调整循环起始步";
      handle.append(headTip);
      handle.onpointerdown = (e) => {
        e.preventDefault();
        dragLoop = s.id;
        selected = s.id;
        handle.setPointerCapture(e.pointerId);
      };
      handle.onpointermove = (e) => {
        if (dragLoop !== s.id) return;
        let r = $("canvas").getBoundingClientRect();
        handle.setAttribute("cx", e.clientX - r.left);
        handle.setAttribute("cy", e.clientY - r.top);
        loopPath.setAttribute(
          "d",
          `M${right} ${tailY} H${x} V${e.clientY - r.top} H${e.clientX - r.left}`,
        );
      };
      handle.onpointerup = (e) => {
        let r = $("canvas").getBoundingClientRect(),
          px = e.clientX - r.left,
          py = e.clientY - r.top,
          idx = Math.floor((py - 96) / 112),
          source = steps.findIndex((x) => x.id === s.id);
        if (
          px >= left - 6 &&
          px <= x + 12 &&
          idx >= 0 &&
          idx < source &&
          py <= 96 + idx * 112 + 82 &&
          steps[idx].type !== "结束"
        ) {
          s.targetId = steps[idx].id;
          s.start = idx + 1;
          $("status").textContent = "循环起点已设为第 " + (idx + 1) + " 步";
        } else $("status").textContent = "请把箭头端点拖到循环之前的模块。";
        dragLoop = null;
        render();
      };
      handle.onpointercancel = () => {
        dragLoop = null;
        render();
      };
      $("links").append(handle);
      let tail = svg("circle", {
        cx: right + 12,
        cy: tailY,
        r: 10,
        class: "handle tail-handle",
      });
      let tip = svg("title", {});
      tip.textContent = "拖动尾端到目标工步：循环在该工步之后结束";
      tail.append(tip);
      tail.onpointerdown = (e) => {
        e.preventDefault();
        dragLoop = s.id;
        selected = s.id;
        tail.setPointerCapture(e.pointerId);
      };
      tail.onpointermove = (e) => {
        if (dragLoop !== s.id) return;
        let r = $("canvas").getBoundingClientRect(),
          px = e.clientX - r.left,
          py = e.clientY - r.top;
        tail.setAttribute("cx", px);
        tail.setAttribute("cy", py);
        loopPath.setAttribute("d", `M${px} ${py} H${x} V${targetY} H${tipX}`);
      };
      tail.onpointerup = (e) => {
        let r = $("canvas").getBoundingClientRect(),
          px = e.clientX - r.left,
          py = e.clientY - r.top,
          idx = Math.floor((py - 96) / 112);
        let target = steps[idx];
        if (
          px >= left - 6 &&
          px <= x + 12 &&
          idx >= 0 &&
          py <= 96 + idx * 112 + 82 &&
          target &&
          moveLoopEnd(s.id, target.id)
        )
          $("status").textContent = "循环尾端已移到所选工步之后";
        else $("status").textContent = "尾端须放到回跳起点之后的普通工步上。";
        dragLoop = null;
        render();
      };
      tail.onpointercancel = () => {
        dragLoop = null;
        render();
      };
      $("links").append(tail);
    }
  });
}
function lastMovePosition() {
  return steps.length - (steps.at(-1)?.type === "结束" ? 1 : 0);
}
function moveStep(id, position) {
  const from = steps.findIndex(s => s.id === id);
  if (from < 0 || steps[from].type === "结束") return;
  const max = lastMovePosition();
  if (!Number.isInteger(position) || position < 1 || position > max) {
    $("status").textContent = "请输入 1 到 " + max + " 之间的整数序号。";
    return;
  }
  const next = steps.slice();
  next.splice(position - 1, 0, ...next.splice(from, 1));
  // Preserve each loop's target by identity, including across a renumbering.
  function brokenLoops(list) {
    const invalid = new Set();
    let first = 0;
    list.forEach((step, i) => {
      if (step.type !== "循环") return;
      const start = list.findIndex(s => s.id === step.targetId);
      if (start < first || start >= i || list[start].type === "结束") invalid.add(step);
      first = i + 1;
    });
    return invalid;
  }
  const existing = brokenLoops(steps);
  if ([...brokenLoops(next)].some(loop => !existing.has(loop))) {
    $("status").textContent = "移动会使循环起点失效或跨越另一循环，请先调整循环范围。";
    return;
  }
  steps = next;
  selectNode(id);
  $("nodes").querySelector(".selected")?.scrollIntoView({ block: "nearest" });
  $("status").textContent = "已移至第 " + position + " 步，请核对循环范围。";
}
let movingStep = null;
const dropLine = document.createElement("div");
dropLine.className = "drop-line";
function clearMove() {
  movingStep = null;
  dropLine.remove();
  $("nodes").querySelector(".moving")?.classList.remove("moving");
}
function dropSlot(e) {
  const y = e.clientY - $("canvas").getBoundingClientRect().top;
  return Math.max(0, Math.min(lastMovePosition(), Math.round((y - 81) / 112)));
}
$("viewport").ondragover = e => {
  if (!movingStep) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = "move";
  dropLine.style.top = (81 + dropSlot(e) * 112) + "px";
  $("canvas").append(dropLine);
};
$("viewport").ondragleave = e => {
  if (!$("viewport").contains(e.relatedTarget)) dropLine.remove();
};
$("viewport").ondrop = e => {
  if (!movingStep) return;
  e.preventDefault();
  const id = movingStep, slot = dropSlot(e);
  clearMove();
  moveStep(id, slot + (steps.findIndex(s => s.id === id) < slot ? 0 : 1));
};
function palette() {
  types.forEach((t) => {
    let b = document.createElement("button");
    b.textContent = "+ " + t;
    b.onclick = () => {
      let i = steps.findIndex((s) => s.id === selected);
      if (selected !== BEGIN && i < 0) i = steps.length - 1;
      if (steps[i]?.type !== "结束") i++;
      let s = blank(t);
      if (t === "循环") {
        s.count = 3;
        const first = steps.slice(0, i).map(step => step.type).lastIndexOf("循环") + 1;
        s.start = first < i ? first + 1 : "";
        s.targetId = first < i ? steps[first].id : null;
      }
      steps.splice(Math.max(0, i), 0, s);
      selected = selectionAnchor = s.id;
      selectedIds = new Set([s.id]);
      render();
    };
    $("palette").append(b);
  });
}

let stepClipboard = null;
function selectNode(id, e = {}) {
  if (
    e.shiftKey &&
    selectionAnchor &&
    steps.some((s) => s.id === selectionAnchor)
  ) {
    let a = steps.findIndex((s) => s.id === selectionAnchor),
      b = steps.findIndex((s) => s.id === id);
    let range = steps
      .slice(Math.min(a, b), Math.max(a, b) + 1)
      .map((s) => s.id);
    if (!(e.ctrlKey || e.metaKey)) selectedIds.clear();
    range.forEach((x) => selectedIds.add(x));
  } else if (e.ctrlKey || e.metaKey) {
    if (selectedIds.has(id)) selectedIds.delete(id);
    else selectedIds.add(id);
    selectionAnchor = id;
  } else {
    selectedIds = new Set([id]);
    selectionAnchor = id;
  }
  selected = selectedIds.has(id) ? id : [...selectedIds].at(-1) || null;
  render();
}
function copyStep() {
  let chosen = steps.filter((s) => selectedIds.has(s.id));
  if (!chosen.length) return;
  stepClipboard = JSON.parse(JSON.stringify(chosen));
  $("status").textContent = "已复制 " + chosen.length + " 个工步。";
}
function pasteStep() {
  if (!stepClipboard?.length) {
    $("status").textContent = "请先复制工步";
    return;
  }
  let indices = steps
      .map((s, i) => (selectedIds.has(s.id) ? i : -1))
      .filter((i) => i >= 0),
    i = selected === BEGIN ? 0 : indices.length ? Math.max(...indices) + 1 : steps.length;
  if (i > 0 && steps[i - 1]?.type === "结束") i--;
  let copies = JSON.parse(JSON.stringify(stepClipboard)),
    ids = new Map(copies.map((s) => [s.id, crypto.randomUUID()]));
  copies.forEach((s) => {
    s.id = ids.get(s.id);
    if (s.targetId && ids.has(s.targetId)) s.targetId = ids.get(s.targetId);
  });
  steps.splice(i, 0, ...copies);
  selectedIds = new Set(copies.map((s) => s.id));
  selected = copies[0].id;
  selectionAnchor = selected;
  render();
  $("status").textContent =
    "已粘贴 " + copies.length + " 个工步，块内循环已同步映射。";
}
function deleteSelection() {
  let ids = [...selectedIds];
  if (!ids.length) return;
  let affected = steps.filter(
    (s) =>
      !selectedIds.has(s.id) &&
      s.type === "循环" &&
      selectedIds.has(s.targetId),
  );
  steps = steps.filter((s) => !selectedIds.has(s.id));
  affected.forEach((s) => {
    s.start = "";
    s.targetId = null;
  });
  selectedIds.clear();
  selected = null;
  render();
  $("status").textContent =
    "已删除 " +
    ids.length +
    " 个工步" +
    (affected.length ? "；受影响的循环起点已清空。" : "。");
}
$("copyStep").onclick = copyStep;
$("pasteStep").onclick = pasteStep;
document.addEventListener("keydown", (e) => {
  if (
    !(e.ctrlKey || e.metaKey) ||
    e.altKey ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName) ||
    e.target.isContentEditable
  )
    return;
  if (e.key.toLowerCase() === "c") {
    e.preventDefault();
    copyStep();
  }
  if (e.key.toLowerCase() === "v") {
    e.preventDefault();
    pasteStep();
  }
});
function deleteStep(id) {
  let i = steps.findIndex((s) => s.id === id);
  if (i < 0) return;
  steps.splice(i, 1);
  let affected = steps.filter((s) => s.type === "循环" && s.targetId === id);
  affected.forEach((s) => {
    s.start = "";
    s.targetId = null;
  });
  if (selected === id)
    selected = steps[Math.min(i, steps.length - 1)]?.id || null;
  render();
  $("status").textContent = affected.length
    ? "已删除工步；相关循环起点已清空，请重新拖动设置。"
    : "已删除工步";
}
function moveLoopEnd(loopId, targetId) {
  let loop = steps.find((s) => s.id === loopId),
    target = steps.find((s) => s.id === targetId);
  if (
    !loop ||
    loop.type !== "循环" ||
    !target ||
    ["循环", "结束"].includes(target.type)
  )
    return false;
  let start = steps.findIndex((s) => s.id === loop.targetId),
    end = steps.indexOf(target);
  if (start < 0 || end < start) return false;
  let remaining = steps.filter((s) => s !== loop),
    a = remaining.findIndex((s) => s.id === loop.targetId),
    b = remaining.indexOf(target);
  if (remaining.slice(a, b + 1).some((s) => ["循环", "结束"].includes(s.type)))
    return false;
  remaining.splice(b + 1, 0, loop);
  steps = remaining;
  resolveLoops();
  return true;
}
document.addEventListener("keydown", (e) => {
  if (
    ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName) ||
    e.target.isContentEditable
  )
    return;
  if (e.key === "Delete") {
    e.preventDefault();
    deleteSelection();
  }
});

function fmt(v) {
  return Number.isFinite(Number(v))
    ? String(Number(Number(v).toPrecision(5)))
    : "?";
}
function nodeSummary(s) {
  if (s.type === "结束") return "测试结束";
  if (s.type === "循环")
    return (
      "回到第 " + (s.start || "?") + " 步 · 共 " + (s.count || "?") + " 次"
    );
  let lines = [];
  if (active(s, "value") && s.value !== "")
    lines.push(
      fmt(current(s.value, s)) +
        " mA" +
        (s.unit !== "mA" ? "（" + s.value + " " + s.unit + "）" : ""),
    );
  let conditions = [];
  if (active(s, "voltage") && s.voltage !== "")
    conditions.push(
      (s.type.includes("恒压") ? "电压 " : "截止 ") + s.voltage + " V",
    );
  if (active(s, "cutoff") && s.cutoff !== "")
    conditions.push("截止 " + (s.cutoffUnit === "C" ? s.cutoff + " C · " : "") + fmt(cutoffCurrent(s)) + " mA");
  if (active(s, "q") && s.q !== "")
    conditions.push(
      fmt(capacity(s.q)) +
        " mAh" +
        (settings.qmode === "areal" ? " (" + s.q + " mAh/cm²)" : ""),
    );
  if (active(s, "seconds") && s.seconds !== "")
    conditions.push(s.seconds + " s");
  if (s.type === "恒压充电" && s.combinedSeconds) conditions.push("合并总时限 " + s.combinedSeconds + " s");
  if (conditions.length) lines.push(conditions.join(" · "));
  if (!lines.length) lines.push("待设置参数");
  let pr = { ...settings.protection, ...s.protection },
    labels = {
      voltage_min_V: "V≥",
      voltage_max_V: "V≤",
      current_max_mA: "I≤",
      capacity_max_mAh: "Q≤",
      temperature_min_C: "T≥",
      temperature_max_C: "T≤",
    };
  let ps = Object.entries(pr)
    .filter(([k, v]) => v !== "" && labels[k])
    .map(([k, v]) => labels[k] + v);
  const interval = effectiveRecord(s);
  if (interval !== "")
    lines[0] += (hasLocalRecord(s) ? " · 单步记录 " : " · 全局记录 ") + interval + " s";
  if (ps.length) lines.push("保护 " + ps.join(" / "));
  else if (s.note) lines.push(s.note);
  return lines.join("\n");
}
