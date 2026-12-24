//! Other programs' windows: which ones are open, and how to put one in front.
//!
//! Every macro block that talks about windows — focus a window, wait for a
//! program to open one, loop while a program is in front — needs the same two
//! things, so they live here rather than in the engine: a list of the top-level
//! windows a person can actually see, and a way to raise one of them.
//!
//! `SetForegroundWindow` is allowed to refuse. Windows only honours it when the
//! caller is already in the foreground, or the last input came from it, or one
//! of a short list of exceptions applies — and a macro started from a shortcut
//! then asking for a different program hits exactly the case that is denied.
//! The refusal is answered by borrowing the foreground thread's input state for
//! the length of one call, and then by *checking*: a Focus block that silently
//! failed would make the next block type into the wrong program, which is worse
//! than not running at all.

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

#[cfg(windows)]
#[path = "window/windows.rs"]
mod os;
#[cfg(target_os = "macos")]
#[path = "window/macos.rs"]
mod os;
pub use os::{activate, exe_of_pid, foreground_program, front_token, is_front, visible};
#[cfg(target_os = "macos")]
pub(crate) use os::{app_names, pid_at};

/// How long to wait between looks at the window list. The same beat as the
/// picture search: the desktop does not change between two reads of it, and a
/// tighter loop only spends processor time.
const POLL_MS: u64 = 120;

/// The longest a run may wait for a window before it is told nothing is coming,
/// however the block was configured.
pub const MAX_WAIT_MS: u32 = 120_000;

/// A top-level window a person could point at.
///
/// The handle is what makes it useful; the rest is what a macro can describe it
/// by, and what a picker shows.
#[derive(Clone, Debug)]
pub struct Window {
    pub hwnd: os::Handle,
    pub title: String,
    /// The executable that owns the window, e.g. `notepad.exe`. Empty when the
    /// process cannot be opened — an elevated program, typically.
    pub exe: String,
    pub pid: u32,
}

/// The first window that matches, waiting up to `timeout_ms` for one to appear.
///
/// `timeout_ms` of zero looks once. A stop asked for during the wait is
/// honoured within one beat, so a long wait does not hold the stop button
/// hostage.
pub fn find(
    matches: impl Fn(&Window) -> bool,
    timeout_ms: u32,
    stop: &AtomicBool,
) -> Result<Window, String> {
    let started = Instant::now();
    let limit = Duration::from_millis(u64::from(timeout_ms.min(MAX_WAIT_MS)));
    loop {
        if stop.load(Ordering::Relaxed) {
            return Err("Stopped".to_string());
        }
        if let Some(window) = visible().into_iter().find(|window| matches(window)) {
            return Ok(window);
        }
        if started.elapsed() >= limit {
            return Err(match timeout_ms {
                0 => "no window like that is open".to_string(),
                ms => format!(
                    "no window like that appeared within {:.1} s",
                    f64::from(ms) / 1000.0
                ),
            });
        }
        std::thread::sleep(Duration::from_millis(POLL_MS));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn crossups_own_windows_are_never_offered() {
        let ours = std::process::id();
        assert!(visible().iter().all(|window| window.pid != ours));
    }

    #[test]
    fn every_offered_window_has_a_title() {
        assert!(visible()
            .iter()
            .all(|window| !window.title.trim().is_empty()));
    }

    #[test]
    fn no_timeout_means_one_look_and_a_plain_answer() {
        let stop = AtomicBool::new(false);
        let started = Instant::now();
        let error = find(|_| false, 0, &stop).unwrap_err();
        assert_eq!(error, "no window like that is open");
        assert!(started.elapsed() < Duration::from_secs(1));
    }

    #[test]
    fn a_wait_stops_when_it_is_told_to() {
        let stop = AtomicBool::new(true);
        let started = Instant::now();
        let error = find(|_| false, 5_000, &stop).unwrap_err();
        assert_eq!(error, "Stopped");
        assert!(started.elapsed() < Duration::from_millis(500));
    }

    #[test]
    fn a_window_that_is_open_is_found_at_once() {
        // Skipped on a desktop with nothing open: there is nothing to find, and
        // that is a fact about the machine rather than a failure.
        let Some(wanted) = visible().first().cloned() else {
            return;
        };
        let stop = AtomicBool::new(false);
        let found = find(|window| window.pid == wanted.pid, 0, &stop).unwrap();
        assert_eq!(found.pid, wanted.pid);
    }
}
