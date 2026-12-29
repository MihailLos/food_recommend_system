from math import isfinite

from catalog.models import CulinaryProcessingRule, FoodProducts
from catalog.utils.maps import FRONT_KEY_MAP, RULE_FIELD_MAP
from catalog.services.processing_calc import LOSS_FIELD_BY_NUTRIENT

from .reference_comparison import DRY_LOSS_FIELDS, calculate_reference, reference_compositions


def reference_row(rule, compositions):
    product = rule.product
    subtype = product.subtype if product else rule.product_subtype_id
    group = subtype.product_type if subtype else rule.product_type_id
    subject = product or subtype or group
    fields = ("weight", *RULE_FIELD_MAP.values())
    losses = {key: value if value is not None and isfinite(value) else None
              for key in fields for value in [getattr(rule, key)]}
    dry_loss = None
    if not product:
        reason = "Для расчёта нужен состав конкретного продукта."
    elif not any(losses[key] is not None for key in DRY_LOSS_FIELDS):
        reason = "Нет коэффициентов потерь пищевых веществ."
    else:
        # Use the exact row even when several rules exist for the same product.
        result = calculate_reference(product, compositions[product.pk], [rule.processing],
                                     {rule.processing_id: rule})
        dry_loss = result.get("dry_loss_pct")
        reason = result["reason"] or ("Исходная масса сухих веществ равна нулю." if dry_loss is None else None)
    return {
        "id": rule.pk, "name": subject.name.strip() if subject else "—",
        "scope": "product" if product else "subgroup" if subtype else "group",
        "group": group.name if group else None, "subgroup": subtype.name if subtype else None,
        "processing": rule.processing.name, "dry_loss_reason": reason,
        "dry_loss": float(dry_loss) if dry_loss is not None else None, **losses,
    }


def reference_losses():
    rules = list(CulinaryProcessingRule.objects.select_related(
        "product__subtype__product_type", "processing", "product_type_id", "product_subtype_id__product_type",
    ).order_by("pk"))
    compositions = reference_compositions({r.product_id for r in rules if r.product_id is not None})
    return [reference_row(rule, compositions) for rule in rules]


def processing_index(rules):
    """Match pick_processing_rule priority and its lowest-PK tie-break."""
    index = {"product": {}, "subtype": {}, "type": {}}
    for rule in rules:
        for scope, target in (("product", rule.product_id), ("subtype", rule.product_subtype_id_id),
                              ("type", rule.product_type_id_id)):
            if target is not None:
                index[scope].setdefault(target, {}).setdefault(rule.processing_id, rule)
                break
    return index


def processing_catalog(products, rules, compositions):
    index = processing_index(rules)
    options, methods = {}, {}
    for product in products:
        available = {}
        if product.subtype_id:
            available.update(index["type"].get(product.subtype.product_type_id, {}))
            available.update(index["subtype"].get(product.subtype_id, {}))
        available.update(index["product"].get(product.pk, {}))
        if not available:
            continue
        options[product.pk] = rows = []
        for method, rule in available.items():
            if rule.pk not in methods:
                rates = {"weight": rule.weight}
                rates.update({FRONT_KEY_MAP[field]: getattr(rule, key)
                              for field, key in LOSS_FIELD_BY_NUTRIENT.items()})
                methods[rule.pk] = {
                    "id": method, "name": rule.processing.name,
                    "scope": "product" if rule.product_id is not None else (
                        "subtype" if rule.product_subtype_id_id is not None else "type"
                    ),
                    "rates": {key: value for key, value in rates.items() if value is not None and isfinite(value)},
                    "invalid": [key for key, value in rates.items() if value is not None and (
                        not isfinite(value) or value > 100
                    )],
                }
            result = calculate_reference(product, compositions[product.pk], [rule.processing], available)
            rows.append({"rule": rule.pk, "dry_pct": result["reference_pct"], "reason": result["reason"]})
    return {"methods": methods, "options": options}


def reference_processing():
    products = list(FoodProducts.objects.filter(is_complex=0).select_related("subtype"))
    rules = CulinaryProcessingRule.objects.select_related("processing").order_by("pk")
    return processing_catalog(products, rules, reference_compositions([p.pk for p in products]))
