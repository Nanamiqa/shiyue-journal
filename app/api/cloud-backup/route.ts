import { getChatGPTUser } from "../../chatgpt-auth";
import {
  ensureCloudBackupSchema,
  findCloudBackup,
  getCloudStorage,
  saveCloudBackup,
} from "../../../db/cloudBackups";

const MAX_BACKUP_BYTES = 96 * 1024 * 1024;

function json(data: unknown, init?: ResponseInit) {
  return Response.json(data, {
    ...init,
    headers: { "Cache-Control": "no-store", ...init?.headers },
  });
}

async function objectKeyFor(ownerId: string, revision: number) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ownerId));
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `journal-backups/${hash}/revision-${revision}.shiyue.json`;
}

export async function GET(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return json({ error: "请先登录 ChatGPT 再使用云端同步" }, { status: 401 });

  try {
    const { db, bucket } = getCloudStorage();
    await ensureCloudBackupSchema(db);
    const metadata = await findCloudBackup(db, user.id);
    if (!metadata) return json({ backup: null });

    const url = new URL(request.url);
    if (url.searchParams.get("metadata") === "1") {
      return json({
        backup: {
          revision: metadata.revision,
          updatedAt: metadata.updatedAt,
          byteSize: metadata.byteSize,
          etag: metadata.etag,
        },
      });
    }

    const object = await bucket.get(metadata.objectKey);
    if (!object?.body) return json({ error: "云端备份文件暂时不可用" }, { status: 404 });
    return new Response(object.body, {
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "application/json; charset=utf-8",
        "X-Journal-Revision": String(metadata.revision),
        "X-Journal-Updated-At": String(metadata.updatedAt),
      },
    });
  } catch (error) {
    console.error("cloud backup read failed", error);
    return json({ error: "云端存储暂时不可用" }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return json({ error: "请先登录 ChatGPT 再使用云端同步" }, { status: 401 });

  const declaredSize = Number(request.headers.get("x-journal-size") ?? request.headers.get("content-length") ?? 0);
  const contentLength = Number(request.headers.get("content-length") ?? declaredSize);
  const baseRevision = Number(request.headers.get("x-journal-base-revision") ?? 0);
  if (!Number.isSafeInteger(declaredSize) || declaredSize <= 0 || declaredSize > MAX_BACKUP_BYTES) {
    return json({ error: "云端备份需小于 96 MB" }, { status: 413 });
  }
  if (!Number.isSafeInteger(baseRevision) || baseRevision < 0) {
    return json({ error: "无效的云端版本" }, { status: 400 });
  }
  if (contentLength !== declaredSize || request.headers.get("x-journal-format") !== "shiyue-journal/2" || !request.body) {
    return json({ error: "备份请求校验失败" }, { status: 400 });
  }

  try {
    const { db, bucket } = getCloudStorage();
    await ensureCloudBackupSchema(db);
    const current = await findCloudBackup(db, user.id);
    if ((current?.revision ?? 0) !== baseRevision) {
      return json({
        error: "云端已有更新版本",
        backup: current ? {
          revision: current.revision,
          updatedAt: current.updatedAt,
          byteSize: current.byteSize,
          etag: current.etag,
        } : null,
      }, { status: 409 });
    }

    const updatedAt = Date.now();
    const revision = baseRevision + 1;
    const objectKey = await objectKeyFor(user.id, revision);
    const stored = await bucket.put(objectKey, request.body, {
      httpMetadata: { contentType: "application/json; charset=utf-8" },
      customMetadata: { owner: user.id, revision: String(revision), updatedAt: String(updatedAt) },
    });
    if (stored.size > MAX_BACKUP_BYTES) {
      await bucket.delete(objectKey);
      return json({ error: "云端备份需小于 96 MB" }, { status: 413 });
    }
    const metadata = {
      revision,
      updatedAt,
      byteSize: stored.size,
      etag: stored.etag,
    };
    await saveCloudBackup(db, user.id, objectKey, metadata);
    if (current?.objectKey && current.objectKey !== objectKey) {
      await bucket.delete(current.objectKey).catch(() => undefined);
    }
    return json({ backup: metadata });
  } catch (error) {
    console.error("cloud backup write failed", error);
    return json({ error: "云端保存失败，请稍后再试" }, { status: 503 });
  }
}
