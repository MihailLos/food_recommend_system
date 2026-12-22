from django.db.models import Avg, F
from rest_framework.exceptions import ValidationError

from .models import ExperimentData


def number(value):
    text = format(value, ".8f").rstrip("0").rstrip(".")
    return text.replace(".", ",")


def loss_metrics(raw, before, after, before_pct, after_pct, price):
    """Masses in grams; price in RUB/kg. Keep Decimal precision through every step."""
    initial = before * before_pct / 100
    final = after * after_pct / 100
    loss = initial - final
    cost = raw * price / 1000
    retained = final / initial if initial else None
    rows = []

    def add(key, label, unit, value, formula, substitution):
        rows.append(dict(key=key, label=label, unit=unit, value=str(value) if value is not None else None,
                         formula=formula, substitution=substitution))

    a, b, c, w, v, p = map(number, (raw, before, after, before_pct, after_pct, price))
    # Extra digits in intermediate masses make the substitution reproducible.
    m, n, k = map(number, (initial, final, cost))
    add("change", "Изменение массы сухих веществ" if loss < 0 else "Потери сухих веществ", "г",
        abs(loss), "M₁ − M₀" if loss < 0 else "M₀ − M₁",
        f"{n} − {m}" if loss < 0 else f"{m} − {n}")
    cost_label = "Стоимостной эквивалент разности" if loss < 0 else "Стоимостной эквивалент потерь"
    add("equivalent", cost_label, "₽", cost * loss / initial if initial else None,
        "C × (M₀ − M₁) / M₀", f"{k} × ({m} − {n}) / {m}")
    add("unit_cost", "Сырьевые затраты на килограмм готового продукта", "₽/кг", 1000 * cost / after if after else None,
        "1000 × C / m₁", f"1000 × {k} / {c}")
    add("initial", "Сухие вещества перед нагревом", "г", initial, "M₀ = m₀ × w₀ / 100", f"{b} × {w} / 100")
    add("final", "Сухие вещества после нагрева", "г", final, "M₁ = m₁ × w₁ / 100", f"{c} × {v} / 100")
    add("retained", "Сохранность сухих веществ", "%", 100 * retained if initial else None,
        "100 × M₁ / M₀", f"100 × {n} / {m}")
    add("share", "Изменение относительно исходной массы" if loss < 0 else "Доля потерь", "%",
        100 * abs(loss) / initial if initial else None, "100 × |M₀ − M₁| / M₀", f"100 × |{m} − {n}| / {m}")
    add("cost", "Стоимость сырья для порции", "₽", cost, "C = mсыр × Ц / 1000", f"{a} × {p} / 1000")
    for key, title, symbol, mass in (("per_g_before", "до", "M₀", initial), ("per_g_after", "после", "M₁", final)):
        add(key, f"Стоимость грамма сухих веществ {title} нагрева", "₽/г", cost / mass if mass else None,
            f"C / {symbol}", f"{k} / {number(mass)}")
    add("factor", "Коэффициент удорожания", "раза", initial / final if initial and final else None,
        "M₀ / M₁", f"{m} / {n}")
    return rows, loss < 0


def pick(options, selected):
    if selected is not None and selected not in options:
        raise ValidationError("Выбранный опыт больше не подходит для расчёта.")
    if selected is not None:
        return selected
    if len(options) == 1:
        return next(iter(options))
    return None


def build_economics(record, selection, price):
    heats = {h.pk: (p, h) for p in record.preprocessing for h in p.heating}
    data = dict(price=str(price) if price is not None else None, metrics=[], ready=False,
                heats=[dict(id=h.pk, name=f"{h.cpt.name} — №{h.pk}") for p, h in heats.values()])
    if not heats:
        data["message"] = "Нужны первичная и последующая тепловая обработка одной порции."
        return data
    heat_id = pick(heats, selection.get("heat"))
    data["heat"] = heat_id
    if heat_id is None:
        return data
    prep, heat = heats[heat_id]
    if heat.uses_oil:
        data["message"] = "При добавлении масла его сухой остаток входит в массу готовой порции. Расчёт недоступен."
        return data
    baseline = ExperimentData.objects.filter(
        preprocessed_product__unprocessed_product__analyzed_product_id=record.analyzed_product_id,
        preprocessed_product__cpt_id=prep.cpt_id, preprocessed_product__is_cut=prep.is_cut,
    ).annotate(pct=Avg("parallels__dry_matter_pct", default=F("reported_dry_matter_pct"))).order_by("id")
    starts = {a.pk: a.pct for a in baseline if a.pct is not None}
    ends = {a.pk: a.final_dry_matter_pct for a in heat.analyses if a.final_dry_matter_pct is not None}
    data.update(before_options=list(starts), after_options=list(ends),
                analysis_pct={pk: str(pct) for pk, pct in {**starts, **ends}.items()})
    if not starts or not ends:
        data["message"] = ("Нужен анализ после первичной обработки этой партии." if not starts else
                           "Нужен анализ этой порции после нагрева.")
        return data
    before = pick(starts, selection.get("before"))
    after = pick(ends, selection.get("after"))
    data.update(before=before, after=after)
    if before is None or after is None:
        return data
    data.update(ready=True, inputs=dict(raw=str(record.weight_g), before=str(prep.weight_g),
                after=str(heat.weight_g), before_pct=str(starts[before]), after_pct=str(ends[after])))
    if price is not None:
        data["metrics"], data["gain"] = loss_metrics(record.weight_g, prep.weight_g, heat.weight_g,
                                                    starts[before], ends[after], price)
    return data
