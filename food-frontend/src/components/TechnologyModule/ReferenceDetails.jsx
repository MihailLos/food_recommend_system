import React from "react";
import { formatCalculatedPercent as fixed, formatUnit } from "./technologyFormat";

const nutrients = {
  proteins: "Белки", fats: "Жиры", carbs: "Углеводы", dietary_fiber: "Пищевые волокна",
  ash: "Зола", organic_acids: "Органические кислоты", na: "Натрий", k: "Калий", ca: "Кальций",
  mg: "Магний", p: "Фосфор", fe: "Железо", beta_carotene: "β-каротин", b1: "Витамин B₁",
  b2: "Витамин B₂", pp: "Витамин PP", c: "Витамин C",
};
const num = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 12 }).format;

function StepLosses({ step }) {
  return (
    <details>
      <summary>{step.name} · потери СВ {num(step.loss_g)} г</summary>
      <div className="lab-formula">
        <p>Масса продукта после обработки</p>
        <div>{step.weight_rate == null ? "Коэффициент потерь массы не задан. Масса сохранена"
          : `${num(step.before_g)} × (1 − ${num(step.weight_rate)} / 100)`} = {num(step.after_g)} г</div>
      </div>
      {step.losses.length > 0 ? <>
        <p>Потеря вещества = масса до этапа × коэффициент потерь / 100</p>
        <div className="technology-table-wrap">
          <table className="technology-table" aria-label={`Потери веществ · ${step.name}`}>
            <thead><tr><th>Вещество</th><th>До этапа, г</th><th>Потери, %</th><th>Потери, г</th></tr></thead>
            <tbody>{step.losses.map(row => (
              <tr key={row.key}><th scope="row">{nutrients[row.key]}</th>
                <td>{num(row.amount_g)}</td><td>{num(row.rate)}</td><td>{num(row.loss_g)}</td></tr>
            ))}</tbody>
            <tfoot><tr><th colSpan={3}>Сумма потерь</th><td>{num(step.loss_g)}</td></tr></tfoot>
          </table>
        </div>
      </> : <p>Для пищевых веществ нет ненулевых коэффициентов. Масса СВ сохранена.</p>}
      <div className="lab-formula">Масса СВ после этапа ≈ {num(step.before_dry_g)} − ({num(step.loss_g)}) = {num(step.after_dry_g)} г</div>
    </details>
  );
}

export default function ReferenceDetails({ comparison, result }) {
  const { calculation: calc, reference_pct: percent, reason } = comparison;
  return (
    <details className="lab-section">
      <summary>Сравнение со справочником</summary>
      {comparison.product_name && <p>Справочный продукт · {comparison.product_name}</p>}
      {comparison.applied_steps.length > 0 && <p>Применённые этапы · {comparison.applied_steps.join(" → ")}</p>}
      {reason ? <p>{reason}</p> : <>
        {comparison.reference_sample_dry_matter_g != null && <p>Справочная масса СВ на {formatUnit(comparison.sample_weight_g, "г")} образца ·{" "}
          {formatUnit(comparison.reference_sample_dry_matter_g, "г")}</p>}
        {calc && <>
          <p>Расчёт начинается со 100 г продукта. На каждом этапе из массы СВ вычитаются потери отдельных пищевых веществ.</p>
          <details>
            <summary>Исходная масса сухих веществ · {num(calc.initial_dry_g)} г</summary>
            <div className="lab-formula">Масса продукта − масса воды = 100 − {num(calc.water_g)} = {num(calc.initial_dry_g)} г</div>
          </details>
          {calc.steps.map((step, index) => <StepLosses key={index} step={step} />)}
          <details>
            <summary>Массовая доля сухих веществ · {fixed(percent, " %")}</summary>
            <div className="lab-formula">
              <div>W = <span className="lab-fraction"><span>Масса СВ</span><span>Масса продукта</span></span> × 100 % ={" "}
                <span className="lab-fraction"><span>{num(calc.final_dry_g)}</span><span>{num(calc.final_g)}</span></span> × 100 % ≈ {fixed(percent, " %")}</div>
              {calc.steps.length > 0 && calc.loss_pct != null && <div>Потери СВ = (1 − {num(calc.final_dry_g)} / {num(calc.initial_dry_g)}) × 100 % ≈ {fixed(calc.loss_pct, " %")}</div>}
            </div>
          </details>
        </>}
        {result && <details>
          <summary>Расчёт отклонения</summary>
          <div className="lab-formula">
            <div>Измеренная доля СВ − справочная доля СВ</div>
            <div>{num(result.measured_pct)} − {num(percent)} ≈ {num(result.difference_pp)} п. п.</div>
          </div>
        </details>}
      </>}
    </details>
  );
}
