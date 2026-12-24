//! One module per platform: see `spawn/`.

#[cfg(windows)]
#[path = "spawn/windows.rs"]
mod os;
#[cfg(target_os = "macos")]
#[path = "spawn/macos.rs"]
mod os;
pub use os::*;
