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
  PencilBrush,
  Polygon,
  Rect,
  Shadow,
  Textbox,
  Triangle,
} from "fabric";

const PAGE_WIDTH = 620;
const PAGE_HEIGHT = 820;
const DB_NAME = "shiyue-journal";
const STORE_NAME = "workspaces";
const WORKSPACE_KEY = "main";
const WORKSPACE_VERSION = 2;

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
  template?: TemplateId;
};

type WorkspaceRecord = {
  version?: number;
  activeId: string;
  pages: JournalPage[];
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

const STICKERS: Array<{ id: StickerId; label: string; note: string }> = [
  { id: "flower", label: "压花", note: "BOTANICAL" },
  { id: "cherry", label: "樱桃", note: "PICNIC" },
  { id: "leaf", label: "枝叶", note: "FIELD" },
  { id: "sun", label: "日光", note: "WEATHER" },
  { id: "cloud", label: "云朵", note: "WEATHER" },
  { id: "coffee", label: "咖啡", note: "DAILY" },
  { id: "ribbon", label: "缎带", note: "RIBBON" },
  { id: "cat", label: "小猫", note: "COMPANY" },
  { id: "lemon", label: "柠檬", note: "SUMMER" },
  { id: "stamp", label: "邮票", note: "POST" },
  { id: "ticket", label: "票根", note: "TRAVEL" },
  { id: "candle", label: "烛光", note: "NIGHT" },
];

const TEMPLATES: Array<{ id: TemplateId; name: string; subtitle: string; accent: string }> = [
  { id: "slow", name: "周日慢行", subtitle: "照片与随笔", accent: "#c86c54" },
  { id: "travel", name: "旅行票根", subtitle: "路线与纪念", accent: "#55798a" },
  { id: "cafe", name: "咖啡探店", subtitle: "菜单与气味", accent: "#936d58" },
  { id: "reading", name: "阅读摘录", subtitle: "句子与书评", accent: "#8f6779" },
  { id: "week", name: "一周小事", subtitle: "七日回顾", accent: "#718a73" },
  { id: "collage", name: "照片拼贴", subtitle: "四格记忆", accent: "#c3984d" },
];

const TEXT_COLORS = ["#3f332d", "#b95d49", "#6f876f", "#c08b39", "#527386", "#8e6477"];
const PAPERS: Array<{ id: PaperId; name: string; color: string; note: string }> = [
  { id: "cotton", name: "棉纸", color: "#fbf6ec", note: "细纤维" },
  { id: "oat", name: "燕麦", color: "#f1e6d4", note: "暖颗粒" },
  { id: "blush", name: "霞粉", color: "#f0dfdc", note: "柔粉纸" },
  { id: "sage", name: "鼠尾草", color: "#e6ece2", note: "植物纸" },
  { id: "mist", name: "雾蓝", color: "#e4ebed", note: "冷调纸" },
  { id: "ledger", name: "手帐格", color: "#f5edda", note: "浅方格" },
];

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME);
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

function decorateObject<T extends FabricObject>(object: T, kind: JournalObject["journalKind"], id?: string): T {
  const target = object as T & JournalObject;
  target.journalKind = kind;
  target.journalId = id;
  target.set({
    borderColor: "#b95d49",
    cornerColor: "#fffaf2",
    cornerStrokeColor: "#b95d49",
    cornerStyle: "circle",
    cornerSize: 11,
    padding: 6,
    transparentCorners: false,
  });
  return object;
}

function makeTextbox(text: string, options: ConstructorParameters<typeof Textbox>[1] = {}) {
  return decorateObject(
    new Textbox(text, {
      fontFamily: "'Noto Serif SC Variable', 'Songti SC', serif",
      fill: "#41342e",
      ...options,
    }),
    "text",
  );
}

function stickerShadow() {
  return new Shadow({ color: "rgba(63, 42, 29, .16)", blur: 8, offsetX: 1, offsetY: 4 });
}

