#!/usr/bin/env python3
"""Universal data-driven OSM & flight schedule compiler for LiveDiorama Aviation scenes.

Generates `public/scenes/<scene_id>/data/map-osm.json` and `sample-flights.json`
from declarative airport specifications so every airport shares one renderer
(AirportMapLayer) and one data pipeline.

Usage:
  python3 scripts/fetch_airport_scene.py london-heathrow dubai-airport
  python3 scripts/fetch_airport_scene.py --all
"""
import datetime
import json
import os
import math
import os
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

UA = "LiveDiorama/0.8 (https://diorama24.live; open-source)"
ROOT_DIR = Path(__file__).resolve().parent.parent

AIRPORT_CONFIGS = {
    "istanbul-airport": {
        "bbox": (41.240, 28.690, 41.310, 28.815),
        "tiles": (3, 3),
        "liveryProfile": "ist",
        # OSM way 572703385 footprint centre; height=90 matches the iGA press release (90 m, 17 floors).
        "tower": {"lon": 28.71763, "lat": 41.2840563, "height": 90},
        "airportLonRange": (28.695, 28.810),
        "airportLatRange": (41.245, 41.305),
        "landmarks": [
            {"id": "ist-terminal", "lat": 41.2632, "lon": 28.7426, "en": "Istanbul Airport Terminal", "ko": "이스탄불 공항 터미널", "kind": "terminal"},
            {"id": "ist-tower", "lat": 41.2840563, "lon": 28.71763, "en": "Tulip ATC Tower (90m)", "ko": "튤립 관제탑 (90m)", "kind": "station"},
        ],
        # Concourse labels from the mapped aeroway=gate refs (A, B, D, F, G), not hand-placed points.
        "pierLandmarks": {"prefix": "ist-pier-", "letters": "ABDFG", "minGates": 4,
                          "en": "Pier {L}", "ko": "{L} 탑승동",
                          "notes": {"G": ("Pier G (domestic)", "G 탑승동 (국내선)")}},
        "runwayLandmarks": "ist-rwy-",
        # The tower model replaces its OSM footprint (way 572703385, 90 m). Way 596215848 is tagged
        # aeroway=tower without a height: keep its footprint as an ordinary low building instead of
        # the renderer's 98 m generic tower lift, because its height is unknown.
        "excludeWayIds": ["572703385"],
        # The terminal outline (way 687768729) is also mapped as building:part pieces (piers 27 m /
        # 3 levels, elevated gate-front parts min_height 10 m). Drawn as separate blocks they double the
        # terminal and wall off every gate; fold them into the outline and keep their height.
        "foldTerminalParts": True,
        # Gate nodes sit on small notches of the outline, so the local wall facet often points along
        # the pier. OSM also maps each stand as aeroway=parking_position with the gate's ref: its centre
        # line is the parked airframe's axis, so the gate faces from its near end to its far end.
        "gateDirectionFromStands": True,
        # IST gate nodes mark hold-room doors up to ~70 m inside the wide piers. A directed gate is moved
        # along its stand line to where that line leaves the terminal outline (the facade the bridge
        # serves); the mapped node stays in "osmPt".
        "gateFootOnFacade": 75,
        "retagWayIds": {"596215848": "yes"},
        # No invented schedule: the scene uses the common live ADS-B feed only.
        "ops": [], "taxis": [],
        "liveOnly": True,
    },
    "singapore-changi": {
        "bbox": (1.308, 103.966, 1.405, 104.048),
        "tiles": (3, 3),
        "liveryProfile": "sin",
        # OSM way 173010406 centre; OSM height=78m (not an official survey).
        # Official 81m is AMSL, NOT building height. See scene fidelity notes.
        "tower": {"lon": 103.9893323, "lat": 1.3591715, "height": 78},
        "airportLonRange": (103.969, 104.045),
        "airportLatRange": (1.311, 1.402),
        "landmarks": [
            # Label anchors: pole of inaccessibility of each terminal's OSM outline (≥85 m inside every wall).
            {"id": "sin-t1", "lat": 1.36163, "lon": 103.99034, "en": "Terminal 1", "ko": "제1터미널", "kind": "terminal"},
            {"id": "sin-t2", "lat": 1.35448, "lon": 103.98885, "en": "Terminal 2", "ko": "제2터미널", "kind": "terminal"},
            {"id": "sin-t3", "lat": 1.35675, "lon": 103.98676, "en": "Terminal 3", "ko": "제3터미널", "kind": "terminal"},
            {"id": "sin-t4", "lat": 1.3382, "lon": 103.98365, "en": "Terminal 4", "ko": "제4터미널", "kind": "terminal"},
            # Area centroid of OSM way 744520551 (Jewel Changi Airport); drawn by the baked dome model.
            {"id": "sin-jewel", "lat": 1.360219, "lon": 103.989747, "en": "Jewel Changi", "ko": "주얼 창이", "kind": "concourse"},
            # Height lives in the callout (OSM height=78, official 81m is AMSL); the label stays short.
            {"id": "sin-tower", "lat": 1.3591715, "lon": 103.9893323, "en": "Changi Control Tower", "ko": "창이 관제탑", "kind": "station"},
        ],
        # No invented schedule: the scene uses the common live ADS-B feed only.
        "ops": [], "taxis": [],
        "excludeRunwayRefs": ["03/21"],
        "excludeBuildingNames": ["Changi Airport Terminal 5", "Changi Terminal 5"],
        # way 744653030: unnamed aeroway=terminal, layer=3 level=1, 99.9% inside T1 way 26561741 (a second
        # outline of T1's upper level, drawn twice and offered to the stand planner as another terminal).
        "excludeWayIds": ["744653030"],
        # Mapped jet_bridge ways longer than this are omitted, not drawn: 8 Changi ways (A1, A2, A14, A15,
        # A16, 173011342, 173011345, 547383912 up to 93 m) exceed every other mapped airport scene except
        # DXB/SFO outliers, and no calibrated imagery confirms them as a single bridge rather than a fixed
        # walkway plus bridge. See docs/fidelity/singapore-changi.md.
        "maxJetBridgeM": 60,
    },
    "sao-paulo-gru": {
        "bbox": (-23.452, -46.512, -23.412, -46.438),
        "tiles": (3, 2),
        "liveryProfile": "gru",
        # OSM has no aircraft_control tower at GRU. Node 2591652102 was added in 2013 as
        # "Airport Tower" (v1-v5) and later re-tagged tower:type=observation from Bing; it sits on
        # the 6x6m way 777586119 between T2 and T3, where Commons photos show the ATC tower.
        # Height ~48m is a photo estimate (range 43-56m), not a survey. See docs/fidelity/sao-paulo-gru.md.
        "tower": {"lon": -46.4777344, "lat": -23.425565, "height": 48},
        "airportLonRange": (-46.505, -46.440),
        "airportLatRange": (-23.448, -23.415),
        # Terminal labels sit on the widest interior point of each OSM footprint (the bbox centres
        # of T2/T3 fall on apron).
        "landmarks": [
            {"id": "gru-t1", "lat": -23.4296756, "lon": -46.4892939, "en": "Terminal 1 (Azul domestic)", "ko": "제1터미널 (아줄 국내선)", "kind": "terminal"},
            {"id": "gru-t2", "lat": -23.4261, "lon": -46.48184, "en": "Terminal 2 (GOL / LATAM domestic)", "ko": "제2터미널 (골·LATAM 국내선)", "kind": "terminal"},
            {"id": "gru-t3", "lat": -23.42427, "lon": -46.47586, "en": "Terminal 3 (international)", "ko": "제3터미널 (국제선)", "kind": "terminal"},
            {"id": "gru-cargo", "lat": -23.4258284, "lon": -46.4872142, "en": "GRU Cargo Terminal", "ko": "화물 터미널", "kind": "concourse"},
            {"id": "gru-tower", "lat": -23.425565, "lon": -46.4777344, "en": "GRU Control Tower (~48m)", "ko": "과룰류스 관제탑 (약 48m)", "kind": "station"},
        ],
        # No invented schedule: the scene uses the common live ADS-B feed only.
        "ops": [], "taxis": [],
        "runwayLandmarkPrefix": "gru-rwy-",
        # The OSM tower footprint would extrude as a plain box under the Blender model.
        "dropBuildingsNearTowerM": 10,
        # Woodland and scrub between the airfield and the Baquirivu-Guaçu valley.
        "naturalParks": ("wood", "scrub"),
    },
    "london-heathrow": {
        "bbox": (51.454, -0.496, 51.486, -0.418),
        "tiles": (3, 2),
        "liveryProfile": "lhr",
        # OSM node 12886892988 (tower:type=aircraft_control, height=86.87); 87 m (285 ft) NATS tower,
        # in service 2007. The former hand-typed point was 285 m east. docs/fidelity/airport-towers-dxb-lhr-hnd.md
        "tower": {"lon": -0.4655094, "lat": 51.4717604, "height": 87},
        "airportLonRange": (-0.494, -0.422),
        "airportLatRange": (51.456, 51.484),
        # Terminal labels: pole of inaccessibility of each OSM terminal outline (>= 73 m inside every
        # wall). Runway labels: on the stitched centre line, 1,100 m in from the first designator's threshold
        # (past the touchdown-zone bars).
        "landmarks": [
            {"id": "lhr-t5", "lat": 51.472593, "lon": -0.487983, "en": "Terminal 5 (BA Hub)", "ko": "제5터미널 (영국항공)", "kind": "terminal"},
            {"id": "lhr-t2", "lat": 51.46975, "lon": -0.449167, "en": "Terminal 2 (Queen's)", "ko": "제2터미널 (퀸즈)", "kind": "terminal"},
            {"id": "lhr-t3", "lat": 51.471676, "lon": -0.459373, "en": "Terminal 3", "ko": "제3터미널", "kind": "terminal"},
            {"id": "lhr-t4", "lat": 51.459744, "lon": -0.44735, "en": "Terminal 4", "ko": "제4터미널", "kind": "terminal"},
            {"id": "lhr-tower", "lat": 51.4717604, "lon": -0.4655094, "en": "Heathrow Control Tower (87m)", "ko": "히드로 관제탑 (87m)", "kind": "station"},
            {"id": "lhr-rwy-n", "lat": 51.4775365, "lon": -0.4735673, "en": "Runway 09L / 27R", "ko": "북측 활주로 09L·27R", "kind": "runway"},
            {"id": "lhr-rwy-s", "lat": 51.4648242, "lon": -0.4708773, "en": "Runway 09R / 27L", "ko": "남측 활주로 09R·27L", "kind": "runway"},
        ],
        # Westerly operations (27R arrivals, 27L departures) — classic 90-second London approach cadence
        "ops": [
            {"refMatch": "27R", "dir": "w", "mode": "arrival", "flights": [
                ("BAW112", "A388", "British Airways", "JFK → LHR", "27R", 0.05, 146),
                ("KAL907", "B77W", "Korean Air", "ICN → LHR", "27R", 0.30, 148),
                ("SIA308", "A359", "Singapore Airlines", "SIN → LHR", "27R", 0.55, 146),
                ("VIR004", "A359", "Virgin Atlantic", "BOS → LHR", "27R", 0.80, 144),
            ]},
            {"refMatch": "27L", "dir": "w", "mode": "departure", "flights": [
                ("BAW007", "B789", "British Airways", "LHR → HND", "27L", 0.12, 162),
                ("DLH905", "A21N", "Lufthansa", "LHR → FRA", "27L", 0.37, 154),
                ("AAR522", "A359", "Asiana Airlines", "LHR → ICN", "27L", 0.62, 160),
                ("UAE002", "A388", "Emirates", "LHR → DXB", "27L", 0.87, 165),
            ]},
        ],
        "taxis": [
            ("BAW458", "A320", "British Airways", "T5 → RWY 27L", 0.20, [[-0.4860, 51.4712, 0], [-0.4720, 51.4680, 0], [-0.4520, 51.4652, 0]]),
            ("AFR1681", "A21N", "Air France", "T4 → RWY 27L", 0.65, [[-0.4470, 51.4608, 0], [-0.4425, 51.4628, 0], [-0.4360, 51.4648, 0]]),
        ],
    },
    "dubai-airport": {
        "bbox": (25.232, 55.332, 25.276, 55.402),
        "tiles": (3, 2),
        "liveryProfile": "dxb",
        # OSM node 4481230343 (aeroway=tower "ATC Tower") on the Concourse B-C connector; 87 m per
        # Wikipedia (Bechtel). The former hand-typed point was 258 m north-west. docs/fidelity/airport-towers-dxb-lhr-hnd.md
        "tower": {"lon": 55.3576175, "lat": 25.2507036, "height": 87},
        "airportLonRange": (55.336, 55.398),
        "airportLatRange": (25.236, 25.272),
        # Terminal labels: pole of inaccessibility of each OSM terminal/concourse outline (>= 47 m inside
        # every wall). Runway labels: on the stitched centre line, 1,100 m in from the first designator's threshold
        # (past the touchdown-zone bars).
        "landmarks": [
            {"id": "dxb-t3", "lat": 25.24824, "lon": 55.361963, "en": "Terminal 3 & Concourse B (Emirates)", "ko": "제3터미널 · 콘코스 B (에미레이트)", "kind": "terminal"},
            {"id": "dxb-ca", "lat": 25.242068, "lon": 55.374273, "en": "Concourse A (Emirates)", "ko": "콘코스 A (에미레이트)", "kind": "concourse"},
            {"id": "dxb-t1", "lat": 25.250166, "lon": 55.351357, "en": "Terminal 1 & Concourse D", "ko": "제1터미널 · 콘코스 D", "kind": "terminal"},
            # Concourse C was the one concourse with no label: A, B and D were listed, C was missing,
            # and the review recorded it as "콘코스 C·D 라벨 없음". OSM has a `Concourse C` outline
            # (7 verts, 55.350510..55.357510 x 25.250560..25.254760); its polygon centroid is
            # 55.353963, 25.252670, which is inside every wall.
            {"id": "dxb-cc", "lat": 25.25267, "lon": 55.353963, "en": "Concourse C", "ko": "콘코스 C", "kind": "concourse"},
            {"id": "dxb-t2", "lat": 25.267477, "lon": 55.354576, "en": "Terminal 2 (flydubai)", "ko": "제2터미널 (플라이두바이)", "kind": "terminal"},
            {"id": "dxb-tower", "lat": 25.2507036, "lon": 55.3576175, "en": "DXB Control Tower (87m)", "ko": "두바이 관제탑 (87m)", "kind": "station"},
            {"id": "dxb-rwy-n", "lat": 25.2615451, "lon": 55.355951, "en": "Runway 12L / 30R", "ko": "북측 활주로 12L·30R", "kind": "runway"},
            {"id": "dxb-rwy-s", "lat": 25.2510246, "lon": 55.3676207, "en": "Runway 12R / 30L", "ko": "남측 활주로 12R·30L", "kind": "runway"},
        ],
        # Classic Runway 30R arrivals + 30L A380 departures
        "ops": [
            {"refMatch": "30R", "dir": "nw", "mode": "arrival", "flights": [
                ("UAE323", "A388", "Emirates", "ICN → DXB", "30R", 0.06, 150),
                ("UAE004", "A388", "Emirates", "LHR → DXB", "30R", 0.31, 150),
                ("FDB552", "B38M", "flydubai", "IST → DXB", "30R", 0.56, 142),
                ("SIA494", "A359", "Singapore Airlines", "SIN → DXB", "30R", 0.81, 146),
            ]},
            {"refMatch": "30L", "dir": "nw", "mode": "departure", "flights": [
                ("UAE201", "A388", "Emirates", "DXB → JFK", "30L", 0.14, 166),
                ("UAE318", "B77W", "Emirates", "DXB → NRT", "30L", 0.39, 162),
                ("KAL952", "A359", "Korean Air", "DXB → ICN", "30L", 0.64, 160),
                ("UAE412", "A388", "Emirates", "DXB → SYD", "30L", 0.89, 166),
            ]},
        ],
        "taxis": [
            ("UAE045", "A388", "Emirates", "Concourse A → RWY 30L", 0.22, [[55.3545, 25.2520, 0], [55.3680, 25.2485, 0], [55.3820, 25.2430, 0]]),
            ("FDB109", "B738", "flydubai", "T2 → RWY 30R", 0.68, [[55.3620, 25.2640, 0], [55.3710, 25.2602, 0], [55.3800, 25.2562, 0]]),
        ],
    },
    "tokyo-haneda": {
        "bbox": (35.518, 139.742, 35.576, 139.818),
        "tiles": (3, 2),
        "liveryProfile": "hnd",
        # OSM way 319515856 (tower:type=aircraft_control) centre; 115.7 m per MLIT
        # (https://www.mlit.go.jp/common/000056292.pdf). OSM height=140 is not used. The former
        # hand-typed point was 95 m south-east. docs/fidelity/airport-towers-dxb-lhr-hnd.md
        "tower": {"lon": 139.783969, "lat": 35.5517247, "height": 115.7},
        "airportLonRange": (139.748, 139.814),
        "airportLatRange": (35.520, 35.574),
        # Terminal labels: pole of inaccessibility of each OSM terminal outline (>= 48 m inside every
        # wall). Runway labels: on the stitched centre line, 1,100 m in from the first designator's threshold
        # (past the touchdown-zone bars).
        "landmarks": [
            {"id": "hnd-t1", "lat": 35.548721, "lon": 139.783855, "en": "Terminal 1 (JAL)", "ko": "제1터미널 (JAL)", "kind": "terminal"},
            {"id": "hnd-t2", "lat": 35.548269, "lon": 139.79064, "en": "Terminal 2 (ANA)", "ko": "제2터미널 (ANA)", "kind": "terminal"},
            {"id": "hnd-t3", "lat": 35.544969, "lon": 139.76902, "en": "Terminal 3 (International)", "ko": "제3터미널 (국제선)", "kind": "terminal"},
            {"id": "hnd-tower", "lat": 35.5517247, "lon": 139.783969, "en": "Haneda Control Tower (115.7m)", "ko": "하네다 관제탑 (115.7m)", "kind": "station"},
            {"id": "hnd-rwy-a", "lat": 35.5517283, "lon": 139.774931, "en": "Runway A (16R / 34L)", "ko": "A활주로 (16R·34L)", "kind": "runway"},
            {"id": "hnd-rwy-b", "lat": 35.5571368, "lon": 139.7682471, "en": "Runway B (04 / 22)", "ko": "B활주로 (04·22)", "kind": "runway"},
            {"id": "hnd-rwy-c", "lat": 35.5572689, "lon": 139.7926623, "en": "Runway C (16L / 34R)", "ko": "C활주로 (16L·34R)", "kind": "runway"},
            {"id": "hnd-rwy-d", "lat": 35.5313205, "lon": 139.8116934, "en": "Offshore Runway D (05 / 23)", "ko": "해상 D활주로 (05·23)", "kind": "runway"},
        ],
        "ops": [
            {"refMatch": "34R", "dir": "n", "mode": "arrival", "flights": [
                ("ANA862", "B789", "ANA", "GMP → HND", "34R", 0.08, 146),
                ("JAL092", "A359", "JAL", "GMP → HND", "34R", 0.42, 146),
                ("KAL707", "B77W", "Korean Air", "GMP → HND", "34R", 0.76, 148),
            ]},
            {"refMatch": "34L", "dir": "n", "mode": "arrival", "flights": [
                ("JAL512", "A359", "JAL", "CTS → HND", "34L", 0.22, 146),
                ("ANA248", "B77W", "ANA", "FUK → HND", "34L", 0.56, 148),
                ("SKY514", "B738", "Skymark", "OKA → HND", "34L", 0.88, 140),
            ]},
            {"refMatch": "05", "dir": "ne", "mode": "departure", "flights": [
                ("ANA106", "B789", "ANA", "HND → LAX", "05", 0.14, 162),
                ("JAL043", "A359", "JAL", "HND → LHR", "05", 0.48, 164),
                ("AAR1035", "A21N", "Asiana Airlines", "HND → GMP", "05", 0.80, 152),
            ]},
        ],
        "taxis": [
            ("ANA021", "B789", "ANA", "T2 → RWY 05", 0.25, [[139.7890, 35.5515, 0], [139.7910, 35.5420, 0], [139.7880, 35.5335, 0]]),
            ("JAL115", "A359", "JAL", "T1 → RWY 34R", 0.70, [[139.7840, 35.5495, 0], [139.7895, 35.5470, 0], [139.7945, 35.5450, 0]]),
        ],
    },
    "paris-cdg": {
        "bbox": (48.990, 2.515, 49.028, 2.596),
        "tiles": (3, 2),
        "liveryProfile": "cdg",
        # Tour Sud: centroid of OSM way 52667314 (aeroway=tower, 10.9 x 10.5 m). French Wikipedia gives
        # 75 m ("La tour sud, haute de 75 m"); OSM height=80 is unsourced and the photo scale with the OSM
        # shaft width gives ~72 m to the saucer. The previous point (2.5712, 49.0046) was 212 m off and its
        # 75 m label belonged to Tour Centrale. See docs/fidelity/paris-cdg.md.
        "tower": {"lon": 2.5735082, "lat": 49.0034516, "height": 75},
        "airportLonRange": (2.520, 2.592),
        "airportLatRange": (48.992, 49.026),
        # Terminal labels sit on the widest interior point of their OSM footprints; one label per runway on
        # its mapped centre line ("runwayLandmarks").
        "landmarks": [
            {"id": "cdg-t1", "lat": 49.014428, "lon": 2.541875, "en": "Terminal 1 (Circular Satellites)", "ko": "제1터미널 (원형 위성동)", "kind": "terminal"},
            {"id": "cdg-t2e", "lat": 49.002381, "lon": 2.57699, "en": "Terminal 2E (Air France Hub)", "ko": "제2E터미널 (에어프랑스)", "kind": "terminal"},
            {"id": "cdg-t2f", "lat": 49.005113, "lon": 2.574991, "en": "Terminal 2F", "ko": "제2F터미널", "kind": "terminal"},
            {"id": "cdg-tower", "lat": 49.0034516, "lon": 2.5735082, "en": "CDG Tour Sud Control Tower (75m)", "ko": "파리 CDG 남측 관제탑 (75m)", "kind": "station"},
        ],
        "runwayLandmarks": "cdg-rwy-",
        "ops": [
            {"refMatch": "27R", "dir": "w", "mode": "arrival", "flights": [
                ("AFR267", "B77W", "Air France", "ICN → CDG", "27R", 0.08, 148),
                ("KAL901", "B789", "Korean Air", "ICN → CDG", "27R", 0.42, 146),
                ("DAL264", "A359", "Delta Air Lines", "JFK → CDG", "27R", 0.76, 146),
            ]},
            {"refMatch": "26L", "dir": "w", "mode": "arrival", "flights": [
                ("AFR011", "B77W", "Air France", "JFK → CDG", "26L", 0.22, 148),
                ("UAE073", "A388", "Emirates", "DXB → CDG", "26L", 0.56, 152),
                ("EZY4312", "A320", "easyJet", "BCN → CDG", "26L", 0.88, 140),
            ]},
            {"refMatch": "26R", "dir": "w", "mode": "departure", "flights": [
                ("AFR264", "A359", "Air France", "CDG → ICN", "26R", 0.14, 162),
                ("AFR274", "B77W", "Air France", "CDG → HND", "26R", 0.48, 164),
                ("DLH1031", "A21N", "Lufthansa", "CDG → FRA", "26R", 0.80, 154),
            ]},
        ],
        "taxis": [
            ("AFR1234", "A320", "Air France", "T2F → RWY 26R", 0.30, [[2.5760, 49.0055, 0], [2.5790, 49.0020, 0], [2.5850, 48.9990, 0]]),
        ],
    },
    "frankfurt-airport": {
        "bbox": (50.012, 8.515, 50.056, 8.602),
        "tiles": (3, 2),
        "liveryProfile": "fra",
        # DFS tower (2009-2011): centroid of OSM way 643536706 (man_made=tower, height=70, start_date=2010)
        # on the base building way 129836215 "Kontrollturm (340)". 70 m: German Wikipedia ("neuer 70 Meter
        # hoher Tower"). The previous point (8.5628, 50.0442) was 362 m off, on the Pier A roof.
        "tower": {"lon": 8.5580596, "lat": 50.0453469, "height": 70},
        "airportLonRange": (8.520, 8.598),
        "airportLatRange": (50.014, 50.054),
        "landmarks": [
            {"id": "fra-t1", "lat": 50.05019, "lon": 8.572214, "en": "Terminal 1 (Lufthansa Hub)", "ko": "제1터미널 (루프트한자)", "kind": "terminal"},
            {"id": "fra-t2", "lat": 50.051908, "lon": 8.58825, "en": "Terminal 2", "ko": "제2터미널", "kind": "terminal"},
            {"id": "fra-t3", "lat": 50.029856, "lon": 8.581275, "en": "Terminal 3", "ko": "제3터미널", "kind": "terminal"},
            {"id": "fra-tower", "lat": 50.0453469, "lon": 8.5580596, "en": "DFS Control Tower (70m)", "ko": "프랑크푸르트 관제탑 (70m)", "kind": "station"},
        ],
        "runwayLandmarks": "fra-rwy-",
        "ops": [
            {"refMatch": "25R", "dir": "w", "mode": "arrival", "flights": [
                ("DLH713", "B748", "Lufthansa", "ICN → FRA", "25R", 0.08, 150),
                ("KAL905", "B77W", "Korean Air", "ICN → FRA", "25R", 0.42, 148),
                ("SIA026", "A388", "Singapore Airlines", "SIN → FRA", "25R", 0.76, 152),
            ]},
            {"refMatch": "25L", "dir": "w", "mode": "arrival", "flights": [
                ("DLH401", "B748", "Lufthansa", "JFK → FRA", "25L", 0.24, 150),
                ("AAR541", "A359", "Asiana Airlines", "ICN → FRA", "25L", 0.62, 148),
            ]},
            {"refMatch": "18", "dir": "s", "mode": "departure", "flights": [
                ("DLH712", "B748", "Lufthansa", "FRA → ICN", "18", 0.14, 166),
                ("DLH454", "B748", "Lufthansa", "FRA → SFO", "18", 0.48, 166),
                ("DLH904", "A21N", "Lufthansa", "FRA → LHR", "18", 0.80, 154),
            ]},
        ],
        "taxis": [
            ("DLH716", "B748", "Lufthansa", "T1 Z → RWY 18", 0.35, [[8.5680, 50.0470, 0], [8.5450, 50.0420, 0], [8.5270, 50.0390, 0]]),
        ],
    },
    "new-york-jfk": {
        "bbox": (40.618, -73.816, 40.668, -73.742),
        "tiles": (3, 2),
        "liveryProfile": "jfk",
        # OSM node 5561856349 (aeroway=tower, operator=FAA, height=98.4504); 320 ft (98 m) per English
        # Wikipedia. The previous point (-73.7881, 40.6442) was 604 m off, in the central road loop.
        "tower": {"lon": -73.7813011, "lat": 40.642514, "height": 98},
        "airportLonRange": (-73.812, -73.746),
        "airportLatRange": (40.620, 40.665),
        "landmarks": [
            {"id": "jfk-t4", "lat": 40.643481, "lon": -73.782287, "en": "Terminal 4 (Delta / Int'l)", "ko": "제4터미널 (델타·국제선)", "kind": "terminal"},
            {"id": "jfk-t1", "lat": 40.643172, "lon": -73.790805, "en": "Terminal 1 (KAL / SkyTeam)", "ko": "제1터미널 (대한항공·국제선)", "kind": "terminal"},
            {"id": "jfk-t5", "lat": 40.645818, "lon": -73.775824, "en": "Terminal 5 (JetBlue / TWA)", "ko": "제5터미널 (제트블루)", "kind": "terminal"},
            {"id": "jfk-t8", "lat": 40.647677, "lon": -73.790966, "en": "Terminal 8 (American)", "ko": "제8터미널 (아메리칸)", "kind": "terminal"},
            {"id": "jfk-tower", "lat": 40.642514, "lon": -73.7813011, "en": "JFK Control Tower (98m)", "ko": "JFK 관제탑 (98m)", "kind": "station"},
        ],
        "runwayLandmarks": "jfk-rwy-",
        # Jamaica Bay, Bergen and Thurston Basins: OSM natural=coastline closed along a box 25% larger than
        # the scene (scripts/maritime_land.py), drawn as the scene's water with islands as holes.
        "seaFromCoastline": True,
        # The tower's base building (OSM way 284907735) is tagged man_made=tower without building=*, so it was
        # never fetched; its NYC height=84.9 is the whole tower. The baked model draws the tower above it and
        # the footprint stands as a 14 m base (photo estimate) that blocks stands.
        "extraBuildings": [
            {"name": "JFK Tower base building", "kind": "yes", "height": 14, "pts": [
                [-73.7813537, 40.6426664], [-73.7813303, 40.642633], [-73.7811877, 40.6426941], [-73.7811222, 40.6426071],
                [-73.7811391, 40.6425998], [-73.7809841, 40.6423866], [-73.7810909, 40.6423414], [-73.7810491, 40.6422848],
                [-73.7811849, 40.6422295], [-73.7812238, 40.6422823], [-73.7813295, 40.6422417], [-73.7814767, 40.6424443],
                [-73.7814933, 40.6424372], [-73.7815656, 40.6425329], [-73.7814322, 40.6425904], [-73.7814535, 40.6426242],
                [-73.7814258, 40.642637], [-73.7817187, 40.6430398], [-73.7816745, 40.6430587], [-73.7813818, 40.6426564],
                [-73.7813537, 40.6426664]]},
        ],
        "ops": [
            {"refMatch": "31R", "dir": "nw", "mode": "arrival", "flights": [
                ("KAL081", "A388", "Korean Air", "ICN → JFK", "31R", 0.08, 150),
                ("BAW117", "B77W", "British Airways", "LHR → JFK", "31R", 0.42, 148),
                ("AAR222", "A359", "Asiana Airlines", "ICN → JFK", "31R", 0.76, 146),
            ]},
            {"refMatch": "31L", "dir": "nw", "mode": "departure", "flights": [
                ("DAL001", "A359", "Delta Air Lines", "JFK → LHR", "31L", 0.14, 162),
                ("UAE202", "A388", "Emirates", "JFK → DXB", "31L", 0.48, 166),
                ("JBU615", "A21N", "JetBlue", "JFK → SFO", "31L", 0.80, 152),
            ]},
            {"refMatch": "22L", "dir": "sw", "mode": "arrival", "flights": [
                ("AFR006", "B77W", "Air France", "CDG → JFK", "22L", 0.25, 148),
                ("JAL006", "A359", "JAL", "HND → JFK", "22L", 0.65, 148),
            ]},
        ],
        "taxis": [
            ("KAL082", "A388", "Korean Air", "T1 → RWY 31L", 0.30, [[-73.7900, 40.6420, 0], [-73.7820, 40.6360, 0], [-73.7700, 40.6290, 0]]),
        ],
    },
}


