from decimal import Decimal
from types import SimpleNamespace

from django.test import SimpleTestCase

from .reference_comparison import DRY_LOSS_FIELDS, calculate_reference


def rule(**values):
    return SimpleNamespace(**{**dict.fromkeys(("weight", *DRY_LOSS_FIELDS)), **values})


class ReferenceComparisonTests(SimpleTestCase):
    def setUp(self):
        self.product = SimpleNamespace(name="Морковь", is_complex=False)
        self.preparation = SimpleNamespace(pk=1, name="Мойка и очистка")
        self.heating = SimpleNamespace(pk=2, name="Тепловая обработка")

    def test_washing_subtracts_vitamin_c_when_weight_coefficient_is_empty(self):
        result = calculate_reference(
            self.product, {"water": {Decimal(88)}, "c": {Decimal("0.005")}},
            (self.preparation,), {1: rule(c=30, water=10, energy_value=90)},
        )
        self.assertIsNone(result["reason"])
        self.assertEqual(result["reference_pct"], Decimal("11.9985"))

    def test_intermediate_stage_without_rule_is_skipped_and_all_dry_losses_are_used(self):
        grams = {
            "water": "86", "proteins": "1.4", "fats": "0.2", "carbs": "8.2", "ash": "1.0",
            "na": ".004", "k": ".175", "ca": ".031", "mg": ".014", "p": ".058", "fe": ".0008",
            "beta_carotene": "0", "b1": ".00005", "b2": ".00002", "pp": ".0002", "c": ".01",
        }
        heating_rule = rule(
            weight=35, water=43, proteins=2, fats=10, carbs=3, dietary_fiber=0, organic_acids=0, ash=3,
            na=6, k=3, ca=2, mg=3, p=2, fe=2, beta_carotene=10, b1=30, b2=25, pp=25, c=50, energy_value=9,
        )
        result = calculate_reference(
            self.product, {key: {Decimal(value)} for key, value in grams.items()},
            (self.preparation, self.heating), {1: None, 2: heating_rule},
        )
        self.assertIsNone(result["reason"])
        self.assertEqual(result["reference_pct"].quantize(Decimal("0.01")), Decimal("21.02"))
        self.assertEqual((result["reference_pct"] * Decimal(".65")).quantize(Decimal(".000001")), Decimal("13.663224"))
        self.assertEqual(result["skipped_steps"], [self.preparation.name])
        self.assertEqual(result["applied_steps"], [self.heating.name])

    def test_later_losses_apply_to_the_amount_left_from_the_first_stage(self):
        result = calculate_reference(
            self.product, {"water": {Decimal(88)}, "carbs": {Decimal(8)}},
            (self.preparation, self.heating), {1: rule(weight=20, carbs=50), 2: rule(weight=25, carbs=50)},
        )
        self.assertEqual(result["reference_pct"], Decimal(10))

    def test_explanation_matches_successive_losses_and_reference_mass(self):
        from .serializers import ReferenceComparisonSerializer
        from .reference_comparison import compare_analysis
        result = calculate_reference(
            self.product, {"water": {Decimal(80)}, "carbs": {Decimal(10)}},
            (self.preparation, self.heating), {1: rule(weight=20, carbs=50), 2: rule(weight=25, carbs=50)},
            explain=True,
        )
        result.update(sample_weight_g=Decimal(60), reference_sample_dry_matter_g=Decimal("12.5"))
        analysis = SimpleNamespace(pk=4, final_dry_matter_pct=Decimal(21))
        data = ReferenceComparisonSerializer(compare_analysis(analysis, False, result)).data
        calc = data["calculation"]
        self.assertEqual(Decimal(calc["steps"][1]["losses"][0]["amount_g"]), 5)
        self.assertEqual(Decimal(calc["final_g"]), 60)
        self.assertEqual(Decimal(calc["final_dry_g"]), Decimal("12.5"))
        self.assertEqual(Decimal(calc["loss_pct"]), Decimal("37.5"))
        self.assertEqual(round(Decimal(data["reference_pct"]), 2), Decimal("20.83"))

    def test_final_stage_without_a_reference_rule_cannot_be_compared(self):
        result = calculate_reference(self.product, {"water": {Decimal(88)}}, (self.preparation,), {1: None})
        self.assertIsNone(result["reference_pct"])
        self.assertIn("нет справочного правила", result["reason"])


