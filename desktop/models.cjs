const DEFAULT_SETTINGS = Object.freeze({
  vision: Object.freeze({
    endpoint: "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
    model: "qwen3-vl-flash",
  }),
  planner: Object.freeze({
    endpoint: "https://api.deepseek.com/chat/completions",
    model: "deepseek-chat",
  }),
});

const VISION_PROMPT = `你是生活手帐照片分析器。逐张观察输入照片，只描述画面中直接可见的内容。不要猜测身份、关系、精确地点、品牌、隐私属性或画面之外的故事。只输出合法 JSON：
{"photos":[{"id":"原样返回照片ID","summary":"不超过50字","scene":"不超过12字","activity":"不超过18字","subjects":[],"details":[],"moodTags":[],"visibleText":[],"peopleCount":0,"timeOfDay":"unknown|morning|day|evening|night","cropFocus":{"x":0.5,"y":0.5,"confidence":0.8},"primarySubjectBox":{"x":0.2,"y":0.1,"width":0.5,"height":0.7},"stickerSubjects":[{"label":"主体","score":0.8}],"confidence":0.8}]}
每张图片必须且只能返回一次；坐标归一化到 0 到 1；看不清时使用空值和较低 confidence；details 必须具体。`;

const PLANNER_PROMPT = `你是一位擅长韩式生活手帐的版式策划。输入是一组照片的结构化视觉档案。只输出合法 JSON，不输出 Markdown。
格式：{"version":1,"layoutStyle":"asymmetric|airy|story|collage","title":"不超过22字","subtitle":"不超过42个英文字符","notes":["30至60字","30至60字"],"photos":[{"id":"输入照片id","role":"hero|support|detail|sticker","region":"top-left|top-right|middle-left|center|middle-right|bottom-left|bottom-right","size":"large|medium|small","treatment":"warm|cool|neutral","caption":"只对应这张照片的自然文案","captionPlacement":"auto|above|below|left|right","anchorTo":""}],"decorationDensity":"light|medium"}。
每张照片必须且只能出现一次，只能有一个 hero，最多一个 sticker 且 cutoutScore >= 0.48。按阅读顺序返回照片，每张的 caption 只写对应 semantic 可见细节或用户主动提供的事实，主图 28–54 字，辅助照片 12–36 字，语气自然、长短有变化；不要复述同一句、编造人物关系或地点。notes 只串联故事，不重复图注。无可靠信息时宁可留白。generateCopy=false 时所有 caption 和 notes 留空。`;

const CONFIG_KEY = "settings:model-config";
const CREDENTIAL_KEYS = {
  vision: "credentials:model-vision",
  planner: "credentials:model-planner",
};
const MAX_RESPONSE_TEXT = 2_000_000;

function compact(value, fallback, limit) {
  if (typeof value !== "string") return fallback;
  const result = value.trim();
  return result ? result.slice(0, limit) : fallback;
}

function normalizeEndpoint(value, fallback) {
  const candidate = compact(value, fallback, 500);
  const url = new URL(candidate);
  const localHttp = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !localHttp) {
    throw new Error("服务地址必须使用 HTTPS；本机 localhost 可使用 HTTP");
  }
  if (url.username || url.password || url.search) throw new Error("请使用不含密钥、账号和查询参数的服务地址");
  url.hash = "";
  return url.toString();
}

function normalizeSettings(value) {
  const source = value && typeof value === "object" ? value : {};
  const vision = source.vision && typeof source.vision === "object" ? source.vision : {};
  const planner = source.planner && typeof source.planner === "object" ? source.planner : {};
  return {
    vision: {
      endpoint: normalizeEndpoint(vision.endpoint, DEFAULT_SETTINGS.vision.endpoint),
      model: compact(vision.model, DEFAULT_SETTINGS.vision.model, 120),
    },
    planner: {
      endpoint: normalizeEndpoint(planner.endpoint, DEFAULT_SETTINGS.planner.endpoint),
      model: compact(planner.model, DEFAULT_SETTINGS.planner.model, 120),
    },
  };
}

function extractMessageText(payload) {
  const content = payload?.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((item) => typeof item?.text === "string" ? item.text : "").join("");
  }
  return "";
}

function parseJsonText(text) {
  const cleaned = compact(text, "", MAX_RESPONSE_TEXT)
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "");
  if (!cleaned) throw new Error("模型没有返回内容");
  return JSON.parse(cleaned);
}

function errorResult(error) {
  if (error?.name === "TimeoutError" || error?.name === "AbortError") {
    return { ok: false, code: "TIMEOUT", message: "连接模型超时，请检查网络或稍后重试" };
  }
  const message = error instanceof Error ? error.message : "模型调用失败";
  if (/JSON|Unexpected token|模型没有返回/.test(message)) {
    return { ok: false, code: "INVALID_RESPONSE", message: "模型返回的内容格式不正确，请更换模型或重试" };
  }
  return { ok: false, code: "NETWORK", message: "无法连接模型服务，请检查地址、网络或代理" };
}

