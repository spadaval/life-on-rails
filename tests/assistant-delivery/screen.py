"""Record one visible composer state from an agent-device text snapshot.

Read stdin only. Nothing here drives the device. Keep event names and
counts, never the incoming screen text, in the trial evidence directory.
"""
import json
import os
from pathlib import Path
import re
import sys
import tempfile


def check(name, screen):
    assert 'Fictional inbox · delivery check' in screen
    assert '[group] "Inbox" [selected]' in screen
    fields = re.findall(r'\[text-field\] "([^"]*)"', screen)
    expected = "Ferry later" if name == "edited" else "Ferry arrival"
    assert fields == [expected], "Check the draft text"
    buttons = re.findall(r'\[button\] "([^"]*)"([^\n]*)', screen)
    enabled = [label for label, detail in buttons if "[disabled]" not in detail]
    if name in ("down", "evicted"):
        assert "Check" in enabled and "Send" not in enabled
        assert "Remove quote" in enabled
        if name == "down":
            assert "Not up to date" in screen or "Last updated" in screen
            assert "Replying to: Original ferry timetable" in screen
        else:
            assert "Reply to an earlier message" in screen
            assert "Original ferry timetable" not in screen
    else:
        assert "The earlier message may still arrive. Sending again may duplicate it." in screen
        assert "Check" not in enabled and "Remove quote" not in enabled
        assert "Message accepted" not in screen
        if name == "retained":
            assert "Send" in enabled
        else:
            assert "Send" not in enabled
            assert any(label == "Sending…" and "[disabled]" in rest for label, rest in buttons)


# The fourth reply stays withheld until both in-flight edits are visible.
STEPS = {
    "down": ("read-offline", 1),
    "evicted": ("read-evicted", 1),
    "edited": ("pause-for-newer-edit", 4),
    "retyped": ("pause-for-newer-edit", 4),
    "retained": ("read", 4),
}


def record(case, step):
    assert __debug__ and case.name == "phone" and case.resolve() == case
    assert case.stat().st_uid == os.getuid() and case.stat().st_mode & 0o777 == 0o700
    assert (case / "phone.sock").is_socket() and not (case / "abort").exists()
    evidence = case / "evidence"
    prior = list(STEPS)[:list(STEPS).index(step)]
    assert sorted(evidence.glob("*.ok")) == sorted(evidence / (s + ".ok") for s in prior)
    event, calls = STEPS[step]
    current = json.loads((case / "activity.jsonl").read_text().splitlines()[-1])
    assert current["event"] == event and current["calls"] == calls, "Wrong trial step"
    check(step, sys.stdin.read())
    # Publish complete evidence once. Do not replace an earlier observation.
    with tempfile.NamedTemporaryFile(dir=evidence, mode="w") as out:
        out.write(step + "\n")
        out.flush()
        os.link(out.name, evidence / (step + ".ok"))
    print("Confirmed", step)


if __name__ == "__main__":
    record(Path(sys.argv[1]), sys.argv[2])
