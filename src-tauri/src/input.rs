//! Input synthesis: the only place in this crate that writes to the desktop.
//!
//! The auto clicker and the macro runner both talk to the desktop through here,
//! so the engines above it stay pure logic that can be tested without pressing
//! anybody's mouse. Two details are worth stating because they are the
//! difference between working in a game and silently doing nothing:
//!
//! * Keys go out as **hardware scan codes**, not virtual keys, with the
//!   extended-key flag set from [`crate::keys`]. That is what the remapper
//!   already replays, and what a game reading DirectInput sees.
//! * The mouse moves in **absolute virtual-desktop coordinates**. Without
//!   `MOUSEEVENTF_VIRTUALDESK` a second monitor to the left of the primary one
//!   gets coordinates clipped to the primary display.

use serde::{Deserialize, Serialize};

#[cfg(windows)]
#[path = "input/windows.rs"]
mod os;
#[cfg(target_os = "macos")]
#[path = "input/macos.rs"]
pub(crate) mod os;
pub use os::*;
#[cfg(target_os = "macos")]
pub(crate) use self::os as mac;

/// Which mouse button an action means. Serde names match the UI's values.
#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub enum MouseButton {
    #[default]
    Left,
    Right,
    Middle,
}

impl MouseButton {
    pub fn label(self) -> &'static str {
        match self {
            MouseButton::Left => "Left",
            MouseButton::Right => "Right",
            MouseButton::Middle => "Middle",
        }
    }

    /// The button a macro key block's scan stands for.
    ///
    /// Keyboard scans stop at 0x1FF, so a button lives above them and one
    /// number can mean either input. That keeps a key block a key block: the
    /// same tap/hold/down/up applies, only to a button instead of a key.
    pub fn from_scan(scan: u16) -> Option<Self> {
        match scan {
            0x201 => Some(MouseButton::Left),
            0x202 => Some(MouseButton::Right),
            0x203 => Some(MouseButton::Middle),
            _ => None,
        }
    }
}

/// Press a key with a modifier held, the shape an editor reads as "move by a
/// word" or "go to the end". The modifier goes down first and up last, so the
/// window never sees the bare key and never mistakes it for a shortcut.
pub fn chord(modifier: u16, scan: u16) {
    key(modifier, true);
    key(scan, true);
    key(scan, false);
    key(modifier, false);
}