function createSticker(id: StickerId, left = 270, top = 360) {
  const ink = "#4b4038";
  const cream = "#fffaf0";
  let parts: FabricObject[] = [];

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

async function makeSamplePhoto(url: string, left: number, top: number, width: number, height: number, angle = 0) {
  const image = await FabricImage.fromURL(url);
  const originalWidth = image.width || width;
  const originalHeight = image.height || height;
  const scale = Math.max(width / originalWidth, height / originalHeight);
  const cropWidth = width / scale;
  const cropHeight = height / scale;
  image.set({
    left: 12,
    top: 12,
    width: cropWidth,
    height: cropHeight,
    cropX: Math.max(0, (originalWidth - cropWidth) / 2),
    cropY: Math.max(0, (originalHeight - cropHeight) / 2),
    scaleX: scale,
    scaleY: scale,
  });
  const frame = new Rect({ left: 0, top: 0, width: width + 24, height: height + 58, fill: "#fffdf8", stroke: "#dfd4c5", strokeWidth: 1, shadow: new Shadow({ color: "rgba(60,39,27,.2)", blur: 16, offsetY: 9 }) });
  const caption = new Textbox("LE VU · UNSPLASH", { left: 18, top: height + 29, width: width - 12, fontFamily: "'Noto Sans SC Variable', sans-serif", fontSize: 8, charSpacing: 135, fill: "#746158", textAlign: "center" });
  return decorateObject(new Group([frame, image, caption], { left, top, angle }), "decor", "sample-photo");
}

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

  if (templateId === "reading") {
    canvas.add(
      makeTextbox("读到这里", { left: 54, top: 58, width: 270, fontSize: 42, fontWeight: 560, fill: "#5b4150" }),
      makeTextbox("READING MARGINS", { left: 58, top: 116, width: 230, fontFamily: "'Noto Sans SC Variable', sans-serif", fontSize: 9, fontWeight: 700, fill: "#9a7185", charSpacing: 210 }),
      new Line([54, 155, 566, 155], { stroke: "#c9abb8", strokeWidth: 1 }),
      makeTextbox("“重要的不是赶快抵达，\n而是在路上拥有自己的节奏。”", { left: 92, top: 220, width: 438, fontSize: 30, lineHeight: 1.7, fontWeight: 520, textAlign: "center", fill: "#4e3c45" }),
      makeTape(238, 184, -3, "#bd8291", "PAGE 128"),
      makeNote(70, 474, 480, 184, "页边批注", "我喜欢这句话的停顿。它提醒我，慢下来不是落后，而是在重新看见。", "#f1e6e0", 1),
      createSticker("candle", 452, 665),
      makeTextbox(date, { left: 74, top: 705, width: 250, fontFamily: "'LXGW WenKai', cursive", fontSize: 16, fill: "#8b6d79" }),
    );
  }

  if (templateId === "week") {
    canvas.add(
      makeTextbox("一周的小事", { left: 50, top: 48, width: 320, fontSize: 40, fontWeight: 560, fill: "#425544" }),
      makeTextbox("SEVEN QUIET DAYS", { left: 53, top: 104, width: 230, fontFamily: "'Noto Sans SC Variable', sans-serif", fontSize: 9, fontWeight: 700, fill: "#768b76", charSpacing: 200 }),
      createSticker("leaf", 468, 44),
    );
    const days = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
    days.forEach((day, index) => {
      const column = index % 2;
      const row = Math.floor(index / 2);
      const x = 52 + column * 260;
      const y = 166 + row * 142;
      canvas.add(decorateObject(new Group([
        new Rect({ left: 0, top: 0, width: 242, height: 122, rx: 3, ry: 3, fill: index === 6 ? "#dfe9dc" : "rgba(255,253,247,.72)", stroke: "rgba(102,126,101,.2)", strokeWidth: 1 }),
        new Textbox(day, { left: 16, top: 15, width: 55, fontFamily: "'Noto Sans SC Variable', sans-serif", fontSize: 10, fontWeight: 750, fill: "#6b826b", charSpacing: 150 }),
        new Textbox(index === 0 ? "买到喜欢的花" : index === 2 ? "傍晚下了一场雨" : index === 5 ? "睡到自然醒" : "写下一件小事…", { left: 16, top: 48, width: 205, fontFamily: "'LXGW WenKai', cursive", fontSize: 16, fill: "#5c6b5c" }),
      ], { left: x, top: y }), "decor"));
    });
  }

  if (templateId === "collage") {
    canvas.add(
      makeTextbox("四格记忆", { left: 50, top: 47, width: 280, fontSize: 40, fontWeight: 560, fill: "#455743" }),
      makeTextbox("PHOTO COLLAGE", { left: 53, top: 103, width: 190, fontFamily: "'Noto Sans SC Variable', sans-serif", fontSize: 9, fontWeight: 700, fill: "#7d8f78", charSpacing: 220 }),
      makeTape(412, 61, 5, "#d7a761", "AUGUST"),
    );
    const frames = [
      { x: 54, y: 170, w: 225, h: 205, a: -2 },
      { x: 332, y: 155, w: 232, h: 250, a: 2 },
      { x: 63, y: 440, w: 252, h: 232, a: 1 },
      { x: 356, y: 465, w: 200, h: 185, a: -2 },
    ];
    frames.forEach((frame, index) => {
      canvas.add(decorateObject(new Group([
        new Rect({ left: 0, top: 0, width: frame.w, height: frame.h, fill: "#fffdf8", shadow: new Shadow({ color: "rgba(59,41,29,.14)", blur: 12, offsetY: 6 }) }),
        new Rect({ left: 12, top: 12, width: frame.w - 24, height: frame.h - 48, fill: index % 2 ? "#c9d5c5" : "#dfc5ae" }),
        new Textbox(`照片 ${String(index + 1).padStart(2, "0")}`, { left: 18, top: frame.h - 28, width: frame.w - 36, fontFamily: "'Noto Sans SC Variable', sans-serif", fontSize: 8, fill: "#756157", charSpacing: 120, textAlign: "center" }),
      ], { left: frame.x, top: frame.y, angle: frame.a }), "decor"));
    });
    canvas.add(makeTextbox("把这一周，轻轻放在一起。", { left: 165, top: 720, width: 310, fontFamily: "'LXGW WenKai', cursive", fontSize: 20, textAlign: "center", fill: "#657763" }));
  }

  canvas.requestRenderAll();
}

