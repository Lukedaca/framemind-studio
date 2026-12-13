#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::Manager;

#[tauri::command]
async fn proof_window(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("proof") {
        window.set_focus().map_err(|e| e.to_string())?;
        return Ok(());
    }
    let proof = tauri::WebviewWindowBuilder::new(
        &app,
        "proof",
        tauri::WebviewUrl::App("index.html".into()),
    )
    // Match the main window origin for BroadcastChannel and local blob URLs.
    .use_https_scheme(true)
    .title("FrameMind Studio · Preview")
    .initialization_script("window.__FM_PROOF__ = true;")
    .inner_size(1024.0, 720.0)
    .build()
    .map_err(|e| e.to_string())?;
    if let Some(main) = app.get_webview_window("main") {
        if let (Ok(Some(current)), Ok(screens)) = (main.current_monitor(), main.available_monitors()) {
            if let Some(second) = screens.iter().find(|m| m.position() != current.position()) {
                let _ = proof.set_position(*second.position());
                let _ = proof.maximize();
            }
        }
    }
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![proof_window])
        .on_window_event(|window, event| {
            if window.label() == "main" && matches!(event, tauri::WindowEvent::Destroyed) {
                if let Some(proof) = window.app_handle().get_webview_window("proof") {
                    let _ = proof.close();
                }
            }
        })
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .run(tauri::generate_context!())
        .expect("FrameMind Studio could not start");
}
