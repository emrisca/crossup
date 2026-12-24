//! One module per platform: see `autostart/`.

#[cfg(windows)]
#[path = "autostart/windows.rs"]
mod os;
#[cfg(target_os = "macos")]
#[path = "autostart/macos.rs"]
mod os;
pub use os::*;
