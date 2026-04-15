/**
 * Best-effort parsing of Roboflow workflow serialized_output_data for
 * emotion + tracking outputs (shapes vary by workflow version).
 */

import { formatEmotionLabel, normalizeEmotionKey } from "./emotion-labels";

export type EmotionFramePoint = {
  index: number;
  t: number;
  peopleCount: number;
  /**
   * Averaged model confidence per canonical emotion (0–1), across faces in frame.
   * Used for charts/bars as “how confident is each emotion right now”.
   */
  distribution: Record<string, number>;
  /** Canonical key with highest average confidence */
  topEmotion: string | null;
  /** Human-readable label for topEmotion, e.g. "Happy" */
  topEmotionLabel: string | null;
  /** One display label per detected face, in order (e.g. ["Happy", "Neutral"]) */
  perPersonEmotions: string[];
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function countFromTracked(value: unknown): number | null {
  if (value == null) return null;
  if (Array.isArray(value)) return value.length;
  if (!isRecord(value)) return null;
  if (Array.isArray(value.predictions)) return value.predictions.length;
  if (Array.isArray(value.detections)) return value.detections.length;
  if (Array.isArray(value.tracks)) return value.tracks.length;
  if (typeof value.count === "number") return value.count;
  return null;
}

function extractScores(item: unknown): Record<string, number> | null {
  if (item == null || typeof item !== "object") return null;
  const o = item as Record<string, unknown>;

  const tryNormalize = (raw: unknown): Record<string, number> | null => {
    if (!isRecord(raw)) return null;
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw)) {
      if (typeof v === "number" && Number.isFinite(v)) {
        const key = String(k).trim();
        if (key) out[key] = v;
      }
    }
    return Object.keys(out).length ? out : null;
  };

  const nested =
    tryNormalize(o.predictions) ??
    tryNormalize(o.emotions) ??
    tryNormalize(o.classification) ??
    tryNormalize(o.scores) ??
    tryNormalize(o.probabilities);

  if (nested) return nested;

  if (typeof o.class === "string" && typeof o.confidence === "number") {
    return { [o.class]: o.confidence };
  }
  if (typeof o.label === "string" && typeof o.confidence === "number") {
    return { [o.label]: o.confidence };
  }
  if (typeof o.class_name === "string" && typeof o.confidence === "number") {
    return { [o.class_name]: o.confidence };
  }

  return null;
}

/** Roboflow sometimes returns LLM-style fenced JSON strings in `emotion_predictions[]`. */
function parseJsonFromEmbeddedString(s: string): unknown {
  let t = s.trim();
  const fenced = /^```(?:json)?\s*\r?\n?([\s\S]*?)\r?\n?```/m.exec(t);
  if (fenced) t = fenced[1].trim();
  return JSON.parse(t);
}

function numberish(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * One emotion prediction entry: object with scores, or string like
 * ```json\n{"class_name":"Neutral","confidence":0.62}\n```
 */
function extractEmotionScoresFromItem(item: unknown): Record<string, number> | null {
  const direct = extractScores(item);
  if (direct) return direct;

  if (typeof item === "string") {
    try {
      const parsed = parseJsonFromEmbeddedString(item) as unknown;
      if (!isRecord(parsed)) return null;
      const name =
        typeof parsed.class_name === "string"
          ? parsed.class_name
          : typeof parsed.class === "string"
            ? parsed.class
            : typeof parsed.label === "string"
              ? parsed.label
              : null;
      const conf = numberish(parsed.confidence);
      if (name != null && conf != null) {
        return { [name]: conf };
      }
      return extractScores(parsed);
    } catch {
      return null;
    }
  }

  return null;
}

function dominantFromScores(scores: Record<string, number>): string | null {
  let best: string | null = null;
  let bestVal = -Infinity;
  for (const [k, v] of Object.entries(scores)) {
    if (v > bestVal) {
      bestVal = v;
      best = k;
    }
  }
  return best;
}

/** Map raw scores to canonical keys and 0–1 probabilities */
function toUnitProbabilities(
  scores: Record<string, number>
): Record<string, number> {
  const merged: Record<string, number> = {};
  for (const [raw, v] of Object.entries(scores)) {
    if (!Number.isFinite(v)) continue;
    const k = normalizeEmotionKey(raw);
    merged[k] = v;
  }
  const vals = Object.values(merged);
  if (vals.length === 0) return {};
  const hi = Math.max(...vals);
  const lo = Math.min(...vals);
  if (hi <= 1.001 && lo >= -0.001) {
    return merged;
  }
  if (hi <= 100 && lo >= 0 && hi > 1) {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(merged)) {
      out[k] = v / 100;
    }
    return out;
  }
  const keys = Object.keys(merged);
  const exps = keys.map((k) => Math.exp(merged[k]));
  const s = exps.reduce((a, b) => a + b, 0);
  if (s > 0 && Number.isFinite(s)) {
    const out: Record<string, number> = {};
    keys.forEach((k, i) => {
      out[k] = exps[i] / s;
    });
    return out;
  }
  return merged;
}

