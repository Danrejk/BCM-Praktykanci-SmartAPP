from typing import Annotated

import httpx
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from app.config import get_settings
from app.services.data.places import OSM_ATTRIBUTION, Place, PlaceKind, get_place, list_places
from app.services.external.geocoding import haversine_km

router = APIRouter(prefix="/api/places", tags=["places"])
Latitude = Annotated[float, Query(ge=-90, le=90)]
Longitude = Annotated[float, Query(ge=-180, le=180)]
ORS_WALK_URL = "https://api.openrouteservice.org/v2/directions/foot-walking/geojson"


class NearbyPlace(BaseModel):
    place: Place
    distance_km: float


class PlacesResponse(BaseModel):
    attribution: str = OSM_ATTRIBUTION
    licence_url: str = "https://www.openstreetmap.org/copyright"
    places: list[NearbyPlace]


class WalkingRoute(BaseModel):
    distance_m: float
    duration_s: float
    geometry: dict
    attribution: str = "openrouteservice | © OpenStreetMap contributors"


@router.get("", response_model=PlacesResponse)
def nearby_places(
    lat: Latitude,
    lng: Longitude,
    kind: PlaceKind | None = None,
    radius_km: Annotated[float, Query(gt=0, le=20)] = 5,
    limit: Annotated[int, Query(ge=1, le=50)] = 10,
) -> PlacesResponse:
    nearby = []
    for place in list_places():
        if kind is not None and kind != place.kind:
            continue
        distance = haversine_km(lat, lng, place.lat, place.lng)
        if distance <= radius_km:
            nearby.append(NearbyPlace(place=place, distance_km=distance))
    nearby.sort(key=lambda hit: (hit.distance_km, hit.place.id))
    return PlacesResponse(places=nearby[:limit])


@router.get("/{place_id}/walk", response_model=WalkingRoute)
async def walking_route(place_id: str, lat: Latitude, lng: Longitude) -> WalkingRoute:
    place = get_place(place_id)
    if place is None:
        raise HTTPException(404, "Nie znaleziono miejsca.")
    key = get_settings().ors_api_key.get_secret_value()
    if not key:
        raise HTTPException(503, "Trasy piesze wymagają konfiguracji ORS_API_KEY.")
    if haversine_km(lat, lng, place.lat, place.lng) > 20:
        raise HTTPException(422, "W pilotażu można wyznaczać trasy w promieniu do 20 km.")
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            response = await client.post(
                ORS_WALK_URL,
                headers={"Authorization": key},
                json={"coordinates": [[lng, lat], [place.lng, place.lat]], "instructions": False},
            )
        if response.status_code == 404:
            raise HTTPException(404, "ORS nie znalazł trasy pieszej.")
        if response.status_code == 429:
            raise HTTPException(503, "Usługa tras pieszych osiągnęła limit zapytań.")
        response.raise_for_status()
        feature = response.json()["features"][0]
        summary = feature["properties"]["summary"]
        return WalkingRoute(distance_m=summary["distance"], duration_s=summary["duration"], geometry=feature["geometry"])
    except (httpx.HTTPError, KeyError, TypeError, IndexError, ValueError):
        raise HTTPException(502, "Nie udało się odczytać trasy z ORS.") from None
