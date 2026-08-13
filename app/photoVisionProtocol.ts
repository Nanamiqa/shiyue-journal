export type NormalizedPoint = { x: number; y: number; confidence: number };

export type NormalizedBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type PhotoVisionAnalysis = {
  id: string;
  summary: string;
  scene: string;
  activity: string;
  subjects: string[];
  details: string[];
  moodTags: string[];
  visibleText: string[];
  peopleCount: number;
  timeOfDay: "unknown" | "morning" | "day" | "evening" | "night";
  cropFocus: NormalizedPoint;
  primarySubjectBox?: NormalizedBox;
  stickerSubjects: Array<{ label: string; score: number }>;
  confidence: number;
  source: "qwen";
};

export type PhotoVisionRequest = {
  photos: Array<{ id: string; imageDataUrl: string }>;
};

const imageDataUrlPattern = /^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/=]+$/i;
const timeOfDayValues = new Set<PhotoVisionAnalysis["timeOfDay"]>([
  "unknown",
  "morning",
  "day",
  "evening",
  "night",
]);

function finiteInRange(value: unknown, min: number, max: number) {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}

function compactText(value: unknown, fallback: string, maxLength: number) {
  if (typeof value !== "string") return fallback;
  const cleaned = value.replace(/\s+/g, " ").trim();
  return cleaned ? cleaned.slice(0, maxLength) : fallback;
}

function textList(value: unknown, limit: number, itemLength: number) {
  if (!Array.isArray(value)) return [];
  const unique = new Set<string>();
  for (const item of value) {
    const cleaned = compactText(item, "", itemLength);
    if (cleaned) unique.add(cleaned);
    if (unique.size >= limit) break;
  }
  return [...unique];
}

function numberInRange(value: unknown, fallback: number, min = 0, max = 1) {
  return finiteInRange(value, min, max) ? value as number : fallback;
}

function normalizedBox(value: unknown): NormalizedBox | undefined {
  if (!value || typeof value !== "object") return undefined;
  const box = value as Partial<NormalizedBox>;
  if (
    !finiteInRange(box.x, 0, 1) || !finiteInRange(box.y, 0, 1) ||
    !finiteInRange(box.width, 0.01, 1) || !finiteInRange(box.height, 0.01, 1)
  ) return undefined;
  if ((box.x as number) > 0.99 || (box.y as number) > 0.99) return undefined;
  return {
    x: box.x as number,
    y: box.y as number,
    width: Math.max(0.01, Math.min(box.width as number, 1 - (box.x as number))),
    height: Math.max(0.01, Math.min(box.height as number, 1 - (box.y as number))),
  };
}

export function isPhotoVisionRequest(value: unknown): value is PhotoVisionRequest {
  if (!value || typeof value !== "object") return false;
  const photos = (value as Partial<PhotoVisionRequest>).photos;
  if (!Array.isArray(photos) || photos.length < 3 || photos.length > 6) return false;
  if (new Set(photos.map((photo) => photo?.id)).size !== photos.length) return false;
  let totalLength = 0;
  for (const photo of photos) {
    if (!photo || typeof photo.id !== "string" || photo.id.length < 1 || photo.id.length > 120) return false;
    if (typeof photo.imageDataUrl !== "string" || photo.imageDataUrl.length > 1_600_000) return false;
    if (!imageDataUrlPattern.test(photo.imageDataUrl)) return false;
    totalLength += photo.imageDataUrl.length;
  }
  return totalLength <= 7_200_000;
}

