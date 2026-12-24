//! macOS input synthesis with Core Graphics events.
//!
//! The rest of the app speaks in Windows scan codes, because that is what saved
//! settings store; [`keycode`] and [`scan`] translate at this edge. Screen
//! coordinates are points, which is what events and window bounds use.
//!
//! Posting events needs the Accessibility permission. Without it macOS drops
//! them silently.

use std::ffi::c_void;
use std::sync::atomic::{AtomicU64, AtomicU8, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use core_foundation::base::TCFType;
use core_foundation::boolean::CFBoolean;
use core_foundation::dictionary::{CFDictionary, CFDictionaryRef};
use core_foundation::string::{CFString, CFStringRef};
use core_graphics::display::CGDisplay;
use core_graphics::event::{
    CGEvent, CGEventFlags, CGEventTapLocation, CGEventType, CGMouseButton, EventField,
    ScrollEventUnit,
};
use core_graphics::event_source::{CGEventSource, CGEventSourceStateID};
use core_graphics::geometry::CGPoint;

use super::MouseButton;
use crate::keys::EXTENDED_BIT;

/// Stamped on every event this app posts, so the hook can tell them apart from
/// the person's own.
pub const OURS: i64 = 0x4352_5355;

/// `(scan code, macOS virtual key code)`.
const CODES: &[(u16, u16)] = &[
    (0x01, 53), (0x02, 18), (0x03, 19), (0x04, 20), (0x05, 21), (0x06, 23), (0x07, 22),
    (0x08, 26), (0x09, 28), (0x0A, 25), (0x0B, 29), (0x0C, 27), (0x0D, 24), (0x0E, 51),
    (0x0F, 48), (0x10, 12), (0x11, 13), (0x12, 14), (0x13, 15), (0x14, 17), (0x15, 16),
    (0x16, 32), (0x17, 34), (0x18, 31), (0x19, 35), (0x1A, 33), (0x1B, 30), (0x1C, 36),
    (0x1D, 59), (0x1E, 0), (0x1F, 1), (0x20, 2), (0x21, 3), (0x22, 5), (0x23, 4),
    (0x24, 38), (0x25, 40), (0x26, 37), (0x27, 41), (0x28, 39), (0x29, 50), (0x2A, 56),
    (0x2B, 42), (0x2C, 6), (0x2D, 7), (0x2E, 8), (0x2F, 9), (0x30, 11), (0x31, 45),
    (0x32, 46), (0x33, 43), (0x34, 47), (0x35, 44), (0x36, 60), (0x37, 67), (0x38, 58),
    (0x39, 49), (0x3A, 57), (0x3B, 122), (0x3C, 120), (0x3D, 99), (0x3E, 118), (0x3F, 96),
    (0x40, 97), (0x41, 98), (0x42, 100), (0x43, 101), (0x44, 109), (0x45, 71),
    // The numpad. Its digits share codes with the navigation keys, which have
    // their own rows below.
    (0x4A, 78), (0x4E, 69), (0x57, 103), (0x58, 111), (0x56, 10), (0x59, 81), (0x73, 94),
    (0x7D, 93), (0x7E, 95),
    // Arrows and navigation. `Insert` is the Help key on a Mac.
    (0x48, 126), (0x50, 125), (0x4B, 123), (0x4D, 124), (0x52, 114), (0x53, 117),
    (0x47, 115), (0x4F, 119), (0x49, 116), (0x51, 121),
    (EXTENDED_BIT | 0x1D, 62), (EXTENDED_BIT | 0x38, 61), (EXTENDED_BIT | 0x1C, 76),
    (EXTENDED_BIT | 0x35, 75), (EXTENDED_BIT | 0x37, 105),
    // The Windows keys are the Command keys.
    (EXTENDED_BIT | 0x5B, 55), (EXTENDED_BIT | 0x5C, 54), (EXTENDED_BIT | 0x5D, 110),
];

/// The macOS key code for a scan code.
pub fn keycode(scan: u16) -> Option<u16> {
    CODES.iter().find(|(s, _)| *s == scan).map(|(_, k)| *k)
}

/// The scan code for a macOS key code.
pub fn scan(keycode: u16) -> Option<u16> {
    CODES.iter().find(|(_, k)| *k == keycode).map(|(s, _)| *s)
}

/// The flag a modifier key contributes: the general bit and the side-specific
/// one, as the keyboard driver reports them.
pub fn modifier_bits(keycode: u16) -> Option<(u64, u64)> {
    Some(match keycode {
        59 => (0x0004_0000, 0x0001),
        62 => (0x0004_0000, 0x2000),
        56 => (0x0002_0000, 0x0002),
        60 => (0x0002_0000, 0x0004),
        55 => (0x0010_0000, 0x0008),
        54 => (0x0010_0000, 0x0010),
        58 => (0x0008_0000, 0x0020),
        61 => (0x0008_0000, 0x0040),
        _ => return None,
    })
}

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGEventSourceKeyState(state: i32, key: u16) -> bool;
    fn CGEventSourceFlagsState(state: i32) -> u64;
}

