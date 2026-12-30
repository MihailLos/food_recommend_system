import React, { useState } from "react";
import { NutrientCells, nutrientKeys } from "./ReferenceTable";
import { ALL_COLUMNS } from "../../config/column";
import { formatNumber as fmt, formatCalculatedPercent as fixed } from "./technologyFormat";

const sources = { product: "для продукта", subtype: "для подгруппы", type: "для группы" };
const labels = Object.fromEntries(ALL_COLUMNS.map(col => [col.key, col.label]));
Object.assign(labels, { weight: "Масса продукта, г", dry: "Масса СВ, г", pct: "МД СВ, %" });

export function MethodMenu({ options, select }) {
  const [query, setQuery] = useState("");
  const matches = options.filter(item => item.name.toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="reference-menu">
    <input autoFocus type="search" aria-label="Поиск обработки" placeholder="Поиск обработки"
      value={query} onChange={event => setQuery(event.target.value)} />
    <button type="button" onClick={() => select(null)}>Без обработки</button>
    {matches.map(item => <button type="button" key={item.id} onClick={() => select(item.id)}>{item.name}</button>)}
    {!matches.length && <small>Нет совпадений</small>}
  </div>;
}

function signed(value) {
  const size = Math.abs(value);
  if (!size) return "0";
  const sign = value > 0 ? "+" : "−";
  return sign + (size < 0.000001 ? "< 0,000001" : fmt(size));
}
const trend = value => value > 0 ? "↑ " : value < 0 ? "↓ " : "";

function change(before, after) {
  if (before == null || after == null) return null;
  const delta = after - before;
  const absolute = Math.abs(delta) < 1e-12 ? 0 : delta;
  return { absolute, relative: before === 0 ? null : absolute / before * 100 };
}

function calculation(method, before, after, key) {
  const rate = method.rates[key];
  const delta = change(before[key], after[key]);
  const dryKeys = Object.keys(method.rates).filter(k => !["weight", "water_g", "energy_kcal"].includes(k));
  return <>
    <p>{method.name} — правило {sources[method.scope]}</p>
    {key === "dry" || key === "pct" ? <>
      {method.reason ? <p>{method.reason}</p> : key === "pct"
        ? <p>Масса СВ / масса готового продукта × 100 % = {fmt(after.dry)} / {fmt(after.weight)} × 100 % = {fixed(after.pct)} %</p>
        : <>
          <p>Исходная масса СВ минус суммарные потери веществ в граммах</p>
          <p>{fmt(before.dry)} − ({fmt(before.dry - after.dry)}) = {fixed(after.dry)} г</p>
          {dryKeys.length > 0 && <table><thead><tr><th>Вещество</th><th>Потери, %</th><th>Потери, г</th></tr></thead>
            <tbody>{dryKeys.map(k => <tr key={k}><td>{labels[k]}</td><td>{fmt(method.rates[k])}</td>
              <td>{fmt(method.rates[k] === 0 ? 0 : before[k] * method.rates[k] / 100 / (k.endsWith("_mg") ? 1000 : 1))}</td>
            </tr>)}</tbody></table>}
          <p>Учтены все заданные коэффициенты для сухих веществ, включая скрытые столбцы. Потери воды и энергии в сумму не входят.</p>
        </>}
    </> : method.invalid.includes(key) ? <p>Некорректный коэффициент потерь.</p>
      : rate == null ? <p>Коэффициент не задан. Сохранено исходное количество.</p>
      : <p>{fmt(before[key])} × (1 − ({fmt(rate)}) / 100) = {fmt(after[key])}</p>}
    {key === "dry" && after.dry != null && after.water_g != null &&
      Math.abs(after.weight - after.water_g - after.dry) >= 0.005 &&
      <p>Масса продукта за вычетом воды составляет {fmt(after.weight - after.water_g)} г.
        Расхождение с массой СВ связано с раздельным применением коэффициентов потерь массы, воды и пищевых веществ.</p>}
    {delta && <p>Изменение — {signed(delta.absolute)} {key === "pct" ? "п. п." : labels[key].split(", ").pop()}
      {delta.relative == null ? ". При исходном нуле относительное изменение не определено." : " (" + signed(delta.relative) + " %)"}</p>}
  </>;
}

export default function ProcessingResults({ product, method, mass, dryMass, dryPct, visible, explain }) {
  const before = { weight: mass, dry: dryMass, pct: dryPct };
  const after = {};
  const fields = ["weight", "water_g", "dry", "pct"];
  for (const key of [...fields, ...nutrientKeys]) {
    if (key === "dry" || key === "pct") continue;
    if (key !== "weight") before[key] = product[key] == null ? null : product[key] * (mass / 100);
    after[key] = before[key] == null || method.invalid.includes(key)
      ? null : before[key] * (1 - (method.rates[key] ?? 0) / 100);
  }
  after.pct = method.dry_pct;
  after.dry = after.pct == null || after.weight == null ? null : after.weight * after.pct / 100;
  const incomplete = Object.keys(before).some(key => before[key] > 0 &&
    !["dry", "pct", "water_g", "energy_kcal", "weight"].includes(key) && method.rates[key] == null);
  const assumed = key => key === "dry" || key === "pct"
    ? incomplete || (key === "pct" && method.rates.weight == null) : method.rates[key] == null;
  function readyCell(key) {
    const value = after[key];
    const dry = key === "dry" || key === "pct";
    const missing = value != null && assumed(key);
    return <td key={key}>{value == null && !dry && !method.invalid.includes(key) ? "—" :
      <button type="button" aria-label={labels[key] + " после обработки — " + product.name}
        title={missing ? "Не все коэффициенты заданы" : "Показать расчёт"}
        onClick={event => explain({ anchor: event.currentTarget, name: product.name, label: labels[key],
          content: calculation(method, before, after, key) })}>
        {dry ? fixed(value) : fmt(value)}{missing && <sup>*</sup>}{value == null && " ⓘ"}
      </button>}</td>;
  }
  function changeCell(key) {
    const delta = change(before[key], after[key]);
    return <td key={key}>{delta == null ? "—" : <>
      {trend(delta.absolute)}{signed(delta.absolute)}{key === "pct" && " п. п."}
      <small>{delta.relative == null ? "—" : signed(delta.relative) + " %"}</small>
    </>}</td>;
  }
  return <>
    <tr className="reference-ready">
      <th scope="row">После обработки</th><td>{method.name}</td>
      {fields.map(readyCell)}
      <NutrientCells visible={visible}>{readyCell}</NutrientCells>
    </tr>
    <tr className="reference-change">
      <th scope="row">Изменение</th><td>От исходного</td>
      {fields.map(changeCell)}
      <NutrientCells visible={visible}>{changeCell}</NutrientCells>
    </tr>
  </>;
}
