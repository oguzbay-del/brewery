//! Integration tests for the ZIP writer in `interchange::zip`.
//!
//! The tests use the public API only: `ZipWriter::new`, `ZipWriter::add` and
//! `ZipWriter::finish`. They read the output bytes to check the signatures and
//! the sizes in the local file headers, the central directory and the end
//! record.

use interchange::zip::ZipWriter;

/// Signature of a local file header.
const LOCAL: [u8; 4] = *b"PK\x03\x04";
/// Signature of a central directory header.
const CENTRAL: [u8; 4] = *b"PK\x01\x02";
/// Signature of the end of central directory record.
const END: [u8; 4] = *b"PK\x05\x06";
/// Size of a local file header, without the name and the extra field.
const LOCAL_FIXED: usize = 30;
/// Size of a central directory header, without the name and the extra field.
const CENTRAL_FIXED: usize = 46;
/// Size of the end of central directory record, without a comment.
const END_FIXED: usize = 22;

fn u16_at(bytes: &[u8], at: usize) -> u16 {
    u16::from_le_bytes([bytes[at], bytes[at + 1]])
}

fn u32_at(bytes: &[u8], at: usize) -> u32 {
    u32::from_le_bytes([bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]])
}

fn to_usize(value: u32) -> usize {
    match usize::try_from(value) {
        Ok(value) => value,
        Err(error) => panic!("32-bit value conversion failed: {error}"),
    }
}

/// The total entry count of the end record.
fn entry_count(bytes: &[u8]) -> u16 {
    u16_at(bytes, bytes.len() - END_FIXED + 10)
}

/// One entry, read from the local header.
struct Entry<'a> {
    name: &'a str,
    data: &'a [u8],
    crc: u32,
}

/// Reads all entries from the local headers.
fn read_entries(bytes: &[u8]) -> Vec<Entry<'_>> {
    let dir_offset = to_usize(u32_at(bytes, bytes.len() - END_FIXED + 16));
    let mut at = 0;
    let mut entries = Vec::new();
    while at < dir_offset {
        assert_eq!(bytes[at..at + 4], LOCAL, "local header signature");
        let crc = u32_at(bytes, at + 14);
        let size = to_usize(u32_at(bytes, at + 18));
        let name_len = usize::from(u16_at(bytes, at + 26));
        let extra_len = usize::from(u16_at(bytes, at + 28));
        assert_eq!(extra_len, 0, "the writer adds no extra field");
        let name_start = at + LOCAL_FIXED;
        let name_end = name_start + name_len;
        let name = match std::str::from_utf8(&bytes[name_start..name_end]) {
            Ok(name) => name,
            Err(error) => panic!("entry name is not UTF-8: {error}"),
        };
        entries.push(Entry {
            name,
            data: &bytes[name_end..name_end + size],
            crc,
        });
        at = name_end + size;
    }
    assert_eq!(at, dir_offset, "local entries end at the central directory");
    entries
}

#[test]
fn empty_archive_has_only_the_end_record() {
    let bytes = ZipWriter::new().finish().expect("finish succeeds");

    assert_eq!(bytes.len(), END_FIXED);
    assert_eq!(&bytes[..4], &END[..], "end record signature");
    assert_eq!(u16_at(&bytes, 8), 0, "no entry on this disk");
    assert_eq!(u16_at(&bytes, 10), 0, "no entry in total");
    assert_eq!(u32_at(&bytes, 12), 0, "central directory size is zero");
    assert_eq!(u32_at(&bytes, 16), 0, "central directory offset is zero");
    assert_eq!(u16_at(&bytes, 20), 0, "no comment");
    assert_eq!(entry_count(&bytes), 0);
}

#[test]
fn one_file_has_a_local_header_and_an_end_record() {
    let mut zip = ZipWriter::new();
    zip.add("a.txt", b"hi").expect("add succeeds");
    let bytes = zip.finish().expect("finish succeeds");

    assert_eq!(&bytes[..4], &LOCAL[..], "local header signature first");
    assert_eq!(
        &bytes[bytes.len() - END_FIXED..bytes.len() - END_FIXED + 4],
        &END[..],
        "end record signature last"
    );
    assert_eq!(entry_count(&bytes), 1);
    assert_eq!(u16_at(&bytes, 6) & 0x0800, 0x0800, "the UTF-8 flag is set");
    assert_eq!(&bytes[LOCAL_FIXED..LOCAL_FIXED + 5], &b"a.txt"[..]);

    let entries = read_entries(&bytes);
    assert_eq!(entries.len(), 1);
    assert_eq!(entries[0].name, "a.txt");
    assert_eq!(entries[0].data, &b"hi"[..]);
    assert_ne!(entries[0].crc, 0, "CRC of non-empty data is not zero");
}

#[test]
fn several_files_set_the_entry_count() {
    let mut zip = ZipWriter::new();
    zip.add("bir.txt", b"1").expect("first add succeeds");
    zip.add("iki.txt", b"22").expect("second add succeeds");
    zip.add("uc.txt", b"333").expect("third add succeeds");
    let bytes = zip.finish().expect("finish succeeds");

    assert_eq!(
        u16_at(&bytes, bytes.len() - END_FIXED + 8),
        3,
        "entries on this disk"
    );
    assert_eq!(entry_count(&bytes), 3, "entries in total");

    let entries = read_entries(&bytes);
    let names: Vec<&str> = entries.iter().map(|entry| entry.name).collect();
    assert_eq!(names, ["bir.txt", "iki.txt", "uc.txt"]);
    assert_eq!(entries[1].data, &b"22"[..]);
}

