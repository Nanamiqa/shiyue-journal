import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/noto-serif-sc";
import "@fontsource/lxgw-wenkai";
import "@fontsource/ma-shan-zheng";
import JournalStudio from "../../app/JournalStudio";
import "../../app/globals.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <JournalStudio initialUser={null} />
  </StrictMode>,
);