def dp_simplify(pts, eps=0.000025):
    if len(pts) <= 3:
        return pts
    closed = pts[0] == pts[-1]
    work = pts[:-1] if closed else pts

    def perp(p, a, b):
        dx, dy = b[0] - a[0], b[1] - a[1]
        if dx == 0 and dy == 0:
            return math.hypot(p[0] - a[0], p[1] - a[1])
        t = max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)))
        return math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))

    def rec(arr):
        if len(arr) <= 2:
            return arr
        md, idx = -1.0, 0
        for i in range(1, len(arr) - 1):
            d = perp(arr[i], arr[0], arr[-1])
            if d > md:
                md, idx = d, i
        if md > eps:
            return rec(arr[: idx + 1])[:-1] + rec(arr[idx:])
        return [arr[0], arr[-1]]

    if closed:
        far_i = max(range(1, len(work)), key=lambda i: math.hypot(work[i][0] - work[0][0], work[i][1] - work[0][1]))
        out = rec(work[: far_i + 1])[:-1] + rec(work[far_i:] + [work[0]])
        return out if len(out) >= 4 else pts
    return rec(work)


def extract_hl(tags):
    out = {}
    raw_h = tags.get("height", "").replace("m", "").strip()
    if raw_h:
        try:
            hv = round(float(raw_h.split()[0]), 1)
            if 2 <= hv <= 400:
                out["height"] = hv
        except ValueError:
            pass
    raw_lvl = tags.get("building:levels", "").strip()
    if raw_lvl:
        try:
            lv = round(float(raw_lvl.split(";")[0]), 1)
            if 1 <= lv <= 120:
                out["levels"] = lv
        except ValueError:
            pass
    return out


