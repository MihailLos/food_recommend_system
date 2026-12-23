import React, { useState } from "react";
import { formatCalculatedPercent as fixed, formatNumber, formatUnit } from "./technologyFormat";
import ReferenceDetails from "./ReferenceDetails";

const precise = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 12 });
const signed = new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: "exceptZero" });

function spread(value, limit) {
  // Avoid hiding a slight excess behind the rounded limit.
  if (Number(value) > Number(limit) && fixed(value) === fixed(limit)) return "> " + fixed(limit);
  return fixed(value);
}

function Weighings({ analysis, withoutOil }) {
  const [selected, setSelected] = useState(null);
  const suffix = withoutOil ? "_without_oil" : "";
  const residue = analysis[`avg_dry_residue${suffix}_g`];
  const mean = withoutOil ? analysis.avg_dry_matter_without_oil_pct : analysis.final_dry_matter_pct;
  return (
    <details className="lab-section">
      <summary>Результаты лабораторных измерений</summary>
      <div className="technology-table-wrap">
        <table className="technology-table" aria-label="Взвешивания по параллелям">
          <thead><tr>
            <th>№</th><th>Тара m₀, г</th><th>До сушки m₁, г</th><th>После сушки m₂, г</th>
            <th>Сухой остаток, г</th><th>СВ, %</th><th>Расчёт</th>
          </tr></thead>
          <tbody>{(analysis.parallels ?? []).map(row => {
            const n = row.parallel_number;
            const [m0, m1, m2, dry] = ["m0", "m1", "m2", "dry_residue"].map(key => row[`${key}${suffix}_g`]);
            const value = row[`dry_matter${suffix}_pct`];
            const weighed = [m0, m1, m2].every(v => v != null);
            return (
              <React.Fragment key={n}>
                <tr>
                  <th scope="row">{n}</th>
                  {[m0,m1,m2,dry].map((v,i) => <td key={i}>{formatNumber(v)}</td>)}
                  <td>{weighed ? fixed(value) : formatNumber(value)}</td>
                  <td>{weighed ? <button type="button" className="lab-link" aria-expanded={selected === n}
                    aria-label={`Формулы параллели № ${n}`} onClick={() => setSelected(selected === n ? null : n)}>
                    {selected === n ? "Скрыть" : "Формулы"}</button> : dry != null || value != null ? "Вручную" : "—"}</td>
                </tr>
                {selected === n && <tr><td colSpan={7}>
                  <div className="lab-formula">
                    <strong>Сухой остаток</strong>
                    <div>m₂ − m₀ = {formatNumber(m2)} − {formatNumber(m0)} = {formatUnit(dry, "г")}</div>
                    <strong>Массовая доля сухих веществ</strong>
                    <div>W = <span className="lab-fraction"><span>m₂ − m₀</span><span>m₁ − m₀</span></span> × 100 % ={" "}
                      <span className="lab-fraction"><span>{formatNumber(m2)} − {formatNumber(m0)}</span>
                        <span>{formatNumber(m1)} − {formatNumber(m0)}</span></span> × 100 % ≈ {fixed(value, " %")}</div>
                    <small>m₀ — масса тары, m₁ и m₂ — масса тары с навеской до и после сушки.</small>
                  </div>
                </td></tr>}
              </React.Fragment>
            );
          })}</tbody>
          <tfoot><tr><th colSpan={4}>Среднее</th><td>{formatNumber(residue)}</td><td>{fixed(mean)}</td><td /></tr></tfoot>
        </table>
      </div>
      {withoutOil && <small>Сухой остаток известен для {analysis.oil_free_residue_count} из {analysis.parallel_count} параллелей, доля СВ — для {analysis.oil_free_pct_count} из {analysis.parallel_count}.</small>}
    </details>
  );
}

