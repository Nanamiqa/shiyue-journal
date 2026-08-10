"use client";

import {
  ChangeEvent,
  DragEvent as ReactDragEvent,
  MouseEvent as ReactMouseEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Canvas,
  Circle,
  Ellipse,
  FabricImage,
  FabricObject,
  Group,
  Line,
  Pattern,
  PencilBrush,
  Polygon,
  Rect,
  Shadow,
  Textbox,
  Triangle,
} from "fabric";
import type { BackgroundRemovalPipeline } from "@huggingface/transformers";

const PAGE_WIDTH = 620;
const PAGE_HEIGHT = 820;
const DB_NAME = "shiyue-journal";
const STORE_NAME = "workspaces";
const MATERIAL_STORE_NAME = "materials";
const FONT_STORE_NAME = "fonts";
const WORKSPACE_KEY = "main";
const BACKGROUND_MODEL = "isnet-general";

type CanvasJSON = Record<string, unknown>;
type PanelTab = "stickers" | "templates" | "style";
type TemplateId = "slow" | "travel" | "cafe" | "reading" | "week" | "collage";
type StickerId = "flower" | "cherry" | "leaf" | "sun" | "cloud" | "coffee" | "ribbon" | "cat" | "lemon" | "stamp" | "ticket" | "candle";
type PaperId = "cotton" | "oat" | "blush" | "sage" | "mist" | "ledger";

type JournalPage = {
  id: string;
  title: string;
  date: string;
  accent: string;
  preview?: string;
  canvas?: CanvasJSON;
  sample?: boolean;
  paperStyle?: string;
};

type JournalBook = {
  id: string;
  title: string;
  coverColor: string;
  createdAt: number;
  updatedAt: number;
  activePageId: string;
  pages: JournalPage[];
};

type WorkspaceRecord = {
  activeId?: string;
  pages?: JournalPage[];
  activeBookId?: string;
  books?: JournalBook[];
};

type MaterialAsset = {
  id: string;
  name: string;
  dataUrl: string;
  addedAt: number;
  kind?: "photo" | "sticker";
  sourceId?: string;
};

type SavedFont = {
  id: string;
  label: string;
  family: string;
  dataUrl: string;
  addedAt: number;
};

type JournalBackup = {
  format: "shiyue-journal";
  version: 1 | 2;
  exportedAt: string;
  workspace: WorkspaceRecord;
  materials: MaterialAsset[];
  fonts: SavedFont[];
};

type JournalObject = FabricObject & {
  journalKind?: "text" | "photo" | "sticker" | "tape" | "decor" | "paper";
  journalId?: string;
  journalLocked?: boolean;
  journalCropMode?: "original" | "square";
  journalOriginalWidth?: number;
  journalOriginalHeight?: number;
};

const CUSTOM_PROPS = [
  "journalKind",
  "journalId",
  "journalLocked",
  "journalCropMode",
  "journalOriginalWidth",
  "journalOriginalHeight",
];

const INITIAL_PAGES: JournalPage[] = [
  {
    id: "editorial-sunday",
    title: "周日，慢慢收好",
    date: "8月10日 · 周一",
    accent: "#c86c54",
    sample: true,
    template: "slow",
  },
  {
    id: "summer-list",
    title: "夏日小清单",
    date: "8月7日 · 周五",
    accent: "#879a82",
    template: "week",
  },
  {
    id: "coffee",
    title: "街角咖啡店",
    date: "8月3日 · 周一",
    accent: "#a77b61",
    template: "cafe",
  },
];

const STICKERS = ["🌼", "🍒", "☕", "🧸", "🌿", "⭐", "🎀", "🕯️", "🍞", "🐈", "☁️", "🍋", "🍓", "🪻", "🫖", "🧁", "🪴", "🌙", "🧺", "✉️"];
const TEXT_COLORS = ["#4b382e", "#c85f48", "#7d9478", "#d39a32", "#58798e", "#9c6c7d"];
const PAPER_COLORS = ["#fbf4e8", "#f5eadc", "#f2e3e0", "#e9efe6", "#e5edf0", "#f4ecd7"];
const PAPER_STYLES = [
  { id: "cotton", name: "棉纸", note: "细腻纸纹", base: "#fbf4e8", ink: "rgba(126,101,83,.15)", texture: "grain", preview: "radial-gradient(circle at 20% 30%, rgba(113,88,71,.16) 0 1px, transparent 1.4px), radial-gradient(circle at 72% 68%, rgba(255,255,255,.8) 0 1px, transparent 1.5px)" },
  { id: "oat-ruled", name: "燕麦横线", note: "适合长文字", base: "#f5eadc", ink: "rgba(142,112,91,.22)", texture: "ruled", preview: "repeating-linear-gradient(0deg, transparent 0 13px, rgba(142,112,91,.24) 13px 14px)" },
  { id: "blush-grid", name: "浅粉方格", note: "拼贴排版", base: "#f2e3e0", ink: "rgba(171,112,112,.18)", texture: "grid", preview: "linear-gradient(rgba(171,112,112,.2) 1px, transparent 1px), linear-gradient(90deg, rgba(171,112,112,.2) 1px, transparent 1px)" },
  { id: "sage-dot", name: "鼠尾草点阵", note: "自由书写", base: "#e9efe6", ink: "rgba(93,121,94,.28)", texture: "dot", preview: "radial-gradient(circle, rgba(93,121,94,.35) 0 1px, transparent 1.4px)" },
  { id: "mist-grid", name: "雾蓝稿纸", note: "清爽细格", base: "#e5edf0", ink: "rgba(79,117,134,.16)", texture: "fine-grid", preview: "linear-gradient(rgba(79,117,134,.18) 1px, transparent 1px), linear-gradient(90deg, rgba(79,117,134,.18) 1px, transparent 1px)" },
  { id: "butter-linen", name: "奶黄织纹", note: "温暖底色", base: "#f4ecd7", ink: "rgba(146,116,65,.12)", texture: "linen", preview: "repeating-linear-gradient(0deg, rgba(146,116,65,.1) 0 1px, transparent 1px 4px), repeating-linear-gradient(90deg, rgba(255,255,255,.3) 0 1px, transparent 1px 5px)" },
  { id: "kraft", name: "牛皮纸", note: "复古拼贴", base: "#d9bd8f", ink: "rgba(91,65,41,.18)", texture: "fiber", preview: "repeating-linear-gradient(13deg, rgba(91,65,41,.11) 0 1px, transparent 1px 9px), radial-gradient(circle at 70% 20%, rgba(255,255,255,.25) 0 1px, transparent 1.5px)" },
  { id: "book", name: "旧书页", note: "斑驳颗粒", base: "#e8d7b8", ink: "rgba(100,73,48,.2)", texture: "speckle", preview: "radial-gradient(circle at 20% 30%, rgba(100,73,48,.24) 0 1px, transparent 1.5px), radial-gradient(circle at 78% 64%, rgba(100,73,48,.16) 0 1.5px, transparent 2px)" },
] as const;
const PAPER_STICKERS = [
  { id: "memo", name: "横线便签", mark: "NOTE", tone: "cream" },
  { id: "ticket", name: "复古票根", mark: "TICKET", tone: "peach" },
  { id: "stamp", name: "日期圆章", mark: "TODAY", tone: "brick" },
  { id: "torn", name: "撕边标签", mark: "little things", tone: "sage" },
  { id: "type", name: "打字机签", mark: "SLOW DAYS", tone: "paper" },
  { id: "index", name: "索引卡", mark: "MEMORY", tone: "blue" },
] as const;
const TAPE_STYLES = [
  { id: "peach", label: "PEACH DAYS", color: "#e9aa86", accent: "#fff1e6", angle: -8 },
  { id: "leaf", label: "slow & soft", color: "#9cac91", accent: "#dce6d5", angle: 5 },
  { id: "gingham", label: "PICNIC", color: "#d88d79", accent: "#f7d8cc", angle: -3 },
  { id: "sky", label: "blue hour", color: "#8daeba", accent: "#dcebee", angle: 7 },
  { id: "sunny", label: "GOOD DAY", color: "#e4bd62", accent: "#f8ebbc", angle: -5 },
  { id: "ink", label: "NO. 08", color: "#b7a48e", accent: "#eee4d7", angle: 3 },
] as const;
const FEATURED_FONTS = [
  { label: "霞鹜文楷", family: "'LXGW WenKai', 'Kaiti SC', serif", mood: "自然书写", sample: "把今天慢慢收好" },
  { label: "马善政毛笔体", family: "'Ma Shan Zheng', 'Kaiti SC', cursive", mood: "温柔标题", sample: "今日小记" },
  { label: "龙藏体", family: "'Long Cang', 'Kaiti SC', cursive", mood: "随性手写", sample: "风吹来好天气" },
];

const BOOK_COLORS = ["#73836f", "#b66f5c", "#708998", "#9a7c69", "#8d7893", "#b18b4f"];
const INITIAL_BOOK: JournalBook = {
  id: "book-main",
  title: "拾光集",
  coverColor: BOOK_COLORS[0],
  createdAt: Date.UTC(2026, 0, 1),
  updatedAt: Date.UTC(2026, 7, 2),
  activePageId: INITIAL_PAGES[0].id,
  pages: INITIAL_PAGES,
};
const FONT_OPTIONS = [
  ...FEATURED_FONTS,
  { label: "宋体 · 书页感", family: "Georgia, 'Songti SC', 'SimSun', serif" },
  { label: "楷体 · 手写感", family: "'Kaiti SC', 'KaiTi', cursive" },
  { label: "圆体 · 轻松", family: "'Yuanti SC', 'YouYuan', sans-serif" },
  { label: "黑体 · 清爽", family: "'PingFang SC', 'Microsoft YaHei', sans-serif" },
  { label: "Georgia · 复古", family: "Georgia, serif" },
];
const FONT_SIZE_PRESETS = [12, 16, 20, 28, 40, 56];

let backgroundRemoverPromise: Promise<BackgroundRemovalPipeline> | null = null;

function loadBackgroundRemover(onProgress: (progress: number) => void) {
  if (!backgroundRemoverPromise) {
    backgroundRemoverPromise = import("@huggingface/transformers").then(async ({ env, pipeline }) => {
      const basePath = window.location.pathname.startsWith("/shiyue-journal") ? "/shiyue-journal/" : "/";
      env.allowRemoteModels = false;
      env.allowLocalModels = true;
      env.localModelPath = `${basePath}models/`;
      const remover = await pipeline("background-removal", BACKGROUND_MODEL, {
        device: "wasm",
        dtype: "q8",
        local_files_only: true,
        progress_callback: (event: { progress?: number }) => {
          if (typeof event.progress === "number") onProgress(Math.round(event.progress));
        },
      });
      return remover as BackgroundRemovalPipeline;
    }).catch((error) => {
      backgroundRemoverPromise = null;
      throw error;
    });
  }
  return backgroundRemoverPromise;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
      if (!request.result.objectStoreNames.contains(MATERIAL_STORE_NAME)) {
        request.result.createObjectStore(MATERIAL_STORE_NAME);
      }
      if (!request.result.objectStoreNames.contains(FONT_STORE_NAME)) {
        request.result.createObjectStore(FONT_STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readWorkspace(): Promise<WorkspaceRecord | null> {
  if (typeof indexedDB === "undefined") return null;
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const request = tx.objectStore(STORE_NAME).get(WORKSPACE_KEY);
    request.onsuccess = () => resolve((request.result as WorkspaceRecord | undefined) ?? null);
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
  });
}

async function writeWorkspace(record: WorkspaceRecord): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put({ ...record, version: WORKSPACE_VERSION }, WORKSPACE_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function readCollection<T>(storeName: string): Promise<T[]> {
  if (typeof indexedDB === "undefined") return [];
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const request = tx.objectStore(storeName).get("all");
    request.onsuccess = () => resolve((request.result as T[] | undefined) ?? []);
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
  });
}

async function writeCollection<T>(storeName: string, items: T[]): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).put(items, "all");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function installFont(font: SavedFont) {
  if (typeof FontFace === "undefined") return;
  const face = new FontFace(font.family, `url(${font.dataUrl})`);
  await face.load();
  document.fonts.add(face);
}

function decorateObject<T extends FabricObject>(object: T, kind: JournalObject["journalKind"]): T {
  const target = object as T & JournalObject;
  target.journalKind = kind;
  target.journalId = id;
  target.set({
    borderColor: "#b95d49",
    cornerColor: "#fffaf2",
    cornerStrokeColor: "#b95d49",
    cornerStyle: "circle",
    cornerSize: 12,
    touchCornerSize: 26,
    padding: 5,
    transparentCorners: false,
    hasControls: true,
    lockRotation: false,
  });
  target.setControlsVisibility({ mtr: true });
  return object;
}

function normalizeAngle(angle: number) {
  const normalized = ((angle + 180) % 360 + 360) % 360 - 180;
  return Math.round(normalized);
}

function enableRotationControls(canvas: Canvas) {
  canvas.getObjects().forEach((object) => {
    object.set({ hasControls: true, lockRotation: false, touchCornerSize: 26 });
    object.setControlsVisibility({ mtr: true });
  });
}

function makeTape(left: number, top: number, angle = -7, color = "#e2b761") {
  return decorateObject(
    new Textbox(text, {
      fontFamily: "'Noto Serif SC Variable', 'Songti SC', serif",
      fill: "#41342e",
      ...options,
    }),
    "text",
  );
}