/// `kCGEventSourceStateCombinedSessionState`.
const SESSION: i32 = 0;

fn key_down(keycode: u16) -> bool {
    unsafe { CGEventSourceKeyState(SESSION, keycode) }
}

/// The modifier flags in force right now.
pub fn flags_now() -> u64 {
    unsafe { CGEventSourceFlagsState(SESSION) }
}

fn source() -> Option<CGEventSource> {
    CGEventSource::new(CGEventSourceStateID::HIDSystemState).ok()
}

fn post(event: &CGEvent) {
    event.set_integer_value_field(EventField::EVENT_SOURCE_USER_DATA, OURS);
    event.post(CGEventTapLocation::HID);
}

/// The timer is precise enough on macOS without asking for anything.
pub struct TimerResolution;

impl TimerResolution {
    pub fn raise() -> Self {
        TimerResolution
    }

    pub fn raised(&self) -> bool {
        true
    }
}

// ── keyboard ───────────────────────────────────────────────────────

/// Modifiers this app is holding down, so a chord carries them.
static HELD: AtomicU64 = AtomicU64::new(0);

fn send_key(code: u16, down: bool) -> bool {
    let Some(source) = source() else {
        return false;
    };
    let Ok(event) = CGEvent::new_keyboard_event(source, code, down) else {
        return false;
    };
    if let Some((general, side)) = modifier_bits(code) {
        if down {
            HELD.fetch_or(general | side, Ordering::SeqCst);
        } else {
            HELD.fetch_and(!(general | side), Ordering::SeqCst);
        }
    }
    let held = HELD.load(Ordering::SeqCst);
    if held != 0 {
        event.set_flags(event.get_flags() | CGEventFlags::from_bits_retain(held));
    }
    post(&event);
    true
}

/// Press or release one key, named by scan code.
pub fn key(scan: u16, down: bool) {
    if let Some(code) = keycode(scan) {
        send_key(code, down);
    }
}

pub fn key_tap(scan: u16, shift: bool) -> bool {
    let Some(code) = keycode(scan) else {
        return false;
    };
    let shift = shift && scan != 0x2A;
    if shift {
        send_key(56, true);
    }
    let sent = send_key(code, true);
    send_key(code, false);
    if shift {
        send_key(56, false);
    }
    sent
}

/// Type text as Unicode, independent of the keyboard layout.
pub fn text(text: &str) {
    for character in text.chars() {
        let mut buffer = [0u16; 2];
        let units = character.encode_utf16(&mut buffer);
        for down in [true, false] {
            let Some(source) = source() else {
                return;
            };
            if let Ok(event) = CGEvent::new_keyboard_event(source, 0, down) {
                event.set_string_from_utf16_unchecked(units);
                post(&event);
            }
        }
    }
}

/// Which key types each character on the active layout, filled by [`prepare`].
static LAYOUT: Mutex<Vec<(char, u16, bool)>> = Mutex::new(Vec::new());

