import { createRoot } from "react-dom/client";
import "@fontsource-variable/manrope";
import "./styles.css";
import { Index } from "./routes/index";
import { Toaster } from "./components/ui/sonner";
createRoot(document.getElementById("root")!).render(<><Index /><Toaster /></>);
