import { isPhotoVisionAnalysis, type PhotoVisionAnalysis } from "./photoVisionProtocol";

export type AutoJournalMoodId = "cream" | "cool" | "vintage" | "travel";

export type JournalPhotoProfile = {
  id: string;
  name: string;
  width: number;
  height: number;
  aspect: number;
  orientation: "portrait" | "landscape" | "square";
  brightness: number;
  saturation: number;
  contrast: number;
  warmth: number;
  palette: [string, string];
  focus: { x: number; y: number; confidence: number };
  subjectArea: number;
  edgeTouches: number;
  cutoutScore: number;
  semantic?: PhotoVisionAnalysis;
};

export type JournalPhotoRole = "hero" | "support" | "detail" | "sticker";
export type JournalPhotoRegion =
  | "top-left"
  | "top-right"
  | "middle-left"
  | "center"
  | "middle-right"
  | "bottom-left"
  | "bottom-right";
export type JournalPhotoSize = "large" | "medium" | "small";
export type JournalPhotoTreatment = "warm" | "cool" | "neutral";
export type JournalCaptionPlacement = "auto" | "above" | "below" | "left" | "right";

export type JournalLayoutPhoto = {
  id: string;
  role: JournalPhotoRole;
  region: JournalPhotoRegion;
  size: JournalPhotoSize;
  treatment: JournalPhotoTreatment;
  caption: string;
  captionPlacement?: JournalCaptionPlacement;
  anchorTo?: string;
};

export type JournalLayoutPlan = {
  version: 1;
  layoutStyle: "asymmetric" | "airy" | "story" | "collage";
  title: string;
  subtitle: string;
  notes: [string, string];
  photos: JournalLayoutPhoto[];
  decorationDensity: "light" | "medium";
};

export type JournalPlanRequest = {
  mood: AutoJournalMoodId;
  date: string;
  context: string;
  titleHint: string;
  generateCopy: boolean;
  allowSticker: boolean;
  photos: JournalPhotoProfile[];
};

const roles = new Set<JournalPhotoRole>(["hero", "support", "detail", "sticker"]);
const regions = new Set<JournalPhotoRegion>([
  "top-left",
  "top-right",
  "middle-left",
  "center",
  "middle-right",
  "bottom-left",
  "bottom-right",
]);
const sizes = new Set<JournalPhotoSize>(["large", "medium", "small"]);
const treatments = new Set<JournalPhotoTreatment>(["warm", "cool", "neutral"]);
const captionPlacements = new Set<JournalCaptionPlacement>(["auto", "above", "below", "left", "right"]);
const styles = new Set<JournalLayoutPlan["layoutStyle"]>(["asymmetric", "airy", "story", "collage"]);

function finiteInRange(value: unknown, min: number, max: number) {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}

function isHexColor(value: unknown) {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}

function text(value: unknown, fallback: string, maxLength: number) {
  if (typeof value !== "string") return fallback;
  const cleaned = value.replace(/\s+/g, " ").trim();
  return cleaned ? cleaned.slice(0, maxLength) : fallback;
}

