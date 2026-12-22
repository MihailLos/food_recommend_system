import React, { useEffect, useState } from "react";
import Tooltip from "@mui/material/Tooltip";
import { getReferenceLosses } from "../../api/technology";

const groups = {
  "Общие показатели": { weight: "Масса", water: "Вода", dry_loss: "СВ", energy_value: "Энергия" },
  "Макронутриенты": { proteins: "Белки", fats: "Жиры", carbs: "Углеводы", dietary_fiber: "Пищевые волокна" },
  "Минеральные вещества": { ash: "Зола", na: "Na", k: "K", ca: "Ca", mg: "Mg", p: "P", fe: "Fe" },
  "Витамины": { beta_carotene: "β-каротин", b1: "B₁", b2: "B₂", pp: "PP", c: "C" },
  "Прочие вещества": { organic_acids: "Органические кислоты" },
};
const filters = { group: "Группа", subgroup: "Подгруппа", processing: "Вид обработки" };
const empty = { group: "", subgroup: "", processing: "", query: "" };
const collator = new Intl.Collator("ru", { numeric: true });
const percent = new Intl.NumberFormat("ru", { maximumFractionDigits: 2 });
const formula = "Потери сухих веществ = (М₀ − М₁) / М₀ × 100 %. М₀ — масса сухих веществ до обработки, М₁ — масса после вычета потерь пищевых веществ по справочным коэффициентам.";

function LossTable({ rows }) {
  const [filter, setFilter] = useState(empty);
  const [visible, setVisible] = useState(Object.keys(groups).slice(0, 2));
  const [sort, setSort] = useState({ key: "name", direction: 1 });
  const columns = { name: "Продукт", processing: "Вид обработки" };
  Object.entries(groups).forEach(([name, fields]) => {
    if (visible.includes(name)) Object.assign(columns, fields);
  });

  function toggle(name) {
    if (visible.includes(name)) {
      setVisible(visible.filter(item => item !== name));
      if (groups[name][sort.key]) setSort({ key: "name", direction: 1 });
    } else setVisible([...visible, name]);
  }

  const query = filter.query.trim().toLowerCase();
  const matches = rows.filter(row => row.name.toLowerCase().includes(query)
    && Object.keys(filters).every(key => !filter[key] || filter[key] === row[key]));
  matches.sort((a, b) => {
    const x = a[sort.key], y = b[sort.key];
    if (x == null || y == null) return Number(x == null) - Number(y == null);
    const order = typeof x === "number" ? x - y : collator.compare(x, y);
    return order * sort.direction || collator.compare(a.name, b.name) || collator.compare(a.processing, b.processing);
  });

  return (
    <>
      <div className="loss-filters">
        <label className="technology-field">Поиск по продукту
          <input type="search" placeholder="Например, картофель" value={filter.query}
            onChange={e => setFilter({ ...filter, query: e.target.value })} />
        </label>
        {Object.entries(filters).map(([key, label]) => {
          const options = rows.filter(row => key !== "subgroup" || !filter.group || row.group === filter.group);
          const names = [...new Set(options.map(row => row[key]).filter(Boolean))].sort(collator.compare);
          return <label key={key} className="technology-field">{label}
            <select value={filter[key]} onChange={e => setFilter({
              ...filter, ...(key === "group" ? { subgroup: "" } : {}), [key]: e.target.value,
            })}>
              <option value="">Все</option>
              {names.map(name => <option key={name}>{name}</option>)}
            </select>
          </label>;
        })}
        <button type="button" onClick={() => setFilter(empty)}>Сбросить фильтры</button>
      </div>
      <div className="technology-actions technology-tabs" role="group" aria-label="Группы столбцов">
        {Object.keys(groups).map(name => (
          <button key={name} type="button" aria-pressed={visible.includes(name)}
            disabled={visible.length === 1 && visible.includes(name)} onClick={() => toggle(name)}>
            {visible.includes(name) ? "▾ " : "▸ "}{name}
          </button>
        ))}
      </div>
      <div className="loss-notes">
        <span role="status">Строки: {matches.length} из {rows.length}</span>
        <small>Все значения — потери в % от исходного количества. Минус означает прирост, прочерк — нет данных.</small>
      </div>
      {!matches.length ? <p>По выбранным условиям записей нет.</p> : (
        <div className="technology-table-wrap loss-scroll" tabIndex={0}>
          <table className="technology-table loss-table" aria-label="Потери при кулинарной обработке, %">
            <thead><tr>{Object.entries(columns).map(([key, label]) => {
              const active = sort.key === key;
              const numeric = key !== "name" && key !== "processing";
              return (
                <th scope="col" key={key} aria-sort={active ? (sort.direction === 1 ? "ascending" : "descending") : undefined}>
                  <button type="button" className="technology-sort"
                    onClick={() => setSort({ key, direction: active ? -sort.direction : 1 })}>
                    {label}{numeric && ", %"}<span aria-hidden="true">{active ? (sort.direction === 1 ? " ↑" : " ↓") : " ↕"}</span>
                  </button>
                  {key === "dry_loss" && <Tooltip title={formula} enterTouchDelay={0}>
                    <button className="loss-info" type="button" aria-label="Как рассчитаны потери сухих веществ">?</button>
                  </Tooltip>}
                </th>
              );
            })}</tr></thead>
            <tbody>{matches.map(row => (
              <tr key={row.id}>
                <th scope="row">{row.name}
                  {row.scope !== "product" && <small>{row.scope === "group" ? "Группа" : "Подгруппа"}</small>}
                </th>
                <td>{row.processing}</td>
                {Object.keys(columns).slice(2).map(key => (
                  <td key={key}>
                    {key === "dry_loss" && row.dry_loss_reason
                      ? <Tooltip title={row.dry_loss_reason} enterTouchDelay={0}>
                          <button type="button" className="loss-missing" aria-label={row.dry_loss_reason}>—</button>
                        </Tooltip>
                      : row[key] == null ? "—" : percent.format(row[key])}
                  </td>
                ))}
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </>
  );
}

export default function ReferenceLosses() {
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    getReferenceLosses(controller.signal).then(data => {
      if (!controller.signal.aborted) setRows(data);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [attempt]);

  return (
    <section className="technology-panel">
      <h2>Потери при кулинарной обработке, %</h2>
      <p className="technology-muted">Потери сухих веществ (СВ) рассчитаны по потерям пищевых веществ. Остальные значения взяты из справочника.</p>
      {failed ? <div role="alert">Не удалось загрузить справочные данные.{" "}
        <button type="button" onClick={() => { setFailed(false); setAttempt(attempt + 1); }}>Повторить</button>
      </div> : rows ? <LossTable rows={rows} /> : <p role="status">Загрузка справочных данных…</p>}
    </section>
  );
}