def polyline_m(pts):
    """Length of a lon/lat polyline in metres (local equirectangular)."""
    total = 0.0
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        k = math.cos(math.radians((y0 + y1) / 2))
        total += math.hypot((x1 - x0) * 111320 * k, (y1 - y0) * 110574)
    return total


def lerp(a, b, t):
    return [round(a[0] + (b[0] - a[0]) * t, 5), round(a[1] + (b[1] - a[1]) * t, 5)]


def orient_endpoints(p0, p1, direction):
    if direction in ("w", "nw", "sw"):
        return (p0, p1) if p0[0] > p1[0] else (p1, p0)
    if direction in ("e", "ne", "se"):
        return (p0, p1) if p0[0] < p1[0] else (p1, p0)
    if direction == "n":
        return (p0, p1) if p0[1] < p1[1] else (p1, p0)
    return (p0, p1) if p0[1] > p1[1] else (p1, p0)


def sea_from_coastline(coast_seqs, coord, scene_rect, grow=0.25, eps=0.00004):
    """Open water (bays, basins) from OSM natural=coastline ways, which keep land on their left.

    The ways are stitched by node id and closed along a box `grow` larger than the scene, as in the
    maritime scenes (scripts/maritime_land.py). Reversing every chain turns its left side into water, so
    the same closing step yields the water rings; closed counter-clockwise islands come back as holes.
    Returns water polygons {pts, closed, holes?} in [lon, lat]."""
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from maritime_land import stitch, coastline_land, point_in_ring, open_ring
    w, s, e, n = scene_rect
    gx, gy = (e - w) * grow / 2, (n - s) * grow / 2
    rect = (w - gx, s - gy, e + gx, n + gy)
    chains = []
    for chain in stitch(coast_seqs, False):
        pts = [coord(nid) for nid in chain]
        pts = [p for p in pts if p is not None]
        if len(pts) >= 2:
            chains.append(list(reversed(pts)))
    water, islands = coastline_land(chains, rect, default_land=False)
    out = []
    for ring in water:
        holes = [dp_simplify(h, eps) for h in islands if point_in_ring(h[0][0], h[0][1], open_ring(ring))]
        poly = {"pts": dp_simplify(ring, eps), "closed": True, "kind": "sea"}
        if holes:
            poly["holes"] = holes
        out.append(poly)
    return out