function RepeatabilityDetails({ check, count }) {
  const [selected, setSelected] = useState(null);
  const limit = formatNumber(check.limit_pp);
  return (
    <details className="lab-section">
      <summary>Проверка повторяемости</summary>
      <p>ГОСТ Р 54607.4–2015, п. 7.5.1 — Предел повторяемости {fixed(check.limit_pp)} п. п.</p>
      <div className="technology-table-wrap">
        <table className="technology-table" aria-label="Сравнение параллелей">
          <thead><tr><th>Параллели</th><th>Первое, %</th><th>Второе, %</th><th>Расхождение, п. п.</th><th>Результат</th></tr></thead>
          <tbody>{check.pairs.map(pair => {
            const key = `${pair.first}–${pair.second}`;
            return (
              <React.Fragment key={key}>
                <tr className={pair.passed ? "" : "technology-repeatability-exceeded"}>
                  <th scope="row">№ {pair.first} и № {pair.second}</th>
                  <td>{fixed(pair.first_pct)}</td><td>{fixed(pair.second_pct)}</td>
                  <td><button className="lab-link" type="button" aria-expanded={selected === key}
                    aria-label={`Расчёт расхождения ${key}`} onClick={() => setSelected(selected === key ? null : key)}>
                    {spread(pair.difference_pp, check.limit_pp)} ⓘ</button></td>
                  <td>{pair.passed ? "Допустимо" : "Превышение"}</td>
                </tr>
                {selected === key && <tr><td colSpan={5}>
                  <div className="lab-formula">|{precise.format(pair.first_pct)} − {precise.format(pair.second_pct)}| ={" "}
                    {precise.format(pair.difference_pp)} п. п. {pair.passed ? "≤" : ">"} {limit} п. п.</div>
                </td></tr>}
              </React.Fragment>
            );
          })}</tbody>
        </table>
      </div>
      <small>Для проверки используются значения до округления. Нажмите на расхождение, чтобы увидеть расчёт.</small>
      {check.accepted_mean_pct != null
        ? <p>Результат по ГОСТ — <strong>({formatNumber(check.accepted_mean_pct)} ± {formatNumber(check.uncertainty_pp)}) %</strong> при P = 0,95</p>
        : <p>Границы абсолютной погрешности метода ±{formatNumber(check.uncertainty_pp)} п. п. при P = 0,95.</p>}
      {count > 2 && <small>ГОСТ описывает проверку двух параллелей. Для этой серии программа сравнивает все пары.</small>}
    </details>
  );
}

export function Analysis({ analysis, comparison, usesOil, preview = false, missingMethod = false }) {
  const [withoutOil, setWithoutOil] = useState(false);
  const reported = analysis.result_mode === "reported";
  const basis = withoutOil ? "without_oil" : usesOil ? "with_oil" : "measured";
  const result = comparison?.results.find(item => item.basis === basis);
  const protocol = withoutOil && analysis.reported_dry_matter_without_oil_pct != null;
  const measured = withoutOil
    ? analysis.final_dry_matter_without_oil_pct ?? analysis.reported_dry_matter_without_oil_pct ?? analysis.avg_dry_matter_without_oil_pct ?? result?.measured_pct
    : analysis.final_dry_matter_pct;
  const count = withoutOil ? analysis.oil_free_pct_count : analysis.parallel_count;
  const check = withoutOil || reported ? null : analysis.repeatability;
  const available = !!check?.pairs?.length;
  const passed = check?.status === "passed";
  const difference = result ? Number(result.difference_pp) : null;
  const direction = difference > 0 ? "Выше справочного" : difference < 0 ? "Ниже справочного" : "Совпадает со справочным";
  const hasOilFree = analysis.final_dry_matter_without_oil_pct != null || analysis.reported_dry_matter_without_oil_pct != null
    || analysis.oil_free_residue_count > 0 || analysis.oil_free_pct_count > 0 || comparison?.results.some(r => r.basis === "without_oil");
  const source = reported || protocol ? "Введено по протоколу" : count === 1 ? "Одна параллель" : `Среднее по параллелям — ${count}`;
  return (
    <div className="technology-stack">
      {usesOil && (hasOilFree ?
        <div className="technology-tabs technology-actions" role="group" aria-label="Учёт масла">
          <button type="button" aria-pressed={!withoutOil} onClick={() => setWithoutOil(false)}>С учётом масла</button>
          <button type="button" aria-pressed={withoutOil} onClick={() => setWithoutOil(true)}>Без учёта масла</button>
        </div> : <small>Результаты с учётом масла</small>)}
      <dl className="technology-masses">
        <div className="technology-mass-card">
          <dt>Содержание сухих веществ</dt>
          <dd>{reported || protocol ? formatUnit(measured, "%") : fixed(measured, " %")}</dd>
          <dd className="technology-muted">{measured == null ? "Нет данных" : source}</dd>
        </div>
        <div className="technology-mass-card">
          <dt>Справочное значение</dt>
          <dd>{fixed(comparison?.reference_pct, " %")}</dd>
          <dd className="technology-muted">{comparison?.reference_pct == null
            ? (missingMethod ? "Выберите способ обработки для сравнения" : "Сравнение недоступно из-за отсутствия справочных данных") : comparison.product_name}</dd>
        </div>
        <div className="technology-mass-card">
          <dt>Отклонение от справочного</dt>
          <dd>{difference == null ? "—" : Math.abs(difference) < 0.005 && difference !== 0
            ? "< 0,01 п. п." : signed.format(difference) + " п. п."}</dd>
          <dd className="technology-muted">{difference == null ? "Нет данных для сравнения" : direction}</dd>
        </div>
      </dl>
      {preview && !missingMethod && comparison?.reason && <small>{comparison.reason}</small>}
      {comparison?.skipped_steps?.length > 0 && <small>В расчёте пропущены этапы без справочного правила — {comparison.skipped_steps.join(", ")}</small>}
      {available ? (
        <div className={`technology-repeatability technology-repeatability-${check.status}`}>
          <strong>{passed ? "Предел повторяемости не превышен" : "Превышен предел повторяемости"}</strong>
          <p>Максимальное расхождение — {spread(Math.max(...check.pairs.map(p => Number(p.difference_pp))), check.limit_pp)} п. п.
            Допустимое — {fixed(check.limit_pp)} п. п.{!passed && " Требуется повторное определение."}</p>
          {preview && !passed && <p>Пары с превышением — {check.pairs.filter(p => !p.passed)
            .map(p => `${p.first} и ${p.second} (${spread(p.difference_pp, check.limit_pp)} п. п.)`).join(", ")}</p>}
        </div>
      ) : <p className="technology-repeatability lab-neutral">{withoutOil
        ? "Повторяемость проверяется только для результатов с учётом масла."
        : "Проверка повторяемости недоступна. Нужны результаты как минимум двух параллелей."}</p>}
      {!preview && <div className="lab-sections" key={basis}>
        {!reported && (!withoutOil || analysis.oil_free_residue_count > 0 || count > 0) && <Weighings analysis={analysis} withoutOil={withoutOil} />}
        {available && <RepeatabilityDetails check={check} count={count} />}
        {comparison && <ReferenceDetails comparison={comparison} result={result} />}
      </div>}
    </div>
  );
}

