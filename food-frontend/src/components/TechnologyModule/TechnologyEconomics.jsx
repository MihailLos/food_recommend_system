import React, { useEffect, useState } from "react";
import { getRecordEconomics, saveRecordPrice } from "../../api/technology";
import EconomicsResults from "./EconomicsResults";
import { formatCalculatedPercent as fixed } from "./technologyFormat";

function AnalysisSelector({ label, value, options, percents, onChange, disabled }) {
  if (!options || options.length < 2) return null;
  return <label className="technology-field">{label}
    <select value={value ?? ""} disabled={disabled} onChange={event => onChange(Number(event.target.value))}>
      <option value="" disabled>Выберите анализ</option>
      {options.map(id => <option key={id} value={id}>№{id} — {fixed(percents[id], " %")}</option>)}
    </select>
  </label>;
}

function MissingData({ record, data }) {
  const checks = [
    [record.preprocessing.length > 0, "Первичная обработка зарегистрирована", "Не зарегистрирована первичная обработка"],
    [data.heats.length > 0, "Нагрев после первичной обработки зарегистрирован", "Нет нагрева после первичной обработки этой порции"],
  ];
  if (data.before_options) {
    checks.push(
      [data.before_options.length > 0, "Есть анализ перед нагревом", "Нет анализа после первичной обработки этой партии"],
      [data.after_options.length > 0, "Есть анализ после нагрева", "Нет анализа этой порции после нагрева"],
    );
  }
  return <div className="technology-repeatability lab-neutral">
    <strong>Расчёт стоимости потерь недоступен</strong>
    {data.heats.length > 0 && !data.before_options ? <p>{data.message}</p> :
      <ul className="economics-checks">{checks.map(([ok, yes, no]) => (
        <li key={yes}><span aria-hidden="true">{ok ? "✓" : "○"}</span> {ok ? yes : no}</li>
      ))}</ul>}
  </div>;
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

  const locked = editing || saving;
  return <section className="technology-stack">
    {error && <p role="alert">{error} <button type="button" onClick={() => setSelection({ ...selection })}>Обновить</button></p>}
    {!data && !error && <p role="status">Загрузка…</p>}
    {data && <>
      {data.heats.length === 1 && <h3>{data.heats[0].name}</h3>}
      {data.heats.length > 1 && <div className="technology-tabs technology-actions" role="group" aria-label="Тепловая обработка">
        {data.heats.map(heat => (
          <button type="button" key={heat.id} aria-pressed={data.heat === heat.id} disabled={locked}
            onClick={() => setSelection({ heat: heat.id })}>{heat.name}</button>
        ))}
      </div>}
      {data.message ? <MissingData data={data} record={record} /> : <>
        {data.heat == null && <p>Выберите тепловую обработку для расчёта.</p>}
        {(data.before_options?.length > 1 || data.after_options?.length > 1) && <div className="technology-grid">
          <AnalysisSelector label="Анализ перед нагревом" value={data.before} options={data.before_options}
            percents={data.analysis_pct} disabled={locked} onChange={before => setSelection({ ...selection, before })} />
          <AnalysisSelector label="Анализ после нагрева" value={data.after} options={data.after_options}
            percents={data.analysis_pct} disabled={locked} onChange={after => setSelection({ ...selection, after })} />
        </div>}
        {data.ready && <>
          {data.price === null || editing ? (
            <form onSubmit={save} className="economics-price technology-stack">
              <strong>Закупочная цена сырья</strong>
              <p>Укажите стоимость 1 кг продукта до первичной обработки. Цена применяется ко всей партии №{record.batch.id}.</p>
              <div className="technology-actions">
                <label className="economics-input">
                  <input aria-label="Закупочная цена сырья, ₽/кг" required disabled={saving} placeholder="Введите цену" inputMode="decimal"
                    pattern="[0-9]{1,10}([.,][0-9]{1,2})?" title="Введите цену в рублях, до двух знаков после запятой"
                    value={price} onChange={event => setPrice(event.target.value)} />
                  <span aria-hidden="true">₽/кг</span>
                </label>
                <button type="submit" className="technology-primary" disabled={saving}>
                  {saving ? "Сохранение…" : editing ? "Сохранить" : "Сохранить и рассчитать"}
                </button>
                {editing && <button type="button" disabled={saving} onClick={() => {
                  setError(""); setPrice(data.price); setEditing(false);
                }}>Отмена</button>}
              </div>
            </form>
          ) : <div className="technology-actions">
            <span>Закупочная цена сырья — <strong>{fixed(data.price)} ₽/кг</strong></span>
            <button type="button" onClick={() => { setPrice(fixed(data.price).replace(/\s/g, "")); setEditing(true); }}>Изменить цену</button>
          </div>}
          {!editing && data.metrics.length > 0 && <EconomicsResults data={data} />}
        </>}
      </>}
    </>}
  </section>;
}
