"""Offline unit tests for Gdańsk scrapers, anti-hallucination normalization, and multilingual search."""

from datetime import date

from app.schemas import Event
from app.services.data.embeddings import score_query_relevance
from app.services.data.normalization import (
    classify_indoor,
    extract_clean_street_address,
    parse_accessibility_strict,
    parse_price_strict,
)
from app.services.data.sources import gdansk_pl, nck, trojmiasto, wbp


def test_anti_hallucination_price_and_indoor():
    assert parse_price_strict("Wstęp wolny") == (0.0, True)
    assert parse_price_strict("wydarzenia płatne") == (None, None)
    assert parse_price_strict("bilety 240 zł, ulgowy 230 zł") == (230.0, False)
    assert parse_price_strict(None) == (None, None)

    assert classify_indoor("Spacer po Stoczni", None, "Brama nr 2") is False
    assert classify_indoor("Koncert", None, "Biblioteka Oliwska") is True
    assert extract_clean_street_address("I Like Chopin, Gdańsk, Rajska 4C", "I Like Chopin") == "Rajska 4C"
    assert extract_clean_street_address("GAK. Winda, Gdańsk, Racławicka 17", "Winda") == "Racławicka 17"


def test_trojmiasto_parser_ignores_midnight_jsonld_trap():
    html = """
    <script type="application/ld+json">
    {"@type":"Event","url":"https://www.trojmiasto.pl/imprezy/Test-imp1.html","startDate":"2026-12-01T00:00:00+01:00","description":"Koncert w klubie"}
    </script>
    <article class="event__item__container">
      <div class="event__item__category"><a href="/koncerty/">koncerty</a></div>
      <a class="event__item__title" href="https://www.trojmiasto.pl/imprezy/Test-imp1.html">Jazz w Gdańsku</a>
      <p itemprop="startDate" content="2026-12-01" class="event__item__date">wtorek, <span class="event__item__date__hour">Godz. <strong>19:30</strong></span></p>
      <span class="event__item__location__city">Gdańsk, </span>
      <a class="event__item__location__place" href="/place">Klub Żak</a>
      <div class="event__item__offers__price">bilety 45 zł</div>
    </article>
    """
    items = trojmiasto.parse_listing_html(html, expected_date="2026-12-01")
    assert len(items) == 1
    assert items[0]["start_time"] == "2026-12-01T19:30:00"
    assert items[0]["end_time"] is None
    assert items[0]["price_pln"] == 45.0
    assert items[0]["category"] == "muzyka"


def test_wbp_calendar_and_detail_parser():
    cal_html = """
    <script>
    var data = { 2026:{12: {01: [{text:'Klub książki',link:'https://wbpg.org.pl/wydarzenia/klub/'},],},},};
    </script>
    """
    entries = wbp.parse_calendar_js(cal_html, {"2026-12-01"})
    assert entries == [("2026-12-01", "Klub książki", "https://wbpg.org.pl/wydarzenia/klub/")]

    det_html = """
    <h1 class="post-title">Klub książki</h1>
    <div class="post-short-desc">Zapraszamy na spotkanie. Wstęp wolny.</div>
    <div class="sidebar-post-filia"><a href="/filia">Biblioteka Oliwska</a></div>
    <div class="sidebar-post-hour">18:00</div>
    """
    parsed = wbp.parse_detail_html(det_html, "2026-12-01", "https://wbpg.org.pl/wydarzenia/klub/")
    assert parsed is not None
    assert parsed["start_time"] == "2026-12-01T18:00:00"
    assert parsed["price_pln"] == 0.0
    assert parsed["is_free"] is True
    assert parsed["venue_name"] == "Biblioteka Oliwska"


def test_nck_and_gdansk_pl_parsers():
    nck_html = """
    <main>
      <h1>Jarmarki w dawnym Gdańsku</h1>
      <p>Termin: 16.12.2026, godz. 18:00-19:00</p>
      <p>Miejsce wydarzenia: NCK – Ratusz Staromiejski, Sala Mieszczańska</p>
      <p>Wstęp: wolny</p>
      <p>Udogodnienia: pętla indukcyjna</p>
      <p>Ciekawy wykład historyczny o tradycjach gdańskich.</p>
    </main>
    """
    nck_item = nck.parse_detail_html(nck_html, "https://www.nck.org.pl/pl/wydarzenie/1", teaser_tags=["wydarzenia bezpłatne"])
    assert nck_item is not None
    assert nck_item["start_time"] == "2026-12-16T18:00:00"
    assert nck_item["end_time"] == "2026-12-16T19:00:00"
    assert nck_item["is_free"] is True
    acc = parse_accessibility_strict(nck_item["acc_text"], nck_item["venue_name"])
    assert acc.induction_loop is True
    assert acc.elevator is True

    gd_html = """
    <main>
      <h1>Świąteczna pracownia</h1>
      <div><span>Data:</span><span>6 grudnia 2026 r.</span></div>
      <div><span>Godzina:</span><span>11:00</span></div>
      <div><span>Miejsce:</span><span>Europejskie Centrum Solidarności</span></div>
      <p>Rodzinne warsztaty plastyczne dla dzieci i dorosłych w Gdańsku.</p>
    </main>
    """
    gd_item = gdansk_pl.parse_detail_html(
        gd_html,
        "https://www.gdansk.pl/wydarzenia/test,w,1",
        start_date=date(2026, 12, 1),
        end_date=date(2026, 12, 7),
    )
    assert gd_item is not None
    assert gd_item["start_time"] == "2026-12-06T11:00:00"
    assert gd_item["price_pln"] is None


def test_multilingual_search_pl_en_uk_csb():
    jazz = Event(
        id="e1", title="Wieczór jazzowy w Ratuszu", category="muzyka",
        start_time="2026-12-01T19:00:00", venue_name="NCK", lat=54.35, lng=18.64,
        source_name="NCK", source_url="https://nck.org.pl/1",
    )
    kids = Event(
        id="e2", title="Warsztaty ceramiczne dla dzieci", category="rodzina",
        start_time="2026-12-01T15:00:00", venue_name="GAK", lat=54.39, lng=18.60,
        source_name="GAK", source_url="https://gak.gda.pl/2",
    )
    assert score_query_relevance(jazz, "koncerty") > 0
    assert score_query_relevance(jazz, "live music") > 0
    assert score_query_relevance(jazz, "музика") > 0
    assert score_query_relevance(jazz, "mùzyka") > 0
    assert score_query_relevance(kids, "kids workshop") > 0
    assert score_query_relevance(kids, "діти") > 0
    assert score_query_relevance(jazz, "szachy i pływanie") == 0
