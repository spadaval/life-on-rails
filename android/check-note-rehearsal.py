#!/usr/bin/env python3
"""Check exported merged manifests without installing an APK or touching a device."""
import hashlib
import pathlib
import sys
import xml.etree.ElementTree as ET

out = pathlib.Path(sys.argv[1])
a = "{http://schemas.android.com/apk/res/android}"
# Both builders clear and replace this directory on each run. Old fallback
# exports below intermediates/ cannot supply a missing variant.
manifests = list((out / "merged_manifests").rglob("AndroidManifest.xml"))

def load(variant):
    paths = [p for p in manifests if variant in p.parts and "process" + variant[0].upper() + variant[1:] + "Manifest" in p.parts]
    assert len(paths) == 1, f"Expected one exported {variant} manifest; found {len(paths)}"
    return ET.parse(paths[0]).getroot()

root = load("noteRehearsal")
assert root.attrib["package"] == "com.spadaval.lor.noterehearsal"
app = root.find("application")
assert app.attrib[a + "allowBackup"] == "false"
assert app.attrib[a + "taskAffinity"] == "com.spadaval.lor.noterehearsal"
assert not any(app.findall(tag) for tag in ("receiver", "service", "provider", "activity-alias"))
activities = app.findall("activity")
assert {c.attrib[a + "name"] for c in activities} == {
    "com.spadaval.lor.quicksend.NoteRehearsalActivity", "com.spadaval.lor.quicksend.QuickSendActivity"}
assert all("HOME" not in c.attrib.get(a + "name", "") and "BOOT" not in c.attrib.get(a + "name", "") for c in root.iter())
sheet = next(c for c in activities if c.attrib[a + "name"].endswith("QuickSendActivity"))
assert sheet.attrib[a + "taskAffinity"] == "com.spadaval.lor.noterehearsal.quicksend"
assert sheet.attrib[a + "exported"] == "false"
assert {p.attrib[a + "name"] for p in root.findall("uses-permission")} == {"android.permission.INTERNET"}
release = load("release")
assert release.attrib["package"] == "com.spadaval.lor"
release_app = release.find("application")
assert any(c.attrib.get(a + "name") == "android.intent.category.HOME" for c in release_app.iter())
assert any(c.attrib.get(a + "name") == "com.spadaval.lor.home.HomeActivity" for c in release_app.findall("activity"))
assert any(c.attrib.get(a + "name") == "com.spadaval.lor.live.ApprovalReceiver" for c in release_app.findall("receiver"))
assert not any("Rehearsal" in c.attrib.get(a + "name", "") for c in release_app.iter())
apk = out / "outputs/apk/noteRehearsal/app-noteRehearsal.apk"
assert apk.is_file()
print("Isolated and release merged manifests passed.")
print(hashlib.sha256(apk.read_bytes()).hexdigest(), apk)
