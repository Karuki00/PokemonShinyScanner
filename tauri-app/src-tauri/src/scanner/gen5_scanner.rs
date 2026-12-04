//! Generation V party scanning for the US Black 2 ROM in melonDS.
//!
//! melonDS does not expose a stable named RAM module, so this backend locates
//! valid PK5 party records in readable process memory and then follows the
//! contiguous six-slot party buffer.

use serde::Serialize;
use std::{
    sync::{Arc, Mutex, OnceLock},
    thread::{self, JoinHandle},
    time::Duration,
};
use tauri::{AppHandle, Emitter};

use crate::{
    games::gen3::pokemon_data::nature_name,
    memory::{
        memory_access::ProcessMemory,
        process_reader::{find_process, find_processes},
    },
    scanner::party_scanner::{PartyUpdate, PokemonEvs, PokemonIvs, ScannedPokemon},
};

const PROCESS_NAMES: [&str; 2] = ["melonDS.exe", "melonDS-dev.exe"];
const PK5_PARTY_SIZE: usize = 220;
const PK5_STORED_SIZE: usize = 136;
const MAX_PARTY: usize = 6;
// The current melonDS Windows build uses the DSi-capable memory container.
// MainRAMMaxSize is 16 MiB even when an NTR game only uses the lower 4 MiB.
const MELONDS_MAIN_RAM_SIZE: usize = 0x0100_0000;
const DS_MAIN_RAM_MIRROR_SIZE: usize = 0x0100_0000;
// 0x1000000 MainRAM + rounded SWRAM/ARM7WRAM/DTCM/three NWRAM blocks.
const MELONDS_MEMORY_TOTAL_SIZE: usize = 0x010D_C000;
const MELONDS_PAGE_SIZE: usize = 0x1000;
const DS_MAIN_RAM_START: usize = 0x0200_0000;
const DS_GAME_CODE_ADDRESS: usize = 0x02FF_FE0C;
const BLACK2_US_GAME_CODE: [u8; 4] = *b"IREO";
// USA/English Black 2 (IREO). The B2W2 script applies +0x40 only to White 2;
// using that White 2 delta for Black 2 was the final reason the party read 0.
const B2W2_US_PARTY_HEAD: usize = 0x0221_E3E4;
const B2W2_US_PARTY_COUNT: usize = B2W2_US_PARTY_HEAD + 4;
const B2W2_US_PARTY: usize = B2W2_US_PARTY_HEAD + 8;
// DSi-capable melonDS relocates the active Black 2 MainRAM image by 0xC00000.
// The ROM remains IREO, but its live party block is then at 0x02E1E3E4.
const B2W2_US_DSI_PARTY_HEAD: usize = B2W2_US_PARTY_HEAD + 0x00C0_0000;
const SCAN_INTERVAL: Duration = Duration::from_millis(100);

// FastMem is stable for the lifetime of a melonDS process. Keep the validated
// address when the user stops and starts the scanner so a restart does not
// repeat the VirtualQueryEx/code-signature probe.
static CACHED_MELONDS_MAPPING: OnceLock<Mutex<Option<(u32, usize)>>> = OnceLock::new();

fn cached_mapping(pid: u32) -> Option<usize> {
    CACHED_MELONDS_MAPPING
        .get_or_init(|| Mutex::new(None))
        .lock()
        .ok()
        .and_then(|cache| (*cache).filter(|(cached_pid, _)| *cached_pid == pid).map(|(_, base)| base))
}

fn cache_mapping(pid: u32, base: usize) {
    if let Ok(mut cache) = CACHED_MELONDS_MAPPING.get_or_init(|| Mutex::new(None)).lock() {
        *cache = Some((pid, base));
    }
}

fn clear_cached_mapping(pid: u32) {
    if let Ok(mut cache) = CACHED_MELONDS_MAPPING.get_or_init(|| Mutex::new(None)).lock() {
        if cache.as_ref().is_some_and(|(cached_pid, _)| *cached_pid == pid) {
            *cache = None;
        }
    }
}

