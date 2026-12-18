import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "ply2d/style.css";
import "./index.css";
import App from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
