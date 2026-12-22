use std::process::Command;

fn reap_child_in_background(mut child: std::process::Child) {
    std::thread::spawn(move || {
        let _ = child.wait();
    });
}

#[tauri::command]
pub async fn open_in_system_player(file_path: Option<String>) -> Result<String, String> {
    let target = file_path.unwrap_or_default();
    #[cfg(target_os = "macos")]
    let res = Command::new("open").arg(&target).spawn();
    #[cfg(target_os = "windows")]
    let res = Command::new("cmd").args(["/C", "start", "", &target]).spawn();
    #[cfg(target_os = "linux")]
    let res = Command::new("xdg-open").arg(&target).spawn();

    match res {
        Ok(child) => {
            reap_child_in_background(child);
            Ok(format!("Opened file in system player: {}", target))
        }
        Err(e) => Err(format!("Failed to open system player: {}", e)),
    }
}

#[tauri::command]
pub async fn open_in_vlc(file_path: Option<String>) -> Result<String, String> {
    let raw = file_path.unwrap_or_default();
    let mut target = raw.trim().to_string();
    if target.starts_with("file://") {
        target = target.trim_start_matches("file://").to_string();
    }
    target = target.replace("%20", " ");

    #[cfg(target_os = "macos")]
    let res = Command::new("/Applications/VLC.app/Contents/MacOS/VLC")
        .arg(&target)
        .spawn()
        .or_else(|_| Command::new("open").args(["-a", "VLC", &target]).spawn())
        .or_else(|_| Command::new("vlc").arg(&target).spawn());

    #[cfg(target_os = "windows")]
    let res = Command::new("vlc").arg(&target).spawn();

    #[cfg(target_os = "linux")]
    let res = Command::new("vlc").arg(&target).spawn();

    match res {
        Ok(child) => {
            reap_child_in_background(child);
            Ok("Opened in VLC".to_string())
        }
        Err(e) => Err(format!("Failed to launch VLC: {}", e)),
    }
}

#[tauri::command]
pub async fn open_in_iina(file_path: Option<String>) -> Result<String, String> {
    let raw = file_path.unwrap_or_default();
    let mut target = raw.trim().to_string();
    if target.starts_with("file://") {
        target = target.trim_start_matches("file://").to_string();
    }
    target = target.replace("%20", " ");

    #[cfg(target_os = "macos")]
    let res = Command::new("open").args(["-a", "IINA", &target]).spawn();

    #[cfg(not(target_os = "macos"))]
    let res: Result<std::process::Child, std::io::Error> = Err(std::io::Error::new(
        std::io::ErrorKind::NotFound,
        "IINA is macOS only",
    ));

    match res {
        Ok(child) => {
            reap_child_in_background(child);
            Ok("Opened in IINA".to_string())
        }
        Err(e) => Err(format!("Failed to launch IINA: {}", e)),
    }
}
