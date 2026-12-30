import React from "react";
import { fireEvent, render, screen, waitForElementToBeRemoved, within } from "@testing-library/react";
import {
  getReferenceProcessing, previewTechnologyRecord, createProcessingType, createTechnologyRecord, getTechnologyMatches, getTechnologyOptions, getTechnologyRecord,
  getTechnologyRecordFilters, listTechnologyRecords, updateTechnologyRecord, getRecordEconomics, saveRecordPrice,
} from "../../api/technology";
import { fetchCatalogExport } from "../../api/products";
import TechnologyPage from "./TechnologyPage";

jest.mock("../../api/products", () => ({ fetchCatalogExport: jest.fn() }));

jest.mock("../../api/technology", () => ({
  getReferenceProcessing: jest.fn(),
  previewTechnologyRecord: jest.fn(),
  getRecordEconomics: jest.fn(),
  saveRecordPrice: jest.fn(),
  createProcessingType: jest.fn(),
  createTechnologyRecord: jest.fn(),
  getTechnologyMatches: jest.fn(),
  getTechnologyOptions: jest.fn(),
  getTechnologyRecord: jest.fn(),
  getTechnologyRecordFilters: jest.fn(),
  listTechnologyRecords: jest.fn(),
  updateTechnologyRecord: jest.fn(),
}));

const batch = {
  id: 3, product_name: "Морковь", sort_name: "Омская", source_place: null, acquisition_date: null,
};

const record = {
  id: 6, batch, weight_g: "173.8", preprocessing: [], heating: [],
  analyses: [{
    id: 9, result_mode: "weighings", final_dry_matter_pct: "11.126",
    avg_dry_residue_g: "0.5563", parallel_count: 2,
    parallels: [
      { parallel_number: 1, m0_g: "10", m1_g: "15", m2_g: "10.5", dry_residue_g: "0.5", dry_matter_pct: "10" },
      { parallel_number: 2, m0_g: "11", m1_g: "16", m2_g: "11.6126", dry_residue_g: "0.6126", dry_matter_pct: "12.252" },
    ],
  }],
};

beforeEach(() => {
  jest.resetAllMocks();
  getReferenceProcessing.mockResolvedValue({
    options: { 1: [{ rule: 1 }], 2: [{ rule: 1 }], 3: [{ rule: 2 }], 4: [{ rule: 2 }] },
    methods: {
      1: { id: 1, name: "Варка", scope: "type", rates: { weight: 10 }, invalid: [] },
      2: { id: 1, name: "Варка", scope: "subtype", rates: { weight: 5 }, invalid: [] },
    },
  });
  getTechnologyOptions.mockResolvedValue({ groups: [], subgroups: [], processing_types: [{ id: 7, name: "Варка" }] });
  getTechnologyMatches.mockResolvedValue([batch]);
  listTechnologyRecords.mockResolvedValue({ results: [record] });
  getTechnologyRecord.mockResolvedValue(record);
  getTechnologyRecordFilters.mockResolvedValue({ batches: [batch], processing: [{ id: 7, name: "Варка" }] });
  createTechnologyRecord.mockResolvedValue(record);
});

function fill(name, value, scope = screen) {
  fireEvent.change(scope.getByLabelText((label) => label.replace(/\s*\*$/, "") === name), { target: { value } });
}

