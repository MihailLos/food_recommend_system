import React from "react";
import { ALL_COLUMNS } from "../../config/column";

const groups = {
  "Макронутриенты": ["protein_g", "fats_g", "carbs_g", "fiber_g", "energy_kcal"],
  "Минеральные вещества": ["ash_g", "na_mg", "k_mg", "ca_mg", "mg_mg", "p_mg", "fe_mg"],
  "Витамины": ["beta_carotene_mg", "b1_mg", "b2_mg", "pp_mg", "c_mg"],
  "Прочие вещества": ["organic_acids_g"],
};
const columns = Object.fromEntries(ALL_COLUMNS.map(col => [col.key, col]));
export const nutrientKeys = Object.values(groups).flat();

export function ReferenceHead({ visible, toggle }) {
  const keys = Object.keys(groups).filter(name => visible.includes(name)).flatMap(name => groups[name]);
  const span = keys.length ? 2 : 1;
  return <thead>
    <tr>
      <th scope="col" rowSpan={span}>Продукт</th>
      <th scope="col" rowSpan={span}>Вид обработки</th>
      <th scope="col" rowSpan={span}>Масса, г</th>
      <th scope="col" rowSpan={span}>Вода, г</th>
      <th scope="col" rowSpan={span} className="reference-dry">Масса СВ, г</th>
      <th scope="col" rowSpan={span} className="reference-dry" title="Массовая доля сухих веществ">МД СВ, %</th>
      {Object.entries(groups).map(([name, fields]) => {
        const open = visible.includes(name);
        return <th key={name} scope={open ? "colgroup" : "col"} className="reference-group"
          colSpan={open ? fields.length : 1} rowSpan={open ? 1 : span}>
          <button type="button" aria-expanded={open} onClick={() => toggle(name)}>
            <span aria-hidden="true">{open ? "▾ " : "▸ "}</span>{name}
          </button>
        </th>;
      })}
    </tr>
    {keys.length > 0 && <tr>{keys.map(key =>
      <th key={key} scope="col" title={columns[key].tooltip}>{columns[key].shortLabel ?? columns[key].label}</th>
    )}</tr>}
  </thead>;
}

// Keep one empty cell beneath each collapsed group in all three product rows.
export function NutrientCells({ visible, children }) {
  return Object.entries(groups).flatMap(([name, fields]) => visible.includes(name)
    ? fields.map(children)
    : <td key={name} className="reference-collapsed" aria-hidden="true" />);
}

export function ReferenceGuide() {
  return <details className="reference-guide">
    <summary>Как читать таблицу</summary>
    <div>
      <p>Укажите массу исходного продукта и выберите обработку. Значения рассчитаны на всю порцию. Нажмите на заголовок группы веществ, чтобы раскрыть или скрыть её столбцы.</p>
      <p><strong>Зелёная строка</strong> показывает состав готового продукта. Нажмите на значение, чтобы посмотреть расчёт.</p>
      <p><strong>Серая строка</strong> показывает изменение относительно исходного продукта. Сверху указана разница в единицах столбца, снизу — в процентах. Для массовой доли сухих веществ (СВ) верхнее значение дано в процентных пунктах.</p>
      <p><strong>*</strong> Если коэффициент потерь отсутствует, расчёт сохраняет исходное количество вещества. Звёздочка отмечает и зависимые от него результаты. Прочерк означает, что значение не определено.</p>
    </div>
  </details>;
}
