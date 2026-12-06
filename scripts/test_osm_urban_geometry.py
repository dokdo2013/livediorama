"""Tests for the shared urban OSM geometry (multipolygon assembly, parts, underground)."""
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

from osm_urban_geometry import (
    RingError,
    assemble_multipolygon,
    building_part_entry,
    covered_by_parts,
    is_underground,
    parse_osm,
    platform_edge_polygons,
    relation_building_entries,
    strip_polygon,
    surface_signals,
    tag_level,
)

ROOT = Path(__file__).resolve().parent.parent


def stores(xml):
    nodes, ways, relations = {}, {}, {}
    parse_osm(ET.fromstring(xml), nodes, ways, relations)
    return nodes, ways, relations


CROSS = """<osm>
  <node id="1" lon="1" lat="1"/><node id="2" lon="2" lat="1"/>
  <node id="3" lon="2" lat="2"/><node id="4" lon="1" lat="2"/>
  <node id="5" lon="1.4" lat="1.4"/><node id="6" lon="1.6" lat="1.4"/>
  <node id="7" lon="1.6" lat="1.6"/><node id="8" lon="1.4" lat="1.6"/>
  <way id="a"><nd ref="1"/><nd ref="2"/><nd ref="3"/></way>
  <way id="b"><nd ref="3"/><nd ref="4"/><nd ref="1"/></way>
  <way id="h"><nd ref="5"/><nd ref="6"/><nd ref="7"/><nd ref="8"/><nd ref="5"/></way>
  <way id="p"><nd ref="1"/><nd ref="2"/><nd ref="2.5"/></way>
  <relation id="100">
    <member type="way" ref="a" role="outer"/><member type="way" ref="b" role="outer"/>
    <member type="way" ref="h" role="inner"/>
    <tag k="type" v="multipolygon"/><tag k="building" v="train_station"/>
    <tag k="height" v="20"/><tag k="name" v="Test Hall"/>
  </relation>
</osm>"""


class Multipolygon(unittest.TestCase):
    def test_relation_tags_win_and_inner_rings_are_kept(self):
        nodes, ways, relations = stores(CROSS)
        buildings = relation_building_entries(relations, ways, nodes, min_span=0.0)
        self.assertEqual(len(buildings), 1)
        hall = buildings[0]
        self.assertEqual(hall["kind"], "train_station")
        self.assertEqual(hall["height"], 20.0)
        self.assertEqual(hall["name"], "Test Hall")
        self.assertEqual(hall["relation"], "100")
        self.assertEqual(len(hall["holes"]), 1)

    def test_member_ways_without_tags_are_still_assembled(self):
        # The ways carry no tags at all: only the relation says it is a building.
        nodes, ways, relations = stores(CROSS)
        self.assertEqual(ways["a"][1], {})
        outers, inners = assemble_multipolygon(relations["100"][0], ways, nodes)
        self.assertEqual(len(outers), 1)
        self.assertEqual(len(inners), 1)

    def test_unclosed_ring_is_rejected_not_closed(self):
        xml = CROSS.replace('<way id="b"><nd ref="3"/><nd ref="4"/><nd ref="1"/></way>',
                            '<way id="b"><nd ref="3"/><nd ref="4"/></way>')
        nodes, ways, relations = stores(xml)
        rejected = []
        buildings = relation_building_entries(relations, ways, nodes, min_span=0.0, rejected=rejected)
        self.assertEqual(buildings, [])
        self.assertIn("unclosed", rejected[0]["reason"])

    def test_missing_member_node_is_rejected(self):
        xml = CROSS.replace('<node id="4" lon="1" lat="2"/>', "")
        nodes, ways, relations = stores(xml)
        rejected = []
        relation_building_entries(relations, ways, nodes, min_span=0.0, rejected=rejected)
        self.assertTrue(rejected)
        self.assertIn("outside the fetch", rejected[0]["reason"])


