// Windows-App des Bauportals (08.12.2026): der Bauportal PDF-Editor mit dem Bauportal als erstem Reiter.
// Das Bauportal läuft in einem eigenen Fenster der Webansicht (Rust: bauportal_lage), das genau auf der Fläche liegt, die der Editor
// dafür freihält (huelle.flaeche) – vorn statt der PDFs oder links daneben. „Im Bauportal PDF-Editor“ im Bauportal öffnet den Plan hier
// als Register, daneben oder in einem eigenen Fenster (Einstellung im Menü des Reiters). Server: Produktion, für Administrator:innen
// auch der Testserver; je Server eigene Anmeldung (Webansicht) und eigene Verbindung des Editors.

import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
import { huelle, huelleHaken, huelleModus, openPortal } from "../editor/src/main";
import { zweitfenster } from "../editor/src/core/huelle";
import { onSettings, saveSettings, settings } from "../editor/src/core/settings";
import { json } from "../editor/src/features/bauportal";
import { el, promptBox, toast } from "../editor/src/ui/dialog";
import { showMenu, type MenuItem } from "../editor/src/ui/menu";
import { icon } from "../editor/src/ui/icons";
import "./app.css";

type Oeffnen = "register" | "daneben" | "fenster";

const LS = "bauportal.app.";
const lies = (k: string, vorgabe: string) => localStorage.getItem(LS + k) ?? vorgabe;
const merke = (k: string, v: string) => localStorage.setItem(LS + k, v);

/** Produktion und Testserver ab Werk; die App merkt sich die zuletzt benutzten Server (✕ im Menü vergisst einen) */
const PROD = "https://bauportal.knauff.info", TEST = "https://bauportal-test.knauff.info";
const ohneSchraeg = (a: string) => a.trim().replace(/\/+$/, "");
const aktuell = () => ohneSchraeg(lies("server", PROD));
const zuletzt = (): string[] => {
  const l = (JSON.parse(lies("zuletzt", "[]")) as string[]).filter((a) => a !== aktuell());
  return [aktuell(), ...l].slice(0, 8);
};
const istTest = (a: string) => /-test\b|test\./i.test(new URL(a).host);
const oeffnenWie = (): Oeffnen => lies("oeffnen", "register") as Oeffnen;
/** zuletzt gesehen: darf diese Person den Testserver wählen (aus /pdfeditor/konto, nur mit Verbindung des Editors) */
const admin = () => lies("admin", "") === "1" || istTest(aktuell());

if (!zweitfenster) start();

function start() {
  // Der Editor spricht mit demselben Server wie der Reiter
  if (ohneSchraeg(settings().portalUrl) !== aktuell()) saveSettings({ portalUrl: aktuell() });

  // „Verbinden“ des Editors: die Bestätigung erscheint im Bauportal daneben (dort ist man schon angemeldet)
  huelleHaken.adresseOeffnen = async (url) => {
    await gehe(url);
    huelleModus("neben");
  };

  huelle.name = "Bauportal";
  huelle.reiter.push(reiter);
  huelle.wechsel.push(() => requestAnimationFrame(legen));
  new ResizeObserver(() => legen()).observe(huelle.flaeche);
  ueberlagerungBeobachten();
  addEventListener("resize", () => legen());

  // Link „Im Bauportal PDF-Editor“ aus dem Bauportal (Rust fängt pdfeditor://… ab)
  void listen<string>("bauportal-link", (e) => void planOeffnen(e.payload));

  huelleModus("vorn");
  void adminPruefen();
  let token = settings().portalToken;
  onSettings(() => {   // frisch verbunden: gleich nachsehen, ob der Testserver angeboten wird
    if (settings().portalToken === token) return;
    token = settings().portalToken;
    void adminPruefen();
  });
}

