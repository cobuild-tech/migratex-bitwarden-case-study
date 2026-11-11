import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { ScaffoldSmoke } from "@bitwarden/react-components";

import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ScaffoldSmoke />
  </StrictMode>,
);
