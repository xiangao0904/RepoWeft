//! Resolve registered Git installations without changing the user's global PATH.
use std::{
    ffi::{OsStr, OsString},
    path::PathBuf,
};

fn augmented_path(path: &OsStr, roots: &[PathBuf]) -> Option<OsString> {
    let mut entries: Vec<_> = std::env::split_paths(path)
        .filter(|p| !p.as_os_str().is_empty())
        .collect();
    let existing_git = entries
        .iter()
        .find(|p| p.join("git.exe").is_file())
        .cloned();
    let root = existing_git
        .as_ref()
        .and_then(|directory| directory.parent())
        .filter(|root| root.join("cmd/git.exe").is_file())
        .map(PathBuf::from)
        .or_else(|| {
            roots
                .iter()
                .find(|root| root.join("cmd/git.exe").is_file())
                .cloned()
        });
    let root = root?;
    let mut changed = false;
    if existing_git.is_none() {
        entries.insert(0, root.join("cmd"));
        changed = true;
    }
    if !entries.iter().any(|p| p.join("ssh.exe").is_file())
        && root.join("usr/bin/ssh.exe").is_file()
    {
        // Append to preserve the user's existing Windows tools and SSH preference.
        entries.push(root.join("usr/bin"));
        changed = true;
    }
    changed
        .then(|| std::env::join_paths(entries).ok())
        .flatten()
}

pub fn configure() {
    use winreg::{
        HKCU, HKLM,
        enums::{KEY_READ, KEY_WOW64_32KEY, KEY_WOW64_64KEY},
    };
    let mut roots = Vec::new();
    for hive in [HKCU, HKLM] {
        for view in [KEY_WOW64_64KEY, KEY_WOW64_32KEY] {
            if let Ok(key) = hive.open_subkey_with_flags("Software\\GitForWindows", KEY_READ | view)
            {
                if let Ok(path) = key.get_value::<String, _>("InstallPath") {
                    roots.push(PathBuf::from(path));
                }
            }
        }
    }
    for variable in ["ProgramW6432", "ProgramFiles"] {
        if let Some(directory) = std::env::var_os(variable) {
            roots.push(PathBuf::from(directory).join("Git"));
        }
    }
    if let Some(directory) = std::env::var_os("LOCALAPPDATA") {
        roots.push(PathBuf::from(directory).join("Programs/Git"));
    }
    let path = std::env::var_os("PATH").unwrap_or_default();
    if let Some(path) = augmented_path(&path, &roots) {
        // On Windows, set_var is safe across threads; this affects only this process.
        unsafe {
            std::env::set_var("PATH", path);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn registered_git_is_available_with_stale_path_and_unicode_directories() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("Git 工具");
        std::fs::create_dir_all(root.join("cmd")).unwrap();
        std::fs::create_dir_all(root.join("usr/bin")).unwrap();
        std::fs::write(root.join("cmd/git.exe"), "fixture").unwrap();
        std::fs::write(root.join("usr/bin/ssh.exe"), "fixture").unwrap();
        let path = augmented_path(OsStr::new(""), &[root.clone()]).unwrap();
        let entries: Vec<_> = std::env::split_paths(&path).collect();
        assert_eq!(entries, vec![root.join("cmd"), root.join("usr/bin")]);
    }
    #[test]
    fn existing_git_and_ssh_are_preserved() {
        let dir = tempfile::tempdir().unwrap();
        let tools = dir.path().join("tools");
        std::fs::create_dir(&tools).unwrap();
        std::fs::write(tools.join("git.exe"), "fixture").unwrap();
        std::fs::write(tools.join("ssh.exe"), "fixture").unwrap();
        let path = std::env::join_paths([tools]).unwrap();
        assert!(augmented_path(&path, &[]).is_none());
        assert!(augmented_path(OsStr::new(""), &[dir.path().join("missing")]).is_none());
    }
}