/** Das Fenster des Bauportals auf die freigehaltene Fläche legen (oder verstecken) */
let geladen = false;
function legen() {
  const r = huelle.flaeche.getBoundingClientRect();
  const zeigen = huelle.modus !== "aus" && r.width > 0 && r.height > 0 && !ueberlagert;
  if (!geladen && !zeigen) return;
  void invoke("bauportal_lage", { url: geladen ? null : aktuell(), x: r.left, y: r.top, b: r.width, h: r.height, zeigen }).catch((e) => toast(`Bauportal: ${String(e)}`, "error", 6000));
  geladen = true;
}

/** Dialoge, Menüs, Ausklapplisten und Einladungen des Editors liegen im Programmfenster – das Bauportal ist eine eigene Webansicht
 *  darüber und würde sie verdecken. Solange so etwas offen ist (ein weiteres Element direkt in <body>), tritt das Bauportal zurück.
 *  Kurze Hinweise unten rechts (.toasts) zählen nicht. */
let ueberlagert = false;
function ueberlagerungBeobachten() {
  const zaehlt = (e: Element) =>
    !e.classList.contains("app") && !e.classList.contains("toasts") && !(e.classList.contains("portal-invites") && !e.childElementCount);
  const pruefen = () => {
    const jetzt = [...document.body.children].some((e) => e.tagName !== "SCRIPT" && zaehlt(e));
    if (jetzt === ueberlagert) return;
    ueberlagert = jetzt;
    legen();
  };
  const innen = new MutationObserver(pruefen);   // Einladungen kommen und gehen in ihrem bleibenden Kasten
  new MutationObserver((m) => {
    for (const r of m) for (const n of r.addedNodes) if (n instanceof Element && n.classList.contains("portal-invites")) innen.observe(n, { childList: true });
    pruefen();
  }).observe(document.body, { childList: true });
  pruefen();
}

const gehe = (url: string) => invoke("bauportal_gehe", { url });

/** Der Reiter „Bauportal“ ganz links: Klick = nach vorn, ⇆ = daneben, Rechtsklick/▾ = Menü */
function reiter(): HTMLElement {
  const vorn = huelle.modus === "vorn", neben = huelle.modus === "neben";
  const daneben = el("button", { class: "bp-reiter-knopf" + (neben ? " an" : ""), title: neben ? "Bauportal nicht mehr daneben zeigen" : "Bauportal neben dem PDF zeigen" }, icon("daneben", 14));
  daneben.onclick = (e) => {
    e.stopPropagation();
    huelleModus(neben ? "aus" : "neben");
  };
  const mehr = el("button", { class: "bp-reiter-knopf", title: "Einstellungen der App" }, "▾");
  mehr.onclick = (e) => {
    e.stopPropagation();
    const r = mehr.getBoundingClientRect();
    void menue(r.left, r.bottom);
  };
  const test = istTest(aktuell());
  const t = el("div", { class: "doc-tab bp-reiter" + (vorn ? " active" : "") + (test ? " test" : ""), role: "tab", title: aktuell() },
    icon("haus", 14), el("span", { class: "doc-tab-name" }, test ? "Bauportal · Testserver" : "Bauportal"), daneben, mehr);
  t.onclick = () => huelleModus("vorn");
  t.oncontextmenu = (e) => {
    e.preventDefault();
    void menue(e.clientX, e.clientY);
  };
  return t;
}