function Stage({ stage, comparisons, single }) {
  const [index, setIndex] = useState(0);
  const analysis = stage.analyses[index];
  return (
    <>
      <div className="technology-actions">
        <h3>{single && stage.key !== "raw" && (stage.label + " обработки — ")}{stage.name}</h3>
        {stage.analyses.length > 1 && <label className="technology-field">Анализ
          <select value={index} onChange={event => setIndex(Number(event.target.value))}>
            {stage.analyses.map((item, i) => <option key={item.id} value={i}>Анализ {i + 1}</option>)}
          </select>
        </label>}
      </div>
      <Analysis key={analysis.id} analysis={analysis} usesOil={stage.usesOil} comparison={comparisons.get(analysis.id)} />
    </>
  );
}

export default function AnalysisResults({ record }) {
  const [selected, setSelected] = useState(null);
  const comparisons = new Map((record.reference_comparisons ?? []).map(item => [item.analysis_id, item]));
  const heating = (heat, prep) => ({
    key: "heat-" + heat.id, label: "После тепловой",
    name: [prep?.processing_name, heat.processing_name].filter(Boolean).join(" → "),
    analyses: heat.analyses, usesOil: heat.uses_oil,
  });
  const stages = [
    { key: "raw", label: "До обработки", name: "Без обработки", analyses: record.analyses },
    ...record.preprocessing.map(prep => ({
      key: "prep-" + prep.id, label: "После первичной", name: prep.processing_name, analyses: prep.analyses,
    })),
    ...record.heating.map(heat => heating(heat)),
    ...record.preprocessing.flatMap(prep => prep.heating.map(heat => heating(heat, prep))),
  ].filter(stage => stage.analyses.length);
  if (!stages.length) return <p>Лабораторный анализ ещё не внесён.</p>;
  const active = stages.find(stage => stage.key === selected) ?? stages[stages.length - 1];
  return (
    <div className="technology-stack">
      {stages.length > 1 && <div className="technology-actions technology-tabs" role="group" aria-label="Этап исследования">
        {stages.map(stage => {
          const similar = stages.filter(s => s.label === stage.label);
          return <button key={stage.key} type="button" aria-pressed={active === stage} onClick={() => setSelected(stage.key)}>
            {stage.label}{similar.length > 1 && ` — ${similar.indexOf(stage) + 1}. ${stage.name}`}
          </button>;
        })}
      </div>}
      <Stage key={active.key} stage={active} single={stages.length === 1} comparisons={comparisons} />
    </div>
  );
}