/** Mean probability vector across faces (canonical keys, 0–1) */
function averageProbabilities(
  perFace: Record<string, number>[]
): Record<string, number> {
  if (perFace.length === 0) return {};
  const keys = new Set<string>();
  for (const p of perFace) {
    for (const k of Object.keys(p)) keys.add(k);
  }
  const out: Record<string, number> = {};
  for (const k of keys) {
    let sum = 0;
    for (const p of perFace) {
      sum += p[k] ?? 0;
    }
    out[k] = sum / perFace.length;
  }
  return out;
}

/** Unwrap one level if workflow nests outputs under a single key */
export function unwrapSerializedOutput(
  raw: Record<string, unknown> | null | undefined
): Record<string, unknown> | null {
  if (!raw || !isRecord(raw)) return null;
  const keys = Object.keys(raw);
  if (keys.length === 1) {
    const inner = raw[keys[0]];
    if (isRecord(inner)) {
      if (
        "emotion_predictions" in inner ||
        "tracked_detections" in inner ||
        "emotions" in inner
      ) {
        return inner;
      }
    }
  }
  return raw;
}

export function parseEmotionFrame(
  serialized: Record<string, unknown> | null | undefined
): Omit<EmotionFramePoint, "index" | "t"> | null {
  const root = unwrapSerializedOutput(serialized);
  if (!root) return null;

  const emotionRaw =
    root.emotion_predictions ??
    root["emotion_predictions"] ??
    root.emotions;

  const trackedRaw =
    root.tracked_detections ??
    root["tracked_detections"] ??
    root.tracks;

  let people =
    countFromTracked(trackedRaw) ??
    (Array.isArray(emotionRaw) ? emotionRaw.length : null) ??
    0;

  const perFaceProbs: Record<string, number>[] = [];
  const perPersonEmotions: string[] = [];

  const pushPersonFromScores = (scores: Record<string, number>) => {
    const probs = toUnitProbabilities(scores);
    if (Object.keys(probs).length > 0) {
      perFaceProbs.push(probs);
      const dom = dominantFromScores(probs);
      if (dom) perPersonEmotions.push(formatEmotionLabel(dom));
    }
  };

  if (Array.isArray(emotionRaw)) {
    for (const item of emotionRaw) {
      const scores = extractEmotionScoresFromItem(item);
      if (scores) {
        pushPersonFromScores(scores);
      } else if (isRecord(item) && typeof item.emotion === "string") {
        const canonical = normalizeEmotionKey(item.emotion);
        perPersonEmotions.push(formatEmotionLabel(canonical));
      } else if (isRecord(item) && typeof item.label === "string") {
        const canonical = normalizeEmotionKey(item.label);
        perPersonEmotions.push(formatEmotionLabel(canonical));
      }
    }
    if (people === 0 && emotionRaw.length > 0) people = emotionRaw.length;
  } else if (emotionRaw && isRecord(emotionRaw)) {
    const scores = extractEmotionScoresFromItem(emotionRaw);
    if (scores) {
      pushPersonFromScores(scores);
    }
  } else if (typeof emotionRaw === "string") {
    const scores = extractEmotionScoresFromItem(emotionRaw);
    if (scores) {
      pushPersonFromScores(scores);
    }
  }

  if (people === 0 && perFaceProbs.length > 0) people = perFaceProbs.length;

  let distribution: Record<string, number> = averageProbabilities(perFaceProbs);

  if (Object.keys(distribution).length === 0 && people > 0) {
    distribution = { unknown: 1 };
  }

  let topEmotion: string | null = null;
  let topShare = -1;
  for (const [label, share] of Object.entries(distribution)) {
    if (share > topShare) {
      topShare = share;
      topEmotion = label;
    }
  }

  const topEmotionLabel =
    topEmotion != null ? formatEmotionLabel(topEmotion) : null;

  return {
    peopleCount: people,
    distribution,
    topEmotion,
    topEmotionLabel,
    perPersonEmotions,
  };
}
