from django.urls import path

from .views import (
    PreviewView, ReferenceLossesView, ReferenceProcessingView,
    RecordEconomicsView, BatchListView, CatalogMatchView, JournalFiltersView, OptionsView, ProcessingTypeCreateView, RecordDetailView, RecordListView,
)


urlpatterns = [
    path("preview/", PreviewView.as_view(), name="technology-preview"),
    path("reference-processing/", ReferenceProcessingView.as_view(), name="technology-reference-processing"),
    path("reference-losses/", ReferenceLossesView.as_view(), name="technology-reference-losses"),
    path("records/", RecordListView.as_view(), name="technology-records"),
    path("records/<int:pk>/", RecordDetailView.as_view(), name="technology-record-detail"),
    path("records/<int:pk>/economics/", RecordEconomicsView.as_view(), name="technology-record-economics"),
    path("record-filters/", JournalFiltersView.as_view(), name="technology-record-filters"),
    path("batches/", BatchListView.as_view(), name="technology-batches"),
    path("options/", OptionsView.as_view(), name="technology-options"),
    path("processing-types/", ProcessingTypeCreateView.as_view(), name="technology-processing-types"),
    path("catalog-products/", CatalogMatchView.as_view(), name="technology-catalog-products"),
]