fn main_ram_host_address(fastmem9_start: usize, ds_address: usize) -> Option<usize> {
    let mirror_offset = ds_address.checked_sub(DS_MAIN_RAM_START)?;
    if mirror_offset >= DS_MAIN_RAM_MIRROR_SIZE {
        return None;
    }
    let offset = mirror_offset % MELONDS_MAIN_RAM_SIZE;
    fastmem9_start
        .checked_sub(MELONDS_MEMORY_TOTAL_SIZE)?
        .checked_add(offset)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MelonDSMemoryReport {
    pub pid: u32,
    pub executable: String,
    pub attachment_status: String,
    pub total_committed_regions: usize,
    pub total_readable_regions: usize,
    pub total_readable_memory: usize,
    pub candidate_ds_ram_mappings: String,
    pub mapping_validation: String,
    pub main_ram_host_base: Option<String>,
    pub party_count_host_address: Option<String>,
}

fn locate_main_ram(memory: &ProcessMemory) -> Option<usize> {
    find_fastmem_bases(memory).into_iter().next()
}

fn find_fastmem_bases(memory: &ProcessMemory) -> Vec<usize> {
    let regions: Vec<_> = memory
        .regions()
        .into_iter()
        .filter(|region| {
            region.committed
                && region.readable
                // VirtualQueryEx commonly splits the FastMem reservation into
                // much smaller committed mappings, so the code page itself
                // need not be in a 48 MiB region.
                && region.size >= 0x0010_0000
        })
        .collect();

    // FastMem9Start is the boundary of melonDS's large virtual-memory region.
    // Probe that boundary directly before doing any bulk process-memory reads.
    let mut direct_bases = Vec::new();
    for (window_base, window_size) in contiguous_readable_windows(memory) {
        if window_size < DS_GAME_CODE_ADDRESS + BLACK2_US_GAME_CODE.len() {
            continue;
        }
        let Some(code_address) = window_base.checked_add(DS_GAME_CODE_ADDRESS) else {
            continue;
        };
        if window_base & (MELONDS_PAGE_SIZE - 1) == 0
            && memory
                .read(code_address, BLACK2_US_GAME_CODE.len())
                .ok()
                .is_some_and(|code| code.as_slice() == BLACK2_US_GAME_CODE)
        {
            direct_bases.push(window_base);
        }
    }
    if !direct_bases.is_empty() {
        direct_bases.sort_unstable();
        direct_bases.dedup();
        return direct_bases;
    }

    // Fallback for builds where VirtualQueryEx splits the reservation away
    // from its base. This is intentionally retained only for compatibility.
    let mut bases = Vec::new();
    for region in regions {
        let mut offset = 0usize;
        while offset + BLACK2_US_GAME_CODE.len() <= region.size {
            let chunk_size = (region.size - offset).min(4 * 1024 * 1024);
            let Ok(bytes) = memory.read(region.base_address + offset, chunk_size) else {
                offset += chunk_size;
                continue;
            };
            for (at, _window) in bytes
                .windows(BLACK2_US_GAME_CODE.len())
                .enumerate()
                .filter(|(_, window)| *window == BLACK2_US_GAME_CODE)
            {
                let code_host = region.base_address + offset + at;
                if let Some(base) = code_host.checked_sub(DS_GAME_CODE_ADDRESS) {
                    // FastMem9Start is allocated/mapped on a melonDS page boundary.
                    // An unaligned result is an interior IREO string, not a base.
                    if base & (MELONDS_PAGE_SIZE - 1) != 0 {
                        continue;
                    }
                    let Ok(game_code) =
                        memory.read(base + DS_GAME_CODE_ADDRESS, BLACK2_US_GAME_CODE.len())
                    else {
                        continue;
                    };
                    if game_code.as_slice() != BLACK2_US_GAME_CODE {
                        continue;
                    }
                    // The ROM code establishes the FastMem candidate. Do not
                    // reject it here based on party data: an empty party is
                    // valid, and a backing-layout mismatch must be reported by
                    // the party probe rather than silently removing the only
                    // useful diagnostic candidate.
                    bases.push(base);
                }
            }
            offset += chunk_size.saturating_sub(BLACK2_US_GAME_CODE.len() - 1);
        }
    }
    bases.sort_unstable();
    bases.dedup();
    bases
}

fn contiguous_readable_windows(memory: &ProcessMemory) -> Vec<(usize, usize)> {
    let mut regions: Vec<_> = memory
        .regions()
        .into_iter()
        .filter(|region| region.committed && region.readable)
        .map(|region| (region.base_address, region.size))
        .collect();
    regions.sort_by_key(|region| region.0);

    let mut windows = Vec::new();
    let mut current: Option<(usize, usize)> = None;
    for (base, size) in regions {
        match current {
            Some((start, length)) if start + length == base => {
                current = Some((start, length + size))
            }
            Some(window) => {
                windows.push(window);
                current = Some((base, size));
            }
            None => current = Some((base, size)),
        }
    }
    if let Some(window) = current {
        windows.push(window);
    }
    windows
}

fn main_ram_candidates(memory: &ProcessMemory) -> Vec<usize> {
    find_fastmem_bases(memory)
}

fn debug_party_update(update: &PartyUpdate) {
    eprintln!(
        "[Black2/melonDS] party count={} decoded_slots={}",
        update.party_count,
        update.pokemon.len()
    );
    for pokemon in &update.pokemon {
        eprintln!(
            "[Black2/melonDS] slot={} species={} ({}) pid=0x{:08X} tid={} sid={} nature={} ability={} shiny={} checksum={}",
            pokemon.party_slot,
            pokemon.species,
            pokemon.species_name,
            pokemon.pid,
            pokemon.trainer_id,
            pokemon.secret_id,
            pokemon.nature_name,
            pokemon.ability_name,
            pokemon.shiny,
            pokemon.checksum_valid
        );
    }
}

/// Confirm that a supported melonDS process is running before starting a
/// Black 2 memory scan.
#[tauri::command]
pub fn detect_melonds() -> Result<String, String> {
    for name in PROCESS_NAMES {
        if let Some(process) = find_process(name)? {
            return Ok(format!(
                "Detected {} (process ID {}).",
                process.executable, process.pid
            ));
        }
    }
    Err(
        "melonDS is not running. Start melonDS and load the US Pokémon Black 2 ROM first."
            .to_string(),
    )
}

/// Inspect all exact-name melonDS instances without pretending that a host
/// virtual-memory region is a DS address. The mapping remains UNKNOWN until a
/// controlled snapshot experiment identifies the emulator's RAM allocation.
#[tauri::command]
pub fn inspect_melonds_memory() -> Result<Vec<MelonDSMemoryReport>, String> {
    let processes = find_processes(&PROCESS_NAMES)?;
    if processes.is_empty() {
        return Err("No melonDS instances were found.".to_string());
    }

    processes.into_iter().map(|process| {
        let memory = ProcessMemory::open(process.pid)
            .map_err(|error| format!("PID {} ({}): {}", process.pid, process.executable, error))?;
        let regions = memory.regions();
        let committed = regions.iter().filter(|region| region.committed).count();
        let readable: Vec<_> = regions.iter().filter(|region| region.committed && region.readable).collect();
        let readable_memory = readable.iter().map(|region| region.size).sum();
        let main_ram_host_base = locate_main_ram(&memory);
        let party_count_host_address = main_ram_host_base
            .map(|base| format!("0x{:X}", base + B2W2_US_DSI_PARTY_HEAD + 4));
        Ok(MelonDSMemoryReport {
            pid: process.pid,
            executable: process.executable,
            attachment_status: "Attached; process memory is readable".to_string(),
            total_committed_regions: committed,
            total_readable_regions: readable.len(),
            total_readable_memory: readable_memory,
            candidate_ds_ram_mappings: main_ram_host_base
                .map(|base| format!("IREO FastMem9Start at host 0x{base:X}; matched DS game-code address 0x{DS_GAME_CODE_ADDRESS:X}."))
                .unwrap_or_else(|| "UNKNOWN — no readable host region contained the USA Black 2 game code IREO at the expected DS address.".to_string()),
            mapping_validation: if main_ram_host_base.is_some() {
                "MainRAM validated by the USA Black 2 ROM code IREO; party decoding is a separate validation step.".to_string()
            } else {
                "UNKNOWN — no validated MainRAM candidate.".to_string()
            },
            main_ram_host_base: main_ram_host_base.map(|base| format!("0x{base:X}")),
            party_count_host_address,
        })
    }).collect()
}

fn read_party_block(memory: &ProcessMemory, head_address: usize) -> Result<Option<PartyUpdate>, String> {
    let header = memory.read(head_address, 8)?;
    let capacity = u32::from_le_bytes(header[0..4].try_into().unwrap());
    let count = u32::from_le_bytes(header[4..8].try_into().unwrap());
    if capacity != 6 || count > MAX_PARTY as u32 {
        return Ok(None);
    }
    if count == 0 {
        return Ok(Some(PartyUpdate { connected: true, party_count: 0, pokemon: Vec::new() }));
    }
    let raw = memory.read(head_address + 8, count as usize * PK5_PARTY_SIZE)?;
    let pokemon = decode_party_records(&raw, count as usize)?;
    Ok(Some(PartyUpdate { connected: true, party_count: count as u8, pokemon }))
}

fn read_mapped_party(memory: &ProcessMemory, main_ram_base: usize) -> Result<PartyUpdate, String> {
    let heads = [B2W2_US_DSI_PARTY_HEAD, B2W2_US_PARTY_HEAD];
    let mut attempted = Vec::new();
    for ds_head in heads {
        let mut hosts = vec![main_ram_base.saturating_add(ds_head)];
        if let Some(backing) = main_ram_host_address(main_ram_base, ds_head) {
            hosts.push(backing);
        }
        hosts.sort_unstable();
        hosts.dedup();
        for host in hosts {
            attempted.push(host);
            match read_party_block(memory, host) {
                Ok(Some(update)) => return Ok(update),
                Ok(None) => {}
                Err(_) => {}
            }
        }
    }
    Err(format!("USA Black 2 party block was not valid at hosts {attempted:X?}."))
}

fn decode_party_records(raw: &[u8], count: usize) -> Result<Vec<ScannedPokemon>, String> {
    if count > MAX_PARTY || raw.len() != count * PK5_PARTY_SIZE {
        return Err(format!(
            "party data has {} bytes for {} slots",
            raw.len(),
            count
        ));
    }
    let mut pokemon = Vec::with_capacity(count);
    for (index, record) in raw.chunks_exact(PK5_PARTY_SIZE).enumerate() {
        let mut decoded = decode(record).ok_or_else(|| {
            let header = record[..16]
                .iter()
                .map(|byte| format!("{byte:02X}"))
                .collect::<Vec<_>>()
                .join(" ");
            format!(
                "Black 2 party slot {} failed PK5 validation; raw[00..10]={header}.",
                index + 1
            )
        })?;
        decoded.party_slot = (index + 1) as u8;
        pokemon.push(decoded);
    }
    Ok(pokemon)
}


fn u16(data: &[u8], at: usize) -> u16 {
    u16::from_le_bytes([data[at], data[at + 1]])
}
fn u32(data: &[u8], at: usize) -> u32 {
    u32::from_le_bytes([data[at], data[at + 1], data[at + 2], data[at + 3]])
}

fn crypt(data: &mut [u8], mut seed: u32) {
    for chunk in data.chunks_exact_mut(2) {
        seed = seed.wrapping_mul(0x41C64E6D).wrapping_add(0x6073);
        let key = (seed >> 16) as u16;
        let value = u16(chunk, 0) ^ key;
        chunk.copy_from_slice(&value.to_le_bytes());
    }
}

fn gen5_species_name(species: u16) -> String {
    let Some(name) = (match species {
        494 => Some("Victini"),
        495 => Some("Snivy"),
        496 => Some("Servine"),
        497 => Some("Serperior"),
        498 => Some("Tepig"),
        499 => Some("Pignite"),
        500 => Some("Emboar"),
        501 => Some("Oshawott"),
        502 => Some("Dewott"),
        503 => Some("Samurott"),
        504 => Some("Patrat"),
        505 => Some("Watchog"),
        506 => Some("Lillipup"),
        507 => Some("Herdier"),
        508 => Some("Stoutland"),
        509 => Some("Purrloin"),
        510 => Some("Liepard"),
        511 => Some("Pansage"),
        512 => Some("Simisage"),
        513 => Some("Pansear"),
        514 => Some("Simisear"),
        515 => Some("Panpour"),
        516 => Some("Simipour"),
        517 => Some("Munna"),
        518 => Some("Musharna"),
        519 => Some("Pidove"),
        520 => Some("Tranquill"),
        521 => Some("Unfezant"),
        522 => Some("Blitzle"),
        523 => Some("Zebstrika"),
        524 => Some("Roggenrola"),
        525 => Some("Boldore"),
        526 => Some("Gigalith"),
        527 => Some("Woobat"),
        528 => Some("Swoobat"),
        529 => Some("Drilbur"),
        530 => Some("Excadrill"),
        531 => Some("Audino"),
        532 => Some("Timburr"),
        533 => Some("Gurdurr"),
        534 => Some("Conkeldurr"),
        535 => Some("Tympole"),
        536 => Some("Palpitoad"),
        537 => Some("Seismitoad"),
        538 => Some("Throh"),
        539 => Some("Sawk"),
        540 => Some("Sewaddle"),
        541 => Some("Swadloon"),
        542 => Some("Leavanny"),
        543 => Some("Venipede"),
        544 => Some("Whirlipede"),
        545 => Some("Scolipede"),
        546 => Some("Cottonee"),
        547 => Some("Whimsicott"),
        548 => Some("Petilil"),
        549 => Some("Lilligant"),
        550 => Some("Basculin-red-striped"),
        551 => Some("Sandile"),
        552 => Some("Krokorok"),
        553 => Some("Krookodile"),
        554 => Some("Darumaka"),
        555 => Some("Darmanitan-standard"),
        556 => Some("Maractus"),
        557 => Some("Dwebble"),
        558 => Some("Crustle"),
        559 => Some("Scraggy"),
        560 => Some("Scrafty"),
        561 => Some("Sigilyph"),
        562 => Some("Yamask"),
        563 => Some("Cofagrigus"),
        564 => Some("Tirtouga"),
        565 => Some("Carracosta"),
        566 => Some("Archen"),
        567 => Some("Archeops"),
        568 => Some("Trubbish"),
        569 => Some("Garbodor"),
        570 => Some("Zorua"),
        571 => Some("Zoroark"),
        572 => Some("Minccino"),
        573 => Some("Cinccino"),
        574 => Some("Gothita"),
        575 => Some("Gothorita"),
        576 => Some("Gothitelle"),
        577 => Some("Solosis"),
        578 => Some("Duosion"),
        579 => Some("Reuniclus"),
        580 => Some("Ducklett"),
        581 => Some("Swanna"),
        582 => Some("Vanillite"),
        583 => Some("Vanillish"),
        584 => Some("Vanilluxe"),
        585 => Some("Deerling"),
        586 => Some("Sawsbuck"),
        587 => Some("Emolga"),
        588 => Some("Karrablast"),
        589 => Some("Escavalier"),
        590 => Some("Foongus"),
        591 => Some("Amoonguss"),
        592 => Some("Frillish-male"),
        593 => Some("Jellicent-male"),
        594 => Some("Alomomola"),
        595 => Some("Joltik"),
        596 => Some("Galvantula"),
        597 => Some("Ferroseed"),
        598 => Some("Ferrothorn"),
        599 => Some("Klink"),
        600 => Some("Klang"),
        601 => Some("Klinklang"),
        602 => Some("Tynamo"),
        603 => Some("Eelektrik"),
        604 => Some("Eelektross"),
        605 => Some("Elgyem"),
        606 => Some("Beheeyem"),
        607 => Some("Litwick"),
        608 => Some("Lampent"),
        609 => Some("Chandelure"),
        610 => Some("Axew"),
        611 => Some("Fraxure"),
        612 => Some("Haxorus"),
        613 => Some("Cubchoo"),
        614 => Some("Beartic"),
        615 => Some("Cryogonal"),
        616 => Some("Shelmet"),
        617 => Some("Accelgor"),
        618 => Some("Stunfisk"),
        619 => Some("Mienfoo"),
        620 => Some("Mienshao"),
        621 => Some("Druddigon"),
        622 => Some("Golett"),
        623 => Some("Golurk"),
        624 => Some("Pawniard"),
        625 => Some("Bisharp"),
        626 => Some("Bouffalant"),
        627 => Some("Rufflet"),
        628 => Some("Braviary"),
        629 => Some("Vullaby"),
        630 => Some("Mandibuzz"),
        631 => Some("Heatmor"),
        632 => Some("Durant"),
        633 => Some("Deino"),
        634 => Some("Zweilous"),
        635 => Some("Hydreigon"),
        636 => Some("Larvesta"),
        637 => Some("Volcarona"),
        638 => Some("Cobalion"),
        639 => Some("Terrakion"),
        640 => Some("Virizion"),
        641 => Some("Tornadus-incarnate"),
        642 => Some("Thundurus-incarnate"),
        643 => Some("Reshiram"),
        644 => Some("Zekrom"),
        645 => Some("Landorus-incarnate"),
        646 => Some("Kyurem"),
        647 => Some("Keldeo-ordinary"),
        648 => Some("Meloetta-aria"),
        649 => Some("Genesect"),
        _ => None,
    }) else {
        return format!("Species #{species}");
    };
    name.to_string()
}

fn gen5_ability_name(ability_id: u8) -> String {
    match ability_id {
1 => "Stench".to_string(),
        3 => "Speed boost".to_string(),
        5 => "Sturdy".to_string(),
        6 => "Damp".to_string(),
        7 => "Limber".to_string(),
        8 => "Sand veil".to_string(),
        9 => "Static".to_string(),
        11 => "Water absorb".to_string(),
        14 => "Compound eyes".to_string(),
        18 => "Flash fire".to_string(),
        20 => "Own tempo".to_string(),
        22 => "Intimidate".to_string(),
        23 => "Shadow tag".to_string(),
        24 => "Rough skin".to_string(),
        26 => "Levitate".to_string(),
        27 => "Effect spore".to_string(),
        28 => "Synchronize".to_string(),
        29 => "Clear body".to_string(),
        31 => "Lightning rod".to_string(),
        32 => "Serene grace".to_string(),
        33 => "Swift swim".to_string(),
        34 => "Chlorophyll".to_string(),
        35 => "Illuminate".to_string(),
        38 => "Poison point".to_string(),
        39 => "Inner focus".to_string(),
        43 => "Soundproof".to_string(),
        45 => "Sand stream".to_string(),
        46 => "Pressure".to_string(),
        47 => "Thick fat".to_string(),
        49 => "Flame body".to_string(),
        50 => "Run away".to_string(),
        51 => "Keen eye".to_string(),
        53 => "Pickup".to_string(),
        54 => "Truant".to_string(),
        55 => "Hustle".to_string(),
        56 => "Cute charm".to_string(),
        57 => "Plus".to_string(),
        58 => "Minus".to_string(),
        60 => "Sticky hold".to_string(),
        61 => "Shed skin".to_string(),
        62 => "Guts".to_string(),
        65 => "Overgrow".to_string(),
        66 => "Blaze".to_string(),
        67 => "Torrent".to_string(),
        68 => "Swarm".to_string(),
        72 => "Vital spirit".to_string(),
        73 => "White smoke".to_string(),
        75 => "Shell armor".to_string(),
        78 => "Motor drive".to_string(),
        79 => "Rivalry".to_string(),
        81 => "Snow cloak".to_string(),
        82 => "Gluttony".to_string(),
        83 => "Anger point".to_string(),
        84 => "Unburden".to_string(),
        86 => "Simple".to_string(),
        88 => "Download".to_string(),
        89 => "Iron fist".to_string(),
        91 => "Adaptability".to_string(),
        92 => "Skill link".to_string(),
        93 => "Hydration".to_string(),
        98 => "Magic guard".to_string(),
        99 => "No guard".to_string(),
        101 => "Technician".to_string(),
        102 => "Leaf guard".to_string(),
        103 => "Klutz".to_string(),
        104 => "Mold breaker".to_string(),
        105 => "Super luck".to_string(),
        106 => "Aftermath".to_string(),
        107 => "Anticipation".to_string(),
        108 => "Forewarn".to_string(),
        109 => "Unaware".to_string(),
        110 => "Tinted lens".to_string(),
        113 => "Scrappy".to_string(),
        114 => "Storm drain".to_string(),
        115 => "Ice body".to_string(),
        116 => "Solid rock".to_string(),
        117 => "Snow warning".to_string(),
        119 => "Frisk".to_string(),
        120 => "Reckless".to_string(),
        125 => "Sheer force".to_string(),
        126 => "Contrary".to_string(),
        127 => "Unnerve".to_string(),
        128 => "Defiant".to_string(),
        129 => "Defeatist".to_string(),
        130 => "Cursed body".to_string(),
        131 => "Healer".to_string(),
        133 => "Weak armor".to_string(),
        140 => "Telepathy".to_string(),
        142 => "Overcoat".to_string(),
        143 => "Poison touch".to_string(),
        144 => "Regenerator".to_string(),
        145 => "Big pecks".to_string(),
        146 => "Sand rush".to_string(),
        147 => "Wonder skin".to_string(),
        148 => "Analytic".to_string(),
        149 => "Illusion".to_string(),
        151 => "Infiltrator".to_string(),
        152 => "Mummy".to_string(),
        153 => "Moxie".to_string(),
        154 => "Justified".to_string(),
        155 => "Rattled".to_string(),
        157 => "Sap sipper".to_string(),
        158 => "Prankster".to_string(),
        159 => "Sand force".to_string(),
        160 => "Iron barbs".to_string(),
        161 => "Zen mode".to_string(),
        162 => "Victory star".to_string(),
        163 => "Turboblaze".to_string(),
        164 => "Teravolt".to_string(),
        172 => "Competitive".to_string(),
        202 => "Slush rush".to_string(),
        _ => format!("Ability #{ability_id}"),
    }
}

// PKHeX's Gen IV/V block shuffle table, indexed by (PID >> 13) & 31.
const SHUFFLE: [[usize; 4]; 32] = [
    [0, 1, 2, 3],
    [0, 1, 3, 2],
    [0, 2, 1, 3],
    [0, 3, 1, 2],
    [0, 2, 3, 1],
    [0, 3, 2, 1],
    [1, 0, 2, 3],
    [1, 0, 3, 2],
    [2, 0, 1, 3],
    [3, 0, 1, 2],
    [2, 0, 3, 1],
    [3, 0, 2, 1],
    [1, 2, 0, 3],
    [1, 3, 0, 2],
    [2, 1, 0, 3],
    [3, 1, 0, 2],
    [2, 3, 0, 1],
    [3, 2, 0, 1],
    [1, 2, 3, 0],
    [1, 3, 2, 0],
    [2, 1, 3, 0],
    [3, 1, 2, 0],
    [2, 3, 1, 0],
    [3, 2, 1, 0],
    [0, 1, 2, 3],
    [0, 1, 3, 2],
    [0, 2, 1, 3],
    [0, 3, 1, 2],
    [0, 2, 3, 1],
    [0, 3, 2, 1],
    [1, 0, 2, 3],
    [1, 0, 3, 2],
];

fn decode(raw: &[u8]) -> Option<ScannedPokemon> {
    if raw.len() < PK5_PARTY_SIZE {
        return None;
    }
    let pid = u32(raw, 0);
    if pid == 0 || u16(raw, 4) != 0 {
        return None;
    }
    let checksum = u16(raw, 6);
    let mut blocks = [[0u8; 32]; 4];
    let raw_payload = &raw[8..PK5_STORED_SIZE];
    let raw_checksum = raw_payload.chunks_exact(2).fold(0u16, |sum, pair| {
        sum.wrapping_add(u16::from_le_bytes([pair[0], pair[1]]))
    });
    if raw_checksum == checksum {
        // Some runtime paths keep the 136-byte entity decrypted in RAM.
        for block in 0..4 {
            blocks[block].copy_from_slice(&raw_payload[block * 32..block * 32 + 32]);
        }
    } else {
        let mut encrypted = raw_payload.to_vec();
        crypt(&mut encrypted, checksum as u32);
        for stored in 0..4 {
            blocks[stored].copy_from_slice(&encrypted[stored * 32..stored * 32 + 32]);
        }
        let mut permutation = [0usize, 1, 2, 3];
        let mut slot_of = [0usize, 1, 2, 3];
        for index in 0..3 {
            let desired = SHUFFLE[((pid >> 13) & 31) as usize][index];
            let other = slot_of[desired];
            if other == index {
                continue;
            }
            blocks.swap(index, other);
            let block_at_index = permutation[index];
            permutation[other] = block_at_index;
            slot_of[block_at_index] = other;
        }
    }
    let calculated = blocks
        .iter()
        .flat_map(|block| block.chunks_exact(2))
        .fold(0u16, |sum, pair| {
            sum.wrapping_add(u16::from_le_bytes([pair[0], pair[1]]))
        });
    if calculated != checksum {
        return None;
    }
    let species = u16(&blocks[0], 0);
    if species == 0 || species > 649 {
        return None;
    }
    let tid = u16(&blocks[0], 4);
    let sid = u16(&blocks[0], 6);
    let ability_id = blocks[0][0x0D];
    let nature_id = blocks[1][0x19];
    let iv_word = u32(&blocks[1], 0x10);
    if nature_id >= 25 {
        return None;
    }
    let shiny_value = (pid & 0xFFFF) as u16 ^ (pid >> 16) as u16 ^ tid ^ sid;
    Some(ScannedPokemon {
        party_slot: 0,
        pid,
        otid: (sid as u32) << 16 | tid as u32,
        trainer_id: tid,
        secret_id: sid,
        species,
        species_name: gen5_species_name(species),
        national_dex: species,
        nature_id,
        nature_name: nature_name(nature_id).to_string(),
        shiny_value,
        ability_number: ability_id,
        ability_name: gen5_ability_name(ability_id),
        shiny: shiny_value < 8,
        checksum_valid: true,
        ivs: PokemonIvs {
            hp: (iv_word & 0x1F) as u8,
            attack: ((iv_word >> 5) & 0x1F) as u8,
            defense: ((iv_word >> 10) & 0x1F) as u8,
            speed: ((iv_word >> 15) & 0x1F) as u8,
            special_attack: ((iv_word >> 20) & 0x1F) as u8,
            special_defense: ((iv_word >> 25) & 0x1F) as u8,
        },
        evs: PokemonEvs {
            hp: blocks[0][0x10],
            attack: blocks[0][0x11],
            defense: blocks[0][0x12],
            speed: blocks[0][0x13],
            special_attack: blocks[0][0x14],
            special_defense: blocks[0][0x15],
        },
        level: None,
        stats: None,
    })
}

pub fn spawn(app: AppHandle, running: Arc<std::sync::atomic::AtomicBool>) -> JoinHandle<()> {
    thread::Builder::new().name("black2-melonds-party-scanner".to_string()).spawn(move || {
        let mut last: Option<PartyUpdate> = None;
        let mut last_process_state = None;
        let mut last_pid: Option<u32> = None;
        let mut mapping_warning_emitted = false;
        let mut last_mapping_base = None;
        let mut zero_party_probe_base = None;
        let mut last_party_error: Option<String> = None;
        let mut transient_party_failures = 0usize;
        while running.load(std::sync::atomic::Ordering::SeqCst) {
            let result = PROCESS_NAMES.iter().find_map(|name| find_process(name).ok().flatten());
            let process_detected = result.is_some();
            let current_pid = result.as_ref().map(|process| process.pid);
            if last_process_state != Some(process_detected) || last_pid != current_pid {
                eprintln!(
                    "[Black2/melonDS] process_detected={} pid={:?}",
                    process_detected,
                    current_pid
                );
                let _ = app.emit("emulator-connection", process_detected);
                last_process_state = Some(process_detected);
                last_pid = current_pid;
                last_mapping_base = current_pid.and_then(cached_mapping);
                zero_party_probe_base = None;
                last_party_error = None;
                transient_party_failures = 0;
            }
            let update = if let Some(process) = result {
                let mapped_party = match ProcessMemory::open(process.pid) {
                    Ok(memory) => {
                        let candidates = match last_mapping_base {
                            Some(base) => vec![base],
                            None => {
                                let fastmem_bases = main_ram_candidates(&memory);
                                let windows = contiguous_readable_windows(&memory);
                                let large_windows = windows.iter().filter(|window| window.1 >= MELONDS_MAIN_RAM_SIZE).count();
                                eprintln!(
                                    "[Black2/melonDS] one-shot probe PID {}: contiguous_windows={} windows_at_least_4MB={} IREO_fastmem_bases=[{}]",
                                    process.pid,
                                    windows.len(),
                                    large_windows,
                                    fastmem_bases.iter().map(|base| format!("0x{base:X}")).collect::<Vec<_>>().join(", ")
                                );
                                fastmem_bases
                            }
                        };
                        let candidate_base = candidates.first().copied();
                        let mut empty_party = None;
                        let mut decoded_party = None;
                        for base in candidates {
                            match read_mapped_party(&memory, base) {
                                Ok(update) if update.party_count > 0 => {
                                    decoded_party = Some((base, update));
                                    break;
                                }
                                Ok(update) => empty_party = Some((base, update)),
                                Err(error) => {
                                    if last_party_error.as_ref() != Some(&error) {
                                        let fastmem_count = memory
                                            .read(base + B2W2_US_PARTY_COUNT, 1)
                                            .map(|bytes| format!("0x{:02X}", bytes[0]))
                                            .unwrap_or_else(|_| "READERR".to_string());
                                        let backing_count = main_ram_host_address(base, B2W2_US_PARTY_COUNT)
                                            .and_then(|address| memory.read(address, 1).ok())
                                            .map(|bytes| format!("0x{:02X}", bytes[0]))
                                            .unwrap_or_else(|| "READERR".to_string());
                                        let backing_game_code = main_ram_host_address(base, DS_GAME_CODE_ADDRESS)
                                            .and_then(|address| memory.read(address, 4).ok())
                                            .map(|bytes| bytes.iter().map(|byte| format!("{byte:02X}")).collect::<Vec<_>>().join(""))
                                            .unwrap_or_else(|| "READERR".to_string());
                                        eprintln!(
                                            "[Black2/melonDS] party candidate rejected: FastMem9Start=0x{base:X} fastmem_count={fastmem_count} backing_count={backing_count} backing_game_code={backing_game_code} reason={error}"
                                        );
                                        eprintln!("[Black2/melonDS] party read failed: {error}");
                                        last_party_error = Some(error);
                                    }
                                }
                            }
                        }
                        let selected = decoded_party.or(empty_party);
                        match selected {
                        Some((base, update)) => {
                            if last_mapping_base != Some(base) {
                                eprintln!(
                                    "[Black2/melonDS] validated IREO FastMem9Start=0x{base:X}; party backing base=0x{:X}; game-code fastmem=0x{:X}; party-count host=0x{:X}; party host=0x{:X}",
                                    base.saturating_sub(MELONDS_MEMORY_TOTAL_SIZE),
                                    base + DS_GAME_CODE_ADDRESS,
                                    base + B2W2_US_DSI_PARTY_HEAD + 4,
                                    base + B2W2_US_DSI_PARTY_HEAD + 8
                                );
                                last_mapping_base = Some(base);
                                cache_mapping(process.pid, base);
                            }
                            if update.party_count == 0 && zero_party_probe_base != Some(base) {
                                let count_address = main_ram_host_address(base, B2W2_US_PARTY_COUNT).unwrap_or(0);
                                let party_address = main_ram_host_address(base, B2W2_US_PARTY).unwrap_or(0);
                                let count = memory.read(count_address, 1)
                                    .ok()
                                    .and_then(|bytes| bytes.first().copied())
                                    .unwrap_or(0xFF);
                                let head = memory.read(party_address, 16)
                                    .map(|bytes| bytes.iter().map(|byte| format!("{byte:02X}")).collect::<Vec<_>>().join(""))
                                    .unwrap_or_else(|_| "READERR".to_string());
                                eprintln!(
                                    "[Black2/melonDS] backing party probe MainRAM=0x{:X}: count_byte=0x{count:02X} party_head={head}",
                                    base.saturating_sub(MELONDS_MEMORY_TOTAL_SIZE),
                                );
                                zero_party_probe_base = Some(base);
                            }
                            last_party_error = None;
                            transient_party_failures = 0;
                            Some(update)
                        }
                        None if candidate_base.is_some() => {
                            // melonDS can briefly unmap or protect the party page
                            // while replacing the starter after a reset. The ROM
                            // code candidate is still valid, so keep it and retry
                            // instead of permanently disabling this PID.
                            transient_party_failures += 1;
                            if transient_party_failures < 20 {
                                Some(PartyUpdate { connected: true, party_count: 0, pokemon: Vec::new() })
                            } else {
                                eprintln!("[Black2/melonDS] party mapping unavailable for 2 seconds; re-probing FastMem layout");
                                last_mapping_base = None;
                                clear_cached_mapping(process.pid);
                                zero_party_probe_base = None;
                                transient_party_failures = 0;
                                None
                            }
                        }
                        None => {
                            last_mapping_base = None;
                            clear_cached_mapping(process.pid);
                            zero_party_probe_base = None;
                            transient_party_failures = 0;
                            None
                        }
                        }
                    }
                    Err(error) => {
                        eprintln!("[Black2/melonDS] failed to open PID {}: {error}", process.pid);
                        None
                    }
                };
                if mapped_party.is_none() && !mapping_warning_emitted {
                    let _ = app.emit("scanner-error", "melonDS is attached, but the USA Black 2 MainRAM mapping or party buffer could not be validated.");
                    mapping_warning_emitted = true;
                }
                if mapped_party.is_some() { mapping_warning_emitted = false; }
                mapped_party.unwrap_or(PartyUpdate { connected: true, party_count: 0, pokemon: Vec::new() })
            } else {
                mapping_warning_emitted = false;
                transient_party_failures = 0;
                PartyUpdate { connected: false, party_count: 0, pokemon: Vec::new() }
            };
            if last.as_ref() != Some(&update) {
                debug_party_update(&update);
                let _ = app.emit("party-updated", &update);
                last = Some(update);
            }
            thread::sleep(SCAN_INTERVAL);
        }
        let _ = app.emit("scanner-stopped", ());
    }).expect("failed to start Black 2 scanner")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore = "live melonDS diagnostic"]
    fn diagnose_live_melonds_layout() {
        let process = find_process("melonDS.exe").unwrap().unwrap();
        let memory = ProcessMemory::open(process.pid).unwrap();
        eprintln!("PID={} windows={:?}", process.pid, contiguous_readable_windows(&memory).into_iter().filter(|(_, size)| *size >= 0x400000).collect::<Vec<_>>());
        eprintln!("near FastMem={:?}", memory.regions().into_iter().filter(|r| r.base_address < 0x29D6FF30000 + 0x2000000 && r.base_address + r.size > 0x29D6FF30000usize.saturating_sub(0x2000000)).map(|r| (format!("0x{:X}", r.base_address), format!("0x{:X}", r.size), r.readable)).collect::<Vec<_>>());
        for region in memory.regions().into_iter().filter(|r| r.committed && r.readable && r.size >= 0x400000) {
            let scan_size = region.size.min(0x0400_0000);
            let Ok(bytes) = memory.read(region.base_address, scan_size) else { continue };
            for (offset, _window) in bytes.windows(4).enumerate().filter(|(_, w)| *w == BLACK2_US_GAME_CODE) {
                let code = region.base_address + offset;
                if let Some(base) = code.checked_sub(DS_GAME_CODE_ADDRESS) {
                    if base & (MELONDS_PAGE_SIZE - 1) == 0 {
                        eprintln!("aligned IREO candidate base=0x{base:X} code=0x{code:X}");
                        for address in [B2W2_US_PARTY_COUNT, B2W2_US_PARTY, 0x0223B4C4] {
                            let host = main_ram_host_address(base, address).unwrap();
                            eprintln!("  ds=0x{address:X} mapped=0x{host:X} bytes={:02X?} direct=0x{:X} direct_bytes={:02X?}", memory.read(host, 16).unwrap_or_default(), base + address, memory.read(base + address, 16).unwrap_or_default());
                        }
                        let direct_ram = memory.read(base + DS_MAIN_RAM_START, MELONDS_MAIN_RAM_SIZE).unwrap_or_default();
                        let direct_matches: Vec<_> = (0..direct_ram.len().saturating_sub(PK5_PARTY_SIZE)).step_by(4)
                            .filter(|offset| decode(&direct_ram[*offset..*offset + PK5_PARTY_SIZE]).is_some())
                            .take(8).map(|offset| base + DS_MAIN_RAM_START + offset).collect();
                        eprintln!("  direct PK5 candidates={direct_matches:X?}");
                        for address in [0x027F_FE00usize, 0x023F_FE00, 0x02FF_FE0C] {
                            eprintln!("  header ds=0x{address:X} direct={:02X?} backing={:02X?}", memory.read(base + address, 32).unwrap_or_default(), main_ram_host_address(base, address).and_then(|host| memory.read(host, 32).ok()).unwrap_or_default());
                        }
                        let mut full_matches = Vec::new();
                        for region in memory.regions().into_iter().filter(|r| r.committed && r.readable && r.size >= 0x0100_0000) {
                            let mut offset = 0usize;
                            while offset < region.size {
                                let size = (region.size - offset).min(4 * 1024 * 1024);
                                let Ok(chunk) = memory.read(region.base_address + offset, size) else { offset += size; continue };
                                for at in (0..chunk.len().saturating_sub(PK5_PARTY_SIZE)).step_by(4) {
                                    if decode(&chunk[at..at + PK5_PARTY_SIZE]).is_some() {
                                        full_matches.push(region.base_address + offset + at);
                                        if full_matches.len() >= 16 { break; }
                                    }
                                }
                                if full_matches.len() >= 16 { break; }
                                offset += size;
                            }
                            if full_matches.len() >= 16 { break; }
                        }
                        for address in &full_matches {
                            let raw = memory.read(*address, PK5_PARTY_SIZE).unwrap_or_default();
                            eprintln!("  full PK5 0x{address:X} head={:02X?} decoded={:?}", &raw[..raw.len().min(16)], decode(&raw).map(|pokemon| (pokemon.species, pokemon.pid, pokemon.trainer_id, pokemon.secret_id)));
                        }
                        let mut party_shapes = Vec::new();
                        for region in memory.regions().into_iter().filter(|r| r.committed && r.readable && r.size >= 0x0100_0000) {
                            let mut offset = 0usize;
                            while offset < region.size {
                                let size = (region.size - offset).min(4 * 1024 * 1024);
                                let Ok(chunk) = memory.read(region.base_address + offset, size) else { offset += size; continue };
                                for at in (0..chunk.len().saturating_sub(8 + PK5_PARTY_SIZE)).step_by(4) {
                                    if u32::from_le_bytes(chunk[at..at + 4].try_into().unwrap()) == 6
                                        && (1..=6).contains(&u32::from_le_bytes(chunk[at + 4..at + 8].try_into().unwrap()))
                                        && decode(&chunk[at + 8..at + 8 + PK5_PARTY_SIZE]).is_some()
                                    {
                                        party_shapes.push(region.base_address + offset + at);
                                    }
                                }
                                offset += size;
                            }
                        }
                        eprintln!("  party header shapes={party_shapes:X?}");
                        for address in &party_shapes {
                            let raw = memory.read(address + 8, PK5_PARTY_SIZE).unwrap_or_default();
                            eprintln!("  party shape 0x{address:X} header={:02X?} slot={:?}", memory.read(*address, 8).unwrap_or_default(), decode(&raw).map(|pokemon| (pokemon.species, pokemon.pid, pokemon.trainer_id, pokemon.secret_id)));
                        }
                    }
                }
            }
        }
    }

    #[test]
    #[ignore = "requires the user's running melonDS session"]
    fn live_party_block_decodes_from_melonds() {
        let process = find_process("melonDS.exe").unwrap().unwrap();
        let memory = ProcessMemory::open(process.pid).unwrap();
        let base = find_fastmem_bases(&memory).into_iter().next().unwrap();
        let update = read_mapped_party(&memory, base).unwrap();
        assert!(update.party_count > 0);
        assert_eq!(update.party_count as usize, update.pokemon.len());
        assert!(update.pokemon.iter().all(|pokemon| pokemon.checksum_valid));
        eprintln!("LIVE PARTY base=0x{base:X} count={} pokemon={:?}", update.party_count, update.pokemon.iter().map(|pokemon| (pokemon.species_name.clone(), pokemon.nature_name.clone(), pokemon.ability_name.clone(), pokemon.ivs.clone())).collect::<Vec<_>>());
    }

    fn valid_decrypted_pk5(species: u16) -> [u8; PK5_PARTY_SIZE] {
        let mut raw = [0u8; PK5_PARTY_SIZE];
        raw[0..4].copy_from_slice(&0x1234_5678u32.to_le_bytes());
        raw[8..10].copy_from_slice(&species.to_le_bytes());
        raw[12..14].copy_from_slice(&1234u16.to_le_bytes());
        raw[14..16].copy_from_slice(&4321u16.to_le_bytes());
        let checksum = raw[8..PK5_STORED_SIZE]
            .chunks_exact(2)
            .fold(0u16, |sum, pair| {
                sum.wrapping_add(u16::from_le_bytes([pair[0], pair[1]]))
            });
        raw[6..8].copy_from_slice(&checksum.to_le_bytes());
        raw
    }

    #[test]
    fn translates_ds_main_ram_addresses_to_canonical_backing_ram() {
        let fastmem = 0x1000_0000usize;
        let backing = fastmem - MELONDS_MEMORY_TOTAL_SIZE;
        assert_eq!(
            main_ram_host_address(fastmem, DS_MAIN_RAM_START),
            Some(backing)
        );
        assert_eq!(
            main_ram_host_address(fastmem, B2W2_US_PARTY),
            Some(backing + 0x21E3EC)
        );
        assert_eq!(
            main_ram_host_address(fastmem, DS_GAME_CODE_ADDRESS),
            Some(backing + (0xFFFE0C % MELONDS_MAIN_RAM_SIZE))
        );
        assert_eq!(main_ram_host_address(fastmem, DS_MAIN_RAM_START - 1), None);
        assert_eq!(
            main_ram_host_address(fastmem, DS_MAIN_RAM_START + DS_MAIN_RAM_MIRROR_SIZE),
            None
        );
        assert_eq!(main_ram_host_address(0x1000, B2W2_US_PARTY), None);
    }

    #[test]
    fn decodes_valid_pk5_and_rejects_unrelated_data() {
        let record = valid_decrypted_pk5(495);
        let decoded = decode(&record).expect("valid PK5 should decode");
        assert_eq!(decoded.species, 495);
        assert_eq!(decoded.trainer_id, 1234);
        assert_eq!(decoded.secret_id, 4321);

        let mut invalid = record;
        invalid[8..10].copy_from_slice(&0u16.to_le_bytes());
        assert!(decode(&invalid).is_none());
        assert!(decode(&[0u8; PK5_PARTY_SIZE - 1]).is_none());
    }

    #[test]
    fn decodes_zero_and_nonzero_party_fixtures() {
        assert!(
            decode_party_records(&[], 0)
                .expect("empty party should be valid")
                .is_empty()
        );
        let first = valid_decrypted_pk5(495);
        let second = valid_decrypted_pk5(496);
        let mut fixture = Vec::from(first);
        fixture.extend_from_slice(&second);
        let party = decode_party_records(&fixture, 2).expect("two valid slots should decode");
        assert_eq!(party.len(), 2);
        assert!(decode_party_records(&fixture[..PK5_PARTY_SIZE], 2).is_err());
        assert!(decode_party_records(&vec![0u8; PK5_PARTY_SIZE], 1).is_err());
    }

}
