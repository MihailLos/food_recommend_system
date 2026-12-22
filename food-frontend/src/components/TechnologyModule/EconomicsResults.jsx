import React, { useState } from "react";
import Tooltip from "@mui/material/Tooltip";
import { formatNumber, formatCalculatedPercent as fixed } from "./technologyFormat";

function display(metric) {
  if (metric?.value == null) return "—";
  const digits = ["₽/г", "раза"].includes(metric.unit) ? 4 : 2;
  const number = Number(metric.value);
  const tiny = number !== 0 && Math.abs(number) < 10 ** -digits;
  const amount = number.toLocaleString("ru-RU", {
    minimumFractionDigits: digits, maximumFractionDigits: tiny ? 8 : digits,
  });
  return metric.key === "factor" ? amount : amount + " " + metric.unit;
}

function Equation({ text }) {
  const [numerator, denominator] = text.split(" / ");
  if (!denominator) return text;
  const [prefix, top] = numerator.includes(" = ") ? numerator.split(" = ") : ["", numerator];
  return <>{prefix && prefix + " = "}<span className="lab-fraction"><span>{top}</span><span>{denominator}</span></span></>;
}

function Metrics({ rows }) {
  const [open, setOpen] = useState(null);
  return (
    <table className="technology-table economics-metrics">
      <thead><tr><th>Показатель</th><th>Значение</th><th>Расчёт</th></tr></thead>
      <tbody>{rows.map(metric => (
        <React.Fragment key={metric.key}>
          <tr>
            <th scope="row">{metric.label}</th>
            <td>{display(metric)}</td>
            <td><button type="button" className="lab-link" aria-label={`Формула: ${metric.label}`}
              aria-expanded={open === metric.key} onClick={() => setOpen(open === metric.key ? null : metric.key)}>
              {open === metric.key ? "Скрыть" : "Формула"}
            </button></td>
          </tr>
          {open === metric.key && <tr><td colSpan={3}>
            <div className="lab-formula">
              <div><Equation text={metric.formula} /></div>
              {metric.value == null
                ? <small>Расчёт недоступен при нулевой массе в знаменателе.</small>
                : <div><Equation text={metric.substitution} /> ≈ {display(metric)}</div>}
            </div>
          </td></tr>}
        </React.Fragment>
      ))}</tbody>
    </table>
  );
}

function InputSummary({ data, metrics }) {
  const { inputs, before, after, price } = data;
  return (
    <details className="lab-section">
      <summary>Исходные данные для расчёта</summary>
      <div className="technology-table-wrap">
        <table className="technology-table">
          <thead><tr><th>Показатель</th><th>До обработки</th><th>После первичной</th><th>После тепловой</th></tr></thead>
          <tbody>
            <tr><th>Масса продукта, г</th><td>{formatNumber(inputs.raw)}</td><td>{formatNumber(inputs.before)}</td><td>{formatNumber(inputs.after)}</td></tr>
            <tr><th>Анализ</th><td>—</td><td>№{before}</td><td>№{after}</td></tr>
            <tr><th>Содержание СВ, %</th><td>—</td><td>{fixed(inputs.before_pct)}</td><td>{fixed(inputs.after_pct)}</td></tr>
            <tr><th>Масса СВ, г</th><td>—</td><td>{fixed(metrics.initial.value)}</td><td>{fixed(metrics.final.value)}</td></tr>
          </tbody>
        </table>
      </div>
      <p>Закупочная цена — {fixed(price)} ₽/кг. Стоимость сырья для порции — {display(metrics.cost)}.</p>
      <small>Стоимость порции рассчитывается по массе до первичной обработки. Потери сухих веществ (СВ) определяются по анализам перед нагревом и после него.</small>
    </details>
  );
}

function RetentionBar({ metrics }) {
  if (metrics.retained.value == null) return null;
  return (
    <div className="economics-distribution">
      <strong>Распределение исходной массы сухих веществ</strong>
      <div className="economics-bar" aria-hidden="true">
        <div style={{ width: displayWidth(metrics.retained.value) }} />
      </div>
      <div className="economics-legend">
        <span>Сохранено — {display(metrics.final)} ({display(metrics.retained)})</span>
        <span>Потеряно — {display(metrics.change)} ({display(metrics.share)})</span>
      </div>
    </div>
  );
}

function displayWidth(value) {
  return Math.min(100, Math.max(0, Number(value))) + "%";
}

function CostChange({ metrics }) {
  if (metrics.factor.value == null || !Number(metrics.cost.value)) return null;
  const change = (Number(metrics.factor.value) - 1) * 100;
  if (!change) return <p>Стоимость грамма СВ при нагреве не изменилась.</p>;
  const amount = Math.abs(change) < 0.005 ? "менее чем на 0,01" : "на " + fixed(Math.abs(change));
  return <p>После нагрева стоимость грамма СВ {change > 0 ? "увеличилась" : "снизилась"} {amount} %.</p>;
}

function Card({ title, hint, value, note }) {
  return (
    <div className="technology-mass-card">
      <dt>{title} {hint && <Tooltip title={hint} enterTouchDelay={0}>
        <button type="button" className="economics-info" aria-label={`Пояснение: ${title}`}>?</button>
      </Tooltip>}</dt>
      <dd>{value}</dd><dd className="technology-muted">{note}</dd>
    </div>
  );
}

export default function EconomicsResults({ data }) {
  const { gain } = data;
  const m = Object.fromEntries(data.metrics.map(row => [row.key, row]));
  return (
    <>
      <dl className="technology-masses">
        <Card title={gain ? "Прирост сухих веществ" : "Потери сухих веществ"} value={display(m.change)}
          note={m.share.value == null ? "Доля не определяется" : display(m.share) + " от массы СВ до нагрева"} />
        <Card title="Стоимость потерь" value={gain ? "—" : display(m.equivalent)}
          note={gain ? "Потери не выявлены" : m.equivalent.value == null ? "Не определяется" : "На исследуемую порцию"}
          hint="Часть стоимости исходного сырья, пропорциональная доле сухих веществ, потерянных при нагреве." />
        <Card title="Сырьевые затраты на 1 кг готового продукта" value={display(m.unit_cost)}
          note="Без затрат на обработку"
          hint="Учитываются закупочная стоимость сырья и выход продукта. Вода, электроэнергия, оплата труда и другие расходы не включены." />
      </dl>
      {gain && <div className="technology-repeatability technology-repeatability-exceeded">
        <strong>Получен расчётный прирост сухих веществ</strong>
        <p>После нагрева масса СВ выше исходной. Проверьте результаты взвешивания и лабораторных измерений.</p>
      </div>}
      <div className="lab-sections">
        <InputSummary data={data} metrics={m} />
        <details className="lab-section">
          <summary>Сохранность сухих веществ</summary>
          {!gain && <RetentionBar metrics={m} />}
          <Metrics rows={[m.initial, m.final, m.change, m.share, m.retained]} />
          <small>m₀ и m₁ — масса продукта, w₀ и w₁ — содержание СВ в процентах, M₀ и M₁ — масса СВ до и после нагрева.</small>
        </details>
        <details className="lab-section">
          <summary>Экономические показатели</summary>
          <Metrics rows={[m.cost, m.equivalent, m.unit_cost, m.per_g_before, m.per_g_after, m.factor]} />
          <CostChange metrics={m} />
          <small>Ц — закупочная цена за килограмм, C — стоимость сырья для порции. В формулах используются значения до округления.</small>
        </details>
      </div>
    </>
  );
}