#[link(name = "Carbon", kind = "framework")]
extern "C" {
    static kTISPropertyUnicodeKeyLayoutData: *const c_void;
    fn TISCopyCurrentKeyboardLayoutInputSource() -> *const c_void;
    fn TISGetInputSourceProperty(source: *const c_void, key: *const c_void) -> *const c_void;
    fn LMGetKbdType() -> u8;
    fn UCKeyTranslate(
        layout: *const u8,
        code: u16,
        action: u16,
        modifiers: u32,
        keyboard: u32,
        options: u32,
        dead: *mut u32,
        capacity: usize,
        length: *mut usize,
        out: *mut u16,
    ) -> i32;
}

#[link(name = "CoreFoundation", kind = "framework")]
extern "C" {
    fn CFDataGetBytePtr(data: *const c_void) -> *const u8;
    fn CFRelease(object: *const c_void);
}

/// Read the active keyboard layout. macOS only allows this on the main thread,
/// so the app calls it at startup and again each time the typer is started.
pub fn prepare() {
    let mut table = Vec::new();
    unsafe {
        let source = TISCopyCurrentKeyboardLayoutInputSource();
        if source.is_null() {
            return;
        }
        let data = TISGetInputSourceProperty(source, kTISPropertyUnicodeKeyLayoutData);
        if !data.is_null() {
            let layout = CFDataGetBytePtr(data);
            for shift in [false, true] {
                for &(scan, code) in CODES {
                    // The numpad repeats the digits; only the main keys count.
                    if scan >= EXTENDED_BIT || matches!(scan, 0x37 | 0x4A | 0x4E | 0x59 | 0x7E) {
                        continue;
                    }
                    let mut dead = 0u32;
                    let mut length = 0usize;
                    let mut out = [0u16; 4];
                    let status = UCKeyTranslate(
                        layout,
                        code,
                        0,
                        if shift { 2 } else { 0 },
                        u32::from(LMGetKbdType()),
                        0,
                        &mut dead,
                        out.len(),
                        &mut length,
                        out.as_mut_ptr(),
                    );
                    // A dead key types nothing by itself, so it is left out.
                    if status != 0 || length != 1 || dead != 0 {
                        continue;
                    }
                    if let Some(c) = char::from_u32(u32::from(out[0])) {
                        if !c.is_control() && !table.iter().any(|&(have, _, _)| have == c) {
                            table.push((c, scan, shift));
                        }
                    }
                }
            }
        }
        CFRelease(source);
    }
    *LAYOUT.lock().unwrap_or_else(|error| error.into_inner()) = table;
}

/// The key that types this character, and whether it needs Shift. `None` when
/// no plain key does, and then the caller sends it as text.
pub fn stroke(character: char) -> Option<(u16, bool)> {
    let table = LAYOUT.lock().unwrap_or_else(|error| error.into_inner());
    let &(_, scan, shift) = table.iter().find(|entry| entry.0 == character)?;
    let caps = flags_now() & 0x0001_0000 != 0;
    Some((scan, shift != (caps && character.is_alphabetic())))
}

// ── permissions ────────────────────────────────────────────────────

#[link(name = "ApplicationServices", kind = "framework")]
extern "C" {
    static kAXTrustedCheckOptionPrompt: CFStringRef;
    fn AXIsProcessTrustedWithOptions(options: CFDictionaryRef) -> u8;
    fn CGPreflightScreenCaptureAccess() -> bool;
    fn CGRequestScreenCaptureAccess() -> bool;
}

/// Show the system's Accessibility prompt if the app does not have it yet.
pub fn ask_for_control() {
    unsafe {
        let key = CFString::wrap_under_get_rule(kAXTrustedCheckOptionPrompt);
        let options = CFDictionary::from_CFType_pairs(&[(key, CFBoolean::true_value())]);
        AXIsProcessTrustedWithOptions(options.as_concrete_TypeRef());
    }
}

