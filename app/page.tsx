import type { Metadata } from "next";
import JournalStudio from "./JournalStudio";
import { getChatGPTUser } from "./chatgpt-auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "拾页 · 把日子贴进纸里",
  description: "一间安静、私密的数字拼贴手帐：收藏照片、文字、手绘贴纸与每一天的小事。",
};

export default async function Home() {
  const user = await getChatGPTUser();
  return <JournalStudio initialUser={user} />;
}
