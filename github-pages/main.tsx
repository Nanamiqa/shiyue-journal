import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/noto-sans-sc";
import "@fontsource-variable/noto-serif-sc";
import "lxgw-wenkai-webfont/lxgwwenkai-regular.css";
import JournalStudio from "../app/JournalStudio";
import "@fontsource/lxgw-wenkai/500.css";
import "@fontsource/ma-shan-zheng/400.css";
import "@fontsource/long-cang/400.css";
import "../app/globals.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <JournalStudio />
  </StrictMode>,
);
