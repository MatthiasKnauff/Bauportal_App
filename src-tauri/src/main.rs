// Unter Windows im Release kein zusätzliches Konsolenfenster öffnen
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

// Windows-App des Bauportals (08.12.2026): der Bauportal PDF-Editor (Baustein „kern“ aus dem Editor) im Programmfenster, das Bauportal
// als eigene Webansicht darüber. Die Oberfläche (src/app.ts) sagt, wo die Webansicht liegt; Links „pdfeditor://…“ aus dem Bauportal
// fängt die App ab und öffnet den Plan im Editor; Fenster, die das Bauportal öffnet (Drucken, Karte …), werden eigene Programmfenster.
// Das Bauportal hat keinen Zugriff auf die Befehle der App (fremde Herkunft, keine Rechte).

use std::sync::atomic::{AtomicU32, Ordering};
use tauri::webview::{NewWindowFeatures, NewWindowResponse, WebviewBuilder};
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Url, WebviewUrl, WebviewWindowBuilder, Wry};

const BAUPORTAL: &str = "bauportal";
static NR: AtomicU32 = AtomicU32::new(1);

/// Sagt dem Bauportal, dass es in der App läuft (z. B. kein „App installieren“)
fn kennung() -> String {
    format!("window.bpDesktop = Object.freeze({{ app: 'bauportal', version: '{}' }});", env!("CARGO_PKG_VERSION"))
}

/// pdfeditor://… geht an den Editor im Programmfenster statt an Windows
fn abfangen(app: AppHandle) -> impl Fn(&Url) -> bool + Send + 'static {
    move |url| {
        if url.scheme() == "pdfeditor" {
            let _ = app.emit_to("main", "bauportal-link", url.as_str());
            if let Some(w) = app.get_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
            return false;
        }
        true
    }
}

/// Fenster, die das Bauportal öffnet (window.open): eigenes Programmfenster mit derselben Anmeldung und Verbindung zum Öffner
fn neue_fenster(app: AppHandle) -> Box<dyn Fn(Url, NewWindowFeatures) -> NewWindowResponse<Wry> + Send> {
    Box::new(move |url, features| {
        if url.scheme() == "pdfeditor" {
            abfangen(app.clone())(&url);
            return NewWindowResponse::Deny;
        }
        let label = format!("web-{}", NR.fetch_add(1, Ordering::Relaxed));
        let fenster = WebviewWindowBuilder::new(&app, label, WebviewUrl::External("about:blank".parse().expect("about:blank")))
            .window_features(features)
            .title("Bauportal")
            .initialization_script(kennung())
            .on_document_title_changed(|w, titel| {
                let _ = w.set_title(&titel);
            })
            .on_navigation(abfangen(app.clone()))
            .on_new_window(neue_fenster(app.clone()))
            .on_download(pdf_kern::herunterladen(app.clone()))
            .build();
        match fenster {
            Ok(window) => NewWindowResponse::Create { window },
            Err(_) => NewWindowResponse::Deny,
        }
    })
}