/// Without Screen Recording a capture shows only the wallpaper, which would
/// look like a picture that is never found. Say so instead.
pub fn screen_allowed() -> Result<(), String> {
    if unsafe { CGPreflightScreenCaptureAccess() || CGRequestScreenCaptureAccess() } {
        Ok(())
    } else {
        Err("allow Crossup under Privacy & Security, Screen Recording, then reopen it".to_string())
    }
}

// ── mouse ──────────────────────────────────────────────────────────

/// Buttons this app is holding, as bits: a move with one down is a drag.
static BUTTONS: AtomicU8 = AtomicU8::new(0);
/// The last press, for the click count that makes a double click.
static LAST_PRESS: Mutex<Option<(Instant, i32, i32, u8, i64)>> = Mutex::new(None);

fn kinds(button: MouseButton) -> (CGEventType, CGEventType, CGMouseButton, u8) {
    match button {
        MouseButton::Left => (
            CGEventType::LeftMouseDown,
            CGEventType::LeftMouseUp,
            CGMouseButton::Left,
            1,
        ),
        MouseButton::Right => (
            CGEventType::RightMouseDown,
            CGEventType::RightMouseUp,
            CGMouseButton::Right,
            2,
        ),
        MouseButton::Middle => (
            CGEventType::OtherMouseDown,
            CGEventType::OtherMouseUp,
            CGMouseButton::Center,
            4,
        ),
    }
}

fn click_count(x: i32, y: i32, button: u8, down: bool) -> i64 {
    let mut last = LAST_PRESS.lock().unwrap_or_else(|error| error.into_inner());
    if !down {
        return last.map_or(1, |press| press.4);
    }
    let now = Instant::now();
    let count = match *last {
        Some((at, px, py, b, count))
            if b == button
                && now.duration_since(at) < Duration::from_millis(400)
                && (px - x).abs() <= 4
                && (py - y).abs() <= 4 =>
        {
            count % 3 + 1
        }
        _ => 1,
    };
    *last = Some((now, x, y, button, count));
    count
}

fn send_button(button: MouseButton, down: bool) -> bool {
    let (press, release, which, bit) = kinds(button);
    let (x, y) = cursor_position();
    let Some(source) = source() else {
        return false;
    };
    let Ok(event) = CGEvent::new_mouse_event(
        source,
        if down { press } else { release },
        CGPoint::new(f64::from(x), f64::from(y)),
        which,
    ) else {
        return false;
    };
    event.set_integer_value_field(
        EventField::MOUSE_EVENT_CLICK_STATE,
        click_count(x, y, bit, down),
    );
    if down {
        BUTTONS.fetch_or(bit, Ordering::SeqCst);
    } else {
        BUTTONS.fetch_and(!bit, Ordering::SeqCst);
    }
    post(&event);
    true
}

pub fn button(button: MouseButton, down: bool) {
    send_button(button, down);
}

pub fn click(button: MouseButton) -> bool {
    let pressed = send_button(button, true);
    let released = send_button(button, false);
    pressed && released
}

fn send_move(x: f64, y: f64, dx: i32, dy: i32) {
    let held = BUTTONS.load(Ordering::SeqCst);
    let (kind, which) = if held & 1 != 0 {
        (CGEventType::LeftMouseDragged, CGMouseButton::Left)
    } else if held & 2 != 0 {
        (CGEventType::RightMouseDragged, CGMouseButton::Right)
    } else if held & 4 != 0 {
        (CGEventType::OtherMouseDragged, CGMouseButton::Center)
    } else {
        (CGEventType::MouseMoved, CGMouseButton::Left)
    };
    let Some(source) = source() else {
        return;
    };
    if let Ok(event) = CGEvent::new_mouse_event(source, kind, CGPoint::new(x, y), which) {
        event.set_integer_value_field(EventField::MOUSE_EVENT_DELTA_X, i64::from(dx));
        event.set_integer_value_field(EventField::MOUSE_EVENT_DELTA_Y, i64::from(dy));
        post(&event);
        settle(x, y);
    }
}

