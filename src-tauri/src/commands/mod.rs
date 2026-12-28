use crate::database::{fetch_conversations, ConversationSummary};
use crate::models::{
    probe_ollama, route_prompt, stream_chat_native, unload_model, NativeChatMessage,
    NativeOllamaStatus, RoutingDecision,
};
use crate::tools::{
    detect_system_info, execute_tool, list_installed_applications, open_application, speak_native,
    NativeSystemInfo,
};
use crate::AppState;
use serde_json::Value;
use std::path::PathBuf;
use tauri::{AppHandle, State};

#[tauri::command]
pub async fn get_ollama_status(
    state: State<'_, AppState>,
    base_url: Option<String>,
) -> Result<NativeOllamaStatus, String> {
    let url = base_url.unwrap_or_else(|| state.ollama_base_url.clone());
    Ok(probe_ollama(&url).await)
}

#[tauri::command]
pub fn route_model_for_prompt(prompt: String, mode: String) -> RoutingDecision {
    route_prompt(&prompt, &mode)
}

#[tauri::command]
pub async fn stream_ollama_chat(
    app: AppHandle,
    state: State<'_, AppState>,
    stream_id: String,
    model: String,
    messages: Vec<NativeChatMessage>,
    temperature: Option<f64>,
    num_ctx: Option<u32>,
    base_url: Option<String>,
) -> Result<String, String> {
    let url = base_url.unwrap_or_else(|| state.ollama_base_url.clone());
    let status = probe_ollama(&url).await;
    for running in status.running_models {
        if running.name != model {
            let _ = unload_model(&url, &running.name).await;
        }
    }
    stream_chat_native(
        &app,
        &stream_id,
        &url,
        &model,
        messages,
        temperature.unwrap_or(0.4),
        num_ctx.unwrap_or(32768),
    )
    .await
}

#[tauri::command]
pub fn list_conversations(state: State<'_, AppState>) -> Result<Vec<ConversationSummary>, String> {
    let guard = state.db.lock().map_err(|_| "Database lock poisoned".to_string())?;
    fetch_conversations(&guard)
}

#[tauri::command]
pub fn get_system_info() -> NativeSystemInfo {
    detect_system_info()
}

#[tauri::command]
pub fn list_macos_applications() -> Vec<String> {
    list_installed_applications()
}

#[tauri::command]
pub fn open_macos_application(app_name: String) -> Result<String, String> {
    open_application(&app_name)
}

#[tauri::command]
pub fn speak_macos_native(text: String) -> Result<String, String> {
    speak_native(&text)
}

#[tauri::command]
pub fn execute_scoped_tool(
    workspace_root: String,
    tool_id: String,
    args: Value,
) -> Result<Value, String> {
    let root = PathBuf::from(workspace_root);
    execute_tool(&root, &tool_id, &args)
}
