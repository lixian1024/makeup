import unittest,sys,math
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from face_geometry import ordered_cycle,measure_projected,project_to_report

class GeometryTests(unittest.TestCase):
 def fixture(self):
  return {'oval':[(0,0),(100,-50),(200,0),(200,200),(100,250),(0,200)],'eye_a':[(35,50),(75,50),(75,70),(35,70)],'eye_b':[(115,50),(155,50),(155,70),(115,70)],'lips':[(70,150),(130,150),(130,170),(70,170)]}
 def test_official_edges_order_a_closed_cycle_without_losing_vertices(self):
  ids=ordered_cycle([(3,1),(2,4),(1,2),(4,3)])
  self.assertEqual(ids,[1,2,4,3]);self.assertEqual(len(set(ids)),4)
 def test_disconnected_or_branching_contours_are_rejected(self):
  for edges in [[(1,2),(2,3)],[(1,2),(2,3),(3,1),(3,4)],[(1,2),(2,3),(3,1),(4,5),(5,6),(6,4)]]:
   with self.assertRaises(ValueError):ordered_cycle(edges)
 def test_calculations_have_hand_checked_pixel_basis(self):
  m=measure_projected(**self.fixture())
  self.assertAlmostEqual(m['outline_height_width'],1.5)
  self.assertAlmostEqual(m['eye_gap_mean_eye_width'],1.0)
  self.assertAlmostEqual(m['mouth_width_outline_width'],.3)
 def test_ratios_ignore_translation_scale_and_image_roll(self):
  a=math.radians(27);f=self.fixture()
  transformed={k:[((x*math.cos(a)-y*math.sin(a))*2.5+431,(x*math.sin(a)+y*math.cos(a))*2.5+217) for x,y in pts] for k,pts in f.items()}
  m=measure_projected(**transformed)
  self.assertAlmostEqual(m['outline_height_width'],1.5)
  self.assertAlmostEqual(m['eye_gap_mean_eye_width'],1.0)
  self.assertAlmostEqual(m['mouth_width_outline_width'],.3)
  self.assertAlmostEqual(m['eye_line_roll_degrees'],27)
 def test_degenerate_or_nonfinite_landmarks_do_not_create_ratios(self):
  for changes in [{'eye_b':self.fixture()['eye_a']},{'oval':[(1,1)]*4},{'lips':[(float('nan'),0)]}]:
   with self.assertRaises(ValueError):measure_projected(**(self.fixture()|changes))
 def test_source_coordinates_map_after_crop_and_proportional_resize(self):
  points=project_to_report([(170,385),(854,1357),(512,871)],(170,385,854,1357),(64,363,760,1080))
  self.assertEqual(points,[(64,363),(824,1443),(444,903)])
 def test_anisotropic_photo_scaling_is_rejected(self):
  with self.assertRaises(ValueError):project_to_report([(10,10)],(0,0,100,100),(0,0,200,300))
if __name__=='__main__':unittest.main()