#[test]
fn file_with_empty_data_has_zero_crc_and_size() {
    let mut zip = ZipWriter::new();
    zip.add("bos.txt", b"").expect("add succeeds");
    let bytes = zip.finish().expect("finish succeeds");

    assert_eq!(u32_at(&bytes, 14), 0, "CRC of empty data is zero");
    assert_eq!(u32_at(&bytes, 18), 0, "compressed size is zero");
    assert_eq!(u32_at(&bytes, 22), 0, "uncompressed size is zero");

    let entries = read_entries(&bytes);
    assert_eq!(entries.len(), 1);
    assert_eq!(entries[0].name, "bos.txt");
    assert_eq!(entries[0].crc, 0);
    assert!(entries[0].data.is_empty());
}

#[test]
fn unicode_name_uses_the_utf8_byte_length() {
    let name = "reçete-çay.txt";
    let mut zip = ZipWriter::new();
    zip.add(name, b"x").expect("add succeeds");
    let bytes = zip.finish().expect("finish succeeds");

    let name_len = usize::from(u16_at(&bytes, 26));
    assert_eq!(name_len, name.len(), "the name length counts bytes");
    assert_ne!(name_len, name.chars().count(), "the name has a wide letter");
    assert_eq!(u16_at(&bytes, 6) & 0x0800, 0x0800, "the UTF-8 flag is set");
    assert_eq!(read_entries(&bytes)[0].name, name);
}

#[test]
fn empty_name_is_rejected() {
    let mut zip = ZipWriter::new();
    assert!(zip.add("", b"x").is_err(), "accepted an empty name");

    let bytes = zip.finish().expect("finish succeeds after a rejected add");
    assert_eq!(bytes.len(), END_FIXED, "the archive has no entry");
    assert_eq!(&bytes[..4], &END[..]);
    assert_eq!(entry_count(&bytes), 0);
}

#[test]
fn names_with_a_parent_part_are_rejected() {
    let mut zip = ZipWriter::new();
    for name in ["../x.txt", "a/../b.txt", "..", "a/..", "dizin/../../x.txt"] {
        assert!(zip.add(name, b"x").is_err(), "accepted the name {name}");
    }
    assert!(
        zip.add("dizin/alt/x.txt", b"x").is_ok(),
        "rejected a nested name"
    );

    let bytes = zip.finish().expect("finish succeeds");
    assert_eq!(entry_count(&bytes), 1);
    assert_eq!(read_entries(&bytes)[0].name, "dizin/alt/x.txt");
}

#[test]
fn names_with_a_backslash_or_an_absolute_start_are_rejected() {
    let mut zip = ZipWriter::new();
    assert!(
        zip.add("/etc/x", b"x").is_err(),
        "accepted an absolute name"
    );
    assert!(zip.add("a\\b", b"x").is_err(), "accepted a backslash");

    let long = "a".repeat(256);
    assert!(zip.add(&long, b"x").is_err(), "accepted a 256-byte name");
    let limit = "a".repeat(255);
    assert!(zip.add(&limit, b"x").is_ok(), "rejected a 255-byte name");

    let bytes = zip.finish().expect("finish succeeds");
    assert_eq!(entry_count(&bytes), 1);
    assert_eq!(read_entries(&bytes)[0].name, limit);
}

#[test]
fn duplicate_name_is_accepted() {
    let mut zip = ZipWriter::new();
    zip.add("ayni.txt", b"bir").expect("first add succeeds");
    zip.add("ayni.txt", b"iki").expect("second add succeeds");
    let bytes = zip.finish().expect("finish succeeds");

    assert_eq!(entry_count(&bytes), 2);
    let entries = read_entries(&bytes);
    assert_eq!(entries.len(), 2);
    assert_eq!(entries[0].name, entries[1].name);
    assert_eq!(entries[0].data, &b"bir"[..]);
    assert_eq!(entries[1].data, &b"iki"[..]);
}

#[test]
fn data_larger_than_64_kib_is_stored_whole() {
    let data: Vec<u8> = (0..70_000usize)
        .map(|i| u8::try_from(i % 251).expect("value fits in u8"))
        .collect();
    let mut zip = ZipWriter::new();
    zip.add("buyuk.bin", &data).expect("add succeeds");
    let bytes = zip.finish().expect("finish succeeds");

    assert_eq!(to_usize(u32_at(&bytes, 18)), data.len(), "stored size");
    assert_eq!(entry_count(&bytes), 1);
    let entries = read_entries(&bytes);
    assert_eq!(entries[0].data.len(), data.len());
    assert_eq!(entries[0].data, data.as_slice());
}

#[test]
fn central_directory_follows_the_file_data() {
    let mut zip = ZipWriter::new();
    zip.add("a.txt", b"abc").expect("first add succeeds");
    zip.add("b.txt", b"defgh").expect("second add succeeds");
    let bytes = zip.finish().expect("finish succeeds");

    let dir_offset = to_usize(u32_at(&bytes, bytes.len() - END_FIXED + 16));
    let dir_size = to_usize(u32_at(&bytes, bytes.len() - END_FIXED + 12));
    let entries = read_entries(&bytes);
    let body_len: usize = entries
        .iter()
        .map(|entry| LOCAL_FIXED + entry.name.len() + entry.data.len())
        .sum();
    assert_eq!(dir_offset, body_len, "the directory starts after the data");
    assert_eq!(
        dir_offset + dir_size + END_FIXED,
        bytes.len(),
        "archive length"
    );

    let mut at = dir_offset;
    for entry in &entries {
        assert_eq!(bytes[at..at + 4], CENTRAL, "central header signature");
        let name_len = usize::from(u16_at(&bytes, at + 28));
        assert_eq!(name_len, entry.name.len());
        at += CENTRAL_FIXED + name_len;
    }
    assert_eq!(at, dir_offset + dir_size, "the directory holds all headers");
}