/// Lage der Webansicht des Bauportals im Programmfenster (in CSS-Pixeln der Oberfläche); beim ersten Aufruf mit url entsteht sie
#[tauri::command]
fn bauportal_lage(app: AppHandle, url: Option<String>, x: f64, y: f64, b: f64, h: f64, zeigen: bool) -> Result<(), String> {
    let lage = LogicalPosition::new(x, y);
    let groesse = LogicalSize::new(b.max(1.0), h.max(1.0));
    if let Some(w) = app.get_webview(BAUPORTAL) {
        w.set_position(lage).map_err(|e| e.to_string())?;
        w.set_size(groesse).map_err(|e| e.to_string())?;
        return if zeigen { w.show().map_err(|e| e.to_string()) } else { w.hide().map_err(|e| e.to_string()) };
    }
    let Some(url) = url else { return Ok(()) };
    let url: Url = url.parse().map_err(|_| "Ungültige Adresse des Bauportals".to_string())?;
    let fenster = app.get_window("main").ok_or("Programmfenster fehlt")?;
    let ansicht = WebviewBuilder::new(BAUPORTAL, WebviewUrl::External(url))
        .initialization_script(kennung())
        .on_navigation(abfangen(app.clone()))
        .on_new_window(neue_fenster(app.clone()))
        .on_download(pdf_kern::herunterladen(app.clone()));
    let w = fenster.add_child(ansicht, lage, groesse).map_err(|e| e.to_string())?;
    if !zeigen {
        w.hide().map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Das Bauportal auf eine Adresse bringen (anderer Server, Verbinden des Editors bestätigen)
#[tauri::command]
fn bauportal_gehe(app: AppHandle, url: String) -> Result<(), String> {
    let url: Url = url.parse().map_err(|_| "Ungültige Adresse".to_string())?;
    if !matches!(url.scheme(), "https" | "http") {
        return Err("Nur Adressen mit https://".into());
    }
    let w = app.get_webview(BAUPORTAL).ok_or("Das Bauportal ist noch nicht geladen")?;
    w.navigate(url).map_err(|e| e.to_string())
}

#[tauri::command]
fn bauportal_neu_laden(app: AppHandle) -> Result<(), String> {
    let w = app.get_webview(BAUPORTAL).ok_or("Das Bauportal ist noch nicht geladen")?;
    w.reload().map_err(|e| e.to_string())
}

/// Plan aus dem Bauportal (pdfeditor://-Link) oder eine Datei in einem eigenen Editor-Fenster
#[tauri::command]
fn pdf_fenster(app: AppHandle, link: Option<String>, pfad: Option<String>) -> Result<(), String> {
    let mut ziel = Url::parse("http://x/index.html?fenster=1").expect("feste Adresse");
    if let Some(l) = link {
        ziel.query_pairs_mut().append_pair("link", &l);
    }
    if let Some(p) = pfad {
        ziel.query_pairs_mut().append_pair("pfad", &p);
    }
    let rest = format!("index.html?{}", ziel.query().unwrap_or(""));
    let label = format!("pdf-{}", NR.fetch_add(1, Ordering::Relaxed));
    WebviewWindowBuilder::new(&app, label, WebviewUrl::App(rest.into()))
        .title("Bauportal PDF-Editor")
        .inner_size(1200.0, 850.0)
        .min_inner_size(700.0, 500.0)
        .disable_drag_drop_handler()
        .on_download(pdf_kern::herunterladen(app.clone()))
        .build()
        .map_err(|e| e.to_string())?;
    Ok(())
}

fn main() {
    pdf_kern::builder_mit(
        &["bauportal_lage", "bauportal_gehe", "bauportal_neu_laden", "pdf_fenster"],
        tauri::generate_handler![bauportal_lage, bauportal_gehe, bauportal_neu_laden, pdf_fenster],
    )
    .plugin(tauri_plugin_autostart::Builder::new().build())
    .setup(|app| {
        pdf_kern::einrichten(app)?;
        // Ein Fenster mit zwei Webansichten – beide als Kind des Fensters (so sieht es Tauri für mehrere Webansichten vor; ein
        // WebviewWindow mit zusätzlichem Kind blieb unter Windows weiß, 09.12.2026): die Oberfläche füllt das Fenster, das Bauportal
        // legt bauportal_lage darüber
        let cfg = app.config().app.windows.iter().find(|w| w.label == "main").cloned().ok_or("Fensterangaben fehlen")?;
        let fenster = tauri::window::WindowBuilder::new(app, "main")
            .title(&cfg.title)
            .inner_size(cfg.width, cfg.height)
            .min_inner_size(cfg.min_width.unwrap_or(900.0), cfg.min_height.unwrap_or(600.0))
            .center()
            .build()?;
        let oberflaeche = WebviewBuilder::new("main", cfg.url.clone())
            .disable_drag_drop_handler()
            .on_download(pdf_kern::herunterladen(app.handle().clone()))
            .auto_resize();
        let groesse = fenster.inner_size()?.to_logical::<f64>(fenster.scale_factor()?);
        fenster.add_child(oberflaeche, LogicalPosition::new(0.0, 0.0), groesse)?;
        Ok(())
    })
    .run(tauri::generate_context!())
    .expect("Fehler beim Starten des Bauportals");
}
