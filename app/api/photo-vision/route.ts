import {
  isPhotoVisionRequest,
  normalizePhotoVisionResponse,
} from "../../photoVisionProtocol";

export const runtime = "edge";

const VISION_ENDPOINT = "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions";
const VISION_PROMPT = `你是生活手帐照片分析器。请逐张观察输入照片，只描述画面中可以直接看到的内容，并输出一个合法 JSON 对象。

不要猜测人物身份、关系、精确地点、品牌、隐私属性或画面之外的故事。看不清时使用空字符串、空数组或较低 confidence。cropFocus 和 primarySubjectBox 的坐标都按整张图片归一化到 0 到 1，原点在左上角。

JSON 格式必须严格为：
{
  "photos": [{
    "id": "输入中紧邻图片的照片ID，必须原样返回",
    "summary": "不超过50字的客观画面摘要",
    "scene": "不超过12字的场景，如室内桌面、街道、公园",
    "activity": "不超过18字的可见活动；没有则为空",
    "subjects": ["最多6个可见主体"],
    "details": ["最多5条适合写进手帐的客观细节，如光线、颜色、小物、姿态、天气痕迹；每条不超过18字"],
    "moodTags": ["最多5个视觉氛围词"],
    "visibleText": ["最多4段清晰可辨的原图文字"],
    "peopleCount": 0,
    "timeOfDay": "unknown|morning|day|evening|night",
    "cropFocus": {"x": 0.5, "y": 0.5, "confidence": 0.8},
    "primarySubjectBox": {"x": 0.2, "y": 0.1, "width": 0.5, "height": 0.7},
    "stickerSubjects": [{"label": "适合抠成贴纸的完整主体", "score": 0.8}],
    "confidence": 0.8
  }]
}

每张输入图片必须且只能返回一次。details 要具体区分照片，不能只写“温馨、日常、好看”等空泛评价；没有合适抠图主体时 stickerSubjects 返回空数组。只输出 JSON。`;

function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ code: "VISION_FORBIDDEN" }, { status: 403 });
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > 7_500_000) {
    return Response.json({ code: "VISION_PAYLOAD_TOO_LARGE" }, { status: 413 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "请求格式无效" }, { status: 400 });
  }
  if (!isPhotoVisionRequest(body)) {
    return Response.json({ error: "待识别照片无效" }, { status: 400 });
  }

  const runtimeEnv = (request as Request & { env?: Record<string, string | undefined> }).env;
  const apiKey = runtimeEnv?.DASHSCOPE_API_KEY ?? process.env.DASHSCOPE_API_KEY;
  if (!apiKey) return Response.json({ code: "VISION_NOT_CONFIGURED" }, { status: 503 });

  const content = [
    { type: "text", text: VISION_PROMPT },
    ...body.photos.flatMap((photo, index) => [
      { type: "text", text: `照片 ${index + 1} 的照片ID：${photo.id}` },
      { type: "image_url", image_url: { url: photo.imageDataUrl } },
    ]),
  ];

  try {
    const response = await fetch(VISION_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: runtimeEnv?.QWEN_VL_MODEL ?? process.env.QWEN_VL_MODEL ?? "qwen3-vl-flash",
        messages: [{ role: "user", content }],
        response_format: { type: "json_object" },
        enable_thinking: false,
      }),
      signal: AbortSignal.timeout(35_000),
    });
    if (!response.ok) {
      console.error("Qwen photo vision failed", response.status);
      return Response.json({ code: "VISION_UPSTREAM_ERROR" }, { status: 502 });
    }
    const payload = await response.json() as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = payload.choices?.[0]?.message?.content;
    if (!rawContent) return Response.json({ code: "VISION_EMPTY_RESPONSE" }, { status: 502 });
    const analyses = normalizePhotoVisionResponse(
      JSON.parse(rawContent),
      body.photos.map((photo) => photo.id),
    );
    if (analyses.length === 0) return Response.json({ code: "VISION_INVALID_RESPONSE" }, { status: 502 });
    return Response.json({ analyses }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Qwen photo vision request failed", error instanceof Error ? error.message : "unknown error");
    return Response.json({ code: "VISION_REQUEST_FAILED" }, { status: 502 });
  }
}
