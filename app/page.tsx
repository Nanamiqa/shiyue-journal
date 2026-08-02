import type { Metadata } from "next";
import JournalStudio from "./JournalStudio";

export const metadata: Metadata = {
  title: "拾页 · 把日子贴进纸里",
  description: "一个本地优先、可以自由拼贴照片、文字与贴纸的数字手帐。",
};

export default function Home() {
  return <JournalStudio />;
}
