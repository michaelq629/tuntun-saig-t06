import argparse
import base64
import json
import os
from itertools import product

import numpy as np
from joblib import Parallel, delayed
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupKFold

POOL_SETS = ['cover', 'bundle', 'hanfu', 'cosplay', 'hatmask', 'ethnic', 'veil', 'normal', 'holdout', 'holdout2', 'holdout3', 'holdout4']
RED_LINE_KINDS = {'veil', 'ethnic', 'hanfu'}
ZERO_FP_KINDS = RED_LINE_KINDS | {'helmet'}
REQUIRED_CROPS = {'head', 'body', 'face', 'torso'}
FEATURE_SETS = {
    'cover': [('head',), ('head', 'mirrored'), ('face',), ('head', 'face')],
    'bundle': [('body',), ('body', 'mirrored'), ('torso',), ('body', 'torso')],
}
ZERO_SHOT_CROP = {'cover': 'head', 'bundle': 'body'}
PROMPT_GROUP = {'cover': 'head', 'bundle': 'body'}
ALPHAS = {'cover': [0.0, 0.3], 'bundle': [0.0, 0.4]}
C_GRID = [3.0, 10.0, 30.0, 100.0]
COCO_WEIGHTS = [0.0, 1.0]
FOLDS = 10
FP_CAP = 0.04
REPORT_CAPS = [0.02, 0.03, 0.04, 0.05, 0.06, 0.08]
THRESHOLDS = np.round(np.arange(0.30, 0.9951, 0.005), 3)
SHORTLIST = 4


def decode(s):
    return np.frombuffer(base64.b64decode(s), dtype=np.float32)


def decoded_persons(persons):
    return [{k: decode(v) for k, v in p.items() if isinstance(v, str)} for p in persons]


def is_complete(entry):
    return bool(entry) and bool(entry['persons']) and all(REQUIRED_CROPS <= set(p) for p in entry['persons'])


def load_images(feats, samples_dir, coco_list):
    images = []
    for set_name in POOL_SETS:
        index = json.load(open(os.path.join(samples_dir, set_name, 'index.json')))
        for item in index['items']:
            entry = feats.get(f"{set_name}/{item['file']}")
            if is_complete(entry):
                images.append({'key': f"{set_name}/{item['file']}", 'kind': item['kind'], 'label': item['label'],
                               'group': f"{item['kind']}|{item['zh']}", 'coco': False, 'persons': decoded_persons(entry['persons'])})
    for item in coco_list['items']:
        entry = feats.get(f"coco/{item['file']}")
        if is_complete(entry):
            images.append({'key': f"coco/{item['file']}", 'kind': f"coco-{item['cat']}", 'label': None,
                           'group': f"coco|{item['id']}", 'coco': True, 'persons': decoded_persons(entry['persons'])})
    return images


def zero_shot_logit(embedding, prompts, positive):
    vectors = np.array([p['v'] for p in prompts], dtype=np.float32)
    logits = 100.0 * vectors @ embedding
    probs = np.exp(logits - logits.max())
    probs /= probs.sum()
    p = float(np.clip(probs[[i for i, q in enumerate(prompts) if q['k'] == positive]].sum(), 1e-6, 1 - 1e-6))
    return np.log(p / (1 - p))


def person_features(person, crops):
    return np.concatenate([person[c] for c in crops])


def mirrored_features(person, crops):
    return np.concatenate([person[f'{c}Mirrored'] for c in crops])


def training_rows(task, images, crops, use_mirrored, coco_weight):
    rows, labels, weights = [], [], []
    for image in images:
        if image['coco'] and coco_weight == 0:
            continue
        weight = coco_weight if image['coco'] else 1.0
        persons = image['persons'][:1] if image['label'] == task else image['persons']
        target = 1 if image['label'] == task else 0
        for rank, person in enumerate(persons):
            rows.append(person_features(person, crops)); labels.append(target); weights.append(weight)
            if use_mirrored and rank == 0 and f'{crops[0]}Mirrored' in person:
                rows.append(mirrored_features(person, crops)); labels.append(target); weights.append(weight)
    labels = np.array(labels)
    weights = np.array(weights)
    total = weights.sum()
    for value in (0, 1):
        weights[labels == value] *= total / (2 * weights[labels == value].sum())
    return np.array(rows), labels, weights


def fit(task, images, crops, use_mirrored, coco_weight, c_value):
    x, y, w = training_rows(task, images, crops, use_mirrored, coco_weight)
    model = LogisticRegression(C=c_value, max_iter=3000)
    model.fit(x, y, sample_weight=w)
    return model


def person_logits(model, image, crops):
    return model.decision_function(np.array([person_features(p, crops) for p in image['persons']]))


def run_fold(task, images, train_idx, test_idx, crops, use_mirrored, coco_weight, c_value):
    model = fit(task, [images[i] for i in train_idx], crops, use_mirrored, coco_weight, c_value)
    return {images[i]['key']: person_logits(model, images[i], crops) for i in test_idx}


