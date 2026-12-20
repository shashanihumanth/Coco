# Data lives in the OS app-data directory with rolling local backups

Coco stores its SQLite database in the operating system's application-data directory (`COCO_DATA_DIR` overrides it), not inside the repository, and keeps the last 7 daily copies in a sibling `backups/` folder made at startup. Keeping user data outside the repo survives code updates and avoids accidental commits; JSON export/import is the portable escape hatch because there is no cloud backup or sync.
