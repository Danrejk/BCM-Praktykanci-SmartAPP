"""Shared frozen Pydantic data contracts for SmartApp: Gdańsk na dziś.

IMPORTANT ANTI-HALLUCINATION RULE (task-desc.md):
Never populate missing prices, end times, or accessibility fields with guessed values.
Keep unknown fields as `None` (`null` in JSON -> rendered as "brak danych" in UI and voice).
Every `Event` MUST originate from a real scraped source and carry a valid `source_url`.
"""

from typing import Literal

from pydantic import BaseModel, Field

UserMode = Literal["standard", "senior", "family", "en_ua"]
TransportMode = Literal["transit", "walk", "bike", "car"]
PlaceKind = Literal["park", "cafe", "museum"]
DistancePreference = Literal["closer", "any", "farther"]
RainPlanUnavailableReason = Literal["already_indoor", "no_indoor_alternatives"]


class AccessibilityInfo(BaseModel):
    step_free: bool | None = None          # Brak schodów / podjazd
    elevator: bool | None = None           # Winda
    accessible_toilet: bool | None = None  # Toaleta dla OzN
    induction_loop: bool | None = None     # Pętla indukcyjna
    notes: str | None = None


class Event(BaseModel):
    id: str
    title: str
    description: str | None = None
    category: str                          # np. "muzyka", "sport", "kultura", "rodzina", "warsztaty"
    start_time: str                        # ISO-8601, np. "2026-12-01T14:00:00"
    end_time: str | None = None            # None jeśli źródło nie podaje -> "brak danych"
    estimated_duration_min: int = 90       # Tylko wewnętrznie dla schedulera C1 (nie pokazywać jako oficjalny koniec!)
    price_pln: float | None = None         # 0.0 = bezpłatne, None = "brak danych"
    is_free: bool | None = None
    venue_name: str
    address: str | None = None
    district: str | None = None            # np. "Wrzeszcz", "Zaspa", "Orunia"
    lat: float
    lng: float
    is_indoor: bool | None = None          # Kluczowe dla C4 (Plan B na deszcz)
    accessibility: AccessibilityInfo = Field(default_factory=AccessibilityInfo)
    source_name: str                       # np. "Gdański Archipelag Kultury"
    source_url: str                        # WYMAGANE przez regulamin
    image_url: str | None = None           # Bezpośredni URL zdjęcia ze źródła (None -> fallback kategorii w UI)
    distance_km: float | None = None       # Opcjonalnie wyliczane względem punktu startu (B3)


class EventSearchRequest(BaseModel):
    query: str | None = None
    district: str | None = None
    age: int | None = None
    with_children: bool = False
    origin_lat: float | None = None
    origin_lng: float | None = None
    date: str | None = None                # YYYY-MM-DD (domyślnie dzisiaj)
    start_time: str | None = None          # HH:MM
    end_time: str | None = None            # HH:MM
    max_budget: float | None = None
    free_only: bool = False
    indoor_only: bool = False
    accessibility_needed: bool = False
    category: str | None = None
    user_mode: UserMode = "standard"
    limit: int = Field(default=10, ge=1, le=50)


class EventSearchResponse(BaseModel):
    events: list[Event]
    origin_district: str | None = None
    voice_summary: str


class PlanGenerateRequest(BaseModel):
    origin_district: str                   # Dzielnica, przystanek lub miejsce startu w Gdańsku
    age: int | None = None
    with_children: bool = False
    origin_lat: float | None = None
    origin_lng: float | None = None
    date: str | None = None                # YYYY-MM-DD (domyślnie dzisiaj)
    start_time: str = "12:00"              # HH:MM
    end_time: str = "20:00"                # HH:MM
    max_budget: float | None = None
    interests: str | None = None
    user_mode: UserMode = "standard"
    transport_mode: TransportMode | None = None
    has_transit_pass: bool = False
    transit_discount_pct: int = Field(default=0, ge=0, le=100)
    avoid_transfers: bool = False
    accessibility_needed: bool = False
    indoor_only: bool = False
    distance_preference: DistancePreference = "any"
    max_distance_km: float | None = None


class PlanModifiers(BaseModel):
    """Structured filter adjustments extracted from text instructions or voice tools."""

    date: str | None = None
    different_plan: bool = False
    place_query: str | None = None
    closer: bool = False
    farther: bool = False
    cheaper: bool = False
    max_budget: float | None = None
    max_distance_km: float | None = None
    start_time: str | None = None
    end_time: str | None = None
    indoor_only: bool | None = None
    avoid_transfers: bool | None = None
    accessibility_needed: bool | None = None
    transport_mode: TransportMode | None = None
    has_transit_pass: bool | None = None
    transit_discount_pct: int | None = Field(default=None, ge=0, le=100)
    place_query: str | None = None
    exclude_categories: list[str] = Field(default_factory=list)
    include_categories: list[str] = Field(default_factory=list)


