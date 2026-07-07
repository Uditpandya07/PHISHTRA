#!/usr/bin/env python3
import json
import os
import sys

def get_keys(d, prefix=''):
    keys = set()
    for k, v in d.items():
        if isinstance(v, dict):
            keys.update(get_keys(v, f"{prefix}{k}."))
        else:
            keys.add(f"{prefix}{k}")
    return keys

def main():
    locales_dir = os.path.join("packages", "ui-shared", "locales")
    en_file = os.path.join(locales_dir, "en.json")
    
    if not os.path.exists(en_file):
        print(f"Error: Base locale file not found: {en_file}")
        sys.exit(1)
        
    with open(en_file, 'r', encoding='utf-8') as f:
        en_data = json.load(f)
        
    en_keys = get_keys(en_data)
    
    missing = False
    for filename in os.listdir(locales_dir):
        if filename.endswith(".json") and filename != "en.json":
            filepath = os.path.join(locales_dir, filename)
            with open(filepath, 'r', encoding='utf-8') as f:
                locale_data = json.load(f)
                
            locale_keys = get_keys(locale_data)
            missing_keys = en_keys - locale_keys
            
            if missing_keys:
                print(f"Error: {filename} is missing keys: {', '.join(missing_keys)}")
                missing = True
                
    if missing:
        sys.exit(1)
    else:
        print("All locales are up to date and match en.json keys.")

if __name__ == "__main__":
    main()
