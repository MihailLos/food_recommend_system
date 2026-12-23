import React, { useEffect, useId, useRef, useState } from "react";
import { createTechnologyRecord, updateTechnologyRecord } from "../../api/technology";
import { batchName, BatchPicker, CatalogPicker, Choice, Field, ProcessingPicker, ReferenceSelection } from "./TechnologyFields";
import EntryWeighings, { completeParallel, decimal, oilFreePercent, parallelValues } from "./EntryWeighings";
import { Analysis } from "./AnalysisResults";
import { massChange } from "./massChange";
import useTechnologyPreview from "./useTechnologyPreview";
import { initialRecordForm } from "./technologyRecordForm";

const stages = [
  { id: "raw", name: "Без обработки" },
  { id: "preprocessed", name: "После первичной обработки" },
  { id: "processed", name: "После тепловой обработки" },
];

function validationMessages(value, path = "", messages = {}) {
  if (typeof value === "string") {
    messages[path] = value;
  } else if (Array.isArray(value) && value.every((item) => typeof item === "string")) {
    if (value.length) messages[path] = value.join(" ");
  } else if (value && typeof value === "object") {
    Object.entries(value).forEach(([key, entry]) => {
      validationMessages(entry, path ? `${path}.${key}` : key, messages);
    });
  }
  return messages;
}

function buildPayload(fields, { batch, manual, preprocessing, heating, analyze, analysis, oilUsed, record }) {
  const field = (name) => String(fields.get(name) ?? "").trim();
  const numberField = name => decimal(field(name));

  const payload = { weight_g: numberField("weight_g") };
  if (record) payload.edit_version = record.edit_version;
  if (batch) {
    payload.batch_id = batch.id;
  } else {
    payload.batch = {
      product_name: field("batch.product_name"),
      sort_name: field("batch.sort_name") || null,
      source_place: field("batch.source_place") || null,
      acquisition_date: field("batch.acquisition_date") || null,
      manual: manual?.id ?? null,
    };
  }
  if (preprocessing) {
    payload.preprocessing = {
      cpt: Number(field("preprocessing.cpt")),
      weight_g: numberField("preprocessing.weight_g"),
      is_cut: fields.has("preprocessing.is_cut"),
    };
  }
  if (heating) {
    payload.heating = {
      cpt: Number(field("heating.cpt")),
      weight_g: numberField("heating.weight_g"),
      processing_temperature_celsius: numberField("heating.processing_temperature_celsius"),
      added_water_g: numberField("heating.added_water_g"),
      added_oil_g: numberField("heating.added_oil_g"),
    };
    if (oilUsed) payload.heating.oil_used = true;
    else if (record && initialRecordForm(record).heating?.oil_used != null) payload.heating.oil_used = false;
  }
  if (analyze) payload.analysis = analysis;
  return payload;
}

function SectionTitle({ number, children }) {
  return <h2 className="entry-title"><span aria-hidden="true">{number}</span>{children}</h2>;
}

function Switch({ name, label, options, value, onChange, error }) {
  const id = useId();
  return <fieldset className="entry-options">
    <legend>{label} <span className="technology-required" aria-hidden="true">*</span></legend>
    <div className="technology-actions entry-switch">
      {options.map(item => <Choice key={item.id} name={name} type="radio" value={item.id} required
        aria-invalid={Boolean(error)} aria-describedby={error ? id : undefined}
        checked={value === item.id} onChange={() => onChange(item.id)}>{item.name}</Choice>)}
    </div>
    {error && <small id={id} className="technology-error">{error}</small>}
  </fieldset>;
}

function MassInput({ name, label, enabled = true, previous, value, onChange, error }) {
  const grams = input => {
    const number = decimal(input);
    return number && /^\+?(?:\d{1,8}(?:\.\d{0,6})?|\.\d{1,6})$/.test(number) ? Number(number) : null;
  };
  return <div className="technology-mass-card entry-mass">
    <Field name={name} label={label} required={enabled} disabled={!enabled} inputMode="decimal"
      value={enabled ? value : ""} onChange={event => onChange(event.target.value)} error={enabled && error} />
    <small>{!enabled ? "Этап не выбран" : previous === undefined ? "Исходный продукт"
      : massChange(grams(previous), grams(value))}</small>
  </div>;
}

