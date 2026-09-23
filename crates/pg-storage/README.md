# pg-storage — Local Storage & Caching Adapters

`pg-storage` provides thread-safe in-memory caching and persistent storage abstractions for Phishtra client platforms.

---

## ⚡ Architecture

- **LRU Scan Cache**: Bounded ring-buffer cache (`parking_lot::RwLock<LruCache>`) storing normalized URL scan results to eliminate redundant computation.
- **In-Memory Storage Adapter**: Fast volatile storage backend for WASM environments where disk I/O is prohibited.
- **Persistence Abstract Trait**: Standard interface implemented by platform-specific storage engines (Room DB on Android, SQLite/LocalFile on Desktop).
