import TechnologyEconomics from "./TechnologyEconomics";
import React, { useEffect, useRef, useState } from "react";
import { getTechnologyRecord, getTechnologyRecordFilters, listTechnologyRecords } from "../../api/technology";
import TechnologyEntry from "./TechnologyEntry";
import { batchName, SelectOptions } from "./TechnologyFields";
import { formatCalculatedPercent, formatNumber, formatUnit } from "./technologyFormat";

const differenceFormatter = new Intl.NumberFormat("ru-RU", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: "exceptZero",
});

const repeatabilityFormatter = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 12 });

const comparisonLabels = {
  measured: "Измеренный результат",
  with_oil: "С учётом масла",
  without_oil: "Без учёта масла",
};

function Facts({ items }) {
  return (
    <dl className="technology-facts">
      {items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? "—"}</dd></div>)}
    </dl>
  );
}

function WeighingTable({ parallels, title = "Взвешивания по параллелям", withoutOil = false }) {
  const suffix = withoutOil ? "_without_oil" : "";
  return (
    <div className="technology-table-wrap">
      <table className="technology-table" aria-label={title}>
        {withoutOil && <caption>{title}</caption>}
        <thead>
          <tr>
            <th scope="col">№</th>
            <th scope="col">Тара m₀, г</th>
            <th scope="col">До сушки m₁, г</th>
            <th scope="col">После сушки m₂, г</th>
            <th scope="col">Сухой остаток, г</th>
            <th scope="col">Сухие вещества, %</th>
            {withoutOil && <th scope="col">Источник результата</th>}
          </tr>
        </thead>
        <tbody>
          {parallels.map((parallel) => (
            <tr key={parallel.parallel_number}>
              <th scope="row">{parallel.parallel_number}</th>
              {["m0", "m1", "m2", "dry_residue"].map((key) =>
                <td key={key} className="technology-number">{formatNumber(parallel[`${key}${suffix}_g`])}</td>,
              )}
              <td className="technology-number">
                {withoutOil && parallel.m0_without_oil_g == null ? formatNumber(parallel.dry_matter_without_oil_pct)
                  : formatCalculatedPercent(parallel[`dry_matter${suffix}_pct`])}
              </td>
              {withoutOil && <td>{parallel.m0_without_oil_g != null ? "По взвешиваниям"
                : parallel.dry_residue_without_oil_g != null || parallel.dry_matter_without_oil_pct != null
                  ? "Введено вручную" : "—"}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReferenceComparison({ comparison }) {
  return (
    <section className="technology-subsection">
      <h4>Сравнение со справочником</h4>
      {comparison.product_name && <p>Справочный продукт · {comparison.product_name}</p>}
      {comparison.applied_steps.length > 0 && <p>Применённые этапы · {comparison.applied_steps.join(" → ")}</p>}
      {comparison.skipped_steps?.length > 0 && <p>Пропущенные этапы без справочного правила · {comparison.skipped_steps.join(", ")}</p>}
      {comparison.reason ? (
        <p>Сравнение недоступно. {comparison.reason}</p>
      ) : (
        <>
          <p>Справочная массовая доля сухих веществ · <strong>{formatCalculatedPercent(comparison.reference_pct, " %")}</strong></p>
          {comparison.reference_sample_dry_matter_g != null && (
            <p>Справочная масса сухих веществ на {formatUnit(comparison.sample_weight_g, "г")} образца ·{" "}
              {formatUnit(comparison.reference_sample_dry_matter_g, "г")}</p>
          )}
          <div className="technology-table-wrap">
            <table className="technology-table" aria-label="Отклонения от справочного значения">
              <thead>
                <tr>
                  <th scope="col">Лабораторный результат</th>
                  <th scope="col" className="technology-number">Сухие вещества, %</th>
                  <th scope="col" className="technology-number">Отклонение, п. п.</th>
                </tr>
              </thead>
              <tbody>
                {comparison.results.map(({ basis, measured_pct, difference_pp }) => (
                  <tr key={basis}>
                    <th scope="row">{comparisonLabels[basis]}</th>
                    <td className="technology-number">{formatCalculatedPercent(measured_pct)}</td>
                    <td className="technology-number">{differenceFormatter.format(Number(difference_pp))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function Repeatability({ check, usesOil, parallelCount }) {
  if (!check || check.status === "unavailable") {
    return <p className="technology-muted">Для проверки повторяемости нужны результаты как минимум двух параллелей.</p>;
  }
  const exceeded = check.status === "exceeded";
  const limit = formatNumber(check.limit_pp);
  const uncertainty = formatNumber(check.uncertainty_pp);
  return (
    <details className={`technology-repeatability technology-repeatability-${check.status}`} open>
      <summary>Повторяемость{usesOil && " · с учётом масла"}</summary>
      <p>{exceeded ? `Расхождение превышает предел повторяемости ${limit} п. п. Требуется повторное определение.`
        : `Расхождение между любыми двумя измерениями укладывается в предел ${limit} п. п. по ГОСТ Р 54607.4-2015.`}</p>
      <ul>
        {(check.pairs ?? []).map((pair) => (
          <li key={`${pair.first}-${pair.second}`}
            className={pair.passed ? undefined : "technology-repeatability-exceeded"}>
            № {pair.first} и № {pair.second} · |{repeatabilityFormatter.format(pair.first_pct)} − {repeatabilityFormatter.format(pair.second_pct)}| ={" "}
            {repeatabilityFormatter.format(pair.difference_pp)} п. п. {pair.passed ? "≤" : ">"} {limit} п. п.
          </li>
        ))}
      </ul>
      {check.accepted_mean_pct != null ? (
        <p>Результат по ГОСТ · <strong>({formatNumber(check.accepted_mean_pct)} ± {uncertainty}) %</strong> при P = 0,95</p>
      ) : (
        <>
          <p>Границы абсолютной погрешности метода · ±{uncertainty} п. п. при P = 0,95</p>
          {parallelCount > 2 && <small>Пункт 7.5.1 ГОСТ описывает проверку двух параллелей. Для этой серии показано сравнение всех пар.</small>}
        </>
      )}
    </details>
  );
}

function AnalysisResults({ record }) {
  const comparisons = new Map((record.reference_comparisons ?? []).map((comparison) => [comparison.analysis_id, comparison]));
  const groups = [
    { key: "raw", name: "Без обработки", analyses: record.analyses },
    ...record.preprocessing.map((part) => ({ key: `prep-${part.id}`,
      name: `После первичной обработки · ${part.processing_name}`, analyses: part.analyses })),
    ...allHeating(record).map((part) => ({ key: `heat-${part.id}`,
      name: `После тепловой обработки · ${part.processing_name}`, analyses: part.analyses, usesOil: part.uses_oil })),
  ];
  const measured = groups.filter(({ analyses }) => analyses.length);
  if (!measured.length) return <p>Лабораторный анализ ещё не внесён.</p>;
  return measured.map(({ key, name, analyses, usesOil }) => (
    <section className="technology-subsection" key={key}>
      <h3>{name}</h3>
      {analyses.map((analysis, index) => (
        <div className="technology-stack" key={analysis.id}>
          {analyses.length > 1 && <h4>Анализ {index + 1}</h4>}
          <p>{usesOil && "С учётом масла · "}{analysis.result_mode === "reported" ? "Готовый процент лаборатории" : "Среднее по параллелям"} ·{" "}
            <strong>{formatAnalysisPercent(analysis, " %")}</strong>
          </p>
          {usesOil && analysis.reported_dry_matter_without_oil_pct != null && (
            <p>Без учёта масла · Итог по протоколу · <strong>{formatUnit(analysis.reported_dry_matter_without_oil_pct, "%")}</strong></p>
          )}
          {analysis.result_mode === "weighings" && (
            <>
              <p>{usesOil && "С учётом масла · "}Средний сухой остаток в навеске · {formatUnit(analysis.avg_dry_residue_g, "г")}</p>
              {usesOil && analysis.oil_free_pct_count > 0 && (
                <p>Без учёта масла · Средняя массовая доля · {formatCalculatedPercent(analysis.avg_dry_matter_without_oil_pct, " %")}
                  {" · "}{analysis.oil_free_pct_count} из {analysis.parallel_count} параллелей</p>
              )}
              {usesOil && analysis.oil_free_residue_count > 0 && (
                <p>Без учёта масла · Средний сухой остаток · {formatUnit(analysis.avg_dry_residue_without_oil_g, "г")}
                  {" · "}{analysis.oil_free_residue_count} из {analysis.parallel_count} параллелей</p>
              )}
              <details>
                <summary>Взвешивания по параллелям ({analysis.parallel_count})</summary>
                {usesOil && <h4>С учётом масла</h4>}
                <WeighingTable parallels={analysis.parallels ?? []} title={usesOil ? "С учётом масла" : undefined} />
                {usesOil && <WeighingTable parallels={analysis.parallels ?? []} title="Без учёта масла" withoutOil />}
              </details>
            </>
          )}
          <Repeatability check={analysis.repeatability} usesOil={usesOil} parallelCount={analysis.parallel_count} />
          {comparisons.has(analysis.id) && <ReferenceComparison comparison={comparisons.get(analysis.id)} />}
        </div>
      ))}
    </section>
  ));
}

const massFormat = new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 6 });

function massChange(before, after) {
  if (before == null || after == null || Number(before) <= 0) return "Нет данных для сравнения";
  // Compare integer micrograms to preserve the six decimal places stored for each weighing.
  const start = Math.round(Number(before) * 1e6);
  const delta = Math.round(Number(after) * 1e6) - start;
  if (!delta) return "Без изменений · 0,00 г (0,00 %)";
  const percent = Math.abs(delta) * 100 / start;
  return (
    <>
      <span aria-hidden="true">{delta > 0 ? "↑" : "↓"}</span>
      <span className="technology-visually-hidden">{delta > 0 ? "Увеличение массы" : "Уменьшение массы"}</span>
      {" "}{massFormat.format(Math.abs(delta) / 1e6)} г ({percent < 0.005 ? "< 0,01" : formatCalculatedPercent(percent)} %)
    </>
  );
}

function MassCard({ title, stage, previous }) {
  return (
    <div className="technology-mass-card">
      <dt>{title}</dt>
      <dd>{stage?.weight_g == null ? "—" : massFormat.format(stage.weight_g) + " г"}</dd>
      <dd className="technology-muted">
        {!stage ? "Этап отсутствует" : previous ? massChange(previous.weight_g, stage.weight_g) : "Исходный продукт"}
      </dd>
    </div>
  );
}

function ProcessingResults({ record }) {
  const paths = record.preprocessing.flatMap(prep => prep.heating.length
    ? prep.heating.map(heat => ({ prep, heat }))
    : [{ prep }]);
  paths.push(...record.heating.map(heat => ({ heat })));
  if (!paths.length) paths.push({});

  return paths.map(({ prep, heat }, index) => (
    <section className="technology-stack technology-processing" key={heat ? `heat-${heat.id}` : `prep-${prep?.id}`}>
      {paths.length > 1 && <h3>Вариант {index + 1} · {[prep?.processing_name, heat?.processing_name].filter(Boolean).join(" → ")}</h3>}
      <dl className="technology-masses">
        <MassCard title="Масса до обработки" stage={record} />
        <MassCard title="Масса после первичной обработки" stage={prep} previous={record} />
        <MassCard title="Масса после тепловой обработки" stage={heat} previous={prep || record} />
      </dl>
      {prep && (
        <section className="technology-subsection">
          <h3>Первичная обработка</h3>
          <Facts items={[
            ["Способ обработки", prep.processing_name],
            ["Нарезка продукта", prep.is_cut ? "Да" : "Нет"],
          ]} />
        </section>
      )}
      {heat && (
        <section className="technology-subsection">
          <h3>Тепловая обработка</h3>
          <Facts items={[
            ["Способ обработки", heat.processing_name],
            ["Температура среды при закладке", formatUnit(heat.processing_temperature_celsius, "°C")],
            ["Добавлено воды", formatUnit(heat.added_water_g, "г")],
            ["Добавлено масла", heat.added_oil_g != null ? formatUnit(heat.added_oil_g, "г")
              : heat.uses_oil ? "Использовали, масса не указана" : heat.oil_used === false ? "Не добавлялось" : "—"],
          ]} />
        </section>
      )}
    </section>
  ));
}

function RecordDetails({ record }) {
  const [tab, setTab] = useState("processing");
  const { batch } = record;
  return (
    <>
      <div>
        <h2>{batch.product_name}</h2>
        <p className="technology-muted">{[`Партия №${batch.id}`, batch.sort_name, batch.source_place].filter(Boolean).join(" · ")}</p>
      </div>
      {(batch.acquisition_date || batch.manual_name) && (
        <Facts items={[
          ...(batch.acquisition_date ? [["Дата приобретения", batch.acquisition_date.split("-").reverse().join(".")]] : []),
          ...(batch.manual_name ? [["Продукт в справочнике", batch.manual_name]] : []),
        ]} />
      )}
      <div className="technology-actions technology-tabs" role="group" aria-label="Подробности записи">
        <button type="button" aria-pressed={tab === "processing"} onClick={() => setTab("processing")}>Обработка</button>
        <button type="button" aria-pressed={tab === "lab"} onClick={() => setTab("lab")}>Лабораторные данные</button>
        <button type="button" aria-pressed={tab === "economics"} onClick={() => setTab("economics")}>Стоимость потерь</button>
      </div>
      {tab === "processing" && <ProcessingResults record={record} />}
      {tab === "lab" && <AnalysisResults record={record} />}
      {tab === "economics" && <TechnologyEconomics record={record} />}
    </>
  );
}

function allHeating(record) {
  return [...record.heating, ...record.preprocessing.flatMap((part) => part.heating)];
}

function formatAnalysisPercent({ final_dry_matter_pct: value, result_mode: mode }, suffix = "") {
  if (mode === "weighings") return formatCalculatedPercent(value, suffix);
  return value == null ? "—" : formatNumber(value) + suffix;
}

function RecordRow({ record, onOpen, onEdit }) {
  const { batch, preprocessing } = record;
  const heating = allHeating(record);
  const latestStages = [
    ...heating.map((part) => ({ ...part, key: `heat-${part.id}`, stage: "После нагрева" })),
    ...preprocessing.filter((part) => !part.heating.length)
      .map((part) => ({ ...part, key: `prep-${part.id}`, stage: "После первичной обработки" })),
  ];
  if (!latestStages.length) latestStages.push({ key: "raw", weight_g: record.weight_g, stage: "До обработки" });

  const processing = [...new Set((heating.length ? heating : preprocessing).map((part) => part.processing_name))];
  const stagesWithAnalyses = [
    { key: "raw", stage: "Без обработки", analyses: record.analyses },
    ...preprocessing.map((part) => ({ key: `prep-${part.id}`, stage: "После первичной обработки", analyses: part.analyses })),
    ...heating.map((part) => ({
      key: `heat-${part.id}`, stage: "После тепловой обработки", analyses: part.analyses, usesOil: part.uses_oil,
    })),
  ].filter(({ analyses }) => analyses.length);
  const labelAnalysisStage = stagesWithAnalyses.length > 1 || stagesWithAnalyses.some(({ key }) =>
    !latestStages.some((latest) => latest.key === key),
  );
  const checks = stagesWithAnalyses.flatMap(({ analyses }) => analyses.map(({ repeatability }) => repeatability?.status));
  const exceeded = checks.includes("exceeded");
  const passed = checks.length > 0 && checks.every((status) => status === "passed");
  const rowStatus = exceeded ? "exceeded" : passed ? "passed" : null;
  return (
    <tr className={rowStatus ? `technology-repeatability-${rowStatus}` : undefined}>
      <th scope="row">
        <strong>{batch.product_name}</strong>
        {rowStatus && <small>{exceeded ? "Превышен предел повторяемости" : "Расхождения в пределах повторяемости"}</small>}
        <small>{[`Партия №${batch.id}`, batch.sort_name, batch.source_place].filter(Boolean).join(" · ")}</small>
      </th>
      <td>{processing.length ? processing.join(", ") : "Без обработки"}</td>
      <td className="technology-number">{latestStages.map((part) => (
        <div key={part.key}>{formatNumber(part.weight_g)}<small>{part.stage}</small></div>
      ))}</td>
      <td className="technology-number">
        {stagesWithAnalyses.length ? stagesWithAnalyses.map(({ key, stage, analyses, usesOil }) => (
          <div key={key}>
            {analyses.map((analysis) => (
              <div key={analysis.id}>
                {(usesOil || analysis.final_dry_matter_without_oil_pct != null) ? (
                  <>
                    <div>{formatAnalysisPercent(analysis)} <small className="technology-inline-label">с учётом масла</small></div>
                    {analysis.final_dry_matter_without_oil_pct != null && <div>{analysis.reported_dry_matter_without_oil_pct != null
                      ? formatNumber(analysis.reported_dry_matter_without_oil_pct)
                      : formatCalculatedPercent(analysis.final_dry_matter_without_oil_pct)}
                      {" "}<small className="technology-inline-label">без учёта масла</small></div>}
                  </>
                ) : formatAnalysisPercent(analysis)}
              </div>
            ))}
            {labelAnalysisStage && <small>{stage}</small>}
          </div>
        )) : "—"}
      </td>
      <td><div className="technology-actions">
        <button type="button" data-record-id={record.id} onClick={() => onOpen(record.id)}
          aria-label={`Открыть запись: ${batch.product_name}, партия №${batch.id}, ${processing.join(", ") || "без обработки"}`}>Открыть</button>
        <button type="button" data-edit-id={record.id} onClick={() => onEdit(record.id)}
          aria-label={`Редактировать запись: ${batch.product_name}, партия №${batch.id}, ${processing.join(", ") || "без обработки"}`}
          title="Редактировать"><span aria-hidden="true">✏️</span></button>
      </div></td>
    </tr>
  );
}

function SortHeader({ label, field, ordering, onSort, numeric, children }) {
  const active = ordering?.replace(/^-/, "") === field;
  const direction = !active ? "none" : ordering.startsWith("-") ? "descending" : "ascending";
  return (
    <th scope="col" aria-sort={direction} className={numeric ? "technology-number" : undefined}>
      <button className="technology-sort" type="button" onClick={() => onSort(field)}>
        {label} <span aria-hidden="true">{direction === "ascending" ? "↑" : direction === "descending" ? "↓" : "↕"}</span>
      </button>
      {children}
    </th>
  );
}

export default function TechnologyJournal({ options, onProcessingTypeAdded }) {
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState({});
  const [selected, setSelected] = useState(null);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const [result, setResult] = useState({});
  const [filterOptions, setFilterOptions] = useState(null);
  const [filterError, setFilterError] = useState(false);
  const [filterAttempt, setFilterAttempt] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const focusId = useRef(null);
  const backButton = useRef(null);
  const table = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    getTechnologyRecordFilters(controller.signal).then((data) => {
      if (!controller.signal.aborted) {
        setFilterOptions(data);
        setFilterError(false);
      }
    }).catch(() => {
      if (!controller.signal.aborted) setFilterError(true);
    });
    return () => controller.abort();
  }, [filterAttempt]);

  useEffect(() => {
    const controller = new AbortController();
    const pending = selected
      ? getTechnologyRecord(selected, controller.signal)
      : listTechnologyRecords(page, controller.signal, query);
    pending.then((data) => {
      if (!controller.signal.aborted) setResult({ selected, page, query, attempt, data });
    }).catch((error) => {
      if (!controller.signal.aborted) setResult({ selected, page, query, attempt, error });
    });
    return () => controller.abort();
  }, [selected, page, query, attempt]);

  const current = result.selected === selected && result.page === page
    && result.query === query && result.attempt === attempt ? result : {};
  const { data, error } = current;

  useEffect(() => {
    if (selected) backButton.current?.focus();
  }, [selected]);

  useEffect(() => {
    if (!selected && data && focusId.current) {
      table.current?.querySelector(`button[data-record-id="${focusId.current}"]`)?.focus();
      focusId.current = null;
    }
  }, [selected, data]);

  function open(id, edit) {
    setSaved(false);
    setEditing(edit);
    setSelected(id);
  }

  function back() {
    focusId.current = selected;
    setEditing(false);
    setSelected(null);
  }

  function changeQuery(key, value) {
    setPage(1);
    setQuery((current) => ({ ...current, [key]: value || undefined }));
  }

  const onSort = (field) => changeQuery("ordering", query.ordering === field ? `-${field}` : field);
  const sortProps = { ordering: query.ordering, onSort };
  const batches = filterOptions?.batches.map((batch) => ({ id: batch.id, name: batchName(batch) })) ?? [];

  return (
    <section className="technology-panel">
      {selected ? (
        <div><button ref={backButton} type="button" onClick={back}>К списку</button></div>
      ) : <h2>Журнал технолога</h2>}
      {saved && <p role="status" className="technology-saved">Изменения сохранены.</p>}
      {error && (
        <div className="technology-actions" role="alert">
          <p className="technology-error">{error.response?.status === 404 ? "Запись не найдена." : "Не удалось загрузить данные."}</p>
          <button type="button" onClick={() => setAttempt((value) => value + 1)}>Повторить</button>
        </div>
      )}
      {selected ? (
        !data ? !error && <p role="status">Загрузка…</p> : editing ? (
          data.editable ? (
            <>
              <h2>Редактирование записи</h2>
              <TechnologyEntry key={selected} record={data} options={options} onProcessingTypeAdded={onProcessingTypeAdded}
                onCancel={back} onSaved={() => {
                  back();
                  setPage(1);
                  setAttempt((value) => value + 1);
                  setFilterAttempt((value) => value + 1);
                  setSaved(true);
                }} />
            </>
          ) : <p>Эта запись содержит несколько обработок или анализов. Их можно посмотреть в подробностях записи.</p>
        ) : <RecordDetails key={selected} record={data} />
      ) : (
        <>
          {filterError && (
            <div className="technology-actions" role="alert">
              <p className="technology-error">Не удалось загрузить варианты фильтров.</p>
              <button type="button" onClick={() => setFilterAttempt((value) => value + 1)}>Повторить</button>
            </div>
          )}
          <div className="technology-table-wrap" ref={table}>
            <table className="technology-table" aria-label="Внесённые технологические данные">
              <thead>
                <tr>
                  <SortHeader {...sortProps} label="Продукт и партия" field="batch">
                    <select className="technology-filter" aria-label="Фильтр по партии" value={query.batch ?? ""}
                      disabled={!filterOptions} onChange={(event) => changeQuery("batch", event.target.value)}>
                      <SelectOptions items={batches} placeholder="Все партии" />
                    </select>
                  </SortHeader>
                  <SortHeader {...sortProps} label="Обработка" field="processing">
                    <select className="technology-filter" aria-label="Фильтр по обработке" value={query.processing ?? ""}
                      disabled={!filterOptions} onChange={(event) => changeQuery("processing", event.target.value)}>
                      <SelectOptions items={filterOptions?.processing ?? []} placeholder="Все способы" />
                    </select>
                  </SortHeader>
                  <SortHeader {...sortProps} label="Масса продукта после обработки, г" field="weight" numeric />
                  <SortHeader {...sortProps} label="Содержание сухих веществ, %" field="dry_matter" numeric />
                  <th scope="col"><span className="technology-visually-hidden">Действия</span></th>
                </tr>
              </thead>
              <tbody>
                {data?.results.map((record) => (
                  <RecordRow key={record.id} record={record} onOpen={(id) => open(id, false)} onEdit={(id) => open(id, true)} />
                ))}
                {!data && !error && <tr><td colSpan={5}><p role="status">Загрузка…</p></td></tr>}
                {data?.results.length === 0 && <tr><td colSpan={5}>
                  {query.batch || query.processing ? "По выбранным фильтрам ничего не найдено." : "Технологических записей пока нет."}
                </td></tr>}
              </tbody>
            </table>
          </div>
          {(data?.previous || data?.next) && (
            <div className="technology-actions">
              <button type="button" disabled={!data.previous} onClick={() => setPage(page - 1)}>Назад</button>
              <span>Страница {page}</span>
              <button type="button" disabled={!data.next} onClick={() => setPage(page + 1)}>Далее</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
