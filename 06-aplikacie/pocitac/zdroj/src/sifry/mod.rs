// SPDX-License-Identifier: Apache-2.0
//! Overenie podpisu vydania: SHA-256 a ECDSA P-256, bez cudzích balíkov.

// Kód je zo spoločného základu a má ostať zhodný s ním.
#![allow(clippy::chunks_exact_to_as_chunks)]

pub mod ec;
pub mod sha2;
mod velke;
