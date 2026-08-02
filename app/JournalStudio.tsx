"use client";

import {
  ChangeEvent,
  MouseEvent as ReactMouseEvent,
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
  PencilBrush,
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

type CanvasJSON = Record<string, unknown>;

type JournalPage = {
  id: string;
  title: string;
  date: string;
  accent: string;
  preview?: string;
  canvas?: CanvasJSON;
  sample?: boolean;
};

type WorkspaceRecord = {
  activeId: string;
  pages: JournalPage[];
};

type JournalObject = FabricObject & {
  journalKind?: "text" | "photo" | "sticker" | "tape" | "decor";
};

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

const STICKERS = ["🌼", "🍒", "☕", "🧸", "🌿", "⭐", "🎀", "🕯️", "🍞", "🐈", "☁️", "🍋"];
const TEXT_COLORS = ["#4b382e", "#c85f48", "#7d9478", "#d39a32", "#58798e", "#9c6c7d"];
const PAPER_COLORS = ["#fbf4e8", "#f5eadc", "#f2e3e0", "#e9efe6", "#e5edf0", "#f4ecd7"];

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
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
    tx.objectStore(STORE_NAME).put(record, WORKSPACE_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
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
    padding: 5,
    transparentCorners: false,
  });
  return object;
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

function createBlankPage(canvas: Canvas, date: string) {
  canvas.backgroundColor = "#fbf4e8";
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

function createSamplePage(canvas: Canvas) {
  canvas.backgroundColor = "#fbf4e8";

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
    shadow: new Shadow({ color: "rgba(71, 47, 34, .17)", blur: 18, offsetX: 0, offsetY: 8 }),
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

  const notePaper = new Rect({
    left: 0,
    top: 0,
    width: 474,
    height: 206,
    fill: "#efe3c9",
    rx: 4,
    ry: 4,
    shadow: new Shadow({ color: "rgba(71, 47, 34, .12)", blur: 14, offsetY: 7 }),
  });
  const noteTitle = new Textbox("今天的小事", {
    left: 28,
    top: 25,
    width: 150,
    fontFamily: "Georgia, 'Songti SC', serif",
    fontSize: 20,
    fontWeight: 600,
    fill: "#5e473b",
  });
  const notes = new Textbox("01  走了一条从没走过的小路\n02  买到刚出炉的肉桂卷\n03  傍晚的风里已经有秋天了", {
    left: 30,
    top: 70,
    width: 390,
    fontFamily: "Arial, 'PingFang SC', sans-serif",
    fontSize: 16,
    lineHeight: 1.82,
    fill: "#665247",
  });
  const note = decorateObject(
    new Group([notePaper, noteTitle, notes], { left: 76, top: 510, angle: 1.2 }),
    "decor",
  );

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

  canvas.add(photo, tape, title, subtitle, datePill, coffee, tinyNote, note, flower);
  canvas.requestRenderAll();
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function objectLabel(object: JournalObject | null) {
  if (!object) return "未选择元素";
  const labels = { text: "文字", photo: "照片", sticker: "贴纸", tape: "纸胶带", decor: "装饰组合" };
  return object.journalKind ? labels[object.journalKind] : "画布元素";
}

export default function JournalStudio() {
  const canvasElementRef = useRef<HTMLCanvasElement | null>(null);
  const fabricCanvasRef = useRef<Canvas | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pagesRef = useRef<JournalPage[]>(INITIAL_PAGES);
  const activeIdRef = useRef(INITIAL_PAGES[0].id);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadingRef = useRef(false);

  const [pages, setPages] = useState<JournalPage[]>(INITIAL_PAGES);
  const [activePageId, setActivePageId] = useState(INITIAL_PAGES[0].id);
  const [saveState, setSaveState] = useState("准备画布…");
  const [tool, setTool] = useState("select");
  const [panelTab, setPanelTab] = useState<"stickers" | "style">("stickers");
  const [selectedLabel, setSelectedLabel] = useState("未选择元素");
  const [selectedColor, setSelectedColor] = useState(TEXT_COLORS[0]);
  const [selectedOpacity, setSelectedOpacity] = useState(100);
  const [toast, setToast] = useState("");

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2200);
  }, []);

  const persistCanvas = useCallback(async (canvas: Canvas) => {
    if (loadingRef.current) return;
    const id = activeIdRef.current;
    let preview: string | undefined;
    try {
      preview = canvas.toDataURL({ format: "png", multiplier: 0.18, quality: 0.74 });
    } catch {
      preview = undefined;
    }
    const canvasJson = canvas.toObject(["journalKind"]) as CanvasJSON;
    const next = pagesRef.current.map((page) =>
      page.id === id ? { ...page, canvas: canvasJson, preview } : page,
    );
    pagesRef.current = next;
    setPages(next);
    await writeWorkspace({ activeId: id, pages: next });
    setSaveState("已保存到本机");
  }, []);

  const scheduleSave = useCallback(
    (canvas: Canvas) => {
      if (loadingRef.current) return;
      setSaveState("保存中…");
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => void persistCanvas(canvas), 520);
    },
    [persistCanvas],
  );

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

    const handleSelection = () => {
      const selected = canvas.getActiveObject() as JournalObject | null;
      setSelectedLabel(objectLabel(selected));
      if (selected) {
        const fill = selected.get("fill");
        if (typeof fill === "string") setSelectedColor(fill);
        setSelectedOpacity(Math.round((selected.opacity ?? 1) * 100));
      }
    };
    const handleChange = () => scheduleSave(canvas);
    canvas.on("selection:created", handleSelection);
    canvas.on("selection:updated", handleSelection);
    canvas.on("selection:cleared", handleSelection);
    canvas.on("object:modified", handleChange);
    canvas.on("object:added", handleChange);
    canvas.on("object:removed", handleChange);
    canvas.on("text:changed", handleChange);
    canvas.on("path:created", handleChange);

    const bootstrap = async () => {
      loadingRef.current = true;
      try {
        const saved = await readWorkspace();
        if (!alive) return;
        const restoredPages = saved?.pages?.length ? saved.pages : INITIAL_PAGES;
        const restoredId = saved?.activeId && restoredPages.some((page) => page.id === saved.activeId)
          ? saved.activeId
          : restoredPages[0].id;
        pagesRef.current = restoredPages;
        activeIdRef.current = restoredId;
        setPages(restoredPages);
        setActivePageId(restoredId);
        const page = restoredPages.find((item) => item.id === restoredId) ?? restoredPages[0];
        if (page.canvas) {
          await canvas.loadFromJSON(page.canvas);
        } else if (page.sample) {
          createSamplePage(canvas);
        } else {
          createBlankPage(canvas, page.date);
        }
        canvas.requestRenderAll();
        setSaveState("已保存到本机");
      } catch {
        createSamplePage(canvas);
        setSaveState("仅在本次打开中保存");
      } finally {
        loadingRef.current = false;
        scheduleSave(canvas);
      }
    };
    void bootstrap();

    const handleKeyDown = (event: KeyboardEvent) => {
      const active = canvas.getActiveObject();
      if (!active) return;
      const target = event.target as HTMLElement | null;
      if (target?.matches("input, textarea") || (active instanceof Textbox && active.isEditing)) return;
      if (event.key === "Delete" || event.key === "Backspace") {
        canvas.remove(active);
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
      canvas.dispose();
      fabricCanvasRef.current = null;
    };
  }, [scheduleSave]);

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
    if (page.canvas) {
      await canvas.loadFromJSON(page.canvas);
    } else {
      createBlankPage(canvas, page.date);
    }
    canvas.requestRenderAll();
    loadingRef.current = false;
    setSelectedLabel("未选择元素");
    scheduleSave(canvas);
  };

  const addPage = async () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    await persistCanvas(canvas);
    const now = new Date();
    const id = `page-${now.getTime()}`;
    const newPage: JournalPage = {
      id,
      title: "新的一页",
      date: `${now.getMonth() + 1}月${now.getDate()}日 · 今天`,
      accent: PAPER_COLORS[(pagesRef.current.length + 2) % PAPER_COLORS.length],
    };
    const next = [...pagesRef.current, newPage];
    pagesRef.current = next;
    setPages(next);
    activeIdRef.current = id;
    setActivePageId(id);
    loadingRef.current = true;
    canvas.clear();
    createBlankPage(canvas, newPage.date);
    loadingRef.current = false;
    scheduleSave(canvas);
    showToast("新页面已经铺好啦");
  };

  const addText = () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    const text = decorateObject(
      new Textbox("双击写下此刻…", {
        left: 170,
        top: 320,
        width: 280,
        fontFamily: "Georgia, 'Songti SC', serif",
        fontSize: 30,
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
    const object = decorateObject(
      new Textbox(sticker, { left: 265, top: 355, width: 100, fontSize: 76, textAlign: "center" }),
      "sticker",
    );
    canvas.add(object);
    canvas.setActiveObject(object);
    canvas.requestRenderAll();
    setSelectedLabel("贴纸");
    showToast("贴纸已放到纸上");
  };

  const addTape = () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    const tape = makeTape(240, 385, -8, "#e9aa86");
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

  const handleImageUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const canvas = fabricCanvasRef.current;
    const file = event.target.files?.[0];
    if (!canvas || !file) return;
    try {
      const url = await fileToDataUrl(file);
      const image = await FabricImage.fromURL(url);
      const maxWidth = 300;
      const maxHeight = 330;
      const scale = Math.min(maxWidth / (image.width || maxWidth), maxHeight / (image.height || maxHeight), 1);
      image.set({
        left: PAGE_WIDTH / 2,
        top: PAGE_HEIGHT / 2,
        originX: "center",
        originY: "center",
        scaleX: scale,
        scaleY: scale,
        stroke: "#fffdf8",
        strokeWidth: 12 / scale,
        strokeUniform: true,
        shadow: new Shadow({ color: "rgba(63, 40, 28, .22)", blur: 18, offsetY: 9 }),
      });
      decorateObject(image, "photo");
      canvas.add(image);
      canvas.setActiveObject(image);
      canvas.requestRenderAll();
      setSelectedLabel("照片");
      setTool("photo");
      showToast("照片已放进手帐");
    } catch {
      showToast("这张图片暂时无法读取");
    } finally {
      event.target.value = "";
    }
  };

  const exportPage = () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    canvas.discardActiveObject();
    canvas.requestRenderAll();
    const dataUrl = canvas.toDataURL({ format: "png", multiplier: 2 });
    const link = document.createElement("a");
    const title = pagesRef.current.find((page) => page.id === activeIdRef.current)?.title ?? "我的手帐";
    link.download = `${title}.png`;
    link.href = dataUrl;
    link.click();
    showToast("高清图片已经导出");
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
    scheduleSave(canvas);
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

  const setPaper = (color: string) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    canvas.backgroundColor = color;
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
    const clone = await active.clone(["journalKind"]);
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
      canvas.remove(active);
      canvas.discardActiveObject();
      setSelectedLabel("未选择元素");
    }
    canvas.requestRenderAll();
    scheduleSave(canvas);
  };

  const updatePageTitle = (title: string) => {
    const next = pagesRef.current.map((page) => (page.id === activePageId ? { ...page, title } : page));
    pagesRef.current = next;
    setPages(next);
    void writeWorkspace({ activeId: activePageId, pages: next });
  };

  const activePage = pages.find((page) => page.id === activePageId) ?? pages[0];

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
          <button className="quiet-button" type="button" onClick={() => showToast("手帐只保存在这台设备上")}>本地模式</button>
          <button className="export-button" type="button" onClick={exportPage}><span>↗</span> 导出图片</button>
        </div>
      </header>

      <div className="studio-shell">
        <aside className="page-sidebar" aria-label="手帐页面">
          <div className="sidebar-heading">
            <span>我的手帐</span>
            <button type="button" className="round-add" onClick={addPage} aria-label="新建页面">＋</button>
          </div>
          <div className="journal-cover">
            <div className="cover-label">2026</div>
            <div className="cover-title">拾光集</div>
            <div className="cover-subtitle">SUMMER NOTES</div>
            <span className="cover-flower">✿</span>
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

        <section className="workspace" aria-label="手帐编辑区">
          <div className="floating-toolbar" aria-label="编辑工具">
            <button type="button" className={tool === "select" ? "active" : ""} onClick={(event) => handleToolClick(event, selectTool)}><span>↖</span><small>选择</small></button>
            <button type="button" className={tool === "text" ? "active" : ""} onClick={(event) => handleToolClick(event, addText)}><span className="letter-tool">T</span><small>文字</small></button>
            <button type="button" onClick={(event) => handleToolClick(event, () => { setPanelTab("stickers"); addSticker("🌼"); })}><span>✿</span><small>贴纸</small></button>
            <button type="button" className={tool === "photo" ? "active" : ""} onClick={() => fileInputRef.current?.click()}><span>▧</span><small>照片</small></button>
            <button type="button" className={tool === "draw" ? "active" : ""} onClick={(event) => handleToolClick(event, toggleDraw)}><span>〆</span><small>画笔</small></button>
            <button type="button" className={tool === "tape" ? "active" : ""} onClick={(event) => handleToolClick(event, addTape)}><span>▰</span><small>胶带</small></button>
            <button type="button" onClick={() => setPanelTab("style")}><span>◐</span><small>纸张</small></button>
          </div>

          <input ref={fileInputRef} className="visually-hidden" type="file" accept="image/*" onChange={handleImageUpload} />

          <div className="desk-surface">
            <div className="paper-stage">
              <span className="page-pin pin-left" aria-hidden="true" />
              <span className="page-pin pin-right" aria-hidden="true" />
              <canvas ref={canvasElementRef} aria-label="可编辑的手帐页面" />
            </div>
          </div>
          <div className="canvas-hint"><span>提示</span> 选中元素后可拖动、缩放或旋转 · 双击文字即可编辑</div>
        </section>

        <aside className="asset-panel" aria-label="素材和样式">
          <div className="panel-tabs">
            <button type="button" className={panelTab === "stickers" ? "active" : ""} onClick={() => setPanelTab("stickers")}>素材</button>
            <button type="button" className={panelTab === "style" ? "active" : ""} onClick={() => setPanelTab("style")}>样式</button>
          </div>

          {panelTab === "stickers" ? (
            <>
              <section className="panel-section import-section">
                <div className="section-title"><span>我的素材</span><small>JPG · PNG · WEBP</small></div>
                <button type="button" className="import-dropzone" onClick={() => fileInputRef.current?.click()}>
                  <span className="import-icon">＋</span>
                  <b>导入照片或贴纸</b>
                  <small>素材会保存在当前页面中</small>
                </button>
              </section>
              <section className="panel-section">
                <div className="section-title"><span>今日小物</span><small>点击添加</small></div>
                <div className="sticker-grid">
                  {STICKERS.map((sticker) => (
                    <button type="button" key={sticker} onClick={() => addSticker(sticker)} aria-label={`添加贴纸 ${sticker}`}>{sticker}</button>
                  ))}
                </div>
              </section>
              <section className="panel-section tape-section">
                <div className="section-title"><span>纸胶带</span><small>半透明</small></div>
                <button type="button" className="tape-swatch peach" onClick={addTape}>PEACH DAYS</button>
                <button type="button" className="tape-swatch leaf" onClick={() => { const canvas = fabricCanvasRef.current; if (!canvas) return; const tape = makeTape(230, 380, 5, "#8ba185"); canvas.add(tape); canvas.setActiveObject(tape); canvas.requestRenderAll(); }}>slow &amp; soft</button>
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
                <div className="section-title"><span>纸张颜色</span><small>整页背景</small></div>
                <div className="paper-grid">
                  {PAPER_COLORS.map((color, index) => (
                    <button type="button" key={color} style={{ backgroundColor: color }} onClick={() => setPaper(color)} aria-label={`纸张颜色 ${index + 1}`}><span>{index === 0 ? "原纸" : index === 1 ? "燕麦" : index === 2 ? "浅粉" : index === 3 ? "鼠尾草" : index === 4 ? "雾蓝" : "奶黄"}</span></button>
                  ))}
                </div>
              </section>
            </>
          )}
          <div className="panel-footer"><span>✦</span> 慢慢记录，也是一种抵达</div>
        </aside>
      </div>

      {toast && <div className="toast" role="status">{toast}</div>}
    </main>
  );
}
