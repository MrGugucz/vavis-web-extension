import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import "@fontsource/nunito/800.css";
import "@fontsource/nunito/900.css";
import "./index.css";
import { ObsPage } from "./pages/ObsPage";
import { PanelPage } from "./pages/PanelPage";
import { AppPage } from "./pages/AppPage";
import { isTauri } from "./lib/vavis/actions";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/obs" element={<ObsPage />} />
        <Route path="/panel" element={<PanelPage />} />
        <Route path="*" element={isTauri() ? <AppPage /> : <Navigate to="/panel" replace />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