async function menue(x: number, y: number) {
  const auto = await isEnabled().catch(() => false);
  const wie = oeffnenWie();
  const punkt = (w: Oeffnen, label: string): MenuItem => ({ label, icon: wie === w ? "check" : undefined, run: () => merke("oeffnen", w) });
  const items: MenuItem[] = [
    { label: "Bauportal neu laden", icon: "refresh", run: () => void invoke("bauportal_neu_laden") },
    { label: huelle.modus === "neben" ? "Nicht mehr daneben zeigen" : "Neben dem PDF zeigen", icon: "daneben", run: () => huelleModus(huelle.modus === "neben" ? "aus" : "neben") },
    "-",
    punkt("register", "Pläne aus dem Bauportal: als Register"),
    punkt("daneben", "Pläne aus dem Bauportal: neben dem Bauportal"),
    punkt("fenster", "Pläne aus dem Bauportal: in eigenem Fenster"),
    "-",
    { label: "Mit Windows starten", icon: auto ? "check" : undefined, run: () => void (auto ? disable() : enable()).catch((e) => toast(String(e), "error")) },
  ];
  items.push("-");
  const liste = zuletzt();
  if (admin() && !liste.includes(TEST)) liste.push(TEST);
  for (const a of liste) {
    const gemerkt = a !== aktuell() && zuletzt().includes(a);
    items.push({ label: new URL(a).host + (istTest(a) ? " (Testserver)" : ""), icon: a === aktuell() ? "check" : "portal", run: () => wechseln(a), ...(gemerkt ? { weg: () => vergessen(a) } : {}) });
  }
  items.push({ label: "Anderer Server …", icon: "link", run: () => void andererServer() });
  showMenu(items, x, y);
}

/** Plan aus dem Bauportal öffnen – wie im Menü eingestellt */
async function planOeffnen(link: string) {
  const wie = oeffnenWie();
  if (wie === "fenster") return void invoke("pdf_fenster", { link }).catch((e) => toast(String(e), "error", 6000));
  await openPortal(link);
  if (wie === "daneben") huelleModus("neben");
}

/** Anderer Server: je Server eigene Anmeldung (Webansicht) und eigene Verbindung des Editors (gemerkt), das Bauportal lädt neu */
function wechseln(a: string) {
  if (a === aktuell()) return huelleModus("vorn");
  const st = settings();
  merke(`verbindung.${aktuell()}`, JSON.stringify({ portalToken: st.portalToken, portalWer: st.portalWer, portalProjekt: st.portalProjekt }));
  const neu = JSON.parse(lies(`verbindung.${a}`, "{}")) as Partial<typeof st>;
  merke("zuletzt", JSON.stringify(zuletzt()));   // der bisherige bleibt in der Liste
  merke("server", a);
  merke("zuletzt", JSON.stringify(zuletzt()));
  saveSettings({ portalUrl: a, portalToken: neu.portalToken ?? "", portalWer: neu.portalWer ?? "", portalProjekt: neu.portalProjekt ?? "" });
  void gehe(a);
  huelleModus("vorn");
  void adminPruefen();
  let token = settings().portalToken;
  onSettings(() => {   // frisch verbunden: gleich nachsehen, ob der Testserver angeboten wird
    if (settings().portalToken === token) return;
    token = settings().portalToken;
    void adminPruefen();
  });
}

/** ✕ im Menü: Server vergessen (samt der gemerkten Verbindung des Editors; die Anmeldung der Webansicht bleibt im Browser-Speicher) */
function vergessen(a: string) {
  merke("zuletzt", JSON.stringify(zuletzt().filter((x) => x !== a)));
  localStorage.removeItem(`${LS}verbindung.${a}`);
}

async function andererServer() {
  const v = await promptBox("Anderer Server", "Adresse des Bauportals", "https://", { type: "url" });
  if (v == null) return;
  const a = ohneSchraeg(v);
  if (!/^https:\/\/[^/\s]+$/i.test(a)) return toast("Bitte die Adresse ohne Pfad angeben (https://…).", "error", 5000);
  wechseln(a);
}

/** Administrator:in? Nur mit Verbindung des Editors zu erfahren – gemerkt, damit der Umschalter auch ohne Netz bleibt */
async function adminPruefen() {
  if (!settings().portalToken) return;
  try {
    const k = await json<{ admin?: boolean }>("GET", `${aktuell()}/pdfeditor/konto`, undefined, settings().portalToken);
    if (!istTest(aktuell())) merke("admin", k.admin ? "1" : "");
  } catch {
    /* ohne Netz oder getrennt: es bleibt beim zuletzt Gesehenen */
  }
}
