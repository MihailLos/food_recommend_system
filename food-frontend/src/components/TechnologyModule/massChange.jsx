import { formatCalculatedPercent } from "./technologyFormat";

export const massFormat = new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 6 });

export function massChange(before, after) {
  if (before == null || after == null || Number(before) <= 0) return "Нет данных для сравнения";
  // Compare integer micrograms to preserve the six decimal places stored for each weighing.
  const start = Math.round(Number(before) * 1e6);
  const delta = Math.round(Number(after) * 1e6) - start;
  if (!delta) return "Без изменений — 0,00 г (0,00 %)";
  const percent = Math.abs(delta) * 100 / start;
  return (
    <>
      <span aria-hidden="true">{delta > 0 ? "↑" : "↓"}</span>
      <span className="technology-visually-hidden">{delta > 0 ? "Увеличение массы" : "Уменьшение массы"}</span>
      {" "}{massFormat.format(Math.abs(delta) / 1e6)} г ({percent < 0.005 ? "< 0,01" : formatCalculatedPercent(percent)} %)
    </>
  );
}