def image_scores(task, images, logits_by_key, zero_shot, alpha):
    scores = np.empty(len(images))
    for i, image in enumerate(images):
        z = alpha * zero_shot[task][image['key']] + (1 - alpha) * logits_by_key[image['key']]
        scores[i] = (1 / (1 + np.exp(-z))).max()
    return scores


def recall_at_caps(scores, positives, negatives):
    out = {}
    for cap in REPORT_CAPS:
        best = 0
        for t in THRESHOLDS:
            if (scores[negatives] >= t).mean() <= cap:
                best = max(best, int((scores[positives] >= t).sum()))
        out[str(cap)] = best
    return out


def config_name(config):
    crops, use_mirrored, coco_weight, c_value, alpha = config
    return f"{'+'.join(crops)}{'·mirror' if use_mirrored else ''}|coco{coco_weight:g}|C{c_value:g}|a{alpha:g}"


def joint_search(images, cover_scores, bundle_scores, cap, zero_fp_kinds):
    labels = np.array([im['label'] or '' for im in images])
    synthetic_negative = np.array([not im['coco'] and not im['label'] for im in images])
    red_line = np.array([im['kind'] in zero_fp_kinds and not im['label'] for im in images])
    cover_pos, bundle_pos = labels == 'cover', labels == 'bundle'
    n_negative = synthetic_negative.sum()
    best = None
    for tc in THRESHOLDS:
        cover_flag = cover_scores >= tc
        for tb in THRESHOLDS:
            flagged = cover_flag | (bundle_scores >= tb)
            fp = int((flagged & synthetic_negative).sum())
            if fp / n_negative > cap or (flagged & red_line).any():
                continue
            hits = int((cover_flag & cover_pos).sum() + ((bundle_scores >= tb) & bundle_pos).sum())
            key = (hits, -fp)
            if best is None or key > best[0]:
                best = (key, float(tc), float(tb), hits, fp)
    return best


def operating_point(images, cover_scores, bundle_scores, tc, tb):
    synthetic_negative = [i for i, im in enumerate(images) if not im['coco'] and not im['label']]
    coco = [i for i, im in enumerate(images) if im['coco']]
    flagged = lambda i: cover_scores[i] >= tc or bundle_scores[i] >= tb
    per_kind = {}
    for i in synthetic_negative + coco:
        kind = images[i]['kind']
        total, wrong = per_kind.get(kind, (0, 0))
        per_kind[kind] = (total + 1, wrong + int(flagged(i)))
    cover_pos = [i for i, im in enumerate(images) if im['label'] == 'cover']
    bundle_pos = [i for i, im in enumerate(images) if im['label'] == 'bundle']
    return {
        'thresholds': {'cover': tc, 'bundle': tb},
        'cover': f"{sum(cover_scores[i] >= tc for i in cover_pos)}/{len(cover_pos)}",
        'bundle': f"{sum(bundle_scores[i] >= tb for i in bundle_pos)}/{len(bundle_pos)}",
        'falseAlarms': f"{sum(flagged(i) for i in synthetic_negative)}/{len(synthetic_negative)}",
        'cocoFalseAlarms': f"{sum(flagged(i) for i in coco)}/{len(coco)}",
        'perKind': {k: f'{w}/{t}' for k, (t, w) in sorted(per_kind.items())},
        'falseAlarmImages': [f"{images[i]['key']} c{cover_scores[i]:.3f} b{bundle_scores[i]:.3f}" for i in synthetic_negative if flagged(i)],
        'missedImages': [f"{images[i]['key']} {images[i]['label']} c{cover_scores[i]:.3f} b{bundle_scores[i]:.3f}"
                         for i in cover_pos + bundle_pos
                         if (images[i]['label'] == 'cover' and cover_scores[i] < tc) or (images[i]['label'] == 'bundle' and bundle_scores[i] < tb)],
    }


