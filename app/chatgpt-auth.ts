import { headers } from "next/headers";

export type ChatGPTUser = {
  id: string;
  email: string;
  name?: string;
};

function decodeFullName(value: string | null, encoding: string | null) {
  if (!value || encoding !== "percent-encoded-utf-8") return undefined;
  try {
    return decodeURIComponent(value);
  } catch {
    return undefined;
  }
}

export async function getChatGPTUser(): Promise<ChatGPTUser | null> {
  const requestHeaders = await headers();
  const id = requestHeaders.get("oai-authenticated-user-id");
  const email = requestHeaders.get("oai-authenticated-user-email");
  if (!id || !email) return null;

  return {
    id,
    email,
    name: decodeFullName(
      requestHeaders.get("oai-authenticated-user-full-name"),
      requestHeaders.get("oai-authenticated-user-full-name-encoding"),
    ),
  };
}