function makePaperPattern(styleId: string) {
  const style = PAPER_STYLES.find((item) => item.id === styleId) ?? PAPER_STYLES[0];
  const tile = document.createElement("canvas");
  const size = style.texture === "ruled" ? 32 : style.texture === "fine-grid" ? 18 : 28;
  tile.width = size;
  tile.height = size;
  const context = tile.getContext("2d");
  if (!context) return style.base;
  context.fillStyle = style.base;
  context.fillRect(0, 0, size, size);
  context.strokeStyle = style.ink;
  context.fillStyle = style.ink;
  context.lineWidth = 1;

  if (style.texture === "ruled") {
    context.beginPath();
    context.moveTo(0, size - 1.5);
    context.lineTo(size, size - 1.5);
    context.stroke();
  } else if (style.texture === "grid" || style.texture === "fine-grid") {
    context.beginPath();
    context.moveTo(0.5, 0);
    context.lineTo(0.5, size);
    context.moveTo(0, 0.5);
    context.lineTo(size, 0.5);
    context.stroke();
  } else if (style.texture === "dot") {
    context.beginPath();
    context.arc(1.5, 1.5, 1.15, 0, Math.PI * 2);
    context.fill();
  } else if (style.texture === "linen") {
    for (let position = 1; position < size; position += 5) {
      context.globalAlpha = position % 10 === 1 ? 0.62 : 0.34;
      context.fillRect(0, position, size, 0.7);
      context.fillRect(position, 0, 0.7, size);
    }
    context.globalAlpha = 1;
  } else if (style.texture === "fiber") {
    for (let index = 0; index < 16; index += 1) {
      const x = (index * 17 + 5) % size;
      const y = (index * 11 + 3) % size;
      context.globalAlpha = 0.35 + (index % 3) * 0.12;
      context.fillRect(x, y, 5 + (index % 7), 0.65);
    }
    context.globalAlpha = 1;
  } else {
    const count = style.texture === "speckle" ? 22 : 10;
    for (let index = 0; index < count; index += 1) {
      const x = (index * 19 + 7) % size;
      const y = (index * 13 + 11) % size;
      const radius = style.texture === "speckle" && index % 5 === 0 ? 0.9 : 0.45;
      context.globalAlpha = 0.18 + (index % 4) * 0.08;
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  return new Pattern({ source: tile, repeat: "repeat" });
}

function applyPaperStyle(canvas: Canvas, styleId: string) {
  canvas.backgroundColor = makePaperPattern(styleId);
  canvas.requestRenderAll();
}

function paperIdFromPage(page: JournalPage) {
  const serializedId = page.canvas?.journalPaperId;
  if (typeof serializedId === "string" && PAPER_STYLES.some((item) => item.id === serializedId)) return serializedId;
  if (page.paperStyle && PAPER_STYLES.some((item) => item.id === page.paperStyle)) return page.paperStyle;
  const legacyBackground = page.canvas?.background;
  if (typeof legacyBackground === "string") {
    const match = PAPER_STYLES.find((item) => item.base.toLowerCase() === legacyBackground.toLowerCase());
    if (match) return match.id;
  }
  return PAPER_STYLES[0].id;
}

function serializeCanvas(canvas: Canvas, paperStyleId: string) {
  return {
    ...(canvas.toObject(["journalKind"]) as CanvasJSON),
    journalPaperId: paperStyleId,
  } as CanvasJSON;
}

function makeStyledTape(styleId: string, left = 240, top = 385) {
  const style = TAPE_STYLES.find((item) => item.id === styleId) ?? TAPE_STYLES[0];
  const pieces: FabricObject[] = [
    new Rect({ left: 0, top: 0, width: 154, height: 34, fill: style.color, opacity: 0.7, rx: 2, ry: 2 }),
  ];
  if (style.id === "gingham") {
    for (let position = 10; position < 154; position += 20) {
      pieces.push(new Rect({ left: position, top: 0, width: 7, height: 34, fill: style.accent, opacity: 0.35 }));
    }
    pieces.push(new Rect({ left: 0, top: 13, width: 154, height: 7, fill: style.accent, opacity: 0.35 }));
  } else if (style.id === "sunny") {
    for (let position = 12; position < 154; position += 24) {
      pieces.push(new Circle({ left: position, top: 11, radius: 5, fill: style.accent, opacity: 0.65 }));
    }
  } else if (style.id === "sky") {
    pieces.push(new Line([0, 10, 154, 10], { stroke: style.accent, strokeWidth: 2, opacity: 0.55 }));
    pieces.push(new Line([0, 25, 154, 25], { stroke: style.accent, strokeWidth: 2, opacity: 0.55 }));
  }
  pieces.push(new Textbox(style.label, {
    left: 14,
    top: 11,
    width: 126,
    fontFamily: "Georgia, serif",
    fontSize: 9,
    fontWeight: 700,
    charSpacing: 120,
    textAlign: "center",
    fill: "rgba(75,54,43,.68)",
  }));
  return decorateObject(new Group(pieces, { left, top, angle: style.angle }), "tape");
}

function makePaperSticker(templateId: string) {
  const shadow = new Shadow({ color: "rgba(70,48,35,.16)", blur: 13, offsetY: 6 });
  let object: Group;
  if (templateId === "ticket") {
    object = new Group([
      new Rect({ left: 0, top: 0, width: 210, height: 92, rx: 5, ry: 5, fill: "#e9ad8d", shadow }),
      new Line([147, 8, 147, 84], { stroke: "rgba(110,70,53,.45)", strokeWidth: 1.2, strokeDashArray: [5, 5] }),
      new Textbox("ADMIT ONE", { left: 18, top: 23, width: 115, fontFamily: "Georgia, serif", fontSize: 17, fontWeight: 700, fill: "#6f4436", charSpacing: 80 }),
      new Textbox("NO. 0826", { left: 155, top: 34, width: 45, fontFamily: "monospace", fontSize: 9, fill: "#805244", textAlign: "center" }),
    ], { left: 205, top: 340, angle: -4 });
  } else if (templateId === "stamp") {
    object = new Group([
      new Circle({ left: 0, top: 0, radius: 57, fill: "rgba(0,0,0,0)", stroke: "#b65f50", strokeWidth: 5 }),
      new Circle({ left: 9, top: 9, radius: 48, fill: "rgba(0,0,0,0)", stroke: "#b65f50", strokeWidth: 1.5, strokeDashArray: [4, 4] }),
      new Textbox("TODAY", { left: 17, top: 32, width: 80, fontFamily: "Georgia, serif", fontSize: 21, fontWeight: 700, fill: "#b65f50", textAlign: "center", charSpacing: 80 }),
      new Textbox("KEEP THIS MOMENT", { left: 17, top: 67, width: 80, fontFamily: "Arial, sans-serif", fontSize: 7, fontWeight: 700, fill: "#b65f50", textAlign: "center", charSpacing: 60 }),
    ], { left: 250, top: 330, angle: -10, opacity: 0.82 });
  } else if (templateId === "torn") {
    object = new Group([
      new Polygon([
        { x: 0, y: 8 }, { x: 9, y: 0 }, { x: 19, y: 7 }, { x: 31, y: 1 }, { x: 43, y: 6 }, { x: 56, y: 0 },
        { x: 70, y: 7 }, { x: 84, y: 1 }, { x: 98, y: 6 }, { x: 112, y: 0 }, { x: 126, y: 7 }, { x: 143, y: 2 },
        { x: 160, y: 8 }, { x: 157, y: 70 }, { x: 143, y: 75 }, { x: 129, y: 69 }, { x: 115, y: 76 },
        { x: 98, y: 70 }, { x: 81, y: 76 }, { x: 64, y: 69 }, { x: 47, y: 75 }, { x: 30, y: 69 }, { x: 15, y: 76 }, { x: 0, y: 69 },
      ], { fill: "#aab8a0", shadow }),
      new Textbox("little things", { left: 18, top: 27, width: 124, fontFamily: "Georgia, serif", fontStyle: "italic", fontSize: 17, fill: "#4f604d", textAlign: "center" }),
    ], { left: 230, top: 350, angle: 4 });
  } else if (templateId === "type") {
    object = new Group([
      new Rect({ left: 0, top: 0, width: 230, height: 54, fill: "#fffdf7", shadow }),
      new Textbox("S L O W   D A Y S", { left: 15, top: 18, width: 200, fontFamily: "monospace", fontSize: 14, fill: "#514940", textAlign: "center" }),
    ], { left: 195, top: 365, angle: -2 });
  } else if (templateId === "index") {
    const parts: FabricObject[] = [
      new Rect({ left: 0, top: 0, width: 220, height: 142, fill: "#edf1ee", stroke: "#cbd5d2", strokeWidth: 1, shadow }),
      new Line([38, 0, 38, 142], { stroke: "#d48b82", strokeWidth: 1.3 }),
      new Textbox("MEMORY / 08", { left: 52, top: 17, width: 145, fontFamily: "Georgia, serif", fontSize: 13, fontWeight: 700, fill: "#60736f", charSpacing: 50 }),
    ];
    for (let y = 47; y < 130; y += 22) parts.push(new Line([10, y, 210, y], { stroke: "#a9bdbc", strokeWidth: 1 }));
    object = new Group(parts, { left: 205, top: 320, angle: 3 });
  } else {
    const parts: FabricObject[] = [
      new Rect({ left: 0, top: 0, width: 220, height: 150, fill: "#f1e5c9", shadow }),
      new Rect({ left: 73, top: -9, width: 76, height: 25, fill: "#d5b478", opacity: 0.62, angle: -2 }),
      new Textbox("TODAY'S NOTE", { left: 22, top: 27, width: 176, fontFamily: "Georgia, serif", fontSize: 14, fontWeight: 700, fill: "#685345", charSpacing: 65 }),
    ];
    for (let y = 62; y < 132; y += 23) parts.push(new Line([22, y, 198, y], { stroke: "#c9b796", strokeWidth: 1 }));
    object = new Group(parts, { left: 205, top: 320, angle: -3 });
  }
  return decorateObject(object, "sticker");
}

function createBlankPage(canvas: Canvas, date: string, paperStyleId = PAPER_STYLES[0].id) {
  applyPaperStyle(canvas, paperStyleId);
  const dateText = decorateObject(
    new Textbox(date, {
      left: 44,
      top: 43,
      width: 210,
      fontFamily: "Georgia, 'Songti SC', serif",
      fontSize: 15,
      fill: "#8b7669",
      charSpacing: 90,
    }),
    "text",
  );
  const line = decorateObject(
    new Line([44, 76, 576, 76], { stroke: "#d8c8b8", strokeWidth: 1, strokeDashArray: [3, 8] }),
    "decor",
  );
  canvas.add(dateText, line);
  canvas.requestRenderAll();
}

function createSamplePage(canvas: Canvas, paperStyleId = PAPER_STYLES[0].id) {
  applyPaperStyle(canvas, paperStyleId);

  if (id === "flower") {
    parts = Array.from({ length: 6 }, (_, index) => {
      const angle = (Math.PI * 2 * index) / 6;
      return new Ellipse({
        left: 34 + Math.cos(angle) * 22,
        top: 34 + Math.sin(angle) * 22,
        rx: 11,
        ry: 17,
        originX: "center",
        originY: "center",
        angle: (index * 60) + 15,
        fill: "#e7ab57",
        stroke: "#bd7b38",
        strokeWidth: 1,
      });
    });
    parts.push(new Circle({ left: 24, top: 24, radius: 10, fill: "#76543e" }));
  }
  if (id === "cherry") {
    parts = [
      new Line([34, 12, 23, 45], { stroke: "#607860", strokeWidth: 3 }),
      new Line([34, 12, 48, 47], { stroke: "#607860", strokeWidth: 3 }),
      new Ellipse({ left: 33, top: 5, rx: 13, ry: 7, angle: -22, fill: "#7f9978" }),
      new Circle({ left: 8, top: 38, radius: 15, fill: "#b95747", stroke: "#8f4036", strokeWidth: 2 }),
      new Circle({ left: 36, top: 40, radius: 15, fill: "#c86653", stroke: "#8f4036", strokeWidth: 2 }),
    ];
  }
  if (id === "leaf") {
    parts = [new Line([35, 5, 35, 72], { stroke: "#506b55", strokeWidth: 3 })];
    for (let index = 0; index < 5; index += 1) {
      parts.push(new Ellipse({ left: 10, top: 10 + index * 12, rx: 15, ry: 7, angle: -24, fill: index % 2 ? "#8ba084" : "#718c72" }));
      parts.push(new Ellipse({ left: 35, top: 15 + index * 11, rx: 15, ry: 7, angle: 24, fill: index % 2 ? "#718c72" : "#9aab8c" }));
    }
  }
  if (id === "sun") {
    parts = [new Circle({ left: 18, top: 18, radius: 22, fill: "#e7b35d", stroke: "#c28e3e", strokeWidth: 2 })];
    for (let index = 0; index < 12; index += 1) {
      const angle = (Math.PI * 2 * index) / 12;
      parts.push(new Line([40 + Math.cos(angle) * 30, 40 + Math.sin(angle) * 30, 40 + Math.cos(angle) * 38, 40 + Math.sin(angle) * 38], { stroke: "#c28e3e", strokeWidth: 2 }));
    }
  }
  if (id === "cloud") {
    parts = [
      new Rect({ left: 10, top: 32, width: 61, height: 27, rx: 14, ry: 14, fill: "#dce7e8", stroke: "#78949c", strokeWidth: 2 }),
      new Circle({ left: 19, top: 20, radius: 17, fill: "#dce7e8", stroke: "#78949c", strokeWidth: 2 }),
      new Circle({ left: 38, top: 13, radius: 22, fill: "#dce7e8", stroke: "#78949c", strokeWidth: 2 }),
      new Line([25, 64, 20, 75], { stroke: "#78949c", strokeWidth: 2 }),
      new Line([46, 64, 41, 75], { stroke: "#78949c", strokeWidth: 2 }),
      new Line([65, 64, 60, 75], { stroke: "#78949c", strokeWidth: 2 }),
    ];
  }
  if (id === "coffee") {
    parts = [
      new Ellipse({ left: 11, top: 18, rx: 26, ry: 10, fill: "#f4eadc", stroke: ink, strokeWidth: 2 }),
      new Rect({ left: 11, top: 28, width: 52, height: 34, rx: 6, ry: 6, fill: "#f4eadc", stroke: ink, strokeWidth: 2 }),
      new Ellipse({ left: 18, top: 22, rx: 19, ry: 6, fill: "#745240" }),
      new Circle({ left: 55, top: 32, radius: 14, fill: "transparent", stroke: ink, strokeWidth: 3 }),
      new Line([27, 7, 24, 17], { stroke: "#a99383", strokeWidth: 2 }),
      new Line([43, 4, 40, 15], { stroke: "#a99383", strokeWidth: 2 }),
    ];
  }
  if (id === "ribbon") {
    parts = [
      new Polygon([{ x: 0, y: 18 }, { x: 25, y: 22 }, { x: 18, y: 52 }, { x: 40, y: 40 }, { x: 58, y: 55 }, { x: 54, y: 22 }, { x: 80, y: 17 }, { x: 64, y: 3 }, { x: 40, y: 15 }, { x: 15, y: 2 }], { fill: "#bd6c6d", stroke: "#8d4c52", strokeWidth: 2 }),
      new Circle({ left: 29, top: 13, radius: 11, fill: "#d6908e", stroke: "#8d4c52", strokeWidth: 2 }),
    ];
  }
  if (id === "cat") {
    parts = [
      new Circle({ left: 12, top: 18, radius: 28, fill: "#d8b78e", stroke: ink, strokeWidth: 2 }),
      new Triangle({ left: 10, top: 2, width: 24, height: 28, angle: -8, fill: "#d8b78e", stroke: ink, strokeWidth: 2 }),
      new Triangle({ left: 46, top: 4, width: 24, height: 28, angle: 8, fill: "#d8b78e", stroke: ink, strokeWidth: 2 }),
      new Circle({ left: 27, top: 41, radius: 2.5, fill: ink }),
      new Circle({ left: 49, top: 41, radius: 2.5, fill: ink }),
      new Triangle({ left: 37, top: 49, width: 8, height: 7, angle: 180, fill: "#a35e5b" }),
      new Line([9, 51, 29, 53], { stroke: ink, strokeWidth: 1 }),
      new Line([50, 53, 73, 50], { stroke: ink, strokeWidth: 1 }),
    ];
  }
  if (id === "lemon") {
    parts = [
      new Ellipse({ left: 12, top: 20, rx: 30, ry: 22, angle: -16, fill: "#e3b94e", stroke: "#ae7f2e", strokeWidth: 2 }),
      new Ellipse({ left: 45, top: 5, rx: 16, ry: 8, angle: -28, fill: "#789071", stroke: "#526b54", strokeWidth: 2 }),
      new Line([22, 42, 56, 28], { stroke: "rgba(255,247,206,.7)", strokeWidth: 2 }),
    ];
  }
  if (id === "stamp") {
    parts = [
      new Rect({ left: 0, top: 0, width: 72, height: 84, rx: 4, ry: 4, fill: cream, stroke: "#9a745f", strokeWidth: 2, strokeDashArray: [4, 3] }),
      new Rect({ left: 10, top: 10, width: 52, height: 49, fill: "#8b9b7d" }),
      new Line([19, 51, 51, 20], { stroke: "#f4ead7", strokeWidth: 2 }),
      new Textbox("03", { left: 18, top: 62, width: 36, textAlign: "center", fontFamily: "'Noto Sans SC Variable', sans-serif", fontSize: 12, fill: ink, charSpacing: 120 }),
    ];
  }
  if (id === "ticket") {
    parts = [
      new Rect({ left: 0, top: 0, width: 112, height: 55, rx: 5, ry: 5, fill: "#e9d6b5", stroke: "#a97d4e", strokeWidth: 2, strokeDashArray: [6, 3] }),
      new Line([73, 4, 73, 51], { stroke: "#b98e61", strokeWidth: 1, strokeDashArray: [3, 3] }),
      new Textbox("RIDE", { left: 12, top: 14, width: 50, fontFamily: "'Noto Sans SC Variable', sans-serif", fontSize: 15, fontWeight: 700, fill: "#725239", charSpacing: 120 }),
      new Textbox("08·10", { left: 79, top: 17, width: 28, fontFamily: "'Noto Sans SC Variable', sans-serif", fontSize: 8, fill: "#725239", textAlign: "center" }),
    ];
  }
  if (id === "candle") {
    parts = [
      new Rect({ left: 23, top: 30, width: 34, height: 48, rx: 5, ry: 5, fill: "#ead8bd", stroke: "#a98566", strokeWidth: 2 }),
      new Ellipse({ left: 23, top: 23, rx: 17, ry: 7, fill: "#f3e6cf", stroke: "#a98566", strokeWidth: 2 }),
      new Line([40, 18, 40, 30], { stroke: ink, strokeWidth: 2 }),
      new Ellipse({ left: 32, top: 0, rx: 8, ry: 14, fill: "#dda34d", stroke: "#b77434", strokeWidth: 1 }),
    ];
  }

  const group = new Group(parts, { left, top, shadow: stickerShadow() });
  return decorateObject(group, "sticker", id);
}

function makeTape(left: number, top: number, angle = -7, color = "#dba47c", label = "SLOW DAYS") {
  const tape = new Group(
    [
      new Rect({ left: 0, top: 0, width: 145, height: 33, fill: color, opacity: 0.66, rx: 2, ry: 2 }),
      new Line([9, 8, 134, 8], { stroke: "rgba(255,255,255,.34)", strokeWidth: 1, strokeDashArray: [2, 5] }),
      new Textbox(label, { left: 15, top: 12, width: 115, fontFamily: "'Noto Sans SC Variable', sans-serif", fontSize: 8, fontWeight: 650, fill: "rgba(69,48,39,.66)", charSpacing: 165, textAlign: "center" }),
    ],
    { left, top, angle },
  );
  return decorateObject(tape, "tape", label);
}

function seeded(index: number) {
  const value = Math.sin(index * 999 + 17) * 43758.5453;
  return value - Math.floor(value);
}

function createPaperDataUrl(paper: (typeof PAPERS)[number]) {
  const element = document.createElement("canvas");
  element.width = PAGE_WIDTH;
  element.height = PAGE_HEIGHT;
  const context = element.getContext("2d");
  if (!context) return "";
  context.fillStyle = paper.color;
  context.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);

  if (paper.id === "ledger") {
    context.strokeStyle = "rgba(112, 96, 76, .075)";
    context.lineWidth = 1;
    for (let x = 24; x < PAGE_WIDTH; x += 24) {
      context.beginPath(); context.moveTo(x, 0); context.lineTo(x, PAGE_HEIGHT); context.stroke();
    }
    for (let y = 24; y < PAGE_HEIGHT; y += 24) {
      context.beginPath(); context.moveTo(0, y); context.lineTo(PAGE_WIDTH, y); context.stroke();
    }
  }

  for (let index = 0; index < 920; index += 1) {
    const x = seeded(index * 3) * PAGE_WIDTH;
    const y = seeded(index * 3 + 1) * PAGE_HEIGHT;
    const length = 2 + seeded(index * 3 + 2) * (paper.id === "cotton" ? 14 : 5);
    context.strokeStyle = index % 3 === 0 ? "rgba(92, 72, 52, .045)" : "rgba(255,255,255,.13)";
    context.lineWidth = seeded(index + 10) > .75 ? .7 : .35;
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x + length, y + (seeded(index + 20) - .5) * 2);
    context.stroke();
  }
  return element.toDataURL("image/jpeg", .8);
}