function Preview({ payload, missingMethod }) {
  const { data, error, loading, retry } = useTechnologyPreview(payload);
  if (!payload) return null;
  return <div className="entry-preview technology-stack" aria-live="polite">
    <h3>Предварительный результат</h3>
    {loading && <small>Проверяем данные…</small>}
    {error && (error.response?.status === 400
      ? <small className="technology-error">{Object.values(validationMessages(error.response.data)).join(" ")}</small>
      : <div className="technology-actions">Не удалось загрузить расчёт.<button type="button" onClick={retry}>Повторить</button></div>)}
    {data && <Analysis analysis={data.analysis} comparison={data.comparison} usesOil={payload.uses_oil}
      preview missingMethod={missingMethod} />}
  </div>;
}

export default function TechnologyEntry(props) {
  const [reset, setReset] = useState(0);
  return <EntryForm key={reset} {...props} onReset={() => {
    if (window.confirm("Очистить форму? Все несохранённые данные будут удалены.")) setReset(n => n + 1);
  }} />;
}

function EntryForm({ onReset, options, onProcessingTypeAdded, onSaved, record, onCancel }) {
  const initial = initialRecordForm(record);
  const [batchMode, setBatchMode] = useState("new");
  const [batch, setBatch] = useState(null);
  const [editBatch, setEditBatch] = useState(false);
  const [draft, setDraft] = useState(record?.batch ?? {});
  const batchField = key => ({
    value: draft[key] ?? "",
    onChange: event => setDraft({ ...draft, [key]: event.target.value }),
  });
  const [manual, setManual] = useState(() => record?.batch.manual
    ? { id: record.batch.manual, name: record.batch.manual_name } : null);
  const [preprocessing, setPreprocessing] = useState(Boolean(initial.prep));
  const [heating, setHeating] = useState(Boolean(initial.heating));
  const [oilUsed, setOilUsed] = useState(Boolean(initial.heating?.uses_oil));
  const [addedOil, setAddedOil] = useState(initial.heating?.added_oil_g ?? "");
  const [analyze, setAnalyze] = useState(Boolean(initial.analysis));
  const [stage, setStage] = useState(initial.stage ?? "");
  const [resultMode, setResultMode] = useState(initial.analysis?.result_mode ?? "");
  const [parallels, setParallels] = useState(() => initial.analysis?.parallels?.length
    ? initial.analysis.parallels.map((row) => ({ ...row, id: row.parallel_number })) : [{ id: 0 }]);
  const nextParallel = useRef(Math.max(...parallels.map(({ id }) => id)) + 1);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState("");
  const [cut, setCut] = useState(Boolean(initial.prep?.is_cut));
  const [temperature, setTemperature] = useState(initial.heating?.processing_temperature_celsius ?? "");
  const [water, setWater] = useState(initial.heating?.added_water_g ?? "");
  const usesOil = oilUsed || Number(addedOil.trim().replace(",", ".")) > 0;
  const showOilResults = heating && stage === "processed" && usesOil;
  const removesSavedData = record && (
    (initial.prep && !preprocessing) || (initial.heating && !heating)
    || (initial.analysis && !analyze)
    || (initial.analysis?.result_mode === "weighings" && resultMode === "reported")
    || (initial.heating?.uses_oil && initial.stage === "processed" && !showOilResults)
  );
  const selectedStages = stages.filter(({ id }) =>
    id === "raw" || (id === "preprocessed" && preprocessing) || (id === "processed" && heating),
  );

  const [weight, setWeight] = useState(record?.weight_g ?? "");
  const [prepWeight, setPrepWeight] = useState(initial.prep?.weight_g ?? "");
  const [heatWeight, setHeatWeight] = useState(initial.heating?.weight_g ?? "");
  const [prepMethod, setPrepMethod] = useState(initial.prep?.cpt ?? "");
  const [heatMethod, setHeatMethod] = useState(initial.heating?.cpt ?? "");
  const [reported, setReported] = useState(initial.analysis?.reported_dry_matter_pct ?? "");
  const [oilReported, setOilReported] = useState(initial.analysis?.[oilFreePercent] ?? "");
  const selectedBatch = record ? (editBatch ? null : record.batch) : (batchMode === "existing" ? batch : null);
  const manualId = selectedBatch ? selectedBatch.manual : (record || batchMode === "new") ? manual?.id : null;
  const activeStage = selectedStages.length === 1 ? "raw" : stage;
  const hasPrep = preprocessing && activeStage !== "raw";
  const hasHeat = activeStage === "processed";
  const missingMethod = Boolean((hasPrep && !prepMethod) || (hasHeat && !heatMethod));
  const savedMax = Math.max(0, ...(initial.analysis?.parallels ?? []).map(row => row.parallel_number));
  let next = savedMax;
  const rows = parallels.map(row => ({ ...row, number: row.parallel_number ?? ++next }));
  const analysis = {
    stage: activeStage, result_mode: resultMode,
    ...(showOilResults && { [oilFreePercent]: decimal(oilReported) }),
    ...(resultMode === "reported" ? { reported_dry_matter_pct: decimal(reported) }
      : { parallels: rows.map(row => parallelValues(row, showOilResults)) }),
  };
  const ready = activeStage && resultMode && (resultMode === "reported" ? decimal(reported) != null
    : rows.every(row => completeParallel(row, showOilResults)));
  const preview = ready ? {
    manual: missingMethod ? null : manualId ?? null,
    ...(hasPrep && prepMethod && { preprocessing: Number(prepMethod) }),
    ...(hasHeat && heatMethod && { heating: Number(heatMethod) }),
    uses_oil: showOilResults,
    analysis: resultMode === "reported" ? analysis : {
      ...analysis, parallels: analysis.parallels.map((row, i) => ({ ...row, parallel_number: rows[i].number })),
    },
  } : null;
  const onEdit = (id, field, value) => setParallels(items => items.map(row => row.id === id ? { ...row, [field]: value } : row));
  const focusNew = useRef(false);
  const formRef = useRef(null);
  useEffect(() => {
    if (!focusNew.current) return;
    focusNew.current = false;
    formRef.current.elements.namedItem(`analysis.parallels.${parallels.length - 1}.m0_g`)?.focus();
  }, [parallels.length]);

  const clearField = (name) => setErrors((current) => {
    if (!Object.keys(current).some((key) => key === name || key.startsWith(`${name}.`))) return current;
    return Object.fromEntries(Object.entries(current).filter(([key]) => key !== name && !key.startsWith(`${name}.`)));
  });

  const focusError = (form, messages) => {
    const invalid = [...form.elements].find((input) => Object.hasOwn(messages, input.name) && !input.disabled);
    if (invalid) {
      const details = invalid.closest("details");
      if (details) details.open = true;
      invalid.focus({ preventScroll: true });
      invalid.scrollIntoView?.({ block: "center" });
    }
    return Boolean(invalid);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const missing = {};
    const fields = new FormData(form);
    for (const input of form.elements) {
      if (input.disabled || !input.required) continue;
      if (input.type === "radio") {
        if (!fields.has(input.name)) missing[input.name] = input.name === "analysis.stage"
          ? "Выберите этап отбора пробы." : "Выберите способ получения результата.";
      } else if (!input.value.trim()) {
        missing[input.name] = "Заполните обязательное поле.";
      }
    }
    setFailure("");
    setErrors(missing);
    if (Object.keys(missing).length) {
      focusError(form, missing);
      return;
    }
    setSaving(true);
    try {
      const payload = buildPayload(fields, { batch: selectedBatch, manual, preprocessing,
        heating, analyze, analysis, oilUsed: usesOil, record });
      if (record) await updateTechnologyRecord(record.id, payload);
      else await createTechnologyRecord(payload);
      onSaved();
    } catch (error) {
      const response = error.response;
      if (response?.status === 400) {
        const messages = validationMessages(response.data);
        setErrors(messages);
        if (!focusError(form, messages)) {
          setFailure(Object.values(messages).join(" ") || "Проверьте введённые данные.");
        }
      } else if (response?.status === 403) {
        setFailure("Нет доступа к сохранению. Проверьте, что вы вошли в систему под нужной учётной записью.");
      } else if (response?.status === 409) {
        setFailure(response.data.detail || "Запись уже изменилась. Откройте её заново.");
      } else {
        setFailure("Не удалось подтвердить сохранение. Перед повторной отправкой проверьте журнал.");
      }
    } finally {
      setSaving(false);
    }
  };

  const props = (name, label, extra) => ({ name, label, ...extra, error: errors[name] });
  const processingPicker = (name, label, selected, setSelected) => (
    <ProcessingPicker name={name} label={label} error={errors[name]} items={options.processing_types}
      selected={selected} setSelected={setSelected}
      onAdded={(item) => { onProcessingTypeAdded(item); clearField(name); }} />
  );

  return (
    <form ref={formRef} className="technology-stack technology-entry" onKeyDown={event => {
      if (event.key === "Enter" && event.target.type === "search") event.preventDefault();
    }} noValidate onSubmit={submit} onChange={(event) => clearField(event.target.name)}>
      <section className="technology-panel">
        <SectionTitle number={1}>Продукт и партия</SectionTitle>
        {record ? (
          <div>
            <p>{batchName(record.batch)}</p>
            <Choice type="checkbox" checked={editBatch} onChange={(event) => {
              setEditBatch(event.target.checked);
              clearField("batch");
            }}>Изменить сведения о партии во всех её записях</Choice>
          </div>
        ) : <div className="technology-actions entry-switch" role="group" aria-label="Выбор партии">
          <Choice type="radio" name="batchMode" checked={batchMode === "new"}
            onChange={() => { setBatchMode("new"); clearField("batch_id"); }}>Новая партия</Choice>
          <Choice type="radio" name="batchMode" checked={batchMode === "existing"}
            onChange={() => { setBatchMode("existing"); clearField("batch"); }}>Существующая партия</Choice>
        </div>}
        {(record ? editBatch : batchMode === "new") && (
          <>
            <div className="technology-grid technology-new-batch">
              <Field {...props("batch.product_name", "Название продукта", { required: true, maxLength: 120, ...batchField("product_name") })} />
              <Field {...props("batch.sort_name", "Сорт или разновидность", { hint: "Необязательно", ...batchField("sort_name") })} />
              <Field {...props("batch.source_place", "Происхождение (страна или город)", { hint: "Необязательно", ...batchField("source_place") })} />
              <Field {...props("batch.acquisition_date", "Дата приобретения", { hint: "Необязательно", type: "date", ...batchField("acquisition_date") })} />
            </div>
            <CatalogPicker groups={options.groups} subgroups={options.subgroups} value={manual} onChange={setManual}
              error={errors["batch.manual"]} />
          </>
        )}
        {!record && batchMode === "existing" && <BatchPicker value={batch} onChange={setBatch} error={errors.batch_id} />}
        {selectedBatch && <ReferenceSelection id={selectedBatch.manual} name={selectedBatch.manual_name} />}
      </section>

      <section className="technology-panel">
        <SectionTitle number={2}>Кулинарная обработка</SectionTitle>
        <div className="technology-actions">
          <Choice type="checkbox" checked={preprocessing} onChange={event => {
            setPreprocessing(event.target.checked);
            clearField("analysis.stage");
            if (stage === "preprocessed") setStage("");
            clearField("preprocessing");
          }}>Добавить первичную обработку</Choice>
          <Choice type="checkbox" checked={heating} onChange={event => {
            setHeating(event.target.checked);
            clearField("analysis.stage");
            if (stage === "processed") setStage("");
            clearField("heating");
          }}>Добавить тепловую обработку</Choice>
        </div>
        <div className="technology-masses">
          <MassInput {...props("weight_g", "Масса до обработки, г")} value={weight} onChange={setWeight} />
          <MassInput {...props("preprocessing.weight_g", "Масса после первичной обработки, г")}
            enabled={preprocessing} previous={weight} value={prepWeight} onChange={setPrepWeight} />
          <MassInput {...props("heating.weight_g", "Масса после тепловой обработки, г")}
            enabled={heating} previous={preprocessing ? prepWeight : weight} value={heatWeight} onChange={setHeatWeight} />
        </div>
        {preprocessing && <fieldset className="technology-subsection">
          <legend>Первичная обработка</legend>
          <div className="technology-grid">
            {processingPicker("preprocessing.cpt", "Вид первичной обработки", prepMethod, setPrepMethod)}
            <Choice name="preprocessing.is_cut" type="checkbox" checked={cut} onChange={e => setCut(e.target.checked)}>Продукт нарезали</Choice>
          </div>
        </fieldset>}
        {heating && <fieldset className="technology-subsection">
          <legend>Тепловая обработка</legend>
          <div className="technology-grid technology-grid-three">
            {processingPicker("heating.cpt", "Способ обработки", heatMethod, setHeatMethod)}
            <Field {...props("heating.processing_temperature_celsius", "Температура среды при закладке, °C",
              { inputMode: "decimal", value: temperature, onChange: e => setTemperature(e.target.value) })} />
            <Field {...props("heating.added_water_g", "Добавлено воды, г",
              { inputMode: "decimal", value: water, onChange: e => setWater(e.target.value) })} />
          </div>
          <Choice type="checkbox" checked={usesOil} onChange={event => {
            setOilUsed(event.target.checked);
            if (!event.target.checked) setAddedOil("");
            clearField("analysis");
            clearField("heating.added_oil_g");
          }}>При обработке использовали масло</Choice>
          {usesOil && <Field {...props("heating.added_oil_g", "Добавлено масла, г", { hint: "Если известно", inputMode: "decimal",
            value: addedOil, onChange: event => setAddedOil(event.target.value) })} />}
        </fieldset>}
      </section>

      <section className="technology-panel">
        <SectionTitle number={3}>Лабораторные данные</SectionTitle>
        <Choice type="checkbox" checked={analyze} onChange={event => {
          setAnalyze(event.target.checked);
          clearField("analysis");
        }}>Добавить лабораторный анализ</Choice>
        {analyze && <>
          <Switch name="analysis.stage" label="На каком этапе взяли пробу?" options={selectedStages}
            value={activeStage} onChange={setStage} error={errors["analysis.stage"]} />
          <Switch name="analysis.result_mode" label="Как получен результат?" options={[
            { id: "reported", name: "Внести готовый процент" },
            { id: "weighings", name: "Рассчитать по взвешиваниям" },
          ]} value={resultMode} onChange={mode => {
            setResultMode(mode);
            clearField("analysis.parallels");
            clearField("analysis.reported_dry_matter_pct");
          }} error={errors["analysis.result_mode"]} />
          {resultMode === "reported" && <Field {...props("analysis.reported_dry_matter_pct", showOilResults
            ? "Массовая доля сухих веществ с учётом масла, %" : "Массовая доля сухих веществ, %",
          { required: true, inputMode: "decimal", value: reported, onChange: e => setReported(e.target.value) })} />}
          {resultMode === "weighings" && <>
            {showOilResults && <h3>С учётом масла</h3>}
            <EntryWeighings rows={rows} errors={errors} onEdit={onEdit} onAdd={() => {
              const id = nextParallel.current++;
              focusNew.current = true;
              setParallels(items => [...items, { id }]);
              clearField("analysis.parallels");
            }} onRemove={id => {
              setParallels(items => items.filter(row => row.id !== id));
              clearField("analysis.parallels");
            }} />
          </>}
          {showOilResults && resultMode && <details className="entry-oil">
            <summary>Без учёта масла — необязательно</summary>
            <div className="technology-stack">
              {resultMode === "weighings" && <>
                <small>Введите три массы или укажите готовые значения в двух последних столбцах.</small>
                <EntryWeighings rows={rows} errors={errors} onEdit={onEdit} oil />
              </>}
              <Field {...props(`analysis.${oilFreePercent}`, "Итоговая массовая доля без учёта масла по протоколу, %", {
                hint: "Если значение указано, оно имеет приоритет перед средним по параллелям.",
                inputMode: "decimal", value: oilReported, onChange: e => setOilReported(e.target.value),
              })} />
            </div>
          </details>}
          {resultMode && !activeStage && <small>Для предварительного расчёта выберите этап отбора пробы.</small>}
          {activeStage && resultMode === "weighings" && !ready &&
            <small>Для предварительного расчёта заполните все три массы в каждой начатой параллели.</small>}
          <Preview payload={preview} missingMethod={missingMethod} />
        </>}
      </section>

      <div className="technology-actions entry-footer">
        {!record && <button type="button" disabled={saving} onClick={onReset}>Очистить форму</button>}
        <button type="submit" className="technology-primary" disabled={saving}>
          {saving ? "Сохранение…" : record ? "Сохранить изменения" : "Сохранить результаты"}
        </button>
        {record && <button type="button" onClick={onCancel} disabled={saving}>Отмена</button>}
        <small><span className="technology-required" aria-hidden="true">*</span> Обязательные поля</small>
      </div>
      {removesSavedData && <p role="status">После сохранения данные отключённых разделов или полей будут удалены из записи.</p>}
      {failure && <p className="technology-error" role="alert">{failure}</p>}
    </form>
  );
}
