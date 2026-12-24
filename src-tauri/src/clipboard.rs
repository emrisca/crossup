//! One module per platform: see `clipboard/`.

#[cfg(windows)]
#[path = "clipboard/windows.rs"]
mod os;
#[cfg(target_os = "macos")]
#[path = "clipboard/macos.rs"]
mod os;
pub use os::*;