async function applyPaper(canvas: Canvas, paperId: PaperId) {
  const paper = PAPERS.find((item) => item.id === paperId) ?? PAPERS[0];
  const old = canvas.getObjects().filter((object) => (object as JournalObject).journalKind === "paper");
  if (old.length) canvas.remove(...old);
  canvas.backgroundColor = paper.color;
  const dataUrl = createPaperDataUrl(paper);
  if (!dataUrl) return;
  const texture = await FabricImage.fromURL(dataUrl);
  const target = texture as FabricImage & JournalObject;
  target.journalKind = "paper";
  target.journalId = paper.id;
  target.set({ left: 0, top: 0, width: PAGE_WIDTH, height: PAGE_HEIGHT, selectable: false, evented: false, hoverCursor: "default" });
  canvas.add(target);
  canvas.sendObjectToBack(target);
}

function makeNote(left: number, top: number, width: number, height: number, title: string, body: string, color = "#eee1c6", angle = 0) {
  return decorateObject(
    new Group(
      [
        new Rect({ left: 0, top: 0, width, height, rx: 3, ry: 3, fill: color, shadow: new Shadow({ color: "rgba(64,42,29,.12)", blur: 11, offsetY: 6 }) }),
        new Textbox(title, { left: 24, top: 22, width: width - 48, fontFamily: "'Noto Serif SC Variable', serif", fontSize: 18, fontWeight: 650, fill: "#463730" }),
        new Textbox(body, { left: 24, top: 59, width: width - 48, fontFamily: "'Noto Sans SC Variable', sans-serif", fontSize: 13, lineHeight: 1.75, fill: "#645249" }),
      ],
      { left, top, angle },
    ),
    "decor",
  );
}

  const notePaper = decorateObject(new Rect({
    left: 76,
    top: 510,
    width: 474,
    height: 206,
    fill: "#efe3c9",
    rx: 4,
    ry: 4,
    angle: 1.2,
    shadow: new Shadow({ color: "rgba(71, 47, 34, .12)", blur: 14, offsetY: 7 }),
  }), "decor");
  const noteTitle = decorateObject(new Textbox("今天的小事", {
    left: 104,
    top: 535,
    width: 150,
    fontFamily: "Georgia, 'Songti SC', serif",
    fontSize: 20,
    fontWeight: 600,
    fill: "#5e473b",
    angle: 1.2,
  }), "text");
  const notes = decorateObject(new Textbox("01  走了一条从没走过的小路\n02  买到刚出炉的肉桂卷\n03  傍晚的风里已经有秋天了", {
    left: 106,
    top: 580,
    width: 390,
    fontFamily: "Arial, 'PingFang SC', sans-serif",
    fontSize: 16,
    lineHeight: 1.82,
    fill: "#665247",
    angle: 1.2,
  }), "text");

async function buildTemplate(canvas: Canvas, templateId: TemplateId, date: string) {
  canvas.clear();
  const paperByTemplate: Record<TemplateId, PaperId> = { slow: "cotton", travel: "mist", cafe: "oat", reading: "blush", week: "ledger", collage: "sage" };
  await applyPaper(canvas, paperByTemplate[templateId]);

  if (templateId === "slow") {
    const photo = await makeSamplePhoto("./sample-still-life.jpg", 56, 112, 250, 272, -3.2);
    const title = makeTextbox("把日子\n慢慢收好", { left: 350, top: 120, width: 220, fontSize: 42, lineHeight: 1.2, fontWeight: 560, charSpacing: 35 });
    const subtitle = makeTextbox("SUNDAY, SLOWLY", { left: 354, top: 247, width: 185, fontFamily: "'Noto Sans SC Variable', sans-serif", fontSize: 9, fontWeight: 720, fill: "#b95d49", charSpacing: 250 });
    const datePill = decorateObject(new Group([
      new Rect({ left: 0, top: 0, width: 132, height: 39, rx: 20, ry: 20, fill: "#bd654f" }),
      new Textbox("10  /  08  /  26", { left: 16, top: 13, width: 100, fontFamily: "'Noto Sans SC Variable', sans-serif", fontSize: 9, fontWeight: 700, fill: "#fffaf1", charSpacing: 75, textAlign: "center" }),
    ], { left: 422, top: 54, angle: 1.5 }), "decor");
    const note = makeNote(76, 524, 474, 190, "今天的小事", "01  走了一条从没走过的小路\n02  买到刚出炉的肉桂卷\n03  傍晚的风里已经有秋天了", "#efe3c9", 1);
    const tiny = makeTextbox("留一点空白，\n给明天的好天气。", { left: 386, top: 430, width: 158, fontFamily: "'LXGW WenKai', cursive", fontSize: 15, lineHeight: 1.65, fill: "#756156", angle: -2 });
    canvas.add(photo, makeTape(118, 91, 4, "#d6aa69", "AFTERNOON"), title, subtitle, datePill, createSticker("flower", 509, 409), tiny, note);
  }

  if (templateId === "travel") {
    canvas.add(
      makeTextbox("沿途收集", { left: 52, top: 54, width: 260, fontSize: 42, fontWeight: 560, fill: "#344e5a" }),
      makeTextbox("TRAVEL NOTES · 2026", { left: 55, top: 111, width: 230, fontFamily: "'Noto Sans SC Variable', sans-serif", fontSize: 9, fontWeight: 700, fill: "#6e8893", charSpacing: 180 }),
      new Line([54, 145, 566, 145], { stroke: "#9eb2b8", strokeWidth: 1, strokeDashArray: [2, 7] }),
      makeNote(54, 190, 302, 236, "今日路线", "车站 → 海边 → 老街\n\n风从窗缝里吹进来，\n地图的折痕刚好停在目的地。", "#edf0ec", -1.2),
      createSticker("ticket", 390, 184),
      createSticker("stamp", 459, 280),
      makeTape(370, 402, 5, "#7f9da8", "WAY TO THE SEA"),
      makeTextbox("下一站，也许是风知道的地方。", { left: 92, top: 515, width: 430, fontFamily: "'LXGW WenKai', cursive", fontSize: 24, lineHeight: 1.5, fill: "#516976", angle: -1 }),
      makeNote(124, 626, 370, 104, date, "把票根、路线和一句话留在这里。", "#d9e5e4", 1.5),
    );
  }

  if (templateId === "cafe") {
    canvas.add(
      makeTextbox("街角咖啡店", { left: 50, top: 52, width: 380, fontSize: 38, fontWeight: 560, fill: "#4d392f" }),
      makeTextbox("COFFEE / NOTE  ·  08.10", { left: 53, top: 108, width: 280, fontFamily: "'Noto Sans SC Variable', sans-serif", fontSize: 9, fontWeight: 700, fill: "#9c765f", charSpacing: 180 }),
      createSticker("coffee", 442, 55),
      makeNote(54, 176, 512, 188, "今日菜单", "手冲  ·  日晒埃塞俄比亚\n肉桂卷  ·  刚刚出炉\n窗边座位  ·  下午四点的光", "#ead9bf", -1),
      makeTape(221, 154, -2, "#c48d68", "A CUP OF SLOW"),
      makeTextbox("气味备忘", { left: 69, top: 420, width: 180, fontSize: 22, fontWeight: 620 }),
      makeTextbox("柑橘、蜂蜜、烤坚果，\n最后留下一点微苦。", { left: 69, top: 465, width: 270, fontFamily: "'LXGW WenKai', cursive", fontSize: 22, lineHeight: 1.7, fill: "#6d5548" }),
      createSticker("lemon", 402, 434),
      makeNote(84, 620, 440, 104, "给今天打分", "光线  9/10     咖啡  8/10     心情  10/10", "#f6eddf", 1.3),
    );
  }

  canvas.add(photo, tape, title, subtitle, datePill, coffee, tinyNote, notePaper, noteTitle, notes, flower);
  canvas.requestRenderAll();
}

