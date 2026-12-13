import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";
import "./brand.css";
import "./motion.css";
import { installMotion } from "./lib/motion";
import { installErrorLog } from "./lib/diagnostics";
import { CrashGuard } from "./components/HelpDialogs";

installMotion();
installErrorLog();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <CrashGuard>
      <App />
    </CrashGuard>
  </React.StrictMode>,
);
