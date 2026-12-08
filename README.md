# Bauportal – Windows-App

Die Windows-App des Bauportals: das Bauportal als erster Reiter, daneben der **Bauportal PDF-Editor** mit allem, was der eigenständige
Editor kann (derselbe Code: Unterordner `editor/` als git submodule von `MatthiasKnauff/pdf-editor`).

- „Im Bauportal PDF-Editor“ im Bauportal öffnet den Plan hier – als Register, neben dem Bauportal oder in einem eigenen Fenster
  (Menü ▾ am Reiter „Bauportal“).
- Server: die App merkt sich die zuletzt benutzten Server (✕ im Menü vergisst einen); den Testserver schlägt sie nur
  Administrator:innen vor. Je Server eigene Anmeldung und eigene Verbindung des Editors.
- Fenster, die das Bauportal öffnet (Drucken, Karte …), werden eigene Programmfenster; Downloads landen im Download-Ordner
  (PDFs öffnen sich gleich als Register).
- Mit Windows starten: Menü ▾ am Reiter.

## Bauen

```
git submodule update --init
npm ci
npx tauri dev        # zum Ausprobieren (PDFIUM_DIR = Ordner mit pdfium)
npx tauri build
```

Den Editor nachziehen: `git -C editor pull origin main`, dann den neuen Stand committen.
Freigabe: Release `v…` → GitHub Actions hängt Installer und Update-Dateien an (Schlüssel im Secret `TAURI_SIGNING_PRIVATE_KEY`).