test("focuses the missing field, then saves a new weighing-based record and opens its laboratory details", async () => {
  render(<TechnologyPage />);
  await waitForElementToBeRemoved(() => screen.queryByText("Загрузка справочников…"));
  const save = screen.getByRole("button", { name: "Сохранить результаты" });
  fireEvent.click(save);
  const product = screen.getByRole("textbox", { name: "Название продукта" });
  expect(product).toHaveFocus();
  expect(product).toHaveAccessibleDescription("Заполните обязательное поле.");
  expect(createTechnologyRecord).not.toHaveBeenCalled();

  fill("Название продукта", "Морковь");
  fireEvent.click(screen.getByRole("button", { name: "Внесённые данные" }));
  await screen.findByRole("table", { name: "Внесённые технологические данные" });
  fireEvent.click(screen.getByRole("button", { name: "Ввод данных" }));
  expect(product).toHaveValue("Морковь");
  fill("Масса до обработки, г", "173,8");
  fireEvent.click(screen.getByLabelText("Добавить лабораторный анализ"));
  expect(screen.getByLabelText("Без обработки")).toBeChecked();
  fireEvent.click(screen.getByLabelText("Рассчитать по взвешиваниям"));
  fireEvent.click(screen.getByRole("button", { name: /Добавить параллель/ }));
  [
    ["Параллель 1", "10", "15", "10,5"],
    ["Параллель 2", "11", "16", "11,6126"],
  ].forEach(([name, m0, m1, m2]) => {
    const row = within(screen.getByRole("row", { name }));
    fill("Тара m₀, г", m0, row);
    fill("Бюкс с навеской до сушки m₁, г", m1, row);
    fill("Бюкс с навеской после сушки m₂, г", m2, row);
  });
  expect(screen.getByRole("row", { name: "Параллель 1" })).toHaveTextContent(/0,5.*10,00/);
  expect(screen.getByText("Среднее").parentElement).toHaveTextContent(/0,5563.*11,13/);

  fireEvent.click(save);
  expect(await screen.findByText("Результаты сохранены.")).toBeInTheDocument();
  expect(createTechnologyRecord).toHaveBeenCalledWith({
    batch: { product_name: "Морковь", sort_name: null, source_place: null, acquisition_date: null, manual: null },
    weight_g: "173.8",
    analysis: {
      stage: "raw", result_mode: "weighings",
      parallels: [
        { m0_g: "10", m1_g: "15", m2_g: "10.5" },
        { m0_g: "11", m1_g: "16", m2_g: "11.6126" },
      ],
    },
  });
  const open = await screen.findByRole("button", { name: /Открыть запись/ });
  expect(screen.getByRole("cell", { name: "11,13" })).toBeInTheDocument();
  expect(screen.queryByRole("columnheader", { name: /Порция/ })).not.toBeInTheDocument();
  fireEvent.click(open);
  fireEvent.click(await screen.findByRole("button", { name: "Лабораторные данные" }));
  expect(screen.getByText("11,13 %")).toBeInTheDocument();
  expect(screen.getByText("Сравнение недоступно из-за отсутствия справочных данных")).toBeVisible();
  fireEvent.click(screen.getByText("Результаты лабораторных измерений"));
  fireEvent.click(screen.getByRole("button", { name: "Формулы параллели № 1" }));
  expect(screen.getByText(/m₂ − m₀ = 10,5/)).toBeVisible();
  expect(screen.getByRole("cell", { name: "12,25" })).toBeInTheDocument();
});

test("adds a result to the selected batch using only the reported percentage", async () => {
  render(<TechnologyPage />);
  fireEvent.click(screen.getByLabelText("Существующая партия"));
  expect(screen.getByRole("searchbox", { name: "Поиск партии по ее номеру или по названию продукта" })).toBeInTheDocument();
  await screen.findByRole("option", { name: /Морковь/ });
  fill("Партия", "3");
  fill("Масса до обработки, г", "180");
  fireEvent.click(screen.getByLabelText("Добавить тепловую обработку"));
  fill("Способ обработки", "7");
  fill("Масса после тепловой обработки, г", "160,5");
  fireEvent.click(screen.getByLabelText("Добавить лабораторный анализ"));
  fireEvent.click(screen.getByLabelText("После тепловой обработки"));
  fireEvent.click(screen.getByLabelText("Внести готовый процент"));
  fill("Массовая доля сухих веществ, %", "10,25");
  fireEvent.click(screen.getByRole("button", { name: "Сохранить результаты" }));
  expect(await screen.findByText("Результаты сохранены.")).toBeInTheDocument();
  expect(createTechnologyRecord).toHaveBeenCalledWith({
    batch_id: 3, weight_g: "180",
    heating: {
      cpt: 7, weight_g: "160.5", processing_temperature_celsius: null, added_water_g: null, added_oil_g: null,
    },
    analysis: { stage: "processed", result_mode: "reported", reported_dry_matter_pct: "10.25" },
  });
});

test("adds a processing type to the shared dictionary and selects it for the record", async () => {
  createProcessingType.mockResolvedValue({ id: 21, name: "Запекание в фольге" });
  render(<TechnologyPage />);
  await waitForElementToBeRemoved(() => screen.queryByText("Загрузка справочников…"));
  fill("Название продукта", "Картофель");
  fill("Масса до обработки, г", "180");
  fireEvent.click(screen.getByLabelText("Добавить тепловую обработку"));
  fireEvent.click(screen.getByRole("button", { name: /Добавить свой способ/ }));
  fill("Название нового способа", "  Запекание в фольге ");
  fireEvent.click(screen.getByRole("button", { name: "Добавить в справочник" }));

  const heating = screen.getByRole("combobox", { name: "Способ обработки" });
  await within(heating).findByRole("option", { name: "Запекание в фольге" });
  expect(createProcessingType).toHaveBeenCalledWith("Запекание в фольге");
  expect(heating).toHaveValue("21");
  fireEvent.click(screen.getByLabelText("Добавить первичную обработку"));
  const prep = screen.getByRole("combobox", { name: "Вид первичной обработки" });
  expect(within(prep).getByRole("option", { name: "Запекание в фольге" })).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText("Добавить первичную обработку"));

  fill("Масса после тепловой обработки, г", "160");
  fireEvent.click(screen.getByRole("button", { name: "Сохранить результаты" }));
  expect(await screen.findByText("Результаты сохранены.")).toBeInTheDocument();
  expect(createTechnologyRecord).toHaveBeenCalledWith(expect.objectContaining({
    heating: expect.objectContaining({ cpt: 21 }),
  }));
});

