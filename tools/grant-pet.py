#!/usr/bin/env python3
import runpy
import sys
from pathlib import Path

if __name__ == "__main__":
    sys.argv.insert(1, "pet")
    runpy.run_path(str(Path(__file__).with_name("account-item-transport.py")), run_name="__main__")
