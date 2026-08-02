import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import JournalStudio from "../app/JournalStudio";
import "../app/globals.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <JournalStudio />
  </StrictMode>,
);
