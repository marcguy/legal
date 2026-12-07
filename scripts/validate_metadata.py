#!/usr/bin/env python3
"""Read-only structural checks for ServiceNow source-control XML."""
from pathlib import Path
import sys
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
EXPECTED_SCOPE = "x_2326424_legal_0"
EXPECTED_ID = "852601f30ffc5750a5226dd530d1b2bd"


def main():
    props = ROOT / "sn_source_control.properties"
    if not props.is_file():
        print("FAIL: missing sn_source_control.properties", file=sys.stderr)
        return 1
    entries = dict(line.split("=", 1) for line in props.read_text().splitlines()
                   if line.strip() and not line.lstrip().startswith("#") and "=" in line)
    configured = entries.get("path", "").strip().lstrip("/")
    app = (ROOT / configured).resolve()
    if not configured or app == ROOT or ROOT not in app.parents or not app.is_dir():
        print("FAIL: invalid application path", file=sys.stderr)
        return 1
    files = sorted(app.rglob("*.xml"))
    failures = []
    for path in files:
        try:
            root = ET.parse(path).getroot()
            section = root.find('sys_ui_section')
            if section is not None and section.get('section_id'):
                record = section.find('sys_ui_section')
                if record is None or record.findtext('sys_id') != section.get('section_id'):
                    failures.append(f'{path.relative_to(ROOT)}: missing or mismatched form section record')
            related = root.find('sys_ui_related_list')
            if related is not None and related.get('table'):
                record = related.find('sys_ui_related_list')
                if record is None or not record.findtext('sys_id') or record.findtext('name') != related.get('table'):
                    failures.append(f'{path.relative_to(ROOT)}: missing or mismatched related-list configuration')
                else:
                    for entry in related.findall('sys_ui_related_list_entry'):
                        if entry.findtext('list_id') != record.findtext('sys_id'):
                            failures.append(f'{path.relative_to(ROOT)}: related-list entry points at another configuration')
        except (ET.ParseError, OSError) as exc:
            failures.append(f"{path.relative_to(ROOT)}: {exc}")
    identity = app / f"sys_app_{EXPECTED_ID}.xml"
    if not identity.is_file():
        failures.append("Missing expected application identity record")
    else:
        try:
            record = ET.parse(identity).getroot().find("sys_app")
            if record is None or record.findtext("sys_id") != EXPECTED_ID or record.findtext("scope") != EXPECTED_SCOPE:
                failures.append("Application sys_id or scope differs from expected identity")
        except (ET.ParseError, OSError):
            pass  # Already reported by the XML scan.
    if not files:
        failures.append("No application XML files found")
    if failures:
        print("FAIL:\n" + "\n".join(failures), file=sys.stderr)
        return 1
    print(f"PASS: {len(files)} XML files parsed; application identity and path verified.")
    print("ServiceNow import validation and instance runtime tests are still required.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