function migrateLegacyNoteGroup(canvas: Canvas) {
  const legacyGroup = canvas.getObjects().find((object) => (
    object instanceof Group
    && (object as JournalObject).journalKind === "decor"
    && object.getObjects().some((child) => child instanceof Textbox && child.text === "今天的小事")
  ));
  if (!(legacyGroup instanceof Group)) return false;

  const textboxes = legacyGroup.getObjects().filter((child) => child instanceof Textbox) as Textbox[];
  const legacyTitle = textboxes.find((textbox) => textbox.text === "今天的小事");
  const legacyBody = textboxes.find((textbox) => textbox !== legacyTitle);
  const left = legacyGroup.left ?? 76;
  const top = legacyGroup.top ?? 510;
  const angle = legacyGroup.angle ?? 1.2;
  const scaleX = legacyGroup.scaleX ?? 1;
  const scaleY = legacyGroup.scaleY ?? 1;

  const paper = decorateObject(new Rect({
    left,
    top,
    width: 474,
    height: 206,
    scaleX,
    scaleY,
    fill: "#efe3c9",
    rx: 4,
    ry: 4,
    angle,
    shadow: new Shadow({ color: "rgba(71, 47, 34, .12)", blur: 14, offsetY: 7 }),
  }), "decor");
  const title = decorateObject(new Textbox(legacyTitle?.text ?? "今天的小事", {
    left: left + 28 * scaleX,
    top: top + 25 * scaleY,
    width: 150 * scaleX,
    fontFamily: legacyTitle?.fontFamily ?? "Georgia, 'Songti SC', serif",
    fontSize: (legacyTitle?.fontSize ?? 20) * scaleY,
    fontWeight: legacyTitle?.fontWeight ?? 600,
    fill: typeof legacyTitle?.fill === "string" ? legacyTitle.fill : "#5e473b",
    angle,
  }), "text");
  const body = decorateObject(new Textbox(legacyBody?.text ?? "", {
    left: left + 30 * scaleX,
    top: top + 70 * scaleY,
    width: 390 * scaleX,
    fontFamily: legacyBody?.fontFamily ?? "Arial, 'PingFang SC', sans-serif",
    fontSize: (legacyBody?.fontSize ?? 16) * scaleY,
    lineHeight: legacyBody?.lineHeight ?? 1.82,
    fill: typeof legacyBody?.fill === "string" ? legacyBody.fill : "#665247",
    angle,
  }), "text");

  canvas.remove(legacyGroup);
  canvas.add(paper, title, body);
  return true;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const request = new FileReader();
    request.onload = () => resolve(String(request.result));
    request.onerror = () => reject(request.error);
    request.readAsDataURL(file);
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("image decode failed"));
    image.src = src;
  });
}

