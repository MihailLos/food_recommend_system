import React, { useEffect, useState } from "react";
import { getRecordEconomics, saveRecordPrice } from "../../api/technology";

const fmt = (value, digits = 4) => Number(value).toLocaleString("ru-RU", { maximumFractionDigits: digits });

function Metric({ metric }) {
  const { label, unit, value, formula, substitution } = metric;
  const result = value === null ? "Не определяется" : `${fmt(value, unit === "₽" || unit === "₽/кг" ? 2 : 4)} ${unit}`;
  return (
    <div className="technology-metric">
      <span>{label}</span> <strong>{result}</strong>
      <details>
        <summary aria-label={`Формула: ${label}`}>Формула</summary>
        <div>{formula}</div>
        <div>{substitution}{value === null ? "" : ` ≈ ${result}`}</div>
        {value === null && <small>Для этого показателя нужна положительная исходная масса в соответствующем отношении.</small>}
      </details>
    </div>
  );
}

function Selector({ label, value, options, onChange, disabled }) {
  if (!options?.length) return null;
  if (options.length === 1) return <p>{label} · {options[0].name}</p>;
  return <label>{label} <select value={value ?? ""} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))}>
    <option value="" disabled>Выберите</option>
    {options.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
  </select></label>;
}

export default function TechnologyEconomics({ record }) {
  const [selection, setSelection] = useState({});
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [price, setPrice] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setData(null);
    setEditing(false);
    getRecordEconomics(record.id, selection, controller.signal).then((response) => {
      if (!controller.signal.aborted) {
        setData(response);
        setPrice(response.price ?? "");
      }
    }).catch(() => {
      if (!controller.signal.aborted) setError("Не удалось загрузить расчёт.");
    });
    return () => controller.abort();
  }, [record.id, selection]);

  async function save(event) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const response = await saveRecordPrice(record.id, {
        heat: data.heat, before: data.before, after: data.after, batch: record.batch.id,
        price: price.replace(",", "."), previous_price: data.price,
      });
      setData(response);
      setEditing(false);
    } catch (e) {
      setError(e.response?.data?.detail || "Не удалось сохранить цену. Проверьте сумму и повторите.");
    } finally {
      setSaving(false);
    }
  }

  const analyses = (ids) => ids?.map((id) => ({ id, name: `№${id}` }));
  return <section className="technology-subsection">
    <h3>Потери сухих веществ при тепловой обработке</h3>
    {error && <p role="alert">{error} <button type="button" onClick={() => setSelection({ ...selection })}>Обновить</button></p>}
    {!data && !error && <p role="status">Загрузка…</p>}
    {data && <>
      <Selector label="Тепловая обработка" options={data.heats} value={data.heat} disabled={saving}
        onChange={(heat) => setSelection({ heat })} />
      <Selector label="Анализ перед нагревом" options={analyses(data.before_options)} value={data.before} disabled={saving}
        onChange={(before) => setSelection({ ...selection, before })} />
      <Selector label="Анализ после нагрева" options={analyses(data.after_options)} value={data.after} disabled={saving}
        onChange={(after) => setSelection({ ...selection, after })} />
      {data.message && <p>{data.message}</p>}
      {data.ready && <>
        {data.price === null || editing ? <form onSubmit={save} className="technology-actions">
          <label>Закупочная цена сырья, ₽/кг <input required inputMode="decimal" pattern="[0-9]{1,10}([.,][0-9]{1,2})?"
            title="Введите цену в рублях, до двух знаков после запятой" value={price} onChange={(e) => setPrice(e.target.value)} /></label>
          <small>Цена продукта до первичной обработки, общая для партии №{record.batch.id}.</small>
          <button type="submit" disabled={saving}>Сохранить цену и рассчитать</button>
        </form> : <p>Закупочная цена сырья · {fmt(data.price)} ₽/кг{" "}
          <button type="button" onClick={() => { setPrice(data.price); setEditing(true); }}>Изменить цену партии</button></p>}
        {data.metrics.length > 0 && <>
          {data.gain && <p>По данным опыта потери не выявлены. Получен расчётный прирост.</p>}
          {data.metrics.slice(0, 3).filter((_, i) => !data.gain || i !== 1).map((metric) => <Metric key={metric.label} metric={metric} />)}
          <details className="technology-economics-details"><summary>Как рассчитано</summary>
            <p>Масса сырья · {fmt(data.inputs.raw)} г. Перед нагревом · {fmt(data.inputs.before)} г,
              после · {fmt(data.inputs.after)} г.</p>
            <p>Сухие вещества перед нагревом · {fmt(data.inputs.before_pct)} %, после · {fmt(data.inputs.after_pct)} %.</p>
            {data.gain && <Metric metric={data.metrics[1]} />}
            {data.metrics.slice(3).map((metric) => <Metric key={metric.label} metric={metric} />)}
          </details>
          <small>Стоимостной эквивалент показывает стоимость сырья, соответствующего изменению массы сухих веществ.</small>
        </>}
      </>}
    </>}
  </section>;
}
