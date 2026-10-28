# scripts/generator/section4_deep_dive.py
"""Section 4: Comprehensive Module-By-Module Deep Dive (Master Assembler)."""

from .section4_crates import generate_section4_crates
from .section4_backend import generate_section4_backend
from .section4_extension import generate_section4_extension
from .section4_android import generate_section4_android
from .section4_desktop_ios_web import generate_section4_desktop_ios_web
from .section4_rulepacks_packages import generate_section4_rulepacks_packages

def generate_section4() -> str:
    parts = [
        generate_section4_crates(),
        generate_section4_backend(),
        generate_section4_extension(),
        generate_section4_android(),
        generate_section4_desktop_ios_web(),
        generate_section4_rulepacks_packages()
    ]
    return "\n".join(parts)

