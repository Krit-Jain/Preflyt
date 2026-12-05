import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/ibm-plex-sans/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-500.css";
import "@fontsource/ibm-plex-sans/latin-600.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import { App } from "./App.js";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/controls.css";
import "./styles/components.css";
import "./styles/charts.css";

// Apply the saved theme before the first paint to avoid a flash.
const saved =
  new URLSearchParams(location.search).get("theme") ?? localStorage.getItem("preflyt-theme");
document.documentElement.dataset["theme"] =
  saved === "day" || saved === "night"
    ? saved
    : matchMedia("(prefers-color-scheme: dark)").matches
      ? "night"
      : "day";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
