"""Read-only preview for incomplete technology records."""
from decimal import Decimal, ROUND_HALF_UP
from types import SimpleNamespace

from rest_framework import serializers

from catalog.models import FoodProducts
from .models import ProcessingType
from .reference_comparison import calculate_reference, compare_analysis, reference_composition
from .serializers import AnalysisInput, OIL_FREE_MASSES, OIL_FREE_PERCENT, check_repeatability


class PreviewInput(serializers.Serializer):
    manual = serializers.PrimaryKeyRelatedField(
        queryset=FoodProducts.objects.select_related("subtype__product_type"), allow_null=True, default=None,
    )
    analysis = AnalysisInput(required=False)
    preprocessing = serializers.PrimaryKeyRelatedField(queryset=ProcessingType.objects.all(), required=False)
    heating = serializers.PrimaryKeyRelatedField(queryset=ProcessingType.objects.all(), required=False)
    uses_oil = serializers.BooleanField(default=False)


def fraction(m0, m1, m2):
    return (m2 - m0) * 100 / (m1 - m0)


def preview_analysis(data):
    rows = []
    corrected = []
    for index, row in enumerate(data.get("parallels", []), 1):
        # Match the numeric(15,12) generated column before comparing with the limit.
        percent = fraction(row["m0_g"], row["m1_g"], row["m2_g"]).quantize(
            Decimal("1e-12"), rounding=ROUND_HALF_UP,
        )
        rows.append(SimpleNamespace(parallel_number=row.get("parallel_number", index), dry_matter_pct=percent))
        if row.get(OIL_FREE_MASSES[0]) is not None:
            corrected.append(fraction(*(row[key] for key in OIL_FREE_MASSES)))
        elif row.get(OIL_FREE_PERCENT) is not None:
            corrected.append(row[OIL_FREE_PERCENT])

    values = [row.dry_matter_pct for row in rows]
    reported = data.get(OIL_FREE_PERCENT)
    result = {
        "result_mode": data["result_mode"],
        "parallel_count": len(rows),
        "final_dry_matter_pct": sum(values) / len(rows) if values else data["reported_dry_matter_pct"],
        "oil_free_pct_count": len(corrected),
        OIL_FREE_PERCENT: reported,
        "final_dry_matter_without_oil_pct": reported if reported is not None else (
            sum(corrected) / len(corrected) if corrected else None
        ),
    }
    result["repeatability"] = check_repeatability(SimpleNamespace(
        **result, ordered_parallels=rows, min_dry_matter_pct=min(values, default=None),
        max_dry_matter_pct=max(values, default=None),
    ))
    return result


def build_preview(manual=None, analysis=None, preprocessing=None, heating=None, uses_oil=False):
    composition = reference_composition(manual) if manual and not manual.is_complex else {}
    if analysis is None:
        subtype = manual.subtype if manual else None
        return {
            "group": subtype.product_type.name if subtype and subtype.product_type else None,
            "subgroup": subtype.name if subtype else None,
            "raw": calculate_reference(manual, composition, [], {}),
        }

    stage = analysis["stage"]
    result = preview_analysis(analysis)
    steps = []
    if stage != "raw" and preprocessing:
        steps.append(preprocessing)
    if stage == "processed" and heating:
        steps.append(heating)
    if (stage == "preprocessed" and not preprocessing) or (stage == "processed" and not heating):
        return {"analysis": result, "comparison": None}
    reference = calculate_reference(manual, composition, steps, {})
    comparison = compare_analysis(SimpleNamespace(pk=None, **result), uses_oil and stage == "processed", reference)
    return {"analysis": result, "comparison": comparison}
