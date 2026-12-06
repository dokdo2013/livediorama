import "./design-system/tokens.css";
import "./design-system/components.css";
import { LiveDioramaApp } from "./scenes/app-controller";

const root = document.getElementById("app");
if (!root) {
  throw new Error("Missing #app mount root");
}

const app = new LiveDioramaApp(root);
void app.start();
