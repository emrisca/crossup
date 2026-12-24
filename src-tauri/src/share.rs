//! A macro as a file: the blocks, plus the pictures and recordings they use,
//! so it still works on somebody else's machine.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};

use crate::macros::{Condition, Macro, Step};
use crate::replay::Recording;

/// Far more than any real macro with its pictures, and small enough to read.
pub const MAX_FILE: u64 = 20 * 1024 * 1024;

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Bundle {
    pub crossup_macro: u32,
    #[serde(rename = "macro")]
    pub definition: Macro,
    /// Picture id to PNG bytes as base64.
    #[serde(default)]
    pub pictures: HashMap<String, String>,
    #[serde(default)]
    pub recordings: Vec<Recording>,
}

pub fn parse(text: &str) -> Result<Bundle, String> {
    let bundle: Bundle = serde_json::from_str(text)
        .map_err(|error| format!("that is not a Crossup macro file ({error})"))?;
    if bundle.crossup_macro != 1 {
        return Err("that macro file is from a newer Crossup".to_string());
    }
    Ok(bundle)
}

/// Visit every block, however deep.
pub fn each_step(steps: &mut [Step], visit: &mut dyn FnMut(&mut Step)) {
    for step in steps {
        visit(step);
        match step {
            Step::If {
                steps, otherwise, ..
            } => {
                each_step(steps, visit);
                each_step(otherwise, visit);
            }
            Step::While { steps, .. }
            | Step::Repeat { steps, .. }
            | Step::RepeatFor { steps, .. } => each_step(steps, visit),
            _ => {}
        }
    }
}

/// Point a block's picture and recording at the ids they were saved under here.
pub fn remap(step: &mut Step, pictures: &HashMap<String, String>, recordings: &HashMap<String, String>) {
    let picture = |image: &mut String| {
        if let Some(new) = pictures.get(image) {
            *image = new.clone();
        }
    };
    match step {
        Step::WaitImage { image, also, .. } | Step::ClickImage { image, also, .. } => {
            picture(image);
            also.iter_mut().for_each(picture);
        }
        Step::AssertImage { image, .. } => picture(image),
        Step::If {
            condition: Condition::Picture { image, .. },
            ..
        }
        | Step::While {
            condition: Condition::Picture { image, .. },
            ..
        } => picture(image),
        Step::Replay { id, .. } => {
            if let Some(new) = recordings.get(id) {
                *id = new.clone();
            }
        }
        _ => {}
    }
}

/// True if running this could do more than move the mouse and type.
pub fn reaches_outside(steps: &mut [Step]) -> bool {
    let mut found = false;
    each_step(steps, &mut |step| {
        found |= matches!(
            step,
            Step::Launch { .. } | Step::Clipboard { .. } | Step::Screenshot { .. } | Step::Tool { .. }
        );
    });
    found
}

pub fn decode(text: &str) -> Result<Vec<u8>, String> {
    let mut out = Vec::with_capacity(text.len() / 4 * 3);
    let (mut bits, mut count) = (0u32, 0u32);
    for byte in text.bytes() {
        let value = match byte {
            b'A'..=b'Z' => byte - b'A',
            b'a'..=b'z' => byte - b'a' + 26,
            b'0'..=b'9' => byte - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            b'=' | b'\r' | b'\n' => continue,
            _ => return Err("a picture in that file is damaged".to_string()),
        };
        bits = (bits << 6) | u32::from(value);
        count += 6;
        if count >= 8 {
            count -= 8;
            out.push((bits >> count) as u8);
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base64_comes_back() {
        assert_eq!(decode("aGVsbG8=").unwrap(), b"hello");
        assert!(decode("a?b").is_err());
    }

    #[test]
    fn pictures_inside_branches_are_remapped_and_launches_are_noticed() {
        let mut steps = vec![Step::Repeat {
            times: 2,
            steps: vec![
                Step::AssertImage {
                    image: "old".into(),
                    similarity: 90,
                },
                Step::Clipboard { text: "x".into() },
            ],
        }];
        let map = HashMap::from([("old".to_string(), "new".to_string())]);
        each_step(&mut steps, &mut |step| remap(step, &map, &HashMap::new()));
        assert_eq!(crate::macros::pictures(&steps), vec!["new"]);
        assert!(reaches_outside(&mut steps));
    }
}
