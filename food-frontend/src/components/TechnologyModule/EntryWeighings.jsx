import React from "react";
import Tooltip from "@mui/material/Tooltip";
import { Field } from "./TechnologyFields";
import { formatCalculatedPercent, formatNumber } from "./technologyFormat";

const labels = ["Тара m₀, г", "Бюкс с навеской до сушки m₁, г", "Бюкс с навеской после сушки m₂, г"];
const hints = ["Масса пустой бюксы с песком и палочкой", "Масса бюксы с навеской до сушки", "Масса бюксы с навеской после конечной сушки"];
const masses = ["m0_g", "m1_g", "m2_g"];
const oilFreeMasses = masses.map(key => key.replace("_g", "_without_oil_g"));
const oilFreeResidue = "reported_dry_residue_without_oil_g";
export const oilFreePercent = "reported_dry_matter_without_oil_pct";

export const decimal = value => String(value ?? "").trim().replace(",", ".") || null;
const hasMass = row => oilFreeMasses.some(key => decimal(row[key]) != null);

export function parallelValues(row, oil) {
  const keys = [...masses];
  if (oil) keys.push(...oilFreeMasses, oilFreeResidue, oilFreePercent);
  const values = Object.fromEntries(keys.map(key => [key, decimal(row[key])]));
  if (oil && hasMass(row)) values[oilFreeResidue] = values[oilFreePercent] = null;
  if (row.parallel_number != null) values.parallel_number = row.parallel_number;
  return values;
}

function calculate(row, keys) {
  const values = keys.map(key => decimal(row[key]));
  const errors = {};
  values.forEach((v, i) => {
    if (v && !/^\+?(?:\d{1,8}(?:\.\d{0,6})?|\.\d{1,6})$/.test(v)) errors[keys[i]] = "Введите массу в граммах, до 6 знаков после запятой.";
  });
  const [m0, m1, m2] = values.map(Number);
  if (values[0] && values[1] && m1 <= m0) errors[keys[1]] = "Масса с навеской должна превышать массу тары.";
  if (values[2] && values[1] && m2 > m1) errors[keys[2]] = "После сушки масса больше, чем до неё.";
  if (values[2] && values[0] && m2 < m0) errors[keys[2]] = "Масса меньше массы тары.";
  if (Object.keys(errors).length || !values.every(Boolean)) return { errors };
  return { errors, residue: m2 - m0, percent: (m2 - m0) * 100 / (m1 - m0) };
}

export function completeParallel(row, oil) {
  return calculate(row, masses).percent != null &&
    (!oil || !hasMass(row) || calculate(row, oilFreeMasses).percent != null);
}

export default function EntryWeighings({ rows, onEdit, onAdd, onRemove, errors, oil = false }) {
  const keys = oil ? oilFreeMasses : masses;
  const results = rows.map(row => calculate(row, keys));
  const complete = results.every(result => result.percent != null);
  const average = key => results.reduce((total, row) => total + row[key], 0) / rows.length;
  return <div className="technology-stack">
    <table className="entry-weighings" aria-label={oil ? "Параллели без учёта масла" : "Параллели"}>
      <thead><tr>
        <th>№</th>
        {labels.map((label, i) => <th key={label}>
          <Tooltip title={hints[i]}><span tabIndex={0}>{label} ⓘ</span></Tooltip>
        </th>)}
        <th><Tooltip title="m₂ − m₀"><span tabIndex={0}>Сухой остаток, г ⓘ</span></Tooltip></th>
        <th><Tooltip title="(m₂ − m₀) / (m₁ − m₀) × 100 %"><span tabIndex={0}>Сухие вещества, % ⓘ</span></Tooltip></th>
        {!oil && <th aria-label="Действия" />}
      </tr></thead>
      <tbody>{rows.map((row, i) => {
        const { errors: local, residue, percent } = results[i];
        const number = row.number;
        const field = (key, label) => {
          const name = `analysis.parallels.${i}.${key}`;
          return <Field name={name} label={label} required={!oil} inputMode="decimal" value={row[key] ?? ""}
            onChange={event => onEdit(row.id, key, event.target.value)} error={local[key] || errors[name]} />;
        };
        return <tr key={row.id} aria-label={`Параллель ${number}`}>
          <th scope="row"><span>Параллель </span>{number}</th>
          {keys.map((key, j) => <td key={key}>{field(key, labels[j] + (oil ? " (без учёта масла)" : ""))}</td>)}
          <td>{oil && !hasMass(row) ? field(oilFreeResidue, "Сухой остаток без учёта масла, г")
            : <><span>Сухой остаток, г</span>{formatNumber(residue)}</>}</td>
          <td>{oil && !hasMass(row) ? field(oilFreePercent, "Массовая доля без учёта масла, %")
            : <><span>Сухие вещества, %</span>{formatCalculatedPercent(percent)}</>}</td>
          {!oil && <td>{rows.length > 1 && <button type="button" aria-label={`Убрать параллель ${number}`}
            onClick={() => onRemove(row.id)}>×</button>}</td>}
        </tr>;
      })}</tbody>
      {complete && <tfoot><tr><th colSpan="4">Среднее</th><td><span>Сухой остаток, г</span>{formatNumber(average("residue"))}</td>
        <td colSpan={oil ? 1 : 2}><span>Сухие вещества, %</span>{formatCalculatedPercent(average("percent"))}</td></tr></tfoot>}
    </table>
    {!oil && <div>
      <button type="button" name="analysis.parallels" onClick={onAdd}>+ Добавить параллель</button>
      {errors["analysis.parallels"] && <p className="technology-error">{errors["analysis.parallels"]}</p>}
    </div>}
  </div>;
}
