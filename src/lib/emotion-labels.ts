/**
 * Map API / model spellings to canonical keys and human-readable labels
 * (e.g. happiness → Happy, HAPPY → Happy).
 */

const SYNONYM_TO_CANONICAL: Record<string, string> = {
  happy: "happy",
  happiness: "happy",
  smile: "happy",
  smiling: "happy",

  sad: "sad",
  sadness: "sad",
  unhappy: "sad",

  angry: "angry",
  anger: "angry",
  mad: "angry",

  fear: "fear",
  fearful: "fear",
  scared: "fear",
  afraid: "fear",

  surprise: "surprise",
  surprised: "surprise",

  disgust: "disgust",
  disgusted: "disgust",

  neutral: "neutral",
  neutrals: "neutral",
  calm: "neutral",

  contempt: "contempt",
  contemptuous: "contempt",

  unknown: "unknown",
};

const CANONICAL_TO_DISPLAY: Record<string, string> = {
  happy: "Happy",
  sad: "Sad",
  angry: "Angry",
  fear: "Fear",
  surprise: "Surprise",
  disgust: "Disgust",
  neutral: "Neutral",
  contempt: "Contempt",
  unknown: "Unknown",
};

function slug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/-/g, "_")
    .replace(/\s+/g, "_");
}

/** Collapse synonyms to a stable key for voting and charts */
export function normalizeEmotionKey(raw: string): string {
  const s = slug(raw);
  return SYNONYM_TO_CANONICAL[s] ?? s;
}

/** User-facing label for a canonical (or slug) key */
export function formatEmotionLabel(key: string): string {
  const c = normalizeEmotionKey(key);
  if (CANONICAL_TO_DISPLAY[c]) return CANONICAL_TO_DISPLAY[c];
  return c
    .split("_")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}