async function addStickerOutline(dataUrl: string, outline: number) {
  if (outline <= 0) return dataUrl;
  const image = await loadHtmlImage(dataUrl);
  const padding = outline + 3;
  const width = image.naturalWidth + padding * 2;
  const height = image.naturalHeight + padding * 2;
  const mask = document.createElement("canvas");
  mask.width = width;
  mask.height = height;
  const maskContext = mask.getContext("2d");
  if (!maskContext) throw new Error("canvas unavailable");
  maskContext.drawImage(image, padding, padding);
  maskContext.globalCompositeOperation = "source-in";
  maskContext.fillStyle = "#fffdf8";
  maskContext.fillRect(0, 0, width, height);

  const output = document.createElement("canvas");
  output.width = width;
  output.height = height;
  const outputContext = output.getContext("2d");
  if (!outputContext) throw new Error("canvas unavailable");
  for (let radius = 1; radius <= outline; radius += 1) {
    const steps = Math.max(16, radius * 8);
    for (let index = 0; index < steps; index += 1) {
      const angle = (Math.PI * 2 * index) / steps;
      outputContext.drawImage(mask, Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
  }
  outputContext.drawImage(image, padding, padding);
  return output.toDataURL("image/png");
}

function objectLabel(object: JournalObject | null) {
  if (!object) return "未选择元素";
  const labels = { text: "文字", photo: "照片", sticker: "手绘贴纸", tape: "纸胶带", decor: "装饰组合", paper: "纸张纹理" };
  return object.journalKind ? labels[object.journalKind] : "画布元素";
}

export default function JournalStudio() {
  const canvasElementRef = useRef<HTMLCanvasElement | null>(null);
  const fabricCanvasRef = useRef<Canvas | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fontInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const pagesRef = useRef<JournalPage[]>(INITIAL_PAGES);
  const booksRef = useRef<JournalBook[]>([INITIAL_BOOK]);
  const materialsRef = useRef<MaterialAsset[]>([]);
  const fontsRef = useRef<SavedFont[]>([]);
  const activeIdRef = useRef(INITIAL_PAGES[0].id);
  const activeBookIdRef = useRef(INITIAL_BOOK.id);
  const paperStyleRef = useRef(PAPER_STYLES[0].id);
  const saveTimerRef = useRef<number | null>(null);
  const historyTimerRef = useRef<number | null>(null);
  const undoStackRef = useRef<CanvasJSON[]>([]);
  const redoStackRef = useRef<CanvasJSON[]>([]);
  const historyApplyingRef = useRef(false);
  const loadingRef = useRef(false);
  const historyMutedRef = useRef(false);
  const historyRef = useRef<string[]>([]);
  const historyIndexRef = useRef(-1);

  const [pages, setPages] = useState<JournalPage[]>(INITIAL_PAGES);
  const [books, setBooks] = useState<JournalBook[]>([INITIAL_BOOK]);
  const [activePageId, setActivePageId] = useState(INITIAL_PAGES[0].id);
  const [activeBookId, setActiveBookId] = useState(INITIAL_BOOK.id);
  const [saveState, setSaveState] = useState("准备画布…");
  const [tool, setTool] = useState("select");
  const [panelTab, setPanelTab] = useState<PanelTab>("stickers");
  const [selectedLabel, setSelectedLabel] = useState("未选择元素");
  const [selectedKind, setSelectedKind] = useState<JournalObject["journalKind"]>();
  const [selectedLocked, setSelectedLocked] = useState(false);
  const [selectedColor, setSelectedColor] = useState(TEXT_COLORS[0]);
  const [selectedOpacity, setSelectedOpacity] = useState(100);
  const [selectedAngle, setSelectedAngle] = useState(0);
  const [selectedFontFamily, setSelectedFontFamily] = useState(FONT_OPTIONS[0].family);
  const [selectedFontSize, setSelectedFontSize] = useState(30);
  const [selectedPaperStyle, setSelectedPaperStyle] = useState(PAPER_STYLES[0].id);
  const [materials, setMaterials] = useState<MaterialAsset[]>([]);
  const [customFonts, setCustomFonts] = useState<SavedFont[]>([]);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [importQueue, setImportQueue] = useState<MaterialAsset[]>([]);
  const [isMakingSticker, setIsMakingSticker] = useState(false);
  const [modelProgress, setModelProgress] = useState(0);
  const [stickerOutline, setStickerOutline] = useState(8);
  const [stickerShadow, setStickerShadow] = useState(true);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [selectionPosition, setSelectionPosition] = useState<{ left: number; top: number } | null>(null);
  const [snapGuides, setSnapGuides] = useState<{ vertical?: number; horizontal?: number }>({});
  const [isBookLibraryOpen, setIsBookLibraryOpen] = useState(false);
  const [bookDialogMode, setBookDialogMode] = useState<"new" | "edit" | null>(null);
  const [editingBookId, setEditingBookId] = useState<string | null>(null);
  const [bookTitleDraft, setBookTitleDraft] = useState("");
  const [bookColorDraft, setBookColorDraft] = useState(BOOK_COLORS[0]);
  const [toast, setToast] = useState("");
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [snapGuide, setSnapGuide] = useState({ x: false, y: false });
  const [contextPosition, setContextPosition] = useState<{ x: number; y: number } | null>(null);
  const [exportMenu, setExportMenu] = useState(false);
  const [printImage, setPrintImage] = useState("");
  const [isDragging, setIsDragging] = useState(false);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2300);
  }, []);

  const syncActiveBook = useCallback((nextPages: JournalPage[], nextActiveId: string) => {
    const bookId = activeBookIdRef.current;
    const nextBooks = booksRef.current.map((book) => (
      book.id === bookId
        ? { ...book, pages: nextPages, activePageId: nextActiveId, updatedAt: Date.now() }
        : book
    ));
    booksRef.current = nextBooks;
    setBooks(nextBooks);
    return {
      activeBookId: bookId,
      books: nextBooks,
    } satisfies WorkspaceRecord;
  }, []);

  const persistCanvas = useCallback(async (canvas: Canvas) => {
    if (loadingRef.current) return;
    const id = activeIdRef.current;
    let preview: string | undefined;
    try {
      preview = canvas.toDataURL({ format: "png", multiplier: 0.18, quality: 0.78 });
    } catch {
      preview = undefined;
    }
    const canvasJson = serializeCanvas(canvas, paperStyleRef.current);
    const next = pagesRef.current.map((page) =>
      page.id === id ? { ...page, canvas: canvasJson, preview, paperStyle: paperStyleRef.current } : page,
    );
    pagesRef.current = next;
    setPages(next);
    await writeWorkspace(syncActiveBook(next, id));
    setSaveState("已保存到本机");
  }, [syncActiveBook]);

  const updateHistoryState = useCallback(() => {
    setCanUndo(undoStackRef.current.length > 1);
    setCanRedo(redoStackRef.current.length > 0);
  }, []);

  const resetCanvasHistory = useCallback((canvas: Canvas) => {
    undoStackRef.current = [serializeCanvas(canvas, paperStyleRef.current)];
    redoStackRef.current = [];
    updateHistoryState();
  }, [updateHistoryState]);

  const scheduleHistory = useCallback((canvas: Canvas) => {
    if (loadingRef.current || historyApplyingRef.current) return;
    if (historyTimerRef.current) window.clearTimeout(historyTimerRef.current);
    historyTimerRef.current = window.setTimeout(() => {
      const snapshot = serializeCanvas(canvas, paperStyleRef.current);
      const previous = undoStackRef.current.at(-1);
      if (!previous || JSON.stringify(previous) !== JSON.stringify(snapshot)) {
        undoStackRef.current.push(snapshot);
        if (undoStackRef.current.length > 60) undoStackRef.current.shift();
        redoStackRef.current = [];
        updateHistoryState();
      }
    }, 260);
  }, [updateHistoryState]);

  const scheduleSave = useCallback(
    (canvas: Canvas) => {
      if (loadingRef.current || historyApplyingRef.current) return;
      scheduleHistory(canvas);
      setSaveState("保存中…");
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => void persistCanvas(canvas), 520);
    },
    [persistCanvas, scheduleHistory],
  );

  const undoCanvas = useCallback(async () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas || undoStackRef.current.length <= 1 || historyApplyingRef.current) return;
    if (historyTimerRef.current) window.clearTimeout(historyTimerRef.current);
    const current = undoStackRef.current.pop();
    if (current) redoStackRef.current.push(current);
    const previous = undoStackRef.current.at(-1);
    if (!previous) return;
    historyApplyingRef.current = true;
    try {
      canvas.discardActiveObject();
      await canvas.loadFromJSON(previous);
      enableRotationControls(canvas);
      const previousPaper = typeof previous.journalPaperId === "string" ? previous.journalPaperId : PAPER_STYLES[0].id;
      paperStyleRef.current = previousPaper;
      setSelectedPaperStyle(previousPaper);
      canvas.requestRenderAll();
    } finally {
      historyApplyingRef.current = false;
    }
    setSelectionPosition(null);
    setSnapGuides({});
    setSelectedLabel("未选择元素");
    updateHistoryState();
    await persistCanvas(canvas);
  }, [persistCanvas, updateHistoryState]);

  const redoCanvas = useCallback(async () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas || historyApplyingRef.current || redoStackRef.current.length === 0) return;
    const next = redoStackRef.current.pop();
    if (!next) return;
    if (historyTimerRef.current) window.clearTimeout(historyTimerRef.current);
    historyApplyingRef.current = true;
    try {
      await canvas.loadFromJSON(next);
      enableRotationControls(canvas);
      const nextPaper = typeof next.journalPaperId === "string" ? next.journalPaperId : PAPER_STYLES[0].id;
      paperStyleRef.current = nextPaper;
      setSelectedPaperStyle(nextPaper);
      canvas.requestRenderAll();
    } finally {
      historyApplyingRef.current = false;
    }
    undoStackRef.current.push(next);
    setSelectionPosition(null);
    setSnapGuides({});
    setSelectedLabel("未选择元素");
    updateHistoryState();
    await persistCanvas(canvas);
  }, [persistCanvas, updateHistoryState]);

  useEffect(() => {
    if (!canvasElementRef.current) return;
    let alive = true;
    const canvas = new Canvas(canvasElementRef.current, {
      width: PAGE_WIDTH,
      height: PAGE_HEIGHT,
      selection: true,
      preserveObjectStacking: true,
    });
    fabricCanvasRef.current = canvas;

    const updateSelectionPosition = () => {
      const selected = canvas.getActiveObject();
      if (!selected) {
        setSelectionPosition(null);
        return;
      }
      const bounds = selected.getBoundingRect();
      const toolbarBelow = bounds.top + bounds.height + 14;
      setSelectionPosition({
        left: Math.max(122, Math.min(PAGE_WIDTH - 122, bounds.left + bounds.width / 2)),
        top: toolbarBelow <= PAGE_HEIGHT - 44 ? toolbarBelow : Math.max(12, bounds.top - 92),
      });
    };
    const handleSelection = () => {
      const selected = canvas.getActiveObject() as JournalObject | null;
      setSelectedLabel(objectLabel(selected));
      updateSelectionPosition();
      if (selected) {
        const fill = selected.get("fill");
        if (typeof fill === "string") setSelectedColor(fill);
        setSelectedOpacity(Math.round((selected.opacity ?? 1) * 100));
        setSelectedAngle(normalizeAngle(selected.angle ?? 0));
        if (selected instanceof Textbox) {
          if (selected.fontFamily) setSelectedFontFamily(selected.fontFamily);
          if (selected.fontSize) setSelectedFontSize(Math.round(selected.fontSize));
        }
      }
    };
    const handleChange = () => {
      setSnapGuides({});
      updateSelectionPosition();
      scheduleSave(canvas);
    };
    const handleMoving = (event: { target?: FabricObject }) => {
      const target = event.target;
      if (!target) return;
      const bounds = target.getBoundingRect();
      const center = target.getCenterPoint();
      const threshold = 7;
      const margin = 38;
      let deltaX = 0;
      let deltaY = 0;
      let vertical: number | undefined;
      let horizontal: number | undefined;

      if (Math.abs(center.x - PAGE_WIDTH / 2) <= threshold) {
        deltaX = PAGE_WIDTH / 2 - center.x;
        vertical = PAGE_WIDTH / 2;
      } else if (Math.abs(bounds.left - margin) <= threshold) {
        deltaX = margin - bounds.left;
        vertical = margin;
      } else if (Math.abs(bounds.left + bounds.width - (PAGE_WIDTH - margin)) <= threshold) {
        deltaX = PAGE_WIDTH - margin - bounds.left - bounds.width;
        vertical = PAGE_WIDTH - margin;
      }

      if (Math.abs(center.y - PAGE_HEIGHT / 2) <= threshold) {
        deltaY = PAGE_HEIGHT / 2 - center.y;
        horizontal = PAGE_HEIGHT / 2;
      } else if (Math.abs(bounds.top - margin) <= threshold) {
        deltaY = margin - bounds.top;
        horizontal = margin;
      } else if (Math.abs(bounds.top + bounds.height - (PAGE_HEIGHT - margin)) <= threshold) {
        deltaY = PAGE_HEIGHT - margin - bounds.top - bounds.height;
        horizontal = PAGE_HEIGHT - margin;
      }

      if (deltaX || deltaY) {
        target.set({ left: (target.left ?? 0) + deltaX, top: (target.top ?? 0) + deltaY });
        target.setCoords();
      }
      setSnapGuides({ vertical, horizontal });
      updateSelectionPosition();
    };
    canvas.on("selection:created", handleSelection);
    canvas.on("selection:updated", handleSelection);
    canvas.on("selection:cleared", handleSelection);
    canvas.on("object:moving", handleMoving);
    canvas.on("object:scaling", handleSelection);
    canvas.on("object:rotating", handleSelection);
    canvas.on("object:modified", () => { clearGuides(); handleChange(); });
    canvas.on("object:added", handleChange);
    canvas.on("object:removed", handleChange);
    canvas.on("text:changed", handleChange);
    canvas.on("path:created", handleChange);
    canvas.on("object:moving", handleMoving);
    canvas.on("object:scaling", updateSelectionPosition);
    canvas.on("object:rotating", (event) => {
      if (event.target) setSelectedAngle(normalizeAngle(event.target.angle ?? 0));
      updateSelectionPosition();
    });
    canvas.on("mouse:up", () => setSnapGuides({}));

    const bootstrap = async () => {
      loadingRef.current = true;
      try {
        const [saved, savedMaterials, savedFonts] = await Promise.all([
          readWorkspace(),
          readCollection<MaterialAsset>(MATERIAL_STORE_NAME),
          readCollection<SavedFont>(FONT_STORE_NAME),
        ]);
        if (!alive) return;
        materialsRef.current = savedMaterials;
        fontsRef.current = savedFonts;
        setMaterials(savedMaterials);
        setCustomFonts(savedFonts);
        await Promise.all(savedFonts.map((font) => installFont(font).catch(() => undefined)));
        const legacyPages = saved?.pages?.length ? saved.pages : INITIAL_PAGES;
        const legacyActiveId = saved?.activeId && legacyPages.some((page) => page.id === saved.activeId)
          ? saved.activeId
          : legacyPages[0].id;
        const savedBooks = saved?.books?.filter((book) => book.pages?.length) ?? [];
        const restoredBooks = savedBooks.length ? savedBooks : [{
          ...INITIAL_BOOK,
          pages: legacyPages,
          activePageId: legacyActiveId,
          updatedAt: Date.now(),
        }];
        const restoredBookId = saved?.activeBookId && restoredBooks.some((book) => book.id === saved.activeBookId)
          ? saved.activeBookId
          : restoredBooks[0].id;
        const restoredBook = restoredBooks.find((book) => book.id === restoredBookId) ?? restoredBooks[0];
        const restoredPages = restoredBook.pages;
        const restoredId = restoredBook.activePageId && restoredPages.some((page) => page.id === restoredBook.activePageId)
          ? restoredBook.activePageId
          : restoredPages[0].id;
        booksRef.current = restoredBooks;
        activeBookIdRef.current = restoredBookId;
        pagesRef.current = restoredPages;
        activeIdRef.current = restoredId;
        setBooks(restoredBooks);
        setActiveBookId(restoredBookId);
        setPages(restoredPages);
        setActivePageId(restoredId);
        const page = restoredPages.find((item) => item.id === restoredId) ?? restoredPages[0];
        const restoredPaper = paperIdFromPage(page);
        paperStyleRef.current = restoredPaper;
        setSelectedPaperStyle(restoredPaper);
        if (page.canvas) {
          await canvas.loadFromJSON(page.canvas);
          migrateLegacyNoteGroup(canvas);
          enableRotationControls(canvas);
          applyPaperStyle(canvas, restoredPaper);
        } else if (page.sample) {
          createSamplePage(canvas, restoredPaper);
        } else {
          createBlankPage(canvas, page.date, restoredPaper);
        }
        canvas.requestRenderAll();
        setSaveState("已保存在这台设备");
      } catch {
        createSamplePage(canvas, paperStyleRef.current);
        setSaveState("仅在本次打开中保存");
      } finally {
        loadingRef.current = false;
        resetCanvasHistory(canvas);
        scheduleSave(canvas);
      }
    };
    void bootstrap();

    const handleKeyDown = (event: KeyboardEvent) => {
      const active = canvas.getActiveObject();
      const target = event.target as HTMLElement | null;
      const isTyping = target?.matches("input, textarea, select, [contenteditable='true']")
        || (active instanceof Textbox && active.isEditing);
      if (isTyping) return;
      const modifier = event.ctrlKey || event.metaKey;
      if (modifier && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) void redoCanvas();
        else void undoCanvas();
        return;
      }
      if (modifier && event.key.toLowerCase() === "y") {
        event.preventDefault();
        void redoCanvas();
        return;
      }
      if (!active) return;
      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        canvas.remove(active);
        canvas.discardActiveObject();
        canvas.requestRenderAll();
        handleSelection();
      }
    };
    window.addEventListener("keydown", handleDelete);

    return () => {
      alive = false;
      window.removeEventListener("keydown", handleDelete);
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      if (historyTimerRef.current) window.clearTimeout(historyTimerRef.current);
      canvas.dispose();
      fabricCanvasRef.current = null;
    };
  }, [redoCanvas, resetCanvasHistory, scheduleSave, undoCanvas]);

  const switchPage = async (id: string) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas || id === activeIdRef.current) return;
    canvas.isDrawingMode = false;
    await persistCanvas(canvas);
    const page = pagesRef.current.find((item) => item.id === id);
    if (!page) return;
    loadingRef.current = true;
    activeIdRef.current = id;
    setActivePageId(id);
    const nextPaper = paperIdFromPage(page);
    paperStyleRef.current = nextPaper;
    setSelectedPaperStyle(nextPaper);
    canvas.discardActiveObject();
    canvas.clear();
    if (page.canvas) {
      await canvas.loadFromJSON(page.canvas);
      migrateLegacyNoteGroup(canvas);
      enableRotationControls(canvas);
      applyPaperStyle(canvas, nextPaper);
    } else {
      createBlankPage(canvas, page.date, nextPaper);
    }
    canvas.requestRenderAll();
    loadingRef.current = false;
    setSelectedLabel("未选择元素");
    setSelectionPosition(null);
    resetCanvasHistory(canvas);
    scheduleSave(canvas);
  };

  const activateBook = async (book: JournalBook, canvas: Canvas) => {
    const nextPages = book.pages;
    const nextPageId = book.activePageId && nextPages.some((page) => page.id === book.activePageId)
      ? book.activePageId
      : nextPages[0].id;
    const page = nextPages.find((item) => item.id === nextPageId) ?? nextPages[0];
    loadingRef.current = true;
    activeBookIdRef.current = book.id;
    activeIdRef.current = nextPageId;
    pagesRef.current = nextPages;
    setActiveBookId(book.id);
    setActivePageId(nextPageId);
    setPages(nextPages);
    const nextPaper = paperIdFromPage(page);
    paperStyleRef.current = nextPaper;
    setSelectedPaperStyle(nextPaper);
    canvas.isDrawingMode = false;
    canvas.discardActiveObject();
    canvas.clear();
    if (page.canvas) {
      await canvas.loadFromJSON(page.canvas);
      migrateLegacyNoteGroup(canvas);
      enableRotationControls(canvas);
      applyPaperStyle(canvas, nextPaper);
    } else if (page.sample) {
      createSamplePage(canvas, nextPaper);
    } else {
      createBlankPage(canvas, page.date, nextPaper);
    }
    canvas.requestRenderAll();
    loadingRef.current = false;
    setSelectedLabel("未选择元素");
    setSelectionPosition(null);
    resetCanvasHistory(canvas);
  };

  const switchBook = async (bookId: string) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    if (bookId === activeBookIdRef.current) {
      setIsBookLibraryOpen(false);
      return;
    }
    await persistCanvas(canvas);
    const book = booksRef.current.find((item) => item.id === bookId);
    if (!book) return;
    await activateBook(book, canvas);
    setIsBookLibraryOpen(false);
    scheduleSave(canvas);
    showToast(`已打开「${book.title}」`);
  };

  const openNewBookDialog = () => {
    setEditingBookId(null);
    setBookTitleDraft(`我的手帐 ${booksRef.current.length + 1}`);
    setBookColorDraft(BOOK_COLORS[booksRef.current.length % BOOK_COLORS.length]);
    setBookDialogMode("new");
  };

  const openEditBookDialog = (book: JournalBook) => {
    setEditingBookId(book.id);
    setBookTitleDraft(book.title);
    setBookColorDraft(book.coverColor);
    setBookDialogMode("edit");
  };

  const saveBookDialog = async () => {
    const title = bookTitleDraft.trim();
    const canvas = fabricCanvasRef.current;
    if (!title) {
      showToast("请给这本手帐起一个标题");
      return;
    }
    if (!canvas) return;
    await persistCanvas(canvas);
    if (bookDialogMode === "edit" && editingBookId) {
      const nextBooks = booksRef.current.map((book) => (
        book.id === editingBookId
          ? { ...book, title, coverColor: bookColorDraft, updatedAt: Date.now() }
          : book
      ));
      booksRef.current = nextBooks;
      setBooks(nextBooks);
      await writeWorkspace({
        activeBookId: activeBookIdRef.current,
        books: nextBooks,
      });
      setBookDialogMode(null);
      showToast("手帐信息已更新");
      return;
    }

    const now = new Date();
    const pageId = `page-${now.getTime()}`;
    const firstPage: JournalPage = {
      id: pageId,
      title: "扉页",
      date: `${now.getMonth() + 1}月${now.getDate()}日 · 今天`,
      accent: bookColorDraft,
      paperStyle: PAPER_STYLES[0].id,
    };
    const newBook: JournalBook = {
      id: `book-${now.getTime()}`,
      title,
      coverColor: bookColorDraft,
      createdAt: now.getTime(),
      updatedAt: now.getTime(),
      activePageId: pageId,
      pages: [firstPage],
    };
    const nextBooks = [...booksRef.current, newBook];
    booksRef.current = nextBooks;
    setBooks(nextBooks);
    await activateBook(newBook, canvas);
    setBookDialogMode(null);
    setIsBookLibraryOpen(false);
    await persistCanvas(canvas);
    showToast(`「${title}」已经建好`);
  };

  const deleteBook = async (bookId: string) => {
    if (booksRef.current.length <= 1) {
      showToast("至少保留一本手帐");
      return;
    }
    const book = booksRef.current.find((item) => item.id === bookId);
    if (!book || !window.confirm(`确定删除「${book.title}」吗？这本手帐里的页面也会一起删除。`)) return;
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    await persistCanvas(canvas);
    const remaining = booksRef.current.filter((item) => item.id !== bookId);
    booksRef.current = remaining;
    setBooks(remaining);
    if (bookId === activeBookIdRef.current) {
      await activateBook(remaining[0], canvas);
      await persistCanvas(canvas);
    } else {
      await writeWorkspace({
        activeBookId: activeBookIdRef.current,
        books: remaining,
      });
    }
    showToast("手帐已经删除");
  };

  const addPage = async () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    canvas.isDrawingMode = false;
    await persistCanvas(canvas);
    const now = new Date();
    const id = `page-${now.getTime()}`;
    const chosen = template ? TEMPLATES.find((item) => item.id === template) : undefined;
    const newPage: JournalPage = {
      id,
      title: chosen?.name ?? "新的一页",
      date: `${now.getMonth() + 1}月${now.getDate()}日 · 今天`,
      accent: PAPER_COLORS[(pagesRef.current.length + 2) % PAPER_COLORS.length],
      paperStyle: PAPER_STYLES[0].id,
    };
    const next = [...pagesRef.current, newPage];
    pagesRef.current = next;
    setPages(next);
    activeIdRef.current = id;
    setActivePageId(id);
    paperStyleRef.current = PAPER_STYLES[0].id;
    setSelectedPaperStyle(PAPER_STYLES[0].id);
    loadingRef.current = true;
    canvas.clear();
    createBlankPage(canvas, newPage.date, PAPER_STYLES[0].id);
    loadingRef.current = false;
    setSelectionPosition(null);
    resetCanvasHistory(canvas);
    scheduleSave(canvas);
    showToast(template ? `“${chosen?.name}”模板已经铺好` : "新纸页已经铺好");
  };

  const applyTemplate = async (template: TemplateId) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    const chosen = TEMPLATES.find((item) => item.id === template);
    if (!window.confirm(`套用“${chosen?.name}”会替换当前页面内容，是否继续？`)) return;
    loadingRef.current = true;
    await buildTemplate(canvas, template, pagesRef.current.find((page) => page.id === activeIdRef.current)?.date ?? "今天");
    loadingRef.current = false;
    const next = pagesRef.current.map((page) => page.id === activeIdRef.current ? { ...page, title: chosen?.name ?? page.title, accent: chosen?.accent ?? page.accent, template } : page);
    pagesRef.current = next;
    setPages(next);
    resetHistory(canvas);
    scheduleSave(canvas);
    showToast("模板已套用，仍然可以自由移动每个元素");
  };

  const addText = () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    canvas.isDrawingMode = false;
    const text = decorateObject(
      new Textbox("双击写下此刻…", {
        left: 170,
        top: 320,
        width: 280,
        fontFamily: selectedFontFamily,
        fontSize: selectedFontSize,
        lineHeight: 1.35,
        fill: selectedColor,
        textAlign: "center",
      }),
      "text",
    );
    canvas.add(text);
    canvas.setActiveObject(text);
    canvas.requestRenderAll();
    setTool("text");
    updateSelectionState(canvas);
  };

  const addSticker = (id: StickerId) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    canvas.isDrawingMode = false;
    const object = decorateObject(
      new Textbox(sticker, { left: 265, top: 355, width: 100, fontSize: 76, textAlign: "center" }),
      "sticker",
    );
    canvas.add(object);
    canvas.setActiveObject(object);
    canvas.requestRenderAll();
    setSelectedLabel("贴纸");
    setTool("sticker");
    showToast("贴纸已放到纸上");
  };

  const addPaperSticker = (templateId: string) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    canvas.isDrawingMode = false;
    const object = makePaperSticker(templateId);
    canvas.add(object);
    canvas.setActiveObject(object);
    canvas.requestRenderAll();
    setSelectedLabel("纸品贴纸");
    setTool("sticker");
    showToast("纸品贴纸已放到纸上");
  };

  const addTape = (styleId = TAPE_STYLES[0].id) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    canvas.isDrawingMode = false;
    const tape = makeStyledTape(styleId);
    canvas.add(tape);
    canvas.setActiveObject(tape);
    canvas.requestRenderAll();
    setTool("tape");
    updateSelectionState(canvas);
  };

  const toggleDraw = () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    const next = !canvas.isDrawingMode;
    canvas.isDrawingMode = next;
    if (next) {
      const brush = new PencilBrush(canvas);
      brush.color = selectedColor;
      brush.width = 3;
      canvas.freeDrawingBrush = brush;
      canvas.discardActiveObject();
    }
    setTool(next ? "draw" : "select");
    showToast(next ? "画笔已打开，直接在纸上画吧" : "已回到选择模式");
  };

  const selectTool = () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    canvas.isDrawingMode = false;
    setTool("select");
  };

  const openImagePicker = () => {
    const canvas = fabricCanvasRef.current;
    if (canvas) canvas.isDrawingMode = false;
    setTool("photo");
    fileInputRef.current?.click();
  };

  const openStylePanel = () => {
    const canvas = fabricCanvasRef.current;
    if (canvas) canvas.isDrawingMode = false;
    setTool("select");
    setPanelTab("style");
  };

  const addImageToCanvas = async (
    dataUrl: string,
    offset = 0,
    options: { sticker?: boolean; shadow?: boolean } = {},
  ) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    canvas.isDrawingMode = false;
    const image = await FabricImage.fromURL(dataUrl);
    const maxWidth = 300;
    const maxHeight = 330;
    const scale = Math.min(maxWidth / (image.width || maxWidth), maxHeight / (image.height || maxHeight), 1);
    image.set({
      left: PAGE_WIDTH / 2 + offset,
      top: PAGE_HEIGHT / 2 + offset,
      originX: "center",
      originY: "center",
      scaleX: scale,
      scaleY: scale,
      stroke: options.sticker ? undefined : "#fffdf8",
      strokeWidth: options.sticker ? 0 : 12 / scale,
      strokeUniform: true,
      shadow: options.shadow === false
        ? undefined
        : new Shadow({
            color: options.sticker ? "rgba(63, 40, 28, .2)" : "rgba(63, 40, 28, .22)",
            blur: options.sticker ? 10 : 18,
            offsetY: options.sticker ? 5 : 9,
          }),
    });
    decorateObject(image, options.sticker ? "sticker" : "photo");
    canvas.add(image);
    canvas.setActiveObject(image);
    canvas.requestRenderAll();
    setSelectedLabel(options.sticker ? "贴纸" : "照片");
    setTool(options.sticker ? "select" : "photo");
  };

  const importImageFiles = async (files: File[]) => {
    const canvas = fabricCanvasRef.current;
    if (canvas) canvas.isDrawingMode = false;
    const imageFiles = files.filter((file) => file.type.startsWith("image/"));
    if (!imageFiles.length) {
      showToast("请选择 JPG、PNG、WEBP 等图片素材");
      return;
    }
    try {
      const imported = await Promise.all(imageFiles.map(async (file, index) => ({
        id: `material-${Date.now()}-${index}`,
        name: file.name,
        dataUrl: await fileToDataUrl(file),
        addedAt: Date.now() + index,
        kind: "photo" as const,
      })));
      const next = [...imported, ...materialsRef.current];
      materialsRef.current = next;
      setMaterials(next);
      await writeCollection(MATERIAL_STORE_NAME, next);
      setImportQueue((queue) => [...queue, ...imported]);
      showToast(`${imported.length} 个素材已收入素材盒，请选择使用方式`);
    } catch {
      showToast("素材读取失败，可能是文件过大或格式不支持");
    }
  };

  const handleImageUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    await importImageFiles(Array.from(event.target.files ?? []));
    event.target.value = "";
  };

  const finishImportChoice = () => {
    setImportQueue((queue) => queue.slice(1));
    setModelProgress(0);
  };

  const placeImportAsPhoto = async () => {
    const material = importQueue[0];
    if (!material) return;
    await addImageToCanvas(material.dataUrl);
    finishImportChoice();
    showToast("照片已放到纸上");
  };

  const makeImportSticker = async () => {
    const source = importQueue[0];
    if (!source || isMakingSticker) return;
    setIsMakingSticker(true);
    setModelProgress(1);
    try {
      const remover = await loadBackgroundRemover(setModelProgress);
      setModelProgress((progress) => Math.max(progress, 72));
      const transparentImage = await remover(source.dataUrl);
      const transparentDataUrl = await blobToDataUrl(await transparentImage.toBlob("image/png"));
      setModelProgress(92);
      const stickerDataUrl = await addStickerOutline(transparentDataUrl, stickerOutline);
      const name = `${source.name.replace(/\.[^.]+$/, "")}-贴纸.png`;
      const addedAt = source.addedAt + materialsRef.current.length + 1;
      const sticker: MaterialAsset = {
        id: `sticker-${source.id}-${materialsRef.current.length}`,
        name,
        dataUrl: stickerDataUrl,
        addedAt,
        kind: "sticker",
        sourceId: source.id,
      };
      const next = [sticker, ...materialsRef.current];
      materialsRef.current = next;
      setMaterials(next);
      await writeCollection(MATERIAL_STORE_NAME, next);
      await addImageToCanvas(sticker.dataUrl, 0, { sticker: true, shadow: stickerShadow });
      setModelProgress(100);
      finishImportChoice();
      showToast("主体已识别，贴纸已收入素材盒");
    } catch {
      setModelProgress(0);
      showToast("自动抠图失败，请刷新后重试，原图仍完整保留");
    } finally {
      setIsMakingSticker(false);
    }
  };

  const queueMaterialForCutout = (material: MaterialAsset) => {
    setImportQueue((queue) => [...queue, material]);
  };

  const removeMaterial = async (id: string) => {
    const next = materialsRef.current.filter((material) => material.id !== id);
    materialsRef.current = next;
    setMaterials(next);
    await writeCollection(MATERIAL_STORE_NAME, next);
    showToast("素材已从素材盒移除，不影响已贴到页面的内容");
  };

  const handleFontUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const id = `font-${Date.now()}`;
      const font: SavedFont = {
        id,
        label: file.name.replace(/\.[^.]+$/, ""),
        family: `ShiyueCustom_${id.replace(/-/g, "_")}`,
        dataUrl: await fileToDataUrl(file),
        addedAt: Date.now(),
      };
      await installFont(font);
      const next = [...fontsRef.current, font];
      fontsRef.current = next;
      setCustomFonts(next);
      await writeCollection(FONT_STORE_NAME, next);
      setSelectedFontFamily(font.family);
      const canvas = fabricCanvasRef.current;
      const active = canvas?.getActiveObject();
      if (canvas && active instanceof Textbox) {
        active.set("fontFamily", font.family);
        canvas.requestRenderAll();
        scheduleSave(canvas);
      }
      showToast(`字体「${font.label}」已加入字体盒`);
    } catch {
      showToast("字体加载失败，请尝试 TTF、OTF、WOFF 或 WOFF2 文件");
    } finally {
      event.target.value = "";
    }
    canvas.requestRenderAll();
    setTool("photo");
    updateSelectionState(canvas);
    showToast(added > 1 ? `${added} 张照片已经散落在纸页上` : added === 1 ? "照片已放进手帐" : "这些图片暂时无法读取");
  };

  const handleImageUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    await addPhotos(Array.from(event.target.files ?? []));
    event.target.value = "";
  };

  const handleDrop = async (event: ReactDragEvent<HTMLElement>) => {
    event.preventDefault();
    setIsDragging(false);
    await addPhotos(Array.from(event.dataTransfer.files));
  };

  const exportPng = () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    canvas.discardActiveObject();
    canvas.requestRenderAll();
    const dataUrl = canvas.toDataURL({ format: "png", multiplier: 3 });
    const link = document.createElement("a");
    const title = pagesRef.current.find((page) => page.id === activeIdRef.current)?.title ?? "我的手帐";
    link.download = `${title}-高清.png`;
    link.href = dataUrl;
    link.click();
    setExportMenu(false);
    showToast("3× 高清图片已经导出");
  };

  const exportPdf = () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    canvas.discardActiveObject();
    canvas.requestRenderAll();
    setPrintImage(canvas.toDataURL({ format: "png", multiplier: 2 }));
    setExportMenu(false);
    window.setTimeout(() => window.print(), 120);
    showToast("在打印面板中选择“存储为 PDF”");
  };

  const exportBackup = async () => {
    const canvas = fabricCanvasRef.current;
    if (canvas) await persistCanvas(canvas);
    const backup: JournalBackup = {
      format: "shiyue-journal",
      version: 2,
      exportedAt: new Date().toISOString(),
      workspace: {
        activeBookId: activeBookIdRef.current,
        books: booksRef.current,
      },
      materials: materialsRef.current,
      fonts: fontsRef.current,
    };
    const blob = new Blob([JSON.stringify(backup)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.download = `拾页手帐库备份-${new Date().toISOString().slice(0, 10)}.shiyue.json`;
    link.href = url;
    link.click();
    URL.revokeObjectURL(url);
    showToast("全部手帐备份已经下载");
  };

  const handleBackupImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const backup = JSON.parse(await file.text()) as Partial<JournalBackup>;
      if (
        backup.format !== "shiyue-journal" ||
        (backup.version !== 1 && backup.version !== 2) ||
        (!backup.workspace?.pages?.length && !backup.workspace?.books?.some((book) => book.pages?.length)) ||
        !Array.isArray(backup.materials) ||
        !Array.isArray(backup.fonts)
      ) {
        throw new Error("invalid backup");
      }
      await Promise.all([
        writeWorkspace(backup.workspace),
        writeCollection(MATERIAL_STORE_NAME, backup.materials),
        writeCollection(FONT_STORE_NAME, backup.fonts),
      ]);
      showToast("备份已恢复，正在重新打开手帐…");
      window.setTimeout(() => window.location.reload(), 700);
    } catch {
      showToast("无法恢复：请选择由拾页导出的备份文件");
    } finally {
      event.target.value = "";
    }
  };

  const updateActiveObject = (updates: Partial<FabricObject>) => {
    const canvas = fabricCanvasRef.current;
    const object = canvas?.getActiveObject();
    if (!canvas || !object) {
      showToast("先在纸上选中一个元素");
      return;
    }
    object.set(updates);
    object.setCoords();
    canvas.requestRenderAll();
    scheduleHistory(canvas);
    scheduleSave(canvas);
    updateSelectionState(canvas);
  };

  const applyRotation = (angle: number) => {
    const canvas = fabricCanvasRef.current;
    const object = canvas?.getActiveObject();
    if (!canvas || !object) {
      showToast("先在纸上选中一个素材");
      return;
    }
    const nextAngle = normalizeAngle(angle);
    object.rotate(nextAngle);
    object.setCoords();
    setSelectedAngle(nextAngle);
    canvas.requestRenderAll();
    scheduleSave(canvas);
  };

  const rotateActive = (amount: number) => {
    const object = fabricCanvasRef.current?.getActiveObject();
    if (!object) {
      showToast("先在纸上选中一个素材");
      return;
    }
    applyRotation((object.angle ?? 0) + amount);
  };

  const applyColor = (color: string) => {
    setSelectedColor(color);
    const canvas = fabricCanvasRef.current;
    if (canvas?.isDrawingMode && canvas.freeDrawingBrush) canvas.freeDrawingBrush.color = color;
    const object = canvas?.getActiveObject();
    if (canvas && object && !(object instanceof FabricImage)) {
      object.set("fill", color);
      canvas.requestRenderAll();
      scheduleHistory(canvas);
      scheduleSave(canvas);
    }
  };

  const applyFont = async (fontFamily: string) => {
    setSelectedFontFamily(fontFamily);
    try {
      await document.fonts.load(`16px ${fontFamily}`);
    } catch {
      // System fallback fonts do not always report load status consistently.
    }
    const canvas = fabricCanvasRef.current;
    const object = canvas?.getActiveObject();
    if (canvas && object instanceof Textbox) {
      object.set("fontFamily", fontFamily);
      canvas.requestRenderAll();
      scheduleSave(canvas);
    }
  };

  const applyFontSize = (fontSize: number) => {
    setSelectedFontSize(fontSize);
    const canvas = fabricCanvasRef.current;
    const object = canvas?.getActiveObject();
    if (canvas && object instanceof Textbox) {
      object.set("fontSize", fontSize);
      canvas.requestRenderAll();
      scheduleSave(canvas);
    }
  };

  const setPaper = (styleId: string) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    paperStyleRef.current = styleId;
    setSelectedPaperStyle(styleId);
    applyPaperStyle(canvas, styleId);
    scheduleSave(canvas);
    showToast("纸张质感已经换好");
  };

  const duplicateActive = async () => {
    const canvas = fabricCanvasRef.current;
    const active = canvas?.getActiveObject() as JournalObject | null;
    if (!canvas || !active) {
      showToast("先选中想复制的元素");
      return;
    }
    const clone = await active.clone(CUSTOM_PROPS) as JournalObject;
    clone.set({ left: (active.left ?? 0) + 22, top: (active.top ?? 0) + 22 });
    clone.journalLocked = false;
    clone.set({ lockMovementX: false, lockMovementY: false, lockScalingX: false, lockScalingY: false, lockRotation: false });
    canvas.add(clone);
    canvas.setActiveObject(clone);
    canvas.requestRenderAll();
    updateSelectionState(canvas);
  };

  const toggleLock = () => {
    const canvas = fabricCanvasRef.current;
    const active = canvas?.getActiveObject() as JournalObject | null;
    if (!canvas || !active) {
      showToast("先选中想锁定的元素");
      return;
    }
    const next = !active.journalLocked;
    active.journalLocked = next;
    active.set({ lockMovementX: next, lockMovementY: next, lockScalingX: next, lockScalingY: next, lockRotation: next, hasControls: !next });
    canvas.requestRenderAll();
    scheduleHistory(canvas);
    scheduleSave(canvas);
    updateSelectionState(canvas);
    showToast(next ? "元素已经固定在纸上" : "元素已经解锁");
  };

  const cropActive = () => {
    const canvas = fabricCanvasRef.current;
    const active = canvas?.getActiveObject() as (FabricImage & JournalObject) | null;
    if (!canvas || !(active instanceof FabricImage) || active.journalKind !== "photo") {
      showToast("先选中一张导入的照片");
      return;
    }
    const originalWidth = active.journalOriginalWidth ?? active.width;
    const originalHeight = active.journalOriginalHeight ?? active.height;
    if (!originalWidth || !originalHeight) return;
    const displayWidth = active.getScaledWidth();
    if (active.journalCropMode === "square") {
      active.set({ width: originalWidth, height: originalHeight, cropX: 0, cropY: 0, scaleX: displayWidth / originalWidth, scaleY: displayWidth / originalWidth });
      active.journalCropMode = "original";
      showToast("照片已恢复原始比例");
    } else {
      const size = Math.min(originalWidth, originalHeight);
      active.set({ width: size, height: size, cropX: (originalWidth - size) / 2, cropY: (originalHeight - size) / 2, scaleX: displayWidth / size, scaleY: displayWidth / size });
      active.journalCropMode = "square";
      showToast("照片已聚焦裁成方形");
    }
    active.setCoords();
    canvas.requestRenderAll();
    scheduleHistory(canvas);
    scheduleSave(canvas);
    updateSelectionState(canvas);
  };

  const layerAction = (action: "front" | "back" | "delete") => {
    const canvas = fabricCanvasRef.current;
    const active = canvas?.getActiveObject() as JournalObject | null;
    if (!canvas || !active) {
      showToast("先选中一个元素");
      return;
    }
    if (active.journalLocked && action === "delete") {
      showToast("请先解锁这个元素");
      return;
    }
    if (action === "front") canvas.bringObjectToFront(active);
    if (action === "back") canvas.sendObjectBackwards(active);
    if (action === "delete") {
      canvas.remove(active);
      canvas.discardActiveObject();
      setSelectedLabel("未选择元素");
      setSelectionPosition(null);
    }
    canvas.requestRenderAll();
    scheduleHistory(canvas);
    scheduleSave(canvas);
  };

  const restoreHistory = async (nextIndex: number) => {
    const canvas = fabricCanvasRef.current;
    const snapshot = historyRef.current[nextIndex];
    if (!canvas || !snapshot) return;
    historyMutedRef.current = true;
    await canvas.loadFromJSON(JSON.parse(snapshot));
    historyIndexRef.current = nextIndex;
    historyMutedRef.current = false;
    canvas.requestRenderAll();
    canvas.discardActiveObject();
    updateSelectionState(canvas);
    syncHistoryState();
    scheduleSave(canvas);
  };

  const undo = useCallback(() => {
    if (historyIndexRef.current > 0) void restoreHistory(historyIndexRef.current - 1);
  // restoreHistory intentionally reads the current canvas/history refs.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const redo = useCallback(() => {
    if (historyIndexRef.current < historyRef.current.length - 1) void restoreHistory(historyIndexRef.current + 1);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updatePageTitle = (title: string) => {
    const next = pagesRef.current.map((page) => page.id === activePageId ? { ...page, title } : page);
    pagesRef.current = next;
    setPages(next);
    void writeWorkspace(syncActiveBook(next, activePageId));
  };

  useEffect(() => {
    const handleShortcuts = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.matches("input, textarea")) return;
      const mod = event.metaKey || event.ctrlKey;
      if (mod && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo(); else undo();
      }
      if (mod && event.key.toLowerCase() === "d") {
        event.preventDefault();
        void duplicateActive();
      }
      if (mod && event.key.toLowerCase() === "l") {
        event.preventDefault();
        toggleLock();
      }
    };
    window.addEventListener("keydown", handleShortcuts);
    return () => window.removeEventListener("keydown", handleShortcuts);
  });

  const activePage = pages.find((page) => page.id === activePageId) ?? pages[0];
  const activeBook = books.find((book) => book.id === activeBookId) ?? books[0];

  const handleToolClick = (event: ReactMouseEvent<HTMLButtonElement>, action: () => void) => {
    event.currentTarget.blur();
    action();
  };

  return (
    <main className="journal-app">
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true"><span>拾</span></div>
          <div>
            <div className="brand-name">拾页</div>
            <div className="brand-tagline">把日子贴进纸里</div>
          </div>
        </div>

        <div className="topbar-center" aria-label="当前页面信息">
          <span className="tiny-calendar">02</span>
          <input
            className="page-title-input"
            value={activePage?.title ?? ""}
            onChange={(event) => updatePageTitle(event.target.value)}
            aria-label="页面标题"
          />
          <span className="page-index">第 {Math.max(1, pages.findIndex((page) => page.id === activePageId) + 1)} 页</span>
        </div>

        <div className="topbar-actions">
          <span className="save-state"><i />{saveState}</span>
          <button className="quiet-button" type="button" onClick={() => void exportBackup()}>备份全部</button>
          <button className="export-button" type="button" onClick={exportPage}><span>↗</span> 导出图片</button>
        </div>
      </header>

      <div className="studio-shell">
        <aside className="page-sidebar" aria-label="手帐页面">
          <div className="sidebar-heading">
            <span>我的手帐库</span>
            <button type="button" className="round-add" onClick={openNewBookDialog} aria-label="新建手帐">＋</button>
          </div>
          <div className="book-library-control">
            <button type="button" className="current-book-switch" onClick={() => setIsBookLibraryOpen((open) => !open)} aria-expanded={isBookLibraryOpen}>
              <span className="book-color-dot" style={{ backgroundColor: activeBook?.coverColor }} />
              <span><small>当前手帐</small><b>{activeBook?.title ?? "未命名手帐"}</b></span>
              <i>{isBookLibraryOpen ? "⌃" : "⌄"}</i>
            </button>
            {isBookLibraryOpen && (
              <div className="book-library-list" aria-label="手帐管理">
                {books.map((book) => (
                  <div className={`book-library-item ${book.id === activeBookId ? "active" : ""}`} key={book.id}>
                    <button type="button" className="book-open-button" onClick={() => void switchBook(book.id)}>
                      <span style={{ backgroundColor: book.coverColor }}>拾</span>
                      <span><b>{book.title}</b><small>{book.pages.length} 页</small></span>
                    </button>
                    <button type="button" className="book-item-action" onClick={() => openEditBookDialog(book)} aria-label={`编辑 ${book.title}`}>✎</button>
                    <button type="button" className="book-item-action danger" onClick={() => void deleteBook(book.id)} aria-label={`删除 ${book.title}`}>×</button>
                  </div>
                ))}
                <button type="button" className="new-book-inline" onClick={openNewBookDialog}>＋ 新建一本手帐</button>
              </div>
            )}
          </div>
          <div className="journal-cover" style={{ backgroundColor: activeBook?.coverColor ?? BOOK_COLORS[0] }}>
            <div className="cover-label">{new Date(activeBook?.createdAt ?? INITIAL_BOOK.createdAt).getFullYear()}</div>
            <div className="cover-title">{activeBook?.title ?? "未命名手帐"}</div>
            <div className="cover-subtitle">{pages.length} PAGES · LOCAL JOURNAL</div>
            <span className="cover-flower">✿</span>
            <button type="button" className="cover-edit" onClick={() => activeBook && openEditBookDialog(activeBook)} aria-label="编辑当前手帐">✎</button>
          </div>
          <div className="page-count"><span>页面</span><b>{pages.length}</b></div>
          <nav className="page-list">
            {pages.map((page, index) => (
              <button
                type="button"
                key={page.id}
                className={`page-item ${page.id === activePageId ? "active" : ""}`}
                onClick={() => void switchPage(page.id)}
              >
                <span className="page-thumb" style={{ backgroundColor: page.accent }}>
                  {page.preview ? <img src={page.preview} alt="" /> : <span>{index === 0 ? "☕" : index === 1 ? "✓" : "✦"}</span>}
                </span>
                <span className="page-copy">
                  <strong>{page.title || "未命名页面"}</strong>
                  <small>{page.date}</small>
                </span>
                <span className="page-number">{String(index + 1).padStart(2, "0")}</span>
              </button>
            ))}
          </nav>
          <button type="button" className="new-page-button" onClick={addPage}><span>＋</span> 新建一页</button>
          <div className="local-note"><span>⌂</span><p><b>你的手帐只属于你</b><br />内容自动保存在这台设备</p></div>
        </aside>

        <section
          className={`workspace ${isDraggingFile ? "is-dragging-file" : ""}`}
          aria-label="手帐编辑区"
          onDragEnter={(event) => { event.preventDefault(); setIsDraggingFile(true); }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDraggingFile(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            setIsDraggingFile(false);
            void importImageFiles(Array.from(event.dataTransfer.files));
          }}
        >
          <div className="floating-toolbar" aria-label="编辑工具">
            <button type="button" className="history-tool" disabled={!canUndo} onClick={() => void undoCanvas()} title="撤销 Ctrl+Z"><span>↶</span><small>撤销</small></button>
            <button type="button" className="history-tool history-tool-end" disabled={!canRedo} onClick={() => void redoCanvas()} title="重做 Ctrl+Shift+Z"><span>↷</span><small>重做</small></button>
            <button type="button" className={tool === "select" ? "active" : ""} onClick={(event) => handleToolClick(event, selectTool)}><span>↖</span><small>选择</small></button>
            <button type="button" className={tool === "text" ? "active" : ""} onClick={(event) => handleToolClick(event, addText)}><span className="letter-tool">T</span><small>文字</small></button>
            <button type="button" className={tool === "sticker" ? "active" : ""} onClick={(event) => handleToolClick(event, () => { setPanelTab("stickers"); addSticker("🌼"); })}><span>✿</span><small>贴纸</small></button>
            <button type="button" className={tool === "photo" ? "active" : ""} onClick={openImagePicker}><span>▧</span><small>照片</small></button>
            <button type="button" className={tool === "draw" ? "active" : ""} onClick={(event) => handleToolClick(event, toggleDraw)}><span>〆</span><small>画笔</small></button>
            <button type="button" className={tool === "tape" ? "active" : ""} onClick={(event) => handleToolClick(event, addTape)}><span>▰</span><small>胶带</small></button>
            <button type="button" onClick={openStylePanel}><span>◐</span><small>纸张</small></button>
          </div>

          <input ref={fileInputRef} className="visually-hidden" type="file" accept="image/*" multiple onChange={handleImageUpload} />
          <input ref={fontInputRef} className="visually-hidden" type="file" accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2" onChange={handleFontUpload} />
          <input ref={backupInputRef} className="visually-hidden" type="file" accept=".json,application/json" onChange={handleBackupImport} />

          <div className="desk-surface">
            <div className="paper-stage">
              <span className="page-pin pin-left" aria-hidden="true" />
              <span className="page-pin pin-right" aria-hidden="true" />
              <canvas ref={canvasElementRef} aria-label="可编辑的手帐页面" />
              {typeof snapGuides.vertical === "number" && <span className="snap-guide vertical" style={{ left: snapGuides.vertical }} aria-hidden="true" />}
              {typeof snapGuides.horizontal === "number" && <span className="snap-guide horizontal" style={{ top: snapGuides.horizontal }} aria-hidden="true" />}
              {selectionPosition && (
                <div className="selection-toolbar" style={{ left: selectionPosition.left, top: selectionPosition.top }} aria-label={`${selectedLabel}快捷操作`}>
                  <button type="button" onClick={() => void duplicateActive()} title="复制">⧉</button>
                  <button type="button" onClick={() => rotateActive(-15)} title="向左旋转 15 度">↺</button>
                  <button type="button" onClick={() => rotateActive(15)} title="向右旋转 15 度">↻</button>
                  <button type="button" onClick={() => layerAction("front")} title="置顶">⇧</button>
                  <button type="button" onClick={() => layerAction("back")} title="下移">⇩</button>
                  <button type="button" onClick={openStylePanel} title="更多样式">◐</button>
                  <button type="button" className="quick-delete" onClick={() => layerAction("delete")} title="删除">×</button>
                </div>
              )}
            </div>
          </div>
          <div className="canvas-hint"><span>提示</span> 拖动会自动对齐 · 双击文字编辑 · Ctrl+Z 撤销</div>
        </section>

        <aside className="asset-panel" aria-label="素材和样式">
          <div className="panel-tabs">
            <button type="button" className={panelTab === "stickers" ? "active" : ""} onClick={() => setPanelTab("stickers")}>素材</button>
            <button type="button" className={panelTab === "style" ? "active" : ""} onClick={openStylePanel}>样式</button>
          </div>

          {panelTab === "stickers" ? (
            <>
              <section className="panel-section import-section">
                <div className="section-title"><span>我的素材</span><small>JPG · PNG · WEBP</small></div>
                <button type="button" className="import-dropzone" onClick={openImagePicker}>
                  <span className="import-icon">＋</span>
                  <b>导入照片或贴纸，可多选</b>
                  <small>素材会留在本机素材盒中，也可拖入纸面</small>
                </button>
                {materials.length > 0 && (
                  <div className="material-library" aria-label="已导入素材">
                    {materials.map((material) => (
                      <div className="material-tile" key={material.id}>
                        <button
                          type="button"
                          className={`material-preview ${material.kind === "sticker" ? "is-sticker" : ""}`}
                          onClick={() => void addImageToCanvas(material.dataUrl, 0, { sticker: material.kind === "sticker" })}
                          title={material.name}
                        >
                          <img src={material.dataUrl} alt={material.name} />
                        </button>
                        {material.kind !== "sticker" && (
                          <button type="button" className="material-cutout" onClick={() => queueMaterialForCutout(material)} aria-label={`将 ${material.name} 转为贴纸`}>✦</button>
                        )}
                        <button type="button" className="material-remove" onClick={() => void removeMaterial(material.id)} aria-label={`移除素材 ${material.name}`}>×</button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
              <section className="panel-section">
                <div className="section-title"><span>纸品贴纸</span><small>便签 · 票根 · 印章</small></div>
                <div className="paper-sticker-grid">
                  {PAPER_STICKERS.map((sticker) => (
                    <button type="button" key={sticker.id} className={`paper-sticker-card ${sticker.tone}`} onClick={() => addPaperSticker(sticker.id)} aria-label={`添加${sticker.name}`}>
                      <span>{sticker.mark}</span><small>{sticker.name}</small>
                    </button>
                  ))}
                </div>
              </section>
              <section className="panel-section">
                <div className="section-title"><span>今日小物</span><small>20 款 · 点击添加</small></div>
                <div className="sticker-grid">
                  {STICKERS.map((sticker) => (
                    <button type="button" key={sticker} onClick={() => addSticker(sticker)} aria-label={`添加贴纸 ${sticker}`}>{sticker}</button>
                  ))}
                </div>
              </section>
              <section className="panel-section tape-section">
                <div className="section-title"><span>纸胶带</span><small>6 款半透明纹样</small></div>
                <div className="tape-library">
                  {TAPE_STYLES.map((tape) => (
                    <button type="button" key={tape.id} className={`tape-swatch ${tape.id}`} style={{ backgroundColor: tape.color }} onClick={() => addTape(tape.id)}>{tape.label}</button>
                  ))}
                </div>
              </section>
            </>
          ) : (
            <>
              <section className="panel-section selection-card">
                <div className="section-title"><span>{selectedLabel}</span><small>元素设置</small></div>
                <div className="object-actions">
                  <button type="button" onClick={() => void duplicateActive()}><span>⧉</span>复制</button>
                  <button type="button" onClick={() => layerAction("front")}><span>⇧</span>置顶</button>
                  <button type="button" onClick={() => layerAction("back")}><span>⇩</span>下移</button>
                  <button type="button" className="danger" onClick={() => layerAction("delete")}><span>×</span>删除</button>
                </div>
                <label className="range-row">
                  <span>透明度</span>
                  <input
                    type="range"
                    min="10"
                    max="100"
                    value={selectedOpacity}
                    onChange={(event) => {
                      const value = Number(event.target.value);
                      setSelectedOpacity(value);
                      updateActiveObject({ opacity: value / 100 });
                    }}
                  />
                  <b>{selectedOpacity}%</b>
                </label>
                <div className="rotation-control">
                  <div className="rotation-heading">
                    <span>旋转角度</span>
                    <div>
                      <button type="button" onClick={() => rotateActive(-15)}>−15°</button>
                      <button type="button" onClick={() => applyRotation(0)}>归零</button>
                      <button type="button" onClick={() => rotateActive(15)}>＋15°</button>
                    </div>
                  </div>
                  <div className="rotation-inputs">
                    <input type="range" min="-180" max="180" value={selectedAngle} onChange={(event) => applyRotation(Number(event.target.value))} aria-label="素材旋转角度" />
                    <label><input type="number" min="-180" max="180" value={selectedAngle} onChange={(event) => applyRotation(Number(event.target.value) || 0)} aria-label="精确旋转角度" /><span>°</span></label>
                  </div>
                  <p>也可以拖动素材上方的圆形手柄自由旋转。</p>
                </div>
              </section>
              <section className="panel-section">
                <div className="section-title"><span>颜色</span><small>文字 · 画笔</small></div>
                <div className="color-row">
                  {TEXT_COLORS.map((color) => (
                    <button type="button" key={color} className={selectedColor === color ? "active" : ""} style={{ backgroundColor: color }} onClick={() => applyColor(color)} aria-label={`使用颜色 ${color}`} />
                  ))}
                </div>
              </section>
              <section className="panel-section">
                <div className="section-title"><span>字体盒</span><small>选中文字后应用</small></div>
                <div className="featured-font-grid" aria-label="推荐字体">
                  {FEATURED_FONTS.map((font) => (
                    <button
                      type="button"
                      key={font.label}
                      className={selectedFontFamily === font.family ? "active" : ""}
                      onClick={() => void applyFont(font.family)}
                    >
                      <span style={{ fontFamily: font.family }}>{font.sample}</span>
                      <small><b>{font.label}</b>{font.mood}<i>OFL</i></small>
                    </button>
                  ))}
                </div>
                <label className="field-label" htmlFor="font-family">全部字体</label>
                <select id="font-family" className="font-select" value={selectedFontFamily} onChange={(event) => void applyFont(event.target.value)}>
                  <optgroup label="常用字体">
                    {FONT_OPTIONS.map((font) => <option key={font.label} value={font.family}>{font.label}</option>)}
                  </optgroup>
                  {customFonts.length > 0 && (
                    <optgroup label="我的字体">
                      {customFonts.map((font) => <option key={font.id} value={font.family}>{font.label}</option>)}
                    </optgroup>
                  )}
                </select>
                <div className="font-size-heading"><span>字号</span><small>新文字也会沿用</small></div>
                <div className="font-size-presets">
                  {FONT_SIZE_PRESETS.map((size) => (
                    <button type="button" key={size} className={selectedFontSize === size ? "active" : ""} onClick={() => applyFontSize(size)}>{size}</button>
                  ))}
                </div>
                <div className="font-size-control">
                  <input type="range" min="8" max="120" value={selectedFontSize} aria-label="字号滑杆" onChange={(event) => applyFontSize(Number(event.target.value))} />
                  <label><input type="number" min="8" max="120" value={selectedFontSize} onChange={(event) => applyFontSize(Math.max(8, Math.min(120, Number(event.target.value) || 8)))} aria-label="精确字号" /><span>px</span></label>
                </div>
                <button type="button" className="wide-quiet-button" onClick={() => fontInputRef.current?.click()}>＋ 导入本机字体</button>
                <p className="panel-help">推荐字体均为 OFL 1.1 开放许可并随项目本地加载；仍支持导入 TTF、OTF、WOFF、WOFF2。</p>
              </section>
              <section className="panel-section">
                <div className="section-title"><span>纸张库</span><small>纹理会进入导出图片</small></div>
                <div className="paper-grid">
                  {PAPER_STYLES.map((paper) => (
                    <button
                      type="button"
                      key={paper.id}
                      className={selectedPaperStyle === paper.id ? "active" : ""}
                      style={{
                        backgroundColor: paper.base,
                        backgroundImage: paper.preview,
                        backgroundSize: paper.texture === "dot" ? "14px 14px" : paper.texture === "grid" ? "15px 15px" : paper.texture === "fine-grid" ? "10px 10px" : undefined,
                      }}
                      onClick={() => setPaper(paper.id)}
                      aria-label={`使用${paper.name}`}
                    >
                      <span><b>{paper.name}</b><small>{paper.note}</small></span>
                    </button>
                  ))}
                </div>
                <p className="panel-help">纸纹由本地画布生成，换页、撤销和导出时都会保留。</p>
              </section>
              <section className="panel-section">
                <div className="section-title"><span>本机数据</span><small>迁移 · 防丢失</small></div>
                <div className="data-actions">
                  <button type="button" onClick={() => void exportBackup()}>↓ 备份全部手帐</button>
                  <button type="button" onClick={() => backupInputRef.current?.click()}>↑ 恢复备份</button>
                </div>
                <p className="panel-help">备份包含所有手帐、页面、素材和自定义字体，换浏览器或电脑也能继续编辑。</p>
              </section>
            </>
          )}
          <div className="panel-footer"><span>✦</span> 慢慢记录，也是一种抵达</div>
        </aside>
      </div>

      {bookDialogMode && (
        <div className="book-dialog-backdrop" role="presentation">
          <section className="book-dialog" role="dialog" aria-modal="true" aria-labelledby="book-dialog-title">
            <div className="book-dialog-preview" style={{ backgroundColor: bookColorDraft }}>
              <small>{new Date().getFullYear()}</small>
              <b>{bookTitleDraft.trim() || "我的手帐"}</b>
              <span>PERSONAL JOURNAL</span>
              <i>✿</i>
            </div>
            <div className="book-dialog-form">
              <small>{bookDialogMode === "new" ? "NEW JOURNAL" : "JOURNAL SETTINGS"}</small>
              <h2 id="book-dialog-title">{bookDialogMode === "new" ? "新建一本手帐" : "编辑手帐"}</h2>
              <label htmlFor="book-title">手帐标题</label>
              <input id="book-title" autoFocus maxLength={24} value={bookTitleDraft} onChange={(event) => setBookTitleDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void saveBookDialog(); }} placeholder="例如：旅行拾光、每日小记" />
              <span className="book-color-label">封面颜色</span>
              <div className="book-color-picker">
                {BOOK_COLORS.map((color) => (
                  <button type="button" key={color} className={bookColorDraft === color ? "active" : ""} style={{ backgroundColor: color }} onClick={() => setBookColorDraft(color)} aria-label={`选择封面颜色 ${color}`} />
                ))}
              </div>
              <div className="book-dialog-actions">
                <button type="button" onClick={() => setBookDialogMode(null)}>取消</button>
                <button type="button" className="primary" onClick={() => void saveBookDialog()}>{bookDialogMode === "new" ? "建立手帐" : "保存修改"}</button>
              </div>
            </div>
          </section>
        </div>
      )}

      {importQueue[0] && (
        <div className="import-dialog-backdrop" role="presentation">
          <section className="import-dialog" role="dialog" aria-modal="true" aria-labelledby="import-dialog-title">
            <div className="import-dialog-preview">
              <img src={importQueue[0].dataUrl} alt={importQueue[0].name} />
              <span>{importQueue.length > 1 ? `还有 ${importQueue.length - 1} 个待处理` : "新素材"}</span>
            </div>
            <div className="import-dialog-copy">
              <div className="import-dialog-heading">
                <div>
                  <small>放进这一页</small>
                  <h2 id="import-dialog-title">照片，还是贴纸？</h2>
                </div>
                {!isMakingSticker && <button type="button" className="dialog-close" onClick={finishImportChoice} aria-label="稍后处理">×</button>}
              </div>
              <p className="import-filename">{importQueue[0].name}</p>

              <div className="sticker-options">
                <label>
                  <span>白边</span>
                  <input type="range" min="0" max="18" value={stickerOutline} disabled={isMakingSticker} onChange={(event) => setStickerOutline(Number(event.target.value))} />
                  <b>{stickerOutline}px</b>
                </label>
                <label className="shadow-option">
                  <input type="checkbox" checked={stickerShadow} disabled={isMakingSticker} onChange={(event) => setStickerShadow(event.target.checked)} />
                  <span>保留纸面阴影</span>
                </label>
              </div>

              {isMakingSticker && (
                <div className="model-progress" role="status">
                  <div><span style={{ width: `${Math.max(4, modelProgress)}%` }} /></div>
                  <p>{modelProgress < 70 ? "首次载入识别模型…" : modelProgress < 92 ? "正在识别主体与边缘…" : "正在制作贴纸白边…"}</p>
                </div>
              )}

              <div className="import-choice-actions">
                <button type="button" className="photo-choice" disabled={isMakingSticker} onClick={() => void placeImportAsPhoto()}>
                  <span>▧</span><b>作为照片</b><small>保留完整画面</small>
                </button>
                <button type="button" className="sticker-choice" disabled={isMakingSticker} onClick={() => void makeImportSticker()}>
                  <span>✦</span><b>{isMakingSticker ? "正在制作…" : "自动转贴纸"}</b><small>本地识别主体</small>
                </button>
              </div>
              <p className="model-note">首次使用会从本项目载入约 42 MB 模型，之后由浏览器缓存；无需外部服务，图片不会上传。</p>
            </div>
          </section>
        </div>
      )}

      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  );
}
