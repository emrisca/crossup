//! What a mouse shortcut needs to ask macOS.

use super::Mods;
use crate::input::{self, mac};

impl Mods {
    /// The modifiers held at this instant.
    pub(super) fn held() -> Self {
        let flags = mac::flags_now();
        Self {
            control: flags & 0x0004_0000 != 0,
            shift: flags & 0x0002_0000 != 0,
            alt: flags & 0x0008_0000 != 0,
            meta: flags & 0x0010_0000 != 0,
        }
    }
}

pub(super) fn cursor_over_own_window() -> bool {
    let (x, y) = input::cursor_position();
    crate::window::pid_at(f64::from(x), f64::from(y)) == Some(std::process::id())
}
