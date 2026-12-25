/* SPDX-License-Identifier: GPL-3.0-only */
steps = [
  blank("恒流充电"),
  blank("静置", { seconds: 600 }),
  blank("恒流放电"),
  blank("结束"),
];
selected = steps[0].id;
palette();
config();
