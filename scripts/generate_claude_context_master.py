# scripts/generate_claude_context_master.py
"""Master generator script for CLAUDE_CONTEXT_MASTER.md.
Constructs the complete engineering specification artifact mapping the Phishtra repository.
"""

import os
import sys
import time

# Ensure scripts directory is on sys.path
sys.path.insert(0, os.path.abspath("scripts"))

from generator.section1_executive import generate_section1
from generator.section2_global_state import generate_section2
from generator.section3_data_schema import generate_section3
from generator.section4_deep_dive import generate_section4
from generator.section5_compliance import generate_section5

OUTPUT_FILE = os.path.abspath("CLAUDE_CONTEXT_MASTER.md")

def write_master():
    start_time = time.time()
    print(f"Generating master context document: {OUTPUT_FILE}...")
    
    sections = [
        ("Section 1: Executive Architecture Overview", generate_section1),
        ("Section 2: Global State & Environment Configuration", generate_section2),
        ("Section 3: Data & Schema Modeling", generate_section3),
        ("Section 4: Comprehensive Module-By-Module Deep Dive", generate_section4),
        ("Section 5: Claude Interface & Compliance Rules", generate_section5),
    ]
    
    total_lines = 0
    with open(OUTPUT_FILE, "w", encoding="utf-8") as out:
        for title, func in sections:
            sec_start = time.time()
            print(f"Generating {title}...")
            content = func()
            out.write(content)
            out.write("\n\n")
            lines = content.count("\n")
            total_lines += lines
            print(f"  -> Done in {time.time() - sec_start:.2f}s ({lines} lines)")
            
    file_size_mb = os.path.getsize(OUTPUT_FILE) / (1024 * 1024)
    duration = time.time() - start_time
    print(f"Successfully generated {OUTPUT_FILE}")
    print(f"Total lines: {total_lines}")
    print(f"File size: {file_size_mb:.2f} MB")
    print(f"Completed in {duration:.2f} seconds.")

if __name__ == "__main__":
    write_master()
