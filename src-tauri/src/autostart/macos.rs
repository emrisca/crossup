//! Starting at sign-in: a LaunchAgent in the person's own Library.

use std::path::{Path, PathBuf};

use serde::Serialize;

const LABEL: &str = "dev.crossup.app.autostart";


/// What the window shows about the sign-in entry.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AutostartView {
    pub enabled: bool,
    pub entry: Option<String>,
    pub exe: String,
    pub running: String,
}

fn agent() -> Option<PathBuf> {
    let home = std::env::var_os("HOME")?;
    Some(
        PathBuf::from(home)
            .join("Library/LaunchAgents")
            .join(format!("{LABEL}.plist")),
    )
}

fn escape(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

fn plist(exe: &str) -> String {
    format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>{LABEL}</string>
  <key>ProgramArguments</key><array><string>{}</string></array>
  <key>RunAtLoad</key><true/>
</dict>
</plist>
"#,
        escape(exe)
    )
}

/// The executable the sign-in entry runs, if there is one.
pub fn entry() -> Option<String> {
    let text = std::fs::read_to_string(agent()?).ok()?;
    let rest = text.split_once("<array><string>")?.1;
    let exe = rest.split_once("</string>")?.0;
    Some(
        exe.replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&amp;", "&"),
    )
}

pub fn enable(exe: &str) -> Result<(), String> {
    if !Path::new(exe).is_file() {
        return Err(format!("there is no executable at {exe}"));
    }
    let file = agent().ok_or("there is no home folder")?;
    if let Some(folder) = file.parent() {
        std::fs::create_dir_all(folder)
            .map_err(|error| format!("could not make the LaunchAgents folder: {error}"))?;
    }
    std::fs::write(file, plist(exe))
        .map_err(|error| format!("could not write the sign-in entry: {error}"))
}

pub fn disable() -> Result<(), String> {
    let Some(file) = agent() else {
        return Ok(());
    };
    match std::fs::remove_file(file) {
        Err(error) if error.kind() != std::io::ErrorKind::NotFound => {
            Err(format!("could not remove the sign-in entry: {error}"))
        }
        _ => Ok(()),
    }
}

pub fn running_exe() -> String {
    std::env::current_exe()
        .map(|path| path.display().to_string())
        .unwrap_or_default()
}

pub fn view(chosen: &str) -> AutostartView {
    let running = running_exe();
    let exe = if chosen.trim().is_empty() {
        running.clone()
    } else {
        chosen.trim().to_string()
    };
    AutostartView {
        enabled: entry().is_some(),
        entry: entry(),
        exe,
        running,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_sign_in_entry_is_a_valid_property_list() {
        let mut child = std::process::Command::new("/usr/bin/plutil")
            .args(["-lint", "-"])
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::null())
            .spawn()
            .unwrap();
        std::io::Write::write_all(
            &mut child.stdin.take().unwrap(),
            plist("/Apps/A & <B>/Crossup").as_bytes(),
        )
        .unwrap();
        assert!(child.wait().unwrap().success());
    }
}
