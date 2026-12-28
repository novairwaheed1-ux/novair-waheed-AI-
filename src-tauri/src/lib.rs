pub mod agent;
pub mod commands;
pub mod database;
pub mod models;
pub mod permissions;
pub mod tools;

use std::sync::Mutex;
use tauri::Manager;

pub struct AppState {
    pub db: Mutex<rusqlite::Connection>,
    pub ollama_base_url: String,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            let app_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| std::path::PathBuf::from("."));
            std::fs::create_dir_all(&app_dir)?;
            let db_path = app_dir.join("novair.db");
            let conn = database::init_database(&db_path)
                .map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e))?;

            app.manage(AppState {
                db: Mutex::new(conn),
                ollama_base_url: std::env::var("OLLAMA_BASE_URL")
                    .unwrap_or_else(|_| "http://localhost:11434".to_string()),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_ollama_status,
            commands::route_model_for_prompt,
            commands::stream_ollama_chat,
            commands::list_conversations,
            commands::get_system_info,
            commands::list_macos_applications,
            commands::open_macos_application,
            commands::speak_macos_native,
            commands::execute_scoped_tool,
        ])
        .run(tauri::generate_context!())
        .expect("error while running NOVAIR AI desktop application");
}