test("filters and sorts the journal, then edits an existing oil analysis", async () => {
  const heated = {
    ...record, editable: true, edit_version: "version", analyses: [],
    heating: [{
      id: 12, cpt: 7, processing_name: "Варка", uses_oil: true, added_oil_g: "12",
      weight_g: "160", analyses: record.analyses,
    }],
  };
  getTechnologyRecord.mockResolvedValue(heated);
  updateTechnologyRecord.mockResolvedValue(heated);
  render(<TechnologyPage />);
  fireEvent.click(screen.getByRole("button", { name: "Внесённые данные" }));
  await screen.findByRole("option", { name: /№3 — Морковь/ });
  fireEvent.change(screen.getByRole("combobox", { name: "Фильтр по партии" }), { target: { value: "3" } });
  fireEvent.change(screen.getByRole("combobox", { name: "Фильтр по обработке" }), { target: { value: "7" } });
  fireEvent.click(screen.getByRole("button", { name: "Масса продукта после обработки, г" }));
  fireEvent.click(screen.getByRole("button", { name: "Масса продукта после обработки, г" }));
  expect(listTechnologyRecords).toHaveBeenLastCalledWith(1, expect.anything(), { batch: "3", processing: "7", ordering: "-weight" });

  fireEvent.click(screen.getByRole("button", { name: "Содержание сухих веществ, %" }));
  expect(listTechnologyRecords).toHaveBeenLastCalledWith(1, expect.anything(), { batch: "3", processing: "7", ordering: "dry_matter" });

  fireEvent.click(await screen.findByRole("button", { name: /Редактировать запись/ }));
  const editor = within(await screen.findByRole("heading", { name: "Редактирование записи" }).then((heading) => heading.parentElement));
  expect(editor.getByRole("combobox", { name: "Способ обработки" })).toHaveValue("7");
  expect(editor.getByRole("textbox", { name: "Масса после тепловой обработки, г" })).toHaveValue("160");
  fireEvent.click(editor.getByText("Без учёта масла — необязательно"));
  const oilRows = within(editor.getByRole("table", { name: "Параллели без учёта масла" }));
  const first = within(oilRows.getByRole("row", { name: "Параллель 1" }));
  fill("Тара m₀, г (без учёта масла)", "10", first);
  fill("Бюкс с навеской до сушки m₁, г (без учёта масла)", "15", first);
  fill("Бюкс с навеской после сушки m₂, г (без учёта масла)", "10,4", first);
  expect(first.getByText("0,4")).toBeInTheDocument();
  expect(first.getByText("8,00")).toBeInTheDocument();
  const second = within(oilRows.getByRole("row", { name: "Параллель 2" }));
  fill("Массовая доля без учёта масла, %", "9", second);
  fill("Итоговая массовая доля без учёта масла по протоколу, %", "8,4", editor);
  fireEvent.click(editor.getByRole("button", { name: "Сохранить изменения" }));
  expect(await screen.findByText("Изменения сохранены.")).toBeInTheDocument();
  expect(updateTechnologyRecord).toHaveBeenCalledWith(6, expect.objectContaining({
    edit_version: "version", batch_id: 3,
    analysis: expect.objectContaining({
      reported_dry_matter_without_oil_pct: "8.4",
      parallels: [
        expect.objectContaining({ parallel_number: 1, m2_without_oil_g: "10.4" }),
        expect.objectContaining({ parallel_number: 2, reported_dry_matter_without_oil_pct: "9" }),
      ],
    }),
  }));
});

