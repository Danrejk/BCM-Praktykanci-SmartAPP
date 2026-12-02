/**
 * Shared TypeScript API contracts mirroring `backend/app/schemas.py` 1:1.
 *
 * IMPORTANT: Fields marked `| null` represent missing source information and
 * MUST be displayed as `"brak danych"` in the UI (never guessed or defaulted to 0).
 */

export type UserMode = "standard" | "senior" | "family" | "en_ua";
export type TransportMode = "transit" | "walk" | "bike" | "car";
export type DistancePreference = "closer" | "any" | "farther";

export interface AccessibilityInfo {
  step_free: boolean | null;
  elevator: boolean | null;
  accessible_toilet: boolean | null;
  induction_loop: boolean | null;
  notes: string | null;
}

export interface Event {
  id: string;
  title: string;
  description: string | null;
  category: string;
  start_time: string;
  end_time: string | null;
  estimated_duration_min: number;
  price_pln: number | null;
  is_free: boolean | null;
  venue_name: string;
  address: string | null;
  district: string | null;
  lat: number;
  lng: number;
  is_indoor: boolean | null;
  accessibility: AccessibilityInfo;
  source_name: string;
  source_url: string;
  image_url?: string | null;
  distance_km: number | null;
}

export interface EventSearchRequest {
  query?: string | null;
  district?: string | null;
  age?: number | null;
  with_children?: boolean;
  origin_lat?: number | null;
  origin_lng?: number | null;
  date?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  max_budget?: number | null;
  free_only?: boolean;
  indoor_only?: boolean;
  accessibility_needed?: boolean;
  category?: string | null;
  user_mode?: UserMode;
  limit?: number;
}

export interface EventSearchResponse {
  events: Event[];
  origin_district: string | null;
  voice_summary: string;
}

export interface PlanGenerateRequest {
  origin_district: string;
  age?: number | null;
  with_children?: boolean;
  origin_lat?: number | null;
  origin_lng?: number | null;
  date?: string | null;
  start_time?: string;
  end_time?: string;
  max_budget?: number | null;
  interests?: string | null;
  user_mode?: UserMode;
  transport_mode?: TransportMode | null;
  has_transit_pass?: boolean;
  transit_discount_pct?: number;
  avoid_transfers?: boolean;
  accessibility_needed?: boolean;
  indoor_only?: boolean;
  distance_preference?: DistancePreference;
  max_distance_km?: number | null;
}

export interface PlanModifyRequest {
  plan_id: string;
  date?: string | null;
  different_plan?: boolean;
  closer?: boolean | null;
  farther?: boolean | null;
  cheaper?: boolean | null;
  max_budget?: number | null;
  max_distance_km?: number | null;
  start_time?: string | null;
  end_time?: string | null;
  indoor_only?: boolean | null;
  avoid_transfers?: boolean | null;
  accessibility_needed?: boolean | null;
  transport_mode?: TransportMode | null;
  has_transit_pass?: boolean | null;
  transit_discount_pct?: number | null;
  remove_item_order?: number | null;
  target_variant?: "A" | "B" | null;
  exclude_event_ids?: string[];
  instruction?: string | null;
}

export type PlanModifiers = Pick<
  PlanModifyRequest,
  "date" | "different_plan" | "max_budget" | "max_distance_km" | "start_time"
  | "end_time" | "indoor_only" | "avoid_transfers" | "accessibility_needed"
  | "transport_mode"
> & {
  closer?: boolean;
  cheaper?: boolean;
  exclude_categories?: string[];
  include_categories?: string[];
};

export interface RouteSegment {
  mode: "walk" | "tram" | "bus" | "bike" | "car";
  line_number?: string | null;
  from_label?: string | null;
  to_label?: string | null;
  duration_min: number;
  distance_km: number;
  coordinates: [number, number][];
}

export interface TransitLeg {
  mode: "walk" | "transit" | "bike" | "car";
  duration_min: number;
  distance_km: number;
  from_stop: string | null;
  to_stop: string | null;
  stop_type: string | null;
  line_label?: string | null;
  departure_time?: string | null;
  parking_buffer_min?: number;
  segments?: RouteSegment[];
  route_url: string;
}

export interface ReturnLeg extends TransitLeg {
  departure_time: string;
  arrival_time: string;
}

export interface PlanItem {
  place_kind?: "park" | "cafe" | "museum" | null;
  place_opening_hours?: string | null;
  order: number;
  scheduled_start: string;
  scheduled_end_est: string;
  event: Event;
  transit_from_prev: TransitLeg | null;
  break_before_min: number;
  backup_indoor_event: Event | null;
  backup_return_leg?: ReturnLeg | null;
  is_filler?: boolean;
  match_reason?: string | null;
}

export interface WeatherSummary {
  will_rain: boolean;
  temp_c: number | null;
  max_precip_prob_pct: number | null;
  rain_hours: string[];
  description: string;
}

export type RainPlanUnavailableReason =
  | "already_indoor"
  | "no_indoor_alternatives";

export interface DayPlanResponse {
  modification_applied?: boolean | null;
  plan_id: string;
  origin_district: string;
  origin_lat: number;
  origin_lng: number;
  date: string;
  start_time: string;
  end_time: string;
  transport_mode?: TransportMode;
  transport_cost_pln?: number;
  transport_advisory?: string | null;
  suggested_mode?: TransportMode | null;
  max_budget?: number | null;
  total_cost_pln: number | null;
  known_cost_sum_pln: number;
  has_unknown_prices: boolean;
  weather: WeatherSummary;
  items: PlanItem[];
  return_leg?: ReturnLeg | null;
  rain_plan?: DayPlanResponse | null;
  rain_plan_unavailable_reason?: RainPlanUnavailableReason | null;
  voice_summary: string;
}

export interface ConversationTokenResponse {
  token: string;
  agent_id: string;
  voices: Partial<Record<UserMode, string>>;
}
