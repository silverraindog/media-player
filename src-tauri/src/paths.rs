use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::time::Instant;
use walkdir::WalkDir;

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct PathMetadataResult {
    pub exists: bool,
    pub is_dir: bool,
    pub is_file: bool,
    pub permissions: String,
    pub size: u64,
    pub error: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct VerbosePathResolutionResult {
    pub raw_input: String,
    pub raw_bytes_hex: String,
    pub has_carriage_return: bool,
    pub has_newline: bool,
    pub has_trailing_spaces: bool,
    pub has_leading_spaces: bool,
    pub has_non_breaking_spaces: bool,
    pub has_zero_width_spaces: bool,
    pub has_control_chars: bool,
    pub hidden_character_details: Vec<String>,
    pub sanitized_out: Vec<String>,
    pub normalized_string: String,
    pub std_path: String,
    pub raw_path_exists: bool,
    pub normalized_path_exists: bool,
    pub is_dir: bool,
    pub is_file: bool,
    pub parent_path: Option<String>,
    pub parent_exists: bool,
    pub permissions: String,
    pub file_count: usize,
    pub error: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct OsStringArtifactReport {
    pub name: String,
    pub raw_os_string: String,
    pub is_valid_unicode: bool,
    pub is_dir: bool,
    pub is_file: bool,
    pub size_bytes: u64,
    pub permissions: String,
    pub hex_bytes: String,
    pub has_hidden_control_chars: bool,
    pub has_trailing_space: bool,
    pub is_appledouble: bool,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct DebugPathResolutionReport {
    pub target_path: String,
    pub resolved_path: String,
    pub exists: bool,
    pub is_dir: bool,
    pub is_file: bool,
    pub permissions: String,
    pub size_bytes: u64,
    pub file_count: usize,
    pub metadata_error: Option<String>,
    pub read_dir_error: Option<String>,
    pub parent_path: Option<String>,
    pub parent_exists: bool,
    pub inspected_dir: String,
    pub artifacts: Vec<OsStringArtifactReport>,
    pub raw_input_hex: String,
    pub encountered_artifacts_count: usize,
    pub diagnostic_notes: Vec<String>,
    pub timestamp: String,
}

#[derive(serde::Serialize)]
pub struct PathCheckResult {
    pub exists: bool,
    pub is_directory: bool,
    pub file_count: usize,
    pub readable: bool,
    pub writable: bool,
    pub resolved_path: String,
    pub error_code: Option<String>,
    pub first_playable_full_path: Option<String>,
    pub first_playable_rel_path: Option<String>,
}

pub fn portable_relative_path(path: &Path) -> String {
    path.components()
        .filter_map(|component| match component {
            Component::Normal(segment) => Some(segment.to_string_lossy().into_owned()),
            _ => None,
        })
        .collect::<Vec<_>>()
        .join("/")
}

pub fn sanitize_filename(name: &str) -> String {
    let mut cleaned = name.trim().to_string();
    cleaned = cleaned.replace(':', " - ");
    cleaned = cleaned.replace(['/', '\\', '|'], "-");
    cleaned = cleaned
        .chars()
        .filter(|c| !matches!(c, '<' | '>' | '"' | '?' | '*'))
        .collect();
    cleaned = cleaned.chars().filter(|c| !c.is_control()).collect();
    while cleaned.contains("  ") {
        cleaned = cleaned.replace("  ", " ");
    }
    while cleaned.contains("--") {
        cleaned = cleaned.replace("--", "-");
    }
    cleaned = cleaned
        .trim_matches(|c: char| c == '.' || c.is_whitespace())
        .to_string();

    let open_parens = cleaned.matches('(').count();
    let close_parens = cleaned.matches(')').count();
    if open_parens > close_parens {
        for _ in 0..(open_parens - close_parens) {
            cleaned.push(')');
        }
    }

    let open_brackets = cleaned.matches('[').count();
    let close_brackets = cleaned.matches(']').count();
    if open_brackets > close_brackets {
        for _ in 0..(open_brackets - close_brackets) {
            cleaned.push(']');
        }
    }

    cleaned
}

pub fn sanitize_samba_path(raw_path: &str) -> String {
    let mut normalized = raw_path.replace('\\', "/");

    let lower = normalized.to_lowercase();
    if lower.starts_with("smb://") || lower.starts_with("//") || lower.starts_with('/') {
        let stripped = normalized.trim_start_matches("smb:").trim_start_matches('/');
        let parts: Vec<&str> = stripped.split('/').filter(|s| !s.is_empty()).collect();
        if parts.len() >= 2
            && (parts[0].contains('.') || parts[0].contains(':') || parts[0].eq_ignore_ascii_case("localhost"))
        {
            normalized = parts[2..].join("/");
        } else if parts.len() >= 2
            && (parts[0].eq_ignore_ascii_case("volumes")
                || parts[0].eq_ignore_ascii_case("mnt")
                || parts[0].eq_ignore_ascii_case("media"))
        {
            normalized = parts[2..].join("/");
        }
    }

    if normalized.len() >= 2 {
        let bytes = normalized.as_bytes();
        if bytes[0].is_ascii_alphabetic() && bytes[1] == b':' {
            normalized = normalized[2..].trim_start_matches('/').to_string();
        }
    }

    let segments: Vec<String> = normalized
        .split('/')
        .filter(|s| !s.is_empty())
        .map(sanitize_filename)
        .filter(|s| !s.is_empty())
        .collect();

    segments.join("/")
}

pub fn resolve_absolute_samba_path(input: &str) -> PathBuf {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return Path::new("/Volumes").join("media");
    }

    let mut normalized = trimmed.replace('\\', "/");
    if !normalized.starts_with('/')
        && normalized
            .split('/')
            .next()
            .map(|segment| segment.eq_ignore_ascii_case("media"))
            .unwrap_or(false)
    {
        normalized = normalized
            .split_once('/')
            .map(|(_, rest)| rest.to_string())
            .unwrap_or_default();
    }

    // Handle UNC or smb:// URIs: //192.168.1.25/media or smb://192.168.1.25/media
    if normalized.starts_with("//") || normalized.to_lowercase().starts_with("smb://") {
        let stripped = normalized.trim_start_matches("smb:").trim_start_matches('/');
        let parts: Vec<&str> = stripped.split('/').filter(|s| !s.is_empty()).collect();
        let share_name = if parts.len() >= 2 { parts[1] } else { "media" };
        let subpath: PathBuf = if parts.len() > 2 {
            let mut sub = PathBuf::new();
            for part in &parts[2..] {
                sub.push(part);
            }
            sub
        } else {
            PathBuf::new()
        };

        let mut candidates = vec![
            Path::new("/Volumes").join(share_name),
            Path::new("/mnt").join(share_name),
            Path::new("/media").join(share_name),
        ];
        if let Ok(home) = std::env::var("HOME") {
            candidates.push(Path::new(&home).join("media"));
        }

        for cand in candidates {
            if cand.exists() {
                return if subpath.as_os_str().is_empty() {
                    cand
                } else {
                    cand.join(&subpath)
                };
            }
        }

        #[cfg(target_os = "macos")]
        let default_mount = Path::new("/Volumes").join(share_name);
        #[cfg(target_os = "windows")]
        let default_mount = PathBuf::from("//192.168.1.25").join(share_name);
        #[cfg(not(any(target_os = "macos", target_os = "windows")))]
        let default_mount = Path::new("/mnt").join(share_name);

        return if subpath.as_os_str().is_empty() {
            default_mount
        } else {
            default_mount.join(&subpath)
        };
    }

    // Windows drive path check (e.g. C:/media or D:\media)
    if normalized.len() >= 2 {
        let bytes = normalized.as_bytes();
        if bytes[0].is_ascii_alphabetic() && bytes[1] == b':' {
            return PathBuf::from(&normalized);
        }
    }

    // Local absolute path check: starts with / and not //
    if normalized.starts_with('/') && !normalized.starts_with("//") {
        let p = PathBuf::from(&normalized);
        if let Ok(canon) = fs::canonicalize(&p) {
            return canon;
        }
        return p;
    }

    let volumes_media = Path::new("/Volumes/media").join(&normalized);
    if volumes_media.exists() {
        return volumes_media;
    }

    if let Ok(entries) = fs::read_dir("/Volumes") {
        for entry in entries.filter_map(|e| e.ok()) {
            let candidate = entry.path().join(&normalized);
            if candidate.exists() {
                return candidate;
            }
        }
    }

    let volumes_candidate = Path::new("/Volumes").join(&normalized);
    if volumes_candidate.exists() {
        return volumes_candidate;
    }

    let mnt_media = Path::new("/mnt/media").join(&normalized);
    if mnt_media.exists() {
        return mnt_media;
    }

    let mnt_candidate = Path::new("/mnt").join(&normalized);
    if mnt_candidate.exists() {
        return mnt_candidate;
    }

    if let Ok(cwd) = std::env::current_dir() {
        let share_candidate = cwd.join("samba_share").join(&normalized);
        if share_candidate.exists() {
            return share_candidate;
        }
        let cwd_candidate = cwd.join(&normalized);
        if cwd_candidate.exists() {
            return cwd_candidate;
        }
    }

    PathBuf::from(&normalized)
}

pub fn find_first_playable_media_file(dir_path: &Path) -> Option<PathBuf> {
    let video_audio_exts = [
        "mp4", "mkv", "m4v", "webm", "avi", "mov", "ts", "m2ts", "wmv", "flv", "mp3", "flac",
        "m4a", "wav", "aac", "ogg", "opus",
    ];
    for entry in WalkDir::new(dir_path)
        .max_depth(6)
        .into_iter()
        .filter_map(|e| e.ok())
    {
        if entry.file_type().is_file() {
            if entry.file_name().to_string_lossy().starts_with("._") {
                continue;
            }
            if let Some(ext) = entry.path().extension().and_then(|s| s.to_str()) {
                let ext_lower = ext.to_lowercase();
                if video_audio_exts.contains(&ext_lower.as_str()) {
                    return Some(entry.path().to_path_buf());
                }
            }
        }
    }
    None
}

#[tauri::command]
pub async fn check_path_integrity(path: String) -> Result<PathMetadataResult, String> {
    let p = Path::new(&path);
    match fs::metadata(p) {
        Ok(meta) => {
            let permissions = meta.permissions();
            Ok(PathMetadataResult {
                exists: true,
                is_dir: meta.is_dir(),
                is_file: meta.is_file(),
                permissions: format!("{:?}", permissions),
                size: meta.len(),
                error: None,
            })
        }
        Err(e) => Ok(PathMetadataResult {
            exists: false,
            is_dir: false,
            is_file: false,
            permissions: "".to_string(),
            size: 0,
            error: Some(format!("Error: {}", e)),
        }),
    }
}

#[tauri::command]
pub async fn check_path_metadata(path: String) -> Result<PathMetadataResult, String> {
    check_path_integrity(path).await
}

#[tauri::command]
pub async fn resolve_path_verbose(path: String) -> Result<VerbosePathResolutionResult, String> {
    let raw_input = path.clone();
    let raw_bytes = raw_input.as_bytes();
    let raw_bytes_hex = raw_bytes
        .iter()
        .map(|b| format!("{:02X}", b))
        .collect::<Vec<_>>()
        .join(" ");

    let has_carriage_return = raw_bytes.contains(&b'\r');
    let has_newline = raw_bytes.contains(&b'\n');
    let has_trailing_spaces = raw_input.ends_with(' ');
    let has_leading_spaces = raw_input.starts_with(' ');
    let has_non_breaking_spaces = raw_input.contains('\u{00A0}');
    let has_zero_width_spaces = raw_input.contains('\u{200B}')
        || raw_input.contains('\u{200C}')
        || raw_input.contains('\u{200D}')
        || raw_input.contains('\u{FEFF}');
    let has_control_chars = raw_input.chars().any(|c| (c as u32) < 32 || (c as u32) == 127);

    let mut hidden_details = Vec::new();
    let mut sanitized_out = Vec::new();

    if has_carriage_return {
        hidden_details.push("Carriage Return (\\r / 0x0D)".to_string());
        sanitized_out.push("Stripped carriage return (\\r)".to_string());
    }
    if has_newline {
        hidden_details.push("Newline (\\n / 0x0A)".to_string());
        sanitized_out.push("Stripped line break (\\n)".to_string());
    }
    if has_trailing_spaces {
        hidden_details.push("Trailing whitespace at end of path".to_string());
        sanitized_out.push("Trimmed trailing spaces".to_string());
    }
    if has_leading_spaces {
        hidden_details.push("Leading whitespace at start of path".to_string());
        sanitized_out.push("Trimmed leading spaces".to_string());
    }
    if has_non_breaking_spaces {
        hidden_details.push("Non-breaking space (\\u00A0 / 0xC2 0xA0)".to_string());
        sanitized_out.push("Normalized non-breaking space to regular space".to_string());
    }
    if has_zero_width_spaces {
        hidden_details.push("Zero-width space (\\u200B / \\uFEFF)".to_string());
        sanitized_out.push("Stripped invisible zero-width spaces".to_string());
    }
    if has_control_chars {
        hidden_details.push("Unprintable ASCII control character (< 0x20)".to_string());
        sanitized_out.push("Stripped non-printable control characters".to_string());
    }

    let raw_path_obj = Path::new(&raw_input);
    let raw_path_exists = raw_path_obj.exists();

    let std_path_buf = resolve_absolute_samba_path(&raw_input);
    let normalized_string = std_path_buf.to_string_lossy().to_string();
    let normalized_path_exists = std_path_buf.exists();

    let is_dir = std_path_buf.is_dir();
    let is_file = std_path_buf.is_file();
    let parent = std_path_buf.parent().map(|p| p.to_string_lossy().to_string());
    let parent_exists = std_path_buf.parent().map(|p| p.exists()).unwrap_or(false);

    let mut permissions = String::new();
    let mut file_count = 0;
    let mut error = None;

    if normalized_path_exists {
        if let Ok(meta) = fs::metadata(&std_path_buf) {
            permissions = format!("{:?}", meta.permissions());
        }
        if is_dir {
            if let Ok(entries) = fs::read_dir(&std_path_buf) {
                file_count = entries.filter_map(|e| e.ok()).count();
            }
        }
    } else {
        error = Some(format!(
            "Path \"{}\" not found on filesystem. Parent directory \"{}\" exists: {}.",
            normalized_string,
            parent.as_deref().unwrap_or("none"),
            parent_exists
        ));
    }

    Ok(VerbosePathResolutionResult {
        raw_input,
        raw_bytes_hex,
        has_carriage_return,
        has_newline,
        has_trailing_spaces,
        has_leading_spaces,
        has_non_breaking_spaces,
        has_zero_width_spaces,
        has_control_chars,
        hidden_character_details: hidden_details,
        sanitized_out,
        normalized_string,
        std_path: format!("{:?}", std_path_buf),
        raw_path_exists,
        normalized_path_exists,
        is_dir,
        is_file,
        parent_path: parent,
        parent_exists,
        permissions,
        file_count,
        error,
    })
}

#[tauri::command]
pub async fn debug_path_resolution(path: String) -> Result<DebugPathResolutionReport, String> {
    let target_path = path.clone();
    let raw_bytes_hex = target_path
        .as_bytes()
        .iter()
        .map(|b| format!("{:02X}", b))
        .collect::<Vec<_>>()
        .join(" ");

    let p = resolve_absolute_samba_path(&target_path);
    let resolved_path = p.to_string_lossy().to_string();

    let mut exists = false;
    let mut is_dir = false;
    let mut is_file = false;
    let mut permissions = String::new();
    let mut size_bytes = 0u64;
    let mut metadata_error = None;
    let mut read_dir_error = None;
    let mut diagnostic_notes = Vec::new();

    match fs::metadata(&p) {
        Ok(meta) => {
            exists = true;
            is_dir = meta.is_dir();
            is_file = meta.is_file();
            permissions = format!("{:?}", meta.permissions());
            size_bytes = meta.len();
            diagnostic_notes.push(format!(
                "fs::metadata success: exists=true, is_dir={}, is_file={}, size={} bytes, permissions={}",
                is_dir, is_file, size_bytes, permissions
            ));
        }
        Err(e) => {
            let err_str = e.to_string();
            diagnostic_notes.push(format!("fs::metadata error on '{}': {}", resolved_path, err_str));
            metadata_error = Some(err_str);
        }
    }

    let parent = p.parent().map(|par| par.to_path_buf());
    let parent_path = parent.as_ref().map(|par| par.to_string_lossy().to_string());
    let parent_exists = parent.as_ref().map(|par| par.exists()).unwrap_or(false);

    if let Some(ref par_p) = parent_path {
        diagnostic_notes.push(format!("Parent directory '{}': exists={}", par_p, parent_exists));
    }

    let dir_to_read = if is_dir {
        p.clone()
    } else if parent_exists {
        parent.clone().unwrap_or_else(|| PathBuf::from("/"))
    } else {
        let mut curr = p.parent();
        let mut found = PathBuf::from("/");
        while let Some(ancestor) = curr {
            if ancestor.exists() {
                found = ancestor.to_path_buf();
                break;
            }
            curr = ancestor.parent();
        }
        found
    };

    let inspected_dir = dir_to_read.to_string_lossy().to_string();
    diagnostic_notes.push(format!("Executing fs::read_dir on '{}'", inspected_dir));

    let mut artifacts = Vec::new();
    let mut file_count = 0;

    match fs::read_dir(&dir_to_read) {
        Ok(entries) => {
            for entry_res in entries {
                file_count += 1;
                match entry_res {
                    Ok(entry) => {
                        let os_name = entry.file_name();
                        let raw_os_string = format!("{:?}", os_name);
                        let is_valid_unicode = os_name.to_str().is_some();
                        let name = os_name.to_string_lossy().to_string();
                        let hex_bytes = name
                            .as_bytes()
                            .iter()
                            .map(|b| format!("{:02X}", b))
                            .collect::<Vec<_>>()
                            .join(" ");

                        let has_hidden_control_chars = name
                            .chars()
                            .any(|c| (c as u32) < 32 || (c as u32) == 127 || c == '\r' || c == '\n');
                        let has_trailing_space = name.ends_with(' ');
                        let is_appledouble = name.starts_with("._");

                        let mut entry_is_dir = false;
                        let mut entry_is_file = false;
                        let mut entry_size = 0u64;
                        let mut entry_perm = String::new();

                        if let Ok(m) = entry.metadata() {
                            entry_is_dir = m.is_dir();
                            entry_is_file = m.is_file();
                            entry_size = m.len();
                            entry_perm = format!("{:?}", m.permissions());
                        }

                        if artifacts.len() < 250 {
                            artifacts.push(OsStringArtifactReport {
                                name,
                                raw_os_string,
                                is_valid_unicode,
                                is_dir: entry_is_dir,
                                is_file: entry_is_file,
                                size_bytes: entry_size,
                                permissions: entry_perm,
                                hex_bytes,
                                has_hidden_control_chars,
                                has_trailing_space,
                                is_appledouble,
                            });
                        }
                    }
                    Err(e) => {
                        diagnostic_notes.push(format!("Corrupt/inaccessible directory entry: {}", e));
                    }
                }
            }
        }
        Err(e) => {
            let err_str = e.to_string();
            diagnostic_notes.push(format!("fs::read_dir failed on '{}': {}", inspected_dir, err_str));
            read_dir_error = Some(err_str);
        }
    }

    if let Some(target_file_name) = p.file_name().and_then(|n| n.to_str()) {
        let exact_match = artifacts.iter().any(|a| a.name == target_file_name);
        let case_insensitive = artifacts
            .iter()
            .find(|a| a.name.eq_ignore_ascii_case(target_file_name));
        let trimmed_match = artifacts
            .iter()
            .find(|a| a.name.trim() == target_file_name.trim());

        if exact_match {
            diagnostic_notes.push(format!(
                "Target filename '{}' is present in directory artifacts.",
                target_file_name
            ));
        } else if let Some(found_trimmed) = trimmed_match {
            diagnostic_notes.push(format!(
                "WARNING: Exact match failed, but found entry with whitespace artifact: '{}' (Raw OsString: {})",
                found_trimmed.name, found_trimmed.raw_os_string
            ));
        } else if let Some(found_case) = case_insensitive {
            diagnostic_notes.push(format!(
                "WARNING: Case mismatch detected on filesystem: expected '{}', found '{}' on disk.",
                target_file_name, found_case.name
            ));
        } else if !exists {
            diagnostic_notes.push(format!(
                "Target '{}' was NOT found among the {} items in '{}'.",
                target_file_name, file_count, inspected_dir
            ));
        }
    }

    let encountered_artifacts_count = artifacts.len();
    let timestamp = format!("{:?}", Instant::now());

    Ok(DebugPathResolutionReport {
        target_path,
        resolved_path,
        exists,
        is_dir,
        is_file,
        permissions,
        size_bytes,
        file_count,
        metadata_error,
        read_dir_error,
        parent_path,
        parent_exists,
        inspected_dir,
        artifacts,
        raw_input_hex: raw_bytes_hex,
        encountered_artifacts_count,
        diagnostic_notes,
        timestamp,
    })
}

#[tauri::command]
pub async fn check_path_exists(path: String) -> Result<PathCheckResult, String> {
    let p = resolve_absolute_samba_path(&path);
    println!("[Scanner] check_path_exists: input={}, resolved={}", path, p.display());

    let exists = p.exists();
    if !exists {
        let mut parent = p.parent();
        while let Some(par) = parent {
            println!("[Scanner] check_path_exists: parent {} exists={}", par.display(), par.exists());
            if par.exists() {
                break;
            }
            parent = par.parent();
        }
    }

    let mut is_directory = false;
    let mut file_count = 0;
    let mut readable = false;
    let mut writable = false;
    let mut error_code = None;
    let mut first_playable_full_path = None;
    let mut first_playable_rel_path = None;

    if exists {
        is_directory = p.is_dir();

        if is_directory {
            match fs::read_dir(&p) {
                Ok(read_dir) => {
                    readable = true;
                    file_count = read_dir.filter_map(|e| e.ok()).count();
                }
                Err(e) => {
                    error_code = Some(e.to_string());
                }
            }
        } else {
            match fs::File::open(&p) {
                Ok(_) => {
                    readable = true;
                }
                Err(e) => {
                    error_code = Some(e.to_string());
                }
            }
        }

        if is_directory && readable {
            if let Some(playable) = find_first_playable_media_file(&p) {
                first_playable_full_path = Some(playable.to_string_lossy().to_string());
                if let Ok(rel) = playable.strip_prefix(&p) {
                    first_playable_rel_path = Some(rel.to_string_lossy().replace('\\', "/"));
                }
            }
        }

        if readable {
            if is_directory {
                let test_file = p.join(".samba_vault_write_test");
                match fs::OpenOptions::new().write(true).create(true).open(&test_file) {
                    Ok(_) => {
                        writable = true;
                        let _ = fs::remove_file(test_file);
                    }
                    Err(_) => {
                        writable = false;
                    }
                }
            } else {
                match fs::OpenOptions::new().write(true).open(&p) {
                    Ok(_) => {
                        writable = true;
                    }
                    Err(_) => {
                        writable = false;
                    }
                }
            }
        }
    }

    Ok(PathCheckResult {
        exists,
        is_directory,
        file_count,
        readable,
        writable,
        resolved_path: p.to_string_lossy().to_string(),
        error_code,
        first_playable_full_path,
        first_playable_rel_path,
    })
}

#[tauri::command]
#[allow(non_snake_case)]
pub async fn checkPathExists(path: String) -> Result<PathCheckResult, String> {
    check_path_exists(path).await
}

#[tauri::command]
pub async fn fix_path_permissions(path: String, username: String) -> Result<String, String> {
    let p = PathBuf::from(&path);
    if !p.exists() {
        return Err(format!("Path does not exist: {}", path));
    }

    let mut logs = Vec::new();
    logs.push(format!("Attempting to fix permissions on: {}", path));

    #[cfg(not(target_os = "windows"))]
    {
        match std::process::Command::new("chmod")
            .args(["-R", "755", &path])
            .output()
        {
            Ok(output) => {
                if output.status.success() {
                    logs.push("[chmod] Successfully updated permissions to 755.".to_string());
                } else {
                    let stderr = String::from_utf8_lossy(&output.stderr);
                    logs.push(format!("[chmod] Warning: {}", stderr));
                }
            }
            Err(e) => {
                logs.push(format!("[chmod] Error: {}", e));
            }
        }

        if !username.is_empty() {
            match std::process::Command::new("chown")
                .args(["-R", &username, &path])
                .output()
            {
                Ok(output) => {
                    if output.status.success() {
                        logs.push(format!("[chown] Successfully set owner to {}.", username));
                    } else {
                        let stderr = String::from_utf8_lossy(&output.stderr);
                        logs.push(format!("[chown] Warning: {}", stderr));
                    }
                }
                Err(e) => {
                    logs.push(format!("[chown] Error: {}", e));
                }
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        match std::process::Command::new("icacls")
            .args([&path, "/grant", "Everyone:(OI)(CI)F", "/T"])
            .output()
        {
            Ok(output) => {
                if output.status.success() {
                    logs.push("[icacls] Successfully granted Full Control to Everyone.".to_string());
                } else {
                    let stderr = String::from_utf8_lossy(&output.stderr);
                    logs.push(format!("[icacls] Warning: {}", stderr));
                }
            }
            Err(e) => {
                logs.push(format!("[icacls] Error: {}", e));
            }
        }
    }

    Ok(logs.join("\n"))
}
