"""Optional Linux observer for the public example A diagnostic.

Run from the project root with Python 3 and strace installed. Drops addresses
before saving output. Connect attempts are not proof of successful transfers.
"""
import collections
import datetime
import json
from pathlib import Path
import re
import subprocess
import sys


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def main():
    if not sys.platform.startswith("linux"):
        raise SystemExit("Use this optional observer on Linux.")
    args = ["strace", "-f", "-qq", "-e", "trace=connect", "node", "network/diagnose-job.ts"]
    record = {
        "started": now(),
        "command": " ".join(args),
        "fixture": "A",
        "scope": "Connect attempts by port. Other families are grouped. No addresses retained.",
    }
    counts = collections.Counter()
    # The agent writes the sanitized application result to reports/job.ndjson.
    # Consume system call lines in memory. Never send trace data to a file.
    with subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
                          text=True, errors="replace") as child:
        for line in child.stderr:
            if "connect(" not in line:
                continue
            port = re.search(r"sin6?_port=htons\(([0-9]+)\)", line)
            counts[port.group(1) if port else "localOrOther"] += 1
    record.update(ended=now(), status=child.returncode, ports=counts)
    report = Path("reports/linux-connect.ndjson")
    report.parent.mkdir(exist_ok=True)
    with report.open("a", encoding="utf8") as stream:
        print(json.dumps(record), file=stream)
    print(json.dumps(record))
    return child.returncode or int(not counts)


if __name__ == "__main__":
    sys.exit(main())
