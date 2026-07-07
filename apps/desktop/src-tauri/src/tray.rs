use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{TrayIconBuilder},
    AppHandle, Manager, Emitter,
};

pub fn setup_tray(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let open_i = MenuItem::with_id(app, "open_scanner", "Open Scanner", true, None::<&str>)?;
    let history_i = MenuItem::with_id(app, "history", "Scan History", true, None::<&str>)?;
    let rules_i = MenuItem::with_id(app, "rules", "Allow/Block Rules", true, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let settings_i = MenuItem::with_id(app, "settings", "Settings", true, None::<&str>)?;
    let updates_i = MenuItem::with_id(app, "updates", "Check for Updates", true, None::<&str>)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let about_i = MenuItem::with_id(app, "about", "About Phishtra v0.1.0", true, None::<&str>)?;
    let quit_i = MenuItem::with_id(app, "quit", "Quit Phishtra", true, None::<&str>)?;
    
    let menu = Menu::with_items(app, &[
        &open_i, 
        &history_i,
        &rules_i,
        &sep1,
        &settings_i, 
        &updates_i, 
        &sep2,
        &about_i, 
        &quit_i
    ])?;

    let mut builder = TrayIconBuilder::new()
        .tooltip("Phishtra — Protection Active")
        .menu(&menu)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "quit" => {
                app.exit(0);
            }
            "open_scanner" => {
                show_and_navigate(app, "open_scanner");
            }
            "history" => {
                show_and_navigate(app, "history");
            }
            "rules" => {
                show_and_navigate(app, "rules");
            }
            "settings" | "updates" => {
                show_and_navigate(app, "settings");
            }
            "about" => {
                show_and_navigate(app, "settings");
            }
            _ => {}
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    let _tray = builder.build(app)?;

    Ok(())
}

fn show_and_navigate(app: &AppHandle, route: &str) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
        let _ = window.emit("navigate", route);
    }
}
