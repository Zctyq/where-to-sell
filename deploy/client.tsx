import { createRoot } from "react-dom/client";
import Workbench from "../components/Workbench";
import "../app/globals.css";

const root = document.getElementById("root")!;
createRoot(root).render(<Workbench account={root.dataset.account ?? "welcome"} />);
