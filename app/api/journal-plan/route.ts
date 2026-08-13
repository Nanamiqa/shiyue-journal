import {
  isJournalPlanRequest,
  normalizeJournalPlan,
  type JournalPlanRequest,
} from "../../autoJournalProtocol";

export const runtime = "edge";

const SYSTEM_PROMPT = `你是一位擅长韩式生活手帐的版式策划。用户会给你一组照片的文字化视觉档案，而不是原图。
请只输出一个合法 json 对象，不要输出 Markdown、解释或代码围栏。

目标：让同一批照片形成自然、非网格化、像真人拼贴的单页手帐。你只决定语义关系，不输出像素坐标，坐标由本地约束排版器计算。

JSON 格式必须严格如下：
{
  "version": 1,
  "layoutStyle": "asymmetric|airy|story|collage",
  "title": "不超过22个中文字符",
  "subtitle": "不超过42个英文字符",
  "notes": ["30至60个中文字符的整页叙事上半段", "30至60个中文字符的整页叙事下半段"],
  "photos": [{
    "id": "必须原样使用输入照片id",
    "role": "hero|support|detail|sticker",
    "region": "top-left|top-right|middle-left|center|middle-right|bottom-left|bottom-right",
    "size": "large|medium|small",
    "treatment": "warm|cool|neutral",
    "caption": "与该照片内容一一对应的手写文案",
    "captionPlacement": "auto|above|below|left|right",
    "anchorTo": "贴纸可填写其依附的照片id，否则为空字符串"
  }],
  "decorationDensity": "light|medium"
}

规则：
1. 每张输入照片必须且只能出现一次，必须有且仅有一个 hero。
2. 最多选择一个 sticker，且只有 cutoutScore >= 0.48 才能选；其余照片不能遗漏。
3. 根据横竖比例、视觉焦点、明暗、色彩和 semantic 中的可见内容分配角色与区域，避免所有照片同尺寸、同方向或均匀宫格。semantic.confidence 较低时降低其权重。
4. semantic 是视觉模型对原图的受限描述。每张照片的 caption 必须只结合该照片自己的 summary、scene、activity、subjects、details、visibleText 和 timeOfDay 来写，至少包含一项能区别于其他照片的具体可见细节，不能写成“记录美好、今日份快乐、生活碎片”等通用套话。confidence 较低时只写确定的视觉感受，不得虚构人物关系、精确地点、食物或事件。
5. titleHint 非空时优先保留其意思；generateCopy=false 时原样返回 titleHint，并将所有 caption 置为空字符串，不创作逐图文案。
6. caption 长度按角色变化：hero 34–58 字，support 22–42 字，detail 12–28 字，sticker 0–16 字。caption 要像翻看照片时顺手写下的自然句子，不要把视觉标签机械罗列出来。
7. captionPlacement 只表达文案相对照片的优先方位：根据 region 推测留白，避免全部选择 below；本地排版器可以为避让碰撞调整它。
8. notes 要把整组照片串成连贯的两段小叙事，使用各照片共享或递进的视觉线索，不要重复 caption，也不要只写一句口号。subtitle 使用简短英文。
9. mood 文案风格：cream 是轻柔韩系日常与小确幸；cool 是清淡、短句、留白；vintage 是克制怀旧、像旧票据旁的随记；travel 是行程片段、地点线索与途中观察，但仍不得虚构未识别事实。`;

function safeStringifyRequest(request: JournalPlanRequest) {
  return JSON.stringify({
    mood: request.mood,
    date: request.date,
    context: request.context,
    titleHint: request.titleHint,
    generateCopy: request.generateCopy,
    allowSticker: request.allowSticker,
    photos: request.photos.map((photo) => ({
      id: photo.id,
      aspect: Number(photo.aspect.toFixed(3)),
      orientation: photo.orientation,
      brightness: Number(photo.brightness.toFixed(3)),
      saturation: Number(photo.saturation.toFixed(3)),
      contrast: Number(photo.contrast.toFixed(3)),
      warmth: Number(photo.warmth.toFixed(3)),
      palette: photo.palette,
      focus: {
        x: Number(photo.focus.x.toFixed(3)),
        y: Number(photo.focus.y.toFixed(3)),
        confidence: Number(photo.focus.confidence.toFixed(3)),
      },
      subjectArea: Number(photo.subjectArea.toFixed(3)),
      edgeTouches: photo.edgeTouches,
      cutoutScore: Number(photo.cutoutScore.toFixed(3)),
      semantic: photo.semantic ? {
        summary: photo.semantic.summary,
        scene: photo.semantic.scene,
        activity: photo.semantic.activity,
        subjects: photo.semantic.subjects,
        details: photo.semantic.details,
        moodTags: photo.semantic.moodTags,
        visibleText: photo.semantic.visibleText,
        peopleCount: photo.semantic.peopleCount,
        timeOfDay: photo.semantic.timeOfDay,
        cropFocus: photo.semantic.cropFocus,
        primarySubjectBox: photo.semantic.primarySubjectBox,
        stickerSubjects: photo.semantic.stickerSubjects,
        confidence: photo.semantic.confidence,
        source: photo.semantic.source,
      } : undefined,
    })),
  });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "请求格式无效" }, { status: 400 });
  }
  if (!isJournalPlanRequest(body)) {
    return Response.json({ error: "照片档案或生成参数无效" }, { status: 400 });
  }

  const runtimeEnv = (request as Request & { env?: Record<string, string | undefined> }).env;
  const apiKey = runtimeEnv?.DEEPSEEK_API_KEY ?? process.env.DEEPSEEK_API_KEY;
  if (!apiKey) {
    return Response.json({ code: "AI_NOT_CONFIGURED" }, { status: 503 });
  }

  try {
    const timeout = AbortSignal.timeout(28_000);
    const response = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: runtimeEnv?.DEEPSEEK_MODEL ?? process.env.DEEPSEEK_MODEL ?? "deepseek-v4-flash",
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: `请根据以下 json 照片档案生成版式方案：\n${safeStringifyRequest(body)}` },
        ],
        response_format: { type: "json_object" },
        max_tokens: 2400,
        thinking: { type: "disabled" },
      }),
      signal: timeout,
    });
    if (!response.ok) {
      const detail = await response.text();
      console.error("DeepSeek journal plan failed", response.status, detail.slice(0, 500));
      return Response.json({ code: "AI_UPSTREAM_ERROR" }, { status: 502 });
    }
    const payload = await response.json() as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) return Response.json({ code: "AI_EMPTY_RESPONSE" }, { status: 502 });
    const fallback = {
      version: 1 as const,
      layoutStyle: "asymmetric" as const,
      title: body.titleHint,
      subtitle: "",
      notes: ["", ""] as [string, string],
      photos: body.photos.map((photo, index) => ({
        id: photo.id,
        role: index === 0 ? "hero" as const : "support" as const,
        region: index % 2 === 0 ? "top-left" as const : "bottom-right" as const,
        size: index === 0 ? "large" as const : "medium" as const,
        treatment: "neutral" as const,
        caption: "",
        captionPlacement: "auto" as const,
      })),
      decorationDensity: "light" as const,
    };
    const plan = normalizeJournalPlan(JSON.parse(content), body, fallback);
    return Response.json({ plan }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("DeepSeek journal planning error", error);
    return Response.json({ code: "AI_REQUEST_FAILED" }, { status: 502 });
  }
}
