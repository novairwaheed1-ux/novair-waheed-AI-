use std::path::{Path, PathBuf};

const BLOCKED_FILENAMES: [&str; 4] = [".env", ".ssh", "id_rsa", "id_ed25519"];

pub fn resolve_confined_path(workspace_root: &Path, relative: &str) -> Result<PathBuf, String> {
    let canonical_root = workspace_root
        .canonicalize()
        .map_err(|e| format!("Invalid workspace root: {e}"))?;

    let candidate = canonical_root.join(relative);
    let normalized = if candidate.exists() {
        candidate
            .canonicalize()
            .map_err(|e| format!("Failed to resolve path: {e}"))?
    } else if let Some(parent) = candidate.parent() {
        let canon_parent = parent
            .canonicalize()
            .map_err(|e| format!("Parent directory does not exist: {e}"))?;
        let file_name = candidate
            .file_name()
            .ok_or_else(|| "Missing target filename".to_string())?;
        canon_parent.join(file_name)
    } else {
        return Err("Invalid path".to_string());
    };

    if !normalized.starts_with(&canonical_root) {
        return Err(format!(
            "Access denied: '{}' escapes approved workspace root.",
            relative
        ));
    }

    for component in normalized.components() {
        let part = component.as_os_str().to_string_lossy();
        if BLOCKED_FILENAMES.iter().any(|b| part.eq_ignore_ascii_case(b) || part.starts_with(".env.")) {
            return Err(format!("Access denied: protected path segment '{}'.", part));
        }
    }

    Ok(normalized)
}

pub fn validate_macos_app_name(app_name: &str) -> Result<String, String> {
    let trimmed = app_name.trim();
    if trimmed.is_empty() || trimmed.len() > 64 {
        return Err("Application name length is invalid.".to_string());
    }
    if !trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, ' ' | '.' | '_' | '-'))
    {
        return Err("Application name contains unsupported characters.".to_string());
    }
    Ok(trimmed.to_string())
}
