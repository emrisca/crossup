//! Reading mouse shortcuts out of Windows hook messages.

use windows::Win32::Foundation::POINT;
use windows::Win32::System::Threading::GetCurrentProcessId;
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, VK_CONTROL, VK_LWIN, VK_MENU, VK_RWIN, VK_SHIFT,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetAncestor, GetCursorPos, GetWindowThreadProcessId, WindowFromPoint, GA_ROOT,
    WM_LBUTTONDOWN, WM_LBUTTONUP, WM_MBUTTONDOWN, WM_MBUTTONUP, WM_MOUSEWHEEL, WM_RBUTTONDOWN,
    WM_RBUTTONUP, WM_XBUTTONDOWN, WM_XBUTTONUP,
};

use super::{Button, Mods};

/// Called from the mouse hook with the raw message.
pub fn message(message: u32, mouse_data: u32) {
    if let Some((button, down)) = Button::from_message(message, mouse_data) {
        super::dispatch(button, down);
    }
}

impl Button {
    /// The button a hook message is about, and which way it went.
    ///
    /// `mouse_data` is the `MSLLHOOKSTRUCT` field: for the extra buttons its
    /// high word is which one, which is the only place that is reported.
    fn from_message(message: u32, mouse_data: u32) -> Option<(Self, bool)> {
        Some(match message {
            WM_LBUTTONDOWN => (Button::Left, true),
            WM_LBUTTONUP => (Button::Left, false),
            WM_RBUTTONDOWN => (Button::Right, true),
            WM_RBUTTONUP => (Button::Right, false),
            WM_MBUTTONDOWN => (Button::Middle, true),
            WM_MBUTTONUP => (Button::Middle, false),
            WM_XBUTTONDOWN | WM_XBUTTONUP => {
                let which = (mouse_data >> 16) & 0xFFFF;
                let button = if which == 1 { Button::Back } else { Button::Forward };
                (button, message == WM_XBUTTONDOWN)
            }
            // The one event that is a whole press in itself. The high word is a
            // signed delta: positive is a wheel notch away from you, which
            // scrolls up. Nothing follows it, so it is reported as going down.
            WM_MOUSEWHEEL => {
                let delta = ((mouse_data >> 16) & 0xFFFF) as u16 as i16;
                if delta > 0 {
                    (Button::WheelUp, true)
                } else if delta < 0 {
                    (Button::WheelDown, true)
                } else {
                    return None;
                }
            }
            _ => return None,
        })
    }
}

impl Mods {
    /// The modifiers held at this instant.
    pub(super) fn held() -> Self {
        let down = |key: i32| unsafe { GetAsyncKeyState(key) as u16 & 0x8000 != 0 };
        Self {
            control: down(VK_CONTROL.0 as i32),
            shift: down(VK_SHIFT.0 as i32),
            alt: down(VK_MENU.0 as i32),
            meta: down(VK_LWIN.0 as i32) || down(VK_RWIN.0 as i32),
        }
    }
}

/// Is the cursor over one of our own windows?
///
/// The picker counts as one: it is stretched over every monitor while a zone is
/// being drawn, and a clicker firing underneath it would be a surprise.
pub(super) fn cursor_over_own_window() -> bool {
    unsafe {
        let mut point = POINT::default();
        if GetCursorPos(&mut point).is_err() {
            return false;
        }
        let window = WindowFromPoint(point);
        if window.0.is_null() {
            return false;
        }
        // A child of the webview is ours too, so the check is against the root.
        let root = GetAncestor(window, GA_ROOT);
        let root = if root.0.is_null() { window } else { root };
        let mut pid = 0u32;
        GetWindowThreadProcessId(root, Some(&mut pid));
        pid == GetCurrentProcessId()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A notch is a press, so it is reported as going down and can be told
    /// apart from a button that can also be released.
    #[test]
    fn a_notch_is_a_press_and_nothing_else() {
        assert_eq!(Button::from_message(WM_MOUSEWHEEL, 120 << 16), Some((Button::WheelUp, true)));
        assert_eq!(
            Button::from_message(WM_MOUSEWHEEL, (120u32) << 16 | 0xFFFF0000),
            Some((Button::WheelDown, true))
        );
        // A delta of zero is not a notch at all.
        assert_eq!(Button::from_message(WM_MOUSEWHEEL, 0), None);
        assert!(Button::WheelUp.is_wheel() && Button::WheelDown.is_wheel());
        assert!(!Button::Middle.is_wheel() && !Button::Back.is_wheel());
    }

    #[test]
    fn hook_messages_map_to_the_right_button_and_direction() {
        assert_eq!(Button::from_message(WM_LBUTTONDOWN, 0), Some((Button::Left, true)));
        assert_eq!(Button::from_message(WM_LBUTTONUP, 0), Some((Button::Left, false)));
        assert_eq!(Button::from_message(WM_RBUTTONDOWN, 0), Some((Button::Right, true)));
        assert_eq!(Button::from_message(WM_MBUTTONUP, 0), Some((Button::Middle, false)));
        // The extra buttons are named in the high word of mouseData.
        assert_eq!(
            Button::from_message(WM_XBUTTONDOWN, 1 << 16),
            Some((Button::Back, true))
        );
        assert_eq!(
            Button::from_message(WM_XBUTTONUP, 2 << 16),
            Some((Button::Forward, false))
        );
        // Anything else is not a shortcut: the horizontal wheel is a gesture,
        // not a button, and neither is a message we never see from the hook.
        assert_eq!(Button::from_message(0x020E, 120 << 16), None);
        assert_eq!(Button::from_message(0x0200, 0), None);
    }
}