/// Posting is asynchronous: for a moment the cursor still reads as being where
/// it was, so a click straight after a move would go to the old place. Wait for
/// the move to land. The limit covers a target off every screen, which never does.
fn settle(x: f64, y: f64) {
    let started = std::time::Instant::now();
    while started.elapsed() < std::time::Duration::from_millis(10) {
        let (now_x, now_y) = cursor_position();
        if (f64::from(now_x) - x).abs() < 1.5 && (f64::from(now_y) - y).abs() < 1.5 {
            break;
        }
        std::thread::sleep(std::time::Duration::from_micros(200));
    }
}

pub fn move_to(x: i32, y: i32) {
    let (from_x, from_y) = cursor_position();
    send_move(f64::from(x), f64::from(y), x - from_x, y - from_y);
}

pub fn move_by(dx: i32, dy: i32) {
    let (x, y) = cursor_position();
    send_move(f64::from(x + dx), f64::from(y + dy), dx, dy);
}

/// Positive scrolls up, one unit per notch.
pub fn scroll(amount: i32) {
    if amount == 0 {
        return;
    }
    let Some(source) = source() else {
        return;
    };
    if let Ok(event) = CGEvent::new_scroll_event(source, ScrollEventUnit::LINE, 1, amount, 0, 0) {
        post(&event);
    }
}

// ── screens and state ──────────────────────────────────────────────

pub fn monitors() -> Vec<(i32, i32, i32, i32)> {
    let rect = |id| {
        let bounds = CGDisplay::new(id).bounds();
        (
            bounds.origin.x as i32,
            bounds.origin.y as i32,
            bounds.size.width as i32,
            bounds.size.height as i32,
        )
    };
    let list: Vec<_> = CGDisplay::active_displays()
        .unwrap_or_default()
        .into_iter()
        .map(rect)
        .collect();
    if list.is_empty() {
        return vec![rect(CGDisplay::main().id)];
    }
    list
}

/// The box around every monitor: `(x, y, width, height)`.
pub fn virtual_screen() -> (i32, i32, i32, i32) {
    let all = monitors();
    let left = all.iter().map(|m| m.0).min().unwrap_or(0);
    let top = all.iter().map(|m| m.1).min().unwrap_or(0);
    let right = all.iter().map(|m| m.0 + m.2).max().unwrap_or(0);
    let bottom = all.iter().map(|m| m.1 + m.3).max().unwrap_or(0);
    (left, top, right - left, bottom - top)
}

pub fn cursor_position() -> (i32, i32) {
    source()
        .and_then(|source| CGEvent::new(source).ok())
        .map(|event| {
            let point = event.location();
            (point.x as i32, point.y as i32)
        })
        .unwrap_or((0, 0))
}

pub fn escape_down() -> bool {
    key_down(53)
}

/// Whether the two stepping keys, F8 and F9, are held right now.
pub fn step_keys() -> (bool, bool) {
    (key_down(100), key_down(101))
}

/// Local wall-clock time: year, month, day, hour, minute, second.
pub fn local_time() -> (u16, u16, u16, u16, u16, u16) {
    let mut parts: libc::tm = unsafe { std::mem::zeroed() };
    unsafe {
        let now = libc::time(std::ptr::null_mut());
        libc::localtime_r(&now, &mut parts);
    }
    (
        (parts.tm_year + 1900) as u16,
        (parts.tm_mon + 1) as u16,
        parts.tm_mday as u16,
        parts.tm_hour as u16,
        parts.tm_min as u16,
        parts.tm_sec as u16,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_key_the_picker_offers_has_a_mac_code_and_comes_back() {
        // Scroll Lock does not exist on a Mac keyboard.
        for key in crate::keys::all().iter().filter(|key| key.scan != 0x46) {
            let code = keycode(key.scan).unwrap_or_else(|| panic!("{} has no code", key.label));
            assert_eq!(scan(code), Some(key.scan), "{}", key.label);
        }
    }

    #[test]
    fn the_desktop_has_a_size_and_a_clock() {
        let (_, _, width, height) = virtual_screen();
        assert!(width > 0 && height > 0);
        assert!(local_time().0 >= 2026);
    }
}