export function isPhotoVisionAnalysis(value: unknown): value is PhotoVisionAnalysis {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<PhotoVisionAnalysis>;
  return (
    typeof item.id === "string" && item.id.length > 0 && item.id.length <= 120 &&
    typeof item.summary === "string" && item.summary.length <= 100 &&
    typeof item.scene === "string" && item.scene.length <= 24 &&
    typeof item.activity === "string" && item.activity.length <= 36 &&
    Array.isArray(item.subjects) && item.subjects.length <= 6 && item.subjects.every((entry) => typeof entry === "string" && entry.length <= 24) &&
    Array.isArray(item.details) && item.details.length <= 5 && item.details.every((entry) => typeof entry === "string" && entry.length <= 36) &&
    Array.isArray(item.moodTags) && item.moodTags.length <= 5 && item.moodTags.every((entry) => typeof entry === "string" && entry.length <= 16) &&
    Array.isArray(item.visibleText) && item.visibleText.length <= 4 && item.visibleText.every((entry) => typeof entry === "string" && entry.length <= 40) &&
    Number.isInteger(item.peopleCount) && finiteInRange(item.peopleCount, 0, 20) &&
    timeOfDayValues.has(item.timeOfDay as PhotoVisionAnalysis["timeOfDay"]) &&
    !!item.cropFocus && finiteInRange(item.cropFocus.x, 0, 1) && finiteInRange(item.cropFocus.y, 0, 1) &&
    finiteInRange(item.cropFocus.confidence, 0, 1) &&
    (!item.primarySubjectBox || !!normalizedBox(item.primarySubjectBox)) &&
    Array.isArray(item.stickerSubjects) && item.stickerSubjects.length <= 3 && item.stickerSubjects.every((entry) => (
      entry && typeof entry.label === "string" && entry.label.length <= 24 && finiteInRange(entry.score, 0, 1)
    )) &&
    finiteInRange(item.confidence, 0, 1) && item.source === "qwen"
  );
}

export function normalizePhotoVisionResponse(value: unknown, photoIds: string[]): PhotoVisionAnalysis[] {
  if (!value || typeof value !== "object") return [];
  const rawPhotos = Array.isArray((value as { photos?: unknown }).photos)
    ? (value as { photos: unknown[] }).photos
    : [];
  const knownIds = new Set(photoIds);
  const used = new Set<string>();
  const analyses: PhotoVisionAnalysis[] = [];

  for (const entry of rawPhotos) {
    if (!entry || typeof entry !== "object") continue;
    const raw = entry as Record<string, unknown>;
    if (typeof raw.id !== "string" || !knownIds.has(raw.id) || used.has(raw.id)) continue;
    const focus = raw.cropFocus && typeof raw.cropFocus === "object"
      ? raw.cropFocus as Record<string, unknown>
      : {};
    const timeOfDay = timeOfDayValues.has(raw.timeOfDay as PhotoVisionAnalysis["timeOfDay"])
      ? raw.timeOfDay as PhotoVisionAnalysis["timeOfDay"]
      : "unknown";
    const rawStickerSubjects = Array.isArray(raw.stickerSubjects) ? raw.stickerSubjects : [];
    const stickerSubjects = rawStickerSubjects.flatMap((subject) => {
      if (!subject || typeof subject !== "object") return [];
      const item = subject as Record<string, unknown>;
      const label = compactText(item.label, "", 24);
      if (!label) return [];
      return [{ label, score: numberInRange(item.score, 0) }];
    }).sort((a, b) => b.score - a.score).slice(0, 3);
    const analysis: PhotoVisionAnalysis = {
      id: raw.id,
      summary: compactText(raw.summary, "一张生活照片", 100),
      scene: compactText(raw.scene, "生活场景", 24),
      activity: compactText(raw.activity, "", 36),
      subjects: textList(raw.subjects, 6, 24),
      details: textList(raw.details, 5, 36),
      moodTags: textList(raw.moodTags, 5, 16),
      visibleText: textList(raw.visibleText, 4, 40),
      peopleCount: Number.isInteger(raw.peopleCount)
        ? Math.max(0, Math.min(20, raw.peopleCount as number))
        : 0,
      timeOfDay,
      cropFocus: {
        x: numberInRange(focus.x, 0.5),
        y: numberInRange(focus.y, 0.5),
        confidence: numberInRange(focus.confidence, 0.45),
      },
      primarySubjectBox: normalizedBox(raw.primarySubjectBox),
      stickerSubjects,
      confidence: numberInRange(raw.confidence, 0.5),
      source: "qwen",
    };
    analyses.push(analysis);
    used.add(raw.id);
  }
  return analyses;
}
