import React, { useEffect, useMemo, useState } from "react";
import Popover from "@mui/material/Popover";
import { fetchCatalogExport } from "../../api/products";
import { getReferenceProcessing } from "../../api/technology";
import ProcessingResults, { MethodMenu } from "./ProcessingResults";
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

const ProductRow = React.memo(function ProductRow({ product, drafts, keys, explain }) {
  const { id, name } = product;
  const [draft, setDraft] = useState(() => drafts.get(id) ?? { input: "100" });
  const { input, methodId } = draft;
  const method = product.options.find(item => item.id === methodId);
  function update(patch) {
    const next = { ...draft, ...patch };
    setDraft(next);
    drafts.set(id, next);
  }
  function choose(anchor) {
    explain({ anchor, name, label: "Вид обработки", content: <MethodMenu options={product.options}
      select={methodId => { update({ methodId }); explain(null); }} /> });
  }
  const parsed = parseRuNumber(input);
  const mass = /^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(input.trim()) && Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  const water = parseRuNumber(product.water_g);
  const dryPct = water != null && water >= 0 && water <= 100 ? 100 - water : null;
  const scale = value => value == null || mass == null ? null : value * (mass / 100);
  const dryMass = scale(dryPct);

  function dryCell(value, label, formula) {
    return <td className="reference-dry">{value == null ? "—" :
      <button type="button" aria-label={label + " — " + name + ", " + fixed(value)}
        onClick={event => explain({ anchor: event.currentTarget, name, label, formula: formula() })}>
        {fixed(value)} <span aria-hidden="true">ⓘ</span>
      </button>}</td>;
  }

  return <>
    <tr>
      <th scope="row">{name}</th>
      <td><button className="reference-method" type="button" aria-label={"Вид обработки — " + name}
        disabled={!product.options.length} onClick={event => choose(event.currentTarget)}>
        {product.options.length ? method?.name ?? "Без обработки" : "Нет обработок"}
        {product.options.length > 0 && <span aria-hidden="true"> ▾</span>}
      </button></td>
      <td>
        <input inputMode="decimal" aria-label={"Масса продукта, г — " + name} value={input}
          aria-invalid={mass == null} onChange={event => update({ input: event.target.value })} />
        {mass == null && <small className="technology-error">Введите массу больше нуля</small>}
      </td>
      <td>{dryPct == null ? "—" : formatNumber(scale(water))}</td>
      {dryCell(dryMass, "Масса сухих веществ",
        () => `Масса продукта × (100 − вода в 100 г) / 100 = ${formatNumber(mass)} × (100 − ${formatNumber(water)}) / 100 = ${fixed(dryMass)} г`)}
      {dryCell(dryPct, "Массовая доля сухих веществ",
        () => `(100 − вода в 100 г) / 100 × 100 % = (100 − ${formatNumber(water)}) / 100 × 100 % = ${fixed(dryPct)} %`)}
      {keys.map(key => <td key={key}>{formatNumber(scale(parseRuNumber(product[key])))}</td>)}
    </tr>
    {method && mass != null && <ProcessingResults product={product} method={method} mass={mass}
      dryMass={dryMass} dryPct={dryPct} keys={keys} explain={explain} />}
  </>;
});

export default function ReferenceProducts({ drafts }) {
  const [products, setProducts] = useState(null);
  const [failed, setFailed] = useState(false);
  const [visible, setVisible] = useState(["Макронутриенты"]);
  const [help, setHelp] = useState(null);
  const keys = useMemo(() => Object.keys(groups)
    .filter(group => visible.includes(group)).flatMap(group => groups[group]), [visible]);
  useEffect(() => {
    if (failed) return;
    const controller = new AbortController();
    Promise.all([fetchCatalogExport("", controller.signal), getReferenceProcessing(controller.signal)])
      .then(([{ items }, { options, methods }]) => {
        if (controller.signal.aborted) return;
        setProducts(items.filter(item => item.is_complex === 0 || item.is_complex === false)
          .map(item => ({
            ...normalizeProduct(item),
            options: (options[item.id] ?? []).map(row => ({ ...methods[row.rule], ...row }))
              .sort((a, b) => collator.compare(a.name, b.name)),
          })).sort((a, b) => collator.compare(a.name, b.name)));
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
    <h2>Состав продуктов до и после обработки</h2>
    <small>Выберите обработку для сравнения всей порции до и после приготовления. Нажмите на результат, чтобы увидеть расчёт.
      В строке «Изменение» сверху показана разница в единицах столбца (для доли СВ — в п. п.), снизу — в процентах от исходного значения.</small>
    <small>* Если коэффициент потерь отсутствует, расчёт сохраняет исходное количество вещества. Звёздочка отмечает и зависимые от него результаты. Прочерк означает, что значение не определено.</small>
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
      <table className="technology-table reference-table" aria-label="Состав продуктов до и после обработки">
        <thead><tr>
          <th scope="col">Продукт</th><th scope="col">Вид обработки</th><th scope="col">Масса, г</th><th scope="col">Вода, г</th>
          <th scope="col" className="reference-dry">Масса СВ, г</th>
          <th scope="col" className="reference-dry" title="Массовая доля сухих веществ">МД СВ, %</th>
          {keys.map(key => <th scope="col" key={key} title={columns[key].tooltip}>{columns[key].shortLabel ?? columns[key].label}</th>)}
        </tr></thead>
        <tbody>{products.map(product => <ProductRow key={product.id} product={product} drafts={drafts} keys={keys} explain={setHelp} />)}</tbody>
      </table>
    </div>
    {help && <Popover open anchorEl={help.anchor} onClose={() => setHelp(null)}
      anchorOrigin={{ vertical: "bottom", horizontal: "left" }}>
      <div className="reference-formula"><strong>{help.label} — {help.name}</strong>{help.content ?? <p>{help.formula}</p>}</div>
    </Popover>}
  </section>;
}