class LossEconomicsTests(SimpleTestCase):
    def metrics(self, *inputs):
        from .economics import loss_metrics
        rows, gain = loss_metrics(*map(Decimal, inputs))
        self.assertTrue(all(row["formula"] and row["substitution"] for row in rows))
        return {row["label"]: Decimal(row["value"]) if row["value"] is not None else None for row in rows}, gain

    def test_batch_five_counts_raw_purchase_and_heat_stage_loss(self):
        rows, gain = self.metrics("674.65", "581.43", "524", "17.697159706214", "18.479091516366", "30")
        self.assertFalse(gain)
        self.assertEqual(round(rows["Потери сухих веществ"], 2), Decimal("6.07"))
        self.assertEqual(round(rows["Стоимостной эквивалент потерь"], 2), Decimal("1.19"))
        self.assertEqual(rows["Стоимость сырья для порции"], Decimal("20.2395"))

    def test_gain_preserves_signed_cost(self):
        rows, gain = self.metrics("234.5", "198.9", "186.34", "13.41793842", "14.44845609", "150")
        self.assertTrue(gain)
        self.assertEqual(round(rows["Стоимостной эквивалент разности"], 2), Decimal("-0.31"))

    def test_zero_dry_mass(self):
        rows, _ = self.metrics("100", "80", "0", "0", "0", "30")
        self.assertIsNone(rows["Сохранность сухих веществ"])
        self.assertIsNone(rows["Сырьевые затраты на килограмм готового продукта"])


class RepeatabilityTests(SimpleTestCase):
    def check(self, *values):
        from .serializers import AnalysisSerializer

        percents = list(map(Decimal, values))
        analysis = SimpleNamespace(
            parallel_count=len(percents),
            min_dry_matter_pct=min(percents),
            max_dry_matter_pct=max(percents),
            final_dry_matter_pct=sum(percents) / len(percents),
            ordered_parallels=[
                SimpleNamespace(parallel_number=index, dry_matter_pct=percent)
                for index, percent in enumerate(percents, start=1)
            ],
        )
        return AnalysisSerializer().get_repeatability(analysis)

    def test_nonadjacent_pair_can_exceed_limit(self):
        check = self.check("14.0", "14.2", "14.4")
        self.assertEqual(check["status"], "exceeded")
        self.assertEqual(
            {(p["first"], p["second"]): p["passed"] for p in check["pairs"]},
            {(1, 2): True, (1, 3): False, (2, 3): True},
        )
        self.assertNotIn("accepted_mean_pct", check)

    def test_accepted_pair_uses_protocol_rounding(self):
        check = self.check("14.1", "14.2")
        self.assertEqual(check["status"], "passed")
        self.assertEqual(check["accepted_mean_pct"], "14.2")
        self.assertEqual(self.check("14.1")["status"], "unavailable")


class ReferenceLossTests(SimpleTestCase):
    def make_rule(self, **rates):
        from catalog.utils.maps import RULE_FIELD_MAP
        return SimpleNamespace(
            pk=7, processing_id=5, processing=SimpleNamespace(pk=5, name="Жарка"),
            product=SimpleNamespace(pk=1, name="Картофель", subtype=None, is_complex=False),
            product_type_id=None, product_subtype_id=None,
            **{**dict.fromkeys(("weight", *RULE_FIELD_MAP.values())), **rates},
        )

    def test_loss_uses_dry_mass_even_when_concentration_increases(self):
        from .reference_losses import reference_row
        composition = {1: {"water": {Decimal(80)}, "carbs": {Decimal(10)}}}
        row = reference_row(self.make_rule(weight=40, carbs=20, fats=0), composition)
        self.assertEqual(row["dry_loss"], 10)
        self.assertEqual(row["fats"], 0)
        self.assertIsNone(row["proteins"])

    def test_group_rules_and_missing_rates_have_no_calculated_loss(self):
        from .reference_losses import reference_row
        entry = self.make_rule(weight=10)
        self.assertIsNone(reference_row(entry, {1: {"water": {Decimal(80)}}})["dry_loss"])
        entry.product = None
        entry.product_type_id = SimpleNamespace(name="Овощи")
        row = reference_row(entry, {})
        self.assertEqual(row["name"], "Овощи")
        self.assertEqual(row["scope"], "group")
        self.assertIsNone(row["dry_loss"])
        self.assertTrue(row["dry_loss_reason"])
