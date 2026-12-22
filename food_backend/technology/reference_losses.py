from math import isfinite

from catalog.models import CulinaryProcessingRule
from catalog.utils.maps import RULE_FIELD_MAP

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