class Parts(unittest.TestCase):
    def test_part_keeps_its_own_height(self):
        xml = """<osm>
          <node id="1" lon="0" lat="0"/><node id="2" lon="0.01" lat="0"/>
          <node id="3" lon="0.01" lat="0.01"/><node id="4" lon="0" lat="0.01"/>
          <way id="p"><nd ref="1"/><nd ref="2"/><nd ref="3"/><nd ref="4"/><nd ref="1"/>
            <tag k="building:part" v="yes"/><tag k="height" v="120"/></way>
        </osm>"""
        nodes, ways, _ = stores(xml)
        part = building_part_entry(nodes, ways["p"][0], ways["p"][1], min_span=0.0)
        self.assertIsNotNone(part)
        self.assertTrue(part["part"])
        self.assertEqual(part["height"], 120.0)
        self.assertEqual(part["kind"], "yes")

    def test_shell_covered_by_parts_is_dropped(self):
        shell = {"pts": [[0, 0], [0.01, 0], [0.01, 0.01], [0, 0.01], [0, 0]], "kind": "yes", "height": 10}
        part = {"pts": [[0, 0], [0.01, 0], [0.01, 0.01], [0, 0.01], [0, 0]], "kind": "yes", "height": 30, "part": True}
        self.assertEqual(covered_by_parts([shell, part], [part]), {0})
        far = {"pts": [[5, 5], [5.01, 5], [5.01, 5.01], [5, 5.01], [5, 5]], "kind": "yes", "part": True}
        self.assertEqual(covered_by_parts([shell], [far]), set())

    def test_roof_part_is_a_canopy(self):
        xml = """<osm>
          <node id="1" lon="0" lat="0"/><node id="2" lon="0.01" lat="0"/>
          <node id="3" lon="0.01" lat="0.01"/><node id="4" lon="0" lat="0.01"/>
          <way id="p"><nd ref="1"/><nd ref="2"/><nd ref="3"/><nd ref="4"/><nd ref="1"/>
            <tag k="building:part" v="roof"/><tag k="height" v="6"/></way>
        </osm>"""
        nodes, ways, _ = stores(xml)
        part = building_part_entry(nodes, ways["p"][0], ways["p"][1], min_span=0.0)
        self.assertTrue(part["canopy"])


class Underground(unittest.TestCase):
    def test_negative_layer_and_tunnel_are_underground(self):
        self.assertTrue(is_underground({"layer": "-2"}))
        self.assertTrue(is_underground({"level": "-4"}))
        self.assertTrue(is_underground({"tunnel": "yes"}))
        self.assertTrue(is_underground({"location": "underground"}))
        self.assertFalse(is_underground({"layer": "1"}))
        self.assertFalse(is_underground({}))

    def test_building_passage_is_a_surface_route(self):
        # A passage through a building is at ground level; only a real tunnel is below.
        self.assertTrue(is_underground({"tunnel": "building_passage"}))
        self.assertFalse(is_underground({"tunnel": "building_passage"}, passage_counts=False))

    def test_tag_level_parses(self):
        self.assertEqual(tag_level({"layer": "-3"}), -3.0)
        self.assertIsNone(tag_level({}))
        self.assertEqual(tag_level({}, -1.0), -1.0)


class Signals(unittest.TestCase):
    def test_keeps_only_surface_signals(self):
        nodes, ways, _ = stores("""<osm>
          <node id="1" lon="1" lat="1"><tag k="railway" v="switch"/></node>
          <node id="2" lon="2" lat="2"><tag k="railway" v="signal"/></node>
          <node id="3" lon="3" lat="3"><tag k="railway" v="switch"/></node>
          <node id="4" lon="4" lat="4"><tag k="railway" v="signal"/></node>
          <way id="a"><nd ref="1"/><nd ref="3"/>
            <tag k="railway" v="rail"/><tag k="layer" v="0"/></way>
          <way id="b"><nd ref="2"/><nd ref="3"/>
            <tag k="railway" v="rail"/><tag k="layer" v="-1"/><tag k="tunnel" v="yes"/></way>
        </osm>""")
        kept = surface_signals(nodes, ways)
        # Node 2 belongs only to an underground way, so it is not a surface feature. Node 3 is
        # shared with a surface way and stays; node 4 is used by no way (a standalone signal).
        self.assertEqual([s["pt"] for s in kept], [[1.0, 1.0], [3.0, 3.0], [4.0, 4.0]])


class PlatformEdges(unittest.TestCase):
    def test_builds_an_island_from_an_edge_line(self):
        ring = strip_polygon([[0.0, 0.0], [0.001, 0.0]], half_width_m=2.0)
        self.assertGreaterEqual(len(ring), 4)
        self.assertEqual(ring[0], ring[-1])
        # Both sides of the line, roughly 2 m out.
        self.assertTrue(any(p[1] > 0 for p in ring))
        self.assertTrue(any(p[1] < 0 for p in ring))

    def test_groups_edges_by_ref_and_skips_underground(self):
        nodes, ways, _ = stores("""<osm>
          <node id="1" lon="1.0" lat="1.0"/><node id="2" lon="1.001" lat="1.0"/>
          <node id="3" lon="2.0" lat="2.0"/><node id="4" lon="2.001" lat="2.0"/>
          <way id="a"><nd ref="1"/><nd ref="2"/>
            <tag k="railway" v="platform_edge"/><tag k="ref" v="16"/></way>
          <way id="b"><nd ref="3"/><nd ref="4"/>
            <tag k="railway" v="platform_edge"/><tag k="ref" v="1"/>
            <tag k="layer" v="-2"/></way>
        </osm>""")
        out = platform_edge_polygons(nodes, ways)
        self.assertEqual([p["ref"] for p in out], ["16"])
        self.assertTrue(out[0]["closed"])


if __name__ == "__main__":
    unittest.main()
