import React, { useEffect, useMemo, useState } from "react";
import Popover from "@mui/material/Popover";
import { fetchCatalogExport } from "../../api/products";
import { getReferenceProcessing } from "../../api/technology";
import ProcessingResults, { MethodMenu } from "./ProcessingResults";
import { ReferenceGuide, ReferenceHead, NutrientCells } from "./ReferenceTable";
import { normalizeProduct } from "../../utils/normalize";
import { parseRuNumber } from "../../utils/number";
import { formatNumber, formatCalculatedPercent as fixed } from "./technologyFormat";

const emptyFilters = { search: "", group: "", subgroup: "" };
const normalize = text => text.trim().toLowerCase().replaceAll("ё", "е");
const collator = new Intl.Collator("ru", { numeric: true });

const ProductRow = React.memo(function ProductRow({ product, drafts, visible, explain }) {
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

  return <tbody>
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
      <NutrientCells visible={visible}>{key =>
        <td key={key}>{formatNumber(scale(parseRuNumber(product[key])))}</td>
      }</NutrientCells>
    </tr>
    {method && mass != null && <ProcessingResults product={product} method={method} mass={mass}
      dryMass={dryMass} dryPct={dryPct} visible={visible} explain={explain} />}
  </tbody>;
});

export default function ReferenceProducts({ drafts }) {
  const [products, setProducts] = useState(null);
  const [failed, setFailed] = useState(false);
  const [visible, setVisible] = useState(() => drafts.get("visible") ?? ["Макронутриенты"]);
  const [filters, setFilters] = useState(() => drafts.get("filters") ?? emptyFilters);
  const [help, setHelp] = useState(null);
  const { group, subgroup, search } = filters;
  const { types, subtypes } = useMemo(() => {
    const types = new Map();
    const subtypes = new Map();
    for (const product of products ?? []) {
      if (product.typeId != null) types.set(String(product.typeId), product.typeName);
      if (group && String(product.typeId) === group && product.subtypeId != null) {
        subtypes.set(String(product.subtypeId), product.subtypeName);
      }
    }
    const sorted = items => [...items].sort((a, b) => collator.compare(a[1], b[1]));
    return { types: sorted(types), subtypes: sorted(subtypes) };
  }, [products, group]);
  const matches = useMemo(() => {
    const query = normalize(search);
    return products?.filter(item => (!group || String(item.typeId) === group)
      && (!subgroup || String(item.subtypeId) === subgroup)
      && (!query || normalize(item.name).includes(query)));
  }, [products, group, subgroup, search]);

  function filter(patch) {
    const next = { ...filters, ...patch };
    drafts.set("filters", next);
    setFilters(next);
  }

  function toggle(name) {
    const next = visible.includes(name) ? visible.filter(item => item !== name) : [...visible, name];
    drafts.set("visible", next);
    setVisible(next);
  }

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
    <div className="reference-filters">
      <label className="technology-field">Поиск продукта
        <input type="search" placeholder="Например, картофель" value={search}
          onChange={event => filter({ search: event.target.value })} />
      </label>
      <label className="technology-field">Группа
        <select value={group} onChange={event => filter({ group: event.target.value, subgroup: "" })}>
          <option value="">Все группы</option>
          {types.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <label className="technology-field">Подгруппа
        <select disabled={!group} value={subgroup} onChange={event => filter({ subgroup: event.target.value })}>
          <option value="">Все подгруппы</option>
          {subtypes.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <button type="button" disabled={!group && !subgroup && !search} onClick={() => filter(emptyFilters)}>Сбросить</button>
    </div>
    <div className="reference-info">
      <small role="status">Показано продуктов — {matches.length} из {products.length}</small>
      <ReferenceGuide />
    </div>
    <div className="technology-table-wrap reference-scroll" tabIndex={0}>
      <table className="technology-table reference-table" aria-label="Состав продуктов до и после обработки">
        <ReferenceHead visible={visible} toggle={toggle} />
        {matches.map(product => <ProductRow key={product.id} product={product} drafts={drafts} visible={visible} explain={setHelp} />)}
      </table>
      {!matches.length && <p className="reference-empty">Продукты не найдены. Измените запрос или сбросьте фильтры.</p>}
    </div>
    {help && <Popover open anchorEl={help.anchor} onClose={() => setHelp(null)}
      anchorOrigin={{ vertical: "bottom", horizontal: "left" }}>
      <div className="reference-formula"><strong>{help.label} — {help.name}</strong>{help.content ?? <p>{help.formula}</p>}</div>
    </Popover>}
  </section>;
}
