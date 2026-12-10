import { createRoot } from "react-dom/client";
import { EarlyAccess } from "./EarlyAccess";
import "../command-ui.css";

const style = document.createElement("style");
style.textContent = "body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;box-sizing:border-box;" +
  "background:var(--command-panel);}";
document.head.append(style);
createRoot(document.getElementById("root")!).render(<main><EarlyAccess /></main>);