class PlanModifyRequest(BaseModel):
    plan_id: str
    origin_district: str | None = None
    preview: bool = False
    date: str | None = None
    different_plan: bool = False
    closer: bool | None = None
    farther: bool | None = None
    cheaper: bool | None = None
    max_budget: float | None = None
    max_distance_km: float | None = None
    start_time: str | None = None
    end_time: str | None = None
    indoor_only: bool | None = None
    avoid_transfers: bool | None = None
    accessibility_needed: bool | None = None
    transport_mode: TransportMode | None = None
    has_transit_pass: bool | None = None
    transit_discount_pct: int | None = Field(default=None, ge=0, le=100)
    remove_item_order: int | None = None
    target_variant: Literal["A", "B"] | None = None
    exclude_event_ids: list[str] = Field(default_factory=list)
    instruction: str | None = None         # Polecenie tekstowe z UI (np. "coś bliżej i bez wieczoru")
    user_utterance: str | None = None        # Oryginalna wypowiedź przy poleceniu głosowym


class PlaceAddition(BaseModel):
    kind: PlaceKind
    after_event_id: str
    max_distance_km: float | None = None


class ExhibitionEdit(BaseModel):
    reference_event_id: str
    replace: bool = False
    max_distance_km: float | None = None
    max_budget: float | None = None
    not_before: str | None = None
    finish_by: str | None = None


class RouteSegment(BaseModel):
    mode: Literal["walk", "tram", "bus", "bike", "car"]
    line_number: str | None = None
    from_label: str | None = None
    to_label: str | None = None
    duration_min: int = 0
    distance_km: float = 0.0
    coordinates: list[tuple[float, float]] = Field(default_factory=list)


class TransitLeg(BaseModel):
    mode: Literal["walk", "transit", "bike", "car"]
    duration_min: int
    distance_km: float
    from_stop: str | None = None           # Prawdziwa nazwa z ZTM Gdańsk stopsingdansk.json
    to_stop: str | None = None
    stop_type: str | None = None           # np. "TRAM", "BUS", "BUS_TRAM"
    line_label: str | None = None          # np. "Tramwaj 6", "Tramwaj 6 -> Autobus 154"
    departure_time: str | None = None      # HH:MM wyjścia z poprzedniego miejsca/domu
    parking_buffer_min: int = 0
    segments: list[RouteSegment] = Field(default_factory=list)
    route_url: str                         # Deep-link do Google Maps Transit / Walking


class ReturnLeg(TransitLeg):
    departure_time: str                    # HH:MM after the last visit
    arrival_time: str                      # estimated HH:MM at the starting point


class PlanItem(BaseModel):
    place_kind: PlaceKind | None = None
    place_opening_hours: str | None = None
    order: int
    scheduled_start: str                   # HH:MM
    scheduled_end_est: str                 # HH:MM (szacowane okno w planie, jeśli event.end_time == None)
    event: Event
    transit_from_prev: TransitLeg | None = None
    break_before_min: int = 0
    backup_indoor_event: Event | None = None  # Zamiennik pod dachem / Plan B (C4)
    backup_return_leg: ReturnLeg | None = None
    is_filler: bool = False
    match_reason: str | None = None


class WeatherSummary(BaseModel):
    will_rain: bool
    temp_c: float | None = None
    max_precip_prob_pct: int | None = None
    rain_hours: list[str] = Field(default_factory=list)
    description: str


class DayPlanResponse(BaseModel):
    modification_applied: bool | None = None
    plan_id: str
    origin_district: str
    origin_lat: float
    origin_lng: float
    date: str
    start_time: str
    end_time: str
    transport_mode: TransportMode = "transit"
    transport_cost_pln: float = 0.0
    transport_advisory: str | None = None
    suggested_mode: TransportMode | None = None
    max_budget: float | None = None
    total_cost_pln: float | None           # None, jeśli którekolwiek wydarzenie ma price_pln == None
    known_cost_sum_pln: float = 0.0        # Suma znanych cen
    has_unknown_prices: bool = False
    weather: WeatherSummary
    items: list[PlanItem]
    return_leg: ReturnLeg | None = None
    rain_plan: "DayPlanResponse | None" = None
    rain_plan_unavailable_reason: RainPlanUnavailableReason | None = None
    voice_summary: str                     # Krótkie podsumowanie bez halucynacji dla ElevenLabs
    modification_applied: bool = True


DayPlanResponse.model_rebuild()


class ConversationTokenResponse(BaseModel):
    token: str
    agent_id: str
    voices: dict[str, str] = Field(default_factory=dict)
