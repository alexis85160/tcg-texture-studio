//! Envoie la touche de rechargement (F5 par défaut) à la fenêtre du jeu,
//! pour que TextureReplacer recharge les textures sans quitter l'éditeur.

#[cfg(windows)]
mod imp {
    use std::{thread, time::Duration};
    use windows_sys::Win32::Foundation::{BOOL, HWND, LPARAM};
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        MapVirtualKeyW, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP,
        MAPVK_VK_TO_VSC,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetForegroundWindow, GetWindowTextW, IsIconic, IsWindowVisible,
        SetForegroundWindow, ShowWindow, SW_RESTORE,
    };

    const TITLE: &str = "tcg card shop simulator";

    unsafe extern "system" fn each(hwnd: HWND, lparam: LPARAM) -> BOOL {
        unsafe {
            if IsWindowVisible(hwnd) == 0 {
                return 1;
            }
            let mut buf = [0u16; 256];
            let n = GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
            if n <= 0 {
                return 1;
            }
            let title = String::from_utf16_lossy(&buf[..n as usize]).to_lowercase();
            if title.contains(TITLE) {
                *(lparam as *mut HWND) = hwnd;
                return 0;
            }
            1
        }
    }

    fn find() -> Option<HWND> {
        let mut found: HWND = std::ptr::null_mut();
        unsafe { EnumWindows(Some(each), &mut found as *mut HWND as LPARAM) };
        (!found.is_null()).then_some(found)
    }

    fn key(vk: u16, up: bool) -> INPUT {
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: vk,
                    wScan: unsafe { MapVirtualKeyW(vk as u32, MAPVK_VK_TO_VSC) } as u16,
                    dwFlags: if up { KEYEVENTF_KEYUP } else { 0 },
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        }
    }

    pub fn running() -> bool {
        find().is_some()
    }

    pub fn reload(vk: u16) -> Result<(), String> {
        let Some(game) = find() else {
            return Err("Le jeu n'est pas lancé (fenêtre « TCG Card Shop Simulator » introuvable).".into());
        };
        unsafe {
            let previous = GetForegroundWindow();
            if IsIconic(game) != 0 {
                ShowWindow(game, SW_RESTORE);
            }
            SetForegroundWindow(game);
            thread::sleep(Duration::from_millis(250));
            let size = std::mem::size_of::<INPUT>() as i32;
            SendInput(1, &key(vk, false), size);
            thread::sleep(Duration::from_millis(90));
            SendInput(1, &key(vk, true), size);
            thread::sleep(Duration::from_millis(350));
            if !previous.is_null() && previous != game {
                SetForegroundWindow(previous);
            }
        }
        Ok(())
    }
}

#[cfg(not(windows))]
mod imp {
    pub fn running() -> bool {
        false
    }
    pub fn reload(_vk: u16) -> Result<(), String> {
        Err("Le rechargement automatique ne marche que sous Windows.".into())
    }
}

/// Code de touche virtuelle Windows pour F1…F12.
pub fn vk_of(name: &str) -> Result<u16, String> {
    let n: u16 = name
        .trim()
        .to_uppercase()
        .strip_prefix('F')
        .and_then(|s| s.parse().ok())
        .filter(|n| (1..=12).contains(n))
        .ok_or_else(|| format!("Touche inconnue : {name}"))?;
    Ok(0x70 + n - 1)
}

pub use imp::{reload, running};
