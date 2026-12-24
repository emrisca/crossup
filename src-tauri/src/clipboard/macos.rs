//! Putting text on the clipboard, through `pbcopy`.

use std::io::Write;
use std::process::{Command, Stdio};

/// Put `text` on the clipboard, replacing whatever was there.
pub fn set_text(text: &str) -> Result<(), String> {
    let failed = || "the clipboard refused the text".to_string();
    let mut child = Command::new("/usr/bin/pbcopy")
        // Without a locale, anything outside ASCII arrives garbled.
        .env("LC_CTYPE", "UTF-8")
        .stdin(Stdio::piped())
        .spawn()
        .map_err(|_| failed())?;
    child
        .stdin
        .take()
        .ok_or_else(failed)?
        .write_all(text.as_bytes())
        .map_err(|_| failed())?;
    child
        .wait()
        .ok()
        .filter(|status| status.success())
        .map(|_| ())
        .ok_or_else(failed)
}
