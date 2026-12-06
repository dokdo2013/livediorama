import unittest
import xml.etree.ElementTree as ET
from osm_station_buildings import station_buildings


def fixture():
    return ET.fromstring('''<osm>
      <node id="1" lon="1" lat="1"/><node id="2" lon="2" lat="1"/>
      <node id="3" lon="2" lat="2"/><node id="4" lon="1" lat="2"/>
      <way id="a"><nd ref="1"/><nd ref="2"/><nd ref="3"/></way>
      <way id="b"><nd ref="1"/><nd ref="4"/><nd ref="3"/></way>
      <relation id="7307085"><member type="way" ref="a" role="outer"/>
      <member type="way" ref="b" role="outer"/>
      <tag k="type" v="multipolygon"/><tag k="building" v="train_station"/>
      <tag k="building:levels" v="6"/></relation></osm>''')


class Recovery(unittest.TestCase):
    def test_real_source_reproduces_bundled_buildings(self):
        import json
        from pathlib import Path
        root = Path(__file__).resolve().parent.parent
        actual = station_buildings(ET.parse(root / "tests/fixtures/seoul-station-building.osm").getroot())
        bundled = json.loads((root / "public/scenes/seoul-station/data/map-osm.json").read_text())
        expected = [b for b in bundled["layers"]["buildings"] if b.get("name") == "Seoul Station (OSM relation 7307085)"]
        self.assertEqual(actual, expected)

    def test_reversed_open_members_are_stitched(self):
        result = station_buildings(fixture())
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["pts"], [[1, 1], [2, 1], [2, 2], [1, 2], [1, 1]])

    def test_missing_node_is_not_silently_closed(self):
        root = fixture()
        root.remove(root.find("node"))
        with self.assertRaises(ValueError):
            station_buildings(root)

    def test_open_ring_is_rejected(self):
        root = fixture()
        root.find("relation").remove(root.find("relation").findall("member")[1])
        with self.assertRaises(ValueError):
            station_buildings(root)

    def test_inner_ring_requires_hole_aware_renderer(self):
        root = fixture()
        root.find("relation").find("member").set("role", "inner")
        with self.assertRaises(ValueError):
            station_buildings(root)


if __name__ == "__main__":
    unittest.main()
