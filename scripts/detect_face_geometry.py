"""Local, single-photo MediaPipe report prototype. No network or paid API calls."""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import time

os.environ.setdefault('MPLCONFIGDIR', '/private/tmp/makeup-face-mpl')
import mediapipe as mp
import numpy as np
from PIL import Image, ImageDraw, ImageOps
from mediapipe.tasks.python.vision.face_landmarker import FaceLandmarksConnections
from face_geometry import ordered_cycle, measure_projected, project_to_report


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--input', type=Path, required=True)
    parser.add_argument('--model', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    source = ImageOps.exif_transpose(Image.open(args.input)).convert('RGB')
    w, h = source.size
    options = mp.tasks.vision.FaceLandmarkerOptions(
        base_options=mp.tasks.BaseOptions(model_asset_path=str(args.model), delegate=mp.tasks.BaseOptions.Delegate.CPU),
        num_faces=2, min_face_detection_confidence=.7, min_face_presence_confidence=.7,
        output_face_blendshapes=False, output_facial_transformation_matrixes=False)
    durations, samples = [], []
    def detect(image):
        return detector.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.array(image)))
    with mp.tasks.vision.FaceLandmarker.create_from_options(options) as detector:
        for _ in range(3):
            start = time.perf_counter()
            result = detect(source)
            durations.append(time.perf_counter()-start)
            if len(result.face_landmarks) != 1:
                raise ValueError('Expected exactly one face; no overlay created')
            samples.append([(p.x*w, p.y*h) for p in result.face_landmarks[0]])
        blank_count = len(detect(Image.new('RGB', (w,h), '#dddddd')).face_landmarks)
        pair = Image.new('RGB', (w*2,h))
        pair.paste(source,(0,0)); pair.paste(source,(w,0))
        pair_count = len(detect(pair).face_landmarks)
        if blank_count != 0 or pair_count != 2:
            raise ValueError(f'Detector controls failed: blank={blank_count}, pair={pair_count}')
    points = samples[0]
    def edges(name):
        return [(p.start,p.end) for p in getattr(FaceLandmarksConnections,name)]
    oval_ids = ordered_cycle(edges('FACE_LANDMARKS_FACE_OVAL'))
    def region(name):
        return [points[i] for i in sorted({i for e in edges(name) for i in e})]
    oval = [points[i] for i in oval_ids]
    eye_a,eye_b,lips = [region('FACE_LANDMARKS_'+s) for s in ('LEFT_EYE','RIGHT_EYE','LIPS')]
    metrics = measure_projected(oval,eye_a,eye_b,lips)
    crop = (170,385,854,1357)
    report_points = project_to_report(oval,crop,(64,363,760,1080))
    error = max(math.dist(a,b) for sample in samples[1:] for a,b in zip(samples[0],sample))
    result = {
        'engine':'MediaPipe Face Landmarker', 'package_version':mp.__version__,
        'model_sha256':hashlib.sha256(args.model.read_bytes()).hexdigest(),
        'source_sha256':hashlib.sha256(args.input.read_bytes()).hexdigest(),
        'source_size':[w,h], 'faces':1, 'detected_landmark_count':len(points),
        'outline_landmark_count':len(oval), 'outline_indices':oval_ids,
        'outline_source_pixels':oval, 'outline_report_pixels':report_points,
        'projected_metrics':metrics, 'repeat_max_delta_source_pixels':error,
        'detection_seconds':durations, 'controls':{'blank_faces':blank_count,'two_photo_faces':pair_count},
        'limitations':['2D image projection only; no millimetres or camera calibration',
                        'Eye-line roll normalized; yaw/pitch and lens distortion remain',
                        'Forehead oval is not the hairline; occluded edges are model estimates'],
        'photo_uploads':0, 'paid_model_calls':0,
    }
    (args.output/'result.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
    contour = dict(source_crop_size=[684,972], source_crop_box=list(crop),
                   points=[[x-crop[0],y-crop[1]] for x,y in oval], closed=True,
                   anchor_indices=list(range(0,len(oval),3)),
                   placement_method='MediaPipe automatic source-image landmarks; no manual coordinate adjustment',
                   interpolation='detected_polyline', metrics=metrics,
                   detected_landmark_count=len(points), source_sha256=result['source_sha256'],
                   model_sha256=result['model_sha256'])
    (args.output/'contour.json').write_text(json.dumps(contour,ensure_ascii=False,indent=2)+'\n')
    # Visual QA on unchanged source pixels: detected oval and eyes/lips.
    qa=source.copy();d=ImageDraw.Draw(qa)
    d.line(oval+[oval[0]],fill='#f9f9ef',width=2)
    for x,y in oval:d.ellipse((x-2,y-2,x+2,y+2),fill='#fff9c2')
    for name in ('LEFT_EYE','RIGHT_EYE','LIPS'):
        for a,b in edges('FACE_LANDMARKS_'+name):d.line([points[a],points[b]],fill='#8be7db',width=2)
    qa.save(args.output/'landmark-check.png')
    print(json.dumps({k:v for k,v in result.items() if not k.startswith('outline_')},ensure_ascii=False))


if __name__=='__main__': main()
