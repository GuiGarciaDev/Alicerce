import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./ui/tokens.css";
import "./ui/styles.css";
import { startAutosave } from "./store/projects";

startAutosave();

createRoot(document.getElementById("root")!).render(<App />);
