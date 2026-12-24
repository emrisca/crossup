//! Starting another program from a macro.
//!
//! An `.app` bundle is started by running the executable inside it, which gives
//! back the process id that "wait until its window appears" needs. There is no
//! shell: arguments are split on spaces, with quotes keeping one together.

use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

/// A program that is now running.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Started {
    pub pid: u32,
}

pub fn launch(path: &str, args: &str) -> Result<Started, String> {
    let asked = path.trim();
    if asked.is_empty() {
        return Err("no program was chosen".to_string());
    }
    let program = Path::new(asked);
    if !program.is_absolute() {
        return Err(format!("“{asked}” is not a full path"));
    }
    if !program.exists() {
        return Err(format!("there is no program at “{asked}”"));
    }
    let executable = inside_bundle(program)
        .ok_or_else(|| format!("could not find the program inside “{asked}”"))?;
    let mut command = Command::new(&executable);
    command
        .args(split(args))
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    if let Some(folder) = executable.parent() {
        command.current_dir(folder);
    }
    let mut child = command
        .spawn()
        .map_err(|error| format!("could not start “{asked}”: {error}"))?;
    let pid = child.id();
    // Waited on so a finished program does not linger as a zombie.
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(Started { pid })
}

/// The executable to run: the file itself, or the one inside an `.app`.
fn inside_bundle(program: &Path) -> Option<PathBuf> {
    if !program.is_dir() {
        return Some(program.to_path_buf());
    }
    let folder = program.join("Contents/MacOS");
    let named = folder.join(program.file_stem()?);
    if named.is_file() {
        return Some(named);
    }
    let mut files = std::fs::read_dir(folder)
        .ok()?
        .filter_map(|entry| entry.ok().map(|entry| entry.path()))
        .filter(|path| path.is_file());
    let first = files.next()?;
    files.next().is_none().then_some(first)
}

fn split(args: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut current = String::new();
    let mut quoted = false;
    let mut started = false;
    for character in args.chars() {
        match character {
            '"' => {
                quoted = !quoted;
                started = true;
            }
            c if c.is_whitespace() && !quoted => {
                if started {
                    out.push(std::mem::take(&mut current));
                    started = false;
                }
            }
            c => {
                current.push(c);
                started = true;
            }
        }
    }
    if started {
        out.push(current);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quotes_keep_an_argument_together() {
        assert_eq!(split(r#" --a "b c" d "#), ["--a", "b c", "d"]);
    }

    #[test]
    fn a_program_starts_and_a_missing_one_does_not() {
        assert!(launch("/usr/bin/true", "").unwrap().pid > 0);
        assert!(launch("/does/not/exist", "").is_err());
        assert!(launch("true", "").unwrap_err().contains("full path"));
    }
}
