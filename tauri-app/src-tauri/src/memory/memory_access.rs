use std::ffi::c_void;

use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, HANDLE};

use windows_sys::Win32::System::Diagnostics::Debug::ReadProcessMemory;
use windows_sys::Win32::System::Memory::{MEMORY_BASIC_INFORMATION, VirtualQueryEx};

use windows_sys::Win32::System::Threading::{
    OpenProcess, PROCESS_QUERY_INFORMATION, PROCESS_VM_READ,
};

/// Represents an open handle to another process.
pub struct ProcessMemory {
    handle: HANDLE,
}

#[derive(Debug, Clone)]
pub struct ProcessMemoryRegion {
    pub base_address: usize,
    pub size: usize,
    pub committed: bool,
    pub readable: bool,
}

impl ProcessMemory {
    /// Open a process with memory-reading permissions.
    pub fn open(pid: u32) -> Result<Self, String> {
        let handle = unsafe { OpenProcess(PROCESS_VM_READ | PROCESS_QUERY_INFORMATION, 0, pid) };

        if handle.is_null() {
            return Err(format!(
                "Failed to open process {}. Windows error: {}",
                pid,
                unsafe { GetLastError() }
            ));
        }

        Ok(Self { handle })
    }

    /// Read bytes from the target process memory.
    pub fn read(&self, address: usize, size: usize) -> Result<Vec<u8>, String> {
        if size == 0 {
            return Ok(Vec::new());
        }

        if address == 0 {
            return Err("Cannot read from a null address.".to_string());
        }

        let mut buffer = vec![0u8; size];
        let mut bytes_read: usize = 0;

        let success = unsafe {
            ReadProcessMemory(
                self.handle,
                address as *const c_void,
                buffer.as_mut_ptr() as *mut c_void,
                size,
                &mut bytes_read,
            )
        };

        if success == 0 {
            return Err(format!(
                "ReadProcessMemory failed at {:#X}. Windows error: {}",
                address,
                unsafe { GetLastError() }
            ));
        }

        if bytes_read != size {
            return Err(format!(
                "Incomplete memory read at {:#X}: expected {} bytes, received {}.",
                address, size, bytes_read
            ));
        }

        Ok(buffer)
    }

    pub fn readable_regions(&self) -> Vec<(usize, usize)> {
        self.regions()
            .into_iter()
            .filter(|region| region.committed && region.readable)
            .map(|region| (region.base_address, region.size))
            .collect()
    }

    pub fn regions(&self) -> Vec<ProcessMemoryRegion> {
        let mut regions = Vec::new();
        let mut address = 0usize;
        loop {
            let mut info: MEMORY_BASIC_INFORMATION = unsafe { std::mem::zeroed() };
            let result = unsafe {
                VirtualQueryEx(
                    self.handle,
                    address as *const _,
                    &mut info,
                    std::mem::size_of::<MEMORY_BASIC_INFORMATION>(),
                )
            };
            if result == 0 {
                break;
            }
            let base = info.BaseAddress as usize;
            let size = info.RegionSize;
            if size > 0 {
                regions.push(ProcessMemoryRegion {
                    base_address: base,
                    size,
                    committed: info.State == 0x1000,
                    readable: info.State == 0x1000
                        && info.Protect & 0x01 == 0
                        && info.Protect & 0x100 == 0,
                });
            }
            let Some(next) = base.checked_add(size) else {
                break;
            };
            if next <= address {
                break;
            }
            address = next;
        }
        regions
    }
}

impl Drop for ProcessMemory {
    fn drop(&mut self) {
        if !self.handle.is_null() {
            unsafe {
                CloseHandle(self.handle);
            }
        }
    }
}