def deployable_head(task, images, config):
    crops, use_mirrored, coco_weight, c_value, alpha = config
    model = fit(task, images, crops, use_mirrored, coco_weight, c_value)
    return {'crops': list(crops), 'mirroredTraining': use_mirrored, 'cocoWeight': coco_weight, 'C': c_value, 'alpha': alpha,
            'w': [round(float(v), 6) for v in model.coef_[0]], 'b': round(float(model.intercept_[0]), 6)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--feats', required=True)
    parser.add_argument('--samples', required=True)
    parser.add_argument('--coco', required=True)
    parser.add_argument('--prompts', required=True)
    parser.add_argument('--out', required=True)
    parser.add_argument('--jobs', type=int, default=8)
    args = parser.parse_args()

    feats = json.load(open(args.feats))
    prompts = json.load(open(args.prompts))
    images = load_images(feats, args.samples, json.load(open(args.coco)))
    has_mirrored = any('headMirrored' in im['persons'][0] for im in images)
    print('images', len(images), 'coco', sum(im['coco'] for im in images), 'mirrored', has_mirrored, flush=True)

    zero_shot = {task: {im['key']: np.array([zero_shot_logit(p[ZERO_SHOT_CROP[task]], prompts[PROMPT_GROUP[task]], task) for p in im['persons']])
                        for im in images} for task in ('cover', 'bundle')}
    folds = list(GroupKFold(n_splits=FOLDS).split(images, groups=[im['group'] for im in images]))
    labels = np.array([im['label'] or '' for im in images])
    synthetic_negative = np.array([not im['coco'] and not im['label'] for im in images])

    table, cv_scores = [], {}
    for task in ('cover', 'bundle'):
        positives = labels == task
        fits = [(crops[:1] if 'mirrored' in crops else crops, 'mirrored' in crops, cw, c)
                for crops, cw, c in product(FEATURE_SETS[task], COCO_WEIGHTS, C_GRID)
                if not ('mirrored' in crops and not has_mirrored)]
        jobs = [(fi, k) for fi in range(len(fits)) for k in range(FOLDS)]
        results = Parallel(n_jobs=args.jobs, prefer='threads')(delayed(run_fold)(task, images, folds[k][0], folds[k][1], *fits[fi]) for fi, k in jobs)
        merged = [{} for _ in fits]
        for (fi, _), part in zip(jobs, results):
            merged[fi].update(part)
        for fi, (crops, use_mirrored, cw, c) in enumerate(fits):
            for alpha in ALPHAS[task]:
                config = (crops, use_mirrored, cw, c, alpha)
                scores = image_scores(task, images, merged[fi], zero_shot, alpha)
                caps = recall_at_caps(scores, positives, synthetic_negative)
                cv_scores[(task, config)] = scores
                table.append({'task': task, 'config': config_name(config), 'recallAtFpCap': caps, 'positives': int(positives.sum()),
                              'rank': sum(caps[str(c)] for c in (0.02, 0.03, 0.04, 0.05))})
        print(task, 'done', len(fits), 'fits', flush=True)

    rank_of = {(r['task'], r['config']): r['rank'] for r in table}

    def shortlist(task):
        configs = [cfg for (t, cfg) in cv_scores if t == task]
        configs.sort(key=lambda cfg: -rank_of[(task, config_name(cfg))])
        return configs[:SHORTLIST]

    cover_short, bundle_short = shortlist('cover'), shortlist('bundle')
    pairs, zero_fp_kinds = [], ZERO_FP_KINDS
    for kinds in (ZERO_FP_KINDS, RED_LINE_KINDS):
        for cc, bc in product(cover_short, bundle_short):
            found = joint_search(images, cv_scores[('cover', cc)], cv_scores[('bundle', bc)], FP_CAP, kinds)
            if found:
                pairs.append({'cover': cc, 'bundle': bc, 'tc': found[1], 'tb': found[2], 'hits': found[3], 'fp': found[4]})
        if pairs:
            zero_fp_kinds = kinds
            break
    pairs.sort(key=lambda p: (-p['hits'], p['fp']))
    chosen = pairs[0]

    curve = []
    for cap in REPORT_CAPS:
        found = joint_search(images, cv_scores[('cover', chosen['cover'])], cv_scores[('bundle', chosen['bundle'])], cap, zero_fp_kinds)
        if found:
            curve.append({'fpCap': cap, **operating_point(images, cv_scores[('cover', chosen['cover'])], cv_scores[('bundle', chosen['bundle'])], found[1], found[2])})

    baseline_cover = (('head',), False, 0.0, 10.0, 0.0)
    baseline_bundle = (('body',), False, 0.0, 10.0, 0.4)
    baseline = operating_point(images, cv_scores[('cover', baseline_cover)], cv_scores[('bundle', baseline_bundle)], 0.85, 0.85)

    heads = {'cover': {config_name(c): deployable_head('cover', images, c) for c in cover_short},
             'bundle': {config_name(c): deployable_head('bundle', images, c) for c in bundle_short}}
    chosen_point = operating_point(images, cv_scores[('cover', chosen['cover'])], cv_scores[('bundle', chosen['bundle'])], chosen['tc'], chosen['tb'])
    out = {
        'rule': f'grouped {FOLDS}-fold CV over the pool (unseen test 5 not included); per task shortlist by recall at 1-4% FP; '
                f'pair and thresholds maximise detections with synthetic-negative FP <= {FP_CAP:.0%} and 0 red-line FP',
        'images': len(images), 'coco': sum(im['coco'] for im in images), 'zeroFalseAlarmKinds': sorted(zero_fp_kinds),
        'chosen': {**chosen_point, 'coverConfig': config_name(chosen['cover']), 'bundleConfig': config_name(chosen['bundle'])},
        'baselineLiveEquivalent': baseline,
        'pairs': [{**p, 'cover': config_name(p['cover']), 'bundle': config_name(p['bundle'])} for p in pairs],
        'curve': curve,
        'table': sorted(table, key=lambda r: (r['task'], -r['rank'])),
        'heads': heads,
        'cvScores': {f'{t}|{config_name(c)}': {im['key']: round(float(s), 4) for im, s in zip(images, v)}
                     for (t, c), v in cv_scores.items() if c in (chosen['cover'], chosen['bundle'], baseline_cover, baseline_bundle)},
    }
    json.dump(out, open(args.out, 'w'))
    print(json.dumps({k: out[k] for k in ('chosen', 'baselineLiveEquivalent')}, ensure_ascii=False, indent=1)[:4000])


if __name__ == '__main__':
    main()
