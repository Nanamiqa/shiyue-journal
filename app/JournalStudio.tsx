"use client";

import {
  ChangeEvent,
  MouseEvent as ReactMouseEvent,
  TouchEvent as ReactTouchEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Canvas,
  Circle,
  FabricImage,
  FabricObject,
  Gradient,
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
import { layoutJournal, type PhotoFrame as AutoJournalFrame, type Sheet } from "./journalLayout";
import type { BackgroundRemovalPipeline } from "@huggingface/transformers";
import {
  normalizeJournalPlan,
  type JournalLayoutPhoto,
  type JournalLayoutPlan,
  type JournalPhotoProfile,
  type JournalPhotoRegion,
  type JournalPlanRequest,
} from "./autoJournalProtocol";
import {
  normalizePhotoVisionResponse,
  type PhotoVisionAnalysis,
} from "./photoVisionProtocol";

const PAGE_WIDTH = 620;
const PAGE_HEIGHT = 820;
const DB_NAME = "shiyue-journal";
const STORE_NAME = "workspaces";
const MATERIAL_STORE_NAME = "materials";
const FONT_STORE_NAME = "fonts";
const WORKSPACE_KEY = "main";
const BACKGROUND_MODEL = "xrds/isnet-general-onnx-int8";
const TEMPLATE_SANS_FONT = "'PingFang SC', 'Microsoft YaHei', sans-serif";
const TEMPLATE_HAND_FONT = "'LXGW WenKai', 'Kaiti SC', cursive";
const TEMPLATE_CONTACT_SHEET = "./journal-life-contact-sheet.png";
const TEMPLATE_MATERIAL_ATLAS = "./journal-material-atlas.png";
const LIFESTYLE_STICKER_ATLAS = "./shiyue-sticker-atlas-v1.png";
const CRAFT_MATERIAL_ATLAS = "./shiyue-material-atlas-v2.png";

type NormalizedCrop = { x: number; y: number; width: number; height: number };
type MaterialFinish = "washi" | "pet-matte" | "pet-gloss" | "synthetic" | "writing-paper" | "vellum";

function gridCrop(column: number, row: number, columns: number, rows: number): NormalizedCrop {
  return { x: column / columns, y: row / rows, width: 1 / columns, height: 1 / rows };
}

const CONTACT_SHEET_CROPS = {
  flowers: { x: 0.006, y: 0.006, width: 0.49, height: 0.49 },
  cat: { x: 0.504, y: 0.006, width: 0.49, height: 0.49 },
  cake: { x: 0.006, y: 0.504, width: 0.49, height: 0.49 },
  camera: { x: 0.504, y: 0.504, width: 0.49, height: 0.49 },
} as const;

const MATERIAL_ATLAS_CROPS = {
  cream: { x: 0.032, y: 0.139, width: 0.22, height: 0.338 },
  gingham: { x: 0.299, y: 0.14, width: 0.191, height: 0.342 },
  blueStripe: { x: 0.519, y: 0.188, width: 0.203, height: 0.281 },
  oldBook: { x: 0.764, y: 0.18, width: 0.21, height: 0.3 },
  peachTape: { x: 0.022, y: 0.615, width: 0.228, height: 0.132 },
  sageTape: { x: 0.279, y: 0.615, width: 0.235, height: 0.136 },
  receipt: { x: 0.544, y: 0.51, width: 0.137, height: 0.349 },
  ticket: { x: 0.699, y: 0.612, width: 0.271, height: 0.185 },
} as const satisfies Record<string, NormalizedCrop>;

type MaterialAtlasId = keyof typeof MATERIAL_ATLAS_CROPS;
type MaterialDepth = "ink" | "tape" | "paper" | "photo" | "raised";

const LIFESTYLE_STICKERS = [
  { id: "fluffy-cat", name: "蝴蝶结猫咪", column: 0, row: 0 },
  { id: "cream-puppy", name: "奶油小狗", column: 1, row: 0 },
  { id: "strawberry-cake", name: "草莓蛋糕", column: 2, row: 0 },
  { id: "iced-matcha", name: "冰抹茶", column: 3, row: 0 },
  { id: "vintage-camera", name: "波点相机", column: 0, row: 1 },
  { id: "daisy-bouquet", name: "雏菊花束", column: 1, row: 1 },
  { id: "cherry-lemon", name: "樱桃柠檬", column: 2, row: 1 },
  { id: "green-pear", name: "青梨", column: 3, row: 1 },
  { id: "watermelon", name: "西瓜", column: 0, row: 2 },
  { id: "croissant", name: "可颂", column: 1, row: 2 },
  { id: "leafy-pot", name: "绿植", column: 2, row: 2 },
  { id: "gingham-bow", name: "格纹蝴蝶结", column: 3, row: 2 },
  { id: "retro-tv", name: "复古电视", column: 0, row: 3 },
  { id: "picnic-basket", name: "野餐篮", column: 1, row: 3 },
  { id: "jam-jar", name: "果酱罐", column: 2, row: 3 },
  { id: "sparkle-stars", name: "彩色星星", column: 3, row: 3 },
] as const;

const CRAFT_MATERIALS = [
  { id: "coral-dot-washi", name: "珊瑚波点和纸", note: "轻薄半透", finish: "washi", column: 0, row: 0 },
  { id: "mint-dot-washi", name: "薄荷波点和纸", note: "纤维透底", finish: "washi", column: 1, row: 0 },
  { id: "blush-gingham-washi", name: "浅粉格纹和纸", note: "柔软可叠贴", finish: "washi", column: 2, row: 0 },
  { id: "blue-stripe-washi", name: "雾蓝条纹和纸", note: "撕边纸纹", finish: "washi", column: 0, row: 1 },
  { id: "frosted-sparkle-pet", name: "闪砂雾面 PET", note: "细闪不反光", finish: "pet-matte", column: 1, row: 1 },
  { id: "rainbow-frame-pet", name: "彩虹亮面 PET 框", note: "透明镭射边", finish: "pet-gloss", column: 2, row: 1 },
  { id: "ivory-writing-note", name: "象牙书写便签", note: "可写日期小事", finish: "writing-paper", column: 0, row: 2 },
  { id: "sage-pulp-label", name: "鼠尾草手工纸", note: "长纤维撕边", finish: "writing-paper", column: 1, row: 2 },
  { id: "coral-ticket", name: "珊瑚合成纸票根", note: "挺括高遮盖", finish: "synthetic", column: 2, row: 2 },
  { id: "book-flower-scrap", name: "旧书压花纸片", note: "复古厚纸", finish: "writing-paper", column: 0, row: 3 },
  { id: "floral-film", name: "透明花草 PET", note: "高透亮面", finish: "pet-gloss", column: 1, row: 3 },
  { id: "pressed-leaf-pocket", name: "硫酸纸叶片袋", note: "半透明雾感", finish: "vellum", column: 2, row: 3 },
] as const satisfies ReadonlyArray<{
  id: string;
  name: string;
  note: string;
  finish: MaterialFinish;
  column: number;
  row: number;
}>;
type LifestyleStickerId = (typeof LIFESTYLE_STICKERS)[number]["id"];
type CraftMaterialId = (typeof CRAFT_MATERIALS)[number]["id"];

type CanvasJSON = Record<string, unknown>;

type PageVersion = {
  id: string;
  label: string;
  createdAt: number;
  canvas: CanvasJSON;
  paperStyle: string;
  preview?: string;
};

type JournalPage = {
  id: string;
  title: string;
  date: string;
  accent: string;
  preview?: string;
  canvas?: CanvasJSON;
  sample?: boolean;
  paperStyle?: string;
  versions?: PageVersion[];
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

type CloudBackupMetadata = {
  revision: number;
  updatedAt: number;
  byteSize: number;
  etag: string;
};

type CloudSyncStatus = "local-only" | "checking" | "pending" | "uploading" | "synced" | "conflict" | "error";

type JournalStudioProps = {
  initialUser: {
    id: string;
    email: string;
    name?: string;
  } | null;
};

function isJournalBackup(value: Partial<JournalBackup>): value is JournalBackup {
  return value.format === "shiyue-journal"
    && value.version === 2
    && Boolean(value.workspace?.books?.some((book) => book.pages?.length))
    && Array.isArray(value.materials)
    && Array.isArray(value.fonts);
}

function latestBackupUpdate(backup: JournalBackup) {
  return Math.max(
    0,
    ...(backup.workspace.books?.map((book) => book.updatedAt) ?? []),
    ...backup.materials.map((material) => material.addedAt),
    ...backup.fonts.map((font) => font.addedAt),
  );
}

type JournalObject = FabricObject & {
  journalKind?: "text" | "photo" | "sticker" | "tape" | "decor";
  journalLocked?: boolean;
  journalCropMode?: boolean;
  journalOriginalWidth?: number;
  journalOriginalHeight?: number;
  journalLink?: string;
  journalAnchor?: boolean;
};

type TemplateId = "slow" | "travel" | "cafe" | "reading" | "week" | "collage" | "field" | "archive" | "candy" | "quiet" | "picnic" | "pet-summer";
type AutoJournalMoodId = JournalPlanRequest["mood"];

type AutoJournalCandidate = {
  id: string;
  name: string;
  note: string;
  plan: JournalLayoutPlan;
  source: "ai" | "local";
  sheets: { canvas: CanvasJSON; preview: string }[];
  stickers: Map<string,string>;
};

type StorageHealth = {
  usage: number;
  quota: number;
  persisted: boolean;
};

const CUSTOM_PROPS = [
  "journalKind",
  "journalLocked",
  "journalCropMode",
  "journalOriginalWidth",
  "journalOriginalHeight",
  "journalLink",
  "journalAnchor",
  "selectable",
  "evented",
];

const INITIAL_PAGES: JournalPage[] = [
  {
    id: "sunday",
    title: "周日慢慢走",
    date: "8月2日 · 周日",
    accent: "#d87055",
    sample: true,
  },
  {
    id: "summer-list",
    title: "夏日小清单",
    date: "7月29日 · 周三",
    accent: "#7c9b83",
  },
  {
    id: "coffee",
    title: "街角咖啡店",
    date: "7月25日 · 周六",
    accent: "#b78668",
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
  { id: "milk-fiber", name: "奶油纤维", note: "柔暖韩系底纸", base: "#fff8ea", ink: "rgba(145,116,94,.12)", texture: "soft-fiber", preview: "repeating-linear-gradient(8deg, rgba(135,104,82,.055) 0 1px, transparent 1px 8px), radial-gradient(circle at 32% 24%, rgba(255,255,255,.9) 0 1px, transparent 1.5px)" },
  { id: "gallery-white", name: "画廊白纸", note: "轻纹理大留白", base: "#fffdf7", ink: "rgba(105,99,92,.09)", texture: "vellum", preview: "repeating-linear-gradient(90deg, rgba(97,91,84,.035) 0 1px, transparent 1px 7px), radial-gradient(circle at 68% 58%, rgba(126,116,105,.08) 0 1px, transparent 1.4px)" },
  { id: "rice-washi", name: "米白和纸", note: "轻薄长纤维", base: "#faf3e7", ink: "rgba(142,105,80,.13)", texture: "washi", preview: "repeating-linear-gradient(8deg, rgba(132,96,72,.065) 0 1px, transparent 1px 9px), radial-gradient(ellipse at 25% 30%, rgba(255,255,255,.76) 0 1px, transparent 2px)" },
  { id: "sage-pulp", name: "鼠尾草手工纸", note: "可见植物纤维", base: "#e4e7d8", ink: "rgba(91,103,73,.17)", texture: "pulp", preview: "repeating-linear-gradient(13deg, rgba(85,98,68,.075) 0 1px, transparent 1px 11px), radial-gradient(circle at 62% 38%, rgba(126,104,74,.16) 0 1px, transparent 1.7px)" },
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
  { id: "peach", name: "蜜桃字样", label: "PEACH DAYS", color: "#e9aa86", accent: "#fff1e6", angle: -8, pattern: "stripe", preview: "repeating-linear-gradient(45deg, rgba(255,255,255,.08) 0 8px, rgba(255,255,255,.22) 8px 16px)" },
  { id: "leaf", name: "鼠尾草", label: "slow & soft", color: "#9cac91", accent: "#dce6d5", angle: 5, pattern: "plain", preview: "linear-gradient(90deg, transparent, rgba(255,255,255,.25), transparent)" },
  { id: "gingham", name: "野餐格纹", label: "PICNIC", color: "#d88d79", accent: "#f7d8cc", angle: -3, pattern: "gingham", preview: "repeating-linear-gradient(90deg, transparent 0 10px, rgba(255,255,255,.3) 10px 16px), repeating-linear-gradient(0deg, transparent 0 11px, rgba(255,255,255,.25) 11px 17px)" },
  { id: "sky", name: "雾蓝条纹", label: "blue hour", color: "#8daeba", accent: "#dcebee", angle: 7, pattern: "line", preview: "repeating-linear-gradient(0deg, transparent 0 8px, rgba(255,255,255,.34) 8px 10px)" },
  { id: "sunny", name: "奶黄圆点", label: "GOOD DAY", color: "#e4bd62", accent: "#f8ebbc", angle: -5, pattern: "dot", preview: "radial-gradient(circle, rgba(255,250,219,.8) 0 3px, transparent 3.4px)" },
  { id: "ink", name: "复古编号", label: "NO. 08", color: "#b7a48e", accent: "#eee4d7", angle: 3, pattern: "plain", preview: "linear-gradient(90deg, rgba(255,255,255,.18), transparent 40%, rgba(74,53,42,.08))" },
  { id: "coral-dot", name: "珊瑚波点", label: "", color: "#e76e59", accent: "#fff0dc", angle: -6, pattern: "dot", preview: "radial-gradient(circle, #fff0dc 0 3px, transparent 3.5px)" },
  { id: "mint-dot", name: "薄荷波点", label: "", color: "#a7cdb5", accent: "#f5f1d8", angle: 4, pattern: "dot", preview: "radial-gradient(circle, #f5f1d8 0 3.5px, transparent 4px)" },
  { id: "lilac-dot", name: "丁香细点", label: "", color: "#c8afd1", accent: "#fff4f4", angle: -2, pattern: "micro-dot", preview: "radial-gradient(circle, #fff4f4 0 1.6px, transparent 2px)" },
  { id: "cocoa-dot", name: "可可粉点", label: "", color: "#624a48", accent: "#e9b7c3", angle: 5, pattern: "micro-dot", preview: "radial-gradient(circle, #e9b7c3 0 1.8px, transparent 2.2px)" },
  { id: "blue-dot", name: "钴蓝大点", label: "", color: "#5067b0", accent: "#f1f1df", angle: -4, pattern: "dot", preview: "radial-gradient(circle, #f1f1df 0 4px, transparent 4.5px)" },
  { id: "sage-dot-tape", name: "苔绿错落点", label: "", color: "#778466", accent: "#c6d19e", angle: 3, pattern: "scatter-dot", preview: "radial-gradient(circle at 35% 40%, #c6d19e 0 4px, transparent 4.5px), radial-gradient(circle at 75% 70%, #c6d19e 0 3px, transparent 3.5px)" },
] as const;
const PAGE_TEMPLATES: Array<{ id: TemplateId; name: string; note: string; paper: string; accent: string }> = [
  { id: "slow", name: "慢慢周日", note: "棉纸 · 照片小事", paper: "cotton", accent: "#bd654f" },
  { id: "cafe", name: "咖啡手记", note: "横线 · 咖啡日记", paper: "oat-ruled", accent: "#9c765f" },
  { id: "collage", name: "自由拼贴", note: "方格 · 多图留白", paper: "blush-grid", accent: "#a56f6f" },
  { id: "week", name: "一周碎片", note: "点阵 · 七日小格", paper: "sage-dot", accent: "#758a73" },
  { id: "travel", name: "沿途收集", note: "细格 · 路线票根", paper: "mist-grid", accent: "#6f8d97" },
  { id: "reading", name: "阅读摘记", note: "织纹 · 书摘感想", paper: "butter-linen", accent: "#8a6c55" },
  { id: "field", name: "远行票据", note: "牛皮 · 收据地图", paper: "kraft", accent: "#8d5f3e" },
  { id: "archive", name: "旧书花笺", note: "书页 · 摘录标本", paper: "book", accent: "#7d6247" },
  { id: "candy", name: "糖果拼贴", note: "纤维 · 韩系多图", paper: "milk-fiber", accent: "#e7a8b5" },
  { id: "quiet", name: "留白日签", note: "白纸 · 极简日签", paper: "gallery-white", accent: "#8397a2" },
  { id: "picnic", name: "彩波野餐", note: "和纸 · 波点生活贴", paper: "rice-washi", accent: "#e66f68" },
  { id: "pet-summer", name: "猫咪夏日", note: "手工纸 · PET 叠贴", paper: "sage-pulp", accent: "#87a99a" },
];
const AUTO_JOURNAL_MOODS: Array<{
  id: AutoJournalMoodId;
  name: string;
  note: string;
  paper: string;
  accent: string;
  defaultTitle: string;
  subtitle: string;
  handwriting: string;
}> = [
  { id: "cream", name: "奶油日常", note: "柔暖 · 韩系生活感", paper: "milk-fiber", accent: "#dfa0aa", defaultTitle: "今天也有小小的好天气", subtitle: "ORDINARY MOMENTS / SOFT LIGHT", handwriting: "把今天散落的小事贴在一起。\n花、光和刚刚好的风，都值得留下。" },
  { id: "cool", name: "清冷留白", note: "雾蓝 · 安静克制", paper: "gallery-white", accent: "#88a4af", defaultTitle: "安静发生的这一天", subtitle: "A QUIET DAY / 16:47", handwriting: "光在房间里停了一会儿。\n没有大事，普通的一天也很好。" },
  { id: "vintage", name: "旧书时光", note: "旧纸 · 书页收藏感", paper: "book", accent: "#8b684c", defaultTitle: "留在纸页里的时间", subtitle: "THINGS I WANT TO KEEP", handwriting: "旧纸片会记得当时的温度。\n把喜欢的片段，留给以后重读。" },
  { id: "travel", name: "旅行票据", note: "牛皮 · 沿途收集", paper: "kraft", accent: "#76543b", defaultTitle: "沿途收集", subtitle: "FIELD NOTES / SMALL FINDS", handwriting: "车窗外的风景慢慢向后退。\n带回来的，还有路上那阵很轻的风。" },
];

const FEATURED_FONTS = [
  { label: "拾页宋体", family: "'Noto Serif SC Variable', 'Songti SC', serif", mood: "文艺标题", sample: "把今天慢慢收好", license: "OFL" },
  { label: "霞鹜文楷", family: "'LXGW WenKai', 'Kaiti SC', cursive", mood: "自然手写", sample: "风吹来好天气", license: "OFL-1.1" },
  { label: "马善政手写", family: "'Ma Shan Zheng', 'Kaiti SC', cursive", mood: "随笔题签", sample: "今日的小小欢喜", license: "OFL-1.1" },
  { label: "系统黑体", family: "'PingFang SC', 'Microsoft YaHei', sans-serif", mood: "清爽正文", sample: "今日小记", license: "系统" },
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
  { label: "圆体 · 轻松", family: "'Yuanti SC', 'YouYuan', sans-serif" },
  { label: "黑体 · 清爽", family: "'PingFang SC', 'Microsoft YaHei', sans-serif" },
  { label: "Georgia · 复古", family: "Georgia, serif" },
];
const FONT_SIZE_PRESETS = [12, 16, 20, 28, 40, 56];

let backgroundRemoverPromise: Promise<BackgroundRemovalPipeline> | null = null;

function loadBackgroundRemover(onProgress: (progress: number) => void) {
  if (import.meta.env.SSR) return Promise.reject(new Error("Background removal is browser-only"));
  if (!backgroundRemoverPromise) {
    backgroundRemoverPromise = import("@huggingface/transformers").then(async ({ env, pipeline }) => {
      const isDesktop = typeof window !== "undefined" && Boolean(window.shiyueDesktop);
      env.allowRemoteModels = !isDesktop;
      env.allowLocalModels = isDesktop;
      if (isDesktop) {
        env.localModelPath = "./models/";
        const runtime = env.backends.onnx.wasm;
        if (!runtime) throw new Error("Missing offline runtime");
        runtime.wasmPaths = new URL("./runtime/",window.location.href).href;
        runtime.numThreads = 1;
      }
      const remover = await pipeline("background-removal", BACKGROUND_MODEL, {
        device: "wasm",
        dtype: "q8",
        progress_callback: (event: unknown) => {
          const progress = event && typeof event === "object" && "progress" in event
            ? (event as { progress?: unknown }).progress
            : undefined;
          if (typeof progress === "number") onProgress(Math.round(progress));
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

function scopedStorageKey(baseKey: string, scope: string) {
  return `${baseKey}:${scope}`;
}

function desktopStorageKey(storeName: string, key: string) {
  return `indexed-store:${storeName}:${key}`;
}

function desktopStorage() {
  return typeof window !== "undefined" ? window.shiyueDesktop?.storage : undefined;
}

function notifyLocalChange() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("shiyue:local-change"));
}

async function readWorkspace(scope: string, allowLegacy = false): Promise<WorkspaceRecord | null> {
  const desktop = desktopStorage();
  if (desktop) {
    const scoped = await desktop.get(desktopStorageKey(STORE_NAME, scopedStorageKey(WORKSPACE_KEY, scope))) as WorkspaceRecord | null;
    if (scoped || !allowLegacy) return scoped;
    const legacy = await desktop.get(desktopStorageKey(STORE_NAME, WORKSPACE_KEY)) as WorkspaceRecord | null;
    if (legacy) await writeWorkspace(legacy, scope);
    return legacy;
  }
  if (typeof indexedDB === "undefined") return null;
  const db = await openDatabase();
  const scoped = await new Promise<WorkspaceRecord | null>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const request = tx.objectStore(STORE_NAME).get(scopedStorageKey(WORKSPACE_KEY, scope));
    request.onsuccess = () => resolve((request.result as WorkspaceRecord | undefined) ?? null);
    request.onerror = () => reject(request.error);
  });
  if (scoped || !allowLegacy) {
    db.close();
    return scoped;
  }
  const legacy = await new Promise<WorkspaceRecord | null>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const request = tx.objectStore(STORE_NAME).get(WORKSPACE_KEY);
    request.onsuccess = () => resolve((request.result as WorkspaceRecord | undefined) ?? null);
    request.onerror = () => reject(request.error);
  });
  db.close();
  if (legacy) await writeWorkspace(legacy, scope);
  return legacy;
}

async function writeWorkspace(record: WorkspaceRecord, scope: string): Promise<void> {
  const desktop = desktopStorage();
  if (desktop) {
    await desktop.set(desktopStorageKey(STORE_NAME, scopedStorageKey(WORKSPACE_KEY, scope)), record);
    notifyLocalChange();
    return;
  }
  if (typeof indexedDB === "undefined") return;
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(record, scopedStorageKey(WORKSPACE_KEY, scope));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  notifyLocalChange();
}

async function readCollection<T>(storeName: string, scope: string, allowLegacy = false): Promise<T[]> {
  const desktop = desktopStorage();
  if (desktop) {
    const scoped = await desktop.get(desktopStorageKey(storeName, scopedStorageKey("all", scope))) as T[] | null;
    if (scoped !== null || !allowLegacy) return scoped ?? [];
    const legacy = await desktop.get(desktopStorageKey(storeName, "all")) as T[] | null;
    if (legacy?.length) await writeCollection(storeName, legacy, scope);
    return legacy ?? [];
  }
  if (typeof indexedDB === "undefined") return [];
  const db = await openDatabase();
  const scoped = await new Promise<T[] | null>((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const request = tx.objectStore(storeName).get(scopedStorageKey("all", scope));
    request.onsuccess = () => resolve((request.result as T[] | undefined) ?? null);
    request.onerror = () => reject(request.error);
  });
  if (scoped !== null || !allowLegacy) {
    db.close();
    return scoped ?? [];
  }
  const legacy = await new Promise<T[]>((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const request = tx.objectStore(storeName).get("all");
    request.onsuccess = () => resolve((request.result as T[] | undefined) ?? []);
    request.onerror = () => reject(request.error);
  });
  db.close();
  if (legacy.length) await writeCollection(storeName, legacy, scope);
  return legacy;
}

async function writeCollection<T>(storeName: string, items: T[], scope: string): Promise<void> {
  const desktop = desktopStorage();
  if (desktop) {
    await desktop.set(desktopStorageKey(storeName, scopedStorageKey("all", scope)), items);
    notifyLocalChange();
    return;
  }
  if (typeof indexedDB === "undefined") return;
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).put(items, scopedStorageKey("all", scope));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  notifyLocalChange();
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
  target.set({
    borderColor: "#c96750",
    cornerColor: "#fffaf1",
    cornerStrokeColor: "#c96750",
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
    const target = object as JournalObject;
    const locked = Boolean(target.journalLocked);
    object.set({
      hasControls: !locked,
      lockMovementX: locked,
      lockMovementY: locked,
      lockScalingX: locked,
      lockScalingY: locked,
      lockRotation: locked,
      touchCornerSize: 26,
    });
    object.setControlsVisibility({ mtr: true });
  });
}

function makeTape(left: number, top: number, angle = -7, color = "#e2b761") {
  return decorateObject(
    new Rect({
      left,
      top,
      width: 132,
      height: 32,
      angle,
      fill: color,
      opacity: 0.58,
      rx: 2,
      ry: 2,
    }),
    "tape",
  );
}

function hashSeed(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededUnit(seed: string) {
  let value = hashSeed(seed) + 0x6d2b79f5;
  value = Math.imul(value ^ (value >>> 15), value | 1);
  value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
  return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
}

function handmadeOffset(seed: string, key: string, amount: number) {
  return (seededUnit(`${seed}:${key}`) * 2 - 1) * amount;
}

function physicalShadow(depth: MaterialDepth, seed: string = depth) {
  const settings: Record<MaterialDepth, { alpha: number; blur: number; x: number; y: number }> = {
    ink: { alpha: 0.045, blur: 0.45, x: 0.08, y: 0.2 },
    tape: { alpha: 0.11, blur: 1.6, x: 0.55, y: 1.25 },
    paper: { alpha: 0.14, blur: 3.4, x: 0.9, y: 2.35 },
    photo: { alpha: 0.2, blur: 5.8, x: 1.25, y: 3.8 },
    raised: { alpha: 0.22, blur: 8.2, x: 1.8, y: 5.1 },
  };
  const value = settings[depth];
  const variance = 0.94 + seededUnit(`physical-shadow:${seed}`) * 0.12;
  return new Shadow({
    color: `rgba(48,38,31,${value.alpha * variance})`,
    blur: value.blur * variance,
    offsetX: value.x * variance,
    offsetY: value.y * variance,
  });
}

function makePaperPattern(styleId: string) {
  const style = PAPER_STYLES.find((item) => item.id === styleId) ?? PAPER_STYLES[0];
  const tile = document.createElement("canvas");
  const size = 384;
  const random = (key: string) => seededUnit(`paper:${style.id}:${key}`);
  tile.width = size;
  tile.height = size;
  const context = tile.getContext("2d");
  if (!context) return style.base;

  context.fillStyle = style.base;
  context.fillRect(0, 0, size, size);
  context.strokeStyle = style.ink;
  context.fillStyle = style.ink;
  context.lineWidth = 0.78;

  const drawLineGrid = (spacing: number, horizontal = true, vertical = true) => {
    context.beginPath();
    for (let position = spacing; position < size; position += spacing) {
      if (horizontal) {
        context.moveTo(0, position + 0.5);
        context.lineTo(size, position + 0.5);
      }
      if (vertical) {
        context.moveTo(position + 0.5, 0);
        context.lineTo(position + 0.5, size);
      }
    }
    context.stroke();
  };

  if (style.texture === "ruled") {
    drawLineGrid(32, true, false);
  } else if (style.texture === "grid") {
    drawLineGrid(24);
  } else if (style.texture === "fine-grid") {
    context.globalAlpha = 0.82;
    drawLineGrid(16);
    context.globalAlpha = 1;
  } else if (style.texture === "dot") {
    for (let row = 16; row < size; row += 32) {
      for (let column = 16; column < size; column += 32) {
        const key = `${row}:${column}`;
        context.globalAlpha = 0.78 + random(`${key}:alpha`) * 0.2;
        context.beginPath();
        context.arc(column + handmadeOffset(style.id, `${key}:x`, 0.45), row + handmadeOffset(style.id, `${key}:y`, 0.45), 0.8 + random(`${key}:radius`) * 0.28, 0, Math.PI * 2);
        context.fill();
      }
    }
    context.globalAlpha = 1;
  } else if (style.texture === "linen") {
    for (let position = 3; position < size; position += 5) {
      context.globalAlpha = 0.08 + random(`linen:${position}`) * 0.12;
      context.fillRect(0, position, size, 0.55 + random(`linen-h:${position}`) * 0.35);
      if (position % 10 === 3) context.fillRect(position, 0, 0.45, size);
    }
    context.globalAlpha = 1;
  }

  const fiberCount = style.texture === "pulp" ? 270
    : style.texture === "washi" ? 210
      : style.texture === "fiber" || style.texture === "soft-fiber" ? 150
        : style.texture === "vellum" ? 92 : 58;
  context.lineCap = "round";
  context.strokeStyle = style.ink;
  for (let index = 0; index < fiberCount; index += 1) {
    const x = random(`fiber:${index}:x`) * size;
    const y = random(`fiber:${index}:y`) * size;
    const maxFiberLength = style.texture === "pulp" ? 46 : style.texture === "washi" ? 39 : style.texture === "fiber" ? 34 : 19;
    const length = 3 + random(`fiber:${index}:length`) * maxFiberLength;
    const angle = (random(`fiber:${index}:angle`) - 0.5) * (style.texture === "vellum" ? 0.24 : 0.52);
    const fiberAlpha = style.texture === "washi" ? 0.11 : style.texture === "pulp" ? 0.16 : style.texture === "soft-fiber" || style.texture === "vellum" ? 0.085 : 0.14;
    context.globalAlpha = 0.045 + random(`fiber:${index}:alpha`) * fiberAlpha;
    context.lineWidth = 0.32 + random(`fiber:${index}:width`) * 0.48;
    context.beginPath();
    context.moveTo(x, y);
    context.quadraticCurveTo(
      x + Math.cos(angle) * length * 0.52,
      y + Math.sin(angle) * length * 0.52 + handmadeOffset(style.id, `fiber:${index}:curve`, 1.2),
      x + Math.cos(angle) * length,
      y + Math.sin(angle) * length,
    );
    context.stroke();
  }

  const speckleCount = style.texture === "pulp" ? 190 : style.texture === "washi" ? 118 : style.texture === "speckle" ? 230 : style.texture === "grain" ? 135 : 74;
  context.fillStyle = style.ink;
  for (let index = 0; index < speckleCount; index += 1) {
    const radius = 0.16 + random(`speck:${index}:radius`) * (style.texture === "speckle" ? 0.75 : 0.42);
    context.globalAlpha = 0.035 + random(`speck:${index}:alpha`) * (style.texture === "speckle" ? 0.17 : 0.09);
    context.beginPath();
    context.arc(random(`speck:${index}:x`) * size, random(`speck:${index}:y`) * size, radius, 0, Math.PI * 2);
    context.fill();
  }

  if (style.texture === "pulp") {
    const inclusionColors = ["rgba(111,91,62,.22)", "rgba(103,119,78,.2)", "rgba(162,120,92,.16)"];
    for (let index = 0; index < 28; index += 1) {
      const x = random(`inclusion:${index}:x`) * size;
      const y = random(`inclusion:${index}:y`) * size;
      const length = 1.8 + random(`inclusion:${index}:length`) * 5.5;
      context.strokeStyle = inclusionColors[index % inclusionColors.length];
      context.globalAlpha = 0.32 + random(`inclusion:${index}:alpha`) * 0.36;
      context.lineWidth = 0.55 + random(`inclusion:${index}:width`) * 0.7;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + length, y + handmadeOffset(style.id, `inclusion:${index}:slope`, 2.4));
      context.stroke();
    }
  }

  context.strokeStyle = "rgba(255,255,255,.48)";
  for (let index = 0; index < 48; index += 1) {
    const x = random(`light:${index}:x`) * size;
    const y = random(`light:${index}:y`) * size;
    const length = 4 + random(`light:${index}:length`) * 25;
    context.globalAlpha = 0.055 + random(`light:${index}:alpha`) * 0.1;
    context.lineWidth = 0.3 + random(`light:${index}:width`) * 0.35;
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x + length, y + handmadeOffset(style.id, `light:${index}:slope`, 1.3));
    context.stroke();
  }
  context.globalAlpha = 1;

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

async function loadVerifiedPage(canvas:Canvas, snapshot:CanvasJSON) {
  await canvas.loadFromJSON(snapshot);
  if (!Array.isArray(snapshot.objects) || snapshot.objects.length !== canvas.size()) throw new Error("Incomplete canvas");
}

function serializeCanvas(canvas: Canvas, paperStyleId: string) {
  const paper = PAPER_STYLES.find((item) => item.id === paperStyleId) ?? PAPER_STYLES[0];
  const texturedBackground = canvas.backgroundColor;
  let serialized: CanvasJSON;
  try {
    canvas.backgroundColor = paper.base;
    serialized = canvas.toObject(CUSTOM_PROPS) as CanvasJSON;
  } finally {
    canvas.backgroundColor = texturedBackground;
  }
  return {
    ...serialized,
    background: paper.base,
    journalPaperId: paperStyleId,
  } as CanvasJSON;
}

function makeStyledTape(styleId: string, left = 240, top = 385) {
  const style = TAPE_STYLES.find((item) => item.id === styleId) ?? TAPE_STYLES[0];
  const pieces: FabricObject[] = [
    new Polygon([
      { x: 0, y: 4 }, { x: 7, y: 0 }, { x: 24, y: 2 }, { x: 45, y: 0 },
      { x: 68, y: 2 }, { x: 93, y: 0 }, { x: 117, y: 2 }, { x: 139, y: 0 },
      { x: 154, y: 4 }, { x: 151, y: 17 }, { x: 154, y: 30 }, { x: 144, y: 34 },
      { x: 121, y: 32 }, { x: 96, y: 34 }, { x: 73, y: 32 }, { x: 49, y: 34 },
      { x: 27, y: 32 }, { x: 8, y: 34 }, { x: 0, y: 29 }, { x: 3, y: 17 },
    ], { left: 0, top: 0, fill: style.color, opacity: 0.68 }),
    new Line([8, 4, 145, 3], { stroke: "rgba(255,255,255,.38)", strokeWidth: 1, opacity: 0.7 }),
    new Line([7, 31, 146, 30], { stroke: "rgba(88,62,48,.16)", strokeWidth: 0.8, opacity: 0.55 }),
  ];
  if (style.pattern === "gingham") {
    for (let position = 10; position < 154; position += 20) {
      pieces.push(new Rect({ left: position, top: 0, width: 7, height: 34, fill: style.accent, opacity: 0.35 }));
    }
    pieces.push(new Rect({ left: 0, top: 13, width: 154, height: 7, fill: style.accent, opacity: 0.35 }));
  } else if (style.pattern === "dot" || style.pattern === "micro-dot" || style.pattern === "scatter-dot") {
    const radius = style.pattern === "micro-dot" ? 2.2 : 4.6;
    const spacing = style.pattern === "micro-dot" ? 16 : 23;
    for (let position = 10; position < 154; position += spacing) {
      const rowOffset = style.pattern === "scatter-dot" && Math.floor(position / spacing) % 2 ? 7 : 0;
      pieces.push(new Circle({ left: position, top: 7 + rowOffset, radius, fill: style.accent, opacity: 0.68 }));
      if (style.pattern !== "scatter-dot") pieces.push(new Circle({ left: position + spacing / 2, top: 22 - rowOffset, radius: radius * 0.72, fill: style.accent, opacity: 0.58 }));
    }
  } else if (style.pattern === "line") {
    pieces.push(new Line([0, 10, 154, 10], { stroke: style.accent, strokeWidth: 2, opacity: 0.55 }));
    pieces.push(new Line([0, 25, 154, 25], { stroke: style.accent, strokeWidth: 2, opacity: 0.55 }));
  } else if (style.pattern === "stripe") {
    for (let position = 0; position < 154; position += 20) {
      pieces.push(new Rect({ left: position, top: 0, width: 8, height: 34, fill: style.accent, opacity: 0.14, angle: 8 }));
    }
  }
  if (style.label) {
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
  }
  return decorateObject(new Group(pieces, {
    left,
    top,
    angle: style.angle,
    shadow: physicalShadow("tape", `tape:${style.id}:${left}:${top}`),
  }), "tape");
}

function makePaperSticker(templateId: string) {
  const shadow = new Shadow({ color: "rgba(70,48,35,.18)", blur: 5, offsetX: 1, offsetY: 3 });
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

function createBlankPage(canvas: Canvas, date: string, paperStyleId: string = PAPER_STYLES[0].id) {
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

function createSamplePage(canvas: Canvas, paperStyleId: string = PAPER_STYLES[0].id) {
  applyPaperStyle(canvas, paperStyleId);

  const title = decorateObject(
    new Textbox("把日子\n慢慢收好", {
      left: 350,
      top: 128,
      width: 220,
      fontFamily: "Georgia, 'Songti SC', serif",
      fontSize: 44,
      lineHeight: 1.18,
      fontWeight: 500,
      fill: "#4d392f",
      charSpacing: 35,
    }),
    "text",
  );

  const subtitle = decorateObject(
    new Textbox("SUNDAY, SLOWLY", {
      left: 354,
      top: 252,
      width: 170,
      fontFamily: "Arial, sans-serif",
      fontSize: 10,
      fontWeight: 700,
      fill: "#ba674f",
      charSpacing: 220,
    }),
    "text",
  );

  const photoFrame = new Rect({
    left: 0,
    top: 0,
    width: 254,
    height: 278,
    fill: "#fffdf8",
    stroke: "#e4d8ca",
    strokeWidth: 1,
    shadow: new Shadow({ color: "rgba(71, 47, 34, .19)", blur: 6, offsetX: 1, offsetY: 4 }),
  });
  const photoSky = new Rect({
    left: 14,
    top: 14,
    width: 226,
    height: 210,
    fill: new Gradient({
      type: "linear",
      coords: { x1: 0, y1: 0, x2: 0, y2: 210 },
      colorStops: [
        { offset: 0, color: "#c9d8d2" },
        { offset: 0.58, color: "#e8c69f" },
        { offset: 1, color: "#ae8063" },
      ],
    }),
  });
  const photoSun = new Circle({ left: 166, top: 43, radius: 24, fill: "rgba(255,239,190,.82)" });
  const hillBack = new Triangle({ left: 54, top: 92, width: 180, height: 134, fill: "#8b9d80", angle: 4 });
  const hillFront = new Triangle({ left: 2, top: 119, width: 195, height: 107, fill: "#5f7865", angle: -5 });
  const caption = new Textbox("the light was soft today", {
    left: 22,
    top: 239,
    width: 212,
    textAlign: "center",
    fontFamily: "Georgia, serif",
    fontStyle: "italic",
    fontSize: 13,
    fill: "#6c5a4f",
  });
  const photo = decorateObject(
    new Group([photoFrame, photoSky, photoSun, hillBack, hillFront, caption], {
      left: 62,
      top: 112,
      angle: -4,
    }),
    "photo",
  );

  const tape = makeTape(122, 90, 4, "#d6a85e");
  const datePill = decorateObject(
    new Group(
      [
        new Rect({ left: 0, top: 0, width: 126, height: 42, rx: 21, ry: 21, fill: "#d66f56" }),
        new Textbox("02  /  08  /  26", {
          left: 16,
          top: 14,
          width: 96,
          fontFamily: "Arial, sans-serif",
          fontSize: 11,
          fontWeight: 700,
          fill: "#fffaf1",
          charSpacing: 40,
          textAlign: "center",
        }),
      ],
      { left: 424, top: 48, angle: 2 },
    ),
    "decor",
  );

  const notePaper = decorateObject(new Rect({
    left: 76,
    top: 510,
    width: 474,
    height: 206,
    fill: "#efe3c9",
    rx: 4,
    ry: 4,
    angle: 1.2,
    shadow: new Shadow({ color: "rgba(71, 47, 34, .15)", blur: 5, offsetX: 1, offsetY: 3 }),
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

  const flowerParts: FabricObject[] = [];
  for (let index = 0; index < 6; index += 1) {
    const angle = (Math.PI * 2 * index) / 6;
    flowerParts.push(
      new Circle({
        left: 19 + Math.cos(angle) * 18,
        top: 19 + Math.sin(angle) * 18,
        radius: 10,
        originX: "center",
        originY: "center",
        fill: "#f1b33c",
      }),
    );
  }
  flowerParts.push(new Circle({ left: 11, top: 11, radius: 8, fill: "#8c603e" }));
  const flower = decorateObject(new Group(flowerParts, { left: 510, top: 430, angle: 12 }), "sticker");

  const coffee = decorateObject(
    new Textbox("☕", { left: 416, top: 364, width: 100, fontSize: 72, angle: 7 }),
    "sticker",
  );
  const tinyNote = decorateObject(
    new Textbox("留一点空白，\n给明天的好天气。", {
      left: 388,
      top: 449,
      width: 146,
      fontFamily: "Georgia, 'Songti SC', serif",
      fontStyle: "italic",
      fontSize: 14,
      lineHeight: 1.6,
      fill: "#7c6658",
      angle: -2,
    }),
    "text",
  );

  canvas.add(photo, tape, title, subtitle, datePill, coffee, tinyNote, notePaper, noteTitle, notes, flower);
  canvas.requestRenderAll();
}

function templateText(text: string, options: ConstructorParameters<typeof Textbox>[1] = {}) {
  const textbox = new Textbox(text, {
    originX: "left",
    originY: "top",
    splitByGrapheme: true,
    fontFamily: "'Noto Serif SC Variable', 'Songti SC', serif",
    fill: "#49382f",
    ...options,
  });
  textbox.initDimensions();
  textbox.setCoords();
  return decorateObject(textbox, "text");
}

function refreshTemplateTextMetrics(object: FabricObject) {
  if (object instanceof Textbox) {
    object.initDimensions();
    object.setCoords();
  }
  if (object instanceof Group) object.getObjects().forEach(refreshTemplateTextMetrics);
}

function inkColorWithAlpha(color: string, alpha: number) {
  const normalized = color.trim();
  const shortHex = normalized.match(/^#([0-9a-f]{3})$/i);
  const longHex = normalized.match(/^#([0-9a-f]{6})$/i);
  if (shortHex) {
    const [red, green, blue] = [...shortHex[1]].map((value) => Number.parseInt(`${value}${value}`, 16));
    return `rgba(${red},${green},${blue},${alpha})`;
  }
  if (longHex) {
    const value = longHex[1];
    return `rgba(${Number.parseInt(value.slice(0, 2), 16)},${Number.parseInt(value.slice(2, 4), 16)},${Number.parseInt(value.slice(4, 6), 16)},${alpha})`;
  }
  return normalized;
}

function templateHandwrittenLines(
  text: string,
  options: ConstructorParameters<typeof Textbox>[1] = {},
  seed = "handwritten",
) {
  const fontSize = typeof options?.fontSize === "number" ? options.fontSize : 16;
  const lineHeight = typeof options?.lineHeight === "number" ? options.lineHeight : 1.62;
  const baseLeft = typeof options?.left === "number" ? options.left : 0;
  const baseTop = typeof options?.top === "number" ? options.top : 0;
  const baseAngle = typeof options?.angle === "number" ? options.angle : 0;
  const baseOpacity = typeof options?.opacity === "number" ? options.opacity : 1;
  const baseCharSpacing = typeof options?.charSpacing === "number" ? options.charSpacing : 0;
  const ink = typeof options?.fill === "string" ? options.fill : "#504a45";

  return text.split("\n").map((line, index) => {
    const lineSeed = `${seed}:line:${index}:${line}`;
    const characters = [...(line || " ")];
    const characterStyles: Record<number, Record<string, string | number>> = {};
    characters.forEach((character, characterIndex) => {
      const characterSeed = `${lineSeed}:character:${characterIndex}:${character}`;
      const pause = /[，。！？、；：,.!?;:]/.test(character);
      const pressure = 0.075 + seededUnit(`${characterSeed}:pressure`) * 0.16 + (pause ? -0.025 : 0);
      const alpha = Math.max(0.68, Math.min(0.98, 0.79 + seededUnit(`${characterSeed}:ink`) * 0.18 - (pause ? 0.04 : 0)));
      const characterInk = inkColorWithAlpha(ink, alpha);
      characterStyles[characterIndex] = {
        deltaY: handmadeOffset(characterSeed, "baseline", pause ? 0.95 : 0.64),
        fontSize: fontSize + handmadeOffset(characterSeed, "size", 0.34),
        fill: characterInk,
        stroke: characterInk,
        strokeWidth: pressure,
      };
    });
    const styles = { 0: characterStyles };
    return templateText(line || " ", {
      ...options,
      left: baseLeft + handmadeOffset(lineSeed, "left", 0.8),
      top: baseTop + index * fontSize * lineHeight + handmadeOffset(lineSeed, "baseline", 0.62),
      angle: baseAngle + handmadeOffset(lineSeed, "angle", 0.14),
      fontFamily: options?.fontFamily ?? TEMPLATE_HAND_FONT,
      fontWeight: options?.fontWeight ?? 300,
      fontSize: fontSize + handmadeOffset(lineSeed, "size", 0.34),
      lineHeight: 1,
      charSpacing: baseCharSpacing + handmadeOffset(lineSeed, "spacing", 2.8),
      fill: ink,
      stroke: ink,
      strokeWidth: 0.08 + seededUnit(`${lineSeed}:stroke`) * 0.13,
      paintFirst: "stroke",
      styles,
      opacity: baseOpacity * (0.89 + seededUnit(`${lineSeed}:opacity`) * 0.1),
      shadow: physicalShadow("ink", `${lineSeed}:bleed`),
    });
  });
}

type TemplatePhotoOptions = {
  left: number;
  top: number;
  width: number;
  height: number;
  angle?: number;
  border?: number;
  shadow?: boolean;
  focusX?: number;
  focusY?: number;
  source?: string;
  cropRegion?: { x: number; y: number; width: number; height: number };
};

async function templatePhotoFrame({
  left,
  top,
  width,
  height,
  angle = 0,
  border = 7,
  shadow = true,
  focusX = 0.5,
  focusY = 0.5,
  source = "./sample-still-life.jpg",
  cropRegion,
}: TemplatePhotoOptions) {
  try {
    const image = await FabricImage.fromURL(source);
    const sourceWidth = image.width || 1;
    const sourceHeight = image.height || 1;
    const regionX = sourceWidth * (cropRegion?.x ?? 0);
    const regionY = sourceHeight * (cropRegion?.y ?? 0);
    const regionWidth = sourceWidth * (cropRegion?.width ?? 1);
    const regionHeight = sourceHeight * (cropRegion?.height ?? 1);
    const sourceRatio = regionWidth / regionHeight;
    const frameRatio = width / height;
    const cropWidth = sourceRatio > frameRatio ? regionHeight * frameRatio : regionWidth;
    const cropHeight = sourceRatio > frameRatio ? regionHeight : regionWidth / frameRatio;
    const cropX = Math.max(regionX, Math.min(regionX + regionWidth - cropWidth, regionX + regionWidth * focusX - cropWidth / 2));
    const cropY = Math.max(regionY, Math.min(regionY + regionHeight - cropHeight, regionY + regionHeight * focusY - cropHeight / 2));
    image.set({
      left,
      top,
      width: cropWidth,
      height: cropHeight,
      cropX,
      cropY,
      scaleX: width / cropWidth,
      scaleY: height / cropHeight,
      angle,
      stroke: "#fffdf8",
      strokeWidth: border,
      strokeUniform: true,
      shadow: shadow ? physicalShadow("photo", `${source}:${left}:${top}`) : undefined,
    });
    const journalImage = image as FabricImage & JournalObject;
    journalImage.journalOriginalWidth = sourceWidth;
    journalImage.journalOriginalHeight = sourceHeight;
    journalImage.journalCropMode = true;
    return decorateObject(image, "photo");
  } catch {
    return decorateObject(new Group([
      new Rect({ left: 0, top: 0, width, height, fill: "#e8ddd0", stroke: "#fffdf8", strokeWidth: border }),
      new Textbox("双击换成你的照片", { left: 18, top: height / 2 - 10, width: width - 36, textAlign: "center", fontFamily: "'LXGW WenKai', 'Kaiti SC', cursive", fontSize: 14, fill: "#8d7c70" }),
    ], { left, top, angle }), "decor");
  }
}

async function templateScannedMaterial(
  assetId: MaterialAtlasId,
  left: number,
  top: number,
  width: number,
  height: number,
  angle = 0,
  kind: JournalObject["journalKind"] = "decor",
  opacity = 0.97,
) {
  try {
    const image = await FabricImage.fromURL(TEMPLATE_MATERIAL_ATLAS);
    const sourceWidth = image.width || 1;
    const sourceHeight = image.height || 1;
    const crop = MATERIAL_ATLAS_CROPS[assetId];
    const cropX = sourceWidth * crop.x;
    const cropY = sourceHeight * crop.y;
    const cropWidth = sourceWidth * crop.width;
    const cropHeight = sourceHeight * crop.height;
    image.set({
      left,
      top,
      width: cropWidth,
      height: cropHeight,
      cropX,
      cropY,
      scaleX: width / cropWidth,
      scaleY: height / cropHeight,
      angle,
      opacity,
      shadow: physicalShadow(kind === "tape" ? "tape" : assetId === "ticket" ? "raised" : "paper", `scan:${assetId}:${left}:${top}`),
    });
    return decorateObject(image, kind);
  } catch {
    return decorateObject(new Rect({
      left,
      top,
      width,
      height,
      angle,
      fill: assetId.includes("Tape") ? "rgba(216,163,135,.58)" : "rgba(247,238,220,.92)",
      shadow: physicalShadow(kind === "tape" ? "tape" : "paper", `scan-fallback:${assetId}`),
    }), kind);
  }
}

function finishOpacity(finish: MaterialFinish) {
  if (finish === "washi") return 0.82;
  if (finish === "vellum") return 0.9;
  if (finish === "pet-matte") return 0.94;
  return 0.99;
}

function finishDepth(finish: MaterialFinish): MaterialDepth {
  if (finish === "washi" || finish === "vellum" || finish === "pet-matte" || finish === "pet-gloss") return "tape";
  if (finish === "synthetic") return "raised";
  return "paper";
}

async function templateGridAtlasPiece({
  source,
  crop,
  left,
  top,
  width,
  height,
  angle = 0,
  finish,
  kind,
  seed,
}: {
  source: string;
  crop: NormalizedCrop;
  left: number;
  top: number;
  width: number;
  height: number;
  angle?: number;
  finish: MaterialFinish;
  kind: JournalObject["journalKind"];
  seed: string;
}) {
  try {
    const image = await FabricImage.fromURL(source);
    const sourceWidth = image.width || 1;
    const sourceHeight = image.height || 1;
    const cropWidth = sourceWidth * crop.width;
    const cropHeight = sourceHeight * crop.height;
    const scale = Math.min(width / cropWidth, height / cropHeight);
    image.set({
      left: left + width / 2,
      top: top + height / 2,
      originX: "center",
      originY: "center",
      width: cropWidth,
      height: cropHeight,
      cropX: sourceWidth * crop.x,
      cropY: sourceHeight * crop.y,
      scaleX: scale,
      scaleY: scale,
      angle,
      opacity: finishOpacity(finish),
      shadow: physicalShadow(finishDepth(finish), seed),
    });
    return decorateObject(image, kind);
  } catch {
    return decorateObject(new Rect({
      left,
      top,
      width,
      height,
      angle,
      fill: finish === "washi" || finish === "vellum" ? "rgba(242,232,218,.72)" : "rgba(247,238,220,.94)",
      shadow: physicalShadow(finishDepth(finish), `${seed}:fallback`),
    }), kind);
  }
}

function templateLifestyleSticker(id: LifestyleStickerId, left: number, top: number, size: number, angle = 0) {
  const sticker = LIFESTYLE_STICKERS.find((item) => item.id === id) ?? LIFESTYLE_STICKERS[0];
  return templateGridAtlasPiece({
    source: LIFESTYLE_STICKER_ATLAS,
    crop: gridCrop(sticker.column, sticker.row, 4, 4),
    left,
    top,
    width: size,
    height: size,
    angle,
    finish: "synthetic",
    kind: "sticker",
    seed: `lifestyle:${id}:${left}:${top}`,
  });
}

function templateCraftMaterial(
  id: CraftMaterialId,
  left: number,
  top: number,
  width: number,
  height: number,
  angle = 0,
  kind: JournalObject["journalKind"] = "decor",
) {
  const material = CRAFT_MATERIALS.find((item) => item.id === id) ?? CRAFT_MATERIALS[0];
  return templateGridAtlasPiece({
    source: CRAFT_MATERIAL_ATLAS,
    crop: gridCrop(material.column, material.row, 3, 4),
    left,
    top,
    width,
    height,
    angle,
    finish: material.finish,
    kind,
    seed: `craft:${id}:${left}:${top}`,
  });
}

async function autoJournalPhotoFrame(
  source: string,
  frame: AutoJournalFrame,
  seed: string,
  focus: JournalPhotoProfile["focus"] = { x: 0.5, y: 0.5, confidence: 0 },
) {
  try {
    const image = await FabricImage.fromURL(source);
    const sourceWidth = image.width || 1;
    const sourceHeight = image.height || 1;
    const sourceRatio = sourceWidth / sourceHeight;
    const frameRatio = frame.width / frame.height;
    const cropWidth = sourceRatio > frameRatio ? sourceHeight * frameRatio : sourceWidth;
    const cropHeight = sourceRatio > frameRatio ? sourceHeight : sourceWidth / frameRatio;
    const focusStrength = Math.max(0, Math.min(1, focus.confidence));
    const targetX = sourceWidth * (0.5 + (focus.x - 0.5) * focusStrength);
    const targetY = sourceHeight * (0.5 + (focus.y - 0.5) * focusStrength);
    const horizontalBias = handmadeOffset(seed, "focus-x", Math.max(0, sourceWidth - cropWidth) * 0.07);
    const verticalBias = handmadeOffset(seed, "focus-y", Math.max(0, sourceHeight - cropHeight) * 0.06);
    const cropX = Math.max(0, Math.min(sourceWidth - cropWidth, targetX - cropWidth / 2 + horizontalBias));
    const cropY = Math.max(0, Math.min(sourceHeight - cropHeight, targetY - cropHeight / 2 + verticalBias));
    image.set({
      left: frame.left + frame.width / 2,
      top: frame.top + frame.height / 2,
      originX: "center",
      originY: "center",
      width: cropWidth,
      height: cropHeight,
      cropX,
      cropY,
      scaleX: frame.width / cropWidth,
      scaleY: frame.height / cropHeight,
      angle: frame.angle,
      stroke: "#fffdf8",
      strokeWidth: 7,
      strokeUniform: true,
      shadow: physicalShadow("photo", `${seed}:photo`),
    });
    const journalImage = image as FabricImage & JournalObject;
    journalImage.journalOriginalWidth = sourceWidth;
    journalImage.journalOriginalHeight = sourceHeight;
    journalImage.journalCropMode = true;
    return decorateObject(image, "photo");
  } catch {
    return decorateObject(new Rect({
      left: frame.left + frame.width / 2,
      top: frame.top + frame.height / 2,
      originX: "center",
      originY: "center",
      width: frame.width,
      height: frame.height,
      angle: frame.angle,
      fill: "#e9dfd3",
      stroke: "#fffdf8",
      strokeWidth: 7,
      shadow: physicalShadow("photo", `${seed}:fallback`),
    }), "decor");
  }
}

async function autoJournalSticker(source: string, frame: AutoJournalFrame, shadow = true) {
  const image = await FabricImage.fromURL(source);
  const sourceWidth = image.width || 1;
  const sourceHeight = image.height || 1;
  const scale = Math.min(frame.width / sourceWidth, frame.height / sourceHeight);
  image.set({
    left: frame.left + frame.width / 2,
    top: frame.top + frame.height / 2,
    originX: "center",
    originY: "center",
    scaleX: scale,
    scaleY: scale,
    angle: frame.angle,
    shadow: shadow ? physicalShadow("raised", `auto-sticker:${frame.id}`) : undefined,
  });
  return decorateObject(image, "sticker");
}

function makeLocalJournalPlan(
  profiles: JournalPhotoProfile[],
  moodId: AutoJournalMoodId,
  title: string,
  seed: string,
  allowSticker: boolean,
  generateCopy = true,
): JournalLayoutPlan {
  const mood = AUTO_JOURNAL_MOODS.find((item) => item.id === moodId) ?? AUTO_JOURNAL_MOODS[0];
  const hero = [...profiles].sort((a, b) => (
    (b.width * b.height) / 1_000_000 + b.contrast * 2.2 + b.saturation * 0.35 -
    ((a.width * a.height) / 1_000_000 + a.contrast * 2.2 + a.saturation * 0.35)
  ))[0];
  const sticker = allowSticker
    ? [...profiles].filter((photo) => photo.id !== hero.id && photo.cutoutScore >= 0.58)
      .sort((a, b) => b.cutoutScore - a.cutoutScore)[0]
    : undefined;
  const regionSequences: JournalPhotoRegion[][] = [
    ["top-left", "top-right", "bottom-right", "bottom-left", "middle-right", "center"],
    ["top-right", "middle-left", "bottom-left", "bottom-right", "top-left", "center"],
    ["middle-left", "top-right", "bottom-right", "top-left", "bottom-left", "center"],
    ["top-left", "middle-right", "bottom-left", "bottom-right", "top-right", "center"],
  ];
  const sequence = regionSequences[Math.floor(seededUnit(`${seed}:region-sequence`) * regionSequences.length)];
  const ordered = [hero, ...profiles.filter((photo) => photo.id !== hero.id).sort((a, b) => (
    Math.abs(b.aspect - 1) - Math.abs(a.aspect - 1) + handmadeOffset(seed, `order:${a.id}`, 0.2)
  ))];
  const localCaption = (profile: JournalPhotoProfile, role: JournalLayoutPhoto["role"]) => {
    if (!generateCopy) return "";
    const semantic = profile.semantic;
    if (!semantic) return "";
    const detail = semantic.details[0] ?? semantic.activity ?? semantic.subjects.slice(0, 2).join("和");
    const atmosphere = semantic.moodTags[0] ?? (semantic.timeOfDay === "evening" ? "傍晚" : semantic.timeOfDay === "morning" ? "清晨" : "今天");
    if (!detail) return semantic.summary.slice(0, role === "hero" ? 42 : 28);
    return role === "hero"
      ? `${detail}，${atmosphere}的光把这一刻留得很轻。`
      : `${detail}，也被收进了今天。`;
  };
  return {
    version: 1,
    layoutStyle: profiles.length <= 3 ? "airy" : seededUnit(`${seed}:style`) > 0.52 ? "story" : "asymmetric",
    title: title.trim() || mood.defaultTitle,
    subtitle: mood.subtitle,
    notes: generateCopy ? mood.handwriting.split("\n").slice(0, 2) as [string, string] : ["", ""],
    photos: ordered.map((profile, index) => {
      const isHero = profile.id === hero.id;
      const isSticker = profile.id === sticker?.id;
      return {
        id: profile.id,
        role: isHero ? "hero" : isSticker ? "sticker" : index === ordered.length - 1 ? "detail" : "support",
        region: isSticker ? (index % 2 ? "middle-right" : "bottom-left") : sequence[index % sequence.length],
        size: isHero ? "large" : isSticker || index > 3 ? "small" : "medium",
        treatment: profile.warmth > 0.04 ? "warm" : profile.warmth < -0.04 ? "cool" : "neutral",
        caption: localCaption(profile, isHero ? "hero" : isSticker ? "sticker" : index === ordered.length - 1 ? "detail" : "support"),
        captionPlacement: "auto",
        anchorTo: isSticker ? hero.id : undefined,
      } satisfies JournalLayoutPhoto;
    }),
    decorationDensity: profiles.length >= 5 ? "light" : "medium",
  };
}

async function makeJournalPlanVariants(
  plan: JournalLayoutPlan, photos: MaterialAsset[], profiles: JournalPhotoProfile[], mood: AutoJournalMoodId,
  date: string, source: "ai" | "local", stickers: Map<string,string>,
): Promise<AutoJournalCandidate[]> {
  await Promise.allSettled([
    document.fonts.load('300 16px "LXGW WenKai"', "今天慢慢收好"),
    document.fonts.load('600 31px "Noto Serif SC Variable"', plan.title),
  ]);
  await document.fonts.ready;
  const context = document.createElement("canvas").getContext("2d")!;
  const widths = new Map<string,number>();
  const measure = (text:string, size:number) => {
    const key = size + text;
    if (!widths.has(key)) {
      context.font = "300 " + size + "px " + TEMPLATE_HAND_FONT;
      widths.set(key, context.measureText(text).width);
    }
    return widths.get(key)!;
  };
  const variants = [
    {id:"recommended", name:"智能推荐", note:"突出主图", style:plan.layoutStyle, density:plan.decorationDensity},
    {id:"airy", name:plan.layoutStyle === "airy" ? "错落主次" : "轻盈留白", note:plan.layoutStyle === "airy" ? "大小有别" : "留出呼吸感", style:plan.layoutStyle === "airy" ? "asymmetric" : "airy", density:"light"},
    {id:"collage", name:plan.layoutStyle === "collage" ? "日记叙事" : "故事拼贴", note:"沿画面读故事", style:plan.layoutStyle === "collage" ? "story" : "collage", density:"medium"},
  ] as const;
  const candidates: AutoJournalCandidate[] = [];
  for (const variant of variants) {
    const next = {...plan,layoutStyle:variant.style,decorationDensity:variant.density};
    const layouts = layoutJournal(next,profiles,measure);
    const sheets = [];
    for (const [index, layout] of layouts.entries()) {
      const surface = new Canvas(document.createElement("canvas"), {
        width:PAGE_WIDTH, height:PAGE_HEIGHT, renderOnAddRemove:false, enableRetinaScaling:false,
      });
      try {
        const paper = await buildAutoJournalPage(surface,photos,profiles,next,stickers,mood,date,layout,index,layouts.length);
        surface.renderAll();
        sheets.push({canvas:serializeCanvas(surface,paper.id),preview:surface.toDataURL({format:"jpeg",quality:.9,multiplier:1})});
      } finally {
        await surface.dispose();
      }
    }
    candidates.push({...variant,plan:next,source,sheets,stickers});
  }
  return candidates;
}

function formatBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0 MB";
  if (value >= 1024 ** 3) return `${(value / 1024 ** 3).toFixed(1)} GB`;
  return `${Math.max(0.1, value / 1024 ** 2).toFixed(1)} MB`;
}

function removeJournalElement(canvas:Canvas, active:JournalObject) {
  const peers = active.journalAnchor && active.journalLink ? canvas.getObjects().filter(item =>
    item !== active && (item as JournalObject).journalLink === active.journalLink && !(item instanceof Textbox)) : [];
  canvas.remove(active,...peers);
}

function journalPlanSeed(plan: JournalLayoutPlan) {
  return `auto-journal:${plan.layoutStyle}:${plan.photos.map((photo) => `${photo.id}:${photo.role}:${photo.region}:${photo.size}`).join("|")}`;
}

async function requestAiJournalPlan(request: JournalPlanRequest, fallback: JournalLayoutPlan) {
  const desktopModels = window.shiyueDesktop?.models;
  if (desktopModels) {
    try {
      const result = await desktopModels.plan(request);
      if (!result.ok) return { plan: fallback, source: "local" as const, reason: result.code, message: result.message };
      return { plan: normalizeJournalPlan(result.plan, request, fallback), source: "ai" as const };
    } catch {
      return { plan: fallback, source: "local" as const, reason: "unavailable" };
    }
  }
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 32_000);
  try {
    const response = await fetch("/api/journal-plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
      signal: controller.signal,
    });
    if (!response.ok) return { plan: fallback, source: "local" as const };
    const payload = await response.json() as { plan?: unknown };
    return { plan: normalizeJournalPlan(payload.plan, request, fallback), source: "ai" as const };
  } catch {
    return { plan: fallback, source: "local" as const };
  } finally {
    window.clearTimeout(timeout);
  }
}

async function convertAutoJournalSticker(photo: MaterialAsset, outline: number, onProgress: (progress: number) => void) {
  const remover = await loadBackgroundRemover(onProgress);
  const transparentImage = await remover(photo.dataUrl);
  const transparentDataUrl = await blobToDataUrl(await transparentImage.toBlob("image/png"));
  return addStickerOutline(transparentDataUrl, outline);
}

async function buildAutoJournalPage(
  canvas: Canvas,
  photos: MaterialAsset[],
  profiles: JournalPhotoProfile[],
  plan: JournalLayoutPlan,
  generatedStickers: Map<string, string>,
  moodId: AutoJournalMoodId,
  date: string,
  layout: Sheet, sheetIndex: number, sheetCount: number,
) {
  const mood = AUTO_JOURNAL_MOODS.find((item) => item.id === moodId) ?? AUTO_JOURNAL_MOODS[0];
  const seed = journalPlanSeed(plan) + ":" + mood.id + ":" + date + ":" + sheetIndex;
  const placedFrames = layout.frames;
  const photoById = new Map(photos.map((photo) => [photo.id, photo]));
  const profileById = new Map(profiles.map((profile) => [profile.id, profile]));
  await Promise.allSettled([
    document.fonts.load('300 16px "LXGW WenKai"', "今天慢慢收好"),
    document.fonts.load('400 16px "Ma Shan Zheng"', "今日的小小欢喜"),
  ]);
  await document.fonts.ready;
  const photoObjects = await Promise.all(placedFrames.map((frame, index) => {
    const photo = photoById.get(frame.id);
    if (!photo) throw new Error("photo missing from layout plan");
    const sticker = generatedStickers.get(frame.id);
    return frame.role === "sticker" && sticker
      ? autoJournalSticker(sticker, frame)
      : autoJournalPhotoFrame(photo.dataUrl, frame, `${seed}:frame:${index}`, profileById.get(frame.id)?.focus);
  }));
  const captionLayouts = layout.captions;
  const link = (object: JournalObject, id: string, anchor = false) => {
    object.journalLink = id;
    object.journalAnchor = anchor;
  };
  photoObjects.forEach((object,index) => {
    if (!(object instanceof FabricImage)) throw new Error("Photo unavailable");
    link(object,placedFrames[index].id,true);
  });
  const framedPhotos = placedFrames.filter((frame) => frame.role !== "sticker" || !generatedStickers.has(frame.id));
  const mats = framedPhotos.map((frame, index) => makePhotoMat(
    frame.left - 8 + handmadeOffset(seed, `mat:${index}:left`, 0.8),
    frame.top - 8 + handmadeOffset(seed, `mat:${index}:top`, 0.7),
    frame.width + 17,
    frame.height + 18,
    frame.angle + handmadeOffset(seed, `mat:${index}:angle`, 0.2),
    mood.id === "vintage" || mood.id === "travel" ? "#f4ead2" : "#fffdf8",
  ));
  const surfaces = framedPhotos.map((frame, index) => makePhotoSurface(
    frame.left,
    frame.top,
    frame.width,
    frame.height,
    frame.angle,
    `${seed}:surface:${index}`,
    frame.tone,
  ));
  framedPhotos.forEach((frame,index) => {
    link(mats[index],frame.id);
    link(surfaces[index],frame.id);
  });
  const decorated = framedPhotos.slice(0, plan.decorationDensity === "light" ? 1 : 2);
  const topScraps = await Promise.all(decorated.map(async (frame, index) => {
    const material = mood.id === "travel" ? "ticket" : mood.id === "vintage" ? "oldBook" :
      mood.id === "cool" || index ? "blueStripe" : "gingham";
    const width = Math.min(frame.width * .83, 194);
    const height = Math.min(frame.height * .55, 106);
    const scrap = await templateScannedMaterial(material,frame.left + width / 2 - 18,frame.top + height / 2 - 16,
      width,height,frame.angle - 2,"decor",mood.id === "cool" ? .55 : .86);
    link(scrap,frame.id);
    return scrap;
  }));
  const tapes = await Promise.all(decorated.map(async (frame,index) => {
    const tape = await templateScannedMaterial(index || mood.id === "cool" ? "sageTape" : "peachTape",
      frame.left + frame.width * .55,frame.top - 6,Math.min(100,frame.width * .64),19,frame.angle + (index ? -4 : 3),"tape",.74);
    link(tape,frame.id);
    return tape;
  }));
  const title = plan.title.trim() || mood.defaultTitle;
  const heading = templateText(title, {
    left: 46, top: 32, width: 403,
    fontFamily: mood.id === "travel" ? "Georgia, 'Songti SC', serif" : "'Noto Serif SC Variable', 'Songti SC', serif",
    fontSize: 30, fontWeight: 600, fill: mood.id === "cool" ? "#46545a" : "#55433b",
  });
  while (heading.height > 44 && heading.fontSize > 16) {
    heading.set("fontSize",heading.fontSize - 1);
    heading.initDimensions();
  }
  canvas.clear();
  applyPaperStyle(canvas, mood.paper);
  canvas.add(
    makeAmbientPaperLight(mood.id === "cream" ? "pastel" : "quiet"),
    ...makePaperImperfections(seed, mood.id === "cream" ? "pastel" : mood.id === "cool" ? "quiet" : "aged"),
    ...topScraps,
    ...mats,
    ...photoObjects,
    ...surfaces,
    ...tapes,
    heading,
    templateText(plan.subtitle || mood.subtitle, {left:48,top:86,width:418,fontFamily:TEMPLATE_SANS_FONT,fontSize:8,fill:mood.accent,charSpacing:80}),
    templateText(date, { left: 438, top: 50, width: 132, fontFamily:TEMPLATE_SANS_FONT,fontSize:10, fill:mood.accent,textAlign:"right" }),
    ...templateHandwrittenLines(layout.notes.join("\n"), {
      left:63,top:layout.noteTop,width:494,fontSize:13,lineHeight:1.58,fill:"#51463d",angle:-.22,
    }, seed + ":note"),
    templateText(sheetCount > 1 ? "0" + (sheetIndex + 1) + "   /   02" : "·", {
      left:474,top:779,width:96,fontFamily:"Georgia, serif",fontSize:9,fill:mood.accent,textAlign:"right",
    }),
  );
  for (const caption of captionLayouts) {
    const lines = templateHandwrittenLines(caption.lines.join("\n"), {
      left:caption.left,top:caption.top,width:caption.width,fontSize:caption.fontSize,lineHeight:1.55,
      fill:mood.id === "cool" ? "#45545b" : "#59483c",angle:caption.angle,
    },seed + ":caption:" + caption.frameId);
    for (const line of lines) {
      link(line,caption.frameId);
      if (line.textLines.length !== 1) throw new Error("Caption reflow");
    }
    canvas.add(...lines);
  }
  canvas.getObjects().forEach(refreshTemplateTextMetrics);
  canvas.discardActiveObject();
  canvas.requestRenderAll();
  return { ...mood, id: mood.paper };
}

function makePhotoMat(left: number, top: number, width: number, height: number, angle = 0, tone = "#fffdf7") {
  return decorateObject(new Polygon([
    { x: 2, y: 6 }, { x: 12, y: 1 }, { x: width * 0.33, y: 3 }, { x: width * 0.58, y: 0 },
    { x: width - 12, y: 3 }, { x: width + 2, y: 8 }, { x: width - 1, y: height * 0.42 },
    { x: width + 1, y: height - 7 }, { x: width - 10, y: height + 2 }, { x: width * 0.62, y: height - 1 },
    { x: width * 0.36, y: height + 2 }, { x: 8, y: height - 1 }, { x: 0, y: height - 10 },
  ], {
    left: left + width / 2,
    top: top + height / 2,
    originX: "center",
    originY: "center",
    angle,
    fill: tone,
    stroke: "rgba(126,106,91,.18)",
    strokeWidth: 0.7,
    shadow: physicalShadow("photo", `photo-mat:${left}:${top}`),
  }), "decor");
}

function makePhotoSurface(
  left: number,
  top: number,
  width: number,
  height: number,
  angle: number,
  seed: string,
  tone: "warm" | "cool" | "neutral" = "warm",
) {
  const pieces: FabricObject[] = [];
  const cast = tone === "warm" ? "rgba(227,176,132,.052)" : tone === "cool" ? "rgba(117,157,174,.045)" : "rgba(164,147,129,.032)";
  pieces.push(new Rect({ left: 0, top: 0, originX:"left",originY:"top", width, height, fill: cast }));

  const topDepth = 2.2 + seededUnit(`${seed}:border-top`) * 2.2;
  const sideDepth = 2 + seededUnit(`${seed}:border-side`) * 2.4;
  pieces.push(
    new Polygon([
      { x: 0, y: 0 }, { x: width, y: 0 },
      { x: width, y: topDepth + handmadeOffset(seed, "top-right", 0.85) },
      { x: width * 0.56, y: topDepth - 0.5 }, { x: 0, y: topDepth + handmadeOffset(seed, "top-left", 0.75) },
    ], { fill: "rgba(255,253,247,.42)" }),
    new Polygon([
      { x: 0, y: 0 }, { x: sideDepth, y: 0 },
      { x: sideDepth + handmadeOffset(seed, "side-mid", 0.7), y: height * 0.58 },
      { x: sideDepth - 0.3, y: height }, { x: 0, y: height },
    ], { fill: "rgba(255,253,247,.34)" }),
    new Line([2, height + 2.2, width - 11, height + 1.4], { stroke: "rgba(76,58,46,.18)", strokeWidth: 1.2 }),
    new Line([width + 1.4, 10, width + 2.2, height - 12], { stroke: "rgba(255,255,255,.62)", strokeWidth: 1 }),
  );

  for (let index = 0; index < 34; index += 1) {
    const radius = 0.22 + seededUnit(`${seed}:grain:${index}:radius`) * 0.62;
    pieces.push(new Circle({
      left: 4 + seededUnit(`${seed}:grain:${index}:x`) * Math.max(1, width - 8),
      top: 4 + seededUnit(`${seed}:grain:${index}:y`) * Math.max(1, height - 8),
      radius,
      fill: index % 3 === 0 ? "rgba(255,247,231,.22)" : "rgba(68,56,48,.11)",
      opacity: 0.24 + seededUnit(`${seed}:grain:${index}:alpha`) * 0.32,
    }));
  }

  const curlSize = Math.max(12, Math.min(24, width * 0.09));
  pieces.push(
    new Polygon([
      { x: width - curlSize, y: height }, { x: width, y: height - curlSize }, { x: width, y: height },
    ], {
      fill: new Gradient({
        type: "linear",
        coords: { x1: width - curlSize, y1: height - curlSize, x2: width, y2: height },
        colorStops: [
          { offset: 0, color: "rgba(255,255,255,.12)" },
          { offset: 0.55, color: "rgba(246,239,228,.84)" },
          { offset: 1, color: "rgba(139,115,96,.25)" },
        ],
      }),
      shadow: physicalShadow("tape", `${seed}:curl`),
    }),
  );

  const surface = decorateObject(new Group(pieces, {
    left: left + width / 2,
    top: top + height / 2,
    originX: "center",
    originY: "center",
    angle,
    selectable: false,
    evented: false,
    hasControls: false,
    objectCaching: true,
  }), "decor");
  (surface as JournalObject).journalLocked = true;
  return surface;
}

function makeAmbientPaperLight(preset: "pastel" | "quiet") {
  const overlay = decorateObject(new Rect({
    left: 0,
    top: 0,
    width: PAGE_WIDTH,
    height: PAGE_HEIGHT,
    fill: new Gradient({
      type: "linear",
      coords: preset === "pastel"
        ? { x1: 0, y1: 0, x2: PAGE_WIDTH, y2: PAGE_HEIGHT }
        : { x1: PAGE_WIDTH, y1: 0, x2: 0, y2: PAGE_HEIGHT },
      colorStops: preset === "pastel"
        ? [
          { offset: 0, color: "rgba(255,255,255,.16)" },
          { offset: 0.52, color: "rgba(255,247,230,.025)" },
          { offset: 1, color: "rgba(116,83,61,.055)" },
        ]
        : [
          { offset: 0, color: "rgba(255,255,255,.22)" },
          { offset: 0.6, color: "rgba(248,244,237,.015)" },
          { offset: 1, color: "rgba(91,83,75,.04)" },
        ],
    }),
    selectable: false,
    evented: false,
    hasControls: false,
  }), "decor");
  (overlay as JournalObject).journalLocked = true;
  return overlay;
}

function makePaperCrease(left: number, top: number, length: number, angle = 0) {
  const crease = decorateObject(new Group([
    new Line([0, 0, length, 0], { stroke: "rgba(88,73,61,.07)", strokeWidth: 1.1 }),
    new Line([0, 1.1, length, 1.1], { stroke: "rgba(255,255,255,.42)", strokeWidth: 0.75 }),
  ], {
    left,
    top,
    angle,
    selectable: false,
    evented: false,
    hasControls: false,
    opacity: 0.72,
  }), "decor");
  (crease as JournalObject).journalLocked = true;
  return crease;
}

function makePaperImperfections(seed: string, preset: "pastel" | "quiet" | "aged") {
  const effects: FabricObject[] = [];
  const lockEffect = <T extends FabricObject>(object: T) => {
    const effect = decorateObject(object, "decor");
    effect.set({ selectable: false, evented: false, hasControls: false });
    (effect as JournalObject).journalLocked = true;
    effects.push(effect);
  };
  const edgeTone = preset === "aged" ? "rgba(93,62,37,.11)" : "rgba(86,72,61,.055)";
  lockEffect(new Rect({
    left: 0,
    top: 0,
    width: 24,
    height: PAGE_HEIGHT,
    fill: new Gradient({
      type: "linear",
      coords: { x1: 0, y1: 0, x2: 24, y2: 0 },
      colorStops: [{ offset: 0, color: edgeTone }, { offset: 0.68, color: "rgba(255,255,255,.015)" }, { offset: 1, color: "rgba(255,255,255,0)" }],
    }),
  }));
  lockEffect(new Rect({
    left: 0,
    top: PAGE_HEIGHT - 28,
    width: PAGE_WIDTH,
    height: 28,
    fill: new Gradient({
      type: "linear",
      coords: { x1: 0, y1: 0, x2: 0, y2: 28 },
      colorStops: [{ offset: 0, color: "rgba(255,255,255,0)" }, { offset: 0.7, color: "rgba(91,70,55,.025)" }, { offset: 1, color: edgeTone }],
    }),
  }));

  for (let index = 0; index < 3; index += 1) {
    const radius = 31 + seededUnit(`${seed}:stain:${index}:radius`) * 32;
    const stain = preset === "pastel" ? "rgba(194,144,128,.05)" : preset === "aged" ? "rgba(126,88,53,.075)" : "rgba(126,115,102,.04)";
    lockEffect(new Circle({
      left: 38 + seededUnit(`${seed}:stain:${index}:x`) * (PAGE_WIDTH - 140),
      top: 60 + seededUnit(`${seed}:stain:${index}:y`) * (PAGE_HEIGHT - 180),
      radius,
      scaleX: 1.2 + seededUnit(`${seed}:stain:${index}:stretch`) * 1.8,
      scaleY: 0.4 + seededUnit(`${seed}:stain:${index}:flat`) * 0.42,
      angle: handmadeOffset(seed, `stain:${index}:angle`, 18),
      fill: new Gradient({
        type: "radial",
        coords: { x1: radius, y1: radius, r1: 2, x2: radius, y2: radius, r2: radius },
        colorStops: [
          { offset: 0, color: stain },
          { offset: 0.72, color: stain },
          { offset: 1, color: "rgba(255,255,255,0)" },
        ],
      }),
      opacity: 0.66 + seededUnit(`${seed}:stain:${index}:opacity`) * 0.22,
    }));
  }

  lockEffect(new Group([
    new Polygon([
      { x: 0, y: 4 }, { x: 74, y: 0 }, { x: 77, y: 21 }, { x: 3, y: 24 },
    ], { fill: "rgba(239,226,207,.075)", stroke: "rgba(127,102,82,.045)", strokeWidth: 0.7 }),
    new Line([5, 21, 72, 18], { stroke: "rgba(255,255,255,.28)", strokeWidth: 1.1 }),
  ], {
    left: 89 + handmadeOffset(seed, "glue-left", 8),
    top: 292 + handmadeOffset(seed, "glue-top", 11),
    angle: -7 + handmadeOffset(seed, "glue-angle", 2),
    opacity: preset === "quiet" ? 0.54 : 0.7,
  }));

  const creaseY = 250 + seededUnit(`${seed}:soft-crease:y`) * 360;
  lockEffect(new Group([
    new Line([0, 0, 238, 0], { stroke: "rgba(87,70,57,.045)", strokeWidth: 1 }),
    new Line([0, 1.15, 238, 1.15], { stroke: "rgba(255,255,255,.3)", strokeWidth: 0.8 }),
  ], {
    left: 184 + handmadeOffset(seed, "soft-crease:left", 18),
    top: creaseY,
    angle: -4 + handmadeOffset(seed, "soft-crease:angle", 2.5),
    opacity: 0.62,
  }));

  for (let index = 0; index < 8; index += 1) {
    const atRight = index % 2 === 0;
    lockEffect(new Line([
      atRight ? PAGE_WIDTH - 2 : 1,
      70 + index * 84,
      atRight ? PAGE_WIDTH - 8 - seededUnit(`${seed}:wear:${index}`) * 9 : 8 + seededUnit(`${seed}:wear:${index}`) * 9,
      72 + index * 84 + handmadeOffset(seed, `wear:${index}:y`, 2),
    ], { stroke: preset === "aged" ? "rgba(91,62,40,.16)" : "rgba(102,88,75,.085)", strokeWidth: 0.7 }));
  }
  return effects;
}

function makePatternScrap(
  style: "stripe" | "gingham" | "dot",
  left: number,
  top: number,
  width: number,
  height: number,
  color: string,
  accent: string,
  angle = 0,
) {
  const pieces: FabricObject[] = [new Polygon([
    { x: 1, y: 6 }, { x: 10, y: 1 }, { x: width * 0.3, y: 3 }, { x: width * 0.56, y: 0 },
    { x: width - 12, y: 3 }, { x: width + 1, y: 9 }, { x: width - 2, y: height * 0.55 },
    { x: width, y: height - 7 }, { x: width - 12, y: height + 1 }, { x: width * 0.65, y: height - 2 },
    { x: width * 0.36, y: height + 1 }, { x: 7, y: height - 2 }, { x: 0, y: height - 11 },
  ], { left: 0, top: 0, fill: color })];
  if (style === "stripe") {
    for (let position = 0; position < width; position += 24) {
      pieces.push(new Rect({ left: position, top: 0, width: 11, height, fill: accent, opacity: 0.6 }));
    }
  } else if (style === "gingham") {
    for (let position = 0; position < width; position += 24) {
      pieces.push(new Rect({ left: position, top: 0, width: 9, height, fill: accent, opacity: 0.38 }));
    }
    for (let position = 0; position < height; position += 24) {
      pieces.push(new Rect({ left: 0, top: position, width, height: 9, fill: accent, opacity: 0.38 }));
    }
  } else {
    for (let row = 10; row < height; row += 24) {
      for (let column = 10; column < width; column += 24) {
        pieces.push(new Circle({ left: column, top: row, radius: 3.2, fill: accent, opacity: 0.7 }));
      }
    }
  }
  for (let index = 0; index < 9; index += 1) {
    const y = 8 + ((index * 19) % Math.max(12, height - 14));
    pieces.push(new Line([7 + (index % 3) * 5, y, width - 10 - (index % 4) * 7, y + (index % 2 ? 1 : -1)], {
      stroke: "rgba(255,255,255,.28)",
      strokeWidth: 0.55,
      opacity: 0.7,
    }));
  }
  return decorateObject(new Group(pieces, {
    left,
    top,
    angle,
    opacity: 0.84,
    shadow: physicalShadow("paper", `pattern-scrap:${style}:${left}:${top}`),
  }), "decor");
}

function makeDoodleArrow(left: number, top: number, angle = 0, color = "#5c5a57") {
  return decorateObject(new Group([
    new Line([0, 10, 48, 10], { stroke: color, strokeWidth: 1.2, strokeDashArray: [3, 3] }),
    new Line([39, 3, 48, 10], { stroke: color, strokeWidth: 1.2 }),
    new Line([39, 17, 48, 10], { stroke: color, strokeWidth: 1.2 }),
  ], { left, top, angle }), "decor");
}

function makePressedSprig(left: number, top: number, scale = 1, color = "#7e8063") {
  const parts: FabricObject[] = [
    new Line([26, 2, 18, 132], { stroke: color, strokeWidth: 1.7, opacity: 0.78 }),
    new Line([22, 41, 5, 25], { stroke: color, strokeWidth: 1.1, opacity: 0.72 }),
    new Line([21, 55, 40, 35], { stroke: color, strokeWidth: 1.1, opacity: 0.72 }),
    new Line([20, 75, 2, 60], { stroke: color, strokeWidth: 1.1, opacity: 0.72 }),
    new Line([19, 91, 39, 72], { stroke: color, strokeWidth: 1.1, opacity: 0.72 }),
    new Polygon([{ x: 0, y: 12 }, { x: 9, y: 0 }, { x: 17, y: 14 }, { x: 8, y: 20 }], { left: 0, top: 14, fill: color, opacity: 0.6 }),
    new Polygon([{ x: 0, y: 13 }, { x: 9, y: 0 }, { x: 18, y: 13 }, { x: 9, y: 20 }], { left: 32, top: 24, fill: color, opacity: 0.57, angle: 12 }),
    new Polygon([{ x: 0, y: 12 }, { x: 9, y: 0 }, { x: 17, y: 13 }, { x: 8, y: 20 }], { left: -2, top: 49, fill: color, opacity: 0.55, angle: -9 }),
    new Polygon([{ x: 0, y: 13 }, { x: 9, y: 0 }, { x: 18, y: 13 }, { x: 9, y: 21 }], { left: 31, top: 62, fill: color, opacity: 0.58, angle: 15 }),
    new Circle({ left: 19, top: -2, radius: 6, fill: "#b59a65", opacity: 0.58 }),
    new Circle({ left: 9, top: 2, radius: 4, fill: "#c5ad72", opacity: 0.52 }),
    new Circle({ left: 31, top: 6, radius: 4.5, fill: "#b69a63", opacity: 0.5 }),
  ];
  return decorateObject(new Group(parts, {
    left,
    top,
    scaleX: scale,
    scaleY: scale,
    angle: 6,
    shadow: new Shadow({ color: "rgba(67,48,34,.14)", blur: 2, offsetX: 1, offsetY: 2 }),
  }), "sticker");
}

async function templatePhoto() {
  try {
    const image = await FabricImage.fromURL("./sample-still-life.jpg");
    const width = image.width || 1;
    const height = image.height || 1;
    const scale = Math.min(244 / width, 320 / height);
    image.set({
      left: 58,
      top: 124,
      scaleX: scale,
      scaleY: scale,
      angle: -3,
      stroke: "#fffdf8",
      strokeWidth: 16 / scale,
      shadow: new Shadow({ color: "rgba(66,43,30,.2)", blur: 6, offsetX: 1, offsetY: 4 }),
    });
    return decorateObject(image, "photo");
  } catch {
    return decorateObject(new Group([
      new Rect({ left: 0, top: 0, width: 238, height: 310, fill: "#d9c8b6" }),
      new Textbox("把照片放在这里", { left: 24, top: 138, width: 190, textAlign: "center", fontFamily: "'LXGW WenKai', serif", fontSize: 18, fill: "#735f51" }),
    ], { left: 58, top: 124, angle: -3 }), "photo");
  }
}

async function buildPageTemplate(canvas: Canvas, templateId: TemplateId, date: string) {
  const template = PAGE_TEMPLATES.find((item) => item.id === templateId) ?? PAGE_TEMPLATES[0];
  await Promise.allSettled([
    document.fonts.load('300 16px "LXGW WenKai"', "今天慢慢收好"),
    document.fonts.load('400 16px "Ma Shan Zheng"', "今日的小小欢喜"),
  ]);
  await document.fonts.ready;
  canvas.clear();
  applyPaperStyle(canvas, template.paper);

  if (templateId === "slow") {
    const photo = await templatePhoto();
    canvas.add(
      photo,
      makeStyledTape("sunny", 105, 101),
      templateText("把日子\n慢慢收好", { left: 348, top: 116, width: 220, fontSize: 42, lineHeight: 1.2, fontWeight: 600, charSpacing: 35 }),
      templateText("SUNDAY, SLOWLY", { left: 352, top: 250, width: 190, fontFamily: TEMPLATE_SANS_FONT, fontSize: 9, fontWeight: 700, fill: "#b95d49", charSpacing: 220 }),
      makePaperSticker("memo").set({ left: 78, top: 532, angle: 1, scaleX: 2.05, scaleY: 1.35 }),
      ...templateHandwrittenLines("今天的小事\n01  遇见一束很好的光\n02  买到刚出炉的面包\n03  傍晚的风已经有秋意", { left: 116, top: 558, width: 360, fontSize: 17, lineHeight: 1.75, fill: "#665247", angle: 1 }, `slow:${date}:small-things`),
      templateText(date, { left: 398, top: 58, width: 155, fontFamily: TEMPLATE_SANS_FONT, fontSize: 10, fill: "#a95d4a", charSpacing: 80, textAlign: "right" }),
    );
  }

  if (templateId === "travel") {
    const travelPhoto = await templatePhotoFrame({ left: 65, top: 185, width: 234, height: 192, angle: -2.2, focusX: 0.72, focusY: 0.32, border: 8 });
    canvas.add(
      templateText("沿途收集", { left: 52, top: 54, width: 300, fontSize: 42, fontWeight: 600, fill: "#405b65" }),
      templateText("TRAVEL NOTES · 2026", { left: 55, top: 111, width: 260, fontFamily: TEMPLATE_SANS_FONT, fontSize: 9, fontWeight: 700, fill: "#6e8893", charSpacing: 180 }),
      decorateObject(new Line([54, 147, 566, 147], { stroke: "#9eb2b8", strokeWidth: 1, strokeDashArray: [2, 7] }), "decor"),
      makePhotoMat(56, 176, 253, 212, -2.2, "#f9fbf8"),
      travelPhoto,
      makeStyledTape("sky", 101, 168).set({ scaleX: 0.76, scaleY: 0.74, angle: 5 }),
      makePaperSticker("index").set({ left: 349, top: 187, angle: -1, scaleX: 1.36, scaleY: 1.36 }),
      makePaperSticker("ticket").set({ left: 381, top: 306, angle: 5 }),
      ...templateHandwrittenLines("下一站，也许是风知道的地方。\n车窗外的云很低，适合慢慢走。", { left: 84, top: 452, width: 448, fontSize: 22, lineHeight: 1.55, fill: "#516976", textAlign: "center", angle: -0.6 }, `travel:${date}:caption`),
      makePaperSticker("type").set({ left: 194, top: 620, angle: 1, scaleX: 1.15, scaleY: 1.15 }),
    );
  }

  if (templateId === "cafe") {
    const cafePhoto = await templatePhotoFrame({ left: 382, top: 468, width: 164, height: 155, angle: 2.1, focusX: 0.3, focusY: 0.78, border: 7 });
    canvas.add(
      templateText("街角咖啡店", { left: 50, top: 54, width: 380, fontSize: 39, fontWeight: 600 }),
      templateText("COFFEE / NOTE · 08.10", { left: 53, top: 111, width: 290, fontFamily: TEMPLATE_SANS_FONT, fontSize: 9, fontWeight: 700, fill: "#9c765f", charSpacing: 170 }),
      makePaperSticker("memo").set({ left: 58, top: 184, angle: -2, scaleX: 2.2, scaleY: 1.4 }),
      ...templateHandwrittenLines("今日菜单\n手冲 · 日晒埃塞俄比亚\n肉桂卷 · 刚刚出炉\n窗边座位 · 下午四点的光", { left: 104, top: 216, width: 390, fontSize: 19, lineHeight: 1.65, fill: "#6d5548", angle: -1.2 }, `cafe:${date}:menu`),
      makeStyledTape("peach", 220, 164),
      templateText("气味备忘", { left: 70, top: 455, width: 200, fontSize: 23, fontWeight: 600 }),
      ...templateHandwrittenLines("柑橘、蜂蜜、烤坚果，\n最后留下一点微苦。", { left: 70, top: 500, width: 280, fontSize: 20, lineHeight: 1.72, fill: "#6d5548" }, `cafe:${date}:scent`),
      makePhotoMat(374, 459, 181, 174, 2.1, "#fffaf0"),
      cafePhoto,
      makeStyledTape("ink", 404, 450).set({ scaleX: 0.64, scaleY: 0.62, angle: 4 }),
      makePaperSticker("stamp").set({ left: 309, top: 594, angle: 8, scaleX: 0.82, scaleY: 0.82 }),
      makePaperSticker("type").set({ left: 188, top: 665, angle: -1 }),
    );
  }

  if (templateId === "reading") {
    const readingPhoto = await templatePhotoFrame({ left: 386, top: 462, width: 166, height: 158, angle: 1.8, focusX: 0.28, focusY: 0.78, border: 7 });
    canvas.add(
      templateText("读到这里", { left: 54, top: 57, width: 300, fontSize: 42, fontWeight: 600 }),
      templateText("READING NOTE / 08", { left: 57, top: 114, width: 270, fontFamily: TEMPLATE_SANS_FONT, fontSize: 9, fontWeight: 700, fill: "#8a6c55", charSpacing: 190 }),
      decorateObject(new Rect({ left: 58, top: 178, width: 504, height: 204, fill: "rgba(255,253,247,.72)", stroke: "#d4c1a7", strokeWidth: 1, shadow: new Shadow({ color: "rgba(70,48,35,.1)", blur: 12, offsetY: 5 }) }), "decor"),
      templateText("“把读到的句子留下，\n也把当时的自己留下。”", { left: 98, top: 225, width: 420, fontFamily: TEMPLATE_HAND_FONT, fontSize: 27, lineHeight: 1.65, fill: "#604b3f", textAlign: "center" }),
      makeStyledTape("leaf", 238, 160),
      templateText("随手记", { left: 70, top: 442, width: 140, fontSize: 22, fontWeight: 600 }),
      ...templateHandwrittenLines("这一段让我想到：\n读到这里时，忽然想起……\n________________________", { left: 72, top: 490, width: 280, fontSize: 17, lineHeight: 1.8, fill: "#705d51" }, `reading:${date}:note`),
      makePhotoMat(378, 453, 184, 177, 1.8, "#fffaf0"),
      readingPhoto,
      makeStyledTape("ink", 414, 445).set({ scaleX: 0.62, scaleY: 0.6, angle: 3 }),
      makePaperSticker("type").set({ left: 103, top: 678, angle: -2, scaleX: 0.92, scaleY: 0.92 }),
    );
  }

  if (templateId === "week") {
    const weekPhoto = await templatePhotoFrame({ left: 409, top: 602, width: 132, height: 90, angle: 1.5, focusX: 0.73, focusY: 0.28, border: 5 });
    canvas.add(
      templateText("这一周", { left: 50, top: 52, width: 280, fontSize: 40, fontWeight: 600, fill: "#506a54" }),
      templateText("SEVEN SMALL MOMENTS", { left: 53, top: 108, width: 300, fontFamily: TEMPLATE_SANS_FONT, fontSize: 9, fontWeight: 700, fill: "#718675", charSpacing: 175 }),
    );
    const dayNames = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
    dayNames.forEach((day, index) => {
      const column = index % 2;
      const row = Math.floor(index / 2);
      const width = index === 6 ? 500 : 238;
      const left = index === 6 ? 60 : 60 + column * 262;
      const top = 166 + row * 142;
      canvas.add(
        decorateObject(new Rect({ left, top, width, height: 112, rx: 3, ry: 3, fill: index % 2 ? "rgba(255,253,247,.62)" : "rgba(220,230,216,.72)", stroke: "rgba(91,115,91,.22)", strokeWidth: 1 }), "decor"),
        templateText(day, { left: left + 18, top: top + 17, width: 55, fontFamily: TEMPLATE_SANS_FONT, fontSize: 10, fontWeight: 700, fill: "#657866", charSpacing: 120 }),
        templateText("写下一件小事…", { left: left + 18, top: top + 51, width: index === 6 ? 292 : width - 36, fontFamily: TEMPLATE_HAND_FONT, fontSize: 16, fill: "#879187" }),
      );
    });
    canvas.add(
      makePhotoMat(402, 596, 146, 103, 1.5, "#fffdf7"),
      weekPhoto,
      makeStyledTape("leaf", 431, 590).set({ scaleX: 0.52, scaleY: 0.5, angle: 4 }),
    );
  }

  if (templateId === "collage") {
    const frames = [
      { left: 64, top: 144, width: 210, height: 210, angle: -4, focusX: 0.72, focusY: 0.28 },
      { left: 339, top: 105, width: 198, height: 178, angle: 4, focusX: 0.22, focusY: 0.4 },
      { left: 302, top: 403, width: 238, height: 194, angle: -2, focusX: 0.3, focusY: 0.8 },
    ];
    const collagePhotos = await Promise.all(frames.map((frame) => templatePhotoFrame({ ...frame, border: 7 })));
    frames.forEach((frame) => canvas.add(makePhotoMat(frame.left - 8, frame.top - 8, frame.width + 17, frame.height + 18, frame.angle, "#fffdf8")));
    collagePhotos.forEach((photo) => canvas.add(photo));
    canvas.add(
      makeStyledTape("peach", 91, 111),
      makeStyledTape("leaf", 384, 73),
      makeStyledTape("sunny", 361, 365),
      ...templateHandwrittenLines("把喜欢的\n都贴在一起", { left: 68, top: 442, width: 190, fontSize: 29, lineHeight: 1.45, fill: "#7a5652", angle: 1.2 }, `collage:${date}:title`),
      makePaperSticker("torn").set({ left: 65, top: 665, angle: -3 }),
    );
  }

  if (templateId === "field") {
    const variationSeed = `${templateId}:${date}`;
    const photoPose = {
      left: 62 + handmadeOffset(variationSeed, "photo-left", 2.4),
      top: 184 + handmadeOffset(variationSeed, "photo-top", 2.1),
      angle: -2.4 + handmadeOffset(variationSeed, "photo-angle", 0.72),
    };
    const [fieldPhoto, fieldTicket, fieldReceipt] = await Promise.all([
      templatePhotoFrame({ ...photoPose, width: 258, height: 218, focusX: 0.56, focusY: 0.42, border: 8 }),
      templateScannedMaterial("ticket", 374 + handmadeOffset(variationSeed, "ticket-left", 2), 173 + handmadeOffset(variationSeed, "ticket-top", 1.7), 190, 92, 5 + handmadeOffset(variationSeed, "ticket-angle", 0.7), "sticker"),
      templateScannedMaterial("receipt", 393 + handmadeOffset(variationSeed, "receipt-left", 2.2), 274 + handmadeOffset(variationSeed, "receipt-top", 1.8), 94, 174, -3 + handmadeOffset(variationSeed, "receipt-angle", 0.7), "sticker"),
    ]);
    canvas.add(
      ...makePaperImperfections(variationSeed, "aged"),
      makePatternScrap("stripe", 41, 50, 538, 96, "#efe3c9", "#e1ceb0", -0.7 + handmadeOffset(variationSeed, "header-angle", 0.38)),
      templateText("FIELD NOTES", { left: 66, top: 72, width: 270, fontFamily: "Georgia, serif", fontSize: 28, fontWeight: 700, fill: "#5f432f", charSpacing: 88, angle: -0.5 }),
      templateText("LOCAL TRAIN · WINDOW SEAT · SMALL FINDS", { left: 70, top: 113, width: 430, fontFamily: TEMPLATE_SANS_FONT, fontSize: 7, fontWeight: 700, fill: "#8a674d", charSpacing: 125 }),
      templateText(date, { left: 436, top: 74, width: 116, fontFamily: TEMPLATE_SANS_FONT, fontSize: 9, fontWeight: 700, fill: "#7c5a40", textAlign: "right", charSpacing: 45 }),
      makePhotoMat(photoPose.left - 9, photoPose.top - 9, 278, 239, photoPose.angle, "#f7efd9"),
      fieldPhoto,
      makePhotoSurface(photoPose.left, photoPose.top, 258, 218, photoPose.angle, `${variationSeed}:photo-surface`, "warm"),
      makeStyledTape("ink", 109, 166).set({ scaleX: 0.74, scaleY: 0.72, angle: -5 + handmadeOffset(variationSeed, "photo-tape-angle", 0.9) }),
      fieldTicket,
      fieldReceipt,
      ...templateHandwrittenLines("07:35  从还没完全醒来的车站出发\n08:12  车窗外的稻田刚刚泛金\n09:05  把小票和一片叶子收进口袋", { left: 66, top: 444, width: 478, fontSize: 16, lineHeight: 1.72, fill: "#4e3b2d", angle: -0.5 }, `${variationSeed}:route-log`),
      decorateObject(new Line([78, 548, 522, 548], { stroke: "rgba(83,57,39,.38)", strokeWidth: 1, strokeDashArray: [2, 7], angle: handmadeOffset(variationSeed, "route-line", 0.35) }), "decor"),
      decorateObject(new Circle({ left: 91, top: 540, radius: 6, fill: "#8d5a3b", opacity: 0.78 }), "decor"),
      decorateObject(new Circle({ left: 295, top: 542, radius: 4.5, fill: "#8f8265", opacity: 0.8 }), "decor"),
      decorateObject(new Triangle({ left: 508, top: 538, width: 14, height: 14, fill: "#6f4d34", angle: 90 }), "decor"),
      templateText("STATION", { left: 74, top: 566, width: 76, fontFamily: "Georgia, serif", fontSize: 7, fontWeight: 700, fill: "#715039", charSpacing: 80 }),
      templateText("RIVER", { left: 274, top: 566, width: 70, fontFamily: "Georgia, serif", fontSize: 7, fontWeight: 700, fill: "#715039", charSpacing: 80, textAlign: "center" }),
      templateText("MARKET", { left: 476, top: 566, width: 72, fontFamily: "Georgia, serif", fontSize: 7, fontWeight: 700, fill: "#715039", charSpacing: 80, textAlign: "right" }),
      makePatternScrap("stripe", 52, 625, 430, 118, "#ead9bb", "#f3e8d2", 1.1 + handmadeOffset(variationSeed, "footer-scrap", 0.42)),
      ...templateHandwrittenLines("带回来的东西：一张旧车票、一小袋烘焙豆，\n还有河边那阵很轻的风。", { left: 77, top: 651, width: 378, fontSize: 16, lineHeight: 1.68, fill: "#513b2b", angle: 1 }, `${variationSeed}:keepsakes`),
      makePressedSprig(492 + handmadeOffset(variationSeed, "sprig-left", 2), 626 + handmadeOffset(variationSeed, "sprig-top", 2), 0.78, "#6f7557").set({ angle: 5 + handmadeOffset(variationSeed, "sprig-angle", 1.2) }),
      makePaperSticker("stamp").set({ left: 472, top: 682, angle: -8 + handmadeOffset(variationSeed, "stamp-angle", 0.9), scaleX: 0.84, scaleY: 0.84 }),
    );
  }

  if (templateId === "archive") {
    const variationSeed = `${templateId}:${date}`;
    const photoPose = {
      left: 352 + handmadeOffset(variationSeed, "photo-left", 2.4),
      top: 130 + handmadeOffset(variationSeed, "photo-top", 2.1),
      angle: 1.7 + handmadeOffset(variationSeed, "photo-angle", 0.66),
    };
    const [archivePhoto, archiveClipping] = await Promise.all([
      templatePhotoFrame({ ...photoPose, width: 188, height: 192, focusX: 0.38, focusY: 0.5, border: 7 }),
      templateScannedMaterial("oldBook", 65, 356, 488, 154, -0.8 + handmadeOffset(variationSeed, "excerpt-scrap", 0.44), "decor", 0.9),
    ]);
    canvas.add(
      ...makePaperImperfections(variationSeed, "aged"),
      decorateObject(new Rect({ left: 45, top: 42, width: 530, height: 734, fill: "rgba(255,250,235,.28)", stroke: "rgba(104,75,49,.18)", strokeWidth: 1 }), "decor"),
      templateText("THE QUIET MARGIN", { left: 64, top: 64, width: 360, fontFamily: "Georgia, serif", fontSize: 24, fontWeight: 700, fill: "#4d392a", charSpacing: 102 }),
      templateText("BOOK 142  /  PAGE 37", { left: 67, top: 103, width: 210, fontFamily: TEMPLATE_SANS_FONT, fontSize: 7, fontWeight: 700, fill: "#8b6c52", charSpacing: 120 }),
      templateText(date, { left: 430, top: 72, width: 116, fontFamily: "Georgia, serif", fontSize: 9, fill: "#81674f", textAlign: "right", charSpacing: 45 }),
      decorateObject(new Line([65, 124, 548, 124], { stroke: "rgba(92,67,46,.34)", strokeWidth: 1, strokeDashArray: [1, 5] }), "decor"),
      templateText("“有些日子并没有发生大事，\n只是光在书页上停得久了一点。”", { left: 72, top: 166, width: 235, fontFamily: "'Noto Serif SC Variable', 'Songti SC', serif", fontSize: 21, lineHeight: 1.62, fill: "#4e3b2e" }),
      templateText("— 摘自今天的页边", { left: 154, top: 266, width: 150, fontFamily: "'Noto Serif SC Variable', serif", fontSize: 9, fill: "#94745a", textAlign: "right" }),
      makePhotoMat(photoPose.left - 9, photoPose.top - 9, 206, 211, photoPose.angle, "#f4ead2"),
      archivePhoto,
      makePhotoSurface(photoPose.left, photoPose.top, 188, 192, photoPose.angle, `${variationSeed}:photo-surface`, "warm"),
      makeStyledTape("leaf", 389, 113).set({ scaleX: 0.74, scaleY: 0.72, angle: 4 + handmadeOffset(variationSeed, "photo-tape", 0.9) }),
      makePressedSprig(515 + handmadeOffset(variationSeed, "sprig-left", 1.8), 292 + handmadeOffset(variationSeed, "sprig-top", 2), 0.82, "#777253").set({ angle: 4 + handmadeOffset(variationSeed, "sprig-angle", 1.1) }),
      archiveClipping,
      templateText("FROM THE BOOK", { left: 84, top: 378, width: 168, fontFamily: "Georgia, serif", fontSize: 8, fontWeight: 700, fill: "#795b43", charSpacing: 150 }),
      templateText("窗外的树影落进来，和印在纸上的句子叠在一起。\n读到第三遍时，忽然想起去年同一季节的雨。", { left: 84, top: 410, width: 438, fontFamily: "'Noto Serif SC Variable', 'Songti SC', serif", fontSize: 15, lineHeight: 1.74, fill: "#4f3d30" }),
      makePaperSticker("type").set({ left: 78, top: 527, angle: -3 + handmadeOffset(variationSeed, "label-angle", 0.7), scaleX: 0.92, scaleY: 0.92 }),
      ...templateHandwrittenLines("页边记：想把这段留给疲惫的时候。\n下次重读，也许会有不一样的答案。", { left: 74, top: 604, width: 388, fontSize: 17, lineHeight: 1.72, fill: "#503d31", angle: -1.1 }, `${variationSeed}:margin-note`),
      makeDoodleArrow(438, 631, 6 + handmadeOffset(variationSeed, "arrow-angle", 0.8), "#7a5f49"),
      makePaperSticker("stamp").set({ left: 462, top: 585, angle: 7 + handmadeOffset(variationSeed, "stamp-angle", 0.9), scaleX: 0.92, scaleY: 0.92 }),
      decorateObject(new Line([66, 720, 548, 720], { stroke: "rgba(105,79,55,.28)", strokeWidth: 1 }), "decor"),
      templateText("pressed leaf / penciled note / a page worth returning to", { left: 69, top: 736, width: 470, fontFamily: "Georgia, serif", fontSize: 7, fontStyle: "italic", fill: "#8a7058", charSpacing: 48 }),
    );
  }

  if (templateId === "candy") {
    const variationSeed = `${templateId}:${date}`;
    const photoOnePose = {
      left: 75 + handmadeOffset(variationSeed, "photo-one-left", 2.6),
      top: 174 + handmadeOffset(variationSeed, "photo-one-top", 2.2),
      angle: -2.4 + handmadeOffset(variationSeed, "photo-one-angle", 0.72),
    };
    const photoTwoPose = {
      left: 357 + handmadeOffset(variationSeed, "photo-two-left", 2.8),
      top: 316 + handmadeOffset(variationSeed, "photo-two-top", 2.4),
      angle: 2.6 + handmadeOffset(variationSeed, "photo-two-angle", 0.74),
    };
    const photoThreePose = {
      left: 82 + handmadeOffset(variationSeed, "photo-three-left", 2.4),
      top: 620 + handmadeOffset(variationSeed, "photo-three-top", 2.2),
      angle: -1.7 + handmadeOffset(variationSeed, "photo-three-angle", 0.68),
    };
    const photoFourPose = {
      left: 385 + handmadeOffset(variationSeed, "photo-four-left", 2.5),
      top: 188 + handmadeOffset(variationSeed, "photo-four-top", 2.1),
      angle: 1.6 + handmadeOffset(variationSeed, "photo-four-angle", 0.65),
    };
    const [photoOne, photoTwo, photoThree, photoFour, candyGingham, candyBlueStripe, candyPeachTape, candySageTape] = await Promise.all([
      templatePhotoFrame({ ...photoOnePose, width: 188, height: 172, source: TEMPLATE_CONTACT_SHEET, cropRegion: CONTACT_SHEET_CROPS.flowers, focusX: 0.52, focusY: 0.48 }),
      templatePhotoFrame({ ...photoTwoPose, width: 178, height: 190, source: TEMPLATE_CONTACT_SHEET, cropRegion: CONTACT_SHEET_CROPS.camera, focusX: 0.5, focusY: 0.5 }),
      templatePhotoFrame({ ...photoThreePose, width: 155, height: 112, source: TEMPLATE_CONTACT_SHEET, cropRegion: CONTACT_SHEET_CROPS.cake, focusX: 0.5, focusY: 0.52, border: 6 }),
      templatePhotoFrame({ ...photoFourPose, width: 148, height: 105, source: TEMPLATE_CONTACT_SHEET, cropRegion: CONTACT_SHEET_CROPS.cat, focusX: 0.55, focusY: 0.55, border: 6 }),
      templateScannedMaterial("gingham", 42 + handmadeOffset(variationSeed, "scrap-one-left", 2), 112 + handmadeOffset(variationSeed, "scrap-one-top", 1.8), 246, 180, -1.4 + handmadeOffset(variationSeed, "scrap-one-angle", 0.55)),
      templateScannedMaterial("blueStripe", 329 + handmadeOffset(variationSeed, "scrap-two-left", 2), 66 + handmadeOffset(variationSeed, "scrap-two-top", 1.8), 221, 112, 1.7 + handmadeOffset(variationSeed, "scrap-two-angle", 0.55)),
      templateScannedMaterial("peachTape", 388 + handmadeOffset(variationSeed, "tape-two-left", 2), 294 + handmadeOffset(variationSeed, "tape-two-top", 1.5), 112, 29, -8 + handmadeOffset(variationSeed, "tape-two-angle", 1.1), "tape", 0.8),
      templateScannedMaterial("sageTape", 105 + handmadeOffset(variationSeed, "tape-one-left", 2), 158 + handmadeOffset(variationSeed, "tape-one-top", 1.5), 123, 31, 7 + handmadeOffset(variationSeed, "tape-one-angle", 1.1), "tape", 0.78),
    ]);
    canvas.add(
      makeAmbientPaperLight("pastel"),
      ...makePaperImperfections(variationSeed, "pastel"),
      candyGingham,
      candyBlueStripe,
      makePatternScrap("dot", 44 + handmadeOffset(variationSeed, "scrap-three-left", 2), 562 + handmadeOffset(variationSeed, "scrap-three-top", 1.8), 263, 169, "#f5d5dc", "#7aa8b6", -1.2 + handmadeOffset(variationSeed, "scrap-three-angle", 0.5)),
      makePatternScrap("stripe", 309 + handmadeOffset(variationSeed, "scrap-four-left", 2), 528 + handmadeOffset(variationSeed, "scrap-four-top", 1.8), 248, 149, "#fffdf7", "#eee6dc", 0.8 + handmadeOffset(variationSeed, "scrap-four-angle", 0.48)),
      makePhotoMat(photoOnePose.left - 8, photoOnePose.top - 8, 205, 190, photoOnePose.angle),
      makePhotoMat(photoTwoPose.left - 8, photoTwoPose.top - 8, 194, 207, photoTwoPose.angle),
      makePhotoMat(photoThreePose.left - 7, photoThreePose.top - 7, 169, 126, photoThreePose.angle),
      makePhotoMat(photoFourPose.left - 7, photoFourPose.top - 7, 162, 119, photoFourPose.angle),
      photoOne,
      photoTwo,
      photoThree,
      photoFour,
      makePhotoSurface(photoOnePose.left, photoOnePose.top, 188, 172, photoOnePose.angle, `${variationSeed}:photo-one-surface`, "warm"),
      makePhotoSurface(photoTwoPose.left, photoTwoPose.top, 178, 190, photoTwoPose.angle, `${variationSeed}:photo-two-surface`, "cool"),
      makePhotoSurface(photoThreePose.left, photoThreePose.top, 155, 112, photoThreePose.angle, `${variationSeed}:photo-three-surface`, "warm"),
      makePhotoSurface(photoFourPose.left, photoFourPose.top, 148, 105, photoFourPose.angle, `${variationSeed}:photo-four-surface`, "neutral"),
      candySageTape,
      candyPeachTape,
      makeStyledTape("gingham", 402 + handmadeOffset(variationSeed, "tape-three-left", 1.8), 178 + handmadeOffset(variationSeed, "tape-three-top", 1.4)).set({ scaleX: 0.58, scaleY: 0.58, angle: -4 + handmadeOffset(variationSeed, "tape-three-angle", 0.8) }),
      templateText("T I N Y   S C E N E S", { left: 54, top: 365, width: 286, fontFamily: "Georgia, serif", fontSize: 22, fontWeight: 700, fill: "#7896ad", charSpacing: 82, angle: -1.8 + handmadeOffset(variationSeed, "title-angle", 0.36) }),
      ...templateHandwrittenLines("06:42，阳光先落在花瓶上。\n相机里还剩下昨天的最后一张。", { left: 64, top: 412, width: 268, fontSize: 16, lineHeight: 1.72, fill: "#625b56", angle: 0.8 }, `${variationSeed}:morning-note`),
      ...templateHandwrittenLines("今天真实发生的小事\n01  在早市买了一小束洋甘菊\n02  把蓝格床单晒到有太阳味\n03  傍晚绕远路走回家", { left: 333, top: 548, width: 211, fontSize: 14, lineHeight: 1.63, fill: "#5c5753", angle: 0.8 }, `${variationSeed}:small-things`),
      templateText("ROOM\nNO. 06", { left: 507, top: 270, width: 62, fontFamily: TEMPLATE_SANS_FONT, fontSize: 8, fontWeight: 700, lineHeight: 1.7, fill: "#84596a", textAlign: "center", backgroundColor: "rgba(241,195,207,.82)", angle: -2 }),
      templateText("☆   ★   ☆", { left: 278, top: 247, width: 202, fontFamily: "Arial, sans-serif", fontSize: 24, fill: "#d8b95f", charSpacing: 78, angle: 2 }),
      templateText("the room smelled like sun-dried cotton", { left: 284, top: 716, width: 275, fontFamily: "Georgia, serif", fontSize: 8, fontStyle: "italic", fill: "#6d8b95", charSpacing: 45, textAlign: "right" }),
      templateText("morning / flowers / one last frame", { left: 71, top: 342, width: 215, fontFamily: "Georgia, serif", fontSize: 7, fill: "#9b727b", charSpacing: 55, angle: -2 }),
      templateText(date, { left: 362, top: 92, width: 158, fontFamily: TEMPLATE_SANS_FONT, fontSize: 10, fontWeight: 700, fill: "#688792", charSpacing: 55, textAlign: "center" }),
    );
  }

  if (templateId === "quiet") {
    const variationSeed = `${templateId}:${date}`;
    const mainPhotoPose = {
      left: 316 + handmadeOffset(variationSeed, "main-photo-left", 2.7),
      top: 348 + handmadeOffset(variationSeed, "main-photo-top", 2.3),
      angle: -1.2 + handmadeOffset(variationSeed, "main-photo-angle", 0.68),
    };
    const [mainPhoto, quietBlueStripe, quietReceipt, quietTape] = await Promise.all([
      templatePhotoFrame({ ...mainPhotoPose, width: 232, height: 212, source: TEMPLATE_CONTACT_SHEET, cropRegion: CONTACT_SHEET_CROPS.camera, focusX: 0.5, focusY: 0.5 }),
      templateScannedMaterial("blueStripe", 69 + handmadeOffset(variationSeed, "blue-scrap-left", 2.2), 434 + handmadeOffset(variationSeed, "blue-scrap-top", 1.8), 190, 80, -2 + handmadeOffset(variationSeed, "blue-scrap-angle", 0.5)),
      templateScannedMaterial("receipt", 250 + handmadeOffset(variationSeed, "receipt-left", 2), 326 + handmadeOffset(variationSeed, "receipt-top", 1.6), 82, 174, -4 + handmadeOffset(variationSeed, "receipt-angle", 0.75), "sticker"),
      templateScannedMaterial("peachTape", 386 + handmadeOffset(variationSeed, "tape-left", 2), 329 + handmadeOffset(variationSeed, "tape-top", 1.6), 112, 28, -3 + handmadeOffset(variationSeed, "tape-angle", 0.9), "tape", 0.78),
    ]);
    canvas.add(
      makeAmbientPaperLight("quiet"),
      ...makePaperImperfections(variationSeed, "quiet"),
      makePaperCrease(56, 334, 492, -1.5 + handmadeOffset(variationSeed, "crease-angle", 0.28)),
      templateText("ON A QUIET AFTERNOON.", { left: 48, top: 72, width: 250, fontFamily: "Georgia, serif", fontSize: 15, lineHeight: 1.55, fontWeight: 700, fill: "#4d5154", charSpacing: 45 }),
      templateText("“", { left: 314, top: 54, width: 58, fontFamily: "Georgia, serif", fontSize: 64, fontWeight: 700, fill: "#15191b" }),
      decorateObject(new Rect({ left: 366, top: 91, width: 86, height: 5, fill: "#d8e6eb", angle: -2 }), "decor"),
      templateText("March", { left: 371, top: 75, width: 62, fontFamily: TEMPLATE_SANS_FONT, fontSize: 11, fontWeight: 700, fill: "#303436" }),
      templateText("18 ·", { left: 448, top: 54, width: 116, fontFamily: "'Ma Shan Zheng', 'Kaiti SC', cursive", fontSize: 36, fill: "#9a9793", opacity: 0.88, angle: 1 + handmadeOffset(variationSeed, "date-angle", 0.45) }),
      templateText(date, { left: 372, top: 126, width: 178, fontFamily: TEMPLATE_SANS_FONT, fontSize: 8, fill: "#8c8883", charSpacing: 80 }),
      ...templateHandwrittenLines("下午四点四十七分，光沿着窗框\n慢慢挪到桌面。买来的花已经\n有一点低头，但还是很好看。", { left: 334, top: 174, width: 224, fontSize: 15, lineHeight: 1.72, fill: "#4f4d4a", angle: -0.8 }, `${variationSeed}:afternoon-note`),
      quietBlueStripe,
      templateText("The light stayed\nfor five minutes.", { left: 82, top: 450, width: 164, fontFamily: "Georgia, serif", fontSize: 13, lineHeight: 1.5, fill: "#606567", angle: -2 }),
      makeDoodleArrow(220, 520, -12, "#d48c9f"),
      ...templateHandwrittenLines("回家前绕去面包店，最后一个肉桂卷\n还是温的。袋子上沾了一点糖霜。", { left: 64, top: 557, width: 218, fontSize: 15, lineHeight: 1.7, fill: "#595754", angle: -1.6 }, `${variationSeed}:bakery-note`),
      makePhotoMat(mainPhotoPose.left - 9, mainPhotoPose.top - 10, 250, 230, mainPhotoPose.angle),
      mainPhoto,
      makePhotoSurface(mainPhotoPose.left, mainPhotoPose.top, 232, 212, mainPhotoPose.angle, `${variationSeed}:photo-surface`, "cool"),
      quietReceipt,
      makePressedSprig(526 + handmadeOffset(variationSeed, "sprig-left", 2), 334 + handmadeOffset(variationSeed, "sprig-top", 1.8), 0.82, "#788067").set({ angle: handmadeOffset(variationSeed, "sprig-angle", 1.2) }),
      quietTape,
      templateText("window light / 16:47", { left: 395, top: 574, width: 146, fontFamily: "Georgia, serif", fontSize: 9, fontStyle: "italic", fill: "#78736e", angle: 1.5, textAlign: "right" }),
      makeDoodleArrow(487, 603, 108, "#66635f"),
      templateText("01  /  keep the ordinary", { left: 62, top: 714, width: 180, fontFamily: "Georgia, serif", fontSize: 8, fontWeight: 700, fill: "#9d9790", charSpacing: 65 }),
      decorateObject(new Line([101, 721, 555, 721], { stroke: "#d8d2ca", strokeWidth: 1, strokeDashArray: [2, 6] }), "decor"),
    );
  }

  if (templateId === "picnic") {
    const variationSeed = `${templateId}:${date}`;
    const mainPhotoPose = { left: 62, top: 188, angle: -2.2 + handmadeOffset(variationSeed, "main-angle", 0.7) };
    const cakePhotoPose = { left: 365, top: 315, angle: 2.6 + handmadeOffset(variationSeed, "cake-angle", 0.8) };
    const [mainPhoto, cakePhoto, ginghamWashi, coralWashi, blueWashi, matchaSticker, cherrySticker, bowSticker, starsSticker] = await Promise.all([
      templatePhotoFrame({ ...mainPhotoPose, width: 226, height: 198, source: TEMPLATE_CONTACT_SHEET, cropRegion: CONTACT_SHEET_CROPS.flowers, focusX: 0.52, focusY: 0.48, border: 7 }),
      templatePhotoFrame({ ...cakePhotoPose, width: 168, height: 146, source: TEMPLATE_CONTACT_SHEET, cropRegion: CONTACT_SHEET_CROPS.cake, focusX: 0.5, focusY: 0.52, border: 6 }),
      templateCraftMaterial("blush-gingham-washi", 31, 135, 292, 164, -1.4, "decor"),
      templateCraftMaterial("coral-dot-washi", 330, 116, 236, 116, 3.5, "tape"),
      templateCraftMaterial("blue-stripe-washi", 46, 493, 235, 111, -3.2, "tape"),
      templateLifestyleSticker("iced-matcha", 430, 137, 116, -1),
      templateLifestyleSticker("cherry-lemon", 69, 382, 122, -8),
      templateLifestyleSticker("gingham-bow", 250, 414, 104, 6),
      templateLifestyleSticker("sparkle-stars", 271, 67, 96, 4),
    ]);
    canvas.add(
      makeAmbientPaperLight("pastel"),
      ...makePaperImperfections(variationSeed, "pastel"),
      ginghamWashi,
      coralWashi,
      blueWashi,
      makePhotoMat(mainPhotoPose.left - 8, mainPhotoPose.top - 8, 243, 215, mainPhotoPose.angle),
      mainPhoto,
      makePhotoSurface(mainPhotoPose.left, mainPhotoPose.top, 226, 198, mainPhotoPose.angle, `${variationSeed}:main-surface`, "warm"),
      makePhotoMat(cakePhotoPose.left - 7, cakePhotoPose.top - 7, 183, 161, cakePhotoPose.angle),
      cakePhoto,
      makePhotoSurface(cakePhotoPose.left, cakePhotoPose.top, 168, 146, cakePhotoPose.angle, `${variationSeed}:cake-surface`, "warm"),
      templateText("彩波点点", { left: 48, top: 54, width: 230, fontSize: 40, fontWeight: 600, fill: "#d76562", angle: -1 }),
      templateText("PICNIC DOTS / LITTLE TREASURES", { left: 53, top: 108, width: 318, fontFamily: TEMPLATE_SANS_FONT, fontSize: 8, fontWeight: 700, fill: "#71969a", charSpacing: 125 }),
      starsSticker,
      matchaSticker,
      cherrySticker,
      bowSticker,
      templateText("SUN-KISSED", { left: 353, top: 270, width: 178, fontFamily: "Georgia, serif", fontSize: 13, fontWeight: 700, fill: "#597c7d", charSpacing: 95, angle: 2 }),
      ...templateHandwrittenLines("把喜欢的颜色铺开，\n草莓、冰饮和晒过太阳的花，\n拼成今天软软的一页。", { left: 72, top: 525, width: 208, fontSize: 16, lineHeight: 1.7, fill: "#625a52", angle: -2 }, `${variationSeed}:picnic-note`),
      makePaperSticker("memo").set({ left: 305, top: 535, angle: 1.2, scaleX: 1.12, scaleY: 1.14 }),
      ...templateHandwrittenLines("TODAY'S LIST\n01  带一块小蛋糕\n02  记住云的形状\n03  傍晚再慢慢回家", { left: 338, top: 570, width: 215, fontSize: 13, lineHeight: 1.63, fill: "#67594f", angle: 1.2 }, `${variationSeed}:picnic-list`),
      templateText(date, { left: 405, top: 735, width: 150, fontFamily: TEMPLATE_SANS_FONT, fontSize: 8, fill: "#8d7d70", charSpacing: 65, textAlign: "right" }),
    );
  }

  if (templateId === "pet-summer") {
    const variationSeed = `${templateId}:${date}`;
    const catPhotoPose = { left: 54, top: 172, angle: -1.5 + handmadeOffset(variationSeed, "cat-angle", 0.6) };
    const [catPhoto, petFrame, floralFilm, sageLabel, mintWashi, catSticker, puppySticker, pearSticker, tvSticker] = await Promise.all([
      templatePhotoFrame({ ...catPhotoPose, width: 236, height: 224, source: TEMPLATE_CONTACT_SHEET, cropRegion: CONTACT_SHEET_CROPS.cat, focusX: 0.55, focusY: 0.55, border: 7 }),
      templateCraftMaterial("rainbow-frame-pet", 306, 99, 268, 166, 2.4, "decor"),
      templateCraftMaterial("floral-film", 273, 405, 292, 168, -1.3, "decor"),
      templateCraftMaterial("sage-pulp-label", 45, 485, 255, 157, -2.5, "decor"),
      templateCraftMaterial("mint-dot-washi", 61, 146, 220, 108, -5, "tape"),
      templateLifestyleSticker("fluffy-cat", 390, 130, 150, 3),
      templateLifestyleSticker("cream-puppy", 431, 586, 122, -3),
      templateLifestyleSticker("green-pear", 303, 594, 106, 6),
      templateLifestyleSticker("retro-tv", 69, 642, 103, -4),
    ]);
    canvas.add(
      makeAmbientPaperLight("quiet"),
      ...makePaperImperfections(variationSeed, "pastel"),
      makePaperCrease(44, 451, 525, -1),
      mintWashi,
      makePhotoMat(catPhotoPose.left - 9, catPhotoPose.top - 9, 254, 242, catPhotoPose.angle),
      catPhoto,
      makePhotoSurface(catPhotoPose.left, catPhotoPose.top, 236, 224, catPhotoPose.angle, `${variationSeed}:cat-surface`, "cool"),
      petFrame,
      templateText("HEATWAVE", { left: 331, top: 126, width: 226, fontFamily: "Arial, sans-serif", fontSize: 25, fontWeight: 800, fill: "#637fa8", stroke: "#fffdf7", strokeWidth: 3, paintFirst: "stroke", charSpacing: 40, angle: 1 }),
      templateText("夏日猫咪观察簿", { left: 331, top: 286, width: 226, fontSize: 25, fontWeight: 600, fill: "#4d685e", angle: 1.2 }),
      ...templateHandwrittenLines("午后的光落在胡须上，\n它眯起眼睛，像是知道\n夏天应该慢一点。", { left: 335, top: 333, width: 205, fontSize: 15, lineHeight: 1.67, fill: "#56645e", angle: 1.2 }, `${variationSeed}:cat-note`),
      catSticker,
      floralFilm,
      sageLabel,
      templateText("SUMMER FILE / 02", { left: 72, top: 509, width: 190, fontFamily: "Georgia, serif", fontSize: 10, fontWeight: 700, fill: "#66775c", charSpacing: 120, angle: -2.5 }),
      ...templateHandwrittenLines("今日观察\n耳朵被风吹动了三次\n喝水之后睡在窗边\n晚饭前追了一小会儿光", { left: 73, top: 545, width: 194, fontSize: 14, lineHeight: 1.62, fill: "#566050", angle: -2.5 }, `${variationSeed}:pet-observe`),
      tvSticker,
      pearSticker,
      puppySticker,
      makeStyledTape("coral-dot", 209, 700).set({ scaleX: 0.8, scaleY: 0.8, angle: -2 }),
      templateText(date, { left: 402, top: 749, width: 154, fontFamily: TEMPLATE_SANS_FONT, fontSize: 8, fill: "#718078", charSpacing: 58, textAlign: "right" }),
    );
  }

  canvas.getObjects().forEach(refreshTemplateTextMetrics);
  canvas.discardActiveObject();
  canvas.requestRenderAll();
  return template;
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
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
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

function rgbToHex(red: number, green: number, blue: number) {
  return `#${[red, green, blue].map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`;
}

async function analyzeJournalPhoto(photo: MaterialAsset): Promise<JournalPhotoProfile> {
  const image = await loadHtmlImage(photo.dataUrl);
  const width = Math.max(1, image.naturalWidth);
  const height = Math.max(1, image.naturalHeight);
  const sample = document.createElement("canvas");
  const sampleWidth = width >= height ? 72 : Math.max(36, Math.round(72 * width / height));
  const sampleHeight = height > width ? 72 : Math.max(36, Math.round(72 * height / width));
  sample.width = sampleWidth;
  sample.height = sampleHeight;
  const context = sample.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("photo analysis unavailable");
  context.drawImage(image, 0, 0, sampleWidth, sampleHeight);
  const pixels = context.getImageData(0, 0, sampleWidth, sampleHeight).data;
  let brightnessSum = 0;
  let brightnessSquared = 0;
  let saturationSum = 0;
  let warmthSum = 0;
  let weightedX = 0;
  let weightedY = 0;
  let saliencySum = 0;
  let redSum = 0;
  let greenSum = 0;
  let blueSum = 0;
  let edgeEnergy = 0;
  let centerEnergy = 0;
  const pixelCount = sampleWidth * sampleHeight;
  for (let y = 0; y < sampleHeight; y += 1) {
    for (let x = 0; x < sampleWidth; x += 1) {
      const offset = (y * sampleWidth + x) * 4;
      const red = pixels[offset];
      const green = pixels[offset + 1];
      const blue = pixels[offset + 2];
      const bright = (red * 0.2126 + green * 0.7152 + blue * 0.0722) / 255;
      const max = Math.max(red, green, blue);
      const min = Math.min(red, green, blue);
      const saturation = max === 0 ? 0 : (max - min) / max;
      const contrastEnergy = Math.abs(bright - 0.53) + saturation * 0.58;
      const centerPrior = Math.max(0.28, 1 - Math.hypot((x / sampleWidth - 0.5) * 1.15, (y / sampleHeight - 0.5) * 1.05));
      const saliency = contrastEnergy * (0.56 + centerPrior * 0.44);
      brightnessSum += bright;
      brightnessSquared += bright * bright;
      saturationSum += saturation;
      warmthSum += (red - blue) / 255;
      redSum += red;
      greenSum += green;
      blueSum += blue;
      saliencySum += saliency;
      weightedX += (x + 0.5) / sampleWidth * saliency;
      weightedY += (y + 0.5) / sampleHeight * saliency;
      const edge = x < sampleWidth * 0.12 || x > sampleWidth * 0.88 || y < sampleHeight * 0.12 || y > sampleHeight * 0.88;
      if (edge) edgeEnergy += saliency;
      else centerEnergy += saliency;
    }
  }
  const brightness = brightnessSum / pixelCount;
  const saturation = saturationSum / pixelCount;
  const contrast = Math.sqrt(Math.max(0, brightnessSquared / pixelCount - brightness * brightness));
  const aspect = width / height;
  const focusX = saliencySum ? weightedX / saliencySum : 0.5;
  const focusY = saliencySum ? weightedY / saliencySum : 0.5;
  const centeredness = Math.max(0, 1 - Math.hypot(focusX - 0.5, focusY - 0.5) * 1.8);
  const edgeRatio = edgeEnergy / Math.max(0.001, edgeEnergy + centerEnergy);
  const edgeTouches = edgeRatio > 0.42 ? 2 : edgeRatio > 0.31 ? 1 : 0;
  const subjectArea = Math.max(0.12, Math.min(0.86, 0.26 + saturation * 0.35 + contrast * 1.65));
  const shapeBonus = aspect > 0.52 && aspect < 1.5 ? 0.12 : 0;
  const cutoutScore = Math.max(0, Math.min(1,
    0.26 + centeredness * 0.28 + saturation * 0.18 + contrast * 0.9 + shapeBonus - edgeTouches * 0.14,
  ));
  const average = [redSum / pixelCount, greenSum / pixelCount, blueSum / pixelCount] as const;
  const light = average.map((value) => Math.min(255, value * 1.08 + 13)) as unknown as [number, number, number];
  return {
    id: photo.id,
    name: photo.name,
    width,
    height,
    aspect,
    orientation: aspect > 1.12 ? "landscape" : aspect < 0.88 ? "portrait" : "square",
    brightness,
    saturation,
    contrast,
    warmth: warmthSum / pixelCount,
    palette: [rgbToHex(...average), rgbToHex(...light)],
    focus: { x: focusX, y: focusY, confidence: Math.max(0.28, Math.min(0.92, contrast * 3 + saturation * 0.42)) },
    subjectArea,
    edgeTouches,
    cutoutScore,
  };
}

async function analyzeJournalPhotos(photos: MaterialAsset[]) {
  return Promise.all(photos.map(analyzeJournalPhoto));
}

async function compressPhotoForVision(photo: MaterialAsset) {
  const image = await loadHtmlImage(photo.dataUrl);
  const maxEdge = 768;
  const longestEdge = Math.max(image.naturalWidth, image.naturalHeight, 1);
  const scale = Math.min(1, maxEdge / longestEdge);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("vision canvas unavailable");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { id: photo.id, imageDataUrl: canvas.toDataURL("image/jpeg", 0.78) };
}

async function requestPhotoVision(photos: MaterialAsset[]) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 40_000);
  try {
    const compressedPhotos = await Promise.all(photos.map(compressPhotoForVision));
    const desktopModels = window.shiyueDesktop?.models;
    if (desktopModels) {
      const result = await desktopModels.vision({ photos: compressedPhotos });
      if (!result.ok) {
        return {
          analyses: [] as PhotoVisionAnalysis[],
          source: "local" as const,
          reason: result.code === "NOT_CONFIGURED" ? "not-configured" as const : "unavailable" as const,
          message: result.message,
        };
      }
      const analyses = normalizePhotoVisionResponse(
        { photos: result.analyses },
        photos.map((photo) => photo.id),
      );
      return analyses.length
        ? { analyses, source: "qwen" as const }
        : { analyses: [], source: "local" as const, reason: "unavailable" as const };
    }
    const response = await fetch("/api/photo-vision", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ photos: compressedPhotos }),
      signal: controller.signal,
    });
    if (!response.ok) {
      return {
        analyses: [] as PhotoVisionAnalysis[],
        source: "local" as const,
        reason: response.status === 503 ? "not-configured" as const : "unavailable" as const,
      };
    }
    const payload = await response.json() as { analyses?: unknown };
    const analyses = normalizePhotoVisionResponse(
      { photos: payload.analyses },
      photos.map((photo) => photo.id),
    );
    return analyses.length
      ? { analyses, source: "qwen" as const }
      : { analyses: [], source: "local" as const, reason: "unavailable" as const };
  } catch {
    return { analyses: [] as PhotoVisionAnalysis[], source: "local" as const, reason: "unavailable" as const };
  } finally {
    window.clearTimeout(timeout);
  }
}

function mergeVisionAnalysis(profiles: JournalPhotoProfile[], analyses: PhotoVisionAnalysis[]) {
  const analysisById = new Map(analyses.map((analysis) => [analysis.id, analysis]));
  return profiles.map((profile) => {
    const semantic = analysisById.get(profile.id);
    if (!semantic) return profile;
    const semanticFocusConfidence = semantic.confidence * semantic.cropFocus.confidence;
    const semanticWeight = Math.max(0.12, Math.min(0.82, semanticFocusConfidence));
    const boxArea = semantic.primarySubjectBox
      ? semantic.primarySubjectBox.width * semantic.primarySubjectBox.height
      : profile.subjectArea;
    const stickerScore = semantic.stickerSubjects[0]?.score ?? 0;
    return {
      ...profile,
      focus: {
        x: profile.focus.x * (1 - semanticWeight) + semantic.cropFocus.x * semanticWeight,
        y: profile.focus.y * (1 - semanticWeight) + semantic.cropFocus.y * semanticWeight,
        confidence: Math.max(profile.focus.confidence, semanticFocusConfidence),
      },
      subjectArea: Math.max(0.08, Math.min(0.92, profile.subjectArea * 0.35 + boxArea * 0.65)),
      cutoutScore: Math.max(profile.cutoutScore, stickerScore * semantic.confidence),
      semantic,
    };
  });
}

async function renderCameraCapture(canvas: Canvas, multiplier: number) {
  const source = await loadHtmlImage(canvas.toDataURL({ format: "png", multiplier }));
  const unit = multiplier;
  const marginX = Math.round(76 * unit);
  const marginTop = Math.round(54 * unit);
  const marginBottom = Math.round(62 * unit);
  const output = document.createElement("canvas");
  output.width = source.naturalWidth + marginX * 2;
  output.height = source.naturalHeight + marginTop + marginBottom;
  const context = output.getContext("2d");
  if (!context) throw new Error("camera canvas unavailable");

  const desk = context.createLinearGradient(0, 0, output.width, output.height);
  desk.addColorStop(0, "#b39a7f");
  desk.addColorStop(0.46, "#9c836a");
  desk.addColorStop(1, "#806a57");
  context.fillStyle = desk;
  context.fillRect(0, 0, output.width, output.height);

  const deskLight = context.createRadialGradient(
    output.width * 0.22,
    output.height * 0.1,
    0,
    output.width * 0.22,
    output.height * 0.1,
    output.width * 0.92,
  );
  deskLight.addColorStop(0, "rgba(255,239,205,.34)");
  deskLight.addColorStop(0.48, "rgba(255,231,195,.08)");
  deskLight.addColorStop(1, "rgba(43,31,23,.18)");
  context.fillStyle = deskLight;
  context.fillRect(0, 0, output.width, output.height);

  for (let index = 0; index < 4600; index += 1) {
    const x = seededUnit(`camera-desk:${index}:x`) * output.width;
    const y = seededUnit(`camera-desk:${index}:y`) * output.height;
    const alpha = 0.012 + seededUnit(`camera-desk:${index}:alpha`) * 0.026;
    context.fillStyle = index % 4 === 0 ? `rgba(255,244,224,${alpha})` : `rgba(50,37,28,${alpha})`;
    context.fillRect(x, y, 0.45 + seededUnit(`camera-desk:${index}:size`) * 1.35 * unit, 0.45 * unit);
  }

  const topLeft = { x: marginX * 1.13, y: marginTop * 0.96 };
  const topRight = { x: output.width - marginX * 1.04, y: marginTop * 0.72 };
  const bottomLeft = { x: marginX * 0.76, y: output.height - marginBottom * 0.84 };
  const bottomRight = { x: output.width - marginX * 0.72, y: output.height - marginBottom * 0.95 };

  context.save();
  context.beginPath();
  context.moveTo(topLeft.x, topLeft.y);
  context.lineTo(topRight.x, topRight.y);
  context.lineTo(bottomRight.x, bottomRight.y);
  context.lineTo(bottomLeft.x, bottomLeft.y);
  context.closePath();
  context.shadowColor = "rgba(34,24,18,.42)";
  context.shadowBlur = 19 * unit;
  context.shadowOffsetX = 5 * unit;
  context.shadowOffsetY = 11 * unit;
  context.fillStyle = "rgba(246,238,224,.98)";
  context.fill();
  context.restore();

  const pageLayer = document.createElement("canvas");
  pageLayer.width = output.width;
  pageLayer.height = output.height;
  const pageContext = pageLayer.getContext("2d");
  if (!pageContext) throw new Error("camera page layer unavailable");
  const stripHeight = Math.max(2, Math.round(unit * 0.8));
  for (let sourceY = 0; sourceY < source.naturalHeight; sourceY += stripHeight) {
    const progress = sourceY / source.naturalHeight;
    const left = topLeft.x + (bottomLeft.x - topLeft.x) * progress + Math.sin(progress * Math.PI) * 1.6 * unit;
    const right = topRight.x + (bottomRight.x - topRight.x) * progress - Math.sin(progress * Math.PI) * 1.25 * unit;
    const centerY = (topLeft.y + topRight.y) / 2 + ((bottomLeft.y + bottomRight.y) / 2 - (topLeft.y + topRight.y) / 2) * progress;
    const bend = Math.sin(progress * Math.PI * 1.12) * 0.85 * unit;
    const targetHeight = stripHeight * ((bottomLeft.y - topLeft.y + bottomRight.y - topRight.y) / 2 / source.naturalHeight) + 0.65;
    pageContext.drawImage(source, 0, sourceY, source.naturalWidth, Math.min(stripHeight, source.naturalHeight - sourceY), left, centerY + bend, right - left, targetHeight);
  }
  context.save();
  context.filter = `blur(${0.17 * unit}px)`;
  context.drawImage(pageLayer, 0, 0);
  context.restore();

  const environmentLight = context.createLinearGradient(0, 0, output.width, output.height);
  environmentLight.addColorStop(0, "rgba(255,246,222,.12)");
  environmentLight.addColorStop(0.52, "rgba(255,255,255,0)");
  environmentLight.addColorStop(1, "rgba(53,39,30,.07)");
  context.fillStyle = environmentLight;
  context.fillRect(0, 0, output.width, output.height);

  const vignette = context.createRadialGradient(
    output.width * 0.48,
    output.height * 0.45,
    output.width * 0.12,
    output.width * 0.48,
    output.height * 0.45,
    output.width * 0.78,
  );
  vignette.addColorStop(0, "rgba(0,0,0,0)");
  vignette.addColorStop(0.76, "rgba(0,0,0,.018)");
  vignette.addColorStop(1, "rgba(28,19,14,.17)");
  context.fillStyle = vignette;
  context.fillRect(0, 0, output.width, output.height);

  for (let index = 0; index < 7200; index += 1) {
    const alpha = 0.012 + seededUnit(`camera-noise:${index}:alpha`) * 0.032;
    context.fillStyle = index % 3 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(29,22,18,${alpha})`;
    context.fillRect(
      seededUnit(`camera-noise:${index}:x`) * output.width,
      seededUnit(`camera-noise:${index}:y`) * output.height,
      0.35 + seededUnit(`camera-noise:${index}:size`) * unit,
      0.35 + seededUnit(`camera-noise:${index}:size-y`) * unit,
    );
  }
  return output.toDataURL("image/png");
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
  const labels = { text: "文字", photo: "照片", sticker: "贴纸", tape: "纸胶带", decor: "装饰组合" };
  return object.journalKind ? labels[object.journalKind] : "画布元素";
}

export default function JournalStudio({ initialUser }: JournalStudioProps) {
  const storageScope = initialUser ? `user:${initialUser.id}` : "guest";
  const allowLegacyStorage = Boolean(desktopStorage()) || Boolean(initialUser) || (typeof window !== "undefined" && window.location.hostname === "localhost");
  const canvasElementRef = useRef<HTMLCanvasElement | null>(null);
  const fabricCanvasRef = useRef<Canvas | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const autoJournalInputRef = useRef<HTMLInputElement | null>(null);
  const fontInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const pagesRef = useRef<JournalPage[]>(INITIAL_PAGES);
  const booksRef = useRef<JournalBook[]>([INITIAL_BOOK]);
  const materialsRef = useRef<MaterialAsset[]>([]);
  const fontsRef = useRef<SavedFont[]>([]);
  const activeIdRef = useRef(INITIAL_PAGES[0].id);
  const activeBookIdRef = useRef(INITIAL_BOOK.id);
  const paperStyleRef = useRef<string>(PAPER_STYLES[0].id);
  const saveTimerRef = useRef<number | null>(null);
  const historyTimerRef = useRef<number | null>(null);
  const spreadHistoryRef = useRef(new WeakMap<CanvasJSON, JournalPage>());
  const undoStackRef = useRef<CanvasJSON[]>([]);
  const redoStackRef = useRef<CanvasJSON[]>([]);
  const historyApplyingRef = useRef(false);
  const loadingRef = useRef(false);
  const replacingPhotoRef = useRef<FabricImage | null>(null);
  const pinchZoomRef = useRef<{ distance: number; zoom: number } | null>(null);
  const lastSerializedRef = useRef("");
  const [generationMessage, setGenerationMessage] = useState("");
  const autoJournalProfilesRef = useRef<JournalPhotoProfile[]>([]);
  const autoJournalPreviousRef = useRef<{ canvas: CanvasJSON; paper: string } | null>(null);
  const [readFailure, setReadFailure] = useState(false);
  const [trash, setTrash] = useState<DeletedItem[]>([]);
  const restoringRef = useRef(false);
  const localReadyRef = useRef(false);
  const cloudUploadTimerRef = useRef<number | null>(null);
  const cloudRevisionRef = useRef(0);
  const cloudUploadingRef = useRef(false);
  const cloudUploadQueuedRef = useRef(false);
  const cloudConflictRef = useRef(false);
  const cloudPushRef = useRef<(force?: boolean) => Promise<void>>(async () => undefined);
  const cloudRestoreRef = useRef<() => Promise<void>>(async () => undefined);

  const [pages, setPages] = useState<JournalPage[]>(INITIAL_PAGES);
  const [books, setBooks] = useState<JournalBook[]>([INITIAL_BOOK]);
  const [activePageId, setActivePageId] = useState(INITIAL_PAGES[0].id);
  const [activeBookId, setActiveBookId] = useState(INITIAL_BOOK.id);
  const [saveState, setSaveState] = useState("准备画布…");
  const [tool, setTool] = useState("select");
  const [panelTab, setPanelTab] = useState<"stickers" | "templates" | "style">("stickers");
  const [selectedLabel, setSelectedLabel] = useState("未选择元素");
  const [selectedKind, setSelectedKind] = useState<JournalObject["journalKind"]>();
  const [selectedLocked, setSelectedLocked] = useState(false);
  const [selectedColor, setSelectedColor] = useState(TEXT_COLORS[0]);
  const [selectedOpacity, setSelectedOpacity] = useState(100);
  const [selectedAngle, setSelectedAngle] = useState(0);
  const [selectedFontFamily, setSelectedFontFamily] = useState(FONT_OPTIONS[0].family);
  const [selectedFontSize, setSelectedFontSize] = useState(30);
  const [selectedPaperStyle, setSelectedPaperStyle] = useState<string>(PAPER_STYLES[0].id);
  const [materials, setMaterials] = useState<MaterialAsset[]>([]);
  const [customFonts, setCustomFonts] = useState<SavedFont[]>([]);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [importQueue, setImportQueue] = useState<MaterialAsset[]>([]);
  const [isAutoJournalOpen, setIsAutoJournalOpen] = useState(false);
  const [autoJournalPhotos, setAutoJournalPhotos] = useState<MaterialAsset[]>([]);
  const [autoJournalMood, setAutoJournalMood] = useState<AutoJournalMoodId>("cream");
  const [autoJournalTitle, setAutoJournalTitle] = useState(AUTO_JOURNAL_MOODS[0].defaultTitle);
  const [autoJournalContext, setAutoJournalContext] = useState("");
  const [autoJournalGenerateCopy, setAutoJournalGenerateCopy] = useState(true);
  const [autoJournalAllowSticker, setAutoJournalAllowSticker] = useState(true);
  const [autoJournalUseVision, setAutoJournalUseVision] = useState(true);
  const [autoJournalVision, setAutoJournalVision] = useState<Record<string, PhotoVisionAnalysis>>({});
  const [autoJournalVisionMode, setAutoJournalVisionMode] = useState<"idle" | "qwen" | "local">("idle");
  const [autoJournalStatus, setAutoJournalStatus] = useState("");
  const [isGeneratingAutoJournal, setIsGeneratingAutoJournal] = useState(false);
  const [autoJournalCandidates, setAutoJournalCandidates] = useState<AutoJournalCandidate[]>([]);
  const [selectedCandidateId, setSelectedCandidateId] = useState("recommended");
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
  const [pageVersions, setPageVersions] = useState<PageVersion[]>([]);
  const [isVersionDrawerOpen, setIsVersionDrawerOpen] = useState(false);
  const [isLayerDrawerOpen, setIsLayerDrawerOpen] = useState(false);
  const [layerItems, setLayerItems] = useState<Array<{ index: number; label: string; kind?: JournalObject["journalKind"]; locked: boolean }>>([]);
  const [canvasZoom, setCanvasZoom] = useState(100);
  const [storageHealth, setStorageHealth] = useState<StorageHealth | null>(null);
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>(initialUser ? "checking" : "local-only");
  const [cloudBackup, setCloudBackup] = useState<CloudBackupMetadata | null>(null);
  const [cloudError, setCloudError] = useState("");
  const [isDesktopSettingsOpen, setIsDesktopSettingsOpen] = useState(false);
  const [desktopModelSettings, setDesktopModelSettings] = useState<DesktopModelSettings | null>(null);
  const [visionApiKeyDraft, setVisionApiKeyDraft] = useState("");
  const [plannerApiKeyDraft, setPlannerApiKeyDraft] = useState("");
  const [desktopSettingsBusy, setDesktopSettingsBusy] = useState<"" | "save" | DesktopModelCapability>("");
  const [desktopSettingsMessage, setDesktopSettingsMessage] = useState("");
  const [desktopSystemStatus, setDesktopSystemStatus] = useState<DesktopSystemStatus | null>(null);
  const [toast, setToast] = useState("");
  const isDesktopApp = typeof window !== "undefined" && Boolean(window.shiyueDesktop);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      if (window.innerWidth <= 650) setCanvasZoom(55);
      else if (window.innerWidth <= 900) setCanvasZoom(75);
      else if (window.innerWidth <= 1180) setCanvasZoom(88);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2200);
  }, []);

  useEffect(() => {
    const desktop = window.shiyueDesktop;
    if (!desktop) return;
    let active = true;
    void Promise.all([desktop.models.getSettings(), desktop.system.getStatus()]).then(([settings, status]) => {
      if (!active) return;
      setDesktopModelSettings(settings);
      setDesktopSystemStatus(status);
      if (!settings.vision.hasKey || !settings.planner.hasKey) setIsDesktopSettingsOpen(true);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  const openDesktopSettings = async () => {
    const desktop = window.shiyueDesktop;
    if (!desktop) return;
    setIsDesktopSettingsOpen(true);
    setDesktopSettingsMessage("正在读取本机配置…");
    try {
      const [settings, status] = await Promise.all([desktop.models.getSettings(), desktop.system.getStatus()]);
      setDesktopModelSettings(settings);
      setDesktopSystemStatus(status);
      setDesktopSettingsMessage("");
    } catch {
      setDesktopSettingsMessage("无法读取模型配置，请重新打开软件后再试");
    }
  };

  const saveDesktopSettings = async (quiet = false) => {
    const models = window.shiyueDesktop?.models;
    if (!models || !desktopModelSettings) return false;
    setDesktopSettingsBusy("save");
    if (!quiet) setDesktopSettingsMessage("正在安全保存…");
    try {
      const result = await models.saveSettings({
        vision: {
          endpoint: desktopModelSettings.vision.endpoint,
          model: desktopModelSettings.vision.model,
          apiKey: visionApiKeyDraft || undefined,
        },
        planner: {
          endpoint: desktopModelSettings.planner.endpoint,
          model: desktopModelSettings.planner.model,
          apiKey: plannerApiKeyDraft || undefined,
        },
      });
      if (!result.ok || !result.settings) throw new Error(result.message || "保存失败");
      setDesktopModelSettings(result.settings);
      setVisionApiKeyDraft("");
      setPlannerApiKeyDraft("");
      if (!quiet) setDesktopSettingsMessage("配置已加密保存到这台电脑");
      return true;
    } catch (error) {
      setDesktopSettingsMessage(error instanceof Error ? error.message : "配置保存失败");
      return false;
    } finally {
      setDesktopSettingsBusy("");
    }
  };

  const testDesktopModel = async (capability: DesktopModelCapability) => {
    const models = window.shiyueDesktop?.models;
    if (!models || !desktopModelSettings) return;
    const saved = await saveDesktopSettings(true);
    if (!saved) return;
    setDesktopSettingsBusy(capability);
    setDesktopSettingsMessage(capability === "vision" ? "正在发送内置测试图片…" : "正在验证结构化文案输出…");
    try {
      const result = await models.test(capability);
      setDesktopSettingsMessage(result.message || (result.ok ? "连接正常" : "连接失败"));
    } catch {
      setDesktopSettingsMessage("连接测试失败，请检查网络后重试");
    } finally {
      setDesktopSettingsBusy("");
    }
  };

  const clearDesktopModelKey = async (capability: DesktopModelCapability) => {
    const models = window.shiyueDesktop?.models;
    if (!models || !desktopModelSettings) return;
    setDesktopSettingsBusy("save");
    const result = await models.saveSettings({
      vision: {
        endpoint: desktopModelSettings.vision.endpoint,
        model: desktopModelSettings.vision.model,
        clearKey: capability === "vision",
      },
      planner: {
        endpoint: desktopModelSettings.planner.endpoint,
        model: desktopModelSettings.planner.model,
        clearKey: capability === "planner",
      },
    });
    if (result.settings) setDesktopModelSettings(result.settings);
    setDesktopSettingsMessage(result.ok ? "API Key 已从本机安全存储中清除" : result.message || "清除失败");
    setDesktopSettingsBusy("");
  };

  const refreshStorageHealth = useCallback(async () => {
    const desktop = desktopStorage();
    if (desktop) {
      try {
        const stats = await desktop.stats();
        setStorageHealth({ usage: stats.usage, quota: stats.quota, persisted: true });
      } catch {
        setStorageHealth(null);
      }
      return;
    }
    if (!navigator.storage?.estimate) return;
    try {
      const [estimate, persisted] = await Promise.all([
        navigator.storage.estimate(),
        navigator.storage.persisted?.().catch(() => false) ?? Promise.resolve(false),
      ]);
      setStorageHealth({ usage: estimate.usage ?? 0, quota: estimate.quota ?? 0, persisted });
    } catch {
      setStorageHealth(null);
    }
  }, []);

  const requestPersistentStorage = async () => {
    if (desktopStorage()) {
      await refreshStorageHealth();
      showToast("桌面版数据已持久保存到本机");
      return;
    }
    if (!navigator.storage?.persist) return;
    const granted = await navigator.storage.persist().catch(() => false);
    await refreshStorageHealth();
    showToast(granted ? "浏览器已允许长期保留手帐数据" : "浏览器暂未允许，请继续定期下载备份");
  };

  const refreshLayerItems = useCallback((canvas: Canvas) => {
    const objects = canvas.getObjects();
    setLayerItems(objects.map((object, index) => ({
      index,
      label: objectLabel(object as JournalObject),
      kind: (object as JournalObject).journalKind,
      locked: Boolean((object as JournalObject).journalLocked),
    })).reverse());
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

  const persistCanvas = useCallback(async (canvas: Canvas, includeAssets = false) => {
    if (loadingRef.current || historyApplyingRef.current || !localReadyRef.current || restoringRef.current) return;
    const id = activeIdRef.current;
    const canvasJson = serializeCanvas(canvas, paperStyleRef.current);
    const serialized = JSON.stringify(canvasJson);
    if (!includeAssets && serialized === lastSerializedRef.current) {
      setSaveState("已保存到本机");
      return;
    }
    let preview: string | undefined;
    try {
      preview = canvas.toDataURL({ format: "png", multiplier: 0.18, quality: 0.74 });
    } catch {
      preview = undefined;
    }
    const next = pagesRef.current.map((page) =>
      page.id === id ? { ...page, canvas: canvasJson, preview, paperStyle: paperStyleRef.current } : page,
    );
    pagesRef.current = next;
    setPages(next);
    try {
      const workspace = syncActiveBook(next, id);
      const storage = desktopStorage();
      if (storage && includeAssets) {
        await storage.saveAll({format:"shiyue-journal",version:2,workspace,materials:materialsRef.current,fonts:fontsRef.current});
      } else {
        await writeWorkspace(workspace, storageScope);
      }
    } catch (error) {
      setSaveState("保存失败，请检查空间");
      throw error;
    }
    lastSerializedRef.current = serialized;
    setSaveState("已保存到本机");
    void refreshStorageHealth();
  }, [refreshStorageHealth, storageScope, syncActiveBook]);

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
      saveTimerRef.current = window.setTimeout(() => void persistCanvas(canvas).catch(() => setSaveState("保存失败，请检查空间")), 520);
    },
    [persistCanvas, scheduleHistory],
  );

  const undoCanvas = useCallback(async () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas || loadingRef.current || undoStackRef.current.length <= 1 || historyApplyingRef.current) return;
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
      applyPaperStyle(canvas, previousPaper);
      const continuation = current && spreadHistoryRef.current.get(current);
      if (continuation) {
        pagesRef.current = pagesRef.current.filter(page => page.id !== continuation.id);
        setPages(pagesRef.current);
        lastSerializedRef.current = "";
      }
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
    if (!canvas || loadingRef.current || historyApplyingRef.current || redoStackRef.current.length === 0) return;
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
      applyPaperStyle(canvas, nextPaper);
      const continuation = spreadHistoryRef.current.get(next);
      if (continuation && !pagesRef.current.some(page=>page.id === continuation.id)) {
        const pages = [...pagesRef.current];
        pages.splice(pages.findIndex(page=>page.id === activeIdRef.current)+1,0,continuation);
        pagesRef.current = pages;
        setPages(pages);
        lastSerializedRef.current = "";
      }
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
      setSelectedKind(selected?.journalKind);
      setSelectedLocked(Boolean(selected?.journalLocked));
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
      refreshLayerItems(canvas);
    };
    const handleChange = () => {
      setSnapGuides({});
      updateSelectionPosition();
      refreshLayerItems(canvas);
      scheduleSave(canvas);
    };
    let linkedDrag: { target: JournalObject; left:number; top:number; peers:{item:FabricObject;left:number;top:number}[] } | undefined;
    canvas.on("before:transform", ({transform}) => {
      const target = transform.target as JournalObject;
      linkedDrag = undefined;
      if (!target.journalAnchor || !target.journalLink) return;
      const peers = canvas.getObjects().filter(item => item !== target && (item as JournalObject).journalLink === target.journalLink)
        .map(item => ({item,left:item.left,top:item.top}));
      linkedDrag = {target,left:target.left,top:target.top,peers};
    });
    canvas.on("mouse:up", () => { linkedDrag = undefined; });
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
      if (linkedDrag?.target === target) {
        for (const {item,left,top} of linkedDrag.peers) {
          item.set({left:left + target.left - linkedDrag.left,top:top + target.top - linkedDrag.top});
          item.setCoords();
        }
      }
      setSnapGuides({ vertical, horizontal });
      updateSelectionPosition();
    };
    canvas.on("selection:created", handleSelection);
    canvas.on("selection:updated", handleSelection);
    canvas.on("selection:cleared", handleSelection);
    canvas.on("object:modified", handleChange);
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

    localReadyRef.current = false;
    const bootstrap = async () => {
      loadingRef.current = true;
      try {
        const [saved, savedMaterials, savedFonts] = await Promise.all([
          readWorkspace(storageScope, allowLegacyStorage),
          readCollection<MaterialAsset>(MATERIAL_STORE_NAME, storageScope, allowLegacyStorage),
          readCollection<SavedFont>(FONT_STORE_NAME, storageScope, allowLegacyStorage),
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
        setPageVersions(page.versions ?? []);
        lastSerializedRef.current = "";
        const restoredPaper = paperIdFromPage(page);
        paperStyleRef.current = restoredPaper;
        setSelectedPaperStyle(restoredPaper);
        if (page.canvas) {
          await loadVerifiedPage(canvas,page.canvas);
          migrateLegacyNoteGroup(canvas);
          enableRotationControls(canvas);
          applyPaperStyle(canvas, restoredPaper);
        } else if (page.sample) {
          createSamplePage(canvas, restoredPaper);
        } else {
          createBlankPage(canvas, page.date, restoredPaper);
        }
        canvas.requestRenderAll();
        refreshLayerItems(canvas);
        if (!alive) return;
        loadingRef.current = false;
        localReadyRef.current = true;
        resetCanvasHistory(canvas);
        scheduleSave(canvas);
        window.dispatchEvent(new Event("shiyue:local-ready"));
        void refreshStorageHealth();
      } catch {
        if (!alive) return;
        loadingRef.current = true;
        localReadyRef.current = false;
        setSaveState("已停止写入");
        setReadFailure(true);
      }
    };
    void bootstrap();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!localReadyRef.current || loadingRef.current || document.body.inert || document.querySelector('[aria-modal="true"]')) return;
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
      if (modifier && event.key.toLowerCase() === "d") {
        event.preventDefault();
        void active.clone(CUSTOM_PROPS).then((clone) => {
          Object.assign(clone,{journalLink:undefined,journalAnchor:false});
          clone.set({ left: (active.left ?? 0) + 24, top: (active.top ?? 0) + 24 });
          canvas.add(clone);
          canvas.setActiveObject(clone);
          canvas.requestRenderAll();
        });
        return;
      }
      if (modifier && event.key.toLowerCase() === "l") {
        event.preventDefault();
        const targetObject = active as JournalObject;
        const locked = !targetObject.journalLocked;
        targetObject.journalLocked = locked;
        targetObject.set({
          hasControls: !locked,
          lockMovementX: locked,
          lockMovementY: locked,
          lockScalingX: locked,
          lockScalingY: locked,
          lockRotation: locked,
        });
        targetObject.setCoords();
        setSelectedLocked(locked);
        canvas.requestRenderAll();
        scheduleSave(canvas);
        showToast(locked ? "元素已锁定" : "元素已解锁");
        return;
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        removeJournalElement(canvas,active);
        canvas.discardActiveObject();
        canvas.requestRenderAll();
        handleSelection();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      alive = false;
      window.removeEventListener("keydown", handleKeyDown);
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      if (historyTimerRef.current) window.clearTimeout(historyTimerRef.current);
      canvas.dispose();
      fabricCanvasRef.current = null;
    };
  }, [allowLegacyStorage, redoCanvas, refreshLayerItems, refreshStorageHealth, resetCanvasHistory, scheduleSave, showToast, storageScope, undoCanvas]);

  useEffect(() => {
    if (!initialUser) return;

    let alive = true;

    const currentBackup = (): JournalBackup => ({
      format: "shiyue-journal",
      version: 2,
      exportedAt: new Date().toISOString(),
      workspace: {
        activeBookId: activeBookIdRef.current,
        books: booksRef.current,
      },
      materials: materialsRef.current,
      fonts: fontsRef.current,
    });

    const rememberMetadata = (metadata: CloudBackupMetadata | null) => {
      cloudRevisionRef.current = metadata?.revision ?? 0;
      if (alive) setCloudBackup(metadata);
    };

    const scheduleUpload = (delay = 4200) => {
      if (!localReadyRef.current || cloudConflictRef.current) return;
      if (cloudUploadTimerRef.current) window.clearTimeout(cloudUploadTimerRef.current);
      if (alive) setCloudStatus("pending");
      cloudUploadTimerRef.current = window.setTimeout(() => void upload(false), delay);
    };

    const upload = async (force = false) => {
      if (!localReadyRef.current || (cloudConflictRef.current && !force)) return;
      if (cloudUploadingRef.current) {
        cloudUploadQueuedRef.current = true;
        return;
      }
      cloudUploadingRef.current = true;
      cloudUploadQueuedRef.current = false;
      if (cloudUploadTimerRef.current) window.clearTimeout(cloudUploadTimerRef.current);
      if (alive) {
        setCloudStatus("uploading");
        setCloudError("");
      }
      try {
        const blob = new Blob([JSON.stringify(currentBackup())], { type: "application/json" });
        if (blob.size > 96 * 1024 * 1024) {
          throw new Error("云端备份超过 96 MB，请先删除不再使用的大图或字体");
        }
        const response = await fetch("/api/cloud-backup", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "X-Journal-Format": "shiyue-journal/2",
            "X-Journal-Size": String(blob.size),
            "X-Journal-Base-Revision": String(cloudRevisionRef.current),
          },
          body: blob,
        });
        const result = await response.json() as { backup?: CloudBackupMetadata | null; error?: string };
        if (response.status === 409) {
          rememberMetadata(result.backup ?? null);
          cloudConflictRef.current = true;
          if (alive) {
            setCloudStatus("conflict");
            setCloudError("另一台设备保存了更新版本，请选择保留哪一份");
          }
          return;
        }
        if (!response.ok || !result.backup) throw new Error(result.error || "云端保存失败");
        rememberMetadata(result.backup);
        cloudConflictRef.current = false;
        if (alive) setCloudStatus("synced");
      } catch (error) {
        if (alive) {
          setCloudStatus("error");
          setCloudError(error instanceof Error ? error.message : "云端保存失败，请稍后再试");
        }
      } finally {
        cloudUploadingRef.current = false;
        if (cloudUploadQueuedRef.current && !cloudConflictRef.current) scheduleUpload(800);
      }
    };

    const restore = async () => {
      if (!cloudRevisionRef.current || !window.confirm("用云端版本覆盖这台设备上的手帐吗？当前本机内容仍建议先下载一份备份。")) return;
      if (alive) {
        setCloudStatus("checking");
        setCloudError("");
      }
      try {
        const response = await fetch("/api/cloud-backup", { cache: "no-store" });
        const payload = await response.json() as Partial<JournalBackup> & { error?: string };
        if (!response.ok || !isJournalBackup(payload)) throw new Error(payload.error || "云端备份无法识别");
        await Promise.all([
          writeWorkspace(payload.workspace, storageScope),
          writeCollection(MATERIAL_STORE_NAME, payload.materials, storageScope),
          writeCollection(FONT_STORE_NAME, payload.fonts, storageScope),
        ]);
        showToast("云端版本已恢复，正在重新打开手帐…");
        window.setTimeout(() => window.location.reload(), 700);
      } catch (error) {
        if (alive) {
          setCloudStatus("error");
          setCloudError(error instanceof Error ? error.message : "云端恢复失败");
        }
      }
    };

    cloudPushRef.current = upload;
    cloudRestoreRef.current = restore;

    const inspectCloud = async () => {
      if (!localReadyRef.current) return;
      if (alive) {
        setCloudStatus("checking");
        setCloudError("");
      }
      try {
        const response = await fetch("/api/cloud-backup?metadata=1", { cache: "no-store" });
        const result = await response.json() as { backup?: CloudBackupMetadata | null; error?: string };
        if (!response.ok) throw new Error(result.error || "无法连接云端存储");
        const metadata = result.backup ?? null;
        rememberMetadata(metadata);
        if (!metadata) {
          cloudConflictRef.current = false;
          await upload(false);
          return;
        }
        const localUpdatedAt = latestBackupUpdate(currentBackup());
        if (metadata.updatedAt > localUpdatedAt + 1500) {
          cloudConflictRef.current = true;
          if (alive) {
            setCloudStatus("conflict");
            setCloudError("云端有一份更新的手帐，恢复前不会覆盖本机内容");
          }
        } else if (localUpdatedAt > metadata.updatedAt + 1500) {
          cloudConflictRef.current = false;
          await upload(false);
        } else if (alive) {
          cloudConflictRef.current = false;
          setCloudStatus("synced");
        }
      } catch (error) {
        if (alive) {
          setCloudStatus("error");
          setCloudError(error instanceof Error ? error.message : "无法连接云端存储");
        }
      }
    };

    const handleLocalReady = () => void inspectCloud();
    const handleLocalChange = () => scheduleUpload();
    window.addEventListener("shiyue:local-ready", handleLocalReady);
    window.addEventListener("shiyue:local-change", handleLocalChange);
    if (localReadyRef.current) void inspectCloud();

    return () => {
      alive = false;
      window.removeEventListener("shiyue:local-ready", handleLocalReady);
      window.removeEventListener("shiyue:local-change", handleLocalChange);
      if (cloudUploadTimerRef.current) window.clearTimeout(cloudUploadTimerRef.current);
    };
  }, [initialUser, showToast, storageScope]);

  const switchingRef = useRef(false);
  const switchPage = async (id: string) => {
    if (switchingRef.current || loadingRef.current || historyApplyingRef.current) return;
    switchingRef.current = true;
    try {
      await loadPage(id);
    } catch {
      if (loadingRef.current) {
        localReadyRef.current = false;
        setReadFailure(true);
        setSaveState("已停止写入");
      } else showToast("保存失败，已保留当前页面");
    } finally {
      switchingRef.current = false;
    }
  };

  const loadPage = async (id: string) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas || id === activeIdRef.current) return;
    canvas.isDrawingMode = false;
    await persistCanvas(canvas);
    const page = pagesRef.current.find((item) => item.id === id);
    if (!page) return;
    loadingRef.current = true;
    activeIdRef.current = id;
    setActivePageId(id);
    setPageVersions(page.versions ?? []);
    const nextPaper = paperIdFromPage(page);
    paperStyleRef.current = nextPaper;
    setSelectedPaperStyle(nextPaper);
    lastSerializedRef.current = "";
    canvas.discardActiveObject();
    canvas.clear();
    if (page.canvas) {
      await loadVerifiedPage(canvas,page.canvas);
      migrateLegacyNoteGroup(canvas);
      enableRotationControls(canvas);
      applyPaperStyle(canvas, nextPaper);
    } else {
      createBlankPage(canvas, page.date, nextPaper);
    }
    canvas.requestRenderAll();
    refreshLayerItems(canvas);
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
    setPageVersions(page.versions ?? []);
    lastSerializedRef.current = "";
    const nextPaper = paperIdFromPage(page);
    paperStyleRef.current = nextPaper;
    setSelectedPaperStyle(nextPaper);
    canvas.isDrawingMode = false;
    canvas.discardActiveObject();
    canvas.clear();
    if (page.canvas) {
      await loadVerifiedPage(canvas,page.canvas);
      migrateLegacyNoteGroup(canvas);
      enableRotationControls(canvas);
      applyPaperStyle(canvas, nextPaper);
    } else if (page.sample) {
      createSamplePage(canvas, nextPaper);
    } else {
      createBlankPage(canvas, page.date, nextPaper);
    }
    canvas.requestRenderAll();
    refreshLayerItems(canvas);
    loadingRef.current = false;
    setSelectedLabel("未选择元素");
    setSelectionPosition(null);
    resetCanvasHistory(canvas);
  };

  const switchBook = async (bookId: string) => {
    if (switchingRef.current || loadingRef.current || historyApplyingRef.current) return;
    switchingRef.current = true;
    try {
      await openBook(bookId);
    } catch {
      if (loadingRef.current) {
        localReadyRef.current = false;
        setReadFailure(true);
        setSaveState("已停止写入");
      } else showToast("保存失败，已保留当前页面");
    } finally {
      switchingRef.current = false;
    }
  };

  const openBook = async (bookId: string) => {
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
      }, storageScope);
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
    if (!book || !window.confirm(`确定删除「${book.title}」吗？${isDesktopApp ? "可在 AI 设置的回收站恢复。" : "这本手帐里的页面也会一起删除。"}`)) return;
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
      }, storageScope);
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
    const newPage: JournalPage = {
      id,
      title: "新的一页",
      date: `${now.getMonth() + 1}月${now.getDate()}日 · 今天`,
      accent: PAPER_COLORS[(pagesRef.current.length + 2) % PAPER_COLORS.length],
      paperStyle: PAPER_STYLES[0].id,
    };
    const next = [...pagesRef.current, newPage];
    pagesRef.current = next;
    setPages(next);
    activeIdRef.current = id;
    setActivePageId(id);
    setPageVersions([]);
    lastSerializedRef.current = "";
    paperStyleRef.current = PAPER_STYLES[0].id;
    setSelectedPaperStyle(PAPER_STYLES[0].id);
    loadingRef.current = true;
    canvas.clear();
    createBlankPage(canvas, newPage.date, PAPER_STYLES[0].id);
    loadingRef.current = false;
    setSelectionPosition(null);
    resetCanvasHistory(canvas);
    scheduleSave(canvas);
    showToast("新页面已经铺好啦");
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
    setSelectedLabel("文字");
    setTool("text");
  };

  const addSticker = (sticker: string) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    canvas.isDrawingMode = false;
    const object = decorateObject(
      new Group([
        new Circle({
          left: 0,
          top: 0,
          radius: 48,
          fill: "rgba(255,250,240,.94)",
          stroke: "rgba(142,111,88,.2)",
          strokeWidth: 1,
          shadow: new Shadow({ color: "rgba(63,40,28,.16)", blur: 12, offsetY: 6 }),
        }),
        new Textbox(sticker, { left: 7, top: 8, width: 82, fontSize: 62, textAlign: "center" }),
      ], { left: 265, top: 355, angle: -2 }),
      "sticker",
    );
    canvas.add(object);
    canvas.setActiveObject(object);
    canvas.requestRenderAll();
    setSelectedLabel("贴纸");
    setTool("sticker");
    showToast("贴纸已放到纸上");
  };

  const addLifestyleSticker = async (id: LifestyleStickerId) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    canvas.isDrawingMode = false;
    const sticker = LIFESTYLE_STICKERS.find((item) => item.id === id) ?? LIFESTYLE_STICKERS[0];
    const object = await templateLifestyleSticker(id, 226, 305, 168, -2 + handmadeOffset(id, "place-angle", 3));
    canvas.add(object);
    canvas.setActiveObject(object);
    canvas.requestRenderAll();
    setSelectedLabel(sticker.name);
    setTool("sticker");
    showToast(`「${sticker.name}」已贴到纸上`);
  };

  const addCraftMaterial = async (id: CraftMaterialId) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    canvas.isDrawingMode = false;
    const material = CRAFT_MATERIALS.find((item) => item.id === id) ?? CRAFT_MATERIALS[0];
    const tapeLike = material.finish === "washi" || material.finish === "pet-matte" || material.finish === "pet-gloss" || material.finish === "vellum";
    const object = await templateCraftMaterial(id, 175, 325, 270, 168, handmadeOffset(id, "place-angle", 4), tapeLike ? "tape" : "sticker");
    canvas.add(object);
    canvas.setActiveObject(object);
    canvas.requestRenderAll();
    setSelectedLabel(material.name);
    setTool(tapeLike ? "tape" : "sticker");
    showToast(`${material.name} · ${material.note}`);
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

  const addTape = (styleId: string = TAPE_STYLES[0].id) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    canvas.isDrawingMode = false;
    const tape = makeStyledTape(styleId);
    canvas.add(tape);
    canvas.setActiveObject(tape);
    canvas.requestRenderAll();
    setSelectedLabel("纸胶带");
    setTool("tape");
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
    replacingPhotoRef.current = null;
    setTool("photo");
    fileInputRef.current?.click();
  };

  const openAutoJournal = () => {
    const canvas = fabricCanvasRef.current;
    if (canvas) canvas.isDrawingMode = false;
    setAutoJournalPhotos([]);
    setGenerationMessage("");
    setAutoJournalMood("cream");
    setAutoJournalTitle(AUTO_JOURNAL_MOODS[0].defaultTitle);
    setAutoJournalContext("");
    setAutoJournalGenerateCopy(true);
    setAutoJournalAllowSticker(true);
    setAutoJournalUseVision(true);
    setAutoJournalVision({});
    setAutoJournalVisionMode("idle");
    setAutoJournalStatus("");
    setAutoJournalCandidates([]);
    setSelectedCandidateId("recommended");
    autoJournalProfilesRef.current = [];
    autoJournalPreviousRef.current = null;
    setIsAutoJournalOpen(true);
    setTool("auto-journal");
  };

  const closeAutoJournal = () => {
    if (isGeneratingAutoJournal) return;
    setIsAutoJournalOpen(false);
    setAutoJournalPhotos([]);
    setAutoJournalCandidates([]);
    setAutoJournalVision({});
    setAutoJournalVisionMode("idle");
    setSelectedCandidateId("recommended");
    autoJournalProfilesRef.current = [];
    autoJournalPreviousRef.current = null;
    setAutoJournalStatus("");
    setTool("select");
  };

  const chooseAutoJournalMood = (moodId: AutoJournalMoodId) => {
    const nextMood = AUTO_JOURNAL_MOODS.find((item) => item.id === moodId) ?? AUTO_JOURNAL_MOODS[0];
    const currentMood = AUTO_JOURNAL_MOODS.find((item) => item.id === autoJournalMood) ?? AUTO_JOURNAL_MOODS[0];
    setAutoJournalCandidates([]);
    setAutoJournalMood(moodId);
    if (!autoJournalTitle.trim() || autoJournalTitle === currentMood.defaultTitle) setAutoJournalTitle(nextMood.defaultTitle);
  };

  const handleAutoJournalPhotos = async (event: ChangeEvent<HTMLInputElement>) => {
    const allImageFiles = Array.from(event.target.files ?? []).filter((file) => file.type.startsWith("image/"));
    const imageFiles = allImageFiles.slice(0, 6);
    event.target.value = "";
    if (imageFiles.length < 3) {
      showToast("请一次选择 3–6 张照片");
      return;
    }
    try {
      const selected = await Promise.all(imageFiles.map(async (file, index) => ({
        id: `auto-journal-${Date.now()}-${index}`,
        name: file.name,
        dataUrl: await fileToDataUrl(file),
        addedAt: Date.now() + index,
        kind: "photo" as const,
      })));
      setGenerationMessage("");
      setAutoJournalPhotos(selected);
      setAutoJournalCandidates([]);
      setAutoJournalVision({});
      setAutoJournalVisionMode("idle");
      autoJournalProfilesRef.current = [];
      showToast(allImageFiles.length > 6 ? "已保留前 6 张照片" : `已选择 ${selected.length} 张照片`);
    } catch {
      showToast("照片读取失败，请换一组图片重试");
    }
  };

  const removeAutoJournalPhoto = (id: string) => {
    if (isGeneratingAutoJournal) return;
    setAutoJournalPhotos((photos) => photos.filter((photo) => photo.id !== id));
    setAutoJournalCandidates([]);
    setAutoJournalVision((analyses) => {
      const next = { ...analyses };
      delete next[id];
      return next;
    });
    setAutoJournalVisionMode("idle");
    autoJournalProfilesRef.current = [];
  };

  const openPhotoReplacement = () => {
    const canvas = fabricCanvasRef.current;
    const active = canvas?.getActiveObject();
    if (!canvas || !(active instanceof FabricImage) || (active as JournalObject).journalKind !== "photo") {
      showToast("先选中一张想替换的照片");
      return;
    }
    canvas.isDrawingMode = false;
    replacingPhotoRef.current = active;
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
    const replacement = options.sticker ? null : replacingPhotoRef.current;
    if (replacement && canvas.getObjects().includes(replacement)) {
      const targetWidth = Math.max(80, replacement.getScaledWidth());
      const targetHeight = Math.max(80, replacement.getScaledHeight());
      const sourceWidth = image.width || 1;
      const sourceHeight = image.height || 1;
      const sourceRatio = sourceWidth / sourceHeight;
      const targetRatio = targetWidth / targetHeight;
      const cropWidth = sourceRatio > targetRatio ? sourceHeight * targetRatio : sourceWidth;
      const cropHeight = sourceRatio > targetRatio ? sourceHeight : sourceWidth / targetRatio;
      const center = replacement.getCenterPoint();
      const layerIndex = canvas.getObjects().indexOf(replacement);
      image.set({
        left: center.x,
        top: center.y,
        originX: "center",
        originY: "center",
        width: cropWidth,
        height: cropHeight,
        cropX: (sourceWidth - cropWidth) / 2,
        cropY: (sourceHeight - cropHeight) / 2,
        scaleX: targetWidth / cropWidth,
        scaleY: targetHeight / cropHeight,
        angle: replacement.angle ?? 0,
        stroke: replacement.stroke || "#fffdf8",
        strokeWidth: replacement.strokeWidth || 8,
        strokeUniform: true,
        shadow: replacement.shadow || new Shadow({ color: "rgba(63,40,28,.2)", blur: 6, offsetX: 1, offsetY: 4 }),
      });
      const journalImage = decorateObject(image, "photo") as FabricImage & JournalObject;
      journalImage.journalOriginalWidth = sourceWidth;
      journalImage.journalOriginalHeight = sourceHeight;
      journalImage.journalCropMode = true;
      journalImage.journalAnchor = (replacement as JournalObject).journalAnchor;
      journalImage.journalLink = (replacement as JournalObject).journalLink;
      canvas.remove(replacement);
      canvas.insertAt(layerIndex, image);
      canvas.setActiveObject(image);
      canvas.requestRenderAll();
      setSelectedLabel("照片");
      setSelectedKind("photo");
      replacingPhotoRef.current = null;
      return;
    }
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
            blur: options.sticker ? 6 : 7,
            offsetX: 1,
            offsetY: options.sticker ? 3 : 4,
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
      await writeCollection(MATERIAL_STORE_NAME, next, storageScope);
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
    replacingPhotoRef.current = null;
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
      await writeCollection(MATERIAL_STORE_NAME, next, storageScope);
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
    await writeCollection(MATERIAL_STORE_NAME, next, storageScope);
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
      await writeCollection(FONT_STORE_NAME, next, storageScope);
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
  };

  const exportPage = async (mode: "original" | "realistic") => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    const realistic = mode === "realistic";
    try {
      showToast(realistic ? "正在渲染实拍质感…" : "正在生成高清原图…");
      const dataUrl = realistic
        ? await renderCameraCapture(canvas, 3)
        : canvas.toDataURL({ format: "png", multiplier: 3 });
      const title = pagesRef.current.find((page) => page.id === activeIdRef.current)?.title ?? "我的手帐";
      const desktopExport = window.shiyueDesktop?.export;
      if (desktopExport) {
        const result = await desktopExport.savePng({
          dataUrl,
          name: `${title}${realistic ? "-实拍感" : "-原图"}.png`,
        });
        if (!result.canceled) showToast(realistic ? "实拍感图片已经导出" : "3× 高清原图已经导出");
        return;
      }
      const link = document.createElement("a");
      link.download = `${title}${realistic ? "-实拍感" : "-原图"}.png`;
      link.href = dataUrl;
      link.click();
      showToast(realistic ? "实拍感图片已经导出" : "3× 高清原图已经导出");
    } catch {
      showToast("导出失败，请稍后重试");
    }
  };

  const exportPdf = async () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    const desktopExport = window.shiyueDesktop?.export;
    if (desktopExport) {
      try {
        showToast("正在生成 PDF…");
        const dataUrl = canvas.toDataURL({ format: "png", multiplier: 2.4 });
        const title = pagesRef.current.find((page) => page.id === activeIdRef.current)?.title ?? "我的手帐";
        const result = await desktopExport.savePdf({ dataUrl, name: `${title}.pdf` });
        if (!result.canceled) showToast("PDF 已经导出");
      } catch {
        showToast("PDF 导出失败，请稍后重试");
      }
      return;
    }
    const printWindow = window.open("", "_blank", "width=900,height=1100");
    if (!printWindow) {
      showToast("浏览器拦截了打印窗口，请允许弹窗后重试");
      return;
    }
    try {
      printWindow.opener = null;
      printWindow.document.write("<!doctype html><html lang=\"zh-CN\"><head><title>拾页 · 正在生成</title></head><body style=\"font-family:sans-serif;padding:32px;color:#5d5147\">正在渲染手帐…</body></html>");
      printWindow.document.close();
      const dataUrl = canvas.toDataURL({ format: "png", multiplier: 2.4 });
      printWindow.document.open();
      printWindow.document.write(`<!doctype html><html lang="zh-CN"><head><title>拾页 · 存为 PDF</title><style>@page{size:A4 portrait;margin:12mm}html,body{margin:0;background:#eee8de}body{min-height:100vh;display:grid;place-items:center}img{display:block;max-width:100%;max-height:273mm;box-shadow:0 12px 42px rgba(51,38,29,.14)}@media print{body{background:#fff}img{box-shadow:none}}</style></head><body><img src="${dataUrl}" alt="手帐页面"></body></html>`);
      printWindow.document.close();
      const printImage = printWindow.document.querySelector("img");
      let printStarted = false;
      const startPrint = () => {
        if (printStarted) return;
        printStarted = true;
        printWindow.setTimeout(() => printWindow.print(), 120);
      };
      if (printImage?.complete) startPrint();
      else if (printImage) printImage.addEventListener("load", startPrint, { once: true });
      else startPrint();
      showToast("已打开打印窗口，可选择“存储为 PDF”");
    } catch {
      printWindow.close();
      showToast("PDF 渲染失败，请稍后重试");
    }
  };

  const createBackupSnapshot = (): JournalBackup => ({
    format: "shiyue-journal",
    version: 2,
    exportedAt: new Date().toISOString(),
    workspace: {
      activeBookId: activeBookIdRef.current,
      books: booksRef.current,
    },
    materials: materialsRef.current,
    fonts: fontsRef.current,
  });

  useEffect(() => {
    const desktopBackup = window.shiyueDesktop?.backup;
    if (!desktopBackup) return;
    let timer = 0;
    let savedDay = "";
    const saveDailySnapshot = () => {
      const day = new Date().toLocaleDateString("sv-SE");
      if (!localReadyRef.current || restoringRef.current || loadingRef.current || savedDay === day) return;
      void desktopBackup.saveAutomatic(createBackupSnapshot()).then(() => {
        savedDay = day;
        return window.shiyueDesktop?.system.getStatus();
      }).then(status => {
        if (status) setDesktopSystemStatus(status);
      }).catch(() => showToast("自动备份失败，请检查磁盘空间"));
    };
    const start = () => { timer = window.setTimeout(saveDailySnapshot, 2400); };
    if (localReadyRef.current) start();
    else window.addEventListener("shiyue:local-ready", start, { once:true });
    const interval = window.setInterval(saveDailySnapshot, 60000);
    window.addEventListener("focus", saveDailySnapshot);
    return () => {
      window.removeEventListener("focus", saveDailySnapshot);
      window.removeEventListener("shiyue:local-ready", start);
      window.clearInterval(interval);
      window.clearTimeout(timer);
    };
  }, [showToast]);

  const flushDesktop = useCallback(async () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas || !localReadyRef.current || loadingRef.current || restoringRef.current || historyApplyingRef.current) return false;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    const active = canvas.getActiveObject();
    if (active instanceof Textbox && active.isEditing) active.exitEditing();
    lastSerializedRef.current = "";
    await persistCanvas(canvas,true);
    return true;
  }, [persistCanvas]);

  useEffect(() => {
    const storage = desktopStorage();
    if (!storage) return;
    storage.onClose(async () => {
      document.body.inert = true;
      return readFailure || await flushDesktop();
    });
    const report = () => setSaveState("操作失败，请检查本机数据");
    window.addEventListener("unhandledrejection", report);
    return () => {
      storage.onClose(null);
      window.removeEventListener("unhandledrejection", report);
    };
  }, [flushDesktop, readFailure]);

  const replaceLibrary = async (operation: () => Promise<void>) => {
    if (restoringRef.current || !window.confirm("将重新打开手帐库，当前内容会先保存。继续吗？")) return;
    document.body.inert = true;
    try {
      if (!readFailure && !await flushDesktop()) throw new Error("Busy");
      restoringRef.current = true;
      await operation();
      window.location.reload();
    } catch {
      restoringRef.current = false;
      document.body.inert = false;
      window.alert("操作未完成，请检查文件、磁盘空间或重复项目。原手帐库已保留。");
    }
  };

  const refreshTrash = async () => setTrash(await desktopStorage()?.listTrash() ?? []);
  const exportBackup = async () => {
    const canvas = fabricCanvasRef.current;
    if (!localReadyRef.current || loadingRef.current) return;
    if (canvas) await persistCanvas(canvas).catch(() => undefined);
    const backup = createBackupSnapshot();
    const desktopBackup = window.shiyueDesktop?.backup;
    if (desktopBackup) {
      try {
        const result = await desktopBackup.save(backup);
        if (!result.canceled) showToast("全部手帐已经备份到你选择的位置");
      } catch {
        showToast("备份失败，请检查磁盘空间后重试");
      }
      return;
    }
    const blob = new Blob([JSON.stringify(backup)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.download = `拾页手帐库备份-${new Date().toISOString().slice(0, 10)}.shiyue.json`;
    link.href = url;
    link.click();
    URL.revokeObjectURL(url);
    showToast("全部手帐备份已经下载");
  };

  const restoreBackupValue = async (value: unknown) => {
    try {
      const backup = value as Partial<JournalBackup>;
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
        writeWorkspace(backup.workspace, storageScope),
        writeCollection(MATERIAL_STORE_NAME, backup.materials, storageScope),
        writeCollection(FONT_STORE_NAME, backup.fonts, storageScope),
      ]);
      showToast("备份已恢复，正在重新打开手帐…");
      window.setTimeout(() => window.location.reload(), 700);
    } catch {
      showToast("无法恢复：请选择由拾页导出的备份文件");
    }
  };

  const handleBackupImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      await restoreBackupValue(JSON.parse(await file.text()));
    } catch {
      showToast("无法恢复：请选择由拾页导出的备份文件");
    } finally {
      event.target.value = "";
    }
  };

  const restoreDesktopBackup = async () => {
    const desktopBackup = window.shiyueDesktop?.backup;
    if (!desktopBackup) {
      backupInputRef.current?.click();
      return;
    }
    try {
      const result = await desktopBackup.load();
      if (result.canceled) return;
      const backup = result.value as JournalBackup;
      for (const material of backup.materials) await loadHtmlImage(material.dataUrl);
      for (const font of backup.fonts) await new FontFace(font.family, "url(" + font.dataUrl + ")").load();
      const pages = backup.workspace.books?.flatMap(book => book.pages) ?? backup.workspace.pages ?? [];
      const probe = new Canvas(document.createElement("canvas"), { renderOnAddRemove:false });
      try {
        for (const page of pages) {
          for (const record of [page, ...(page.versions ?? [])]) {
            if (record.canvas) {
              await loadVerifiedPage(probe,record.canvas);
            }
          }
        }
      } finally {
        await probe.dispose();
      }
      await replaceLibrary(() => desktopBackup.restore(backup));
    } catch {
      showToast("无法恢复：备份文件可能已损坏或过大");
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
    scheduleSave(canvas);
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

  const createPageVersion = useCallback(async (label: string, canvas = fabricCanvasRef.current) => {
    if (!canvas) return;
    const id = activeIdRef.current;
    const snapshot: PageVersion = {
      id: `version-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      label,
      createdAt: Date.now(),
      canvas: serializeCanvas(canvas, paperStyleRef.current),
      paperStyle: paperStyleRef.current,
    };
    try {
      snapshot.preview = canvas.toDataURL({ format: "png", multiplier: 0.12, quality: 0.66 });
    } catch {
      snapshot.preview = undefined;
    }
    const nextVersions = [snapshot, ...(pagesRef.current.find((page) => page.id === id)?.versions ?? [])].slice(0, 8);
    const nextPages = pagesRef.current.map((page) => page.id === id ? { ...page, versions: nextVersions } : page);
    pagesRef.current = nextPages;
    setPages(nextPages);
    setPageVersions(nextVersions);
    await writeWorkspace(syncActiveBook(nextPages, id), storageScope);
  }, [storageScope, syncActiveBook]);

  const restorePageVersion = async (version: PageVersion) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    await createPageVersion("恢复前自动保存", canvas);
    loadingRef.current = true;
    try {
      await canvas.loadFromJSON(version.canvas);
      paperStyleRef.current = version.paperStyle;
      setSelectedPaperStyle(version.paperStyle);
      enableRotationControls(canvas);
      applyPaperStyle(canvas, version.paperStyle);
      canvas.requestRenderAll();
    } finally {
      loadingRef.current = false;
    }
    resetCanvasHistory(canvas);
    await persistCanvas(canvas);
    setIsVersionDrawerOpen(false);
    showToast(`已恢复「${version.label}」`);
  };

  const setZoom = (value: number) => setCanvasZoom(Math.max(45, Math.min(135, Math.round(value / 5) * 5)));

  const handlePinchStart = (event: ReactTouchEvent<HTMLElement>) => {
    if (event.touches.length !== 2) return;
    const [first, second] = [event.touches[0], event.touches[1]];
    pinchZoomRef.current = { distance: Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY), zoom: canvasZoom };
  };

  const handlePinchMove = (event: ReactTouchEvent<HTMLElement>) => {
    if (event.touches.length !== 2 || !pinchZoomRef.current) return;
    event.preventDefault();
    const [first, second] = [event.touches[0], event.touches[1]];
    const distance = Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY);
    setZoom(pinchZoomRef.current.zoom * distance / Math.max(1, pinchZoomRef.current.distance));
  };

  const selectLayer = (displayIndex: number) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    const objects = canvas.getObjects();
    const object = objects[objects.length - 1 - displayIndex];
    if (!object) return;
    canvas.setActiveObject(object);
    canvas.requestRenderAll();
    setIsLayerDrawerOpen(false);
  };

  const applyPageTemplate = async (templateId: TemplateId) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    if (canvas.getObjects().length > 2 && !window.confirm("套用版式会替换当前页内容。继续吗？")) return;
    await createPageVersion("套用模板前", canvas);
    const template = PAGE_TEMPLATES.find((item) => item.id === templateId) ?? PAGE_TEMPLATES[0];
    loadingRef.current = true;
    canvas.isDrawingMode = false;
    try {
      const currentPage = pagesRef.current.find((page) => page.id === activeIdRef.current);
      await buildPageTemplate(canvas, templateId, currentPage?.date ?? "今天");
      paperStyleRef.current = template.paper;
      setSelectedPaperStyle(template.paper);
    } finally {
      loadingRef.current = false;
    }
    setSelectedLabel("未选择元素");
    setSelectedKind(undefined);
    setSelectionPosition(null);
    resetCanvasHistory(canvas);
    scheduleSave(canvas);
    showToast(`已套用「${template.name}」版式`);
  };

  const prepareAutoJournalCandidates = async () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas || autoJournalPhotos.length < 3 || autoJournalPhotos.length > 6 || isGeneratingAutoJournal) return;
    const mood = AUTO_JOURNAL_MOODS.find((item) => item.id === autoJournalMood) ?? AUTO_JOURNAL_MOODS[0];
    setIsGeneratingAutoJournal(true);
    setGenerationMessage("");
    setAutoJournalStatus("正在理解照片的明暗、色彩与视觉重心…");
    try {
      const currentPage = pagesRef.current.find((page) => page.id === activeIdRef.current);
      const date = currentPage?.date ?? "今天";
      let profiles = await analyzeJournalPhotos(autoJournalPhotos);
      let visionSource: "qwen" | "local" = "local";
      if (autoJournalUseVision) {
        setAutoJournalStatus("正在识别场景、动作、画面细节与裁图焦点…");
        const visionResult = await requestPhotoVision(autoJournalPhotos);
        visionSource = visionResult.source;
        profiles = mergeVisionAnalysis(profiles, visionResult.analyses);
        setAutoJournalVision(Object.fromEntries(visionResult.analyses.map((analysis) => [analysis.id, analysis])));
        setAutoJournalVisionMode(visionResult.source);
      } else {
        setAutoJournalVision({});
        setAutoJournalVisionMode("idle");
      }
      const planSeed = `smart-auto:${autoJournalMood}:${date}:${autoJournalPhotos.map((photo) => photo.name).join("|")}`;
      const fallback = makeLocalJournalPlan(
        profiles,
        autoJournalMood,
        autoJournalTitle,
        planSeed,
        autoJournalAllowSticker,
        autoJournalGenerateCopy,
      );
      const request: JournalPlanRequest = {
        mood: autoJournalMood,
        date,
        context: autoJournalContext.trim(),
        titleHint: autoJournalTitle.trim() || mood.defaultTitle,
        generateCopy: autoJournalGenerateCopy,
        allowSticker: autoJournalAllowSticker,
        photos: profiles,
      };
      setAutoJournalStatus("正在为每张照片写对应文案并计算版式节奏…");
      const planned = await requestAiJournalPlan(request, fallback);
      autoJournalProfilesRef.current = profiles;
      autoJournalPreviousRef.current = { canvas: serializeCanvas(canvas, paperStyleRef.current), paper: paperStyleRef.current };
      const stickers = new Map<string,string>();
      const plan = structuredClone(planned.plan);
      const target = plan.photos.find(item => item.role === "sticker");
      const original = autoJournalPhotos.find(item => item.id === target?.id);
      let stickerFailed = false;
      if (target && original) {
        setAutoJournalStatus("正在本机制作贴纸…");
        try { stickers.set(original.id, await convertAutoJournalSticker(original,stickerOutline,setModelProgress)); }
        catch { target.role = "detail"; stickerFailed = true; }
      }
      setAutoJournalStatus("正在测量文字、安排照片并渲染成片…");
      const choices = await makeJournalPlanVariants(plan,autoJournalPhotos,profiles,autoJournalMood,date,planned.source,stickers);
      setAutoJournalCandidates(choices);
      window.requestAnimationFrame(()=>document.querySelector(".auto-plan-choices")?.scrollIntoView({block:"center"}));
      setGenerationMessage([planned.source === "ai" ? "AI 文案与排版" : "本地排版","message" in planned ? planned.message : "",stickerFailed ? "抠图未完成，已保留原照片" : ""].filter(Boolean).join(" · "));
      setSelectedCandidateId("recommended");
      setAutoJournalStatus("");
      showToast(visionSource === "qwen" ? "已理解照片内容并准备 3 个方案" : "已用本地视觉准备 3 个方案");
    } catch {
      setAutoJournalCandidates([]);
      setGenerationMessage("未能生成完整预览，请检查照片或重试。当前页面已保留。");
    } finally {
      setIsGeneratingAutoJournal(false);
      setAutoJournalStatus("");
    }
  };

  const applyAutoJournalCandidate = async () => {
    const canvas = fabricCanvasRef.current;
    const candidate = autoJournalCandidates.find((item) => item.id === selectedCandidateId);
    const profiles = autoJournalProfilesRef.current;
    if (!canvas || !candidate || profiles.length === 0 || isGeneratingAutoJournal) return;
    const mood = AUTO_JOURNAL_MOODS.find((item) => item.id === autoJournalMood) ?? AUTO_JOURNAL_MOODS[0];
    const previous = autoJournalPreviousRef.current ?? { canvas: serializeCanvas(canvas, paperStyleRef.current), paper: paperStyleRef.current };
    setIsGeneratingAutoJournal(true);
    const priorPages = pagesRef.current;
    const priorBooks = booksRef.current;
    const priorMaterials = materialsRef.current;
    setAutoJournalStatus("正在准备所选版式与纸面质感…");
    loadingRef.current = true;
    canvas.isDrawingMode = false;
    try {
      const currentPage = pagesRef.current.find((page) => page.id === activeIdRef.current);
      const date = currentPage?.date ?? "今天";
      const generatedStickers = candidate.stickers;
      await createPageVersion("一键成页前", canvas);
      setAutoJournalStatus("正在应用所选成片…");
      await loadVerifiedPage(canvas,candidate.sheets[0].canvas);
      enableRotationControls(canvas);
      applyPaperStyle(canvas,mood.paper);
      canvas.requestRenderAll();
      refreshLayerItems(canvas);
      paperStyleRef.current = mood.paper;
      setSelectedPaperStyle(mood.paper);
      const materialIds = new Set(materialsRef.current.map((material) => material.id));
      const stickerMaterials: MaterialAsset[] = [...generatedStickers].map(([sourceId, dataUrl], index) => {
        const source = autoJournalPhotos.find((photo) => photo.id === sourceId)!;
        return {
          id: `sticker-${sourceId}-auto`,
          name: `${source.name.replace(/\.[^.]+$/, "")}-智能贴纸.png`,
          dataUrl,
          addedAt: Date.now() + index,
          kind: "sticker",
          sourceId,
        };
      });
      const newlyAdded = [...stickerMaterials, ...autoJournalPhotos].filter((photo) => !materialIds.has(photo.id));
      if (newlyAdded.length > 0) {
        const nextMaterials = [...newlyAdded, ...materialsRef.current];
        materialsRef.current = nextMaterials;
        setMaterials(nextMaterials);
        if (!desktopStorage()) await writeCollection(MATERIAL_STORE_NAME, nextMaterials, storageScope);
      }
      setSelectedLabel("未选择元素");
      setSelectedKind(undefined);
      setSelectionPosition(null);
      const applied = serializeCanvas(canvas, mood.paper);
      const continuation = candidate.sheets[1];
      if (continuation) {
        const next = [...pagesRef.current];
        const secondPage = {
          id:"page-" + Date.now(),title:candidate.plan.title + " · 续",date,accent:mood.accent,
          canvas:continuation.canvas,preview:continuation.preview,paperStyle:mood.paper,
        };
        next.splice(next.findIndex(page => page.id === activeIdRef.current) + 1,0,secondPage);
        spreadHistoryRef.current.set(applied,secondPage);
        pagesRef.current = next;
        setPages(next);
      }
      undoStackRef.current = [previous.canvas, applied];
      lastSerializedRef.current = "";
      redoStackRef.current = [];
      updateHistoryState();
      loadingRef.current = false;
      await persistCanvas(canvas,true);
      setIsAutoJournalOpen(false);
      setAutoJournalPhotos([]);
      setAutoJournalCandidates([]);
      setAutoJournalVision({});
      setAutoJournalVisionMode("idle");
      autoJournalProfilesRef.current = [];
      autoJournalPreviousRef.current = null;
      setAutoJournalStatus("");
      setTool("select");
      showToast(candidate.source === "ai"
        ? `已应用 AI 的「${candidate.name}」方案`
        : `已应用「${candidate.name}」方案`);
    } catch {
      if (desktopStorage()) {
        materialsRef.current = priorMaterials;
        setMaterials(priorMaterials);
      }
      pagesRef.current = priorPages;
      setPages(priorPages);
      booksRef.current = priorBooks;
      setBooks(priorBooks);
      await canvas.loadFromJSON(previous.canvas);
      refreshLayerItems(canvas);
      setPageVersions(priorPages.find(page=>page.id === activeIdRef.current)?.versions ?? []);
      paperStyleRef.current = previous.paper;
      resetCanvasHistory(canvas);
      setSelectedPaperStyle(previous.paper);
      applyPaperStyle(canvas, previous.paper);
      enableRotationControls(canvas);
      canvas.requestRenderAll();
      setGenerationMessage("应用失败，已恢复原页面。请检查磁盘可用空间或重试。");
    } finally {
      loadingRef.current = false;
      setIsGeneratingAutoJournal(false);
      setAutoJournalStatus("");
      setModelProgress(0);
    }
  };

  const toggleLock = () => {
    const canvas = fabricCanvasRef.current;
    const active = canvas?.getActiveObject() as JournalObject | null;
    if (!canvas || !active) {
      showToast("先选中想锁定的元素");
      return;
    }
    const locked = !active.journalLocked;
    active.journalLocked = locked;
    active.set({
      hasControls: !locked,
      lockMovementX: locked,
      lockMovementY: locked,
      lockScalingX: locked,
      lockScalingY: locked,
      lockRotation: locked,
    });
    active.setCoords();
    setSelectedLocked(locked);
    canvas.requestRenderAll();
    scheduleSave(canvas);
    showToast(locked ? "元素已锁定" : "元素已解锁");
  };

  const cropActive = () => {
    const canvas = fabricCanvasRef.current;
    const activeObject = canvas?.getActiveObject();
    if (!canvas || !(activeObject instanceof FabricImage) || (activeObject as JournalObject).journalKind !== "photo") {
      showToast("先选中一张照片");
      return;
    }
    const active = activeObject as FabricImage & JournalObject;
    const displayedWidth = active.getScaledWidth();
    const originalWidth = active.journalOriginalWidth ?? active.width ?? 1;
    const originalHeight = active.journalOriginalHeight ?? active.height ?? 1;
    if (active.journalCropMode) {
      active.set({
        width: originalWidth,
        height: originalHeight,
        cropX: 0,
        cropY: 0,
        scaleX: displayedWidth / originalWidth,
        scaleY: displayedWidth / originalWidth,
      });
      active.journalCropMode = false;
      showToast("已恢复原始画幅");
    } else {
      const size = Math.min(originalWidth, originalHeight);
      active.journalOriginalWidth = originalWidth;
      active.journalOriginalHeight = originalHeight;
      active.set({
        width: size,
        height: size,
        cropX: (originalWidth - size) / 2,
        cropY: (originalHeight - size) / 2,
        scaleX: displayedWidth / size,
        scaleY: displayedWidth / size,
      });
      active.journalCropMode = true;
      showToast("已切换为方形裁剪");
    }
    active.setCoords();
    canvas.requestRenderAll();
    scheduleSave(canvas);
  };

  const duplicateActive = async () => {
    const canvas = fabricCanvasRef.current;
    const active = canvas?.getActiveObject();
    if (!canvas || !active) {
      showToast("先选中想复制的元素");
      return;
    }
    const clone = await active.clone(CUSTOM_PROPS);
    Object.assign(clone,{journalLink:undefined,journalAnchor:false});
    clone.set({ left: (active.left ?? 0) + 24, top: (active.top ?? 0) + 24 });
    canvas.add(clone);
    canvas.setActiveObject(clone);
    canvas.requestRenderAll();
  };

  const layerAction = (action: "front" | "back" | "delete") => {
    const canvas = fabricCanvasRef.current;
    const active = canvas?.getActiveObject();
    if (!canvas || !active) {
      showToast("先选中一个元素");
      return;
    }
    if (action === "front") canvas.bringObjectToFront(active);
    if (action === "back") canvas.sendObjectBackwards(active);
    if (action === "delete") {
      removeJournalElement(canvas,active);
      canvas.discardActiveObject();
      setSelectedLabel("未选择元素");
      setSelectionPosition(null);
    }
    canvas.requestRenderAll();
    scheduleSave(canvas);
  };

  const updatePageTitle = (title: string) => {
    const next = pagesRef.current.map((page) => (page.id === activePageId ? { ...page, title } : page));
    pagesRef.current = next;
    setPages(next);
    const canvas = fabricCanvasRef.current;
    lastSerializedRef.current = "";
    if (canvas) scheduleSave(canvas);
  };

  const syncCloudNow = async (force = false) => {
    const canvas = fabricCanvasRef.current;
    if (canvas) await persistCanvas(canvas);
    await cloudPushRef.current(force);
  };

  const cloudStatusLabel: Record<CloudSyncStatus, string> = {
    "local-only": "仅本机",
    checking: "检查云端…",
    pending: "等待同步",
    uploading: "同步中…",
    synced: "云端已同步",
    conflict: "需要确认",
    error: "云端未同步",
  };

  const activePage = pages.find((page) => page.id === activePageId) ?? pages[0];
  const activeBook = books.find((book) => book.id === activeBookId) ?? books[0];

  const handleToolClick = (event: ReactMouseEvent<HTMLButtonElement>, action: () => void) => {
    event.currentTarget.blur();
    action();
  };

  return (
    <main className="journal-app">
      {readFailure && <div className="settings-dialog-backdrop" style={{zIndex:99999}}>
        <section className="settings-dialog" role="alertdialog" aria-modal="true" style={{padding:28}}>
          <h2>手帐库读取失败，已停止写入</h2>
          <p>请检查磁盘或素材文件。原数据已保留，可从 backups 文件夹选择备份恢复。</p>
          <button type="button" onClick={() => window.location.reload()}>重新读取</button>
          {isDesktopApp && <><button type="button" onClick={() => void window.shiyueDesktop?.system.openDataDirectory()}>打开数据目录</button>
          <button type="button" onClick={() => void restoreDesktopBackup()}>从备份恢复</button></>}
        </section>
      </div>}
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
          {isDesktopApp ? (
            <button className="cloud-pill desktop-ai-pill" type="button" onClick={() => void openDesktopSettings()}>
              <i />AI 设置
            </button>
          ) : initialUser ? (
            <button
              className={`cloud-pill cloud-${cloudStatus}`}
              type="button"
              onClick={() => setPanelTab("style")}
              title="打开云端同步设置"
            >
              <i />{cloudStatusLabel[cloudStatus]}
            </button>
          ) : (
            <a className="cloud-pill cloud-signin" href="/signin-with-chatgpt?return_to=/">登录同步</a>
          )}
          <span className="save-state"><i />{saveState}</span>
          <button className="quiet-button" type="button" onClick={() => void exportBackup()}>备份全部</button>
          <button className="quiet-button" type="button" onClick={() => void exportPdf()}>存为 PDF</button>
          <div className="export-choice" aria-label="图片导出方式">
            <button type="button" onClick={() => void exportPage("original")} aria-label="导出 3× 高清原图" title="导出没有桌面和相机效果的高清原图">原图</button>
            <button className="export-button" type="button" onClick={() => void exportPage("realistic")} aria-label="导出实拍感图片" title="导出带透视、环境光和桌面阴影的实拍感图片"><span>↗</span> 实拍感</button>
          </div>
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
          onTouchStart={handlePinchStart}
          onTouchMove={handlePinchMove}
          onTouchEnd={() => { pinchZoomRef.current = null; }}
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
            <button type="button" className={`auto-journal-tool ${tool === "auto-journal" ? "active" : ""}`} onClick={openAutoJournal} title="选择 3–6 张照片自动生成真人手帐"><span>✦</span><small>一键成页</small></button>
            <button type="button" onClick={() => setPanelTab("templates")}><span>▦</span><small>模板</small></button>
            <button type="button" onClick={openStylePanel}><span>◐</span><small>纸张</small></button>
            <button type="button" onClick={() => setIsLayerDrawerOpen((open) => !open)} className={isLayerDrawerOpen ? "active" : ""}><span>☷</span><small>图层</small></button>
            <button type="button" onClick={() => setIsVersionDrawerOpen((open) => !open)} className={isVersionDrawerOpen ? "active" : ""}><span>◷</span><small>版本</small></button>
          </div>

          <input ref={fileInputRef} className="visually-hidden" type="file" accept="image/*" multiple onChange={handleImageUpload} />
          <input ref={autoJournalInputRef} className="visually-hidden" type="file" accept="image/*" multiple onChange={handleAutoJournalPhotos} />
          <input ref={fontInputRef} className="visually-hidden" type="file" accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2" onChange={handleFontUpload} />
          <input ref={backupInputRef} className="visually-hidden" type="file" accept=".json,application/json" onChange={handleBackupImport} />

          <div className="desk-surface">
            <div className="zoom-controls" aria-label="画布缩放">
              <button type="button" onClick={() => setZoom(canvasZoom - 10)} aria-label="缩小画布">−</button>
              <input type="range" min="45" max="135" step="5" value={canvasZoom} onChange={(event) => setZoom(Number(event.target.value))} aria-label="画布缩放比例" />
              <button type="button" onClick={() => setZoom(canvasZoom + 10)} aria-label="放大画布">＋</button>
              <button type="button" className="zoom-value" onClick={() => setZoom(100)} title="恢复 100%">{canvasZoom}%</button>
            </div>
            <div className="paper-stage-wrap" style={{ width: PAGE_WIDTH * canvasZoom / 100, height: PAGE_HEIGHT * canvasZoom / 100 }}>
            <div className="paper-stage" style={{ transform: `scale(${canvasZoom / 100})` }}>
              <span className="page-pin pin-left" aria-hidden="true" />
              <span className="page-pin pin-right" aria-hidden="true" />
              <canvas ref={canvasElementRef} aria-label="可编辑的手帐页面" />
              {typeof snapGuides.vertical === "number" && <span className="snap-guide vertical" style={{ left: snapGuides.vertical }} aria-hidden="true" />}
              {typeof snapGuides.horizontal === "number" && <span className="snap-guide horizontal" style={{ top: snapGuides.horizontal }} aria-hidden="true" />}
              {selectionPosition && (
                <div className="selection-toolbar" style={{ left: selectionPosition.left, top: selectionPosition.top }} aria-label={`${selectedLabel}快捷操作`}>
                  <button type="button" onClick={() => void duplicateActive()} title="复制">⧉</button>
                  {selectedKind === "photo" && <button type="button" onClick={openPhotoReplacement} title="替换照片">换</button>}
                  {selectedKind === "photo" && <button type="button" onClick={cropActive} title="方形裁剪或恢复">⌑</button>}
                  <button type="button" onClick={() => rotateActive(-15)} title="向左旋转 15 度">↺</button>
                  <button type="button" onClick={() => rotateActive(15)} title="向右旋转 15 度">↻</button>
                  <button type="button" onClick={() => layerAction("front")} title="置顶">⇧</button>
                  <button type="button" onClick={() => layerAction("back")} title="下移">⇩</button>
                  <button type="button" className={selectedLocked ? "is-locked" : ""} onClick={toggleLock} title={selectedLocked ? "解锁" : "锁定"}>{selectedLocked ? "解" : "锁"}</button>
                  <button type="button" onClick={openStylePanel} title="更多样式">◐</button>
                  <button type="button" className="quick-delete" onClick={() => layerAction("delete")} title="删除">×</button>
                </div>
              )}
            </div>
            </div>

            {isLayerDrawerOpen && (
              <aside className="canvas-drawer layer-drawer" aria-label="页面图层">
                <header><div><small>PAGE LAYERS</small><b>页面图层</b></div><button type="button" onClick={() => setIsLayerDrawerOpen(false)} aria-label="关闭图层">×</button></header>
                <div className="layer-list">
                  {layerItems.length ? layerItems.map((item, index) => (
                    <button type="button" key={`${item.index}-${index}`} onClick={() => selectLayer(index)}>
                      <span>{item.kind === "photo" ? "▧" : item.kind === "text" ? "T" : item.kind === "sticker" ? "✦" : item.kind === "tape" ? "▰" : "◇"}</span>
                      <b>{item.label}<small>{item.locked ? "已锁定" : `图层 ${layerItems.length - index}`}</small></b>
                      <i>{item.locked ? "锁" : "›"}</i>
                    </button>
                  )) : <p>这一页还没有元素</p>}
                </div>
              </aside>
            )}

            {isVersionDrawerOpen && (
              <aside className="canvas-drawer version-drawer" aria-label="页面版本历史">
                <header><div><small>PAGE HISTORY</small><b>页面版本</b></div><button type="button" onClick={() => setIsVersionDrawerOpen(false)} aria-label="关闭版本历史">×</button></header>
                <button type="button" className="save-version-button" onClick={() => void createPageVersion("手动保存")}>＋ 保存当前版本</button>
                <div className="version-list">
                  {pageVersions.length ? pageVersions.map((version) => (
                    <article key={version.id}>
                      <div>{version.preview ? <img src={version.preview} alt="" /> : <span>拾</span>}</div>
                      <p><b>{version.label}</b><small>{new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(version.createdAt)}</small></p>
                      <button type="button" onClick={() => void restorePageVersion(version)}>恢复</button>
                    </article>
                  )) : <p className="empty-version">套用模板、一键成页或手动保存后，会在这里留下可恢复版本。</p>}
                </div>
              </aside>
            )}
          </div>
        </section>

        <aside className="asset-panel" aria-label="素材和样式">
          <div className="panel-tabs">
            <button type="button" className={panelTab === "stickers" ? "active" : ""} onClick={() => setPanelTab("stickers")}>素材</button>
            <button type="button" className={panelTab === "templates" ? "active" : ""} onClick={() => setPanelTab("templates")}>模板</button>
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
                <div className="section-title"><span>材质贴纸</span><small>和纸 · PET · 合成纸</small></div>
                <div className="craft-material-grid">
                  {CRAFT_MATERIALS.map((material) => (
                    <button type="button" key={material.id} className={`craft-material-card finish-${material.finish}`} onClick={() => void addCraftMaterial(material.id)} aria-label={`添加${material.name}`}>
                      <i style={{
                        backgroundImage: `url(${CRAFT_MATERIAL_ATLAS})`,
                        backgroundSize: "300% 400%",
                        backgroundPosition: `${material.column * 50}% ${material.row * (100 / 3)}%`,
                      }} />
                      <span><b>{material.name}</b><small>{material.note}</small></span>
                    </button>
                  ))}
                </div>
                <p className="material-guide">和纸会透出底色，PET 保留雾光或镭射反射，合成纸与书写纸则拥有更厚的白边和纸面阴影。</p>
              </section>
              <section className="panel-section">
                <div className="section-title"><span>生活小物贴纸</span><small>16 款 · 原创印刷感</small></div>
                <div className="atlas-sticker-grid">
                  {LIFESTYLE_STICKERS.map((sticker) => (
                    <button type="button" key={sticker.id} onClick={() => void addLifestyleSticker(sticker.id)} aria-label={`添加${sticker.name}`} title={sticker.name}>
                      <i style={{
                        backgroundImage: `url(${LIFESTYLE_STICKER_ATLAS})`,
                        backgroundSize: "400% 400%",
                        backgroundPosition: `${sticker.column * (100 / 3)}% ${sticker.row * (100 / 3)}%`,
                      }} />
                    </button>
                  ))}
                </div>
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
                <div className="section-title"><span>快捷符号</span><small>20 款 · 轻量点缀</small></div>
                <div className="sticker-grid">
                  {STICKERS.map((sticker) => (
                    <button type="button" key={sticker} onClick={() => addSticker(sticker)} aria-label={`添加贴纸 ${sticker}`}>{sticker}</button>
                  ))}
                </div>
              </section>
              <section className="panel-section tape-section">
                <div className="section-title"><span>纸胶带</span><small>12 款 · 彩波点点</small></div>
                <div className="tape-library">
                  {TAPE_STYLES.map((tape) => (
                    <button type="button" key={tape.id} className={`tape-swatch ${tape.id}`} style={{ backgroundColor: tape.color, backgroundImage: tape.preview, backgroundSize: tape.pattern.includes("dot") ? "18px 18px" : undefined }} onClick={() => addTape(tape.id)}>{tape.name}</button>
                  ))}
                </div>
              </section>
            </>
          ) : panelTab === "templates" ? (
            <>
              <section className="panel-section template-intro">
                <small>LAYOUT NOTES</small>
                <h2>从一张好看的纸页开始</h2>
                <p>十二套版式与十二种纸张一一对应；每套都有可替换的示例照片和不同材质的贴纸层次。</p>
                <button type="button" className="auto-journal-entry" onClick={openAutoJournal}><span>✦</span><b>用 3–6 张照片一键成页</b><small>自动裁图、排版并加入真人手帐质感</small></button>
              </section>
              <section className="panel-section">
                <div className="section-title"><span>灵感版式</span><small>点击套用</small></div>
                <div className="template-grid">
                  {PAGE_TEMPLATES.map((template, index) => (
                    <button type="button" key={template.id} className={`template-card template-${template.id}`} onClick={() => void applyPageTemplate(template.id)}>
                      <span className="template-sheet" style={{
                        backgroundColor: PAPER_STYLES.find((paper) => paper.id === template.paper)?.base,
                        backgroundImage: PAPER_STYLES.find((paper) => paper.id === template.paper)?.preview,
                      }}>
                        <i style={{ backgroundColor: template.accent }} />
                        <b>{String(index + 1).padStart(2, "0")}</b>
                        <em>{template.name.slice(0, 2)}</em>
                      </span>
                      <span><b>{template.name}</b><small>{template.note}</small></span>
                    </button>
                  ))}
                </div>
              </section>
              <section className="panel-section template-tip"><b>小提醒</b><p>选中示例照片点“换”即可替换；抠图贴纸适合放在照片边缘或留白处。版式会替换当前页。</p></section>
            </>
          ) : (
            <>
              <section className="panel-section selection-card">
                <div className="section-title"><span>{selectedLabel}</span><small>元素设置</small></div>
                <div className="object-actions">
                  <button type="button" onClick={() => void duplicateActive()}><span>⧉</span>复制</button>
                  {selectedKind === "photo" && <button type="button" onClick={openPhotoReplacement}><span>↻</span>换图</button>}
                  {selectedKind === "photo" && <button type="button" onClick={cropActive}><span>⌑</span>裁剪</button>}
                  <button type="button" className={selectedLocked ? "active" : ""} onClick={toggleLock}><span>{selectedLocked ? "解" : "锁"}</span>{selectedLocked ? "解锁" : "锁定"}</button>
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
                      <small><b>{font.label}</b>{font.mood}<i>{font.license}</i></small>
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
                <p className="panel-help">品牌宋体按 OFL 1.1 随项目加载；仍支持导入 TTF、OTF、WOFF、WOFF2。</p>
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
                <p className="panel-help">纸纹由本地画布生成，换页、撤销和导出时都会保留。顶部可分别导出高清原图或带环境效果的实拍感图片。</p>
              </section>
              <section className="panel-section">
                <div className="section-title"><span>云端保险箱</span><small>跨设备 · 长期保存</small></div>
                {initialUser ? (
                  <div className={`cloud-storage-card cloud-${cloudStatus}`}>
                    <div className="cloud-account">
                      <span>{(initialUser.name || initialUser.email).slice(0, 1).toUpperCase()}</span>
                      <div><b>{initialUser.name || initialUser.email.split("@")[0]}</b><small>{initialUser.email}</small></div>
                      <i title={cloudStatusLabel[cloudStatus]} />
                    </div>
                    <p className="cloud-storage-status">
                      <b>{cloudStatusLabel[cloudStatus]}</b>
                      {cloudError || (cloudBackup
                        ? `上次云端保存 ${new Date(cloudBackup.updatedAt).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })} · ${formatBytes(cloudBackup.byteSize)}`
                        : "首次同步会自动建立个人云端备份")}
                    </p>
                    {cloudStatus === "conflict" ? (
                      <div className="cloud-conflict-actions">
                        <button type="button" onClick={() => void cloudRestoreRef.current()}>使用云端版本</button>
                        <button type="button" className="primary" onClick={() => void syncCloudNow(true)}>保留本机版本</button>
                      </div>
                    ) : (
                      <div className="cloud-data-actions">
                        <button type="button" disabled={cloudStatus === "uploading" || cloudStatus === "checking"} onClick={() => void syncCloudNow(true)}>立即同步</button>
                        <button type="button" disabled={!cloudBackup || cloudStatus === "uploading"} onClick={() => void cloudRestoreRef.current()}>恢复云端</button>
                      </div>
                    )}
                    <a className="cloud-signout" href="/signout-with-chatgpt?return_to=/">退出当前账号</a>
                  </div>
                ) : (
                  <div className="cloud-storage-card cloud-anonymous">
                    <b>登录后自动保存到云端</b>
                    <p>未登录时仍会保存在这台设备；登录后会建立只属于你的备份，并可在其他电脑继续编辑。</p>
                    <a href="/signin-with-chatgpt?return_to=/">登录账号并同步</a>
                  </div>
                )}
                <p className="panel-help">云端数据按账号隔离；手帐版本信息保存在数据库，照片与字体保存在专用对象存储。</p>
              </section>
              <section className="panel-section">
                <div className="section-title"><span>本机数据</span><small>迁移 · 防丢失</small></div>
                {storageHealth && (
                  <div className="storage-health">
                    <div><span>本机已用</span><b>{formatBytes(storageHealth.usage)}<small> / {formatBytes(storageHealth.quota)}</small></b></div>
                    <i><span style={{ width: `${Math.min(100, storageHealth.quota ? storageHealth.usage / storageHealth.quota * 100 : 0)}%` }} /></i>
                    <p>{storageHealth.persisted ? (isDesktopApp ? "数据已持久保存到本机数据库" : "浏览器已允许长期保留这些数据") : "建议定期下载完整备份，避免浏览器清理本地数据"}</p>
                    {!storageHealth.persisted && !isDesktopApp && <button type="button" onClick={() => void requestPersistentStorage()}>申请长期保留</button>}
                  </div>
                )}
                <div className="data-actions">
                  <button type="button" onClick={() => void exportBackup()}>↓ 备份全部手帐</button>
                  <button type="button" onClick={() => void restoreDesktopBackup()}>↑ 恢复备份</button>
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

      {isAutoJournalOpen && (
        <div className="auto-journal-backdrop" role="presentation">
          <section className="auto-journal-dialog" role="dialog" aria-modal="true" aria-labelledby="auto-journal-title">
            <header className="auto-journal-heading">
              <div>
                <small>PHOTO TO REAL JOURNAL</small>
                <h2 id="auto-journal-title">多图一键生成真人手帐</h2>
                <p>先理解每张照片，再智能决定主图、贴纸、叙事顺序、留白与逐图文案；文字会跟随对应照片灵活避让。</p>
              </div>
              <button type="button" onClick={closeAutoJournal} disabled={isGeneratingAutoJournal} aria-label="关闭一键成页">×</button>
            </header>

            <div className="auto-journal-body">
              <div className="auto-journal-photos">
                {autoJournalCandidates.length > 0 ? <>
                <div className="journal-proof">
                  {autoJournalCandidates.find(item => item.id === selectedCandidateId)?.sheets.map((sheet,index) =>
                    <img src={sheet.preview} key={index} alt={"成片预览 第 " + (index+1) + " 页"} />)}
                </div>
                <button className="journal-reselect" type="button" disabled={isGeneratingAutoJournal} onClick={()=>{setAutoJournalCandidates([]);setGenerationMessage("");}}>重新选择照片</button>
                </> : <>
                <div className="auto-journal-step"><span>01</span><div><b>选择照片</b><small>一次选择 3–6 张，生成后仍可逐张替换</small></div></div>
                {autoJournalPhotos.length > 0 ? (
                  <div className="auto-photo-grid" aria-label={`已选择 ${autoJournalPhotos.length} 张照片`}>
                    {autoJournalPhotos.map((photo, index) => (
                      <figure key={photo.id}>
                        <img src={photo.dataUrl} alt={`待生成照片 ${index + 1}`} />
                        <figcaption>{String(index + 1).padStart(2, "0")}</figcaption>
                        {autoJournalVision[photo.id] && (
                          <span className="auto-photo-insight" title={autoJournalVision[photo.id].summary}>
                            <b>{autoJournalVision[photo.id].scene}</b>
                            <small>{autoJournalVision[photo.id].subjects.slice(0, 2).join(" · ") || autoJournalVision[photo.id].activity || "已识别主体"}</small>
                          </span>
                        )}
                        <button type="button" onClick={() => removeAutoJournalPhoto(photo.id)} disabled={isGeneratingAutoJournal} aria-label={`移除第 ${index + 1} 张照片`}>×</button>
                      </figure>
                    ))}
                    {autoJournalPhotos.length < 6 && (
                      <button type="button" className="auto-photo-add" onClick={() => autoJournalInputRef.current?.click()} disabled={isGeneratingAutoJournal}><span>＋</span><small>重选 3–6 张</small></button>
                    )}
                  </div>
                ) : (
                  <button type="button" className="auto-photo-picker" onClick={() => autoJournalInputRef.current?.click()}>
                    <span>▧</span><b>选择 3–6 张生活照片</b><small>支持 JPG、PNG、WEBP · 可选云端识图，排版与原图保存在本机</small>
                  </button>
                )}
                <p className={`auto-photo-count ${autoJournalPhotos.length >= 3 ? "ready" : ""}`}><b>{autoJournalPhotos.length}</b> / 6 张{autoJournalPhotos.length > 0 && autoJournalPhotos.length < 3 ? ` · 至少还需要 ${3 - autoJournalPhotos.length} 张` : autoJournalPhotos.length >= 3 ? " · 可以生成" : ""}</p>
                </>}
              </div>

              <div className="auto-journal-settings">
                <div className="auto-journal-step"><span>02</span><div><b>选择氛围</b><small>系统会自动匹配纸张、素材和排版节奏</small></div></div>
                <div className="auto-mood-grid">
                  {AUTO_JOURNAL_MOODS.map((mood) => (
                    <button type="button" key={mood.id} className={`auto-mood-card mood-${mood.id} ${autoJournalMood === mood.id ? "active" : ""}`} onClick={() => chooseAutoJournalMood(mood.id)} disabled={isGeneratingAutoJournal}>
                      <i style={{ backgroundColor: mood.accent }} />
                      <span><b>{mood.name}</b><small>{mood.note}</small></span>
                    </button>
                  ))}
                </div>

                <label className="auto-title-field" htmlFor="auto-journal-page-title">
                  <span>标题线索</span>
                  <input id="auto-journal-page-title" maxLength={22} value={autoJournalTitle} disabled={isGeneratingAutoJournal} onChange={(event) => { setAutoJournalCandidates([]); setAutoJournalTitle(event.target.value); }} placeholder="给这一页取个名字" />
                </label>

                <label className="auto-context-field" htmlFor="auto-journal-context">
                  <span>这组照片讲什么 <small>可选，能让文案更准确</small></span>
                  <textarea id="auto-journal-context" maxLength={160} rows={3} value={autoJournalContext} disabled={isGeneratingAutoJournal} onChange={(event) => { setAutoJournalCandidates([]); setAutoJournalContext(event.target.value); }} placeholder="例如：周末在海边散步，傍晚喝了咖啡。留空时只写氛围，不猜照片内容。" />
                </label>

                <div className="auto-smart-options" aria-label="智能生成选项">
                  <label>
                    <input type="checkbox" checked={autoJournalGenerateCopy} disabled={isGeneratingAutoJournal} onChange={(event) => { setAutoJournalCandidates([]); setAutoJournalGenerateCopy(event.target.checked); }} />
                    <span><b>生成逐图文案</b><small>结合视觉理解，为每张照片写对应内容并串成整页叙事</small></span>
                  </label>
                  <label>
                    <input type="checkbox" checked={autoJournalAllowSticker} disabled={isGeneratingAutoJournal} onChange={(event) => { setAutoJournalCandidates([]); setAutoJournalAllowSticker(event.target.checked); }} />
                    <span><b>自动制作照片贴纸</b><small>只挑适合的一张，本机抠图</small></span>
                  </label>
                  <label className="auto-vision-option">
                    <input type="checkbox" checked={autoJournalUseVision} disabled={isGeneratingAutoJournal} onChange={(event) => {
                      setAutoJournalUseVision(event.target.checked);
                      setAutoJournalCandidates([]);
                      setAutoJournalVision({});
                      setAutoJournalVisionMode("idle");
                      autoJournalProfilesRef.current = [];
                    }} />
                    <span><b>理解照片内容（Qwen）</b><small>生成方案时上传压缩副本，识别场景、主体、文字与裁图焦点；未配置 Key 自动回退本地分析</small></span>
                  </label>
                </div>
                {autoJournalVisionMode !== "idle" && (
                  <p className={`auto-vision-state ${autoJournalVisionMode}`}>
                    {autoJournalVisionMode === "qwen"
                      ? `✓ 已识别 ${Object.keys(autoJournalVision).length} 张照片的可见内容`
                      : "当前未调用 Qwen，正在使用本地颜色、明暗与视觉重心"}
                  </p>
                )}

                {autoJournalCandidates.length > 0 && (
                  <div className="auto-plan-choices" aria-label="选择版式方案">
                    <div className="auto-journal-step"><span>03</span><div><b>挑一个版式</b><small>成片预览 · 双页方案会在当前页后插入续页</small></div></div>
                    <div className="auto-plan-grid">
                      {autoJournalCandidates.map((candidate) => (
                        <button type="button" key={candidate.id} className={selectedCandidateId === candidate.id ? "active" : ""} onClick={() => setSelectedCandidateId(candidate.id)} disabled={isGeneratingAutoJournal}>
                          <span className="plan-paper">
                            <img src={candidate.sheets[0].preview} alt="" />
                          </span>
                          <span><b>{candidate.name}</b><small>{candidate.sheets.length} 页 · {candidate.note}</small></span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {generationMessage && (autoJournalCandidates.length > 0 || generationMessage.startsWith("未能")) && <p role="status" className="journal-generation-message">{generationMessage}</p>}
                <div className="auto-generate-summary">
                  <span>03</span>
                  <p><b>{isGeneratingAutoJournal ? "正在智能成页" : autoJournalCandidates.length ? "方案已准备好" : "先生成可选方案"}</b><small>{autoJournalStatus || (autoJournalCandidates.length ? "选中方案后再应用；原页面会自动保存为可恢复版本。" : "照片、文字、贴纸和胶带都会保持独立图层。")}</small></p>
                  <button type="button" onClick={() => void (autoJournalCandidates.length ? applyAutoJournalCandidate() : prepareAutoJournalCandidates())} disabled={autoJournalPhotos.length < 3 || autoJournalPhotos.length > 6 || isGeneratingAutoJournal}>
                    {isGeneratingAutoJournal ? <><i />处理中…</> : autoJournalCandidates.length ? <>✓ 应用所选方案</> : <>✦ 生成 3 个版式方案</>}
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {isDesktopSettingsOpen && isDesktopApp && (
        <div className="settings-dialog-backdrop" role="presentation">
          <section className="settings-dialog" role="dialog" aria-modal="true" aria-labelledby="desktop-settings-title">
            <header className="settings-dialog-heading">
              <div>
                <small>只需配置一次</small>
                <h2 id="desktop-settings-title">AI 模型与本机数据</h2>
                <p>Key 由 Windows 系统加密保存，不会写入手帐、备份或导出图片。</p>
              </div>
              <button type="button" className="dialog-close" onClick={() => setIsDesktopSettingsOpen(false)} aria-label="关闭设置">×</button>
            </header>

            {desktopModelSettings ? (
              <div className="settings-dialog-content">
                {!desktopModelSettings.encryptionAvailable && (
                  <div className="settings-warning">当前 Windows 凭据加密不可用。为了安全，拾页不会明文保存 API Key。</div>
                )}

                <section className="model-setting-card">
                  <div className="model-setting-title">
                    <span>01</span>
                    <div><b>识图模型</b><small>理解每张照片的主体、场景、细节与裁图焦点</small></div>
                    <em className={desktopModelSettings.vision.hasKey ? "ready" : ""}>{desktopModelSettings.vision.hasKey ? "已保存 Key" : "未配置"}</em>
                  </div>
                  <label><span>服务地址</span><input value={desktopModelSettings.vision.endpoint} onChange={(event) => setDesktopModelSettings((current) => current ? ({ ...current, vision: { ...current.vision, endpoint: event.target.value } }) : current)} /></label>
                  <label><span>模型名称</span><input value={desktopModelSettings.vision.model} onChange={(event) => setDesktopModelSettings((current) => current ? ({ ...current, vision: { ...current.vision, model: event.target.value } }) : current)} /></label>
                  <label><span>API Key</span><input type="password" autoComplete="off" value={visionApiKeyDraft} placeholder={desktopModelSettings.vision.hasKey ? "已加密保存；留空则保持不变" : "请输入识图服务的 API Key"} onChange={(event) => setVisionApiKeyDraft(event.target.value)} /></label>
                  <div className="model-setting-actions">
                    <button type="button" disabled={Boolean(desktopSettingsBusy)} onClick={() => void testDesktopModel("vision")}>{desktopSettingsBusy === "vision" ? "正在测试…" : "测试识图连接"}</button>
                    {desktopModelSettings.vision.hasKey && <button type="button" className="text-action" disabled={Boolean(desktopSettingsBusy)} onClick={() => void clearDesktopModelKey("vision")}>清除 Key</button>}
                  </div>
                </section>

                <section className="model-setting-card">
                  <div className="model-setting-title">
                    <span>02</span>
                    <div><b>文案与排版模型</b><small>把识图结果变成逐图文案、叙事顺序和版式方案</small></div>
                    <em className={desktopModelSettings.planner.hasKey ? "ready" : ""}>{desktopModelSettings.planner.hasKey ? "已保存 Key" : "未配置"}</em>
                  </div>
                  <label><span>服务地址</span><input value={desktopModelSettings.planner.endpoint} onChange={(event) => setDesktopModelSettings((current) => current ? ({ ...current, planner: { ...current.planner, endpoint: event.target.value } }) : current)} /></label>
                  <label><span>模型名称</span><input value={desktopModelSettings.planner.model} onChange={(event) => setDesktopModelSettings((current) => current ? ({ ...current, planner: { ...current.planner, model: event.target.value } }) : current)} /></label>
                  <label><span>API Key</span><input type="password" autoComplete="off" value={plannerApiKeyDraft} placeholder={desktopModelSettings.planner.hasKey ? "已加密保存；留空则保持不变" : "请输入文案服务的 API Key"} onChange={(event) => setPlannerApiKeyDraft(event.target.value)} /></label>
                  <div className="model-setting-actions">
                    <button type="button" disabled={Boolean(desktopSettingsBusy)} onClick={() => void testDesktopModel("planner")}>{desktopSettingsBusy === "planner" ? "正在测试…" : "测试文案连接"}</button>
                    {desktopModelSettings.planner.hasKey && <button type="button" className="text-action" disabled={Boolean(desktopSettingsBusy)} onClick={() => void clearDesktopModelKey("planner")}>清除 Key</button>}
                  </div>
                </section>

                <div className={`settings-result ${desktopSettingsMessage ? "visible" : ""}`} role="status">{desktopSettingsMessage || "配置完成后，多图生成会自动使用这两项能力。"}</div>

                <div className="desktop-data-card">
                  <div>
                    <b>本机数据</b>
                    <small>手帐与配置保存在本机；API Key 不会进入备份。</small>
                    {desktopSystemStatus && (
                      <small>
                        v{desktopSystemStatus.version} · 离线抠图模型{desktopSystemStatus.offlineCutoutModel.available ? `已内置（${formatBytes(desktopSystemStatus.offlineCutoutModel.bytes)}）` : "缺失"} · 自动备份 {desktopSystemStatus.automaticBackupCount} 份
                      </small>
                    )}
                  </div>
                  <div>
                    <button type="button" onClick={() => void window.shiyueDesktop?.system.openDataDirectory()}>打开数据目录</button>
                    <button type="button" onClick={() => void exportBackup()}>备份全部</button>
                    <button type="button" onClick={() => void restoreDesktopBackup()}>恢复备份</button>
                  </div>
                </div>

                <details className="journal-trash" onToggle={event => { if (event.currentTarget.open) void refreshTrash(); }}>
                  <summary>回收站与恢复前快照</summary>
                  {!trash.length && <p>暂无可恢复的内容</p>}
                  {trash.map(item => <div key={item.id}>
                    <span>{item.label} · {new Date(item.removed).toLocaleString()}</span>
                    <button type="button" onClick={() => void replaceLibrary(() => window.shiyueDesktop!.storage.recover(item.id))}>
                      {item.kind === "library" ? "恢复整个库" : "放回原处"}
                    </button>
                  </div>)}
                </details>
                <footer className="settings-dialog-footer">
                  <button type="button" className="secondary" onClick={() => setIsDesktopSettingsOpen(false)}>稍后配置</button>
                  <button type="button" className="primary" disabled={Boolean(desktopSettingsBusy) || !desktopModelSettings.encryptionAvailable} onClick={() => void saveDesktopSettings()}>{desktopSettingsBusy === "save" ? "正在保存…" : "安全保存配置"}</button>
                </footer>
              </div>
            ) : (
              <div className="settings-loading">正在读取本机模型配置…</div>
            )}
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
                  <p>{modelProgress < 70 ? "首次下载开源识别模型…" : modelProgress < 92 ? "正在识别主体与边缘…" : "正在制作贴纸白边…"}</p>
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
              <p className="model-note">首次使用会下载约 42 MB 开源模型并由浏览器缓存；识别全程在本机完成，图片不会上传。</p>
            </div>
          </section>
        </div>
      )}

      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  );
}
