import React, { useEffect, useMemo, useState } from "react";
import Popover from "@mui/material/Popover";
import { fetchCatalogExport } from "../../api/products";
import { ALL_COLUMNS } from "../../config/column";
import { normalizeProduct } from "../../utils/normalize";
import { parseRuNumber } from "../../utils/number";
import { formatNumber, formatCalculatedPercent as fixed } from "./technologyFormat";

const groups = {
  "Макронутриенты": ["protein_g", "fats_g", "carbs_g", "fiber_g", "energy_kcal"],
  "Минеральные вещества": ["ash_g", "na_mg", "k_mg", "ca_mg", "mg_mg", "p_mg", "fe_mg"],
  "Витамины": ["beta_carotene_mg", "b1_mg", "b2_mg", "pp_mg", "c_mg"],
  "Прочие вещества": ["organic_acids_g"],
};
const columns = Object.fromEntries(ALL_COLUMNS.map(col => [col.key, col]));
const collator = new Intl.Collator("ru", { numeric: true });

const ProductRow = React.memo(function ProductRow({ product, masses, keys, explain }) {
  const { id, name } = product;
  const [input, setInput] = useState(() => masses.get(id) ?? "100");
  const parsed = parseRuNumber(input);
  const mass = /^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(input.trim()) && Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  const water = parseRuNumber(product.water_g);
  const dryPct = water != null && water >= 0 && water <= 100 ? 100 - water : null;
  const scale = value => value == null || mass == null ? null : value * (mass / 100);
  const dryMass = scale(dryPct);

  function change(event) {
    const value = event.target.value;
    setInput(value);
    masses.set(id, value);
  }

  function dryCell(value, label, formula) {
    return <td className="reference-dry">{value == null ? "—" :
      <button type="button" aria-label={label + " — " + name + ", " + fixed(value)}
        onClick={event => explain({ anchor: event.currentTarget, name, label, formula: formula() })}>
        {fixed(value)} <span aria-hidden="true">ⓘ</span>
      </button>}</td>;
  }

  return <tr>
    <th scope="row">{name}</th>
    <td>
      <input inputMode="decimal" aria-label={"Масса продукта, г — " + name} value={input}
        aria-invalid={mass == null} onChange={change} />
      {mass == null && <small className="technology-error">Введите массу больше нуля</small>}
    </td>
    <td>{dryPct == null ? "—" : formatNumber(scale(water))}</td>
    {dryCell(dryMass, "Масса сухих веществ",
      () => `Масса продукта × (100 − вода в 100 г) / 100 = ${formatNumber(mass)} × (100 − ${formatNumber(water)}) / 100 = ${fixed(dryMass)} г`)}
    {dryCell(dryPct, "Массовая доля сухих веществ",
      () => `(100 − вода в 100 г) / 100 × 100 % = (100 − ${formatNumber(water)}) / 100 × 100 % = ${fixed(dryPct)} %`)}
    {keys.map(key => <td key={key}>{formatNumber(scale(parseRuNumber(product[key])))}</td>)}
  </tr>;
});

export default function ReferenceProducts({ masses }) {
  const [products, setProducts] = useState(null);
  const [failed, setFailed] = useState(false);
  const [visible, setVisible] = useState(["Макронутриенты"]);
  const [help, setHelp] = useState(null);
  const keys = useMemo(() => Object.keys(groups)
    .filter(group => visible.includes(group)).flatMap(group => groups[group]), [visible]);
  useEffect(() => {
    if (failed) return;
    const controller = new AbortController();
    fetchCatalogExport("", controller.signal).then(({ items }) => {
      if (controller.signal.aborted) return;
      setProducts(items.filter(item => item.is_complex === 0 || item.is_complex === false)
        .map(normalizeProduct).sort((a, b) => collator.compare(a.name, b.name)));
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [failed]);

  if (failed) return <div className="technology-actions" role="alert">
    Не удалось загрузить справочник.
    <button type="button" onClick={() => setFailed(false)}>Повторить</button>
  </div>;
  if (!products) return <p role="status">Загрузка справочных данных…</p>;
  if (!products.length) return <p>В справочнике нет базовых продуктов.</p>;
  return <section className="technology-panel">
    <h2>Состав продуктов до обработки</h2>
    <small>Измените массу в строке для пересчёта состава. Нажмите на значение сухих веществ (СВ), чтобы увидеть формулу. Прочерк означает, что данных для расчёта нет.</small>
    <div className="technology-actions technology-tabs" role="group" aria-label="Группы столбцов">
      {Object.keys(groups).map(group => {
        const open = visible.includes(group);
        return <button key={group} type="button" aria-pressed={open}
          onClick={() => setVisible(open ? visible.filter(item => item !== group) : [...visible, group])}>
          <span aria-hidden="true">{open ? "▾ " : "▸ "}</span>{group}
        </button>;
      })}
    </div>
    <div className="technology-table-wrap reference-scroll" tabIndex={0}>
      <table className="technology-table reference-table" aria-label="Состав продуктов до обработки">
        <thead><tr>
          <th scope="col">Продукт</th><th scope="col">Масса, г</th><th scope="col">Вода, г</th>
          <th scope="col" className="reference-dry">Масса СВ, г</th>
          <th scope="col" className="reference-dry" title="Массовая доля сухих веществ">МД СВ, %</th>
          {keys.map(key => <th scope="col" key={key} title={columns[key].tooltip}>{columns[key].shortLabel ?? columns[key].label}</th>)}
        </tr></thead>
        <tbody>{products.map(product => <ProductRow key={product.id} product={product} masses={masses} keys={keys} explain={setHelp} />)}</tbody>
      </table>
    </div>
    {help && <Popover open anchorEl={help.anchor} onClose={() => setHelp(null)}
      anchorOrigin={{ vertical: "bottom", horizontal: "left" }}>
      <div className="reference-formula"><strong>{help.label} — {help.name}</strong><p>{help.formula}</p></div>
    </Popover>}
  </section>;
}