async function createBlankPage(canvas: Canvas, date: string) {
  canvas.clear();
  await applyPaper(canvas, "cotton");
  const dateText = makeTextbox(date, { left: 44, top: 43, width: 250, fontSize: 14, fill: "#85736a", charSpacing: 75 });
  const line = decorateObject(new Line([44, 78, 576, 78], { stroke: "#d8c8b8", strokeWidth: 1, strokeDashArray: [3, 8] }), "decor");
  canvas.add(dateText, line);
  canvas.requestRenderAll();
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const request = new FileReader();
    request.onload = () => resolve(String(request.result));
    request.onerror = () => reject(request.error);
    request.readAsDataURL(file);
  });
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
  const pagesRef = useRef<JournalPage[]>(INITIAL_PAGES);
  const activeIdRef = useRef(INITIAL_PAGES[0].id);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const historyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadingRef = useRef(false);
  const historyMutedRef = useRef(false);
  const historyRef = useRef<string[]>([]);
  const historyIndexRef = useRef(-1);

  const [pages, setPages] = useState<JournalPage[]>(INITIAL_PAGES);
  const [activePageId, setActivePageId] = useState(INITIAL_PAGES[0].id);
  const [saveState, setSaveState] = useState("准备纸页…");
  const [tool, setTool] = useState("select");
  const [panelTab, setPanelTab] = useState<PanelTab>("stickers");
  const [selectedLabel, setSelectedLabel] = useState("未选择元素");
  const [selectedKind, setSelectedKind] = useState<JournalObject["journalKind"]>();
  const [selectedLocked, setSelectedLocked] = useState(false);
  const [selectedColor, setSelectedColor] = useState(TEXT_COLORS[0]);
  const [selectedOpacity, setSelectedOpacity] = useState(100);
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

  const syncHistoryState = useCallback(() => {
    setCanUndo(historyIndexRef.current > 0);
    setCanRedo(historyIndexRef.current < historyRef.current.length - 1);
  }, []);

  const commitHistory = useCallback((canvas: Canvas) => {
    if (loadingRef.current || historyMutedRef.current) return;
    const snapshot = JSON.stringify(canvas.toObject(CUSTOM_PROPS));
    if (historyRef.current[historyIndexRef.current] === snapshot) return;
    historyRef.current = historyRef.current.slice(0, historyIndexRef.current + 1);
    historyRef.current.push(snapshot);
    if (historyRef.current.length > 40) historyRef.current.shift();
    historyIndexRef.current = historyRef.current.length - 1;
    syncHistoryState();
  }, [syncHistoryState]);

  const scheduleHistory = useCallback((canvas: Canvas) => {
    if (loadingRef.current || historyMutedRef.current) return;
    if (historyTimerRef.current) window.clearTimeout(historyTimerRef.current);
    historyTimerRef.current = window.setTimeout(() => commitHistory(canvas), 110);
  }, [commitHistory]);

  const resetHistory = useCallback((canvas: Canvas) => {
    historyRef.current = [JSON.stringify(canvas.toObject(CUSTOM_PROPS))];
    historyIndexRef.current = 0;
    syncHistoryState();
  }, [syncHistoryState]);

  const persistCanvas = useCallback(async (canvas: Canvas) => {
    if (loadingRef.current) return;
    const id = activeIdRef.current;
    let preview: string | undefined;
    try {
      preview = canvas.toDataURL({ format: "png", multiplier: 0.18, quality: 0.78 });
    } catch {
      preview = undefined;
    }
    const canvasJson = canvas.toObject(CUSTOM_PROPS) as CanvasJSON;
    const next = pagesRef.current.map((page) => page.id === id ? { ...page, canvas: canvasJson, preview } : page);
    pagesRef.current = next;
    setPages(next);
    await writeWorkspace({ activeId: id, pages: next });
    setSaveState("已保存在这台设备");
  }, []);

  const scheduleSave = useCallback((canvas: Canvas) => {
    if (loadingRef.current) return;
    setSaveState("正在收好这一页…");
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => void persistCanvas(canvas), 560);
  }, [persistCanvas]);

  const updateSelectionState = useCallback((canvas: Canvas) => {
    const selected = canvas.getActiveObject() as JournalObject | null;
    setSelectedLabel(objectLabel(selected));
    setSelectedKind(selected?.journalKind);
    setSelectedLocked(Boolean(selected?.journalLocked));
    if (!selected) {
      setContextPosition(null);
      return;
    }
    const fill = selected.get("fill");
    if (typeof fill === "string") setSelectedColor(fill);
    setSelectedOpacity(Math.round((selected.opacity ?? 1) * 100));
    const bounds = selected.getBoundingRect();
    setContextPosition({
      x: Math.max(96, Math.min(PAGE_WIDTH - 96, bounds.left + bounds.width / 2)),
      y: Math.max(10, bounds.top - 48),
    });
  }, []);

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

    const handleSelection = () => updateSelectionState(canvas);
    const handleChange = () => {
      scheduleHistory(canvas);
      scheduleSave(canvas);
      updateSelectionState(canvas);
    };
    const handleMoving = (event: { target?: FabricObject }) => {
      const target = event.target;
      if (!target || (target as JournalObject).journalLocked) return;
      const center = target.getCenterPoint();
      const guideX = Math.abs(center.x - PAGE_WIDTH / 2) < 8;
      const guideY = Math.abs(center.y - PAGE_HEIGHT / 2) < 8;
      if (guideX) target.set({ left: (target.left ?? 0) + (PAGE_WIDTH / 2 - center.x) });
      if (guideY) target.set({ top: (target.top ?? 0) + (PAGE_HEIGHT / 2 - center.y) });
      setSnapGuide({ x: guideX, y: guideY });
      updateSelectionState(canvas);
    };
    const clearGuides = () => setSnapGuide({ x: false, y: false });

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

    const bootstrap = async () => {
      loadingRef.current = true;
      try {
        const saved = await readWorkspace();
        if (!alive) return;
        let restoredPages = saved?.pages?.length ? [...saved.pages] : INITIAL_PAGES;
        let restoredId = saved?.activeId && restoredPages.some((page) => page.id === saved.activeId) ? saved.activeId : restoredPages[0].id;

        if (saved?.pages?.length && saved.version !== WORKSPACE_VERSION && !restoredPages.some((page) => page.id === "texture-showcase")) {
          const showcase: JournalPage = { id: "texture-showcase", title: "质感升级示例", date: "8月10日 · 今天", accent: "#c86c54", sample: true, template: "slow" };
          restoredPages = [showcase, ...restoredPages];
          restoredId = showcase.id;
        }

        pagesRef.current = restoredPages;
        activeIdRef.current = restoredId;
        setPages(restoredPages);
        setActivePageId(restoredId);
        const page = restoredPages.find((item) => item.id === restoredId) ?? restoredPages[0];
        if (page.canvas) await canvas.loadFromJSON(page.canvas);
        else if (page.sample || page.template) await buildTemplate(canvas, page.template ?? "slow", page.date);
        else await createBlankPage(canvas, page.date);
        canvas.requestRenderAll();
        setSaveState("已保存在这台设备");
      } catch {
        await buildTemplate(canvas, "slow", "8月10日 · 今天");
        setSaveState("仅在本次打开中保存");
      } finally {
        loadingRef.current = false;
        resetHistory(canvas);
        scheduleSave(canvas);
      }
    };
    void bootstrap();

    const handleDelete = (event: KeyboardEvent) => {
      const active = canvas.getActiveObject() as JournalObject | null;
      if (!active || active.journalLocked) return;
      const target = event.target as HTMLElement | null;
      if (target?.matches("input, textarea") || (active instanceof Textbox && active.isEditing)) return;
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
  }, [resetHistory, scheduleHistory, scheduleSave, updateSelectionState]);

  const switchPage = async (id: string) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas || id === activeIdRef.current) return;
    await persistCanvas(canvas);
    const page = pagesRef.current.find((item) => item.id === id);
    if (!page) return;
    loadingRef.current = true;
    activeIdRef.current = id;
    setActivePageId(id);
    canvas.discardActiveObject();
    canvas.clear();
    if (page.canvas) await canvas.loadFromJSON(page.canvas);
    else if (page.template) await buildTemplate(canvas, page.template, page.date);
    else await createBlankPage(canvas, page.date);
    canvas.requestRenderAll();
    loadingRef.current = false;
    setSelectedLabel("未选择元素");
    setSelectedKind(undefined);
    setContextPosition(null);
    resetHistory(canvas);
    scheduleSave(canvas);
  };

  const addPage = async (template?: TemplateId) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    await persistCanvas(canvas);
    const now = new Date();
    const id = `page-${now.getTime()}`;
    const chosen = template ? TEMPLATES.find((item) => item.id === template) : undefined;
    const newPage: JournalPage = {
      id,
      title: chosen?.name ?? "新的一页",
      date: `${now.getMonth() + 1}月${now.getDate()}日 · 今天`,
      accent: chosen?.accent ?? PAPERS[(pagesRef.current.length + 2) % PAPERS.length].color,
      template,
    };
    const next = [...pagesRef.current, newPage];
    pagesRef.current = next;
    setPages(next);
    activeIdRef.current = id;
    setActivePageId(id);
    loadingRef.current = true;
    if (template) await buildTemplate(canvas, template, newPage.date);
    else await createBlankPage(canvas, newPage.date);
    loadingRef.current = false;
    resetHistory(canvas);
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
    const text = makeTextbox("双击写下此刻…", { left: 170, top: 320, width: 280, fontFamily: "'LXGW WenKai', cursive", fontSize: 29, lineHeight: 1.45, fill: selectedColor, textAlign: "center" });
    canvas.add(text);
    canvas.setActiveObject(text);
    canvas.requestRenderAll();
    setTool("text");
    updateSelectionState(canvas);
  };

  const addSticker = (id: StickerId) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    const object = createSticker(id);
    canvas.add(object);
    canvas.setActiveObject(object);
    canvas.requestRenderAll();
    updateSelectionState(canvas);
    showToast("手绘贴纸已放到纸上");
  };

  const addTape = (color = "#dba47c", label = "SLOW DAYS", angle = -7) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    const tape = makeTape(238, 382, angle, color, label);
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

  const addPhotos = async (files: File[]) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas || !files.length) return;
    let added = 0;
    for (const [index, file] of files.slice(0, 12).entries()) {
      if (!file.type.startsWith("image/")) continue;
      try {
        const url = await fileToDataUrl(file);
        const image = await FabricImage.fromURL(url);
        const originalWidth = image.width || 300;
        const originalHeight = image.height || 330;
        const scale = Math.min(300 / originalWidth, 330 / originalHeight, 1);
        const target = decorateObject(image, "photo") as FabricImage & JournalObject;
        target.journalOriginalWidth = originalWidth;
        target.journalOriginalHeight = originalHeight;
        target.journalCropMode = "original";
        target.set({
          left: PAGE_WIDTH / 2 + (index % 3) * 24 - 24,
          top: PAGE_HEIGHT / 2 + Math.floor(index / 3) * 24 - 24,
          originX: "center",
          originY: "center",
          scaleX: scale,
          scaleY: scale,
          stroke: "#fffdf8",
          strokeWidth: 12 / scale,
          strokeUniform: true,
          shadow: new Shadow({ color: "rgba(58,38,27,.22)", blur: 17, offsetY: 9 }),
          angle: (index % 2 ? 1 : -1) * (2 + index % 3),
        });
        canvas.add(target);
        canvas.setActiveObject(target);
        added += 1;
      } catch {
        // Continue importing the remaining selected images.
      }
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

  const updateActiveObject = (updates: Partial<FabricObject>) => {
    const canvas = fabricCanvasRef.current;
    const object = canvas?.getActiveObject();
    if (!canvas || !object) {
      showToast("先在纸上选中一个元素");
      return;
    }
    object.set(updates);
    canvas.requestRenderAll();
    scheduleHistory(canvas);
    scheduleSave(canvas);
    updateSelectionState(canvas);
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

  const setPaper = async (paperId: PaperId) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    loadingRef.current = true;
    await applyPaper(canvas, paperId);
    loadingRef.current = false;
    canvas.requestRenderAll();
    commitHistory(canvas);
    scheduleSave(canvas);
    showToast("纸张纹理已经换好");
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
      setSelectedKind(undefined);
      setContextPosition(null);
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
    void writeWorkspace({ activeId: activePageId, pages: next });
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
  const pageDateNumber = activePage?.date.match(/\d+/)?.[0]?.padStart(2, "0") ?? "10";

  const handleToolClick = (event: ReactMouseEvent<HTMLButtonElement>, action: () => void) => {
    event.currentTarget.blur();
    action();
  };

  return (
    <>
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
            <span className="tiny-calendar">{pageDateNumber}</span>
            <input className="page-title-input" value={activePage?.title ?? ""} onChange={(event) => updatePageTitle(event.target.value)} aria-label="页面标题" />
            <span className="page-index">{String(Math.max(1, pages.findIndex((page) => page.id === activePageId) + 1)).padStart(2, "0")} / {String(pages.length).padStart(2, "0")}</span>
          </div>

          <div className="topbar-actions">
            <span className="save-state"><i />{saveState}</span>
            <button className="quiet-button" type="button" onClick={() => showToast("内容只保存在这台设备，不会上传")}>本地私密</button>
            <div className="export-wrap">
              <button className="export-button" type="button" onClick={() => setExportMenu((open) => !open)} aria-expanded={exportMenu} aria-label="导出图片或 PDF"><span>↗</span> 导出</button>
              {exportMenu && (
                <div className="export-menu">
                  <button type="button" onClick={exportPng}><b>PNG</b><span>3× 高清图片</span></button>
                  <button type="button" onClick={exportPdf}><b>PDF</b><span>打印或存为 PDF</span></button>
                </div>
              )}
            </div>
          </div>
        </header>

        <div className="studio-shell">
          <aside className="page-sidebar" aria-label="手帐页面">
            <div className="sidebar-heading">
              <span>我的手帐</span>
              <button type="button" className="round-add" onClick={() => void addPage()} aria-label="新建页面">＋</button>
            </div>
            <div className="journal-cover">
              <div className="cover-spine" />
              <div className="cover-label">VOL. 01 · 2026</div>
              <div className="cover-title">拾光集</div>
              <div className="cover-subtitle">QUIET SUMMER NOTES</div>
              <div className="cover-botanical" aria-hidden="true"><i /><i /><i /></div>
            </div>
            <div className="page-count"><span>纸页</span><b>{pages.length}</b></div>
            <nav className="page-list">
              {pages.map((page, index) => (
                <button type="button" key={page.id} className={`page-item ${page.id === activePageId ? "active" : ""}`} onClick={() => void switchPage(page.id)}>
                  <span className="page-thumb" style={{ backgroundColor: page.accent }}>{page.preview ? <img src={page.preview} alt="" /> : <span className="thumb-motif" />}</span>
                  <span className="page-copy"><strong>{page.title || "未命名页面"}</strong><small>{page.date}</small></span>
                  <span className="page-number">{String(index + 1).padStart(2, "0")}</span>
                </button>
              ))}
            </nav>
            <button type="button" className="new-page-button" onClick={() => void addPage()}><span>＋</span> 新建空白纸页</button>
            <div className="local-note"><span className="privacy-seal">私</span><p><b>只属于你的手帐</b><br />内容自动保存在当前设备</p></div>
          </aside>

          <section
            className={`workspace ${isDragging ? "is-dragging" : ""}`}
            aria-label="手帐编辑区"
            onDragOver={(event) => { event.preventDefault(); setIsDragging(true); }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(event) => void handleDrop(event)}
          >
            <div className="floating-toolbar" aria-label="编辑工具">
              <div className="toolbar-history">
                <button type="button" disabled={!canUndo} onClick={undo} aria-label="撤销"><span>↶</span><small>撤销</small></button>
                <button type="button" disabled={!canRedo} onClick={redo} aria-label="重做"><span>↷</span><small>重做</small></button>
              </div>
              <i className="toolbar-divider" />
              <button type="button" className={tool === "select" ? "active" : ""} onClick={(event) => handleToolClick(event, selectTool)}><span>↖</span><small>选择</small></button>
              <button type="button" className={tool === "text" ? "active" : ""} onClick={(event) => handleToolClick(event, addText)}><span className="letter-tool">T</span><small>文字</small></button>
              <button type="button" onClick={() => setPanelTab("stickers")}><span className="tool-flower">✣</span><small>贴纸</small></button>
              <button type="button" className={tool === "photo" ? "active" : ""} onClick={() => fileInputRef.current?.click()}><span>▧</span><small>照片</small></button>
              <button type="button" className={tool === "draw" ? "active" : ""} onClick={(event) => handleToolClick(event, toggleDraw)}><span>〆</span><small>画笔</small></button>
              <button type="button" className={tool === "tape" ? "active" : ""} onClick={(event) => handleToolClick(event, () => addTape())}><span>▰</span><small>胶带</small></button>
              <button type="button" onClick={() => setPanelTab("templates")}><span>▦</span><small>模板</small></button>
            </div>

            <input ref={fileInputRef} className="visually-hidden" type="file" accept="image/*" multiple onChange={(event) => void handleImageUpload(event)} />

            <div className="desk-surface">
              <div className="paper-stage">
                <span className="page-pin pin-left" aria-hidden="true" />
                <span className="page-pin pin-right" aria-hidden="true" />
                {snapGuide.x && <span className="snap-line snap-x" />}
                {snapGuide.y && <span className="snap-line snap-y" />}
                {contextPosition && selectedKind !== "paper" && (
                  <div className="context-toolbar" style={{ left: contextPosition.x, top: contextPosition.y }}>
                    <button type="button" onClick={() => void duplicateActive()} title="复制">⧉</button>
                    {selectedKind === "photo" && <button type="button" onClick={cropActive} title="裁剪">⌑</button>}
                    <button type="button" className={selectedLocked ? "locked" : ""} onClick={toggleLock} title={selectedLocked ? "解锁" : "锁定"}>{selectedLocked ? "解" : "锁"}</button>
                    <button type="button" className="context-danger" onClick={() => layerAction("delete")} title="删除">×</button>
                  </div>
                )}
                <canvas ref={canvasElementRef} aria-label="可编辑的手帐页面" />
              </div>
            </div>
            <div className="canvas-hint"><span>小提示</span> 拖入多张照片 · ⌘Z 撤销 · ⌘D 复制 · ⌘L 锁定</div>
            {isDragging && <div className="drop-overlay"><div><b>把照片放到纸页上</b><span>支持一次拖入多张 JPG、PNG 或 WebP</span></div></div>}
          </section>

          <aside className="asset-panel" aria-label="素材和样式">
            <div className="panel-tabs">
              <button type="button" className={panelTab === "stickers" ? "active" : ""} onClick={() => setPanelTab("stickers")}>素材</button>
              <button type="button" className={panelTab === "templates" ? "active" : ""} onClick={() => setPanelTab("templates")}>模板</button>
              <button type="button" className={panelTab === "style" ? "active" : ""} onClick={() => setPanelTab("style")}>样式</button>
            </div>

            {panelTab === "stickers" && (
              <>
                <section className="panel-section import-section">
                  <div className="section-title"><span>我的素材</span><small>可多选 · 可拖入</small></div>
                  <button type="button" className="import-dropzone" onClick={() => fileInputRef.current?.click()}>
                    <span className="import-icon">＋</span><b>导入照片或透明素材</b><small>JPG · PNG · WEBP</small>
                  </button>
                </section>
                <section className="panel-section">
                  <div className="section-title"><span>拾页小物</span><small>统一手绘系列</small></div>
                  <div className="sticker-grid">
                    {STICKERS.map((sticker) => (
                      <button type="button" key={sticker.id} onClick={() => addSticker(sticker.id)} aria-label={`添加${sticker.label}贴纸`} title={sticker.label}>
                        <span className={`sticker-art sticker-${sticker.id}`}><i /><b /></span>
                        <small>{sticker.label}</small>
                      </button>
                    ))}
                  </div>
                </section>
                <section className="panel-section tape-section">
                  <div className="section-title"><span>纸胶带</span><small>半透明纸感</small></div>
                  <button type="button" className="tape-swatch peach" onClick={() => addTape("#dfa17f", "PEACH DAYS", -7)}>PEACH DAYS</button>
                  <button type="button" className="tape-swatch leaf" onClick={() => addTape("#899f84", "SLOW & SOFT", 5)}>SLOW &amp; SOFT</button>
                  <button type="button" className="tape-swatch honey" onClick={() => addTape("#d8b466", "AFTERNOON", -3)}>AFTERNOON</button>
                  <button type="button" className="tape-swatch ink" onClick={() => addTape("#778993", "BLUE HOUR", 3)}>BLUE HOUR</button>
                </section>
              </>
            )}

            {panelTab === "templates" && (
              <section className="panel-section template-section">
                <div className="section-title"><span>精品模板</span><small>自由编辑每个元素</small></div>
                <div className="template-grid">
                  {TEMPLATES.map((template) => (
                    <article className={`template-card template-${template.id}`} key={template.id}>
                      <button type="button" className="template-preview" onClick={() => void applyTemplate(template.id)} aria-label={`套用${template.name}模板`}>
                        <span className="template-sheet"><i /><i /><b /></span>
                      </button>
                      <div><strong>{template.name}</strong><small>{template.subtitle}</small></div>
                      <button type="button" className="template-new" onClick={() => void addPage(template.id)}>新建</button>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {panelTab === "style" && (
              <>
                <section className="panel-section selection-card">
                  <div className="section-title"><span>{selectedLabel}</span><small>{selectedLocked ? "已锁定" : "元素设置"}</small></div>
                  <div className="object-actions">
                    <button type="button" onClick={() => void duplicateActive()}><span>⧉</span>复制</button>
                    <button type="button" onClick={toggleLock}><span>{selectedLocked ? "◇" : "◆"}</span>{selectedLocked ? "解锁" : "锁定"}</button>
                    <button type="button" onClick={() => layerAction("front")}><span>⇧</span>置顶</button>
                    <button type="button" onClick={() => layerAction("back")}><span>⇩</span>下移</button>
                    {selectedKind === "photo" && <button type="button" onClick={cropActive}><span>⌑</span>裁剪</button>}
                    <button type="button" className="danger" onClick={() => layerAction("delete")}><span>×</span>删除</button>
                  </div>
                  <label className="range-row"><span>透明度</span><input type="range" min="10" max="100" value={selectedOpacity} onChange={(event) => { const value = Number(event.target.value); setSelectedOpacity(value); updateActiveObject({ opacity: value / 100 }); }} /><b>{selectedOpacity}%</b></label>
                </section>
                <section className="panel-section">
                  <div className="section-title"><span>墨色</span><small>文字 · 画笔</small></div>
                  <div className="color-row">{TEXT_COLORS.map((color) => <button type="button" key={color} className={selectedColor === color ? "active" : ""} style={{ backgroundColor: color }} onClick={() => applyColor(color)} aria-label={`使用颜色 ${color}`} />)}</div>
                </section>
                <section className="panel-section">
                  <div className="section-title"><span>纸张材质</span><small>真实纤维与颗粒</small></div>
                  <div className="paper-grid">{PAPERS.map((paper) => <button type="button" key={paper.id} className={`paper-${paper.id}`} style={{ backgroundColor: paper.color }} onClick={() => void setPaper(paper.id)} aria-label={`使用${paper.name}纸张`}><span>{paper.name}</span><small>{paper.note}</small></button>)}</div>
                </section>
              </>
            )}
            <div className="panel-footer"><span>拾页</span> 慢慢记录，也是一种抵达</div>
          </aside>
        </div>

        {toast && <div className="toast" role="status">{toast}</div>}
      </main>
      <div className="print-sheet" aria-hidden={!printImage}>{printImage && <img src={printImage} alt="手帐打印预览" />}</div>
    </>
  );
}
