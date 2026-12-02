// Rozměry a barvy plátna panelu (návrhová šířka 1280×720, měřítko podle reálného obrázku ČD VAVIS).
export const PANEL_W = 1280;
export const PANEL_H = 720;

export const COLORS = {
  headerBlue: "#009FDA", // .header background-color ve style_CD.css
  dark: "#002664", // .separator / texty
  red: "#e30613",
  bottomRed: "#ff4a4a",
  green: "#1fa32b",
  white: "#ffffff",
};

export const L = {
  headerH: 161,
  sepH: 25,
  topH: 112,
  ruleH: 4,
  bottomH: 78,
  /** svislá linka */
  lineX: 208,
  lineW: 7,
  /** sloupce horního bloku */
  planCx: 125,
  /** sloupec „Akt.“ – vycentrovaný mezi svislou čárou a sloupcem stanice */
  aktColLeft: 226,
  aktColW: 134,
  stationX: 372,
  timeFont: 46,
  contentTop: 161 + 25 + 112 + 4, // 302
  contentBottom: 720 - 78, // 642
  padX: 22,
  padRight: 28,
};

/**
 * Fonty displeje podle původního WebPanel/wwwroot/css/style_CD.css:
 *  - běžný text: Arial (body)
 *  - banner „České dráhy“: CD Fedra Pro (zabalený přes next/font/local)
 *  - piktogramy: Pikto CD beta19 Vlaky (zabalený) – Ĺ = logo ČD, Ø = zvonek, M = vlak
 */
export const FONT = `Arial, "Liberation Sans", Helvetica, sans-serif`;
export const FONT_FEDRA = `var(--font-fedra), "CD Fedra Pro", Arial, sans-serif`;
export const FONT_PIKTO = `var(--font-pikto), "Pikto CD beta19 Vlaky", ${FONT}`;