function statusError(status) {
  if (status === 401) return { ok: false, code: "INVALID_KEY", message: "API Key 无效，请重新填写" };
  if (status === 403) return { ok: false, code: "NO_PERMISSION", message: "当前账号没有该模型权限" };
  if (status === 402) return { ok: false, code: "NO_QUOTA", message: "模型账户额度不足" };
  if (status === 404) return { ok: false, code: "MODEL_NOT_FOUND", message: "模型名称或服务地址不正确" };
  if (status === 429) return { ok: false, code: "RATE_LIMITED", message: "请求过于频繁，请稍后重试" };
  return { ok: false, code: "UPSTREAM", message: `模型服务暂时不可用（${status}）` };
}

async function postCompletion(fetchImpl, config, apiKey, body, timeoutMs) {
  let response;
  try {
    response = await fetchImpl(config.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    return errorResult(error);
  }
  if (!response.ok) return statusError(response.status);
  try {
    const payload = await response.json();
    const content = extractMessageText(payload);
    return { ok: true, value: parseJsonText(content), usage: payload?.usage ?? null };
  } catch (error) {
    return errorResult(error);
  }
}

function createModelManager({ storage, safeStorage, fetchImpl = globalThis.fetch }) {
  async function encryptionAvailable() {
    if (typeof safeStorage.isAsyncEncryptionAvailable === "function") {
      return safeStorage.isAsyncEncryptionAvailable();
    }
    return safeStorage.isEncryptionAvailable();
  }

  function encryptedCredential(capability) {
    const stored = storage.get(CREDENTIAL_KEYS[capability]);
    return typeof stored === "string" && stored.length > 0 ? stored : "";
  }

  async function getApiKey(capability) {
    const encrypted = encryptedCredential(capability);
    if (!encrypted) return "";
    if (!await encryptionAvailable()) throw new Error("Windows 凭据加密当前不可用，请重新登录系统后再试");
    if (typeof safeStorage.decryptStringAsync === "function") {
      const decrypted = await safeStorage.decryptStringAsync(Buffer.from(encrypted, "base64"));
      if (decrypted.shouldReEncrypt) {
        const rotated = await safeStorage.encryptStringAsync(decrypted.result);
        storage.set(CREDENTIAL_KEYS[capability], rotated.toString("base64"));
      }
      return decrypted.result;
    }
    return safeStorage.decryptString(Buffer.from(encrypted, "base64"));
  }

  async function getSettings() {
    const settings = normalizeSettings(storage.get(CONFIG_KEY));
    return {
      ...settings,
      vision: { ...settings.vision, hasKey: Boolean(encryptedCredential("vision")) },
      planner: { ...settings.planner, hasKey: Boolean(encryptedCredential("planner")) },
      encryptionAvailable: await encryptionAvailable(),
    };
  }

  async function saveSettings(input) {
    const settings = normalizeSettings(input);
    const previous = await getSettings();
    const pendingCredentials = [];
    for (const capability of ["vision", "planner"]) {
      const nextKey = typeof input?.[capability]?.apiKey === "string" ? input[capability].apiKey.trim() : "";
      if (!nextKey) {
        if (input?.[capability]?.clearKey) pendingCredentials.push([capability,null]);
        else if (previous[capability].hasKey && previous[capability].endpoint !== settings[capability].endpoint)
          throw new Error("更换服务地址时请重新输入对应 Key，原 Key 不会发送到新地址");
        continue;
      }
      if (nextKey.length > 500) throw new Error("API Key 长度异常");
      if (!await encryptionAvailable()) throw new Error("Windows 凭据加密当前不可用，未保存 API Key");
      const encrypted = typeof safeStorage.encryptStringAsync === "function"
        ? await safeStorage.encryptStringAsync(nextKey)
        : safeStorage.encryptString(nextKey);
      pendingCredentials.push([capability, encrypted.toString("base64")]);
    }
    const entries = [[CONFIG_KEY, settings], ...pendingCredentials.map(([name, key]) => [CREDENTIAL_KEYS[name], key])];
    if (storage.commit) storage.commit(entries);
    else for (const [key, value] of entries) storage.set(key, value);
    return getSettings();
  }

  async function vision(request) {
    if (!Array.isArray(request?.photos) || request.photos.length < 1 || request.photos.length > 6) {
      return { ok: false, code: "INVALID_INPUT", message: "待识别照片无效" };
    }
    const totalLength = request.photos.reduce((sum, photo) => sum + (typeof photo?.imageDataUrl === "string" ? photo.imageDataUrl.length : 0), 0);
    if (totalLength > 7_200_000 || request.photos.some((photo) => (
      typeof photo?.id !== "string" || !/^data:image\/(?:jpeg|png|webp);base64,/i.test(photo?.imageDataUrl ?? "")
    ))) return { ok: false, code: "INVALID_INPUT", message: "照片格式或大小不符合要求" };
    const settings = await getSettings();
    const apiKey = await getApiKey("vision");
    if (!apiKey) return { ok: false, code: "NOT_CONFIGURED", message: "请先在 AI 设置中填写识图 API Key" };
    const content = [
      { type: "text", text: VISION_PROMPT },
      ...request.photos.flatMap((photo, index) => [
        { type: "text", text: `照片 ${index + 1} 的照片ID：${photo.id}` },
        { type: "image_url", image_url: { url: photo.imageDataUrl } },
      ]),
    ];
    const result = await postCompletion(fetchImpl, settings.vision, apiKey, {
      model: settings.vision.model,
      messages: [{ role: "user", content }],
      response_format: { type: "json_object" },
      enable_thinking: false,
    }, 40_000);
    if (!result.ok) return result;
    const analyses = Array.isArray(result.value?.photos) ? result.value.photos : [];
    if (analyses.length !== request.photos.length || request.photos.some(photo => !analyses.some(entry => entry?.id === photo.id && typeof entry.summary === "string"))) return { ok: false, code: "INVALID_RESPONSE", message: "识图模型没有返回照片分析" };
    return { ok: true, analyses, usage: result.usage };
  }

  async function plan(request) {
    if (!request || !Array.isArray(request.photos) || request.photos.length < 3 || request.photos.length > 6) {
      return { ok: false, code: "INVALID_INPUT", message: "照片档案或生成参数无效" };
    }
    const settings = await getSettings();
    const apiKey = await getApiKey("planner");
    if (!apiKey) return { ok: false, code: "NOT_CONFIGURED", message: "请先在 AI 设置中填写文案 API Key" };
    const result = await postCompletion(fetchImpl, settings.planner, apiKey, {
      model: settings.planner.model,
      messages: [
        { role: "system", content: PLANNER_PROMPT },
        { role: "user", content: `请根据以下照片档案生成版式方案：\n${JSON.stringify(request)}` },
      ],
      response_format: { type: "json_object" },
      max_tokens: 2400,
      temperature: 0.65,
    }, 35_000);
    if (!result.ok) return result;
    const planned = result.value?.photos;
    if (!Array.isArray(planned) || planned.length !== request.photos.length ||
        request.photos.some(photo => !photo?.id || !planned.some(entry => entry?.id === photo.id && (!request.generateCopy || (typeof entry.caption === "string" && entry.caption.trim()))))) {
      return { ok: false, code: "INVALID_RESPONSE", message: "模型未完整返回每张照片的方案" };
    }
    return { ok: true, plan: result.value, usage: result.usage };
  }

  async function test(capability) {
    if (capability === "vision") {
      const testPng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAABmJLR0QA/wD/AP+gvaeTAAABcklEQVR4nO3UMRHCABREQcLgCR/IQBAy8IGXtGnShDr0zC/eroIr3tyyb+txIes6PYBZAogTQJwA4gQQJ4A4AcQJIE4AcQKIE0CcAOIEECeAOAHECSBOAHECiBNAnADiBBAngDgBxAkgTgBxAogTQJwA4gQQJ4A4AcQJIE4AcQKIE0DcbXrAr+fjMz3hr17v+/SEEw8QJ4A4AcQJIE4AcQKIE0CcAOIEECeAOAHECSBOAHECiBNAnADiBBAngDgBxAkgTgBxAogTQJwA4gQQJ4A4AcQJIE4AcQKIE0CcAOIEECeAOAHECSBOAHECiBNAnADiBBAngDgBxAkgTgBxAogTQJwA4gQQJ4A4AcQJIE4AcQKIE0Dcsm/rMT2COR4gTgBxAogTQJwA4gQQJ4A4AcQJIE4AcQKIE0CcAOIEECeAOAHECSBOAHECiBNAnADiBBAngDgBxAkgTgBxAogTQJwA4gQQJ4A4AcQJIE4AcQKI+wKh2gu1o7ZbAgAAAABJRU5ErkJggg==";
      const result = await vision({ photos: [{ id: "connection-test", imageDataUrl: testPng }] });
      return result.ok
        ? { ok: true, message: "识图连接正常，模型可以接收图片" }
        : result;
    }
    if (capability === "planner") {
      const photos = ["one", "two", "three"].map((id, index) => ({
        id, name: id, width: 100, height: 100, aspect: 1, orientation: "square",
        brightness: 0.6, saturation: 0.3, contrast: 0.2, warmth: 0,
        palette: ["#ddd6cc", "#f4eee7"], focus: { x: 0.5, y: 0.5, confidence: 0.5 },
        subjectArea: 0.4, edgeTouches: 0, cutoutScore: index === 0 ? 0.6 : 0.3,
      }));
      const result = await plan({
        mood: "cream", date: "今天", context: "连接测试", titleHint: "日常",
        generateCopy: true, allowSticker: true, photos,
      });
      return result.ok
        ? { ok: true, message: "文案连接正常，模型可以返回结构化方案" }
        : result;
    }
    return { ok: false, code: "INVALID_INPUT", message: "未知的能力测试" };
  }

  return { getSettings, saveSettings, vision, plan, test };
}

module.exports = { createModelManager, normalizeSettings, DEFAULT_SETTINGS };
