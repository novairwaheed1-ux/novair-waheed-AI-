use crate::permissions::{resolve_confined_path, validate_macos_app_name};
use serde::Serialize;
use serde_json::Value;
use std::path::Path;
use std::process::Command;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeSystemInfo {
    pub os: String,
    pub arch: String,
    pub family: String,
}

pub fn detect_system_info() -> NativeSystemInfo {
    NativeSystemInfo {
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        family: std::env::consts::FAMILY.to_string(),
    }
}

pub fn list_installed_applications() -> Vec<String> {
    #[cfg(target_os = "macos")]
    {
        let mut apps = Vec::new();
        if let Ok(entries) = std::fs::read_dir("/Applications") {
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                if let Some(stripped) = name.strip_suffix(".app") {
                    apps.push(stripped.to_string());
                }
            }
        }
        apps.sort();
        apps
    }
    #[cfg(not(target_os = "macos"))]
    {
        Vec::new()
    }
}

pub fn open_application(app_name: &str) -> Result<String, String> {
    let safe_name = validate_macos_app_name(app_name)?;
    #[cfg(target_os = "macos")]
    {
        let status = Command::new("open")
            .args(["-a", &safe_name])
            .status()
            .map_err(|e| format!("Failed to invoke macOS open: {e}"))?;
        if !status.success() {
            return Err(format!("macOS failed to open '{}'", safe_name));
        }
        Ok(format!("Opened {}", safe_name))
    }
    #[cfg(not(target_os = "macos"))]
    {
        Err(format!("Native macOS open is unavailable on {} (requested '{}')", std::env::consts::OS, safe_name))
    }
}

pub fn speak_native(text: &str) -> Result<String, String> {
    let clean = text.trim();
    if clean.is_empty() {
        return Err("No text provided for speech synthesis.".to_string());
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("say")
            .arg(clean)
            .spawn()
            .map_err(|e| format!("Failed to launch macOS speech synthesizer: {e}"))?;
        Ok("Started macOS native speech output".to_string())
    }
    #[cfg(not(target_os = "macos"))]
    {
        Err("macOS native `say` synthesizer is only available on macOS.".to_string())
    }
}

pub fn execute_tool(workspace_root: &Path, tool_id: &str, args: &Value) -> Result<Value, String> {
    match tool_id {
        "file_list_dir" => {
            let rel = args.get("path").and_then(|v| v.as_str()).unwrap_or(".");
            let target = resolve_confined_path(workspace_root, rel)?;
            let mut items = Vec::new();
            for entry in std::fs::read_dir(&target).map_err(|e| e.to_string())?.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                let is_dir = entry.file_type().map(|t| t.is_dir()).unwrap_or(false);
                items.push(serde_json::json!({
                    "name": name,
                    "type": if is_dir { "directory" } else { "file" }
                }));
            }
            Ok(serde_json::json!(items))
        }
        "file_read" => {
            let rel = args
                .get("path")
                .and_then(|v| v.as_str())
                .ok_or_else(|| "Missing 'path' parameter".to_string())?;
            let target = resolve_confined_path(workspace_root, rel)?;
            let content = std::fs::read_to_string(&target).map_err(|e| e.to_string())?;
            Ok(serde_json::json!({ "path": rel, "content": content }))
        }
        "dev_git_status" => {
            let output = Command::new("git")
                .args(["status", "--short", "--branch"])
                .current_dir(workspace_root)
                .output()
                .map_err(|e| e.to_string())?;
            Ok(serde_json::json!({
                "status": String::from_utf8_lossy(&output.stdout).trim()
            }))
        }
        _ => Err(format!("Tool '{}' requires interactive approval or is handled via controller.", tool_id)),
    }
}
