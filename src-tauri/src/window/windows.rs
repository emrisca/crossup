//! The Win32 side of [`super`]: enumerating, naming and raising windows.

use windows::Win32::Foundation::{CloseHandle, BOOL, HWND, LPARAM};
use windows::Win32::System::Threading::{
    AttachThreadInput, GetCurrentThreadId, OpenProcess, QueryFullProcessImageNameW,
    PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::WindowsAndMessaging::{
    BringWindowToTop, EnumWindows, GetForegroundWindow, GetWindowTextLengthW, GetWindowTextW,
    GetWindowThreadProcessId, IsIconic, IsWindowVisible, SetForegroundWindow, ShowWindow,
    SW_RESTORE,
};

use super::Window;

pub type Handle = HWND;

/// Every visible, titled window that is not Crossup's own.
///
/// Returned in the order the desktop stacks them, front to back, so the first
/// match is the one a person would call "the" window. Windows without a title
/// are left out: a macro names windows by title, and a picker full of blanks
/// helps nobody.
pub fn visible() -> Vec<Window> {
    let mut found: Vec<Window> = Vec::new();
    unsafe {
        let _ = EnumWindows(
            Some(collect),
            LPARAM(&mut found as *mut Vec<Window> as isize),
        );
    }
    found
}

unsafe extern "system" fn collect(hwnd: HWND, lparam: LPARAM) -> BOOL {
    let found = &mut *(lparam.0 as *mut Vec<Window>);
    if let Some(window) = describe(hwnd) {
        found.push(window);
    }
    // Keep going: one window that cannot be described is not a reason to stop
    // looking at the rest.
    BOOL(1)
}

/// One window, or `None` when it is not something a macro should offer.
fn describe(hwnd: HWND) -> Option<Window> {
    unsafe {
        if !IsWindowVisible(hwnd).as_bool() {
            return None;
        }
        let title = title_of(hwnd);
        if title.trim().is_empty() {
            return None;
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        // Crossup's own windows — the settings window, the region overlay, the
        // replay badge — are never a target: focusing yourself mid-macro is a
        // mistake, not a workflow.
        if pid == 0 || pid == std::process::id() {
            return None;
        }
        Some(Window {
            hwnd,
            title,
            exe: exe_of_pid(pid),
            pid,
        })
    }
}

fn title_of(hwnd: HWND) -> String {
    unsafe {
        let length = GetWindowTextLengthW(hwnd);
        if length <= 0 {
            return String::new();
        }
        let mut buffer = vec![0u16; length as usize + 1];
        let written = GetWindowTextW(hwnd, &mut buffer);
        if written <= 0 {
            return String::new();
        }
        String::from_utf16_lossy(&buffer[..written as usize])
    }
}

/// The executable name behind a process id, e.g. `chrome.exe`.
///
/// An empty answer is normal: a program running as another user, or elevated
/// while Crossup is not, refuses even the limited query.
pub fn exe_of_pid(pid: u32) -> String {
    if pid == 0 {
        return String::new();
    }
    unsafe {
        let Ok(process) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
            return String::new();
        };
        let mut buffer = [0u16; 1024];
        let mut size = buffer.len() as u32;
        let result = QueryFullProcessImageNameW(
            process,
            PROCESS_NAME_WIN32,
            windows::core::PWSTR(buffer.as_mut_ptr()),
            &mut size,
        );
        let _ = CloseHandle(process);
        if result.is_err() {
            return String::new();
        }
        let path = String::from_utf16_lossy(&buffer[..size as usize]);
        path.rsplit(['\\', '/']).next().unwrap_or(&path).to_string()
    }
}

/// The executable name of the window in front, e.g. `Overwatch.exe`.
pub fn foreground_program() -> String {
    unsafe {
        let front = GetForegroundWindow();
        if front.is_invalid() {
            return String::new();
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(front, Some(&mut pid));
        exe_of_pid(pid)
    }
}

/// Put a window in front and confirm it got there.
///
/// The confirmation is the point of this function: `SetForegroundWindow` says
/// whether the *request* was accepted, and Windows will happily accept it and
/// leave the previous window in front when it decides the caller does not
/// deserve the foreground.
pub fn activate(window: &Window) -> Result<(), String> {
    unsafe {
        if IsIconic(window.hwnd).as_bool() {
            let _ = ShowWindow(window.hwnd, SW_RESTORE);
        }
        if in_front(window.hwnd) {
            return Ok(());
        }
        let _ = SetForegroundWindow(window.hwnd);
        if in_front(window.hwnd) {
            return Ok(());
        }

        // Refused. Attaching this thread's input to the foreground thread's —
        // and to the target's — makes the call count as coming from a process
        // that already has the foreground. Both attachments are undone before
        // returning, because leaving them would tie two programs' input queues
        // together for as long as Crossup runs.
        let front = GetForegroundWindow();
        let front_thread = if front.is_invalid() {
            0
        } else {
            GetWindowThreadProcessId(front, None)
        };
        let target_thread = GetWindowThreadProcessId(window.hwnd, None);
        let ours = GetCurrentThreadId();

        let borrowed_front =
            front_thread != 0 && front_thread != ours && attach(front_thread, ours, true);
        let borrowed_target =
            target_thread != 0 && target_thread != ours && attach(target_thread, ours, true);

        let _ = BringWindowToTop(window.hwnd);
        let _ = SetForegroundWindow(window.hwnd);

        if borrowed_target {
            attach(target_thread, ours, false);
        }
        if borrowed_front {
            attach(front_thread, ours, false);
        }

        if in_front(window.hwnd) {
            Ok(())
        } else {
            Err(format!(
                "Windows would not let Crossup bring “{}” forward",
                window.title.trim()
            ))
        }
    }
}

fn attach(from: u32, to: u32, on: bool) -> bool {
    unsafe { AttachThreadInput(from, to, BOOL::from(on)).as_bool() }
}

fn in_front(hwnd: HWND) -> bool {
    unsafe { GetForegroundWindow() == hwnd }
}

/// The window in front, as something to compare against later. `None` when
/// there is none, or it is one of Crossup's own.
pub fn front_token() -> Option<usize> {
    let front = unsafe { GetForegroundWindow() };
    if front.is_invalid() {
        return None;
    }
    let mut owner = 0;
    unsafe { GetWindowThreadProcessId(front, Some(&mut owner)) };
    (owner != 0 && owner != std::process::id()).then_some(front.0 as usize)
}

/// Whether `token` is still the window in front.
pub fn is_front(token: usize) -> bool {
    unsafe { GetForegroundWindow().0 as usize == token }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_executable_name_can_be_read_for_this_process() {
        // The test harness is a real process with a real image on disk, so this
        // exercises the query without depending on which programs are open.
        let name = exe_of_pid(std::process::id());
        assert!(name.to_lowercase().ends_with(".exe"), "got {name:?}");
        assert!(!name.contains(['\\', '/']), "got {name:?}");
    }

    #[test]
    fn a_process_that_cannot_be_asked_gives_no_name() {
        assert_eq!(exe_of_pid(0), "");
        // Id 4 is the System process on Windows: it exists and will not answer.
        assert_eq!(exe_of_pid(4), "");
    }
}