def compile_airport(scene_id: str):
    cfg = AIRPORT_CONFIGS[scene_id]
    S, W, N, E = cfg["bbox"]
    tx, ty = cfg["tiles"]
    nodes, ways, relations = {}, {}, {}

    def fetch_bbox(w0, s0, w1, s1, label, depth=0):
        url = f"https://api.openstreetmap.org/api/0.6/map?bbox={w0:.5f},{s0:.5f},{w1:.5f},{s1:.5f}"
        print(f"[{scene_id}] Fetching tile {label}...")
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        # Optional raw tile cache avoids redownloading completed tiles after OSM throttles.
        cache_root = os.environ.get("LIVEDIORAMA_OSM_CACHE")
        cache = Path(cache_root) / f"{w0:.5f}_{s0:.5f}_{w1:.5f}_{s1:.5f}.osm" if cache_root else None
        try:
            if cache and cache.exists():
                root = ET.fromstring(cache.read_bytes())
            else:
                with urllib.request.urlopen(req, timeout=55) as resp:
                    raw = resp.read()
                root = ET.fromstring(raw)
                if cache:
                    cache.parent.mkdir(parents=True, exist_ok=True)
                    cache.write_bytes(raw)
        except urllib.error.HTTPError as exc:
            if exc.code == 429 and depth < 6:
                wait_s = 25 * (depth + 1)
                print(f"  [{scene_id}] HTTP 429 rate-limit on {label}, backing off {wait_s}s...")
                time.sleep(wait_s)
                fetch_bbox(w0, s0, w1, s1, label, depth + 1)
                return
            if exc.code == 400 and depth < 2:
                print(f"  [{scene_id}] Tile {label} >50k nodes, subdividing 2x2...")
                mx, my = (w0 + w1) / 2, (s0 + s1) / 2
                fetch_bbox(w0, s0, mx, my, f"{label}.sw", depth + 1)
                fetch_bbox(mx, s0, w1, my, f"{label}.se", depth + 1)
                fetch_bbox(w0, my, mx, s1, f"{label}.nw", depth + 1)
                fetch_bbox(mx, my, w1, s1, f"{label}.ne", depth + 1)
                return
            raise
        for el in root:
            if el.tag == "node":
                nid = el.attrib["id"]
                ntags = {c.attrib["k"]: c.attrib["v"] for c in el if c.tag == "tag"}
                nodes[nid] = (round(float(el.attrib["lon"]), 5), round(float(el.attrib["lat"]), 5), ntags)
            elif el.tag == "way":
                wid = el.attrib["id"]
                if wid in ways:
                    continue
                ways[wid] = ([c.attrib["ref"] for c in el if c.tag == "nd"], {c.attrib["k"]: c.attrib["v"] for c in el if c.tag == "tag"})
            elif el.tag == "relation":
                rid = el.attrib["id"]
                if rid in relations:
                    continue
                members = [(c.attrib.get("type"), c.attrib.get("ref"), c.attrib.get("role", "")) for c in el if c.tag == "member"]
                relations[rid] = (members, {c.attrib["k"]: c.attrib["v"] for c in el if c.tag == "tag"})
        time.sleep(0.35)

    for iy in range(ty):
        for ix in range(tx):
            fetch_bbox(
                W + (E - W) * ix / tx,
                S + (N - S) * iy / ty,
                W + (E - W) * (ix + 1) / tx,
                S + (N - S) * (iy + 1) / ty,
                f"({ix+1}/{tx},{iy+1}/{ty})",
            )

    def resolve_pts(nds, eps=0.000025):
        pts = [list(nodes[n][:2]) for n in nds if n in nodes]
        if len(pts) < 2:
            return []
        return dp_simplify(pts, eps) if eps > 0 else pts

    def stitch_outer_rings(way_ids):
        segs = []
        for wid in way_ids:
            if wid not in ways:
                continue
            pts = [list(nodes[n][:2]) for n in ways[wid][0] if n in nodes]
            if len(pts) >= 2:
                segs.append(pts)
        rings, used = [], [False] * len(segs)
        for i in range(len(segs)):
            if used[i]:
                continue
            used[i] = True
            chain = list(segs[i])
            for _ in range(60):
                if chain[0] == chain[-1] and len(chain) >= 4:
                    break
                found = False
                for j in range(len(segs)):
                    if used[j]:
                        continue
                    s = segs[j]
                    if chain[-1] == s[0]:
                        chain.extend(s[1:]); used[j] = True; found = True; break
                    if chain[-1] == s[-1]:
                        chain.extend(list(reversed(s))[1:]); used[j] = True; found = True; break
                    if chain[0] == s[-1]:
                        chain = s[:-1] + chain; used[j] = True; found = True; break
                    if chain[0] == s[0]:
                        chain = list(reversed(s))[:-1] + chain; used[j] = True; found = True; break
                if not found:
                    break
            if len(chain) >= 4:
                if chain[0] != chain[-1]:
                    chain.append(chain[0])
                rings.append(dp_simplify(chain, 0.000025))
        return rings

    layers = {
        "coastlines": [], "water": [], "runways": [], "taxiways": [],
        "aprons": [], "jetBridges": [], "roads": [], "parking": [],
        "parks": [], "buildings": [], "gates": [],
    }

    for _, (lon, lat, tags) in nodes.items():
        if tags and tags.get("aeroway") == "gate":
            gate = {"pt": [lon, lat], "ref": tags.get("ref") or ""}
            # Keep a mapped gate direction (compass degrees it faces): the stand
            # planner prefers it over an inferred pier-wall normal.
            raw_dir = (tags.get("direction") or "").strip()
            try:
                if raw_dir:
                    gate["direction"] = round(float(raw_dir.split(";")[0]), 1)
            except ValueError:
                pass
            layers["gates"].append(gate)

    for _, (members, tags) in relations.items():
        if tags.get("type") != "multipolygon":
            continue
        aw, bld = tags.get("aeroway"), tags.get("building")
        outer_wids = [ref for mtype, ref, role in members if mtype == "way" and role in ("outer", "")]
        if not outer_wids:
            continue
        if (bld and bld != "no") or aw in ("terminal", "hangar", "tower"):
            kind = aw if aw in ("terminal", "hangar", "tower") else bld
            hl = extract_hl(tags)
            name = tags.get("name:en") or tags.get("name") or ""
            for ring in stitch_outer_rings(outer_wids):
                b = {"pts": ring, "closed": True, "kind": kind, "_prio": 0, "_span": 1.0}
                b.update(hl)
                if name:
                    b["name"] = name
                layers["buildings"].append(b)
        elif aw == "apron":
            for ring in stitch_outer_rings(outer_wids):
                layers["aprons"].append({"pts": ring, "closed": True, "name": tags.get("name") or ""})
        elif tags.get("natural") == "water":
            for ring in stitch_outer_rings(outer_wids):
                layers["water"].append({"pts": ring, "closed": True})

    lon_min, lon_max = cfg["airportLonRange"]
    lat_min, lat_max = cfg["airportLatRange"]

    stand_lines = {}
    if cfg.get("gateDirectionFromStands"):
        for wid, (nds, tags) in ways.items():
            if tags.get("aeroway") == "parking_position" and tags.get("ref"):
                pts = [list(nodes[n][:2]) for n in nds if n in nodes]
                if len(pts) >= 2:
                    stand_lines.setdefault(tags["ref"].strip().upper(), []).append(pts)
        coslat = math.cos(math.radians((S + N) / 2))
        def dist_m(a, b):
            return math.hypot((a[0] - b[0]) * 111320 * coslat, (a[1] - b[1]) * 110540)
        matched = 0
        for gate in layers["gates"]:
            ref = (gate.get("ref") or "").strip().upper()
            if not ref or "direction" in gate:
                continue
            cands = stand_lines.get(ref) or [pts for r, lst in stand_lines.items()
                                             if r.startswith(ref) and r[len(ref):] in ("L", "R", "C") for pts in lst]
            best = None
            for pts in cands:
                near, far = (pts[0], pts[-1]) if dist_m(pts[0], gate["pt"]) <= dist_m(pts[-1], gate["pt"]) else (pts[-1], pts[0])
                d = dist_m(near, gate["pt"])
                if d <= 120 and dist_m(near, far) >= 10 and (best is None or d < best[0]):
                    best = (d, near, far)
            if best:
                _, near, far = best
                bearing = math.degrees(math.atan2((far[0] - near[0]) * coslat, far[1] - near[1])) % 360
                gate["direction"] = round(bearing, 1)
                gate["directionSource"] = "parking_position"
                matched += 1
        print(f"[{scene_id}] Gate directions from mapped stand lines: {matched}/{len(layers['gates'])}")

    exclude_ways = set(cfg.get("excludeWayIds", []))
    max_bridge_m = cfg.get("maxJetBridgeM")
    for wid_key, (nds, tags) in ways.items():
        if not tags or wid_key in exclude_ways:
            continue
        if wid_key in cfg.get("retagWayIds", {}):
            tags = {k: v for k, v in tags.items() if k not in ("aeroway", "man_made", "height")}
            tags["building"] = cfg["retagWayIds"][wid_key]
        if tags.get("natural") == "coastline":
            pts = resolve_pts(nds, 0.000035)
            if pts:
                layers["coastlines"].append({"pts": pts, "closed": pts[0] == pts[-1]})
            continue
        if tags.get("natural") == "water":
            pts = resolve_pts(nds, 0.00004)
            if len(pts) >= 4 and pts[0] == pts[-1]:
                layers["water"].append({"pts": pts, "closed": True})
            continue
        aw = tags.get("aeroway")
        if aw == "runway":
            pts = resolve_pts(nds, 0.000018)
            if pts and pts[0] != pts[-1]:
                w_raw = tags.get("width", "60").replace("m", "").strip()
                try:
                    rw = float(w_raw)
                except ValueError:
                    rw = 60.0
                layers["runways"].append({"pts": pts, "closed": False, "ref": tags.get("ref") or "", "width": rw})
            continue
        if aw == "taxiway":
            pts = resolve_pts(nds, 0.000025)
            if pts:
                layers["taxiways"].append({"pts": pts, "ref": tags.get("ref") or ""})
            continue
        if aw == "jet_bridge" or tags.get("building") == "bridge":
            pts = resolve_pts(nds, 0.000012)
            if pts and max_bridge_m and polyline_m(pts) > max_bridge_m:
                continue
            if pts:
                layers["jetBridges"].append({"pts": pts, "closed": pts[0] == pts[-1]})
            continue
        if aw == "apron":
            pts = resolve_pts(nds, 0.00003)
            if len(pts) >= 4 and pts[0] == pts[-1]:
                layers["aprons"].append({"pts": pts, "closed": True, "name": tags.get("name") or ""})
            continue
        if tags.get("amenity") == "parking":
            pts = resolve_pts(nds, 0.000045)
            if len(pts) >= 4 and pts[0] == pts[-1]:
                lons = [p[0] for p in pts]; lats = [p[1] for p in pts]
                if max(max(lons) - min(lons), max(lats) - min(lats)) >= 0.00075:
                    layers["parking"].append({"pts": pts, "closed": True})
            continue
        if tags.get("highway") in ("motorway", "motorway_link", "trunk", "primary", "secondary"):
            pts = resolve_pts(nds, 0.00004)
            if pts:
                # Keep the tunnel (and covered/buried) flag. Without it the renderer drew the Tokyo
                # Expressway and the trunk roads at ground level straight across Haneda's Runway B and
                # over Runway 04/22 (2026-07 review: 'a highway crossing an active runway'); those
                # sections are in tunnel under the airfield in reality.
                layers["roads"].append({
                    "pts": pts,
                    "kind": tags["highway"],
                    "tunnel": bool(tags.get("tunnel")) or tags.get("tunnel") == "yes" or tags.get("covered") == "yes",
                    "layer": tags.get("layer"),
                })
            continue
        if (tags.get("leisure") == "park" or tags.get("landuse") in ("grass", "forest", "meadow")
                or tags.get("natural") in cfg.get("naturalParks", ())):
            pts = resolve_pts(nds, 0.00005)
            if len(pts) >= 4 and pts[0] == pts[-1]:
                lons = [p[0] for p in pts]; lats = [p[1] for p in pts]
                if max(max(lons) - min(lons), max(lats) - min(lats)) >= 0.0012:
                    layers["parks"].append({"pts": pts, "closed": True, "kind": tags.get("leisure") or tags.get("landuse") or tags.get("natural")})
            continue
        if (tags.get("building") and tags.get("building") != "no") or aw in ("terminal", "hangar", "tower"):
            pts = resolve_pts(nds, 0.000024)
            if len(pts) >= 4 and pts[0] == pts[-1]:
                lons = [p[0] for p in pts]; lats = [p[1] for p in pts]
                cx, cy = sum(lons) / len(lons), sum(lats) / len(lats)
                span = max(max(lons) - min(lons), max(lats) - min(lats))
                in_airport = aw in ("terminal", "hangar", "tower") or (lon_min <= cx <= lon_max and lat_min <= cy <= lat_max)
                if (in_airport and span >= 0.0002) or span >= 0.00045:
                    kind = aw if aw in ("terminal", "hangar", "tower") else tags.get("building", "yes")
                    b = {"pts": pts, "closed": True, "kind": kind, "_prio": 0 if in_airport else 1, "_span": span}
                    b.update(extract_hl(tags))
                    if tags.get("building:part"):
                        b["_part"] = True
                    if tags.get("name:en") or tags.get("name"):
                        b["name"] = tags.get("name:en") or tags.get("name")
                    layers["buildings"].append(b)

    if cfg.get("foldTerminalParts"):
        def point_in(pt, ring):
            x, y = pt
            inside = False
            for i in range(len(ring)):
                x1, y1 = ring[i]; x2, y2 = ring[i - 1]
                if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                    inside = not inside
            return inside
        terminals = [b for b in layers["buildings"] if b["kind"] == "terminal" and not b.get("_part")]
        kept = []
        for b in layers["buildings"]:
            if b.get("_part"):
                # Gate-front parts straddle the outline wall: any vertex inside makes it part of that terminal.
                c = (sum(q[0] for q in b["pts"]) / len(b["pts"]), sum(q[1] for q in b["pts"]) / len(b["pts"]))
                host = next((tb for tb in terminals
                             if point_in(c, tb["pts"]) or any(point_in(q, tb["pts"]) for q in b["pts"])), None)
                if host is not None:
                    if b.get("height") and b["height"] > host.get("height", 0):
                        host["height"] = b["height"]
                    continue
            kept.append(b)
        print(f"[{scene_id}] Folded {len(layers['buildings']) - len(kept)} terminal building:part shapes into their outline")
        layers["buildings"] = kept
    for b in layers["buildings"]:
        b.pop("_part", None)
    # An airport scene with no railway layer cannot contain a railway station. OSM still tags a few
    # apron-side structures `building=train_station` (Istanbul has three, the largest 411 x 35 m, all
    # unnamed), and instead of a station they are stray blocks on open pavement: the 2026-12-12 review
    # measured "an isolated grey slab with no road leading to it, possibly floating geometry" at
    # (845-875, 728-768). Demoting the tag only changed the block's colour - checked, the slab was still
    # there - because any building kind is drawn. Such a shape is dropped when it touches no runway,
    # taxiway, apron or road, which is what "standing in a field" means in a bundle that carries all
    # four.
    if not layers.get("railways"):
        infra = [f for key in ("runways", "taxiways", "aprons", "roads") for f in layers.get(key, [])]

        def _in_ring(ring, x, y):
            hit = False
            for i in range(len(ring)):
                x1, y1 = ring[i]
                x2, y2 = ring[i - 1]
                if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                    hit = not hit
            return hit

        kept = []
        dropped = 0
        for b in layers["buildings"]:
            if b.get("kind") != "train_station":
                kept.append(b)
                continue
            touches = any(_in_ring(f["pts"], q[0], q[1]) for q in b["pts"] for f in infra)
            if touches:
                b["kind"] = "apron_building"
                kept.append(b)
            else:
                dropped += 1
        layers["buildings"] = kept
        if dropped:
            print(f"[{scene_id}] Dropped {dropped} train_station building(s) that touch no apron, runway or road")
    facade_max = cfg.get("gateFootOnFacade")
    if facade_max:
        def in_ring(pt, ring):
            x, y = pt
            hit = False
            for i in range(len(ring)):
                x1, y1 = ring[i]; x2, y2 = ring[i - 1]
                if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                    hit = not hit
            return hit
        rings = [b["pts"] for b in layers["buildings"] if b["kind"] == "terminal"]
        coslat = math.cos(math.radians((S + N) / 2))
        moved = 0
        for gate in layers["gates"]:
            if "direction" not in gate:
                continue
            ring = next((r for r in rings if in_ring(gate["pt"], r)), None)
            if ring is None:
                continue
            b = math.radians(gate["direction"])
            de, dn = math.sin(b), math.cos(b)  # metres east / north per metre along the bearing
            for step in range(1, int(facade_max * 2) + 1):
                s = step * 0.5
                q = [gate["pt"][0] + de * s / (111320 * coslat), gate["pt"][1] + dn * s / 110540]
                if not in_ring(q, ring):
                    s += 0.5
                    gate["osmPt"] = gate["pt"]
                    gate["pt"] = [round(gate["pt"][0] + de * s / (111320 * coslat), 6), round(gate["pt"][1] + dn * s / 110540, 6)]
                    moved += 1
                    break
        print(f"[{scene_id}] Gates projected to the facade along their stand line: {moved}")
    layers["buildings"].sort(key=lambda b: (b.get("_prio", 0), -b.get("_span", 1.0)))
    layers["buildings"] = layers["buildings"][:380]
    for b in layers["buildings"]:
        b.pop("_prio", None); b.pop("_span", None)

    # Merge split runway segments sharing the same ref into clean full-length centerlines
    rwy_groups = {}
    for r in layers["runways"]:
        ref = r.get("ref") or ""
        if ref:
            rwy_groups.setdefault(ref, []).append(r)
    merged_runways = []
    for ref, items in rwy_groups.items():
        all_pts = [pt for item in items for pt in item["pts"]]
        best_pair, best_d = (all_pts[0], all_pts[-1]), -1.0
        for i in range(len(all_pts)):
            for j in range(i + 1, len(all_pts)):
                d = math.hypot(all_pts[i][0] - all_pts[j][0], all_pts[i][1] - all_pts[j][1])
                if d > best_d:
                    best_d = d
                    best_pair = (all_pts[i], all_pts[j])
        if best_d >= 0.008:  # skip tiny helipad/displaced stubs
            merged_runways.append({
                "pts": [best_pair[0], best_pair[1]],
                "closed": False,
                "ref": ref,
                "width": max(item.get("width", 60.0) for item in items),
            })
    layers["runways"] = [r for r in merged_runways if r.get("ref") not in cfg.get("excludeRunwayRefs", [])]
    # Do not render planned T5 or underground Jewel basement as above-ground terminals.
    if scene_id == "singapore-changi":
        layers["buildings"] = [b for b in layers["buildings"] if b.get("name") not in
            cfg.get("excludeBuildingNames", []) + ["Jewel Changi Basement"]]
        for r in layers["runways"]:
            a,b = r["pts"]
            cfg["landmarks"].append({"id":"sin-rwy-" + r["ref"].split("/")[0].lower(),
                "lon":(a[0]+b[0])/2,"lat":(a[1]+b[1])/2,
                "en":"Runway " + r["ref"],"ko":"활주로 " + r["ref"],"kind":"runway"})

    near_m = cfg.get("dropBuildingsNearTowerM")
    if near_m:
        tlon, tlat = cfg["tower"]["lon"], cfg["tower"]["lat"]
        kx = 111320 * math.cos(math.radians(tlat))

        def tower_stub(b):
            lons = [p[0] for p in b["pts"]]; lats = [p[1] for p in b["pts"]]
            cx, cy = sum(lons) / len(lons), sum(lats) / len(lats)
            span = max((max(lons) - min(lons)) * kx, (max(lats) - min(lats)) * 110574)
            return math.hypot((cx - tlon) * kx, (cy - tlat) * 110574) <= near_m and span < 20
        layers["buildings"] = [b for b in layers["buildings"] if not tower_stub(b)]
    for extra in cfg.get("extraBuildings", []):
        layers["buildings"].append({"pts": extra["pts"], "closed": True, "kind": extra.get("kind", "yes"),
                                    "height": extra["height"], "name": extra["name"]})
    if cfg.get("seaFromCoastline"):
        coast_seqs = [nds for nds, tags in ways.values() if tags.get("natural") == "coastline"]
        layers["water"].extend(sea_from_coastline(
            coast_seqs, lambda nid: list(nodes[nid][:2]) if nid in nodes else None, (W, S, E, N)))
    prefix = cfg.get("runwayLandmarkPrefix")
    if prefix:
        for r in layers["runways"]:
            a, b = r["pts"]
            cfg["landmarks"].append({"id": prefix + r["ref"].split("/")[0].lower(),
                "lon": round((a[0] + b[0]) / 2, 5), "lat": round((a[1] + b[1]) / 2, 5),
                "en": "Runway " + r["ref"], "ko": "활주로 " + r["ref"], "kind": "runway"})
    landmarks = list(cfg["landmarks"])
    piers = cfg.get("pierLandmarks")
    if piers:
        for letter in piers["letters"]:
            pts = [g["pt"] for g in layers["gates"]
                   if g["ref"][:1].upper() == letter and g["ref"][1:2].isdigit()]
            if len(pts) < piers.get("minGates", 1):
                continue
            en, ko = piers.get("notes", {}).get(letter, (piers["en"].replace("{L}", letter), piers["ko"].replace("{L}", letter)))
            landmarks.append({"id": piers["prefix"] + letter.lower(),
                              "lon": round(sum(p[0] for p in pts) / len(pts), 5),
                              "lat": round(sum(p[1] for p in pts) / len(pts), 5),
                              "en": en, "ko": ko, "kind": "concourse"})
    if cfg.get("runwayLandmarks"):
        for r in layers["runways"]:
            a, b = r["pts"]
            landmarks.append({"id": cfg["runwayLandmarks"] + r["ref"].split("/")[0].lower(),
                              "lon": round((a[0] + b[0]) / 2, 5), "lat": round((a[1] + b[1]) / 2, 5),
                              "en": "Runway " + r["ref"], "ko": "활주로 " + r["ref"], "kind": "runway"})

    out_dir = ROOT_DIR / f"public/scenes/{scene_id}/data"
    out_dir.mkdir(parents=True, exist_ok=True)
    out_map = {
        "scene": scene_id,
        "domain": "aviation",
        "liveryProfile": cfg["liveryProfile"],
        "tower": cfg["tower"],
        "bbox": {"minLat": S, "minLon": W, "maxLat": N, "maxLon": E},
        "attribution": "Map data © OpenStreetMap contributors",
        "landmarks": landmarks,
        "layers": layers,
    }
    map_path = out_dir / "map-osm.json"
    map_path.write_text(json.dumps(out_map, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"[{scene_id}] Wrote {map_path} ({map_path.stat().st_size / 1024:.1f} KB) | runways={len(layers['runways'])}, taxiways={len(layers['taxiways'])}, jetBridges={len(layers['jetBridges'])}, gates={len(layers['gates'])}, buildings={len(layers['buildings'])}")

    # Build well-separated arrival/departure/taxi schedules directly from stitched OSM runways
    rwy_map = {r["ref"]: (r["pts"][0], r["pts"][-1]) for r in layers["runways"]}
    print(f"[{scene_id}] Stitched runways:", list(rwy_map.keys()))
    flights = []
    for op in cfg["ops"]:
        ref_key = next((k for k in rwy_map if op["refMatch"] in k), None)
        if not ref_key:
            continue
        p0, p1 = orient_endpoints(*rwy_map[ref_key], op["dir"])
        for callsign, ac_type, airline, route, rwy, offset, spd in op["flights"]:
            if op["mode"] == "arrival":
                wps = [
                    [*lerp(p0, p1, -0.95), 460],
                    [*lerp(p0, p1, -0.50), 230],
                    [*lerp(p0, p1, -0.18), 75],
                    [*lerp(p0, p1, 0.06), 12],
                    [*lerp(p0, p1, 0.18), 0],
                    [*lerp(p0, p1, 0.56), 0],
                    [*lerp(p0, p1, 0.80), 0],
                ]
            else:
                wps = [
                    [*lerp(p0, p1, 0.05), 0],
                    [*lerp(p0, p1, 0.36), 0],
                    [*lerp(p0, p1, 0.65), 0],
                    [*lerp(p0, p1, 0.90), 56],
                    [*lerp(p0, p1, 1.32), 255],
                    [*lerp(p0, p1, 1.80), 520],
                    [*lerp(p0, p1, 2.20), 760],
                ]
            flights.append({
                "id": f"{scene_id}-{callsign.lower()}",
                "callsign": callsign,
                "aircraftType": ac_type,
                "airline": airline,
                "route": route,
                "runway": rwy,
                "mode": op["mode"],
                "phaseOffset": offset,
                "speedKt": spd,
                "waypoints": wps,
            })

    for callsign, ac_type, airline, route, offset, wps in cfg["taxis"]:
        flights.append({
            "id": f"{scene_id}-{callsign.lower()}",
            "callsign": callsign,
            "aircraftType": ac_type,
            "airline": airline,
            "route": route,
            "runway": "Taxiway",
            "mode": "taxi",
            "phaseOffset": offset,
            "speedKt": 20,
            "waypoints": wps,
        })

    fl_path = out_dir / "sample-flights.json"
    fl_path.write_text(json.dumps({
        "scene": scene_id,
        "domain": "aviation",
        "recordedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "attribution": ("No synthetic flights. Positions use the shared live ADS-B endpoint." if not flights
                        else "Airfield geometry © OpenStreetMap contributors; live ADS-B + runway schedule hybrid"),
        "flights": flights,
    }, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"[{scene_id}] Wrote {fl_path} ({len(flights)} flights)")


if __name__ == "__main__":
    targets = list(AIRPORT_CONFIGS.keys()) if "--all" in sys.argv or len(sys.argv) < 2 else sys.argv[1:]
    for sid in targets:
        compile_airport(sid)