export function normalizeJournalPlan(
  value: unknown,
  request: JournalPlanRequest,
  fallback: JournalLayoutPlan,
): JournalLayoutPlan {
  if (!value || typeof value !== "object") return fallback;
  const raw = value as Record<string, unknown>;
  const knownIds = new Set(request.photos.map((photo) => photo.id));
  const rawPhotos = Array.isArray(raw.photos) ? raw.photos : [];
  const normalized: JournalLayoutPhoto[] = [];
  const used = new Set<string>();
  let stickerUsed = false;

  for (const entry of rawPhotos) {
    if (!entry || typeof entry !== "object") continue;
    const photo = entry as Record<string, unknown>;
    if (typeof photo.id !== "string" || !knownIds.has(photo.id) || used.has(photo.id)) continue;
    let role = roles.has(photo.role as JournalPhotoRole) ? photo.role as JournalPhotoRole : "support";
    const profile = request.photos.find((item) => item.id === photo.id);
    if (
      role === "sticker" &&
      (!request.allowSticker || stickerUsed || !profile || profile.cutoutScore < 0.48)
    ) role = "detail";
    if (role === "sticker") stickerUsed = true;
    normalized.push({
      id: photo.id,
      role,
      region: regions.has(photo.region as JournalPhotoRegion) ? photo.region as JournalPhotoRegion : "center",
      size: sizes.has(photo.size as JournalPhotoSize) ? photo.size as JournalPhotoSize : role === "hero" ? "large" : "medium",
      treatment: treatments.has(photo.treatment as JournalPhotoTreatment) ? photo.treatment as JournalPhotoTreatment : "neutral",
      caption: request.generateCopy ? text(photo.caption, "", 72) : "",
      captionPlacement: captionPlacements.has(photo.captionPlacement as JournalCaptionPlacement)
        ? photo.captionPlacement as JournalCaptionPlacement
        : "auto",
      anchorTo: typeof photo.anchorTo === "string" && knownIds.has(photo.anchorTo) && photo.anchorTo !== photo.id
        ? photo.anchorTo
        : undefined,
    });
    used.add(photo.id);
  }

  for (const fallbackPhoto of fallback.photos) {
    if (!used.has(fallbackPhoto.id)) normalized.push(fallbackPhoto);
  }

  stickerUsed = false;
  normalized.forEach((photo, index) => {
    if (photo.role !== "sticker") return;
    const profile = request.photos.find((item) => item.id === photo.id);
    if (!request.allowSticker || stickerUsed || !profile || profile.cutoutScore < 0.48) {
      normalized[index] = { ...photo, role: "detail", size: "small", anchorTo: undefined };
      return;
    }
    stickerUsed = true;
  });

  const heroIndex = normalized.findIndex((photo) => photo.role === "hero");
  if (heroIndex < 0) {
    const firstFramed = normalized.findIndex((photo) => photo.role !== "sticker");
    if (firstFramed >= 0) normalized[firstFramed] = { ...normalized[firstFramed], role: "hero", size: "large" };
  } else normalized.forEach((photo, index) => {
    if (index !== heroIndex && photo.role === "hero") normalized[index] = { ...photo, role: "support", size: "medium" };
  });

  const rawNotes = Array.isArray(raw.notes) ? raw.notes : [];
  return {
    version: 1,
    layoutStyle: styles.has(raw.layoutStyle as JournalLayoutPlan["layoutStyle"])
      ? raw.layoutStyle as JournalLayoutPlan["layoutStyle"]
      : fallback.layoutStyle,
    title: request.generateCopy ? text(raw.title, fallback.title, 22) : fallback.title,
    subtitle: request.generateCopy ? text(raw.subtitle, fallback.subtitle, 42).toUpperCase() : fallback.subtitle,
    notes: request.generateCopy
      ? [text(rawNotes[0], fallback.notes[0], 72), text(rawNotes[1], fallback.notes[1], 72)]
      : fallback.notes,
    photos: normalized.slice(0, request.photos.length),
    decorationDensity: raw.decorationDensity === "medium" ? "medium" : "light",
  };
}

export function isJournalPlanRequest(value: unknown): value is JournalPlanRequest {
  if (!value || typeof value !== "object") return false;
  const request = value as Partial<JournalPlanRequest>;
  return (
    ["cream", "cool", "vintage", "travel"].includes(String(request.mood)) &&
    typeof request.date === "string" && request.date.length <= 40 &&
    typeof request.context === "string" && request.context.length <= 160 &&
    typeof request.titleHint === "string" && request.titleHint.length <= 40 &&
    typeof request.generateCopy === "boolean" &&
    typeof request.allowSticker === "boolean" &&
    Array.isArray(request.photos) &&
    request.photos.length >= 3 && request.photos.length <= 6 &&
    request.photos.every((photo) => (
      photo && typeof photo.id === "string" && photo.id.length > 0 && photo.id.length <= 120 &&
      typeof photo.name === "string" && photo.name.length <= 180 &&
      finiteInRange(photo.width, 1, 50_000) && finiteInRange(photo.height, 1, 50_000) &&
      finiteInRange(photo.aspect, 0.02, 50) &&
      ["portrait", "landscape", "square"].includes(String(photo.orientation)) &&
      finiteInRange(photo.brightness, 0, 1) && finiteInRange(photo.saturation, 0, 1) &&
      finiteInRange(photo.contrast, 0, 1) && finiteInRange(photo.warmth, -1, 1) &&
      Array.isArray(photo.palette) && photo.palette.length === 2 && photo.palette.every(isHexColor) &&
      photo.focus && finiteInRange(photo.focus.x, 0, 1) && finiteInRange(photo.focus.y, 0, 1) &&
      finiteInRange(photo.focus.confidence, 0, 1) && finiteInRange(photo.subjectArea, 0, 1) &&
      finiteInRange(photo.edgeTouches, 0, 4) && Number.isInteger(photo.edgeTouches) &&
      finiteInRange(photo.cutoutScore, 0, 1) &&
      (!photo.semantic || (isPhotoVisionAnalysis(photo.semantic) && photo.semantic.id === photo.id))
    )) && new Set(request.photos.map((photo) => photo.id)).size === request.photos.length
  );
}