test("shows one reference percentage and both oil comparisons in the lab details", async () => {
  const analysis = { ...record.analyses[0], final_dry_matter_without_oil_pct: "8.4" };
  getTechnologyRecord.mockResolvedValue({
    ...record, analyses: [],
    heating: [{
      id: 12, processing_name: "Пассерование", uses_oil: true, analyses: [analysis],
    }],
    reference_comparisons: [{
      analysis_id: analysis.id, product_name: "Лук репка", applied_steps: ["Пассерование"], skipped_steps: ["Мойка"],
      sample_weight_g: "49.37", reference_sample_dry_matter_g: "5.18385",
      reference_pct: "10.5", reason: null,
      results: [
        { basis: "with_oil", measured_pct: "11.126", difference_pp: "0.626" },
        { basis: "without_oil", measured_pct: "8.4", difference_pp: "-2.1" },
      ],
    }],
  });
  render(<TechnologyPage />);
  fireEvent.click(screen.getByRole("button", { name: "Внесённые данные" }));
  fireEvent.click(await screen.findByRole("button", { name: /Открыть запись/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Лабораторные данные" }));
  expect(screen.getByText("10,50 %")).toBeInTheDocument();
  expect(screen.getByText("+0,63 п. п.")).toBeVisible();
  fireEvent.click(screen.getByText("Сравнение со справочником"));
  expect(screen.getByText(/Применённые этапы — Пассерование/)).toBeInTheDocument();
  expect(screen.getByText(/пропущены этапы без справочного правила — Мойка/)).toBeInTheDocument();
  expect(screen.getByText(/49,37 г образца — 5,18385 г/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Без учёта масла" }));
  expect(screen.getByText("8,40 %")).toBeVisible();
  expect(screen.getByText("-2,10 п. п.")).toBeVisible();
  expect(screen.getByText(/Повторяемость проверяется только/)).toBeVisible();
  expect(screen.queryByText("+0,63 п. п.")).not.toBeInTheDocument();
});

const economics = {
  ready: true, metrics: [], heats: [{ id: 8, name: "Варка" }], heat: 8,
  before_options: [4], after_options: [5], before: 4, after: 5, price: null,
  inputs: { raw: "100", before: "90", after: "75", before_pct: "20", after_pct: "20" },
};

function priced(gain = false) {
  const values = {
    initial: [18, "г"], final: [gain ? 21 : 15, "г"], change: [3, "г", "Потери сухих веществ"],
    retained: [gain ? 116.67 : 83.33, "%"], share: [16.67, "%"], cost: [3.05, "₽"],
    equivalent: [gain ? -0.50833 : 0.50833, "₽"], unit_cost: [40.66667, "₽/кг"],
    per_g_before: [0.16944, "₽/г"], per_g_after: [gain ? 0.14524 : 0.20333, "₽/г"],
    factor: [gain ? 0.85714 : 1.2, "раза"],
  };
  return { ...economics, gain, price: "30.50", metrics: Object.entries(values).map(([key, [value, unit, label]]) => ({
    key, label: label || key, unit, value: String(value), formula: "M₀ − M₁", substitution: "18 − 15",
  })) };
}

async function openEconomics(data) {
  getTechnologyRecord.mockResolvedValue({ ...record, preprocessing: [{ id: 11, analyses: [], heating: [] }] });
  getRecordEconomics.mockResolvedValue(data);
  render(<TechnologyPage />);
  fireEvent.click(screen.getByRole("button", { name: "Внесённые данные" }));
  fireEvent.click(await screen.findByRole("button", { name: /Открыть запись/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Стоимость потерь" }));
  await screen.findByRole("heading", { name: "Варка" });
}

test("saves the price, shows retention, explains costs and cancels edits", async () => {
  saveRecordPrice.mockResolvedValue(priced());
  await openEconomics(economics);
  fireEvent.change(await screen.findByLabelText("Закупочная цена сырья, ₽/кг"), { target: { value: "30,50" } });
  fireEvent.click(screen.getByRole("button", { name: "Сохранить и рассчитать" }));
  expect(await screen.findByText("Изменить цену")).toBeVisible();
  expect(saveRecordPrice).toHaveBeenCalledWith(6, {
    batch: 3, heat: 8, before: 4, after: 5, price: "30.50", previous_price: null,
  });
  fireEvent.click(screen.getByText("Сохранность сухих веществ"));
  expect(screen.getByText("Сохранено — 15,00 г (83,33 %)")).toBeVisible();
  fireEvent.click(screen.getByLabelText("Формула: Потери сухих веществ"));
  expect(screen.getByText("18 − 15 ≈ 3,00 г")).toBeVisible();
  fireEvent.click(screen.getByText("Экономические показатели"));
  expect(screen.getByText(/увеличилась на 20,00 %/)).toBeVisible();
  fireEvent.click(screen.getByText("Изменить цену"));
  fireEvent.change(screen.getByLabelText("Закупочная цена сырья, ₽/кг"), { target: { value: "40" } });
  fireEvent.click(screen.getByText("Отмена"));
  expect(screen.getByText("30,50 ₽/кг")).toBeVisible();
  expect(saveRecordPrice).toHaveBeenCalledTimes(1);
});

test("shows gain without a retention bar and keeps the signed cost in details", async () => {
  await openEconomics(priced(true));
  expect(await screen.findByText("Получен расчётный прирост сухих веществ")).toBeVisible();
  expect(screen.queryByText("Распределение исходной массы сухих веществ")).not.toBeInTheDocument();
  fireEvent.click(screen.getByText("Экономические показатели"));
  expect(screen.getByText("-0,51 ₽")).toBeVisible();
  expect(screen.getByText(/снизилась на 14,29 %/)).toBeVisible();
});

test("selects an analysis by percentage and identifies missing results", async () => {
  await openEconomics({ ...economics, ready: false, before: null, before_options: [4, 6], analysis_pct: { 4: "20", 6: "21" } });
  const option = await screen.findByRole("option", { name: "№6 — 21,00 %" });
  getRecordEconomics.mockResolvedValue({ ...economics, ready: false, after_options: [], message: "Нет данных" });
  fireEvent.change(option.parentElement, { target: { value: "6" } });
  expect(await screen.findByText(/Нет анализа этой порции после нагрева/)).toBeVisible();
  expect(getRecordEconomics).toHaveBeenLastCalledWith(6, { before: 6 }, expect.anything());
});

test("marks the journal row and explains why parallels 1 and 3 exceed the limit", async () => {
  const analysis = { ...record.analyses[0], parallel_count: 3, repeatability: {
    status: "exceeded", limit_pp: "0.2", uncertainty_pp: "0.3",
    pairs: [{ first: 1, second: 3, first_pct: "14.0", second_pct: "14.4", difference_pp: "0.4", passed: false }],
  } };
  const failedRecord = { ...record, analyses: [analysis] };
  listTechnologyRecords.mockResolvedValue({ results: [failedRecord] });
  getTechnologyRecord.mockResolvedValue(failedRecord);
  render(<TechnologyPage />);
  fireEvent.click(screen.getByRole("button", { name: "Внесённые данные" }));
  const warning = await screen.findByText("Превышен предел повторяемости");
  expect(warning.closest("tr")).toHaveClass("technology-repeatability-exceeded");
  fireEvent.click(screen.getByRole("button", { name: /Открыть запись/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Лабораторные данные" }));
  fireEvent.click(screen.getByText("Проверка повторяемости"));
  fireEvent.click(screen.getByRole("button", { name: "Расчёт расхождения 1–3" }));
  expect(screen.getByText("|14 − 14,4| = 0,4 п. п. > 0,2 п. п.")).toBeVisible();
  expect(screen.getByText(/Требуется повторное определение/)).toBeVisible();
});

test("scales only the selected basic product and retains its mass across tabs", async () => {
  fetchCatalogExport.mockResolvedValue({ items: [
    { id: 1, name: "Картофель", is_complex: 0, macros: { water_g: 79, protein_g: 2, fats_g: 0, energy_kcal: 80 },
      minerals: { na_mg: 3 }, vitamins: { c_mg: 14 }, other_nutrients: { organic_acids_g: 0.1 } },
    { id: 2, name: "Морковь", is_complex: 0, macros: { water_g: 88 } },
    { id: 3, name: "Пюре", is_complex: 1 },
  ] });
  render(<TechnologyPage />);
  expect(fetchCatalogExport).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Справочные данные"));
  const table = await screen.findByRole("table", { name: "Состав продуктов до и после обработки" });
  expect(table.rows).toHaveLength(4);
  const values = row => Array.from(table.rows[row + 1].cells, cell => cell.textContent.trim());
  expect(values(1).slice(3, 8)).toEqual(["79", "21,00 ⓘ", "21,00 ⓘ", "2", "0"]);
  const mass = screen.getByLabelText("Масса продукта, г — Картофель");
  expect(mass).toHaveValue("100");
  fireEvent.change(mass, { target: { value: "250,0" } });
  expect(values(1).slice(3, 11)).toEqual(["197,5", "52,50 ⓘ", "21,00 ⓘ", "5", "0", "—", "—", "200"]);
  expect(values(2).slice(3, 6)).toEqual(["88", "12,00 ⓘ", "12,00 ⓘ"]);
  for (const group of ["Минеральные вещества", "Витамины", "Прочие вещества"]) {
    fireEvent.click(screen.getByRole("button", { name: group }));
  }
  expect(table.rows[2].cells).toHaveLength(24);
  expect(values(1)).toEqual(expect.arrayContaining(["7,5", "35", "0,25"]));
  fireEvent.click(screen.getByText("Ввод данных"));
  fireEvent.click(screen.getByText("Справочные данные"));
  expect(await screen.findByLabelText("Масса продукта, г — Картофель")).toHaveValue("250,0");
});

test("handles missing water, zero values and invalid masses separately", async () => {
  fetchCatalogExport.mockResolvedValue({ items: [
    { id: 1, name: "А", is_complex: 0, macros: { water_g: null, protein_g: 1 } },
    { id: 2, name: "Б", is_complex: 0, macros: { water_g: 100 } },
  ] });
  render(<TechnologyPage />);
  fireEvent.click(screen.getByText("Справочные данные"));
  const table = await screen.findByRole("table");
  expect(Array.from(table.rows[2].cells).slice(3, 7).map(cell => cell.textContent)).toEqual(["—", "—", "—", "1"]);
  expect(table.rows[3].cells[4]).toHaveTextContent("0,00");
  fill("Масса продукта, г — А", "-10");
  expect(screen.getByText("Введите массу больше нуля")).toBeVisible();
  expect(table.rows[2].cells[6]).toHaveTextContent("—");
});

test("compares each processing mass with the preceding stage of the same sequence", async () => {
  getTechnologyRecord.mockResolvedValue({
    ...record, weight_g: "234.50",
    preprocessing: [{
      id: 1, processing_name: "Очистка", weight_g: "198.90", is_cut: true,
      heating: [
        { id: 3, processing_name: "Варка", weight_g: "186.34", oil_used: false },
        { id: 4, processing_name: "Жарка", weight_g: "198.90", uses_oil: true },
      ],
    }],
    heating: [{ id: 5, processing_name: "Варка на пару", weight_g: "257.95" }],
  });
  render(<TechnologyPage />);
  fireEvent.click(screen.getByRole("button", { name: "Внесённые данные" }));
  fireEvent.click(await screen.findByRole("button", { name: /Открыть запись/ }));
  const first = within((await screen.findByText("Вариант 1 — Очистка → Варка")).closest("section"));
  expect(first.getByText("Масса до обработки").parentElement).toHaveTextContent("234,50 г");
  expect(first.getByText("Масса после первичной обработки").parentElement).toHaveTextContent("35,60 г (15,18 %)");
  expect(first.getByText("Масса после тепловой обработки").parentElement).toHaveTextContent("Уменьшение массы 12,56 г (6,31 %)");
  expect(first.getByText("Не добавлялось")).toBeVisible();
  expect(screen.getByText("Без изменений — 0,00 г (0,00 %)")).toBeVisible();
  const direct = within(screen.getByText("Вариант 3 — Варка на пару").closest("section"));
  expect(direct.getByText("Этап отсутствует")).toBeVisible();
  expect(direct.getByText("Масса после тепловой обработки").parentElement).toHaveTextContent("Увеличение массы 23,45 г (10,00 %)");
});

test("starts at the last measured stage and keeps each analysis and calculation separate", async () => {
  const reported = { id: 21, result_mode: "reported", final_dry_matter_pct: "18" };
  getTechnologyRecord.mockResolvedValue({
    ...record, heating: [{ id: 2, processing_name: "Варка", analyses: [reported, { ...reported, id: 22, final_dry_matter_pct: "19" }] }],
    reference_comparisons: [{
      analysis_id: 21, product_name: "Морковь", applied_steps: ["Варка"], reference_pct: "20",
      results: [{ basis: "measured", measured_pct: "18", difference_pp: "-2" }],
      calculation: { water_g: "80", initial_dry_g: "20", final_g: "90", final_dry_g: "18", loss_pct: "10",
        steps: [{ name: "Варка", before_g: "100", after_g: "90", weight_rate: "10", before_dry_g: "20", after_dry_g: "18", loss_g: "2",
          losses: [{ key: "carbs", amount_g: "10", rate: "20", loss_g: "2" }] }] },
    }],
  });
  render(<TechnologyPage />);
  fireEvent.click(screen.getByRole("button", { name: "Внесённые данные" }));
  fireEvent.click(await screen.findByRole("button", { name: /Открыть запись/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Лабораторные данные" }));
  expect(screen.getByText("18 %")).toBeVisible();
  expect(screen.queryByText("Результаты лабораторных измерений")).not.toBeInTheDocument();
  fireEvent.click(screen.getByText("Сравнение со справочником"));
  fireEvent.click(screen.getByText("Варка — потери СВ 2 г"));
  expect(screen.getByText("Углеводы")).toBeVisible();
  fireEvent.change(screen.getByRole("combobox", { name: "Анализ" }), { target: { value: "1" } });
  expect(screen.getByText("19 %")).toBeVisible();
  expect(screen.queryByText("Углеводы")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "До обработки" }));
  expect(screen.getByText("11,13 %")).toBeVisible();
});

test("previews all weighings before save, hides stale results and confirms reset", async () => {
  previewTechnologyRecord.mockResolvedValue({
    analysis: { ...record.analyses[0], repeatability: {
      status: "exceeded", limit_pp: "0.2", pairs: [{ first: 1, second: 2, difference_pp: "2.252", passed: false }],
    } },
    comparison: { reference_pct: 12, product_name: "Морковь", results: [{ basis: "measured", difference_pp: -0.874 }] },
  });
  render(<TechnologyPage />);
  await waitForElementToBeRemoved(() => screen.queryByText("Загрузка справочников…"));
  fireEvent.click(screen.getByLabelText("Добавить лабораторный анализ"));
  fireEvent.click(screen.getByLabelText("Рассчитать по взвешиваниям"));
  fireEvent.click(screen.getByRole("button", { name: /Добавить параллель/ }));
  expect(within(screen.getByRole("row", { name: "Параллель 2" })).getByLabelText(/Тара/)).toHaveFocus();
  for (const row of record.analyses[0].parallels) {
    const scope = within(screen.getByRole("row", { name: "Параллель " + row.parallel_number }));
    fill("Тара m₀, г", row.m0_g, scope);
    fill("Бюкс с навеской до сушки m₁, г", row.m1_g, scope);
    fill("Бюкс с навеской после сушки m₂, г", row.m2_g, scope);
  }
  expect(await screen.findByText("Превышен предел повторяемости")).toBeVisible();
  expect(screen.getByText(/Пары с превышением — 1 и 2/)).toBeVisible();
  expect(screen.getByText("12,00 %")).toBeVisible();
  expect(screen.getByText("-0,87 п. п.")).toBeVisible();
  expect(createTechnologyRecord).not.toHaveBeenCalled();
  fill("Бюкс с навеской после сушки m₂, г", "99", within(screen.getByRole("row", { name: "Параллель 1" })));
  expect(screen.queryByText("12,00 %")).not.toBeInTheDocument();
  expect(screen.getByText(/После сушки масса больше/)).toBeVisible();
  const confirm = jest.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  fireEvent.click(screen.getByText("Очистить форму"));
  expect(screen.getByText(/После сушки масса больше/)).toBeVisible();
  fireEvent.click(screen.getByText("Очистить форму"));
  expect(screen.getByLabelText("Добавить лабораторный анализ")).not.toBeChecked();
  confirm.mockRestore();
});

test("uses the linked batch and just the processing steps before sampling", async () => {
  getTechnologyMatches.mockResolvedValue([{ ...batch, manual: 42, manual_name: "Морковь свежая" }]);
  previewTechnologyRecord.mockImplementation(({ analysis }) => Promise.resolve(analysis
    ? { analysis: { ...analysis, final_dry_matter_pct: 10 }, comparison: { reference_pct: 11, results: [] } }
    : { raw: { reference_pct: 12 } }));
  render(<TechnologyPage />);
  fireEvent.click(screen.getByLabelText("Существующая партия"));
  await screen.findByRole("option", { name: /Морковь/ });
  fill("Партия", "3");
  expect(await screen.findByText("Сухие вещества до обработки — 12,00 %")).toBeVisible();
  fireEvent.click(screen.getByLabelText("Добавить первичную обработку"));
  fireEvent.click(screen.getByLabelText("Добавить тепловую обработку"));
  fill("Масса до обработки, г", "100");
  fill("Масса после первичной обработки, г", "90");
  fill("Масса после тепловой обработки, г", "81");
  expect(screen.getByText(/9,00 г \(10,00 %\)/)).toBeVisible();
  fill("Вид первичной обработки", "7");
  fireEvent.click(screen.getByLabelText("Добавить лабораторный анализ"));
  fireEvent.click(screen.getByLabelText("После первичной обработки"));
  fireEvent.click(screen.getByLabelText("Внести готовый процент"));
  fill("Массовая доля сухих веществ, %", "10");
  expect(await screen.findByText("11,00 %")).toBeVisible();
  expect(previewTechnologyRecord).toHaveBeenLastCalledWith({
    manual: 42, preprocessing: 7, uses_oil: false,
    analysis: { stage: "preprocessed", result_mode: "reported", reported_dry_matter_pct: "10" },
  }, expect.anything());
  fireEvent.click(screen.getByLabelText("После тепловой обработки"));
  expect(screen.queryByText("11,00 %")).not.toBeInTheDocument();
  expect(createTechnologyRecord).not.toHaveBeenCalled();
});

test("shows an empty state when no product has processing data", async () => {
  fetchCatalogExport.mockResolvedValue({ items: [{ id: 1, name: "Картофель", is_complex: 0 }] });
  getReferenceProcessing.mockResolvedValue({ options: { 1: [] }, methods: {} });
  render(<TechnologyPage />);
  fireEvent.click(screen.getByText("Справочные данные"));
  expect(await screen.findByText("Нет продуктов с данными о кулинарной обработке.")).toBeVisible();
});

test("chooses one processing method and shows amounts for the full cooked portion", async () => {
  fetchCatalogExport.mockResolvedValue({ items: [
    { id: 1, name: "Картофель", is_complex: 0, macros: { water_g: 80, protein_g: 5, fats_g: 0, carbs_g: 14 } },
    { id: 2, name: "Морковь", is_complex: 0, macros: { water_g: 88 } },
  ] });
  getReferenceProcessing.mockResolvedValue({
    options: { 1: [{ rule: 4, dry_pct: 19.5 / 90 * 100 }, { rule: 7, dry_pct: 20 / 1.25 }] },
    methods: {
      4: { id: 2, name: "Варка", scope: "product", rates: { weight: 10, protein_g: 10, fats_g: 0 }, invalid: [] },
      7: { id: 3, name: "Мойка", scope: "type", rates: { weight: -25 }, invalid: [] },
    },
  });
  render(<TechnologyPage />);
  fireEvent.click(screen.getByText("Справочные данные"));
  const table = await screen.findByRole("table");
  const open = () => fireEvent.click(screen.getByLabelText("Вид обработки — Картофель"));
  expect(table).not.toHaveTextContent("Морковь");
  open();
  fireEvent.change(screen.getByRole("searchbox", { name: "Поиск обработки" }), { target: { value: "вар" } });
  expect(screen.queryByText("Мойка")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Варка" }));
  expect(table.rows).toHaveLength(5);
  fill("Масса продукта, г — Картофель", "250");
  const cooked = table.rows[3].cells;
  expect(cooked[2]).toHaveTextContent("225");
  expect(cooked[3]).toHaveTextContent("200*");
  expect(cooked[4]).toHaveTextContent("48,75");
  expect(cooked[5]).toHaveTextContent("21,67");
  expect(cooked[6]).toHaveTextContent("11,25");
  expect(cooked[7].textContent).toBe("0");
  expect(cooked[8]).toHaveTextContent("35*");
  expect(table.rows[4].cells[2]).toHaveTextContent("↓ −25−10 %");
  expect(table.rows[4].cells[5]).toHaveTextContent("п. п.");
  expect(table.rows[4].cells[7]).toHaveTextContent("0—");
  expect(screen.getByText("Показано продуктов — 1 из 1")).toBeVisible();
  open();
  fireEvent.click(screen.getByRole("button", { name: "Мойка" }));
  expect(table.rows[3].cells[2]).toHaveTextContent("312,5");
  fireEvent.click(screen.getByText("Ввод данных"));
  fireEvent.click(screen.getByText("Справочные данные"));
  expect((await screen.findByRole("table")).rows[3].cells[2]).toHaveTextContent("312,5");
  open();
  fireEvent.click(screen.getByRole("button", { name: "Без обработки" }));
  expect(screen.getByRole("table").rows).toHaveLength(3);
});

test("filters products independently of group visibility and keeps the view while switching tabs", async () => {
  const vegetables = { id: 1, name: "Овощи" };
  const roots = { id: 10, name: "Корнеплоды" };
  fetchCatalogExport.mockResolvedValue({ items: [
    { id: 1, name: "Свёкла", type: vegetables, subtype: roots, is_complex: 0, macros: { water_g: 86 } },
    { id: 2, name: "Морковь", type: vegetables, subtype: roots, is_complex: 0 },
    { id: 3, name: "Картофель", type: vegetables, subtype: { id: 11, name: "Клубнеплоды" }, is_complex: 0 },
    { id: 4, name: "Молоко", type: { id: 2, name: "Молочные" }, subtype: { id: 20, name: "Молоко" }, is_complex: 0 },
    { id: 5, name: "Яблоко", type: { id: 3, name: "Фрукты" }, is_complex: 0 },
    { id: 6, name: "Тыква", type: vegetables, subtype: { id: 12, name: "Бахчевые" }, is_complex: 0 },
  ] });
  render(<TechnologyPage />);
  fireEvent.click(screen.getByText("Справочные данные"));
  const table = await screen.findByRole("table");
  expect(screen.queryByRole("option", { name: "Фрукты" })).toBeNull();
  const sub = () => screen.getByRole("combobox", { name: "Подгруппа" });
  expect(sub()).toBeDisabled();
  fireEvent.click(screen.getByText("Как читать таблицу"));
  expect(screen.getByText(/Зелёная строка/)).toBeVisible();
  fill("Масса продукта, г — Свёкла", "150");
  fill("Группа", "1");
  expect(within(sub()).queryByText("Бахчевые")).toBeNull();
  expect(within(sub()).queryByText("Молоко")).toBeNull();
  fill("Подгруппа", "10");
  expect(table.tBodies).toHaveLength(2);
  fill("Поиск продукта", " СВЕк ");
  expect(screen.getByText("Показано продуктов — 1 из 4")).toBeVisible();
  fireEvent.click(within(table.tHead).getByRole("button", { name: "Макронутриенты" }));
  expect(table.tHead.rows).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Витамины" }));
  expect(table.tHead.rows).toHaveLength(2);
  expect(table.tHead.rows[1].cells).toHaveLength(5);
  expect(table.tBodies[0].rows[0].cells).toHaveLength(14);
  fireEvent.click(screen.getByText("Ввод данных"));
  fireEvent.click(screen.getByText("Справочные данные"));
  expect(await screen.findByLabelText("Масса продукта, г — Свёкла")).toHaveValue("150");
  expect(sub()).toHaveValue("10");
  expect(screen.getByLabelText("Поиск продукта")).toHaveValue(" СВЕк ");
  expect(screen.getByRole("button", { name: "Витамины" })).toHaveAttribute("aria-expanded", "true");
  fill("Группа", "2");
  expect(sub()).toHaveValue("");
  expect(screen.getByText(/Продукты не найдены/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Сбросить" }));
  expect(screen.getByRole("table").tBodies).toHaveLength(4);
  expect(screen.getByLabelText("Масса продукта, г — Свёкла")).toHaveValue("150");
  expect(screen.getByRole("button", { name: "Витамины" })).toHaveAttribute("aria-expanded", "true");
});
