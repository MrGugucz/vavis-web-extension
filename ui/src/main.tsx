import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import "./index.css";
import { ObsPage } from "./pages/ObsPage";
import { PanelPage } from "./pages/PanelPage";
import { ControlPage } from "./pages/ControlPage";
import { isTauri } from "./lib/vavis/actions";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/obs" element={<ObsPage />} />
        <Route path="/panel" element={<PanelPage />} />
        <Route path="*" element={isTauri() ? <ControlPage /> : <Navigate to="/panel" replace />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
