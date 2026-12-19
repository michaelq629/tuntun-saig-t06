import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { httpError } from './http.mjs';

export const SAMPLE_SETS = ['surge', 'queue', 'perf', 'normal5'];
const SAMPLE_NAME = /^[a-z0-9_]+\/[a-z0-9_]+\.jpg$/;
const SET_NAME = /^[a-z0-9_]+$/;
const IDLE_POLL_MS = 300;

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

export function readSampleSets(samplesDir) {
  const sets = {};
  for (const name of SAMPLE_SETS) {
    const index = readJson(path.join(samplesDir, name, 'index.json'));
    if (index) sets[name] = index;
  }
  return sets;
}

export function createSampleCache({ samplesDir, dataDir, cfg, analyze, pending }) {
  const machineId = crypto.createHash('sha256').update(`gather:${os.hostname()}`).digest('hex').slice(0, 12);
  const cacheFile = path.join(dataDir, `sample-cache-${cfg.denseSwitch}-${cfg.probeSide}-${cfg.densityMaxSide}.json`);
  const cache = new Map(readJson(cacheFile) || []);
  const save = () => fs.writeFile(cacheFile, JSON.stringify([...cache]), (error) => {
    if (error) console.error(`样例缓存写入失败 / sample cache not saved: ${error.message}`);
  });
  const isTimedHere = (entry) => entry && entry.measuredOn === machineId;
  const withoutMachine = (entry, cached) => {
    const result = { ...entry, cached };
    delete result.measuredOn;
    return result;
  };

  function keyOf(name, options) {
    let version = '';
    try {
      const stat = fs.statSync(path.join(samplesDir, name));
      version = `${stat.size}-${Math.round(stat.mtimeMs / 1000)}`;
    } catch {
      version = 'missing';
    }
    return `${name}@${version}|${options.mode}|${options.maxSide || ''}|${options.boxes}`;
  }

  async function analyzeSample(name, options, { nocache = false, allowStale = false } = {}) {
    const file = path.join(samplesDir, name);
    if (!SAMPLE_NAME.test(name) || !fs.existsSync(file)) throw httpError(404, '没有这个示例 / unknown sample');
    const key = keyOf(name, options);
    const old = cache.get(key);
    if (!nocache && old && (isTimedHere(old) || allowStale)) return withoutMachine(old, true);
    const result = { ...(await analyze(fs.readFileSync(file), options)), measuredOn: machineId };
    if (!isTimedHere(old) || result.ms.total < old.ms.total) {
      cache.set(key, result);
      save();
    }
    return withoutMachine(result, false);
  }

  async function analyzeSet(set, options) {
    if (!SET_NAME.test(set) || !SAMPLE_SETS.includes(set) || !fs.existsSync(path.join(samplesDir, set, 'index.json'))) {
      throw httpError(404, '没有这组示例 / unknown set');
    }
    const files = fs.readdirSync(path.join(samplesDir, set)).filter((f) => f.endsWith('.jpg')).sort();
    const frames = [];
    for (const file of files) frames.push(await analyzeSample(`${set}/${file}`, options, { allowStale: true }));
    return { set, frames };
  }

  async function warmUp(options) {
    const waitUntilIdle = async () => {
      while (pending() > 0) await new Promise((resolve) => setTimeout(resolve, IDLE_POLL_MS));
    };
    let retimed = 0;
    for (const set of SAMPLE_SETS) {
      const dir = path.join(samplesDir, set);
      if (!fs.existsSync(dir)) continue;
      for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.jpg')).sort()) {
        const name = `${set}/${file}`;
        if (isTimedHere(cache.get(keyOf(name, options)))) continue;
        await waitUntilIdle();
        await analyzeSample(name, options, { nocache: true });
        retimed++;
      }
    }
    return retimed;
  }

  return { analyzeSample, analyzeSet, warmUp, size: () => cache.size };
}
